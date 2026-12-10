import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { jsPDF } from 'jspdf';

@Component({
  selector: 'app-landing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    '(document:keydown.escape)': 'closeSampleModal()',
  },
  template: `
    <div class="min-h-screen flex flex-col bg-gradient-to-b from-[#f4f9f9] via-[#f8fbfb] to-[#eff6f6] text-slate-900 font-sans antialiased selection:bg-teal-100 selection:text-teal-950">
      <!-- Top Navigation Bar -->
      <header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between h-16 gap-4 lg:gap-8">
            <!-- Left: Prescription Screen Brand -->
            <a
              href="#how-it-works"
              (click)="scrollToSection($event, 'how-it-works')"
              class="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 rounded-lg">
              <div class="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shadow-xs">
                <mat-icon class="text-xl">local_hospital</mat-icon>
              </div>
              <span class="font-bold text-lg sm:text-xl text-slate-900 tracking-tight">Prescription Screen</span>
            </a>

            <!-- Center: Smooth-Scroll Navigation Links -->
            <nav class="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium text-slate-600" aria-label="Landing page sections">
              <a
                href="#how-it-works"
                (click)="scrollToSection($event, 'how-it-works')"
                class="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 py-1">
                How It Works
              </a>
              <a
                href="#what-you-get"
                (click)="scrollToSection($event, 'what-you-get')"
                class="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 py-1">
                What You Get
              </a>
              <a
                href="#privacy-security"
                (click)="scrollToSection($event, 'privacy-security')"
                class="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 py-1">
                Privacy &amp; Security
              </a>
              <a
                href="#pricing"
                (click)="scrollToSection($event, 'pricing')"
                class="hover:text-teal-800 transition-colors whitespace-nowrap shrink-0 py-1">
                Pricing
              </a>
            </nav>

            <!-- Right: Action Buttons -->
            <div class="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <button
                type="button"
                (click)="downloadSamplePacketPdf()"
                class="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-slate-800 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                <mat-icon class="text-base text-teal-700">download</mat-icon>
                <span>Download Sample Packet</span>
              </button>
              <button
                type="button"
                (click)="onStartScreen()"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">
                <mat-icon class="text-base">arrow_forward</mat-icon>
                <span>Start Your Screen</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Content -->
      <main class="flex-1">
        <!-- Hero Section -->
        <section id="how-it-works" class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-14">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <!-- Hero Left Column -->
            <div class="lg:col-span-6 space-y-6">
              <h1 class="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-slate-900 tracking-tight leading-[1.14] [text-wrap:balance]">
                Check Your DNA &amp; Medical Records for Prescription Risks Before Your Doctor Visit
              </h1>

              <p class="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Upload your raw DNA test (23andMe, Ancestry, OneOme, GeneSight) and medical records to instantly generate a custom Physician Discussion Packet. Powered by CPIC guidelines &amp; FDA adverse event data. 100% private.
              </p>

              <!-- Side-by-Side CTA Buttons -->
              <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 pt-1">
                <button
                  type="button"
                  (click)="onStartScreen()"
                  class="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm sm:text-base shadow-sm transition-all cursor-pointer whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">
                  <mat-icon class="text-lg">upload_file</mat-icon>
                  <span>Upload &amp; Screen Now &mdash; $20 One-Time</span>
                </button>

                <button
                  type="button"
                  (click)="openSampleModal()"
                  class="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-slate-800 font-semibold text-sm sm:text-base transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">
                  <mat-icon class="text-lg text-teal-700">description</mat-icon>
                  <span>View Sample Packet (PDF)</span>
                </button>
              </div>

              <!-- Trust Sub-Line -->
              <div class="flex items-center gap-2 text-xs sm:text-sm text-slate-500 pt-0.5">
                <mat-icon class="text-base text-slate-400 shrink-0">lock</mat-icon>
                <span>Secure Checkout via Stripe &bull; No Account Required &bull; Zero Data Saved</span>
              </div>
            </div>

            <!-- Hero Right Column: Stylized Laptop App Preview + Layered Sample Packet -->
            <div class="lg:col-span-6">
              <div class="relative mx-auto max-w-2xl pb-5 sm:pb-6">
                <!-- Laptop Lid / Bezel -->
                <div class="relative rounded-t-2xl bg-slate-900 p-2.5 sm:p-3 shadow-md border border-slate-800">
                  <!-- Camera dot -->
                  <div class="w-1.5 h-1.5 rounded-full bg-slate-700 mx-auto mb-2" aria-hidden="true"></div>

                  <!-- Browser Viewport -->
                  <div class="rounded-lg bg-white overflow-hidden border border-slate-700/60">
                    <!-- Browser Address Bar -->
                    <div class="flex items-center justify-between px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] text-slate-500">
                      <div class="flex items-center gap-1.5">
                        <span class="w-2 h-2 rounded-full bg-slate-300"></span>
                        <span class="w-2 h-2 rounded-full bg-slate-300"></span>
                        <span class="w-2 h-2 rounded-full bg-slate-300"></span>
                      </div>
                      <div class="flex items-center gap-1 px-2.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-mono text-[9px]">
                        <mat-icon class="text-[11px] text-teal-700">lock</mat-icon>
                        <span>prescriptionscreen.com</span>
                      </div>
                      <span class="text-[9px] text-slate-400 font-medium">Local Session</span>
                    </div>

                    <!-- Miniature App Header -->
                    <div class="flex items-center justify-between px-3.5 py-2 border-b border-slate-100 bg-white">
                      <div class="flex items-center gap-1.5">
                        <span class="w-4 h-4 rounded bg-teal-700 text-white inline-flex items-center justify-center text-[10px] font-bold">+</span>
                        <span class="text-[11px] font-bold text-slate-900">Prescription Screen</span>
                      </div>
                      <div class="hidden sm:flex items-center gap-3 text-[9px] text-slate-500">
                        <span>My results</span>
                        <span class="text-teal-800 font-semibold border-b border-teal-700 pb-0.5">My information</span>
                        <span>Advanced tools</span>
                      </div>
                      <span class="text-[9px] font-semibold text-teal-800">E2EE Active</span>
                    </div>

                    <!-- Miniature Wizard Screen -->
                    <div class="p-3.5 sm:p-4 bg-slate-50/70">
                      <!-- 4 Step Indicator Strip -->
                      <div class="grid grid-cols-4 gap-1.5 mb-3 text-[8px] sm:text-[9px] text-slate-500">
                        <div class="flex items-center gap-1 font-semibold text-teal-800">
                          <span class="w-3.5 h-3.5 rounded-full bg-teal-700 text-white inline-flex items-center justify-center text-[8px] shrink-0">1</span>
                          <span class="truncate">Upload records</span>
                        </div>
                        <div class="flex items-center gap-1">
                          <span class="w-3.5 h-3.5 rounded-full bg-slate-200 text-slate-600 inline-flex items-center justify-center text-[8px] shrink-0">2</span>
                          <span class="truncate">Review meds</span>
                        </div>
                        <div class="flex items-center gap-1">
                          <span class="w-3.5 h-3.5 rounded-full bg-slate-200 text-slate-600 inline-flex items-center justify-center text-[8px] shrink-0">3</span>
                          <span class="truncate">Confirm</span>
                        </div>
                        <div class="flex items-center gap-1">
                          <span class="w-3.5 h-3.5 rounded-full bg-slate-200 text-slate-600 inline-flex items-center justify-center text-[8px] shrink-0">4</span>
                          <span class="truncate">My results</span>
                        </div>
                      </div>

                      <!-- Upload Panel Mock -->
                      <div class="rounded-lg bg-white border border-slate-200 p-3 sm:p-3.5 lg:pr-32">
                        <div class="text-[11px] font-bold text-slate-900">Manage Your Information</div>
                        <p class="text-[9px] text-slate-500 mt-0.5">Upload your pharmacogenomic DNA file and clinical records for local safety screening.</p>

                        <div class="mt-2.5 rounded-lg border border-dashed border-teal-300 bg-teal-50/40 p-3 text-center">
                          <div class="w-7 h-7 rounded-lg bg-white border border-teal-200 text-teal-700 mx-auto flex items-center justify-center mb-1.5">
                            <mat-icon class="text-base">description</mat-icon>
                          </div>
                          <div class="text-[10px] font-semibold text-slate-800">Upload Your DNA Report or Clinic Summary</div>
                          <div class="text-[8.5px] text-slate-500 mt-0.5">PDF, TXT, CSV &bull; OneOme, GeneSight, 23andMe, Ancestry</div>
                          <div class="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-teal-700 text-white text-[9px] font-semibold">
                            <span>+ Select Files to Upload</span>
                          </div>
                        </div>

                        <div class="mt-2.5 flex items-center justify-between text-[8.5px] text-slate-400">
                          <span>100% Processed Locally in Browser</span>
                          <span class="px-2 py-0.5 rounded bg-teal-700/90 text-white font-semibold">Continue to Step 2 &rarr;</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Laptop Base / Hinge -->
                <div class="relative mx-auto w-[106%] -ml-[3%] h-3.5 sm:h-4 rounded-b-xl bg-gradient-to-b from-slate-300 via-slate-200 to-slate-300 border-t border-slate-400/50 shadow-sm">
                  <div class="w-20 h-1 bg-slate-400/70 rounded-b-full mx-auto"></div>
                </div>

                <!-- Layered Redacted Physician Discussion Packet Card -->
                <button
                  type="button"
                  (click)="openSampleModal()"
                  title="Preview redacted sample Physician Discussion Packet"
                  class="hidden sm:block text-left absolute -right-2 lg:-right-4 top-10 w-56 lg:w-64 rounded-xl bg-white border border-slate-200/90 shadow-md p-3.5 transition-transform duration-200 hover:-translate-y-1 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                  <div class="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div class="flex items-center gap-1.5">
                      <span class="w-4 h-4 rounded bg-teal-700 text-white inline-flex items-center justify-center text-[9px] font-bold">+</span>
                      <span class="text-[9px] font-bold text-slate-800">Prescription Screen</span>
                    </div>
                    <span class="text-[8px] font-semibold text-red-700">Redacted Sample</span>
                  </div>

                  <div class="mt-2">
                    <div class="text-[11px] font-bold text-slate-900 leading-tight">Physician Discussion Packet</div>
                    <div class="text-[9px] text-slate-500">(Sample Report &mdash; Redacted)</div>
                  </div>

                  <!-- Redacted Patient Bars -->
                  <div class="mt-2 space-y-1 text-[8.5px] text-slate-600">
                    <div class="flex items-center gap-1.5">
                      <span class="font-medium shrink-0">Patient Name:</span>
                      <span class="h-2 w-20 rounded-xs bg-slate-300 inline-block"></span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <span class="font-medium shrink-0">Clinician Ref:</span>
                      <span class="h-2 w-16 rounded-xs bg-slate-200 inline-block"></span>
                    </div>
                  </div>

                  <!-- Mini Gene-Drug Interaction Matrix -->
                  <div class="mt-2.5 pt-2 border-t border-slate-100">
                    <div class="text-[8.5px] font-bold text-slate-800 mb-1.5">Gene-Drug Interaction Matrix</div>
                    <div class="space-y-1 text-[8px] tabular-nums">
                      <div class="grid grid-cols-12 items-center py-0.5 border-b border-slate-100">
                        <span class="col-span-5 font-semibold text-slate-800">Escitalopram</span>
                        <span class="col-span-3 text-slate-500">CYP2C19</span>
                        <span class="col-span-4 text-right font-bold text-red-700">Major Risk</span>
                      </div>
                      <div class="grid grid-cols-12 items-center py-0.5 border-b border-slate-100">
                        <span class="col-span-5 font-semibold text-slate-800">Bupropion</span>
                        <span class="col-span-3 text-slate-500">CYP2B6</span>
                        <span class="col-span-4 text-right font-semibold text-amber-700">Moderate</span>
                      </div>
                      <div class="grid grid-cols-12 items-center py-0.5">
                        <span class="col-span-5 font-semibold text-slate-800">Amlodipine</span>
                        <span class="col-span-3 text-slate-500">CYP3A4</span>
                        <span class="col-span-4 text-right font-semibold text-emerald-700">Standard</span>
                      </div>
                    </div>
                  </div>

                  <!-- Mini Talking Points -->
                  <div class="mt-2.5 pt-2 border-t border-slate-100">
                    <div class="text-[8.5px] font-bold text-slate-800 mb-1">Patient Talking Points</div>
                    <div class="space-y-1">
                      <div class="h-1.5 w-full rounded-xs bg-slate-200"></div>
                      <div class="h-1.5 w-5/6 rounded-xs bg-slate-200"></div>
                      <div class="h-1.5 w-4/6 rounded-xs bg-slate-100"></div>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Three-Column Feature Cards Section -->
        <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20">
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-7 items-stretch">
            <!-- Card 1: 1. WHAT DO I GET? -->
            <article
              id="what-you-get"
              class="scroll-mt-24 rounded-2xl bg-white border border-slate-200/90 shadow-sm p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <p class="text-xs font-bold tracking-wider text-teal-800">1. WHAT DO I GET?</p>
                <h2 class="mt-1.5 text-2xl font-bold text-slate-900 tracking-tight">Your Physician Discussion Packet</h2>
                <p class="mt-3 text-sm text-slate-600 leading-relaxed">
                  A doctor-ready clinical summary of potential gene-drug interactions and FDA adverse event reports. Organized with exact talking points for your doctor or pharmacist.
                </p>

                <!-- Redacted Mini Preview: Gene-Drug Matrix & openFDA Bar Chart -->
                <div class="mt-5 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
                  <div class="text-[10px] font-bold tracking-wide text-slate-500 text-center pb-2.5 border-b border-slate-200/70">
                    PHYSICIAN DISCUSSION PACKET &bull; SAMPLE PREVIEW (REDACTED)
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                    <!-- Mini Left Sheet: Matrix -->
                    <div class="rounded-lg bg-white border border-slate-200/80 p-2.5">
                      <div class="flex items-center gap-1 mb-1.5">
                        <span class="w-3.5 h-3.5 rounded bg-teal-700 text-white inline-flex items-center justify-center text-[8px] font-bold">+</span>
                        <span class="text-[8.5px] font-bold text-slate-800">Discussion Packet</span>
                      </div>
                      <div class="space-y-1 mb-2">
                        <div class="flex items-center gap-1 text-[7.5px] text-slate-500">
                          <span>Patient:</span>
                          <span class="h-1.5 w-12 rounded-xs bg-slate-300 inline-block"></span>
                        </div>
                        <div class="flex items-center gap-1 text-[7.5px] text-slate-500">
                          <span>Lab Ref:</span>
                          <span class="h-1.5 w-10 rounded-xs bg-slate-200 inline-block"></span>
                        </div>
                      </div>
                      <div class="text-[8px] font-bold text-slate-800 mb-1">Gene-Drug Matrix</div>
                      <div class="space-y-1 text-[7.5px] tabular-nums">
                        <div class="flex items-center justify-between py-0.5 border-b border-slate-100">
                          <span class="font-medium text-slate-700">Escitalopram</span>
                          <span class="font-bold text-red-700">Major</span>
                        </div>
                        <div class="flex items-center justify-between py-0.5 border-b border-slate-100">
                          <span class="font-medium text-slate-700">Bupropion</span>
                          <span class="font-semibold text-amber-700">Moderate</span>
                        </div>
                        <div class="flex items-center justify-between py-0.5">
                          <span class="font-medium text-slate-700">Amlodipine</span>
                          <span class="font-semibold text-emerald-700">Minimal</span>
                        </div>
                      </div>
                    </div>

                    <!-- Mini Right Sheet: openFDA PRR Disproportionality Bars -->
                    <div class="rounded-lg bg-white border border-slate-200/80 p-2.5 flex flex-col justify-between">
                      <div>
                        <div class="text-[8px] font-bold text-slate-800 mb-2">openFDA Disproportionality (PRR)</div>
                        <div class="space-y-1.5 text-[7.5px] tabular-nums">
                          <div>
                            <div class="flex justify-between text-slate-600 mb-0.5">
                              <span>Escitalopram</span>
                              <span class="font-semibold text-red-700">26.3x</span>
                            </div>
                            <div class="h-2 rounded-xs bg-slate-100 overflow-hidden">
                              <div class="h-full w-[88%] rounded-xs bg-teal-700"></div>
                            </div>
                          </div>
                          <div>
                            <div class="flex justify-between text-slate-600 mb-0.5">
                              <span>Fluoxetine</span>
                              <span class="font-semibold text-teal-800">10.9x</span>
                            </div>
                            <div class="h-2 rounded-xs bg-slate-100 overflow-hidden">
                              <div class="h-full w-[62%] rounded-xs bg-teal-600"></div>
                            </div>
                          </div>
                          <div>
                            <div class="flex justify-between text-slate-600 mb-0.5">
                              <span>Bupropion</span>
                              <span class="font-semibold text-slate-700">4.2x</span>
                            </div>
                            <div class="h-2 rounded-xs bg-slate-100 overflow-hidden">
                              <div class="h-full w-[38%] rounded-xs bg-teal-500"></div>
                            </div>
                          </div>
                          <div>
                            <div class="flex justify-between text-slate-600 mb-0.5">
                              <span>Baseline</span>
                              <span class="text-slate-500">1.0x</span>
                            </div>
                            <div class="h-2 rounded-xs bg-slate-100 overflow-hidden">
                              <div class="h-full w-[16%] rounded-xs bg-slate-300"></div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div class="mt-2 pt-1.5 border-t border-slate-100">
                        <div class="text-[7.5px] font-bold text-slate-700 mb-1">Patient Talking Points</div>
                        <div class="space-y-1">
                          <div class="h-1.5 w-full rounded-xs bg-slate-200"></div>
                          <div class="h-1.5 w-3/4 rounded-xs bg-slate-100"></div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="mt-5 pt-1">
                <button
                  type="button"
                  (click)="downloadSamplePacketPdf()"
                  class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-slate-900 font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700">
                  <mat-icon class="text-lg text-teal-700">download</mat-icon>
                  <span>Download Sample PDF (Redacted)</span>
                </button>
              </div>
            </article>

            <!-- Card 2: 2. WHY SHOULD I TRUST IT? -->
            <article
              id="privacy-security"
              class="scroll-mt-24 rounded-2xl bg-white border border-slate-200/90 shadow-sm p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <p class="text-xs font-bold tracking-wider text-teal-800">2. WHY SHOULD I TRUST IT?</p>
                <h2 class="mt-1.5 text-2xl font-bold text-slate-900 tracking-tight">100% In-Browser Privacy</h2>
                <p class="mt-3 text-sm text-slate-600 leading-relaxed">
                  Your DNA never touches our server. We do not store, view, or sell your health records. Everything processes locally on your computer inside your browser.
                </p>

                <!-- Privacy Architecture Diagram: Document -> Locked Laptop -> Crossed-out Server -->
                <div class="mt-5 rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-6">
                  <div class="flex items-center justify-center gap-2.5 sm:gap-4" role="img" aria-label="Document processed locally on a locked laptop with zero server uploads">
                    <!-- Document Icon -->
                    <div class="flex flex-col items-center gap-1">
                      <div class="w-12 h-12 rounded-xl bg-white border border-slate-300 text-slate-600 flex items-center justify-center shadow-2xs">
                        <mat-icon class="text-2xl text-slate-600">description</mat-icon>
                      </div>
                      <span class="text-[10px] font-medium text-slate-500">Your Files</span>
                    </div>

                    <!-- Solid Teal Arrow -->
                    <div class="flex items-center pb-4 text-teal-700" aria-hidden="true">
                      <div class="w-5 sm:w-7 h-0.5 bg-teal-700"></div>
                      <mat-icon class="text-base -ml-1.5">chevron_right</mat-icon>
                    </div>

                    <!-- Locked Laptop Icon -->
                    <div class="flex flex-col items-center gap-1">
                      <div class="relative w-16 h-14 rounded-xl bg-teal-50 border border-teal-300 text-teal-800 flex items-center justify-center shadow-2xs">
                        <mat-icon class="text-3xl text-teal-800">laptop_mac</mat-icon>
                        <span class="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-teal-700 text-white flex items-center justify-center shadow-xs border-2 border-white">
                          <mat-icon class="text-xs">lock</mat-icon>
                        </span>
                      </div>
                      <span class="text-[10px] font-semibold text-teal-900">Your Browser</span>
                    </div>

                    <!-- Dashed Blocked Arrow -->
                    <div class="flex items-center pb-4 text-slate-400" aria-hidden="true">
                      <div class="w-5 sm:w-7 border-t-2 border-dashed border-slate-300"></div>
                      <mat-icon class="text-sm text-red-600 -ml-1">block</mat-icon>
                    </div>

                    <!-- Crossed-out Server Icon -->
                    <div class="flex flex-col items-center gap-1">
                      <div class="relative w-12 h-12 rounded-xl bg-white border border-slate-300 text-slate-400 flex items-center justify-center">
                        <mat-icon class="text-2xl text-slate-400">dns</mat-icon>
                        <span class="absolute inset-0 flex items-center justify-center pointer-events-none" aria-hidden="true">
                          <span class="w-11 h-0.5 bg-red-600/80 rotate-45 rounded-full"></span>
                        </span>
                      </div>
                      <span class="text-[10px] font-medium text-slate-500">No Server</span>
                    </div>
                  </div>

                  <p class="mt-5 text-center text-xs font-semibold text-slate-700 leading-relaxed">
                    Client-Side Processing &bull; 0% Server Uploads &bull; Zero Data Stored
                  </p>
                </div>
              </div>

              <!-- Plain English Privacy Callout -->
              <div class="mt-5 rounded-xl bg-teal-50/70 border border-teal-200/80 p-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                <strong class="text-slate-900">Plain English:</strong> Your private files are analyzed locally inside your browser tab. Once you close the window, your data is completely wiped from your device. No account required.
              </div>
            </article>

            <!-- Card 3: 3. WHAT DOES IT COST? -->
            <article
              id="pricing"
              class="scroll-mt-24 rounded-2xl bg-white border border-slate-200/90 shadow-sm p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <p class="text-xs font-bold tracking-wider text-teal-800">3. WHAT DOES IT COST?</p>
                <h2 class="mt-1.5 text-2xl font-bold text-slate-900 tracking-tight">$20 One-Time Report</h2>
                <p class="mt-3 text-sm text-slate-600 leading-relaxed">
                  No subscriptions. No recurring fees. Pay once per screen.
                </p>

                <!-- Pricing Surface -->
                <div class="mt-5 rounded-xl bg-slate-50/80 border border-slate-200/80 p-5">
                  <div class="flex items-baseline gap-2.5 pb-4 border-b border-slate-200/80">
                    <span class="text-4xl font-extrabold text-slate-900 tracking-tight tabular-nums">$20</span>
                    <span class="text-sm font-medium text-slate-600">One-Time Payment</span>
                  </div>

                  <ul class="mt-4 space-y-2.5 text-sm text-slate-700">
                    <li class="flex items-start gap-2.5">
                      <mat-icon class="text-lg text-teal-700 shrink-0 mt-0.5">check</mat-icon>
                      <span>Full CPIC pharmacogenomic screening</span>
                    </li>
                    <li class="flex items-start gap-2.5">
                      <mat-icon class="text-lg text-teal-700 shrink-0 mt-0.5">check</mat-icon>
                      <span>openFDA FAERS adverse event risk analysis</span>
                    </li>
                    <li class="flex items-start gap-2.5">
                      <mat-icon class="text-lg text-teal-700 shrink-0 mt-0.5">check</mat-icon>
                      <span>Printable Physician Discussion Packet</span>
                    </li>
                    <li class="flex items-start gap-2.5">
                      <mat-icon class="text-lg text-teal-700 shrink-0 mt-0.5">check</mat-icon>
                      <span>Repeat report downloads on this browser</span>
                    </li>
                    <li class="flex items-start gap-2.5">
                      <mat-icon class="text-lg text-teal-700 shrink-0 mt-0.5">check</mat-icon>
                      <span>Stripe Secure Checkout (Credit &amp; Debit)</span>
                    </li>
                  </ul>
                </div>
              </div>

              <div class="mt-5 pt-1">
                <button
                  type="button"
                  (click)="onStartScreen()"
                  class="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2">
                  <mat-icon class="text-lg">verified_user</mat-icon>
                  <span>Screen My Medications &mdash; $20</span>
                </button>
              </div>
            </article>
          </div>
        </section>
      </main>

      <!-- Footer -->
      <footer class="border-t border-slate-200/80 bg-white/80">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 text-center space-y-2">
          <p class="text-xs sm:text-sm font-medium text-slate-600">
            prescriptionscreen.com &bull; Educational research tool &bull; CPIC Clinical Guidelines &bull; openFDA API &bull; Encrypted In-Browser Processing &bull; Stripe Verified
          </p>
          <p class="text-xs text-slate-500 max-w-3xl mx-auto leading-relaxed">
            Disclaimer: Prescription Screen is an educational research and appointment-preparation tool designed to help you organize published pharmacogenomic and FDA safety references for discussion with a licensed healthcare professional. It does not provide medical advice, diagnosis, or treatment recommendations. Never start, stop, or change any medication without consulting your prescribing physician or pharmacist.
          </p>
        </div>
      </footer>

      <!-- Redacted Sample Packet Preview Modal -->
      @if (showSampleModal()) {
        <div
          class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sample-packet-modal-title"
          (click)="closeSampleModal()">
          <div
            class="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            (click)="$event.stopPropagation()">
            <!-- Modal Header -->
            <div class="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div class="flex items-center gap-2.5">
                <div class="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center">
                  <mat-icon class="text-lg">description</mat-icon>
                </div>
                <div>
                  <h3 id="sample-packet-modal-title" class="text-base font-bold text-slate-900">
                    Sample Physician Discussion Packet (Redacted)
                  </h3>
                  <p class="text-xs text-slate-500">Illustrative redacted preview &bull; No real patient data</p>
                </div>
              </div>
              <button
                type="button"
                (click)="closeSampleModal()"
                aria-label="Close sample preview"
                class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer">
                <mat-icon class="text-xl">close</mat-icon>
              </button>
            </div>

            <!-- Modal Body: Redacted Report Document -->
            <div class="overflow-y-auto p-5 sm:p-6 space-y-5 text-sm text-slate-700">
              <!-- Dark Dossier Cover Strip -->
              <div class="rounded-xl bg-slate-900 text-white p-4 sm:p-5">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span class="font-bold text-red-400 tracking-wide">CLINICAL RISK DOSSIER &bull; REDACTED SAMPLE</span>
                  <span>CPIC Level A &amp; openFDA FAERS</span>
                </div>
                <div class="mt-2 text-lg sm:text-xl font-bold tracking-tight">Medication Information and Source Summary</div>
                <div class="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-700/80 text-xs">
                  <div>
                    <div class="text-slate-400">Patient Identifier</div>
                    <div class="mt-1 font-semibold text-slate-200">[REDACTED]</div>
                  </div>
                  <div>
                    <div class="text-slate-400">Date of Birth</div>
                    <div class="mt-1 font-semibold text-slate-200">[REDACTED]</div>
                  </div>
                  <div>
                    <div class="text-slate-400">CYP Panel Status</div>
                    <div class="mt-1 font-semibold text-amber-300">3 Impaired Pathways</div>
                  </div>
                  <div>
                    <div class="text-slate-400">Evaluated Regimens</div>
                    <div class="mt-1 font-semibold text-red-300">3 Meds (2 Red-Flagged)</div>
                  </div>
                </div>
              </div>

              <!-- Red-Flagged Medications Example -->
              <div class="space-y-3">
                <h4 class="text-xs font-bold tracking-wider text-slate-500">RED-FLAGGED CONTRAINDICATED MEDICATIONS (SAMPLE)</h4>

                <div class="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-1.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-bold text-red-900">Escitalopram (Lexapro) &mdash; 10 mg Oral Daily</span>
                    <span class="text-xs font-bold text-red-700">DUAL RISK: DNA + PRR</span>
                  </div>
                  <p class="text-xs text-slate-700 leading-relaxed">
                    <strong>Implicated Pathways:</strong> CYP2C19 (*1/*3 Intermediate), CYP2D6 (*4/*41 Poor to Intermediate), CYP3A4 (*1/*22 Reduced). Compound clearance deficit elevates systemic plasma exposure and akathisia risk.
                  </p>
                  <p class="text-xs text-red-800 font-semibold tabular-nums">
                    openFDA FAERS Signal: PRR 26.25x (exceeds standard disproportionality threshold of 2.0x).
                  </p>
                  <p class="text-xs text-teal-900 font-medium">
                    CPIC Level A Discussion Point: Review 50% dose reduction or alternative antidepressant not primarily cleared via CYP2C19/CYP2D6 using a gradual physician-supervised taper.
                  </p>
                </div>

                <div class="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-1.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-bold text-amber-950">Bupropion (Wellbutrin) &mdash; 150 mg Oral</span>
                    <span class="text-xs font-bold text-amber-800">IMPAIRED METABOLISM + INHIBITOR</span>
                  </div>
                  <p class="text-xs text-slate-700 leading-relaxed">
                    <strong>Implicated Pathways:</strong> CYP2B6 (*1/*6 Intermediate) and potent CYP2D6 inhibition (phenoconversion risk when co-prescribed with CYP2D6 substrates).
                  </p>
                </div>
              </div>

              <!-- Sample Physician Questions -->
              <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <h4 class="text-xs font-bold tracking-wider text-slate-500">STRUCTURED PHYSICIAN CONSULTATION QUESTIONS</h4>
                <ol class="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-slate-700">
                  <li>Given my altered CYP2C19 and CYP2D6 metabolism, could standard doses be accumulating at higher-than-expected levels?</li>
                  <li>Would an alternative medication cleared via an unaffected pathway be safer for my genetic profile?</li>
                  <li>If we adjust or change any current medication, can we design a gradual, supervised tapering schedule?</li>
                </ol>
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                (click)="downloadSamplePacketPdf()"
                class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm transition-colors cursor-pointer">
                <mat-icon class="text-lg text-teal-700">download</mat-icon>
                <span>Download Sample PDF (Redacted)</span>
              </button>

              <button
                type="button"
                (click)="closeSampleModal(); onStartScreen()"
                class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm shadow-xs transition-colors cursor-pointer">
                <mat-icon class="text-lg">arrow_forward</mat-icon>
                <span>Start Your Own Screen &mdash; $20</span>
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LandingPage {
  readonly startScreening = output<void>();
  readonly showSampleModal = signal<boolean>(false);

  onStartScreen(): void {
    this.startScreening.emit();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  openSampleModal(): void {
    this.showSampleModal.set(true);
  }

  closeSampleModal(): void {
    this.showSampleModal.set(false);
  }

  scrollToSection(event: Event, sectionId: string): void {
    event.preventDefault();
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /**
   * Generates a standalone redacted sample Physician Discussion Packet PDF locally in the browser.
   */
  downloadSamplePacketPdf(): void {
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

    // Cover Banner
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'F');
    doc.setFillColor(220, 38, 38);
    doc.roundedRect(margin + 5, y + 4, 44, 5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text('REDACTED SAMPLE PACKET', margin + 7.5, y + 7.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text('Illustrative Physician Discussion Packet (No Real Patient Data)', margin + 53, y + 7.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text('Medication Information and Source Summary', margin + 5, y + 15.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prescription Screen • CPIC Level A Guidelines & openFDA FAERS Reference', margin + 5, y + 21.5);
    y += 31;

    // Redacted Patient Header Card
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, 26, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('PATIENT IDENTIFIER:', margin + 4, y + 6);
    doc.text('DATE OF BIRTH:', margin + 55, y + 6);
    doc.text('IMPAIRED PATHWAYS:', margin + 102, y + 6);
    doc.text('EVALUATED REGIMENS:', margin + 148, y + 6);

    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('[REDACTED SAMPLE]', margin + 4, y + 10.5);
    doc.text('[REDACTED]', margin + 55, y + 10.5);
    doc.setTextColor(185, 28, 28);
    doc.text('CYP2C19, CYP2D6, CYP2B6', margin + 102, y + 10.5);
    doc.text('3 Meds (2 Red-Flagged)', margin + 148, y + 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text('Sample DNA Profile: CYP2C19 *1/*3 (Intermediate)  •  CYP2D6 *4/*41 (Poor-Intermediate)  •  CYP2B6 *1/*6 (Intermediate)', margin + 4, y + 20);
    y += 32;

    // Section Header: Red-Flagged Medications
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentWidth, 10, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('RED-FLAGGED CONTRAINDICATED MEDICATIONS (SAMPLE)', margin + 4, y + 6.5);
    y += 14;

    // Sample Card 1
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');
    doc.setFillColor(254, 242, 242);
    doc.roundedRect(margin + 0.3, y + 0.3, contentWidth - 0.6, 8.5, 1.8, 1.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(153, 27, 27);
    doc.text('[!] RED-FLAGGED: ESCITALOPRAM (LEXAPRO) — 10 mg Oral Daily', margin + 4, y + 5.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(
      doc.splitTextToSize(
        'Implicated Pathways: CYP2C19 (*1/*3 Intermediate), CYP2D6 (*4/*41 Poor to Intermediate), CYP3A4 (*1/*22 Reduced). Reduced clearance elevates systemic drug exposure and adverse reaction risk.',
        contentWidth - 8
      ),
      margin + 4,
      y + 13.5
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text('openFDA FAERS Disproportionality Signal: PRR 26.25x (exceeds 2.0x reference threshold).', margin + 4, y + 23.5);
    doc.setTextColor(15, 118, 110);
    doc.text('CPIC Level A Topic: Discuss 50% dose reduction or alternative antidepressant using a supervised gradual taper.', margin + 4, y + 29.5);
    y += 39;

    // Sample Card 2
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(margin, y, contentWidth, 28, 2, 2, 'FD');
    doc.setFillColor(255, 251, 235);
    doc.roundedRect(margin + 0.3, y + 0.3, contentWidth - 0.6, 8.5, 1.8, 1.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(146, 64, 14);
    doc.text('[!] RED-FLAGGED: BUPROPION (WELLBUTRIN) — 150 mg Oral', margin + 4, y + 5.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(
      doc.splitTextToSize(
        'Implicated Pathways: CYP2B6 (*1/*6 Intermediate) and potent CYP2D6 inhibition (phenoconversion risk when co-prescribed with CYP2D6 substrates).',
        contentWidth - 8
      ),
      margin + 4,
      y + 14
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 118, 110);
    doc.text('Discussion Topic: Review CYP2B6/CYP2D6 interaction profile and non-inhibiting alternatives with prescriber.', margin + 4, y + 23.5);
    y += 34;

    // Physician Questions Section
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, 10, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('STRUCTURED QUESTIONS FOR YOUR PRESCRIBING PHYSICIAN', margin + 4, y + 6.5);
    y += 14;

    const sampleQuestions = [
      '1. Given my altered CYP2C19 and CYP2D6 metabolism, could standard doses accumulate at higher-than-intended blood levels?',
      '2. Would a lower dose or an alternative medication that uses an unaffected clearance pathway be safer for my genetic profile?',
      '3. If we decide to adjust or change my medications, can we design a slow, physician-supervised tapering schedule?',
    ];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    for (const q of sampleQuestions) {
      const lines = doc.splitTextToSize(q, contentWidth - 4);
      doc.text(lines, margin + 2, y);
      y += lines.length * 4.5 + 2.5;
    }

    // Disclaimer Footer
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Educational research & appointment-preparation sample only — not medical advice. Consult a licensed physician or pharmacist before changing medications.',
      margin,
      pageHeight - 11
    );
    doc.text('prescriptionscreen.com • Sample Packet (Redacted)', margin, pageHeight - 6.5);
    doc.text('Page 1 of 1', pageWidth - margin, pageHeight - 6.5, { align: 'right' });

    doc.save('Prescription_Screen_Sample_Discussion_Packet_Redacted.pdf');
  }
}
