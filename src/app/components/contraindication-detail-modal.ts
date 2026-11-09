import {
  Component,
  ChangeDetectionStrategy,
  signal,
  input,
  output,
  inject,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  ComprehensiveContraindicationDetail,
  PhysicianAlternativeOption,
} from '../models/contraindication-detail.models';
import { PharmacogenomicsAdvisor } from '../services/pharmacogenomics.service';
import { DrugInteractionService } from '../services/drug-interaction.service';
import { UserConfirmedMedication } from '../models/health.models';

@Component({
  selector: 'app-contraindication-detail-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule],
  template: `
    @if (isOpen() && detail(); as d) {
      <!-- Backdrop with smooth fade -->
      <div
        class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="'modal-title-' + d.id">

        <!-- Backdrop Overlay Button -->
        <button
          type="button"
          class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs transition-opacity cursor-default w-full h-full border-0 p-0 m-0"
          aria-label="Close contraindication modal backdrop"
          tabindex="-1"
          (click)="closeModal()">
        </button>

        <!-- Modal Dialog Box -->
        <div
          class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden transform transition-all my-auto relative z-10">

          <!-- ================= MODAL HEADER ================= -->
          <div
            [class.bg-rose-950]="d.severity.includes('contraindicated') || d.severity.includes('critical')"
            [class.bg-amber-950]="d.severity.includes('major')"
            class="text-white p-5 sm:p-6 shrink-0 relative border-b border-white/10">

            <div class="flex items-start justify-between gap-4">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    [class.bg-rose-600]="d.severity.includes('contraindicated') || d.severity.includes('critical')"
                    [class.bg-amber-600]="d.severity.includes('major')"
                    class="px-2.5 py-1 rounded-md text-[11px] font-black uppercase tracking-wider text-white shadow-xs inline-flex items-center gap-1.5">
                    <mat-icon class="text-xs">crisis_alert</mat-icon>
                    <span>{{ d.severityBadge }}</span>
                  </span>

                  <span class="px-2.5 py-1 rounded-md bg-white/15 text-slate-200 text-[11px] font-mono border border-white/10">
                    CPIC {{ d.clinicalEvidence.cpicLevel }} &bull; PharmGKB {{ d.clinicalEvidence.pharmGkbLevel }}
                  </span>

                  @if (d.category === 'drug_drug_collision') {
                    <span class="px-2 py-0.5 rounded text-[11px] bg-rose-500/30 text-rose-200 border border-rose-400/40">
                      Drug-Drug Collision
                    </span>
                  } @else {
                    <span class="px-2 py-0.5 rounded text-[11px] bg-teal-500/30 text-teal-200 border border-teal-400/40">
                      Pharmacogenomic Metabolism Defect
                    </span>
                  }
                </div>

                <div class="flex flex-wrap items-baseline gap-2">
                  <h2 [id]="'modal-title-' + d.id" class="text-xl sm:text-2xl font-black tracking-tight text-white">
                    {{ d.medicationName }}
                  </h2>
                  @if (d.brandName) {
                    <span class="text-base text-slate-300 font-medium">({{ d.brandName }})</span>
                  }
                  @if (d.collidingDrug) {
                    <span class="text-rose-300 font-bold text-sm flex items-center gap-1">
                      <mat-icon class="text-base">close</mat-icon>
                      <span>COLLIDES WITH: {{ d.collidingDrug }} {{ d.collidingDrugBrand ? '(' + d.collidingDrugBrand + ')' : '' }}</span>
                    </span>
                  }
                </div>

                <p class="text-xs sm:text-sm text-slate-300 leading-relaxed font-medium">
                  {{ d.headline }}
                </p>
              </div>

              <!-- Close Button -->
              <button
                type="button"
                (click)="closeModal()"
                class="text-slate-300 hover:text-white bg-white/10 hover:bg-white/20 p-2 rounded-xl transition-colors cursor-pointer shrink-0"
                aria-label="Close contraindication detailed modal">
                <mat-icon class="text-xl">close</mat-icon>
              </button>
            </div>

            <!-- Tab Navigation Bar inside Modal -->
            <div class="flex items-center space-x-1 sm:space-x-2 mt-5 pt-4 border-t border-white/10 overflow-x-auto text-xs font-bold">
              <button
                type="button"
                (click)="activeSubTab.set('mechanism')"
                [class.bg-white]="activeSubTab() === 'mechanism'"
                [class.text-slate-900]="activeSubTab() === 'mechanism'"
                [class.bg-white/10]="activeSubTab() !== 'mechanism'"
                [class.text-slate-200]="activeSubTab() !== 'mechanism'"
                class="px-3 py-2 rounded-lg transition-all flex items-center space-x-1.5 shrink-0 cursor-pointer">
                <mat-icon class="text-sm">science</mat-icon>
                <span>1. Specific Interaction Mechanism</span>
              </button>

              <button
                type="button"
                (click)="activeSubTab.set('evidence')"
                [class.bg-white]="activeSubTab() === 'evidence'"
                [class.text-slate-900]="activeSubTab() === 'evidence'"
                [class.bg-white/10]="activeSubTab() !== 'evidence'"
                [class.text-slate-200]="activeSubTab() !== 'evidence'"
                class="px-3 py-2 rounded-lg transition-all flex items-center space-x-1.5 shrink-0 cursor-pointer">
                <mat-icon class="text-sm">verified</mat-icon>
                <span>2. CPIC &amp; PharmGKB Evidence Level</span>
              </button>

              <button
                type="button"
                (click)="activeSubTab.set('alternatives')"
                [class.bg-white]="activeSubTab() === 'alternatives'"
                [class.text-slate-900]="activeSubTab() === 'alternatives'"
                [class.bg-white/10]="activeSubTab() !== 'alternatives'"
                [class.text-slate-200]="activeSubTab() !== 'alternatives'"
                class="px-3 py-2 rounded-lg transition-all flex items-center space-x-1.5 shrink-0 cursor-pointer relative">
                <mat-icon class="text-sm">swap_horiz</mat-icon>
                <span>3. Suggested Alternatives for Physician</span>
                <span class="px-1.5 py-0.2 rounded-full bg-teal-500 text-white text-[9px] font-mono">
                  {{ d.physicianAlternatives.length }}
                </span>
              </button>

              <button
                type="button"
                (click)="activeSubTab.set('action_plan')"
                [class.bg-white]="activeSubTab() === 'action_plan'"
                [class.text-slate-900]="activeSubTab() === 'action_plan'"
                [class.bg-white/10]="activeSubTab() !== 'action_plan'"
                [class.text-slate-200]="activeSubTab() !== 'action_plan'"
                class="px-3 py-2 rounded-lg transition-all flex items-center space-x-1.5 shrink-0 cursor-pointer">
                <mat-icon class="text-sm">assignment</mat-icon>
                <span>4. Physician Action &amp; EHR Note</span>
              </button>
            </div>
          </div>

          <!-- ================= MODAL BODY ================= -->
          <div class="p-6 overflow-y-auto space-y-6 flex-1 text-slate-800 text-sm">

            <!-- ================= TAB 1: INTERACTION MECHANISM ================= -->
            @if (activeSubTab() === 'mechanism') {
              <div class="space-y-5">
                <!-- Summary Card -->
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Pathophysiological &amp; Biochemical Cascade
                    </span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                      {{ d.interactionMechanism.typeDisplay }}
                    </span>
                  </div>
                  <h3 class="text-base font-black text-slate-900">
                    {{ d.interactionMechanism.title }}
                  </h3>
                  <p class="text-xs text-slate-700 leading-relaxed">
                    {{ d.interactionMechanism.summary }}
                  </p>
                </div>

                <!-- Step-by-Step Pathophysiological Mechanism Cascade -->
                <div class="space-y-2.5">
                  <h4 class="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center space-x-1.5">
                    <mat-icon class="text-indigo-600 text-base">account_tree</mat-icon>
                    <span>Molecular &amp; Enzymatic Cascade Step-by-Step</span>
                  </h4>
                  <div class="grid grid-cols-1 gap-2.5">
                    @for (step of d.interactionMechanism.stepByStepCascade; track $index) {
                      <div class="flex items-start space-x-3 p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
                        <div class="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                          {{ $index + 1 }}
                        </div>
                        <p class="text-xs text-slate-800 leading-relaxed font-medium">
                          {{ step }}
                        </p>
                      </div>
                    }
                  </div>
                </div>

                <!-- Enzymes & Affected Organs Two-Column Grid -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <!-- Enzymes Involved -->
                  <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span class="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center space-x-1.5">
                      <mat-icon class="text-teal-700 text-sm">biotech</mat-icon>
                      <span>Key Enzymes &amp; Transporters</span>
                    </span>
                    <div class="flex flex-wrap gap-1.5 pt-1">
                      @for (enz of d.interactionMechanism.enzymesInvolved; track enz) {
                        <span class="px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 text-xs font-mono font-semibold shadow-2xs">
                          {{ enz }}
                        </span>
                      }
                      @for (tr of d.interactionMechanism.transportersInvolved; track tr) {
                        <span class="px-2.5 py-1 rounded-md bg-white border border-purple-300 text-purple-900 text-xs font-mono font-semibold shadow-2xs">
                          {{ tr }}
                        </span>
                      }
                    </div>
                  </div>

                  <!-- Affected Organ Systems -->
                  <div class="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
                    <span class="text-xs font-bold uppercase tracking-wider text-rose-800 flex items-center space-x-1.5">
                      <mat-icon class="text-rose-700 text-sm">healing</mat-icon>
                      <span>Compromised Organ Systems</span>
                    </span>
                    <ul class="space-y-1 pt-1 text-xs text-slate-800">
                      @for (org of d.interactionMechanism.affectedOrganSystems; track org) {
                        <li class="flex items-start space-x-1.5">
                          <mat-icon class="text-rose-600 text-xs mt-0.5 shrink-0">arrow_right</mat-icon>
                          <span>{{ org }}</span>
                        </li>
                      }
                    </ul>
                  </div>
                </div>

                <!-- Secondary Risk Factor Alert -->
                @if (d.interactionMechanism.secondaryRiskFactors) {
                  <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start space-x-2.5">
                    <mat-icon class="text-amber-700 text-base mt-0.5 shrink-0">warning_amber</mat-icon>
                    <div>
                      <strong class="font-bold">Aggravating Clinical Co-Factors:</strong>
                      <p class="mt-0.5 text-amber-900 leading-relaxed">
                        {{ d.interactionMechanism.secondaryRiskFactors }}
                      </p>
                    </div>
                  </div>
                }

                <!-- FDA Boxed Warning Excerpt -->
                @if (d.clinicalEvidence.fdaBoxedWarningExcerpt) {
                  <div class="p-4 rounded-xl bg-slate-900 text-white space-y-1.5 border border-slate-800">
                    <div class="flex items-center space-x-2 text-rose-400 font-bold text-xs uppercase tracking-wider">
                      <mat-icon class="text-base text-rose-500">shield</mat-icon>
                      <span>FDA Black Box Warning Official Excerpt</span>
                    </div>
                    <p class="text-xs text-slate-200 leading-relaxed font-mono">
                      "{{ d.clinicalEvidence.fdaBoxedWarningExcerpt }}"
                    </p>
                  </div>
                }
              </div>
            }

            <!-- ================= TAB 2: CPIC & PHARMGKB EVIDENCE LEVEL ================= -->
            @if (activeSubTab() === 'evidence') {
              <div class="space-y-5">
                <!-- CPIC & PharmGKB Official Badges Card -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <!-- CPIC Level Card -->
                  <div class="p-5 rounded-xl bg-gradient-to-br from-teal-50 to-emerald-50 border-2 border-teal-600 space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-black uppercase tracking-wider text-teal-800">
                        CPIC Evidence Level
                      </span>
                      <span class="px-3 py-1 rounded-full bg-teal-600 text-white text-xs font-black shadow-xs">
                        {{ d.clinicalEvidence.cpicLevel }}
                      </span>
                    </div>
                    <h4 class="text-sm font-black text-teal-950">
                      {{ d.clinicalEvidence.cpicGuidelineTitle }}
                    </h4>
                    <p class="text-xs text-teal-900 leading-relaxed">
                      {{ d.clinicalEvidence.cpicLevelDescription }}
                    </p>
                    @if (d.clinicalEvidence.cpicGuidelineUrl) {
                      <div class="pt-2">
                        <a
                          [href]="d.clinicalEvidence.cpicGuidelineUrl"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="inline-flex items-center space-x-1 text-xs font-bold text-teal-700 hover:text-teal-900 underline">
                          <span>View CPIC Guideline Repository</span>
                          <mat-icon class="text-xs">open_in_new</mat-icon>
                        </a>
                      </div>
                    }
                  </div>

                  <!-- PharmGKB Level Card -->
                  <div class="p-5 rounded-xl bg-gradient-to-br from-indigo-50 to-blue-50 border-2 border-indigo-600 space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-black uppercase tracking-wider text-indigo-800">
                        PharmGKB Clinical Annotation Level
                      </span>
                      <span class="px-3 py-1 rounded-full bg-indigo-600 text-white text-xs font-black shadow-xs">
                        {{ d.clinicalEvidence.pharmGkbLevel }}
                      </span>
                    </div>
                    <h4 class="text-sm font-black text-indigo-950">
                      Clinical Annotation {{ d.clinicalEvidence.pharmGkbAnnotationId }}
                    </h4>
                    <p class="text-xs text-indigo-900 leading-relaxed">
                      {{ d.clinicalEvidence.pharmGkbLevelDescription }}
                    </p>
                    <div class="pt-2 text-xs font-mono text-indigo-800 font-semibold">
                      Primary Biomarker: {{ d.clinicalEvidence.primaryBiomarker }}
                    </div>
                  </div>
                </div>

                <!-- Patient Specific Genotype/Phenotype Observation -->
                @if (d.clinicalEvidence.patientGenotypeObserved) {
                  <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span class="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Patient Clinical Genotype Corroboration
                    </span>
                    <div class="flex flex-wrap items-center gap-4 text-xs font-mono">
                      <div class="p-2.5 rounded-lg bg-white border border-slate-300">
                        <span class="block text-[10px] text-slate-500 uppercase">Observed Genotype</span>
                        <strong class="text-rose-600 text-sm">{{ d.clinicalEvidence.patientGenotypeObserved }}</strong>
                      </div>
                      <div class="p-2.5 rounded-lg bg-white border border-slate-300">
                        <span class="block text-[10px] text-slate-500 uppercase">Enzyme Phenotype</span>
                        <strong class="text-rose-600 text-sm">{{ d.clinicalEvidence.patientPhenotypeObserved }}</strong>
                      </div>
                      <div class="flex-1 text-slate-700 text-xs font-sans">
                        {{ d.clinicalEvidence.clinicalConsequence }}
                      </div>
                    </div>
                  </div>
                }

                <!-- FAERS / Epidemiological Disproportionality Signal if present -->
                @if (d.clinicalEvidence.faersPrrSignal; as signal) {
                  <div class="p-4 rounded-xl bg-rose-50 border border-rose-300 space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-bold uppercase tracking-wider text-rose-900 flex items-center space-x-1.5">
                        <mat-icon class="text-rose-700 text-sm">analytics</mat-icon>
                        <span>Epidemiological PRR &amp; Disproportionality Signal</span>
                      </span>
                      <span class="px-2.5 py-0.5 rounded font-mono font-bold text-xs bg-rose-600 text-white">
                        PRR: {{ signal.prrValue }}x (χ²: {{ signal.chiSquare ?? 'N/A' }})
                      </span>
                    </div>
                    <p class="text-xs text-rose-950 leading-relaxed">
                      {{ signal.signalInterpretation }}
                    </p>
                    <div class="text-[11px] text-rose-800 font-mono italic">
                      Benchmark: {{ signal.benchmarkStudy }}
                    </div>
                  </div>
                }

                <!-- Guideline Peer-Reviewed Citation -->
                <div class="p-4 rounded-xl bg-slate-100 border border-slate-200 text-xs space-y-1 font-mono text-slate-700">
                  <span class="text-[10px] uppercase font-bold text-slate-500 block">Primary Guideline Citation:</span>
                  <p>{{ d.clinicalEvidence.guidelineCitation }}</p>
                </div>
              </div>
            }

            <!-- ================= TAB 3: SUGGESTED ALTERNATIVES FOR PHYSICIAN ================= -->
            @if (activeSubTab() === 'alternatives') {
              <div class="space-y-5">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div>
                    <h3 class="text-sm font-black text-slate-900 flex items-center space-x-2">
                      <mat-icon class="text-teal-700 text-base">swap_horiz</mat-icon>
                      <span>Physician Prescribing Alternatives &amp; Decision Support</span>
                    </h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                      Grounded in CPIC guidelines and pharmacological clearance profiles to bypass the identified contraindication.
                    </p>
                  </div>
                  <span class="text-xs font-mono text-slate-500">
                    {{ d.physicianAlternatives.length }} Alternatives Available
                  </span>
                </div>

                <!-- Alternatives Cards -->
                <div class="grid grid-cols-1 gap-4">
                  @for (alt of d.physicianAlternatives; track alt.id) {
                    <div
                      [class.border-teal-600]="alt.preferenceLevel === 'preferred'"
                      [class.bg-teal-50/20]="alt.preferenceLevel === 'preferred'"
                      [class.border-slate-300]="alt.preferenceLevel !== 'preferred'"
                      class="rounded-xl border-2 p-5 shadow-xs space-y-3.5 transition-all bg-white">

                      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div class="flex items-center space-x-2.5">
                          <span
                            [class.bg-teal-700]="alt.preferenceLevel === 'preferred'"
                            [class.bg-slate-700]="alt.preferenceLevel !== 'preferred'"
                            class="px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider text-white">
                            {{ alt.preferenceBadge }}
                          </span>
                          <h4 class="text-base font-black text-slate-900">
                            {{ alt.name }}
                            @if (alt.brandName) {
                              <span class="text-xs text-slate-500 font-normal">({{ alt.brandName }})</span>
                            }
                          </h4>
                          <span class="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
                            {{ alt.therapeuticClass }}
                          </span>
                        </div>

                        <!-- Action Button: Apply Substitution to Regimen -->
                        <button
                          type="button"
                          (click)="applySubstitution(d, alt)"
                          class="px-3.5 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer self-start sm:self-auto">
                          <mat-icon class="text-sm">done_all</mat-icon>
                          <span>Adopt This Alternative</span>
                        </button>
                      </div>

                      <!-- Pharmacological Rationale -->
                      <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1">
                          <mat-icon class="text-xs text-indigo-700">psychology</mat-icon>
                          <span>Pharmacological Rationale &amp; Clearance Pathway</span>
                        </span>
                        <p class="text-xs text-slate-800 leading-relaxed">
                          {{ alt.pharmacologicalRationale }}
                        </p>
                      </div>

                      <!-- Dosage & Safety Grid -->
                      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div class="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-1">
                          <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                            Dosing &amp; Titration Protocol
                          </span>
                          <p class="text-emerald-950 font-medium leading-relaxed">
                            {{ alt.dosageGuideline }}
                          </p>
                        </div>

                        <div class="p-3 rounded-lg bg-indigo-50/60 border border-indigo-200 space-y-1">
                          <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                            Comparative Safety Profile
                          </span>
                          <p class="text-indigo-950 leading-relaxed">
                            {{ alt.safetyProfile }}
                          </p>
                        </div>
                      </div>

                      <!-- Clinical Monitoring Requirements -->
                      <div class="space-y-1">
                        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Recommended Clinical Monitoring:
                        </span>
                        <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                          @for (req of alt.clinicalMonitoringRequirements; track req) {
                            <li class="flex items-center space-x-1.5 p-1.5 rounded bg-slate-50 border border-slate-100">
                              <mat-icon class="text-teal-700 text-xs shrink-0">check</mat-icon>
                              <span>{{ req }}</span>
                            </li>
                          }
                        </ul>
                      </div>
                    </div>
                  }
                </div>
              </div>
            }

            <!-- ================= TAB 4: PHYSICIAN ACTION & EHR NOTE ================= -->
            @if (activeSubTab() === 'action_plan') {
              <div class="space-y-5">
                <!-- Executive Action Recommendation -->
                <div class="p-5 rounded-xl bg-rose-50 border-2 border-rose-300 space-y-2">
                  <div class="flex items-center space-x-2 text-rose-900 font-black text-xs uppercase tracking-wide">
                    <mat-icon class="text-rose-700">assignment_turned_in</mat-icon>
                    <span>Recommended Physician Action Plan</span>
                  </div>
                  <p class="text-xs text-rose-950 leading-relaxed font-medium">
                    {{ d.suggestedActionForPhysician }}
                  </p>
                </div>

                <!-- Structured Monitoring Protocol Checklist -->
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <h4 class="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center space-x-1.5">
                    <mat-icon class="text-slate-700 text-sm">checklist</mat-icon>
                    <span>Follow-Up &amp; Safety Protocol Checklist</span>
                  </h4>
                  <ul class="space-y-2 text-xs text-slate-800">
                    @for (item of d.monitoringProtocol; track item) {
                      <li class="flex items-start space-x-2 p-2 rounded-lg bg-white border border-slate-200">
                        <mat-icon class="text-teal-700 text-sm mt-0.5 shrink-0">task_alt</mat-icon>
                        <span class="leading-relaxed">{{ item }}</span>
                      </li>
                    }
                  </ul>
                </div>

                <!-- One-Click EHR Note Documentation -->
                <div class="space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center space-x-1.5">
                      <mat-icon class="text-indigo-700 text-sm">content_copy</mat-icon>
                      <span>EHR Charting Documentation Template (Ready to Copy)</span>
                    </span>
                    <button
                      type="button"
                      (click)="copyEhrNote(d.ehrDocumentationTemplate)"
                      class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center space-x-1 cursor-pointer transition-colors shadow-2xs">
                      <mat-icon class="text-xs">{{ copiedNote() ? 'check' : 'content_copy' }}</mat-icon>
                      <span>{{ copiedNote() ? 'Copied to Clipboard!' : 'Copy EHR Note' }}</span>
                    </button>
                  </div>

                  <pre class="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono whitespace-pre-wrap leading-relaxed border border-slate-800 select-all">{{ d.ehrDocumentationTemplate }}</pre>
                </div>
              </div>
            }
          </div>

          <!-- ================= MODAL FOOTER ================= -->
          <div class="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div class="flex items-center space-x-2 text-xs text-slate-500">
              <mat-icon class="text-sm text-teal-700">verified_user</mat-icon>
              <span>Clinical Pharmacogenomics &amp; Pharmacovigilance Decision Support Engine</span>
            </div>

            <div class="flex items-center space-x-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                (click)="closeModal()"
                class="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer">
                Close View
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class ContraindicationDetailModal {
  readonly pgx = inject(PharmacogenomicsAdvisor);
  readonly dis = inject(DrugInteractionService);

  readonly isOpen = input<boolean>(false);
  readonly detail = input<ComprehensiveContraindicationDetail | null>(null);
  readonly closeRequested = output<void>();
  readonly substitutionApplied = output<{ oldDrugName: string; alternative: PhysicianAlternativeOption }>();

  readonly activeSubTab = signal<'mechanism' | 'evidence' | 'alternatives' | 'action_plan'>('mechanism');
  readonly copiedNote = signal<boolean>(false);

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.isOpen()) {
      this.closeModal();
    }
  }

  closeModal() {
    this.closeRequested.emit();
  }

  copyEhrNote(text: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        this.copiedNote.set(true);
        setTimeout(() => this.copiedNote.set(false), 3000);
      });
    }
  }

  applySubstitution(detail: ComprehensiveContraindicationDetail, alt: PhysicianAlternativeOption) {
    // 1. If in patient active medications, replace it!
    const meds: UserConfirmedMedication[] = this.pgx.currentMedications();
    const targetMed = meds.find(
      (m: UserConfirmedMedication) =>
        m.name.toLowerCase().includes(detail.genericName.toLowerCase()) ||
        detail.genericName.toLowerCase().includes(m.name.toLowerCase()) ||
        (m.genericName && m.genericName.toLowerCase().includes(detail.genericName.toLowerCase()))
    );

    if (targetMed) {
      this.pgx.currentMedications.update((current: UserConfirmedMedication[]) =>
        current.map((m: UserConfirmedMedication) =>
          m.id === targetMed.id
            ? {
                ...m,
                name: alt.name,
                genericName: alt.genericName,
                dose: alt.dosageGuideline.split('.')[0] || m.dose,
                frequency: 'Daily',
                therapeuticClass: alt.therapeuticClass,
                status: 'confirmed' as const,
              }
            : m
        )
      );
      this.pgx.runClinicalAnalysis();
    }

    // 2. Also update in DrugInteractionService
    this.dis.removeMedicationFromScreen(detail.genericName);
    this.dis.addMedicationToScreen(alt.genericName);

    this.substitutionApplied.emit({ oldDrugName: detail.medicationName, alternative: alt });

    // Switch to action plan tab to show confirmation
    this.activeSubTab.set('action_plan');
  }
}
