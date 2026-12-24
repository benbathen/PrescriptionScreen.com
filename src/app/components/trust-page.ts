import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import {
  TRUST_PAGES,
  TRUST_PAGES_BY_SLUG,
  type TrustPageContent,
} from '../data/public-routes';
import { SeoService } from '../services/seo.service';
import { AnalyticsService } from '../services/analytics.service';
import { PRICING_CONFIG } from '../config/pricing.config';

@Component({
  selector: 'app-trust-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="min-h-screen flex flex-col bg-[#f7faf9] text-slate-900 font-sans antialiased">
      <header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 min-h-[64px] flex items-center justify-between gap-4">
          <a routerLink="/" class="flex items-center gap-2.5 whitespace-nowrap py-2">
            <div class="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
              <mat-icon class="text-xl">local_hospital</mat-icon>
            </div>
            <span class="font-bold text-lg text-slate-900 tracking-tight">Prescription Screen</span>
          </a>

          <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700" aria-label="Trust and policy navigation">
            <a routerLink="/" class="hover:text-teal-800 py-2">Free Checker</a>
            <a routerLink="/resources" class="hover:text-teal-800 py-2">All Guides</a>
            <a routerLink="/methodology" class="hover:text-teal-800 py-2" [class.text-teal-900]="page()?.slug === 'methodology'" [class.font-semibold]="page()?.slug === 'methodology'">Methodology</a>
            <a routerLink="/editorial-policy" class="hover:text-teal-800 py-2" [class.text-teal-900]="page()?.slug === 'editorial-policy'" [class.font-semibold]="page()?.slug === 'editorial-policy'">Editorial Policy</a>
            <a routerLink="/privacy-policy" class="hover:text-teal-800 py-2" [class.text-teal-900]="page()?.slug === 'privacy-policy'" [class.font-semibold]="page()?.slug === 'privacy-policy'">Privacy</a>
          </nav>

          <a
            routerLink="/"
            (click)="trackCta('header_checker')"
            class="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap">
            <span>Check Meds Free</span>
            <mat-icon class="text-base">arrow_forward</mat-icon>
          </a>
        </div>
      </header>

      <main class="flex-1">
        @if (page(); as doc) {
          <article class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
            <nav class="flex flex-wrap items-center gap-2 text-sm text-slate-600 mb-6" aria-label="Breadcrumb">
              <a routerLink="/" class="hover:text-teal-800">Home</a>
              <span aria-hidden="true">/</span>
              <span class="text-slate-900 font-medium">{{ doc.navLabel }}</span>
            </nav>

            <header class="space-y-4 pb-8 border-b border-slate-200">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                <span class="font-semibold text-teal-800">Transparency &amp; Governance</span>
                <span aria-hidden="true">&middot;</span>
                <span>Published <time [attr.datetime]="doc.publishedDate">{{ doc.publishedDate }}</time></span>
                <span aria-hidden="true">&middot;</span>
                <span>Updated <time [attr.datetime]="doc.updatedDate">{{ doc.updatedDate }}</time></span>
              </div>
              <h1 class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
                {{ doc.title }}
              </h1>
              <p class="text-base sm:text-lg text-slate-700 leading-relaxed">
                {{ doc.summary }}
              </p>
              <p class="text-sm text-slate-600">
                Maintained by <strong class="text-slate-800">Prescription Screen Editorial &amp; Research Team</strong>.
              </p>
            </header>

            <div class="mt-8 space-y-8">
              @for (sec of doc.sections; track sec.heading) {
                <section class="space-y-3">
                  <h2 class="text-2xl font-bold text-slate-900 tracking-tight">{{ sec.heading }}</h2>
                  @for (p of sec.paragraphs; track p) {
                    <p class="text-base text-slate-700 leading-relaxed">{{ p }}</p>
                  }
                  @if (sec.bullets && sec.bullets.length > 0) {
                    <ul class="mt-3 space-y-2.5 list-disc list-inside text-base text-slate-700 leading-relaxed">
                      @for (b of sec.bullets; track b) {
                        <li>{{ b }}</li>
                      }
                    </ul>
                  }
                </section>
              }
            </div>

            @if (doc.sources.length > 0) {
              <section class="mt-10 pt-6 border-t border-slate-200">
                <h2 class="text-lg font-bold text-slate-900">Primary Public Sources &amp; Standards</h2>
                <ul class="mt-3 space-y-2 text-sm sm:text-base">
                  @for (src of doc.sources; track src.url) {
                    <li>
                      <a
                        [href]="src.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 text-teal-800 hover:text-teal-950 underline underline-offset-2">
                        <span>{{ src.label }}</span>
                        <mat-icon class="text-sm">open_in_new</mat-icon>
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }

            <!-- Related Governance Pages -->
            <section class="mt-10 pt-6 border-t border-slate-200">
              <h2 class="text-lg font-bold text-slate-900">Additional Transparency &amp; Educational Resources</h2>
              <div class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                @for (other of otherTrustPages(); track other.slug) {
                  <a
                    [routerLink]="other.path"
                    class="rounded-xl bg-white border border-slate-200 hover:border-teal-600 p-4 transition-colors flex flex-col justify-between">
                    <span class="font-bold text-base text-slate-900 leading-snug">{{ other.navLabel }}</span>
                    <span class="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">
                      Read policy <mat-icon class="text-sm">arrow_forward</mat-icon>
                    </span>
                  </a>
                }
                <a
                  routerLink="/resources"
                  class="rounded-xl bg-white border border-slate-200 hover:border-teal-600 p-4 transition-colors flex flex-col justify-between">
                  <span class="font-bold text-base text-slate-900 leading-snug">Medication Safety Guides</span>
                  <span class="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">
                    Browse library <mat-icon class="text-sm">arrow_forward</mat-icon>
                  </span>
                </a>
              </div>
            </section>

            <!-- Natural CTA to Free Checker -->
            <section class="mt-10 rounded-2xl bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div class="space-y-1.5">
                <h2 class="text-xl sm:text-2xl font-bold text-white">Try the Free Medication Safety Checker</h2>
                <p class="text-sm sm:text-base text-slate-200 leading-relaxed">
                  Screen your medications for potential interactions, FDA FAERS reporting patterns, and published CPIC guidelines with no account required. Optional {{ pricing.displayShort }} printable doctor report.
                </p>
              </div>
              <a
                routerLink="/"
                (click)="trackCta('banner_checker')"
                class="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-base transition-colors whitespace-nowrap shrink-0">
                <span>Check My Medications &mdash; FREE</span>
                <mat-icon class="text-lg">arrow_forward</mat-icon>
              </a>
            </section>
          </article>
        }
      </main>

      <footer class="bg-slate-900 text-slate-300 border-t border-slate-800 py-8">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-sm text-slate-400 leading-relaxed space-y-3">
          <div class="flex flex-wrap gap-x-6 gap-y-2 text-slate-200">
            <a routerLink="/" class="hover:text-white">Free Medication Checker</a>
            <a routerLink="/resources" class="hover:text-white">Educational Guides</a>
            <a routerLink="/methodology" class="hover:text-white">Methodology &amp; Data Sources</a>
            <a routerLink="/editorial-policy" class="hover:text-white">Editorial Policy</a>
            <a routerLink="/privacy-policy" class="hover:text-white">Privacy Policy</a>
          </div>
          <p>
            <strong>Medical Disclaimer:</strong> Educational information only—not medical advice, diagnosis, or treatment. Always consult a licensed physician or pharmacist before starting, stopping, or changing any medication.
          </p>
        </div>
      </footer>
    </div>
  `,
})
export class TrustPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly seo = inject(SeoService);
  private readonly analytics = inject(AnalyticsService);

  readonly pricing = PRICING_CONFIG;
  readonly currentSlug = signal<string>('methodology');

  readonly page = computed<TrustPageContent | null>(() => {
    return TRUST_PAGES_BY_SLUG[this.currentSlug()] || TRUST_PAGES[0] || null;
  });

  readonly otherTrustPages = computed<TrustPageContent[]>(() => {
    const active = this.currentSlug();
    return TRUST_PAGES.filter((p) => p.slug !== active);
  });

  ngOnInit(): void {
    const sub = this.route.data.subscribe((data) => {
      const slug = (data['slug'] as string | undefined) || 'methodology';
      this.currentSlug.set(slug);
      const doc = this.page();
      if (!doc) return;

      this.seo.applyRouteSeo({
        title: doc.metaTitle,
        description: doc.metaDescription,
        path: doc.path,
        ogType: 'website',
        jsonLd: this.seo.buildTrustPageJsonLd(doc),
      });

      if (isPlatformBrowser(this.platformId)) {
        this.analytics.capturePublicAttribution(doc.path);
        this.analytics.trackPublicMarketingPageView(doc.path, doc.metaTitle);
        window.scrollTo({ top: 0 });
      }
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  trackCta(ctaType: 'header_checker' | 'banner_checker'): void {
    const doc = this.page();
    this.analytics.trackGuideCtaClicked(doc?.slug || 'trust_page', ctaType);
  }
}
