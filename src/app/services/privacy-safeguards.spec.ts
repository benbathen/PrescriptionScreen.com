import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { PrrCalculatorService } from './prr-calculator.service';
import { AnalyticsService } from './analytics.service';
import { PaymentService } from './payment.service';

describe('Phase 2 Privacy & Zero-PHI Network Safeguards', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }],
    });
  });

  it('fetchLiveFaersPrr NEVER sends genetic variants, phenotypes, or multipliers in public API URLs', async () => {
    const prrService = TestBed.inject(PrrCalculatorService);
    const requestedUrls: string[] = [];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      return new Response(
        JSON.stringify({
          drug: 'Escitalopram',
          generic: 'escitalopram',
          liveA: 100,
          liveB: 9900,
          liveC: 5000,
          liveD: 995000,
          prr: 2.0,
          isVerifiedLiveFaers: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    await prrService.fetchLiveFaersPrr('Escitalopram', false);

    expect(requestedUrls.length).toBe(1);
    const url = requestedUrls[0];
    expect(url).toContain('/api/openfda/faers-prr?drug=Escitalopram');
    expect(url).not.toMatch(/gene=|phenotype=|multiplier=|CYP2C19|\*2/i);

    fetchSpy.mockRestore();
  });

  it('AnalyticsService sanitizes file types and NEVER transmits raw filenames, medication names, or genetic variants to gtag', () => {
    const analytics = TestBed.inject(AnalyticsService);
    const gtagCalls: Array<{ event: string; params: Record<string, unknown> }> = [];
    (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag = (
      _cmd: unknown,
      event: unknown,
      params: unknown
    ) => {
      gtagCalls.push({
        event: String(event),
        params: (params as Record<string, unknown>) || {},
      });
    };

    analytics.trackDnaUploaded('Jane_Doe_DOB_1982_CYP2C19_2_2_Report.pdf');
    analytics.trackMedAdded(3, 'manual');
    analytics.trackFreeResultsViewed(2);
    analytics.trackCheckoutStarted('step3_paywall_card', 20, 'USD');

    const serialized = JSON.stringify(gtagCalls);
    expect(serialized).not.toMatch(/Jane_Doe|1982|CYP2C19|escitalopram|warfarin/i);

    const dnaCall = gtagCalls.find((c) => c.event === 'dna_uploaded');
    expect(dnaCall?.params['file_type']).toBe('pdf');

    const checkoutCall = gtagCalls.find((c) => c.event === 'checkout_started');
    expect(checkoutCall?.params['price']).toBe(20);
    expect(checkoutCall?.params['currency']).toBe('USD');

    delete (window as unknown as { gtag?: unknown }).gtag;
  });

  it('PaymentService.proceedToCheckout transmits ONLY anonymous purchaseRef and reportHash to Stripe session creation', async () => {
    const payment = TestBed.inject(PaymentService);
    let capturedBody: Record<string, unknown> | null = null;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/stripe/create-checkout-session')) {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            sessionId: 'cs_test_anonymous_only',
            url: 'https://checkout.stripe.com/c/pay/cs_test_anonymous_only',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200 });
    });

    // Force embedded iframe mode so jsdom doesn't try to navigate window.location.href
    payment.isEmbeddedIframe.set(true);
    await payment.proceedToCheckout('sha256_anon_hash_1234', 'step3_paywall_card');

    expect(capturedBody).toBeTruthy();
    const keys = Object.keys(capturedBody || {}).sort();
    expect(keys).toEqual(['origin', 'purchaseRef', 'reportHash']);
    expect(String((capturedBody as any).purchaseRef)).toMatch(/^ps_ref_/);
    expect((capturedBody as any).reportHash).toBe('sha256_anon_hash_1234');

    fetchSpy.mockRestore();
  });
});
