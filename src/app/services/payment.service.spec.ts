import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PaymentService } from './payment.service';
import { PRICING_CONFIG } from '../config/pricing.config';
import { AnalyticsService } from './analytics.service';

describe('PaymentService (Hardened $20 Freemium Stripe Flow)', () => {
  let service: PaymentService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AnalyticsService,
          useValue: {
            track: vi.fn(),
            trackCheckoutStarted: vi.fn(),
            trackCheckoutModalViewed: vi.fn(),
            trackBeginCheckout: vi.fn(),
            trackPurchaseCompleted: vi.fn(),
          },
        },
      ],
    });
    service = TestBed.inject(PaymentService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('initializes with authoritative $20.00 USD pricing and locked state', () => {
    expect(service).toBeTruthy();
    expect(service.isReportUnlocked()).toBe(false);
    expect(service.isDemoReportAccess()).toBe(false);
    expect(service.canAccessFullReport()).toBe(false);
    expect(service.PRICE_DISPLAY).toBe('$20.00 USD');
    expect(service.PRICE_CENTS).toBe(2000);
    expect(PRICING_CONFIG.amountCents).toBe(2000);
    expect(PRICING_CONFIG.currency).toBe('usd');
  });

  it('removes legacy spoofable localStorage unlock flag on startup', () => {
    localStorage.setItem('ps_medication_report_unlocked', 'true');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AnalyticsService,
          useValue: {
            track: vi.fn(),
            trackCheckoutStarted: vi.fn(),
            trackCheckoutModalViewed: vi.fn(),
            trackBeginCheckout: vi.fn(),
            trackPurchaseCompleted: vi.fn(),
          },
        },
      ],
    });
    const freshService = TestBed.inject(PaymentService);
    expect(freshService.isReportUnlocked()).toBe(false);
    expect(localStorage.getItem('ps_medication_report_unlocked')).toBeNull();
  });

  it('strictly isolates fictional demo report access from real paid report unlocks', () => {
    service.setDemoReportAccess(true);
    expect(service.isDemoReportAccess()).toBe(true);
    expect(service.canAccessFullReport()).toBe(true);
    expect(service.isReportUnlocked()).toBe(false);

    service.setDemoReportAccess(false);
    expect(service.canAccessFullReport()).toBe(false);
    expect(service.isReportUnlocked()).toBe(false);
  });

  it('blocks unlockReportForTesting in production / when devSimulationAllowed is false', () => {
    service.stripeConfig.set({
      productId: 'prod_VVcRi24IZtl1QW',
      priceId: '',
      amountCents: 2000,
      currency: 'usd',
      isLiveConfigured: true,
      devSimulationAllowed: false,
    });

    service.unlockReportForTesting();
    expect(service.isReportUnlocked()).toBe(false);
    expect(service.paymentErrorMessage()).toContain('disabled');
  });

  it('permits unlockReportForTesting only when backend explicitly sets devSimulationAllowed=true', () => {
    service.stripeConfig.set({
      productId: 'prod_VVcRi24IZtl1QW',
      priceId: '',
      amountCents: 2000,
      currency: 'usd',
      isLiveConfigured: false,
      devSimulationAllowed: true,
    });

    service.unlockReportForTesting();
    expect(service.isReportUnlocked()).toBe(true);

    service.relockReportForTesting();
    expect(service.isReportUnlocked()).toBe(false);
  });

  it('handles initPaymentState with cancelled and failed statuses gracefully', async () => {
    delete (window as any).location;
    window.location = new URL('http://localhost:3000/?payment_status=cancelled') as any;

    const cancelledRes = await service.initPaymentState();
    expect(cancelledRes.autoDownload).toBe(false);
    expect(service.isReportUnlocked()).toBe(false);
    expect(service.paymentErrorMessage()).toContain('cancelled');

    window.location = new URL('http://localhost:3000/?payment_status=failed') as any;
    const failedRes = await service.initPaymentState();
    expect(failedRes.autoDownload).toBe(false);
    expect(service.isReportUnlocked()).toBe(false);
    expect(service.paymentErrorMessage()).toContain('Payment could not be completed');
  });

  it('verifies Stripe session and unlocks only when server returns paid + signed entitlementToken', async () => {
    delete (window as any).location;
    window.location = new URL(
      'http://localhost:3000/?session_id=cs_test_verified_123&payment_status=success'
    ) as any;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      if (typeof url === 'string' && url.includes('verify-session')) {
        return {
          ok: true,
          json: async () => ({
            paid: true,
            status: 'complete',
            sessionId: 'cs_test_verified_123',
            purchaseRef: 'ps_ref_1234567890',
            entitlementToken: 'signed_payload.hmac_sig',
            amountTotal: 2000,
            currency: 'usd',
          }),
        } as any;
      }
      return { ok: false } as any;
    });

    const res = await service.initPaymentState();
    expect(res.autoDownload).toBe(true);
    expect(service.isReportUnlocked()).toBe(true);
    expect(service.activeSessionId()).toBe('cs_test_verified_123');
    expect(localStorage.getItem('ps_entitlement_token')).toBe('signed_payload.hmac_sig');
  });

  it('sends ONLY anonymous purchaseRef & reportHash to Stripe Checkout (zero PHI)', async () => {
    delete (window as any).location;
    window.location = { origin: 'http://localhost:3000', href: '' } as any;

    let capturedBody: Record<string, unknown> = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any, init: any) => {
      if (typeof url === 'string' && url.includes('create-checkout-session')) {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return {
          ok: true,
          json: async () => ({
            url: 'https://checkout.stripe.com/c/pay/cs_test_123',
            sessionId: 'cs_test_123',
          }),
        } as any;
      }
      return { ok: true, json: async () => ({}) } as any;
    });

    await service.proceedToCheckout('a1b2c3d4e5f60718');
    expect(window.location.href).toBe('https://checkout.stripe.com/c/pay/cs_test_123');
    expect(capturedBody['patientName']).toBeUndefined();
    expect(capturedBody['medications']).toBeUndefined();
    expect(typeof capturedBody['purchaseRef']).toBe('string');
    expect(capturedBody['reportHash']).toBe('a1b2c3d4e5f60718');
  });

  it('recovers immediately without double-charging when server returns alreadyPaid', async () => {
    delete (window as any).location;
    window.location = { origin: 'http://localhost:3000', href: '' } as any;

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        alreadyPaid: true,
        sessionId: 'cs_live_existing_999',
        purchaseRef: 'ps_ref_existing',
        entitlementToken: 'token_payload.sig',
      }),
    } as any);

    await service.proceedToCheckout('a1b2c3d4e5f60718');
    expect(service.isReportUnlocked()).toBe(true);
    expect(service.activeSessionId()).toBe('cs_live_existing_999');
    expect(window.location.href).toBe('');
  });

  it('rejects tampered localStorage entitlement tokens via server verification', async () => {
    localStorage.setItem('ps_entitlement_token', 'forged.token');
    localStorage.setItem('ps_stripe_session_id', 'cs_forged_123');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ valid: false }),
    } as any);

    const ok = await service.verifyStoredEntitlement();
    expect(ok).toBe(false);
    expect(service.isReportUnlocked()).toBe(false);
    expect(localStorage.getItem('ps_entitlement_token')).toBeNull();
  });
});
