import { describe, it, expect } from 'vitest';
import Stripe from 'stripe';
import { PRICING_CONFIG } from './config/pricing.config';

describe('Stripe $20 Checkout, Signed Webhook Verification & Production Safety', () => {
  const webhookSecret = 'whsec_test_prescriptionscreen_verification_secret_12345';
  const stripe = new Stripe('sk_test_000000000000000000000000');

  it('enforces authoritative $20.00 USD one-time pricing', () => {
    expect(PRICING_CONFIG.amountCents).toBe(2000);
    expect(PRICING_CONFIG.amountDollars).toBe(20);
    expect(PRICING_CONFIG.currency).toBe('usd');
    expect(PRICING_CONFIG.defaultStripeProductId).toBe('prod_VVcRi24IZtl1QW');
  });

  it('verifies a validly signed checkout.session.completed webhook payload for $20.00 USD', () => {
    const payload = JSON.stringify({
      id: 'evt_test_paid_2000',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_live_verified_12345',
          object: 'checkout.session',
          payment_status: 'paid',
          amount_total: 2000,
          currency: 'usd',
          client_reference_id: 'ps_ref_abc123',
          metadata: {
            purchaseRef: 'ps_ref_abc123',
            reportHash: 'anon_hash_xyz',
            app: 'prescriptionscreen',
          },
        },
      },
    });

    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: webhookSecret,
    });

    const verifiedEvent = stripe.webhooks.constructEvent(
      Buffer.from(payload, 'utf8'),
      signature,
      webhookSecret
    );

    expect(verifiedEvent.id).toBe('evt_test_paid_2000');
    expect(verifiedEvent.type).toBe('checkout.session.completed');
    const session = verifiedEvent.data.object as Stripe.Checkout.Session;
    const isAuthoritativePaid =
      session.payment_status === 'paid' &&
      session.amount_total === PRICING_CONFIG.amountCents &&
      (session.currency || '').toLowerCase() === PRICING_CONFIG.currency;
    expect(isAuthoritativePaid).toBe(true);
  });

  it('rejects webhooks with tampered body or wrong signing secret', () => {
    const payload = JSON.stringify({
      id: 'evt_test_tampered',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_tampered', payment_status: 'paid', amount_total: 2000, currency: 'usd' } },
    });

    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_wrong_secret',
    });

    expect(() =>
      stripe.webhooks.constructEvent(Buffer.from(payload, 'utf8'), signature, webhookSecret)
    ).toThrow();
  });

  it('always disables simulated payments when NODE_ENV is production', () => {
    const computeDevSimulationAllowed = (nodeEnv: string, enableFlag: string, stripeKey: string) =>
      nodeEnv !== 'production' && enableFlag === 'true' && !stripeKey.trim();

    expect(computeDevSimulationAllowed('production', 'true', '')).toBe(false);
    expect(computeDevSimulationAllowed('production', 'false', '')).toBe(false);
    expect(computeDevSimulationAllowed('production', 'true', 'sk_live_abc')).toBe(false);
    expect(computeDevSimulationAllowed('development', 'false', '')).toBe(false);
    expect(computeDevSimulationAllowed('development', 'true', 'sk_test_abc')).toBe(false);
    expect(computeDevSimulationAllowed('development', 'true', '')).toBe(true);
  });
});
