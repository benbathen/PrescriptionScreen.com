import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PaymentService } from './payment.service';

describe('PaymentService', () => {
  let service: PaymentService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(PaymentService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates the service with initial default states', () => {
    expect(service).toBeTruthy();
    expect(service.isReportUnlocked()).toBe(false);
    expect(service.showPurchaseModal()).toBe(false);
    expect(service.PRICE_DISPLAY).toBe('$20.00 USD');
  });

  it('manages modal visibility and message dismissal', () => {
    service.openPurchaseModal();
    expect(service.showPurchaseModal()).toBe(true);

    service.closePurchaseModal();
    expect(service.showPurchaseModal()).toBe(false);

    service.paymentSuccessMessage.set('Payment confirmed');
    service.dismissSuccessMessage();
    expect(service.paymentSuccessMessage()).toBeNull();

    service.paymentErrorMessage.set('Card declined');
    service.dismissErrorMessage();
    expect(service.paymentErrorMessage()).toBeNull();
  });

  it('unlocks and relocks report for testing and updates localStorage', () => {
    service.unlockReportForTesting();
    expect(service.isReportUnlocked()).toBe(true);
    expect(localStorage.getItem('ps_medication_report_unlocked')).toBe('true');
    expect(service.showPurchaseModal()).toBe(false);

    service.relockReportForTesting();
    expect(service.isReportUnlocked()).toBe(false);
    expect(localStorage.getItem('ps_medication_report_unlocked')).toBeNull();
  });

  it('fetches stripe configuration from backend', async () => {
    const mockConfig = {
      productId: 'prod_123',
      priceId: 'price_123',
      amountCents: 2000,
      currency: 'usd',
      isLiveConfigured: true,
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockConfig,
    } as any);

    await service.fetchStripeConfig();
    expect(service.stripeConfig()).toEqual(mockConfig);
  });

  it('handles initPaymentState with cancelled status', async () => {
    delete (window as any).location;
    window.location = new URL('http://localhost:3000/?payment_status=cancelled') as any;

    const res = await service.initPaymentState();
    expect(res.autoDownload).toBe(false);
    expect(service.paymentErrorMessage()).toContain('cancelled');
  });

  it('handles initPaymentState with successful payment and unlocks report', async () => {
    delete (window as any).location;
    window.location = new URL('http://localhost:3000/?session_id=sess_test_123&payment_status=success') as any;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      if (typeof url === 'string' && url.includes('verify-session')) {
        return {
          ok: true,
          json: async () => ({
            paid: true,
            status: 'complete',
            customerEmail: 'doctor@hospital.org',
          }),
        } as any;
      }
      return { ok: false } as any;
    });

    const res = await service.initPaymentState();
    expect(res.autoDownload).toBe(true);
    expect(service.isReportUnlocked()).toBe(true);
    expect(service.activeSessionId()).toBe('sess_test_123');
    expect(service.verifiedCustomerEmail()).toBe('doctor@hospital.org');
  });

  it('handles proceedToCheckout redirection and error handling', async () => {
    delete (window as any).location;
    window.location = { origin: 'http://localhost:3000', href: '' } as any;

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ url: 'https://checkout.stripe.com/pay/cs_test_123' }),
    } as any);

    await service.proceedToCheckout('Jane Doe');
    expect(window.location.href).toBe('https://checkout.stripe.com/pay/cs_test_123');

    // Test error flow
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));
    await service.proceedToCheckout('Jane Doe');
    expect(service.paymentErrorMessage()).toContain('Network offline');
  });
});
