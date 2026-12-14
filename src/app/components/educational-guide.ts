import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { MatIconModule } from '@angular/material/icon';
import { SEO_GUIDES, SEO_GUIDES_BY_SLUG, SeoGuideArticle } from '../data/seo-guides.data';
import { AnalyticsService } from '../services/analytics.service';
import { PRICING_CONFIG } from '../config/pricing.config';

const CANONICAL_ORIGIN = 'https://prescriptionscreen.com';
const JSONLD_SCRIPT_ID = 'ps-route-jsonld';

@Component({
  selector: 'app-educational-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatIconModule],
  template: `
    <div class="min-h-screen flex flex-col bg-[#f7faf9] text-slate-900 font-sans antialiased">
      <!-- Top Bar -->
      <header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 min-h-[64px] flex items-center justify-between gap-4">
          <a routerLink="/" class="flex items-center gap-2.5 whitespace-nowrap py-2">
            <div class="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
              <mat-icon class="text-xl">local_hospital</mat-icon>
            </div>
            <span class="font-bold text-lg text-slate-900 tracking-tight">Prescription Screen</span>
          </a>

          <nav class="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-700" aria-label="Educational guide navigation">
            <a routerLink="/" class="hover:text-teal-800 py-2">Free Checker</a>
            <a routerLink="/resources" class="hover:text-teal-800 py-2 font-semibold text-teal-900">All Guides</a>
            <a routerLink="/pharmacogenomic-testing" class="hover:text-teal-800 py-2">PGx Testing</a>
            <a routerLink="/understanding-fda-adverse-event-reports" class="hover:text-teal-800 py-2">FDA FAERS</a>
          </nav>

          <a
            routerLink="/"
            class="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap">
            <span>Check Meds Free</span>
            <mat-icon class="text-base">arrow_forward</mat-icon>
          </a>
        </div>
      </header>

      <main class="flex-1">
        @if (article(); as guide) {
          <!-- SINGLE EDUCATIONAL GUIDE PAGE -->
          <article class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
            <!-- Breadcrumb -->
            <nav class="flex flex-wrap items-center gap-2 text-sm text-slate-600 mb-6" aria-label="Breadcrumb">
              <a routerLink="/" class="hover:text-teal-800">Home</a>
              <span>/</span>
              <a routerLink="/resources" class="hover:text-teal-800">Educational Guides</a>
              <span>/</span>
              <span class="text-slate-900 font-medium">{{ guide.category }}</span>
            </nav>

            <!-- Article Header -->
            <header class="space-y-4 pb-8 border-b border-slate-200">
              <div class="text-sm font-semibold text-teal-800">
                {{ guide.category }} &middot; {{ guide.readTimeMinutes }} min read &middot; Reviewed {{ guide.updatedDate }}
              </div>
              <h1 class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
                {{ guide.title }}
              </h1>
              <p class="text-base sm:text-lg text-slate-700 leading-relaxed">
                {{ guide.summary }}
              </p>
            </header>

            <!-- Key Takeaways -->
            <section class="mt-8 rounded-2xl bg-white border border-slate-200 p-6">
              <h2 class="text-lg font-bold text-slate-900">Key Takeaways</h2>
              <ul class="mt-3 space-y-2.5 text-base text-slate-700 leading-relaxed">
                @for (point of guide.keyTakeaways; track point) {
                  <li class="flex items-start gap-2.5">
                    <mat-icon class="text-teal-700 text-lg shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>{{ point }}</span>
                  </li>
                }
              </ul>
            </section>

            <!-- Body Sections -->
            <div class="mt-8 space-y-8">
              @for (sec of guide.sections; track sec.heading) {
                <section class="space-y-3">
                  <h2 class="text-2xl font-bold text-slate-900 tracking-tight">{{ sec.heading }}</h2>
                  @for (p of sec.paragraphs; track p) {
                    <p class="text-base text-slate-700 leading-relaxed">{{ p }}</p>
                  }
                  @if (sec.bullets && sec.bullets.length > 0) {
                    <ul class="mt-3 space-y-2 list-disc list-inside text-base text-slate-700 leading-relaxed">
                      @for (b of sec.bullets; track b) {
                        <li>{{ b }}</li>
                      }
                    </ul>
                  }
                </section>
              }
            </div>

            <!-- Clinician Questions -->
            <section class="mt-10 rounded-2xl bg-white border border-slate-200 p-6">
              <h2 class="text-xl font-bold text-slate-900">Questions to Discuss With Your Doctor or Pharmacist</h2>
              <ol class="mt-3 space-y-2.5 list-decimal list-inside text-base text-slate-700 leading-relaxed">
                @for (q of guide.clinicianQuestions; track q) {
                  <li>{{ q }}</li>
                }
              </ol>
            </section>

            <!-- Free Medication Checker CTA Banner -->
            <section class="mt-10 rounded-2xl bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div class="space-y-1.5">
                <h2 class="text-xl sm:text-2xl font-bold text-white">Check Your Medications for Free</h2>
                <p class="text-sm sm:text-base text-slate-200 leading-relaxed">
                  Review potential drug interactions, openFDA adverse event reports, and genetic guideline availability with no account or credit card required. Optional {{ pricing.displayShort }} printable doctor report.
                </p>
              </div>
              <a
                routerLink="/"
                class="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-base transition-colors whitespace-nowrap shrink-0">
                <span>Check My Medications &mdash; FREE</span>
                <mat-icon class="text-lg">arrow_forward</mat-icon>
              </a>
            </section>

            <!-- Scientific Sources -->
            <section class="mt-10 pt-6 border-t border-slate-200">
              <h2 class="text-lg font-bold text-slate-900">Authoritative References</h2>
              <ul class="mt-3 space-y-2 text-sm sm:text-base">
                @for (src of guide.sources; track src.url) {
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

            <!-- Related Guides -->
            @if (relatedGuides().length > 0) {
              <section class="mt-10 pt-6 border-t border-slate-200">
                <h2 class="text-lg font-bold text-slate-900">Related Educational Guides</h2>
                <div class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  @for (rel of relatedGuides(); track rel.slug) {
                    <a
                      [routerLink]="rel.path"
                      class="rounded-xl bg-white border border-slate-200 hover:border-teal-600 p-4 transition-colors flex flex-col justify-between">
                      <span class="font-bold text-base text-slate-900 leading-snug">{{ rel.title }}</span>
                      <span class="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">
                        Read guide <mat-icon class="text-sm">arrow_forward</mat-icon>
                      </span>
                    </a>
                  }
                </div>
              </section>
            }
          </article>
        } @else {
          <!-- /resources EDUCATIONAL LIBRARY HUB -->
          <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
            <div class="max-w-3xl space-y-3">
              <nav class="flex items-center gap-2 text-sm text-slate-600" aria-label="Breadcrumb">
                <a routerLink="/" class="hover:text-teal-800">Home</a>
                <span>/</span>
                <span class="text-slate-900 font-medium">Educational Resources</span>
              </nav>
              <h1 class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                Medication Safety &amp; Pharmacogenomics Guides
              </h1>
              <p class="text-base sm:text-lg text-slate-700 leading-relaxed">
                Plain-English educational guides covering drug interactions, CYP450 genetics, FDA adverse event reporting, and preparing clear questions for your physician or pharmacist.
              </p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
              @for (item of allGuides; track item.slug) {
                <a
                  [routerLink]="item.path"
                  class="rounded-2xl bg-white border border-slate-200 hover:border-teal-600 p-6 transition-colors flex flex-col justify-between">
                  <div>
                    <div class="text-xs font-semibold text-teal-800">{{ item.category }} &middot; {{ item.readTimeMinutes }} min read</div>
                    <h2 class="mt-1.5 text-xl font-bold text-slate-900 leading-snug">{{ item.title }}</h2>
                    <p class="mt-2 text-base text-slate-700 leading-relaxed">{{ item.summary }}</p>
                  </div>
                  <span class="mt-4 inline-flex items-center gap-1 text-base font-semibold text-teal-800">
                    Read full guide <mat-icon class="text-lg">arrow_forward</mat-icon>
                  </span>
                </a>
              }
            </div>
          </div>
        }
      </main>

      <footer class="bg-slate-900 text-slate-300 border-t border-slate-800 py-8">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-sm text-slate-400 leading-relaxed space-y-3">
          <div class="flex flex-wrap gap-x-6 gap-y-2 text-slate-200">
            <a routerLink="/" class="hover:text-white">Free Medication Checker</a>
            <a routerLink="/resources" class="hover:text-white">All Educational Guides</a>
            <a routerLink="/understanding-fda-adverse-event-reports" class="hover:text-white">Understanding FDA FAERS</a>
            <a routerLink="/medication-review-checklist" class="hover:text-white">Medication Review Checklist</a>
          </div>
          <p>
            <strong>Medical Disclaimer:</strong> Educational information only—not medical advice, diagnosis, or treatment. Always consult a licensed physician or pharmacist before starting, stopping, or changing any medication.
          </p>
        </div>
      </footer>
    </div>
  `,
})
export class EducationalGuide implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly analytics = inject(AnalyticsService);

  readonly pricing = PRICING_CONFIG;
  readonly allGuides = SEO_GUIDES;
  readonly currentSlug = signal<string | null>(null);

  readonly article = computed<SeoGuideArticle | null>(() => {
    const slug = this.currentSlug();
    return slug ? SEO_GUIDES_BY_SLUG[slug] || null : null;
  });

  readonly relatedGuides = computed<SeoGuideArticle[]>(() => {
    const art = this.article();
    if (!art) return [];
    return art.relatedSlugs
      .map((s) => SEO_GUIDES_BY_SLUG[s])
      .filter((g): g is SeoGuideArticle => Boolean(g));
  });

  ngOnInit(): void {
    const slugFromData = this.route.snapshot.data['slug'] as string | undefined;
    this.currentSlug.set(slugFromData || null);
    this.applySeoMetadata();

    if (isPlatformBrowser(this.platformId)) {
      const art = this.article();
      const pagePath = art ? art.path : '/resources';
      const pageTitle = art
        ? art.metaTitle
        : 'Medication Safety & Pharmacogenomics Guides | Prescription Screen';
      this.analytics.trackPublicMarketingPageView(pagePath, pageTitle);
      window.scrollTo({ top: 0 });
    }
  }

  ngOnDestroy(): void {
    const existing = this.document.getElementById(JSONLD_SCRIPT_ID);
    if (existing) existing.remove();
  }

  private applySeoMetadata(): void {
    const art = this.article();
    const pageTitle = art
      ? art.metaTitle
      : 'Medication Safety & Pharmacogenomics Guides | Prescription Screen';
    const description = art
      ? art.metaDescription
      : 'Browse evidence-based patient guides on medication interactions, CYP450 pharmacogenomic testing, FDA FAERS adverse event reports, and appointment preparation.';
    const canonicalUrl = `${CANONICAL_ORIGIN}${art ? art.path : '/resources'}`;

    this.titleService.setTitle(pageTitle);
    this.metaService.updateTag({ name: 'description', content: description });
    this.metaService.updateTag({ name: 'robots', content: 'index, follow' });
    this.metaService.updateTag({ property: 'og:title', content: pageTitle });
    this.metaService.updateTag({ property: 'og:description', content: description });
    this.metaService.updateTag({ property: 'og:url', content: canonicalUrl });
    this.metaService.updateTag({ name: 'twitter:title', content: pageTitle });
    this.metaService.updateTag({ name: 'twitter:description', content: description });

    let canonical = this.document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = this.document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      this.document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);

    const existingScript = this.document.getElementById(JSONLD_SCRIPT_ID);
    if (existingScript) existingScript.remove();

    const jsonLd = art
      ? {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Article',
              headline: art.title,
              description: art.metaDescription,
              dateModified: art.updatedDate,
              datePublished: art.updatedDate,
              author: { '@type': 'Organization', name: 'Prescription Screen' },
              publisher: { '@type': 'Organization', name: 'Prescription Screen', url: CANONICAL_ORIGIN },
              mainEntityOfPage: canonicalUrl,
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_ORIGIN}/` },
                { '@type': 'ListItem', position: 2, name: 'Educational Guides', item: `${CANONICAL_ORIGIN}/resources` },
                { '@type': 'ListItem', position: 3, name: art.title, item: canonicalUrl },
              ],
            },
          ],
        }
      : {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Medication Safety & Pharmacogenomics Guides',
          description,
          url: canonicalUrl,
        };

    const script = this.document.createElement('script');
    script.id = JSONLD_SCRIPT_ID;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(jsonLd);
    this.document.head.appendChild(script);
  }
}
