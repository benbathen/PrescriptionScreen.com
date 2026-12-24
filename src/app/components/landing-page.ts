import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { AnalyticsService } from '../services/analytics.service';
import { PRICING_CONFIG } from '../config/pricing.config';
import { SEO_GUIDES } from '../data/seo-guides.data';
import {
  AutocompleteDrugRecord,
  searchLocalMedicationAutocomplete,
} from '../utils/medication-autocomplete';

export const HOMEPAGE_FAQS = [
  {
    q: 'Do I need a DNA test or medical records to start?',
    a: 'No. You can enter your medications directly on this page and view free preliminary results right away—including potential drug interactions, important safety warnings, basic FDA adverse event information, and whether genetic guidelines exist for your medications. Uploading a DNA report or medical record is completely optional.',
  },
  {
    q: 'What is included for free versus the $20 personalized report?',
    a: 'The free screen covers manual medication entry, drug-drug interaction screening, essential safety warnings, basic openFDA adverse event summaries, and genetic guideline availability. The optional $20 one-time report provides a professionally formatted, printable Physician Discussion Packet PDF with detailed pharmacogenomic explanations (when supported test results are provided), statistical adverse event tables, organized scientific citations, and tailored questions for your doctor or pharmacist.',
  },
  {
    q: 'Is the $20 report a subscription?',
    a: 'No. It is a single $20.00 USD one-time payment processed securely via Stripe, with no subscription and no recurring charges.',
  },
  {
    q: 'How is my health information handled?',
    a: 'Uploaded PDF records and supported DNA files are parsed locally in your browser without requiring an account or storing your documents in a server database. When looking up live public medical data, generic medication names (without your name or personal identifiers) are queried through our server to openFDA, Health Canada, DailyMed, and PharmGKB/ClinPGx. Payments use anonymous purchase references only.',
  },
  {
    q: 'What does an FDA adverse event signal mean?',
    a: 'The FDA Adverse Event Reporting System (FAERS) collects real-world side-effect reports from patients, clinicians, and manufacturers. Reporting frequencies and statistical ratios such as PRR highlight topics to discuss with your clinician, but they do not prove causation or measure your individual chance of having a side effect.',
  },
  {
    q: 'Does Prescription Screen provide medical advice?',
    a: 'No. Prescription Screen is an educational research and appointment-preparation tool. Never start, stop, or adjust any medication without consulting a licensed physician or pharmacist.',
  },
];

export interface LandingMedicationEntry {
  name: string;
  dosage: string;
  genericName?: string;
}

export type DemoScenarioId = 'polypharmacy' | 'pgx' | 'visit_prep';

interface MedicationSuggestion {
  key: string;
  label: string;
  genericName: string;
  brandSummary: string;
  source: 'catalog' | 'openfda';
}

@Component({
  selector: 'app-landing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, RouterLink],
  host: {
    '(document:keydown.escape)': 'onEscapePressed()',
  },
  template: `
    <div class="min-h-screen flex flex-col bg-[#f7faf9] text-slate-900 font-sans antialiased selection:bg-teal-100 selection:text-teal-950 overflow-x-clip">
      <!-- Top Navigation Bar -->
      <header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between min-h-[68px] gap-3 lg:gap-6">
            <!-- Brand -->
            <a
              href="#checker"
              (click)="scrollToSection($event, 'checker')"
              class="flex items-center gap-2.5 whitespace-nowrap shrink-0 py-2 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 rounded-lg">
              <div class="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shadow-xs">
                <mat-icon class="text-xl">local_hospital</mat-icon>
              </div>
              <span class="font-bold text-lg sm:text-xl text-slate-900 tracking-tight">Prescription Screen</span>
            </a>

            <!-- Desktop Navigation -->
            <nav class="hidden lg:flex items-center gap-6 text-[15px] font-medium text-slate-700" aria-label="Primary navigation">
              <a href="#how-it-works" (click)="scrollToSection($event, 'how-it-works')" class="hover:text-teal-800 transition-colors py-2 whitespace-nowrap">
                How It Works
              </a>
              <a href="#free-vs-report" (click)="scrollToSection($event, 'free-vs-report')" class="hover:text-teal-800 transition-colors py-2 whitespace-nowrap">
                Free vs. {{ pricing.displayShort }} Report
              </a>
              <a href="#sources" (click)="scrollToSection($event, 'sources')" class="hover:text-teal-800 transition-colors py-2 whitespace-nowrap">
                Sources
              </a>
              <a href="#privacy" (click)="scrollToSection($event, 'privacy')" class="hover:text-teal-800 transition-colors py-2 whitespace-nowrap">
                Privacy
              </a>
              <a routerLink="/resources" class="hover:text-teal-800 transition-colors py-2 whitespace-nowrap">
                Guides
              </a>
              <a href="#faq" (click)="scrollToSection($event, 'faq')" class="hover:text-teal-800 transition-colors py-2 whitespace-nowrap">
                FAQ
              </a>
            </nav>

            <!-- Right Actions -->
            <div class="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                (click)="openDemoPicker()"
                class="hidden sm:inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                <mat-icon class="text-lg text-teal-700">visibility</mat-icon>
                <span>Try an Example</span>
              </button>
              <button
                type="button"
                (click)="onStartEmptyScreen()"
                class="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-xs transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">
                <span>Check Free</span>
                <mat-icon class="text-lg">arrow_forward</mat-icon>
              </button>
              <button
                type="button"
                (click)="toggleMobileMenu()"
                [attr.aria-expanded]="mobileMenuOpen()"
                aria-label="Toggle navigation menu"
                class="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                <mat-icon>{{ mobileMenuOpen() ? 'close' : 'menu' }}</mat-icon>
              </button>
            </div>
          </div>

          <!-- Mobile Navigation Drawer -->
          @if (mobileMenuOpen()) {
            <nav class="lg:hidden border-t border-slate-200 py-3 space-y-1" aria-label="Mobile navigation">
              <a href="#how-it-works" (click)="scrollToSection($event, 'how-it-works'); closeMobileMenu()" class="flex items-center min-h-[44px] px-3 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-100">
                How It Works
              </a>
              <a href="#free-vs-report" (click)="scrollToSection($event, 'free-vs-report'); closeMobileMenu()" class="flex items-center min-h-[44px] px-3 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-100">
                Free vs. {{ pricing.displayShort }} Report
              </a>
              <a href="#sources" (click)="scrollToSection($event, 'sources'); closeMobileMenu()" class="flex items-center min-h-[44px] px-3 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-100">
                Scientific Sources
              </a>
              <a href="#privacy" (click)="scrollToSection($event, 'privacy'); closeMobileMenu()" class="flex items-center min-h-[44px] px-3 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-100">
                Privacy &amp; Data Handling
              </a>
              <a routerLink="/resources" (click)="closeMobileMenu()" class="flex items-center min-h-[44px] px-3 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-100">
                Educational Guides
              </a>
              <a href="#faq" (click)="scrollToSection($event, 'faq'); closeMobileMenu()" class="flex items-center min-h-[44px] px-3 rounded-lg text-base font-medium text-slate-800 hover:bg-slate-100">
                FAQ
              </a>
              <div class="pt-2 border-t border-slate-200">
                <button
                  type="button"
                  (click)="closeMobileMenu(); openDemoPicker()"
                  class="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold text-base cursor-pointer">
                  <mat-icon class="text-teal-700">visibility</mat-icon>
                  <span>Try a Fictional Example</span>
                </button>
              </div>
            </nav>
          }
        </div>
      </header>

      <!-- Main Content -->
      <main class="flex-1">
        <!-- HERO: Above-the-Fold Medication Checker + Autoplaying Explainer Video -->
        <section id="checker" class="bg-gradient-to-b from-white via-[#f4f9f9] to-[#eef5f5] border-b border-slate-200/80">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-10 sm:pt-9 sm:pb-12">
            <div class="text-center max-w-3xl mx-auto space-y-2.5">
              <h1 class="text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold text-slate-900 tracking-tight leading-[1.12] [text-wrap:balance]">
                Could Your Medications Be Causing Problems?
              </h1>
              <p class="text-base sm:text-lg text-slate-700 leading-relaxed">
                Check your medications for potential interactions, reported side effects, and genetic factors that may affect how your body processes prescription drugs.
              </p>
            </div>

            <!-- Side-by-Side Above-the-Fold Grid (Video visible immediately on desktop & mobile) -->
            <div class="mt-6 sm:mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-start">
              <!-- Video Column (First on mobile, right column on desktop) -->
              <div id="walkthrough" class="order-1 lg:order-2 lg:col-span-6">
                <div class="w-full rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
                  <div class="relative w-full aspect-video bg-slate-950 overflow-hidden">
                    @if (!videoLoadError()) {
                      <video
                        #introVideo
                        class="absolute inset-0 w-full h-full object-cover bg-slate-950"
                        [src]="introVideoUrl"
                        [poster]="introVideoPosterUrl"
                        [muted]="isVideoMuted()"
                        autoplay
                        playsinline
                        loop
                        controls
                        preload="metadata"
                        aria-label="Prescription Screen product explainer video"
                        (volumechange)="onVideoVolumeChange($event)"
                        (error)="onIntroVideoError()">
                        Your browser does not support HTML5 video playback.
                      </video>

                      @if (isVideoMuted()) {
                        <button
                          type="button"
                          (click)="unmuteIntroVideo()"
                          aria-label="Turn on sound and restart video from the beginning"
                          class="absolute top-3 right-3 z-10 inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-950/85 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold border border-white/25 shadow-md backdrop-blur-xs transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-400">
                          <mat-icon class="text-base">volume_off</mat-icon>
                          <span>Turn On Sound</span>
                        </button>
                      }
                    } @else {
                      <div class="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-900 text-slate-200">
                        <div class="w-14 h-14 rounded-2xl bg-teal-700/20 border border-teal-500/30 text-teal-300 flex items-center justify-center mb-3">
                          <mat-icon class="text-3xl">smart_display</mat-icon>
                        </div>
                        <p class="text-sm sm:text-base font-semibold text-white">Walkthrough Video Ready on Production Server</p>
                        <p class="mt-1 text-xs sm:text-sm text-slate-400 max-w-md">
                          Self-hosted video loads from <code class="text-teal-300">/assets/video/intro_compressed.mp4</code> via Nginx without YouTube UI or third-party trackers.
                        </p>
                      </div>
                    }
                  </div>
                  <div class="px-4 py-3 sm:px-5 sm:py-3.5 bg-white border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div class="min-w-0">
                      <p class="text-sm font-bold text-slate-900">See How a Medication Review Works</p>
                      <p class="text-xs text-slate-600">
                        Turn on sound to restart from 0:00 and hear how Prescription Screen works.
                      </p>
                    </div>
                    <button
                      type="button"
                      (click)="openSampleModal()"
                      class="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold text-xs sm:text-sm transition-colors cursor-pointer">
                      <mat-icon class="text-base text-teal-700">description</mat-icon>
                      <span>Preview Sample Report</span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Working Medication Checker Card (Second on mobile, left column on desktop) -->
              <div class="order-2 lg:order-1 lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3.5 border-b border-slate-100">
                  <div>
                    <h2 class="text-lg sm:text-xl font-bold text-slate-900">Start Your Free Medication Check</h2>
                    <p class="text-sm text-slate-600">
                      Enter one or more prescription or OTC medications (brand or generic).
                    </p>
                  </div>
                  @if (medications().length > 0) {
                    <button
                      type="button"
                      (click)="clearAllMedications()"
                      class="self-start sm:self-auto inline-flex items-center gap-1 min-h-[40px] px-2.5 text-sm font-semibold text-slate-600 hover:text-red-700 transition-colors cursor-pointer">
                      <mat-icon class="text-base">delete_sweep</mat-icon>
                      <span>Clear All ({{ medications().length }})</span>
                    </button>
                  }
                </div>

                <!-- Medication Input + Autocomplete Form -->
                <div class="mt-4 space-y-3">
                  <!-- Drug Name Search Field with Autocomplete -->
                  <div class="relative">
                    <label for="hero-med-input" class="block text-sm font-semibold text-slate-800 mb-1">
                      Medication Name (Brand or Generic)
                    </label>
                    <div class="relative">
                      <input
                        #heroMedInput
                        id="hero-med-input"
                        type="text"
                        (input)="onMedQueryInput($event)"
                        (keydown)="onMedInputKeydown($event)"
                        (focus)="onMedInputFocus()"
                        (blur)="onMedInputBlur()"
                        role="combobox"
                        autocomplete="off"
                        aria-autocomplete="list"
                        [attr.aria-expanded]="showSuggestions() && (suggestions().length > 0 || isSearchingOpenFda())"
                        aria-controls="hero-med-suggestions"
                        [attr.aria-activedescendant]="activeSuggestionIndex() >= 0 ? 'hero-med-opt-' + activeSuggestionIndex() : null"
                        placeholder="e.g., Effexor, Escitalopram, Lexapro, Lisinopril, Warfarin..."
                        class="w-full min-h-[46px] pl-10 pr-4 py-2 rounded-xl border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20" />
                      <mat-icon class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xl pointer-events-none">search</mat-icon>
                    </div>

                    <!-- Autocomplete Dropdown -->
                    @if (showSuggestions() && (suggestions().length > 0 || isSearchingOpenFda() || (medQuery().trim().length >= 2 && hasCompletedSearch()))) {
                      <ul
                        id="hero-med-suggestions"
                        role="listbox"
                        aria-label="Medication suggestions"
                        class="absolute left-0 right-0 mt-1.5 z-30 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-md divide-y divide-slate-100">
                        @for (opt of suggestions(); track opt.key; let idx = $index) {
                          <li
                            [id]="'hero-med-opt-' + idx"
                            role="option"
                            [attr.aria-selected]="activeSuggestionIndex() === idx"
                            (mousedown)="selectSuggestion($event, opt)"
                            [class]="activeSuggestionIndex() === idx ? 'bg-teal-50 text-teal-950' : 'bg-white text-slate-900 hover:bg-slate-50'"
                            class="px-4 py-3 cursor-pointer flex items-center justify-between gap-3 min-h-[44px]">
                            <div class="min-w-0">
                              <div class="text-base font-semibold truncate">{{ opt.label }}</div>
                              @if (opt.brandSummary) {
                                <div class="text-xs text-slate-600 truncate">{{ opt.brandSummary }}</div>
                              }
                            </div>
                            <span class="text-xs font-medium text-slate-500 shrink-0">
                              {{ opt.source === 'catalog' ? 'Clinical Catalog' : 'FDA Index' }}
                            </span>
                          </li>
                        }
                        @if (isSearchingOpenFda()) {
                          <li class="px-4 py-2.5 text-xs text-slate-500 flex items-center gap-2">
                            <mat-icon class="text-sm animate-spin text-teal-700">progress_activity</mat-icon>
                            <span>Searching FDA medication index...</span>
                          </li>
                        } @else if (suggestions().length === 0 && medQuery().trim().length >= 2) {
                          <li
                            role="option"
                            aria-selected="false"
                            (mousedown)="selectCustomTypedMedication($event)"
                            class="px-4 py-3 cursor-pointer flex items-center justify-between gap-3 min-h-[44px] bg-white hover:bg-slate-50 text-slate-800">
                            <div class="min-w-0">
                              <div class="text-sm font-semibold truncate">Add "{{ medQuery().trim() }}"</div>
                              <div class="text-xs text-slate-500 truncate">No exact match found — use your entered medication name</div>
                            </div>
                            <span class="text-xs font-semibold text-teal-700 shrink-0">Add</span>
                          </li>
                        }
                      </ul>
                    }
                  </div>

                  <!-- Optional Dosage + Add Medication Row -->
                  <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div class="sm:col-span-7">
                      <label for="hero-dosage-input" class="block text-sm font-semibold text-slate-800 mb-1">
                        Dosage <span class="font-normal text-slate-500">(Optional)</span>
                      </label>
                      <input
                        #heroDosageInput
                        id="hero-dosage-input"
                        type="text"
                        (input)="onDosageInput($event)"
                        (blur)="onDosageBlur()"
                        (keydown.enter)="addCurrentMedication()"
                        placeholder="e.g., 10 mg daily"
                        class="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20" />
                    </div>
                    <div class="sm:col-span-5">
                      <button
                        type="button"
                        (click)="addCurrentMedication()"
                        class="w-full inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 py-2 rounded-xl border border-teal-700 bg-teal-50/70 hover:bg-teal-100/80 text-teal-900 text-sm sm:text-base font-semibold transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                        <mat-icon class="text-lg">add</mat-icon>
                        <span>Add Medication</span>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Validation message if user submits empty -->
                @if (checkerMessage()) {
                  <p role="alert" class="mt-3 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                    {{ checkerMessage() }}
                  </p>
                }

                <!-- Added Medications List -->
                @if (medications().length > 0) {
                  <div class="mt-4 pt-3.5 border-t border-slate-100">
                    <p class="text-sm font-semibold text-slate-700 mb-2">
                      Medications Ready to Check ({{ medications().length }})
                    </p>
                    <ul class="flex flex-wrap gap-2" aria-label="Entered medications">
                      @for (med of medications(); track med.name; let i = $index) {
                        <li class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 pl-3 pr-1 py-1 text-sm text-slate-900">
                          <span class="font-semibold">{{ med.name }}</span>
                          @if (med.dosage) {
                            <span class="text-slate-600 text-xs">&middot; {{ med.dosage }}</span>
                          }
                          <button
                            type="button"
                            (click)="removeMedication(i)"
                            [attr.aria-label]="'Remove ' + med.name"
                            class="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer">
                            <mat-icon class="text-base">close</mat-icon>
                          </button>
                        </li>
                      }
                    </ul>
                  </div>
                } @else {
                  <!-- Helpful quick-fill starter options -->
                  <div class="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs sm:text-sm text-slate-600">
                    <span class="font-medium text-slate-700">Commonly checked:</span>
                    @for (common of quickCommonMeds; track common) {
                      <button
                        type="button"
                        (click)="quickAddMedication(common)"
                        class="min-h-[32px] px-2.5 py-0.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 text-slate-800 font-medium transition-colors cursor-pointer">
                        + {{ common }}
                      </button>
                    }
                  </div>
                }

                <!-- Primary & Secondary Conversion CTAs -->
                <div class="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    (click)="submitFreeCheck()"
                    class="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm sm:text-base shadow-xs transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">
                    <mat-icon class="text-xl shrink-0">fact_check</mat-icon>
                    <span>Check My Medications &mdash; FREE</span>
                  </button>
                  <button
                    type="button"
                    (click)="openDemoPicker()"
                    class="sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold text-sm sm:text-base transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                    <mat-icon class="text-lg text-teal-700 shrink-0">play_lesson</mat-icon>
                    <span>Try an Example</span>
                  </button>
                </div>

                <!-- Trust Sub-Line (Directly Beneath Buttons) -->
                <p class="mt-3 text-center text-xs sm:text-sm text-slate-600 leading-relaxed">
                  No credit card required &middot; No DNA test required &middot; No account required &middot; Optional {{ pricing.displayShort }} report
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 3: How It Works (4 Simple Steps) -->
        <section id="how-it-works" class="scroll-mt-20 bg-white border-y border-slate-200/80 py-14 sm:py-18">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="max-w-2xl">
              <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">How It Works</h2>
              <p class="mt-2.5 text-base text-slate-700 leading-relaxed">
                Start with just your medication names. Add medical records or genetic reports only if you have them.
              </p>
            </div>

            <div class="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div class="rounded-2xl border border-slate-200 bg-[#f9fbfb] p-6">
                <div class="w-10 h-10 rounded-lg bg-teal-700 text-white font-bold text-base flex items-center justify-center">1</div>
                <h3 class="mt-4 text-lg font-bold text-slate-900">Enter Your Medications</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  Type brand or generic names manually. Add as many prescriptions or over-the-counter medications as needed.
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 bg-[#f9fbfb] p-6">
                <div class="w-10 h-10 rounded-lg bg-slate-900 text-white font-bold text-base flex items-center justify-center">2</div>
                <h3 class="mt-4 text-lg font-bold text-slate-900">Add Records (Optional)</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  Optionally upload a PDF medication summary or supported pharmacogenomic / DNA file—or skip directly to your results.
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 bg-[#f9fbfb] p-6">
                <div class="w-10 h-10 rounded-lg bg-teal-700 text-white font-bold text-base flex items-center justify-center">3</div>
                <h3 class="mt-4 text-lg font-bold text-slate-900">Review Free Findings</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  View potential drug interactions, important safety warnings, basic openFDA adverse event summaries, and genetic guideline availability at no cost.
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 bg-[#f9fbfb] p-6">
                <div class="w-10 h-10 rounded-lg bg-slate-900 text-white font-bold text-base flex items-center justify-center">4</div>
                <h3 class="mt-4 text-lg font-bold text-slate-900">Optional {{ pricing.displayShort }} Report</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  If you want an organized, printable Physician Discussion Packet with full references and tailored questions, unlock it for a one-time {{ pricing.displayShort }} fee.
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 4: What You Get for Free vs. What's Included in the $20 Report -->
        <section id="free-vs-report" class="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18">
          <div class="max-w-3xl">
            <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Start Free. Upgrade Only If You Want the Complete Printable Report.
            </h2>
            <p class="mt-2.5 text-base text-slate-700 leading-relaxed">
              Essential safety warnings and potential drug interactions are never hidden behind a paywall. The {{ pricing.displayShort }} report pays for detailed research organization, personalized pharmacogenomic depth (when provided), statistical breakdown, and a clinician-ready PDF.
            </p>
          </div>

          <div class="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            <!-- Free Card -->
            <div class="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div class="flex items-baseline justify-between gap-4 pb-4 border-b border-slate-100">
                  <h3 class="text-xl sm:text-2xl font-bold text-slate-900">What You Get for Free</h3>
                  <span class="text-2xl font-extrabold text-teal-800">$0</span>
                </div>
                <ul class="mt-5 space-y-3 text-base text-slate-700">
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Enter and review multiple medications with brand/generic autocomplete</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Identify potential drug-drug interactions using supported clinical rules</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>View important safety warnings and cumulative organ-system precautions</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Basic openFDA FAERS adverse event reporting summaries</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>See which of your medications have published CPIC genetic guidelines</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Explore interactive fictional patient examples before entering your own list</span>
                  </li>
                </ul>
              </div>
              <div class="mt-7 pt-5 border-t border-slate-100">
                <a
                  href="#checker"
                  (click)="scrollToSection($event, 'checker')"
                  class="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl border border-teal-700 text-teal-800 hover:bg-teal-50 font-bold text-base transition-colors">
                  <span>Check My Medications &mdash; FREE</span>
                </a>
              </div>
            </div>

            <!-- $20 Report Card -->
            <div class="rounded-2xl bg-slate-900 text-white border border-slate-800 p-6 sm:p-8 flex flex-col justify-between shadow-sm">
              <div>
                <div class="flex items-baseline justify-between gap-4 pb-4 border-b border-slate-700">
                  <div>
                    <h3 class="text-xl sm:text-2xl font-bold text-white">What's Included in the {{ pricing.displayShort }} Report</h3>
                    <p class="mt-1 text-sm text-teal-300 font-medium">{{ pricing.termsLabel }}</p>
                  </div>
                  <span class="text-3xl font-extrabold text-white shrink-0">{{ pricing.displayShort }}</span>
                </div>
                <ul class="mt-5 space-y-3 text-base text-slate-200">
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-400 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Comprehensive, structured Physician Discussion Packet formatted for printing and PDF download</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-400 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Detailed pharmacogenomic enzyme &amp; drug-gene explanations (when supported DNA or PGx results are provided)</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-400 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Detailed openFDA FAERS statistical disproportionality (PRR) &amp; multi-database adverse event tables</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-400 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Organized CPIC clinical guideline and peer-reviewed reference citations</span>
                  </li>
                  <li class="flex items-start gap-3">
                    <mat-icon class="text-teal-400 text-xl shrink-0 mt-0.5">check_circle</mat-icon>
                    <span>Personalized, plain-English questions tailored to your medications to ask your doctor or pharmacist</span>
                  </li>
                </ul>
              </div>
              <div class="mt-7 pt-5 border-t border-slate-700 flex flex-col sm:flex-row gap-3">
                <a
                  href="#checker"
                  (click)="scrollToSection($event, 'checker')"
                  class="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-base transition-colors">
                  <span>Start Free Screen First</span>
                </a>
                <button
                  type="button"
                  (click)="openSampleModal()"
                  class="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl border border-slate-600 hover:bg-slate-800 text-white font-semibold text-base transition-colors cursor-pointer">
                  <span>Preview Sample</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 5: How We Analyze Information (Scientific Accuracy & Scope) -->
        <section id="methodology" class="bg-white border-y border-slate-200/80 py-14 sm:py-18">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="max-w-3xl">
              <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">How We Analyze Information</h2>
              <p class="mt-2.5 text-base text-slate-700 leading-relaxed">
                Medication safety involves distinct types of evidence. We separate each category clearly so you and your clinician know what is established, what is a reporting signal, and what requires professional judgment.
              </p>
            </div>

            <div class="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div class="rounded-2xl border border-slate-200 p-6">
                <h3 class="text-lg font-bold text-slate-900">1. Drug-Drug Interactions</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  Screens medication pairs against documented pharmacokinetic and pharmacodynamic interaction rules (such as CYP450 enzyme inhibition, bleeding risk, serotonin toxicity, and QT prolongation).
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 p-6">
                <h3 class="text-lg font-bold text-slate-900">2. Pharmacogenomic Guidelines</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  References published Clinical Pharmacogenetics Implementation Consortium (CPIC) and PharmGKB/ClinPGx evidence. If no DNA test is uploaded, genetic pathways are marked <strong>Not Tested</strong>—never assumed normal.
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 p-6">
                <h3 class="text-lg font-bold text-slate-900">3. FDA Adverse Event Reports (FAERS)</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  Queries public openFDA FAERS reports to show frequently reported side effects. Voluntary adverse event reports do not prove that a drug caused the reported event.
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 p-6">
                <h3 class="text-lg font-bold text-slate-900">4. Statistical Disproportionality Signals</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  Metrics such as Proportional Reporting Ratio (PRR) compare how often a reaction is reported for one medication versus others in a database. They are research signals, not personal risk probabilities.
                </p>
              </div>
              <div class="rounded-2xl border border-slate-200 p-6 md:col-span-2">
                <h3 class="text-lg font-bold text-slate-900">5. Not Individual Medical Advice</h3>
                <p class="mt-2 text-base text-slate-700 leading-relaxed">
                  Prescription Screen is an educational research and appointment-preparation tool. Only your licensed physician or pharmacist can evaluate your full medical history, lab values, and clinical needs. Never stop, start, or change a dose without medical supervision.
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 6: Our Scientific Sources -->
        <section id="sources" class="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18">
          <div class="max-w-3xl">
            <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Our Scientific Sources</h2>
            <p class="mt-2.5 text-base text-slate-700 leading-relaxed">
              Every screening check draws from established public pharmacovigilance and clinical pharmacogenetics repositories.
            </p>
          </div>

          <div class="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <a href="https://cpicpgx.org/guidelines/" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-white border border-slate-200 hover:border-teal-500 p-5 transition-colors flex flex-col justify-between">
              <div>
                <h3 class="font-bold text-base text-slate-900">CPIC Guidelines</h3>
                <p class="mt-1.5 text-sm text-slate-600 leading-relaxed">Peer-reviewed gene-drug prescribing guidelines for CYP450 and transporter genes.</p>
              </div>
              <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">cpicpgx.org <mat-icon class="text-sm">open_in_new</mat-icon></span>
            </a>

            <a href="https://www.pharmgkb.org/" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-white border border-slate-200 hover:border-teal-500 p-5 transition-colors flex flex-col justify-between">
              <div>
                <h3 class="font-bold text-base text-slate-900">PharmGKB / ClinPGx</h3>
                <p class="mt-1.5 text-sm text-slate-600 leading-relaxed">Curated clinical annotations linking genetic variants and drug responses.</p>
              </div>
              <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">pharmgkb.org <mat-icon class="text-sm">open_in_new</mat-icon></span>
            </a>

            <a href="https://open.fda.gov/apis/drug/event/" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-white border border-slate-200 hover:border-teal-500 p-5 transition-colors flex flex-col justify-between">
              <div>
                <h3 class="font-bold text-base text-slate-900">openFDA FAERS</h3>
                <p class="mt-1.5 text-sm text-slate-600 leading-relaxed">U.S. Food and Drug Administration public adverse event and drug labeling datasets.</p>
              </div>
              <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">open.fda.gov <mat-icon class="text-sm">open_in_new</mat-icon></span>
            </a>

            <a href="https://www.canada.ca/en/health-canada/services/drugs-health-products/medeffect-canada/adverse-reaction-database.html" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-white border border-slate-200 hover:border-teal-500 p-5 transition-colors flex flex-col justify-between">
              <div>
                <h3 class="font-bold text-base text-slate-900">Health Canada</h3>
                <p class="mt-1.5 text-sm text-slate-600 leading-relaxed">Canada Vigilance adverse reaction reporting reference data.</p>
              </div>
              <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">canada.ca <mat-icon class="text-sm">open_in_new</mat-icon></span>
            </a>

            <a href="https://dailymed.nlm.nih.gov/dailymed/" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-white border border-slate-200 hover:border-teal-500 p-5 transition-colors flex flex-col justify-between">
              <div>
                <h3 class="font-bold text-base text-slate-900">NIH DailyMed</h3>
                <p class="mt-1.5 text-sm text-slate-600 leading-relaxed">Official FDA-structured product labeling and prescribing safety sections.</p>
              </div>
              <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">dailymed.nlm.nih.gov <mat-icon class="text-sm">open_in_new</mat-icon></span>
            </a>
          </div>
        </section>

        <!-- SECTION 7: Privacy & Data Handling + About Prescription Screen -->
        <section id="privacy" class="scroll-mt-20 bg-white border-y border-slate-200/80 py-14 sm:py-18">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div class="lg:col-span-7 space-y-4">
              <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Privacy &amp; Data Handling</h2>
              <p class="text-base text-slate-700 leading-relaxed">
                We believe patients deserve honest, plain-English explanations of what happens to their information—without exaggerated promises.
              </p>
              <ul class="space-y-3 text-base text-slate-700 leading-relaxed">
                <li class="flex items-start gap-3">
                  <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">shield</mat-icon>
                  <span><strong>Local document parsing:</strong> Uploaded PDF medical records and supported DNA files are parsed inside your browser. Prescription Screen does not require user accounts or store uploaded documents in a server database.</span>
                </li>
                <li class="flex items-start gap-3">
                  <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">public</mat-icon>
                  <span><strong>Public database lookups:</strong> To retrieve live FDA adverse event reports, product labeling, and clinical guideline summaries, generic medication names (without your name, date of birth, or genetic file) are queried through our application server to public medical APIs.</span>
                </li>
                <li class="flex items-start gap-3">
                  <mat-icon class="text-teal-700 text-xl shrink-0 mt-0.5">credit_card</mat-icon>
                  <span><strong>Anonymous payment references:</strong> Optional {{ pricing.displayShort }} report purchases are processed directly by Stripe using anonymous purchase references. We never send medication lists, patient names, or genetic results to Stripe or analytics providers.</span>
                </li>
              </ul>
            </div>

            <div class="lg:col-span-5 rounded-2xl bg-[#f7faf9] border border-slate-200 p-6 sm:p-7 space-y-4">
              <h2 class="text-xl sm:text-2xl font-bold text-slate-900">About Prescription Screen</h2>
              <p class="text-base text-slate-700 leading-relaxed">
                Prescription Screen was built to bridge the gap between complex public pharmacogenomic and adverse-event databases and everyday 15-minute doctor appointments.
              </p>
              <p class="text-base text-slate-700 leading-relaxed">
                Our goal is straightforward: give patients and caregivers a calm, organized way to check potential medication concerns and bring verifiable, cited questions to their physicians and pharmacists.
              </p>
              <div class="pt-2">
                <a
                  routerLink="/resources"
                  class="inline-flex items-center gap-1.5 text-base font-semibold text-teal-800 hover:text-teal-950">
                  <span>Explore our Educational Guides &amp; Pharmacovigilance Library</span>
                  <mat-icon class="text-lg">arrow_forward</mat-icon>
                </a>
              </div>
            </div>
          </div>
        </section>

        <!-- SECTION 8: Educational Resources (Internal SEO Links) -->
        <section id="resources-preview" class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div class="max-w-2xl">
              <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Patient Education &amp; Guides</h2>
              <p class="mt-2 text-base text-slate-700 leading-relaxed">
                Evidence-based guides on drug interactions, CYP450 genetics, FDA adverse event reporting, and preparing for medication reviews.
              </p>
            </div>
            <a routerLink="/resources" class="inline-flex items-center gap-1.5 min-h-[44px] text-base font-semibold text-teal-800 hover:text-teal-950 whitespace-nowrap">
              <span>View All {{ totalGuideCount }} Guides</span>
              <mat-icon class="text-lg">arrow_forward</mat-icon>
            </a>
          </div>

          <div class="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            @for (guide of featuredGuides; track guide.path) {
              <a
                [routerLink]="guide.path"
                class="rounded-xl bg-white border border-slate-200 hover:border-teal-600 p-5 transition-colors flex flex-col justify-between">
                <div>
                  <h3 class="font-bold text-base text-slate-900 leading-snug">{{ guide.title }}</h3>
                  <p class="mt-1.5 text-sm text-slate-600 leading-relaxed">{{ guide.summary }}</p>
                </div>
                <span class="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">
                  Read guide <mat-icon class="text-base">arrow_forward</mat-icon>
                </span>
              </a>
            }
          </div>
        </section>

        <!-- SECTION 9: Frequently Asked Questions -->
        <section id="faq" class="scroll-mt-20 bg-white border-t border-slate-200/80 py-14 sm:py-18">
          <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Frequently Asked Questions</h2>

            <div class="mt-6 divide-y divide-slate-200 border-t border-b border-slate-200">
              @for (item of faqs; track item.q; let idx = $index) {
                <div class="py-4">
                  <button
                    type="button"
                    (click)="toggleFaq(idx)"
                    [attr.aria-expanded]="openFaqIndex() === idx"
                    class="w-full min-h-[44px] flex items-center justify-between gap-4 text-left font-bold text-base sm:text-lg text-slate-900 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 rounded-lg">
                    <span>{{ item.q }}</span>
                    <mat-icon class="text-slate-500 shrink-0">
                      {{ openFaqIndex() === idx ? 'expand_less' : 'expand_more' }}
                    </mat-icon>
                  </button>
                  <p
                    class="mt-2.5 pr-8 text-base text-slate-700 leading-relaxed"
                    [class.hidden]="openFaqIndex() !== idx">{{ item.a }}</p>
                </div>
              }
            </div>
          </div>
        </section>

        <!-- SECTION 10: Contact, Support & Refund Policy (Transparent Policies) -->
        <section id="support-policy" class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div class="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7">
              <h2 class="text-xl font-bold text-slate-900">Contact &amp; Support</h2>
              <p class="mt-2 text-base text-slate-700 leading-relaxed">
                Questions about a report purchase, technical issues, or payment verification? Include your Stripe receipt reference number (never include personal medical records or DNA files in support correspondence).
              </p>
              <p class="mt-3 text-sm text-slate-700 flex items-center gap-1.5 flex-wrap">
                <mat-icon class="text-base text-teal-700">mail</mat-icon>
                <span>Email support:</span>
                <a
                  href="mailto:news@prescriptionscreen.com"
                  class="font-semibold text-teal-800 hover:text-teal-950 underline underline-offset-2 transition-colors">
                  news&#64;prescriptionscreen.com
                </a>
              </p>
            </div>
            <div class="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7">
              <h2 class="text-xl font-bold text-slate-900">Pricing &amp; Refund Policy</h2>
              <p class="mt-2 text-base text-slate-700 leading-relaxed">
                The personalized medication report is a single <strong>{{ pricing.displayFull }}</strong> one-time purchase with no subscription or recurring charges. Because you can review your free screening results and preview a sample report before purchasing, please review your included sections prior to checkout.
              </p>
              <p class="mt-3 text-sm text-slate-600">
                If a technical issue prevents report delivery or you were charged in error, contact support with your Stripe receipt reference for assistance according to the published refund terms.
              </p>
            </div>
          </div>
        </section>
      </main>

      <!-- Footer -->
      <footer class="bg-slate-900 text-slate-300 border-t border-slate-800">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center">
                <mat-icon class="text-lg">local_hospital</mat-icon>
              </div>
              <span class="font-bold text-lg text-white">Prescription Screen</span>
            </div>
            <div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <a href="#checker" (click)="scrollToSection($event, 'checker')" class="hover:text-white transition-colors">Free Checker</a>
              <a routerLink="/resources" class="hover:text-white transition-colors">Educational Guides</a>
              <a routerLink="/methodology" class="hover:text-white transition-colors">Methodology</a>
              <a routerLink="/editorial-policy" class="hover:text-white transition-colors">Editorial Policy</a>
              <a routerLink="/privacy-policy" class="hover:text-white transition-colors">Privacy Policy</a>
              <a routerLink="/pharmacogenomic-testing" class="hover:text-white transition-colors">Pharmacogenomic Testing</a>
              <a routerLink="/understanding-fda-adverse-event-reports" class="hover:text-white transition-colors">FDA FAERS Guide</a>
            </div>
          </div>
          <p class="text-sm text-slate-400 leading-relaxed">
            <strong>Scope &amp; Clinical Notice:</strong> Prescription Screen organizes documented medication-safety evidence and structured questions for clinician review using public databases (CPIC, ClinPGx, PharmVar, openFDA FAERS, Health Canada, DailyMed). Independent clinical validation has not been completed, and this tool does not provide medical advice, clinical diagnosis, or automated treatment directives. Never start, stop, or adjust any medication without a licensed physician or pharmacist; seek immediate in-person or emergency medical care for urgent symptoms.
          </p>
        </div>
      </footer>

      <!-- Fictional Example Picker Modal -->
      @if (showDemoPicker()) {
        <div
          class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-picker-title"
          (click)="closeDemoPicker()">
          <div
            class="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
            (click)="$event.stopPropagation()">
            <div class="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h2 id="demo-picker-title" class="text-xl font-bold text-slate-900">Try a Fictional Patient Example</h2>
                <p class="mt-1 text-sm sm:text-base text-slate-600">
                  Explore both the free screening dashboard and the complete printable Physician Discussion Packet using synthetic fictional data.
                </p>
              </div>
              <button
                type="button"
                (click)="closeDemoPicker()"
                aria-label="Close example picker"
                class="w-11 h-11 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="p-6 space-y-3">
              <button
                type="button"
                (click)="launchDemo('polypharmacy')"
                class="w-full text-left rounded-xl border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 p-4 transition-colors cursor-pointer">
                <div class="flex items-center justify-between gap-3">
                  <span class="font-bold text-base text-slate-900">Example 1: Multiple Medications (No DNA Test)</span>
                  <mat-icon class="text-teal-700 shrink-0">arrow_forward</mat-icon>
                </div>
                <p class="mt-1 text-sm text-slate-600">
                  Fictional patient reviewing Escitalopram, Bupropion, Lisinopril, and Ibuprofen for drug-drug interactions, organ-system precautions, and openFDA side-effect reports.
                </p>
              </button>

              <button
                type="button"
                (click)="launchDemo('pgx')"
                class="w-full text-left rounded-xl border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 p-4 transition-colors cursor-pointer">
                <div class="flex items-center justify-between gap-3">
                  <span class="font-bold text-base text-slate-900">Example 2: With a Supported Pharmacogenomic Report</span>
                  <mat-icon class="text-teal-700 shrink-0">arrow_forward</mat-icon>
                </div>
                <p class="mt-1 text-sm text-slate-600">
                  Fictional patient with CYP2C19, CYP2D6, and CYP2B6 lab findings reviewing Escitalopram, Bupropion, and Simvastatin against CPIC guidelines.
                </p>
              </button>

              <button
                type="button"
                (click)="launchDemo('visit_prep')"
                class="w-full text-left rounded-xl border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 p-4 transition-colors cursor-pointer">
                <div class="flex items-center justify-between gap-3">
                  <span class="font-bold text-base text-slate-900">Example 3: Pre-Appointment Medication Review</span>
                  <mat-icon class="text-teal-700 shrink-0">arrow_forward</mat-icon>
                </div>
                <p class="mt-1 text-sm text-slate-600">
                  Fictional caregiver preparing a printed medication review packet for Warfarin, Amiodarone, and Atorvastatin prior to a cardiology visit.
                </p>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Sample Report Preview Modal -->
      @if (showSampleModal()) {
        <div
          class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sample-modal-title"
          (click)="closeSampleModal()">
          <div
            class="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
            (click)="$event.stopPropagation()">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 id="sample-modal-title" class="text-lg sm:text-xl font-bold text-slate-900">
                  Sample Physician Discussion Packet (Fictional Data)
                </h2>
                <p class="text-sm text-slate-600">Illustrative layout of the {{ pricing.displayShort }} printable PDF report.</p>
              </div>
              <button
                type="button"
                (click)="closeSampleModal()"
                aria-label="Close sample report preview"
                class="w-11 h-11 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="p-6 overflow-y-auto space-y-4 text-sm sm:text-base text-slate-700">
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div class="font-bold text-slate-900">1. Medication &amp; Interaction Summary</div>
                <p class="mt-1 text-sm text-slate-600">
                  Lists each reviewed medication, dosage (when provided), detected pairwise drug interactions, severity classification, and clinical mechanism.
                </p>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div class="font-bold text-slate-900">2. Pharmacogenomic Pathway Review (When Genetic Data Is Provided)</div>
                <p class="mt-1 text-sm text-slate-600">
                  Displays laboratory-reported star alleles and metabolizer phenotypes (e.g., CYP2C19, CYP2D6, CYP2B6, SLCO1B1) paired with CPIC Level A references. If no DNA report was provided, notes which medications have published guidelines you may wish to discuss.
                </p>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div class="font-bold text-slate-900">3. openFDA Adverse Event Reporting Summary</div>
                <p class="mt-1 text-sm text-slate-600">
                  Summarizes frequently reported reactions and statistical disproportionality signals (PRR) with clear caveats distinguishing reporting signals from proven causation.
                </p>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div class="font-bold text-slate-900">4. Structured Questions for Your Clinician</div>
                <ol class="mt-2 list-decimal list-inside space-y-1 text-sm text-slate-700">
                  <li>Could any of my current medications interact or affect how another medication is processed?</li>
                  <li>Are any of my symptoms consistent with known side effects or dosing considerations for these drugs?</li>
                  <li>Would pharmacogenomic testing or a supervised dose review be helpful before making any changes?</li>
                </ol>
              </div>
            </div>

            <div class="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                (click)="downloadSamplePacketPdf()"
                class="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm sm:text-base cursor-pointer">
                <mat-icon class="text-lg text-teal-700">download</mat-icon>
                <span>Download Sample PDF (Fictional)</span>
              </button>
              <button
                type="button"
                (click)="closeSampleModal(); onStartEmptyScreen()"
                class="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm sm:text-base cursor-pointer">
                <span>Check My Medications &mdash; FREE</span>
                <mat-icon class="text-lg">arrow_forward</mat-icon>
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LandingPage implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly analytics = inject(AnalyticsService);

  readonly pricing = PRICING_CONFIG;

  readonly startScreening = output<void>();
  readonly startFreeScreening = output<LandingMedicationEntry[]>();
  readonly startDemoScenario = output<DemoScenarioId>();

  // Checker state
  readonly medQuery = signal<string>('');
  readonly dosageInput = signal<string>('');
  readonly medications = signal<LandingMedicationEntry[]>([]);
  readonly checkerMessage = signal<string | null>(null);
  readonly showSuggestions = signal<boolean>(false);
  readonly activeSuggestionIndex = signal<number>(-1);
  readonly openFdaSuggestions = signal<MedicationSuggestion[]>([]);
  readonly isSearchingOpenFda = signal<boolean>(false);
  readonly hasCompletedSearch = signal<boolean>(false);

  private readonly heroMedInputRef = viewChild<ElementRef<HTMLInputElement>>('heroMedInput');
  private readonly heroDosageInputRef = viewChild<ElementRef<HTMLInputElement>>('heroDosageInput');
  private rawMedInputValue = '';
  private rawDosageInputValue = '';
  private readonly medSearchDebounceMs = 600;
  private readonly dosageDebounceMs = 550;
  private openFdaAbortController: AbortController | null = null;
  private openFdaRequestSeq = 0;

  // UI state
  readonly mobileMenuOpen = signal<boolean>(false);
  readonly showDemoPicker = signal<boolean>(false);
  readonly showSampleModal = signal<boolean>(false);
  readonly openFaqIndex = signal<number | null>(0);

  // Self-hosted homepage walkthrough video (served directly by Nginx outside Git/Docker)
  readonly introVideoUrl = '/assets/video/intro_compressed.mp4';
  readonly introVideoPosterUrl = '/assets/video/intro-poster.jpg';
  readonly isVideoMuted = signal<boolean>(true);
  readonly videoLoadError = signal<boolean>(false);
  private readonly introVideoRef = viewChild<ElementRef<HTMLVideoElement>>('introVideo');

  readonly quickCommonMeds = ['Escitalopram', 'Bupropion', 'Lisinopril', 'Atorvastatin', 'Ibuprofen', 'Warfarin'];

  readonly featuredGuides = [
    {
      path: '/medication-interaction-checker',
      title: 'How a Medication Interaction Checker Works',
      summary: 'Learn how pairwise drug-drug screening identifies metabolic conflicts, additive side effects, and enzyme inhibition.',
    },
    {
      path: '/pharmacogenomic-testing',
      title: 'Guide to Pharmacogenomic Testing',
      summary: 'What CYP450 DNA testing measures, which clinical labs offer it, and how it differs from ancestry reports.',
    },
    {
      path: '/understanding-fda-adverse-event-reports',
      title: 'Understanding FDA Adverse Event Reports (FAERS)',
      summary: 'How voluntary pharmacovigilance databases work, what PRR means, and why reporting signals are not proof of causation.',
    },
    {
      path: '/cyp2c19-and-lexapro',
      title: 'CYP2C19 & Escitalopram (Lexapro)',
      summary: 'How CYP2C19 metabolizer status influences escitalopram blood levels under CPIC Level A guidelines.',
    },
    {
      path: '/medication-review-checklist',
      title: 'Pre-Appointment Medication Review Checklist',
      summary: 'A practical checklist of what to gather and ask before a primary care, specialist, or pharmacist consultation.',
    },
    {
      path: '/medication-review-for-caregivers',
      title: 'Medication Review Guide for Caregivers',
      summary: 'How family caregivers can organize multi-prescriber medication lists and prepare clear appointment notes.',
    },
  ];

  readonly totalGuideCount = SEO_GUIDES.length;
  readonly faqs = HOMEPAGE_FAQS;

  private medInputDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private dosageDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private blurHideTimer: ReturnType<typeof setTimeout> | null = null;

  readonly suggestions = computed<MedicationSuggestion[]>(() => {
    const q = this.medQuery().trim();
    if (q.length < 2) return [];

    const localRecords = searchLocalMedicationAutocomplete(q, 8);
    const merged: MedicationSuggestion[] = [];
    const seenKeys = new Set<string>();

    for (const drug of localRecords) {
      const normGen = drug.genericName.toLowerCase().trim();
      const key = `catalog:${normGen}`;
      if (seenKeys.has(normGen)) continue;
      seenKeys.add(normGen);

      const brands = drug.brandNames.slice(0, 3).join(', ');
      merged.push({
        key,
        label: drug.displayName,
        genericName: normGen,
        brandSummary: brands ? `Brand names: ${brands} · ${drug.classDisplayName}` : drug.classDisplayName,
        source: 'catalog',
      });
    }

    for (const fda of this.openFdaSuggestions()) {
      const normGen = fda.genericName.toLowerCase().trim();
      const normLabel = fda.label.toLowerCase().trim();
      if (seenKeys.has(normGen) || seenKeys.has(normLabel)) continue;
      if (merged.length >= 10) break;
      seenKeys.add(normGen);
      seenKeys.add(normLabel);
      merged.push(fda);
    }

    return merged;
  });

  constructor() {
    afterNextRender(() => {
      const video = this.introVideoRef()?.nativeElement;
      if (!video) return;
      video.defaultMuted = true;
      video.muted = true;
      video.playsInline = true;
      void video.play().catch(() => {
        // Browser autoplay policy blocked playback; native controls remain accessible.
      });
    });
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.analytics.capturePublicAttribution('/');
      this.analytics.track('landing_viewed', undefined, 'home_load');
      this.analytics.trackPublicMarketingPageView('/', 'Prescription Screen | Free Medication Interaction & Side-Effect Checker');
    }
  }

  ngOnDestroy(): void {
    if (this.medInputDebounceTimer) clearTimeout(this.medInputDebounceTimer);
    if (this.dosageDebounceTimer) clearTimeout(this.dosageDebounceTimer);
    if (this.blurHideTimer) clearTimeout(this.blurHideTimer);
    if (this.openFdaAbortController) this.openFdaAbortController.abort();
  }

  onEscapePressed(): void {
    if (this.showSampleModal()) this.closeSampleModal();
    if (this.showDemoPicker()) this.closeDemoPicker();
    this.showSuggestions.set(false);
    this.mobileMenuOpen.set(false);
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((v) => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  toggleFaq(idx: number): void {
    this.openFaqIndex.update((curr) => (curr === idx ? null : idx));
  }

  private isRestartingOnUnmute = false;

  unmuteIntroVideo(): void {
    const video = this.introVideoRef()?.nativeElement;
    if (!video) return;
    this.isRestartingOnUnmute = true;
    video.muted = false;
    if (video.volume === 0) {
      video.volume = 1;
    }
    video.currentTime = 0;
    this.isVideoMuted.set(false);
    void video.play().catch(() => {});
    this.isRestartingOnUnmute = false;
  }

  onVideoVolumeChange(event: Event): void {
    const video = event.target as HTMLVideoElement | null;
    if (!video) return;
    const nowMuted = video.muted || video.volume === 0;
    const wasMuted = this.isVideoMuted();
    this.isVideoMuted.set(nowMuted);

    if (!this.isRestartingOnUnmute && wasMuted && !nowMuted) {
      video.currentTime = 0;
      void video.play().catch(() => {});
    }
  }

  onIntroVideoError(): void {
    this.videoLoadError.set(true);
  }

  openDemoPicker(): void {
    this.showDemoPicker.set(true);
  }

  closeDemoPicker(): void {
    this.showDemoPicker.set(false);
  }

  launchDemo(scenario: DemoScenarioId): void {
    this.showDemoPicker.set(false);
    this.analytics.track('example_demo_started', { demoScenario: scenario });
    this.startDemoScenario.emit(scenario);
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  openSampleModal(): void {
    this.showSampleModal.set(true);
    this.analytics.trackSampleReportPreviewOpened();
  }

  closeSampleModal(): void {
    this.showSampleModal.set(false);
  }

  onMedQueryInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.rawMedInputValue = val;
    this.checkerMessage.set(null);
    this.activeSuggestionIndex.set(-1);

    if (this.medInputDebounceTimer) {
      clearTimeout(this.medInputDebounceTimer);
      this.medInputDebounceTimer = null;
    }
    if (this.openFdaAbortController) {
      this.openFdaAbortController.abort();
      this.openFdaAbortController = null;
    }

    const trimmed = val.trim();
    if (trimmed.length < 2) {
      this.medQuery.set(val);
      this.openFdaSuggestions.set([]);
      this.isSearchingOpenFda.set(false);
      this.hasCompletedSearch.set(false);
      this.showSuggestions.set(false);
      return;
    }

    // Wait for the user to pause typing before updating suggestions and hitting the FDA autocomplete API
    this.hasCompletedSearch.set(false);
    this.isSearchingOpenFda.set(false);
    this.medInputDebounceTimer = setTimeout(() => {
      this.medQuery.set(this.rawMedInputValue);
      const activeQuery = this.rawMedInputValue.trim();
      if (activeQuery.length < 2) {
        this.showSuggestions.set(false);
        return;
      }
      this.showSuggestions.set(true);
      void this.fetchOpenFdaSuggestions(activeQuery);
    }, this.medSearchDebounceMs);
  }

  onDosageInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.rawDosageInputValue = val;
    if (this.dosageDebounceTimer) {
      clearTimeout(this.dosageDebounceTimer);
    }
    this.dosageDebounceTimer = setTimeout(() => {
      this.dosageInput.set(this.rawDosageInputValue);
    }, this.dosageDebounceMs);
  }

  onDosageBlur(): void {
    if (this.dosageDebounceTimer) {
      clearTimeout(this.dosageDebounceTimer);
      this.dosageDebounceTimer = null;
    }
    const liveDosage = this.heroDosageInputRef()?.nativeElement.value ?? this.rawDosageInputValue;
    this.rawDosageInputValue = liveDosage;
    this.dosageInput.set(liveDosage);
  }

  onMedInputFocus(): void {
    if (this.blurHideTimer) {
      clearTimeout(this.blurHideTimer);
      this.blurHideTimer = null;
    }
    const liveVal = (this.heroMedInputRef()?.nativeElement.value ?? this.rawMedInputValue).trim();
    if (liveVal.length >= 2) {
      this.medQuery.set(this.heroMedInputRef()?.nativeElement.value ?? this.rawMedInputValue);
      this.showSuggestions.set(true);
      if (this.suggestions().length === 0 && !this.isSearchingOpenFda()) {
        void this.fetchOpenFdaSuggestions(liveVal);
      }
    }
  }

  onMedInputBlur(): void {
    this.blurHideTimer = setTimeout(() => {
      this.showSuggestions.set(false);
    }, 220);
  }

  onMedInputKeydown(event: KeyboardEvent): void {
    const opts = this.suggestions();
    if (event.key === 'ArrowDown' && opts.length > 0) {
      event.preventDefault();
      this.showSuggestions.set(true);
      this.activeSuggestionIndex.update((i) => (i + 1) % opts.length);
      return;
    }
    if (event.key === 'ArrowUp' && opts.length > 0) {
      event.preventDefault();
      this.activeSuggestionIndex.update((i) => (i <= 0 ? opts.length - 1 : i - 1));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const idx = this.activeSuggestionIndex();
      if (this.showSuggestions() && idx >= 0 && idx < opts.length) {
        this.applySuggestion(opts[idx]);
      } else {
        this.addCurrentMedication();
      }
      return;
    }
    if (event.key === 'Escape') {
      this.showSuggestions.set(false);
      this.activeSuggestionIndex.set(-1);
    }
  }

  selectSuggestion(event: MouseEvent, opt: MedicationSuggestion): void {
    event.preventDefault();
    this.applySuggestion(opt);
  }

  selectCustomTypedMedication(event: MouseEvent): void {
    event.preventDefault();
    this.addCurrentMedication();
  }

  private clearCheckerInputs(): void {
    if (this.medInputDebounceTimer) {
      clearTimeout(this.medInputDebounceTimer);
      this.medInputDebounceTimer = null;
    }
    if (this.dosageDebounceTimer) {
      clearTimeout(this.dosageDebounceTimer);
      this.dosageDebounceTimer = null;
    }
    if (this.openFdaAbortController) {
      this.openFdaAbortController.abort();
      this.openFdaAbortController = null;
    }
    this.rawMedInputValue = '';
    this.rawDosageInputValue = '';
    this.medQuery.set('');
    this.dosageInput.set('');
    this.openFdaSuggestions.set([]);
    this.isSearchingOpenFda.set(false);
    this.hasCompletedSearch.set(false);
    this.showSuggestions.set(false);
    this.activeSuggestionIndex.set(-1);

    const medEl = this.heroMedInputRef()?.nativeElement;
    if (medEl) medEl.value = '';
    const dosageEl = this.heroDosageInputRef()?.nativeElement;
    if (dosageEl) dosageEl.value = '';
  }

  private getLiveMedInputValue(): string {
    return (this.heroMedInputRef()?.nativeElement.value ?? this.rawMedInputValue ?? this.medQuery()).trim();
  }

  private getLiveDosageInputValue(): string {
    return (this.heroDosageInputRef()?.nativeElement.value ?? this.rawDosageInputValue ?? this.dosageInput()).trim();
  }

  private applySuggestion(opt: MedicationSuggestion): void {
    this.addMedicationItem({
      name: opt.label,
      dosage: this.getLiveDosageInputValue(),
      genericName: opt.genericName,
    });
    this.clearCheckerInputs();
  }

  private async fetchOpenFdaSuggestions(query: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || query.length < 2) {
      this.openFdaSuggestions.set([]);
      this.isSearchingOpenFda.set(false);
      this.hasCompletedSearch.set(true);
      return;
    }

    if (this.openFdaAbortController) {
      this.openFdaAbortController.abort();
    }
    const controller = new AbortController();
    this.openFdaAbortController = controller;
    const reqId = ++this.openFdaRequestSeq;

    this.isSearchingOpenFda.set(true);
    try {
      const res = await fetch(`/api/openfda/search-drugs?q=${encodeURIComponent(query)}`, {
        signal: controller.signal,
      });
      if (reqId !== this.openFdaRequestSeq) return;

      if (!res.ok) {
        this.openFdaSuggestions.set([]);
        return;
      }

      const data = (await res.json()) as { results?: Array<Partial<AutocompleteDrugRecord>> };
      if (reqId !== this.openFdaRequestSeq) return;

      const rawList = Array.isArray(data?.results) ? data.results : [];
      const mapped: MedicationSuggestion[] = [];
      const seenKeys = new Set<string>();

      for (const item of rawList.slice(0, 10)) {
        const gen = (item.genericName || item.name || '').trim();
        const brands = Array.isArray(item.brandNames)
          ? item.brandNames.filter((b): b is string => Boolean(b && b.trim()))
          : [];
        const primaryBrand = (item.brandName || brands[0] || '').trim();
        const label = (
          item.displayName ||
          (primaryBrand && gen && primaryBrand.toLowerCase() !== gen.toLowerCase()
            ? `${item.name || gen} (${primaryBrand})`
            : item.name || gen || primaryBrand)
        ).trim();

        if (!label) continue;
        const normGeneric = (gen || label).toLowerCase().trim();
        const dedupKey = `${item.source || 'openfda'}:${normGeneric}:${label.toLowerCase()}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        const brandSummary = brands.length > 0
          ? `Brand: ${brands.slice(0, 3).join(', ')}${item.classDisplayName ? ` · ${item.classDisplayName}` : ''}`
          : item.classDisplayName || 'openFDA Registered Medication';

        mapped.push({
          key: dedupKey,
          label,
          genericName: normGeneric,
          brandSummary,
          source: item.source === 'catalog' ? 'catalog' : 'openfda',
        });
      }

      this.openFdaSuggestions.set(mapped);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (reqId === this.openFdaRequestSeq) {
        this.openFdaSuggestions.set([]);
      }
    } finally {
      if (reqId === this.openFdaRequestSeq) {
        this.isSearchingOpenFda.set(false);
        this.hasCompletedSearch.set(true);
      }
    }
  }

  addCurrentMedication(): void {
    const raw = this.getLiveMedInputValue();
    if (!raw) {
      this.checkerMessage.set('Please type a medication name (for example, Escitalopram or Lisinopril) before clicking Add.');
      return;
    }
    if (raw.length < 2 || raw.length > 100) {
      this.checkerMessage.set('Please enter a valid medication name between 2 and 100 characters.');
      return;
    }
    this.addMedicationItem({
      name: raw,
      dosage: this.getLiveDosageInputValue(),
    });
    this.clearCheckerInputs();
  }

  quickAddMedication(name: string): void {
    this.addMedicationItem({ name, dosage: '' });
  }

  private addMedicationItem(entry: LandingMedicationEntry): void {
    const normalized = entry.name.trim().toLowerCase();
    const exists = this.medications().some((m) => m.name.trim().toLowerCase() === normalized);
    if (exists) {
      this.checkerMessage.set(`"${entry.name}" is already in your medication list.`);
      return;
    }
    this.checkerMessage.set(null);
    this.medications.update((list) => [...list, entry]);
  }

  removeMedication(index: number): void {
    this.medications.update((list) => list.filter((_, i) => i !== index));
    this.checkerMessage.set(null);
  }

  clearAllMedications(): void {
    this.medications.set([]);
    this.clearCheckerInputs();
    this.checkerMessage.set(null);
  }

  submitFreeCheck(): void {
    // If user typed a medication and clicked Check without hitting Add first, include it automatically
    const pendingName = this.getLiveMedInputValue();
    if (pendingName.length >= 2 && pendingName.length <= 100) {
      this.addMedicationItem({ name: pendingName, dosage: this.getLiveDosageInputValue() });
      this.clearCheckerInputs();
    }

    const list = this.medications();
    if (list.length === 0) {
      this.checkerMessage.set(
        'Enter at least one medication above (or click "Try an Example") to start your free check.'
      );
      return;
    }

    this.analytics.track('free_screening_started', {
      medicationCountBucket: this.analytics.bucketMedicationCount(list.length),
    });
    this.startFreeScreening.emit(list);
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  onStartEmptyScreen(): void {
    this.analytics.track('free_screening_started', { medicationCountBucket: '0' });
    this.startScreening.emit();
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  scrollToSection(event: Event, sectionId: string): void {
    event.preventDefault();
    if (!isPlatformBrowser(this.platformId)) return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /**
   * Generates a standalone fictional sample Physician Discussion Packet PDF locally in the browser.
   */
  async downloadSamplePacketPdf(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'letter',
      compress: true,
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;
    let y = 14;

    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'F');
    doc.setFillColor(20, 184, 166);
    doc.roundedRect(margin, y, 2.6, 26, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(94, 234, 212);
    doc.text('FICTIONAL SAMPLE PACKET - NO REAL PATIENT DATA', margin + 6.5, y + 7.5);

    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text('Physician Discussion Packet (Sample Layout)', margin + 6.5, y + 15.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text('Prescription Screen \u00B7 CPIC Guidelines & openFDA FAERS Reference Summary', margin + 6.5, y + 21.5);
    y += 32;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Fictional Example Patient: Jordan M. Sample (Synthetic Demonstration)', margin + 4.5, y + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Reviewed Medications: Escitalopram 10 mg daily, Bupropion 150 mg daily, Simvastatin 20 mg daily', margin + 4.5, y + 13.5);
    doc.text('Optional PGx Profile (Fictional): CYP2C19 *1/*2 (Intermediate) \u00B7 CYP2D6 *4/*41 \u00B7 CYP2B6 *1/*6', margin + 4.5, y + 19.5);
    y += 30;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('KEY FINDINGS TO REVIEW WITH YOUR CLINICIAN (FICTIONAL SAMPLE)', margin, y);
    y += 6;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(252, 165, 165);
    doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');
    doc.setFillColor(185, 28, 28);
    doc.roundedRect(margin, y, 2.2, 34, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(153, 27, 27);
    doc.text('Escitalopram (Lexapro) - CYP2C19 Guideline & Interaction Consideration', margin + 6, y + 7.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      doc.splitTextToSize(
        'Published CPIC guidelines note altered CYP2C19 metabolism can affect systemic escitalopram exposure. Co-prescribing bupropion (a CYP2D6 inhibitor) warrants reviewing combined clearance pathways with a prescriber.',
        contentWidth - 10
      ),
      margin + 6,
      y + 13.5
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 118, 110);
    doc.text('Source: CPIC SSRI Guideline (cpicpgx.org) & openFDA FAERS reporting summary.', margin + 6, y + 28.5);
    y += 40;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('SUGGESTED QUESTIONS FOR YOUR DOCTOR OR PHARMACIST', margin, y);
    y += 6;

    const questions = [
      '1. Do any of my current medications interact or alter how another medication is cleared?',
      '2. Based on my symptoms and history, should we review current doses or alternative options?',
      '3. If any medication adjustment is appropriate, what gradual, supervised plan should we follow?',
    ];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    for (const q of questions) {
      const lines = doc.splitTextToSize(q, contentWidth - 4);
      doc.text(lines, margin + 2, y);
      y += lines.length * 4.5 + 2.5;
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Fictional educational sample only — not medical advice. Adverse event reporting signals do not establish causation. Always consult a licensed clinician.',
      margin,
      pageHeight - 11
    );
    doc.text('prescriptionscreen.com • Sample Packet (Fictional)', margin, pageHeight - 6.5);
    doc.text('Page 1 of 1', pageWidth - margin, pageHeight - 6.5, { align: 'right' });

    doc.save('Prescription_Screen_Sample_Discussion_Packet_Fictional.pdf');
  }
}
