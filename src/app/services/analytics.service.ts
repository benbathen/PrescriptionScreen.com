import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PRICING_CONFIG } from '../config/pricing.config';

export type ConversionEventName =
  | 'landing_viewed'
  | 'free_screening_started'
  | 'example_demo_started'
  | 'medication_entry_completed'
  | 'screening_completed'
  | 'free_results_viewed'
  | 'premium_preview_viewed'
  | 'checkout_started'
  | 'checkout_cancelled'
  | 'checkout_failed'
  | 'purchase_completed'
  | 'report_downloaded';

export type CheckoutCtaLocation =
  | 'sidebar_card'
  | 'step3_paywall_card'
  | 'sample_preview_modal'
  | 'step4_panel'
  | 'doctor_report_header'
  | 'doctor_report_banner'
  | 'purchase_modal'
  | 'serious_risks_modal'
  | 'stepper_step4'
  | 'unknown';

export interface ConversionEventMeta {
  /** Whether optional genetic data was included (boolean bucket only — no variants) */
  hasGeneticData?: boolean;
  /** Coarse bucket for medication count only (never names or dosages) */
  medicationCountBucket?: '0' | '1' | '2_to_4' | '5_plus';
  /** Fictional demo scenario identifier (non-PHI) */
  demoScenario?: 'polypharmacy' | 'pgx' | 'visit_prep';
  /** Aggregate safety alert count for GA4 free_results_viewed funnel event (integer only, zero PHI) */
  alertCount?: number;
}

const GA4_RECORDED_TXNS_KEY = 'ps_ga4_recorded_txns';
const PUBLIC_ATTRIBUTION_KEY = 'ps_public_attribution_v1';

export interface PublicAttributionData {
  entryPath: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

const GA4_REPORT_ITEM = {
  item_id: 'physician_discussion_packet',
  item_name: 'Personalized Medication Report',
  item_category: 'Report',
  price: PRICING_CONFIG.amountDollars,
  quantity: 1,
} as const;

/**
 * Privacy-preserving conversion & GA4 checkout funnel tracker.
 *
 * - First-party API (/api/analytics/event) receives only allowlisted event names
 *   and coarse non-PHI buckets.
 * - Google Analytics 4 (gtag) receives ONLY sanitized funnel milestones,
 *   sanitized public organic/UTM attribution, and standard ecommerce checkout/purchase
 *   events (currency, $20 value, CTA location) with ZERO PHI: never transmits medication
 *   names, dosages, DNA status, patient names, conditions, clinical query params, or findings.
 */
@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly firedOnceKeys = new Set<string>();
  private readonly recordedPurchaseTxns = new Set<string>();

  bucketMedicationCount(count: number): '0' | '1' | '2_to_4' | '5_plus' {
    if (count <= 0) return '0';
    if (count === 1) return '1';
    if (count <= 4) return '2_to_4';
    return '5_plus';
  }

  private sanitizeAttributionToken(raw: string | null | undefined): string | undefined {
    const cleaned = (raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 64);
    return cleaned.length > 0 ? cleaned : undefined;
  }

  /**
   * Captures first-touch non-PHI organic/campaign entry path and allowlisted UTM params
   * strictly on public marketing/educational pages so downstream screening and purchase
   * conversions can be attributed to organic search content without leaking PHI.
   */
  capturePublicAttribution(publicPath: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const cleanPath = (publicPath || '/').split('?')[0].split('#')[0] || '/';
    if (cleanPath.startsWith('/screen') || cleanPath.startsWith('/api')) return;

    try {
      if (sessionStorage.getItem(PUBLIC_ATTRIBUTION_KEY)) return;
      const params = new URLSearchParams(window.location?.search || '');
      const data: PublicAttributionData = {
        entryPath: cleanPath,
      };
      const utmSource = this.sanitizeAttributionToken(params.get('utm_source'));
      const utmMedium = this.sanitizeAttributionToken(params.get('utm_medium'));
      const utmCampaign = this.sanitizeAttributionToken(params.get('utm_campaign'));
      if (utmSource) data.utmSource = utmSource;
      if (utmMedium) data.utmMedium = utmMedium;
      if (utmCampaign) data.utmCampaign = utmCampaign;
      sessionStorage.setItem(PUBLIC_ATTRIBUTION_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }

  getPublicAttribution(): PublicAttributionData | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      const raw = sessionStorage.getItem(PUBLIC_ATTRIBUTION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PublicAttributionData>;
      if (!parsed || typeof parsed.entryPath !== 'string') return null;
      return {
        entryPath: parsed.entryPath.split('?')[0].split('#')[0] || '/',
        utmSource: this.sanitizeAttributionToken(parsed.utmSource),
        utmMedium: this.sanitizeAttributionToken(parsed.utmMedium),
        utmCampaign: this.sanitizeAttributionToken(parsed.utmCampaign),
      };
    } catch {
      return null;
    }
  }

  private getAttributionParams(): Record<string, string> {
    const attr = this.getPublicAttribution();
    if (!attr) return {};
    const out: Record<string, string> = {
      acquisition_entry_path: attr.entryPath,
    };
    if (attr.utmSource) out['acquisition_utm_source'] = attr.utmSource;
    if (attr.utmMedium) out['acquisition_utm_medium'] = attr.utmMedium;
    if (attr.utmCampaign) out['acquisition_utm_campaign'] = attr.utmCampaign;
    return out;
  }

  /**
   * Sends a strictly sanitized, non-PHI event to Google Analytics 4 via gtag().
   * Always uses transport_type: 'beacon' so checkout clicks survive page redirects.
   */
  private sendGtagEvent(eventName: string, params: Record<string, unknown> = {}): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const w = window as unknown as { gtag?: (...args: unknown[]) => void };
      if (typeof w.gtag !== 'function') return;
      const sanitizedOrigin = window.location?.origin || 'https://prescriptionscreen.com';
      w.gtag('event', eventName, {
        ...this.getAttributionParams(),
        ...params,
        page_location: `${sanitizedOrigin}/`,
        transport_type: 'beacon',
      });
    } catch {
      // Never block user experience if GA4 telemetry is blocked by adblockers
    }
  }

  /**
   * Records an aggregate conversion event via first-party API and forwards
   * strictly non-PHI funnel milestones to GA4.
   * Note: 'purchase_completed' is recorded authoritatively on the server upon
   * verified Stripe webhook/session verification, not from unverified client redirects.
   */
  track(event: ConversionEventName, meta?: ConversionEventMeta, dedupeKey?: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (event === 'purchase_completed') return;

    if (dedupeKey) {
      const key = `${event}:${dedupeKey}`;
      if (this.firedOnceKeys.has(key)) return;
      this.firedOnceKeys.add(key);
    }

    const sanitizedPayload: {
      event: ConversionEventName;
      hasGeneticData?: boolean;
      medicationCountBucket?: '0' | '1' | '2_to_4' | '5_plus';
      demoScenario?: 'polypharmacy' | 'pgx' | 'visit_prep';
    } = { event };

    if (typeof meta?.hasGeneticData === 'boolean') {
      sanitizedPayload.hasGeneticData = meta.hasGeneticData;
    }
    if (meta?.medicationCountBucket) {
      sanitizedPayload.medicationCountBucket = meta.medicationCountBucket;
    }
    if (meta?.demoScenario) {
      sanitizedPayload.demoScenario = meta.demoScenario;
    }

    try {
      const body = JSON.stringify(sanitizedPayload);
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([body], { type: 'application/json' });
        navigator.sendBeacon('/api/analytics/event', blob);
      } else {
        void fetch('/api/analytics/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // Never block user experience if telemetry fails
    }

    // Forward strictly non-PHI funnel milestones to GA4 (never send clinical metadata)
    switch (event) {
      case 'free_screening_started':
      case 'example_demo_started':
      case 'screening_completed':
      case 'report_downloaded':
        this.sendGtagEvent(event, { event_category: 'funnel' });
        break;
      case 'free_results_viewed': {
        const gaParams: Record<string, unknown> = { event_category: 'funnel' };
        if (typeof meta?.alertCount === 'number' && Number.isFinite(meta.alertCount)) {
          gaParams['alert_count'] = Math.max(0, Math.floor(meta.alertCount));
        }
        this.sendGtagEvent('free_results_viewed', gaParams);
        break;
      }
      case 'premium_preview_viewed':
        this.sendGtagEvent('view_item', {
          currency: 'USD',
          value: PRICING_CONFIG.amountDollars,
          items: [GA4_REPORT_ITEM],
          cta_location: 'results_preview',
        });
        break;
      case 'checkout_cancelled':
      case 'checkout_failed':
        this.sendGtagEvent(event, {
          currency: 'USD',
          value: PRICING_CONFIG.amountDollars,
        });
        break;
      default:
        // 'landing_viewed' is already tracked via page_view; 'checkout_started' is tracked via trackCheckoutStarted / trackBeginCheckout
        break;
    }
  }

  /**
   * Normalizes an uploaded file name or MIME type into a safe, non-PHI file type label
   * so raw patient filenames are never transmitted to Google Analytics.
   */
  sanitizeFileType(fileNameOrMime?: string): string {
    const raw = (fileNameOrMime || '').trim().toLowerCase();
    if (!raw) return 'unknown';
    if (raw === 'pasted_text') return 'pasted_text';
    if (raw.includes('pdf') || raw.endsWith('.pdf')) return 'pdf';
    if (raw.includes('vcf') || raw.endsWith('.vcf')) return 'vcf';
    if (raw.includes('csv') || raw.endsWith('.csv')) return 'csv';
    if (raw.includes('tsv') || raw.endsWith('.tsv')) return 'tsv';
    if (raw.includes('json') || raw.endsWith('.json')) return 'json';
    if (raw.includes('image/') || /\.(png|jpe?g|webp|tiff?)$/.test(raw)) return 'image';
    if (raw.includes('text/') || raw.endsWith('.txt')) return 'txt';
    return 'other';
  }

  /**
   * GA4 Funnel Key Event #1: 'med_added' with aggregate med_count (zero PHI).
   */
  trackMedAdded(
    medCount: number,
    entryMethod: 'manual' | 'quick_suggestion' | 'fda_search' | 'landing' = 'manual'
  ): void {
    this.sendGtagEvent('med_added', {
      event_category: 'funnel',
      med_count: Math.max(0, Math.floor(medCount)),
      entry_method: entryMethod,
    });
  }

  /**
   * GA4 Funnel Key Event #2: 'dna_uploaded' with sanitized file_type (zero PHI).
   */
  trackDnaUploaded(fileNameOrType: string): void {
    this.sendGtagEvent('dna_uploaded', {
      event_category: 'funnel',
      file_type: this.sanitizeFileType(fileNameOrType),
    });
  }

  /**
   * GA4 Funnel Key Event #3: 'free_results_viewed' with aggregate alert_count (zero PHI).
   */
  trackFreeResultsViewed(alertCount: number, dedupeKey?: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (dedupeKey) {
      const key = `ga4_free_results_viewed:${dedupeKey}`;
      if (this.firedOnceKeys.has(key)) return;
      this.firedOnceKeys.add(key);
    }
    this.sendGtagEvent('free_results_viewed', {
      event_category: 'funnel',
      alert_count: Math.max(0, Math.floor(alertCount)),
    });
  }

  /**
   * GA4 Funnel Key Event #4: 'checkout_started' with price and currency (zero PHI).
   */
  trackCheckoutStarted(
    ctaLocation: CheckoutCtaLocation = 'unknown',
    price: number = PRICING_CONFIG.amountDollars,
    currency: string = PRICING_CONFIG.currency.toUpperCase()
  ): void {
    this.sendGtagEvent('checkout_started', {
      event_category: 'checkout',
      price,
      currency: (currency || 'USD').toUpperCase(),
      cta_location: ctaLocation,
    });
  }

  /**
   * Backwards-compatible alias for medication addition tracking (zero PHI).
   */
  trackMedicationAdded(
    entryMethod: 'manual' | 'quick_suggestion' = 'manual',
    medCount: number = 1
  ): void {
    this.trackMedAdded(medCount, entryMethod);
  }

  /**
   * Fires a zero-PHI GA4 funnel event when a visitor opens the Sample Report Preview modal.
   */
  trackSampleReportPreviewOpened(): void {
    this.sendGtagEvent('sample_report_preview_opened', {
      event_category: 'funnel',
      currency: 'USD',
      value: PRICING_CONFIG.amountDollars,
    });
  }

  /**
   * Fires GA4 'view_item' when a user opens the purchase modal / preview gate.
   */
  trackCheckoutModalViewed(ctaLocation: CheckoutCtaLocation = 'unknown'): void {
    this.sendGtagEvent('view_item', {
      currency: 'USD',
      value: PRICING_CONFIG.amountDollars,
      items: [GA4_REPORT_ITEM],
      cta_location: ctaLocation,
    });
  }

  /**
   * Fires GA4 standard ecommerce 'begin_checkout' + explicit 'checkout_button_clicked'
   * whenever a user clicks any Stripe checkout CTA button.
   * Uses beacon transport so the hit completes before redirecting to checkout.stripe.com.
   */
  trackBeginCheckout(ctaLocation: CheckoutCtaLocation = 'unknown'): void {
    const payload = {
      currency: 'USD',
      value: PRICING_CONFIG.amountDollars,
      items: [GA4_REPORT_ITEM],
      cta_location: ctaLocation,
    };
    this.sendGtagEvent('begin_checkout', payload);
    this.sendGtagEvent('checkout_button_clicked', {
      event_category: 'checkout',
      cta_location: ctaLocation,
      currency: 'USD',
      value: PRICING_CONFIG.amountDollars,
    });
  }

  /**
   * Fires GA4 standard ecommerce 'purchase' ONLY after server-verified Stripe payment.
   * Deduplicated per transaction ID across memory and localStorage so reloads never double-count.
   */
  trackPurchaseCompleted(
    transactionId: string,
    amountCents: number = PRICING_CONFIG.amountCents,
    currency: string = 'USD'
  ): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const cleanTxnId = (transactionId || '').trim();
    if (!cleanTxnId) return;

    if (this.recordedPurchaseTxns.has(cleanTxnId)) return;

    try {
      const raw = localStorage.getItem(GA4_RECORDED_TXNS_KEY);
      const parsed: string[] = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.includes(cleanTxnId)) {
        this.recordedPurchaseTxns.add(cleanTxnId);
        return;
      }
      const next = Array.isArray(parsed) ? [...parsed.slice(-19), cleanTxnId] : [cleanTxnId];
      localStorage.setItem(GA4_RECORDED_TXNS_KEY, JSON.stringify(next));
    } catch {
      // Proceed with in-memory deduplication if storage is unavailable
    }

    this.recordedPurchaseTxns.add(cleanTxnId);
    const valueDollars = Number(((amountCents || PRICING_CONFIG.amountCents) / 100).toFixed(2));
    this.sendGtagEvent('purchase', {
      transaction_id: cleanTxnId,
      currency: (currency || 'USD').toUpperCase(),
      value: valueDollars,
      items: [
        {
          ...GA4_REPORT_ITEM,
          price: valueDollars,
        },
      ],
    });
  }

  /**
   * Fires a zero-PHI GA4 event when an educational/trust page visitor clicks a CTA
   * to launch the free medication checker.
   */
  trackGuideCtaClicked(
    guideSlug: string,
    ctaType: 'header_checker' | 'banner_checker' | 'sample_preview' = 'banner_checker'
  ): void {
    const cleanSlug = this.sanitizeAttributionToken(guideSlug) || 'unknown';
    this.sendGtagEvent('guide_cta_clicked', {
      event_category: 'acquisition',
      guide_slug: cleanSlug,
      cta_type: ctaType,
    });
  }

  /**
   * Sends a sanitized marketing/educational page view to Google Analytics (gtag)
   * strictly for public, non-clinical pages (never for clinical screening/results).
   */
  trackPublicMarketingPageView(path: string, title: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const cleanPath = path.split('?')[0].split('#')[0] || '/';
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    if (typeof w.gtag === 'function') {
      w.gtag('event', 'page_view', {
        ...this.getAttributionParams(),
        page_path: cleanPath,
        page_title: title,
        page_location: `${window.location.origin}${cleanPath}`,
      });
    }
  }
}
