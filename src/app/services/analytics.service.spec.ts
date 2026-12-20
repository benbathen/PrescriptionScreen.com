import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService — GA4 Checkout Funnel Tracking', () => {
  let service: AnalyticsService;
  let gtagSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    gtagSpy = vi.fn();
    (window as unknown as { gtag?: unknown }).gtag = gtagSpy;
    vi.spyOn(navigator, 'sendBeacon').mockReturnValue(true);

    TestBed.configureTestingModule({
      providers: [
        AnalyticsService,
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    service = TestBed.inject(AnalyticsService);
  });

  afterEach(() => {
    delete (window as unknown as { gtag?: unknown }).gtag;
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('fires GA4 begin_checkout and checkout_button_clicked with CTA location and beacon transport', () => {
    service.trackBeginCheckout('sidebar_card');

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'begin_checkout',
      expect.objectContaining({
        currency: 'USD',
        value: 20,
        cta_location: 'sidebar_card',
        transport_type: 'beacon',
        items: [
          expect.objectContaining({
            item_id: 'physician_discussion_packet',
            price: 20,
            quantity: 1,
          }),
        ],
      })
    );

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'checkout_button_clicked',
      expect.objectContaining({
        event_category: 'checkout',
        cta_location: 'sidebar_card',
        currency: 'USD',
        value: 20,
        transport_type: 'beacon',
      })
    );
  });

  it('fires GA4 view_item when the $20 purchase modal is opened', () => {
    service.trackCheckoutModalViewed('doctor_report_header');

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'view_item',
      expect.objectContaining({
        currency: 'USD',
        value: 20,
        cta_location: 'doctor_report_header',
        transport_type: 'beacon',
      })
    );
  });

  it('fires GA4 purchase exactly once per transaction ID and deduplicates reloads', () => {
    service.trackPurchaseCompleted('ps_ref_abc12345', 2000, 'usd');
    service.trackPurchaseCompleted('ps_ref_abc12345', 2000, 'usd');

    const purchaseCalls = gtagSpy.mock.calls.filter((call) => call[1] === 'purchase');
    expect(purchaseCalls).toHaveLength(1);
    expect(purchaseCalls[0][2]).toMatchObject({
      transaction_id: 'ps_ref_abc12345',
      currency: 'USD',
      value: 20,
      transport_type: 'beacon',
    });
  });

  it('forwards funnel milestones to GA4 without leaking any clinical/PHI metadata', () => {
    service.track('free_results_viewed', {
      hasGeneticData: true,
      medicationCountBucket: '2_to_4',
    });

    const resultsCall = gtagSpy.mock.calls.find((call) => call[1] === 'free_results_viewed');
    expect(resultsCall).toBeTruthy();
    const sentParams = resultsCall?.[2] as Record<string, unknown>;
    expect(sentParams['hasGeneticData']).toBeUndefined();
    expect(sentParams['medicationCountBucket']).toBeUndefined();
    expect(sentParams['transport_type']).toBe('beacon');
  });

  it('fires all 4 zero-PHI GA4 funnel key events (med_added, dna_uploaded, free_results_viewed, checkout_started)', () => {
    service.trackMedAdded(3, 'quick_suggestion');
    service.trackDnaUploaded('John_Doe_23andMe_Report.pdf');
    service.track('free_results_viewed', {
      hasGeneticData: true,
      medicationCountBucket: '2_to_4',
      alertCount: 2,
    });
    service.trackCheckoutStarted('step3_paywall_card');
    service.trackSampleReportPreviewOpened();
    service.trackBeginCheckout('step3_paywall_card');

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'med_added',
      expect.objectContaining({
        event_category: 'funnel',
        med_count: 3,
        entry_method: 'quick_suggestion',
        transport_type: 'beacon',
      })
    );

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'dna_uploaded',
      expect.objectContaining({
        event_category: 'funnel',
        file_type: 'pdf',
        transport_type: 'beacon',
      })
    );

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'free_results_viewed',
      expect.objectContaining({
        event_category: 'funnel',
        alert_count: 2,
        transport_type: 'beacon',
      })
    );

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'checkout_started',
      expect.objectContaining({
        event_category: 'checkout',
        price: 20,
        currency: 'USD',
        cta_location: 'step3_paywall_card',
        transport_type: 'beacon',
      })
    );

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'sample_report_preview_opened',
      expect.objectContaining({
        event_category: 'funnel',
        currency: 'USD',
        value: 20,
        transport_type: 'beacon',
      })
    );

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'begin_checkout',
      expect.objectContaining({
        cta_location: 'step3_paywall_card',
        transport_type: 'beacon',
      })
    );
  });
});
