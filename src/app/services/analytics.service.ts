import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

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

export interface ConversionEventMeta {
  /** Whether optional genetic data was included (boolean bucket only — no variants) */
  hasGeneticData?: boolean;
  /** Coarse bucket for medication count only (never names or dosages) */
  medicationCountBucket?: '0' | '1' | '2_to_4' | '5_plus';
  /** Fictional demo scenario identifier (non-PHI) */
  demoScenario?: 'polypharmacy' | 'pgx' | 'visit_prep';
}

/**
 * Privacy-preserving first-party aggregate conversion tracker.
 *
 * Strictly sends ONLY allowlisted funnel event names and coarse non-PHI buckets
 * to our first-party Express backend (/api/analytics/event).
 * NEVER transmits medication names, dosages, DNA data, patient names, conditions,
 * uploaded filenames, screening findings, or report content.
 */
@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly firedOnceKeys = new Set<string>();

  bucketMedicationCount(count: number): '0' | '1' | '2_to_4' | '5_plus' {
    if (count <= 0) return '0';
    if (count === 1) return '1';
    if (count <= 4) return '2_to_4';
    return '5_plus';
  }

  /**
   * Records an aggregate conversion event via first-party API.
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
        page_path: cleanPath,
        page_title: title,
        page_location: `${window.location.origin}${cleanPath}`,
      });
    }
  }
}
