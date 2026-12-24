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
  SEO_GUIDES,
  SEO_GUIDES_BY_SLUG,
  SEO_TOPIC_CLUSTERS,
  getGuidesByCluster,
  type SeoGuideArticle,
  type SeoTopicCluster,
} from '../data/seo-guides.data';
import { AnalyticsService } from '../services/analytics.service';
import { SeoService } from '../services/seo.service';
import { PRICING_CONFIG } from '../config/pricing.config';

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

          <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700" aria-label="Educational guide navigation">
            <a routerLink="/" class="hover:text-teal-800 py-2">Free Checker</a>
            <a routerLink="/resources" class="hover:text-teal-800 py-2 font-semibold text-teal-900">All Guides</a>
            <a routerLink="/pharmacogenomic-testing" class="hover:text-teal-800 py-2">PGx Testing</a>
            <a routerLink="/understanding-fda-adverse-event-reports" class="hover:text-teal-800 py-2">FDA FAERS</a>
            <a routerLink="/methodology" class="hover:text-teal-800 py-2">Methodology</a>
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
        @if (article(); as guide) {
          <!-- SINGLE EDUCATIONAL GUIDE PAGE -->
          <article class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
            <!-- Breadcrumb -->
            <nav class="flex flex-wrap items-center gap-2 text-sm text-slate-600 mb-6" aria-label="Breadcrumb">
              <a routerLink="/" class="hover:text-teal-800">Home</a>
              <span aria-hidden="true">/</span>
              <a routerLink="/resources" class="hover:text-teal-800">Educational Guides</a>
              <span aria-hidden="true">/</span>
              <span class="text-slate-900 font-medium">{{ guide.category }}</span>
            </nav>

            <!-- Article Header -->
            <header class="space-y-4 pb-8 border-b border-slate-200">
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
                <span class="font-semibold text-teal-800">{{ guide.category }}</span>
                <span aria-hidden="true">&middot;</span>
                <span>{{ guide.readTimeMinutes }} min read</span>
                <span aria-hidden="true">&middot;</span>
                <span>Published <time [attr.datetime]="guide.publishedDate">{{ guide.publishedDate }}</time></span>
                <span aria-hidden="true">&middot;</span>
                <span>Updated <time [attr.datetime]="guide.updatedDate">{{ guide.updatedDate }}</time></span>
              </div>
              <h1 class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
                {{ guide.title }}
              </h1>
              <p class="text-base sm:text-lg text-slate-700 leading-relaxed">
                {{ guide.summary }}
              </p>
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 pt-1">
                <span>
                  By <strong class="text-slate-800">{{ guide.authorName }}</strong>
                </span>
                <a routerLink="/editorial-policy" class="text-teal-800 hover:text-teal-950 underline underline-offset-2">
                  Editorial &amp; Sourcing Standards
                </a>
                <a routerLink="/methodology" class="text-teal-800 hover:text-teal-950 underline underline-offset-2">
                  Evidence Methodology
                </a>
              </div>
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

            <!-- YMYL Evidence & FAERS Caveat Notice -->
            <aside class="mt-8 rounded-2xl bg-slate-100/90 border border-slate-200 p-5 text-sm text-slate-700 leading-relaxed space-y-1.5">
              <div class="font-bold text-slate-900 flex items-center gap-1.5">
                <mat-icon class="text-base text-teal-700">verified_user</mat-icon>
                <span>Evidence Scope &amp; Safety Reminder</span>
              </div>
              <p>
                This guide summarizes primary public regulatory and pharmacogenetic documentation (FDA, DailyMed, CPIC, PharmGKB/ClinPGx, and peer-reviewed publications) for educational appointment preparation. Post-market adverse event reports (FAERS) reflect spontaneous reporting signals and do not prove causation or personal risk. Never start, stop, or adjust a medication without your physician or pharmacist.
                <a routerLink="/methodology" class="text-teal-800 hover:text-teal-950 font-semibold underline underline-offset-2 ml-1">Read our Methodology</a>.
              </p>
            </aside>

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
                (click)="trackCta('banner_checker')"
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
                      <div>
                        <span class="text-xs font-semibold text-teal-800">{{ rel.category }}</span>
                        <div class="mt-1 font-bold text-base text-slate-900 leading-snug">{{ rel.title }}</div>
                      </div>
                      <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">
                        Read guide <mat-icon class="text-sm">arrow_forward</mat-icon>
                      </span>
                    </a>
                  }
                </div>
              </section>
            }

            <!-- Topic Cluster Sibling Links -->
            @if (clusterSiblingGuides().length > 0 && currentCluster(); as cluster) {
              <section class="mt-8 pt-6 border-t border-slate-200">
                <h2 class="text-base font-bold text-slate-900">More in {{ cluster.name }}</h2>
                <div class="mt-3 flex flex-wrap gap-2.5">
                  @for (sib of clusterSiblingGuides(); track sib.slug) {
                    <a
                      [routerLink]="sib.path"
                      class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:border-teal-600 text-sm font-medium text-slate-800 hover:text-teal-900 transition-colors">
                      <span>{{ sib.title }}</span>
                      <mat-icon class="text-sm text-teal-700">arrow_forward</mat-icon>
                    </a>
                  }
                </div>
              </section>
            }
          </article>
        } @else {
          <!-- /resources EDUCATIONAL LIBRARY HUB ORGANIZED BY TOPIC CLUSTERS -->
          <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
            <header class="max-w-3xl space-y-3">
              <nav class="flex items-center gap-2 text-sm text-slate-600" aria-label="Breadcrumb">
                <a routerLink="/" class="hover:text-teal-800">Home</a>
                <span aria-hidden="true">/</span>
                <span class="text-slate-900 font-medium">Educational Resources</span>
              </nav>
              <h1 class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
                Medication Safety &amp; Pharmacogenomics Guides
              </h1>
              <p class="text-base sm:text-lg text-slate-700 leading-relaxed">
                {{ allGuides.length }} plain-English, primary-source educational guides organized into four clinical topic clusters: drug interactions, CYP450 pharmacogenomics, FDA FAERS safety signals, and appointment preparation.
              </p>
              <div class="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-sm font-medium">
                <a routerLink="/methodology" class="text-teal-800 hover:text-teal-950 underline underline-offset-2">Evidence Methodology</a>
                <a routerLink="/editorial-policy" class="text-teal-800 hover:text-teal-950 underline underline-offset-2">Editorial Policy</a>
                <a routerLink="/privacy-policy" class="text-teal-800 hover:text-teal-950 underline underline-offset-2">Privacy &amp; Data Handling</a>
              </div>
            </header>

            @for (cluster of topicClusters; track cluster.id) {
              <section class="space-y-4">
                <div class="max-w-3xl border-b border-slate-200 pb-3">
                  <h2 class="text-2xl font-bold text-slate-900 tracking-tight">{{ cluster.name }}</h2>
                  <p class="mt-1 text-base text-slate-600 leading-relaxed">{{ cluster.description }}</p>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                  @for (item of guidesForCluster(cluster.id); track item.slug) {
                    <a
                      [routerLink]="item.path"
                      class="rounded-2xl bg-white border border-slate-200 hover:border-teal-600 p-6 transition-colors flex flex-col justify-between">
                      <div>
                        <div class="text-xs font-semibold text-teal-800">
                          {{ item.category }} &middot; {{ item.readTimeMinutes }} min read &middot; Updated {{ item.updatedDate }}
                        </div>
                        <h3 class="mt-1.5 text-xl font-bold text-slate-900 leading-snug">{{ item.title }}</h3>
                        <p class="mt-2 text-base text-slate-700 leading-relaxed">{{ item.summary }}</p>
                      </div>
                      <span class="mt-4 inline-flex items-center gap-1 text-base font-semibold text-teal-800">
                        Read full guide <mat-icon class="text-lg">arrow_forward</mat-icon>
                      </span>
                    </a>
                  }
                </div>
              </section>
            }

            <!-- Hub CTA Banner -->
            <section class="rounded-2xl bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div class="space-y-1.5">
                <h2 class="text-xl sm:text-2xl font-bold text-white">Ready to Check Your Own Medication List?</h2>
                <p class="text-sm sm:text-base text-slate-200 leading-relaxed">
                  Start with our free medication interaction and FDA adverse-event checker—no account, credit card, or DNA test required. Optional {{ pricing.displayShort }} Physician Discussion Packet PDF.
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
          </div>
        }
      </main>

      <footer class="bg-slate-900 text-slate-300 border-t border-slate-800 py-8">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-sm text-slate-400 leading-relaxed space-y-3">
          <div class="flex flex-wrap gap-x-6 gap-y-2 text-slate-200">
            <a routerLink="/" class="hover:text-white">Free Medication Checker</a>
            <a routerLink="/resources" class="hover:text-white">All Educational Guides</a>
            <a routerLink="/methodology" class="hover:text-white">Methodology</a>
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
export class EducationalGuide implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly seo = inject(SeoService);
  private readonly analytics = inject(AnalyticsService);

  readonly pricing = PRICING_CONFIG;
  readonly allGuides = SEO_GUIDES;
  readonly topicClusters = SEO_TOPIC_CLUSTERS;
  readonly currentSlug = signal<string | null>(null);

  readonly article = computed<SeoGuideArticle | null>(() => {
    const slug = this.currentSlug();
    return slug ? SEO_GUIDES_BY_SLUG[slug] || null : null;
  });

  readonly currentCluster = computed<SeoTopicCluster | null>(() => {
    const art = this.article();
    if (!art) return null;
    return SEO_TOPIC_CLUSTERS.find((c) => c.id === art.clusterId) || null;
  });

  readonly relatedGuides = computed<SeoGuideArticle[]>(() => {
    const art = this.article();
    if (!art) return [];
    return art.relatedSlugs
      .map((s) => SEO_GUIDES_BY_SLUG[s])
      .filter((g): g is SeoGuideArticle => Boolean(g));
  });

  readonly clusterSiblingGuides = computed<SeoGuideArticle[]>(() => {
    const art = this.article();
    if (!art) return [];
    const relatedSet = new Set(art.relatedSlugs);
    return getGuidesByCluster(art.clusterId).filter(
      (g) => g.slug !== art.slug && !relatedSet.has(g.slug)
    );
  });

  guidesForCluster(clusterId: SeoTopicCluster['id']): SeoGuideArticle[] {
    return getGuidesByCluster(clusterId);
  }

  ngOnInit(): void {
    const sub = this.route.data.subscribe((data) => {
      const slugFromData = data['slug'] as string | undefined;
      this.currentSlug.set(slugFromData || null);
      this.applySeoMetadata();

      if (isPlatformBrowser(this.platformId)) {
        const art = this.article();
        const pagePath = art ? art.path : '/resources';
        const pageTitle = art
          ? art.metaTitle
          : 'Medication Safety & Pharmacogenomics Guides | Prescription Screen';
        this.analytics.capturePublicAttribution(pagePath);
        this.analytics.trackPublicMarketingPageView(pagePath, pageTitle);
        window.scrollTo({ top: 0 });
      }
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  trackCta(ctaType: 'header_checker' | 'banner_checker'): void {
    const art = this.article();
    this.analytics.trackGuideCtaClicked(art ? art.slug : 'resources_hub', ctaType);
  }

  private applySeoMetadata(): void {
    const art = this.article();
    if (art) {
      this.seo.applyRouteSeo({
        title: art.metaTitle,
        description: art.metaDescription,
        path: art.path,
        ogType: 'article',
        publishedTime: art.publishedDate,
        modifiedTime: art.updatedDate,
        articleSection: art.category,
        jsonLd: this.seo.buildGuideArticleJsonLd(art),
      });
    } else {
      this.seo.applyRouteSeo({
        title: 'Medication Safety & Pharmacogenomics Guides | Prescription Screen',
        description:
          'Browse 14 evidence-based patient guides covering medication interactions, CYP450 pharmacogenomic testing, FDA FAERS adverse event reports, and doctor visit preparation.',
        path: '/resources',
        ogType: 'website',
        jsonLd: this.seo.buildResourcesHubJsonLd(this.allGuides),
      });
    }
  }
}
