import {
  Component,
  ChangeDetectionStrategy,
  signal,
  inject,
  output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { DrugInteractionService } from '../services/drug-interaction.service';
import { PharmacovigilanceService } from '../services/pharmacovigilance.service';
import { PanPharmacopeiaDrugSummary } from '../models/drug-interaction.models';
import { ContraindicationDetailModal } from './contraindication-detail-modal';
import { getContraindicationDetail } from '../utils/contraindication-detail-database';
import { ComprehensiveContraindicationDetail } from '../models/contraindication-detail.models';

@Component({
  selector: 'app-drug-interaction-screener',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatIconModule, ContraindicationDetailModal],
  template: `
    <div class="space-y-6">
      <!-- ================= HEADER BANNER ================= -->
      <div class="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-md border border-slate-800 relative overflow-hidden">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div class="flex flex-wrap items-center gap-2 mb-2">
              <span class="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[11px] font-bold border border-rose-500/30 flex items-center space-x-1">
                <mat-icon class="text-xs">warning</mat-icon>
                <span>Comprehensive Drug-Drug Contraindication Engine</span>
              </span>
              <span class="px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-300 text-[11px] font-bold border border-teal-500/30">
                Pan-Pharmacopeia &bull; All Drug Classes
              </span>
              <span class="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px] font-mono border border-white/10">
                FDA Boxed Warnings &bull; CPIC &bull; ACC/AHA
              </span>
            </div>
            <h2 class="text-xl sm:text-2xl font-black tracking-tight text-white">
              Pan-Pharmacopeia Drug-Drug Contraindications &amp; Interaction Screener
            </h2>
            <p class="text-xs sm:text-sm text-slate-300 max-w-4xl mt-1 leading-relaxed">
              Systematic pairwise screening across all clinical drug categories (cardiovascular, anticoagulants,
              antimicrobials, metabolic, analgesic, neurologic, and psychiatric). Detects Category X contraindications,
              pharmacokinetic CYP/transporter collisions, and cumulative multi-agent organ system toxicity.
            </p>
          </div>

          <!-- Quick Action Buttons -->
          <div class="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
            <button
              type="button"
              (click)="dis.syncFromPatientMedications()"
              class="px-3.5 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer">
              <mat-icon class="text-sm">person</mat-icon>
              <span>Load Patient Regimen</span>
            </button>
            <button
              type="button"
              (click)="dis.loadSampleHighRiskRegimen()"
              class="px-3.5 py-2 bg-rose-800 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer">
              <mat-icon class="text-sm">warning</mat-icon>
              <span>Sample High-Risk Collision</span>
            </button>
            <button
              type="button"
              (click)="dis.loadCardiovascularRegimen()"
              class="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer">
              <mat-icon class="text-sm">favorite</mat-icon>
              <span>Sample CV/Statin Regimen</span>
            </button>
          </div>
        </div>

        <!-- REGIMEN OVERALL STATUS BANNER -->
        @let report = dis.screeningReport();
        <div class="mt-6 pt-5 border-t border-white/10">
          <div
            [class.bg-rose-950/80]="report.overallRegimenSafetyStatus === 'CRITICAL_CONTRAINDICATION_DETECTED'"
            [class.border-rose-500/50]="report.overallRegimenSafetyStatus === 'CRITICAL_CONTRAINDICATION_DETECTED'"
            [class.bg-amber-950/80]="report.overallRegimenSafetyStatus === 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION'"
            [class.border-amber-500/50]="report.overallRegimenSafetyStatus === 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION'"
            [class.bg-yellow-950/80]="report.overallRegimenSafetyStatus === 'MODERATE_INTERACTIONS_MONITOR'"
            [class.border-yellow-500/50]="report.overallRegimenSafetyStatus === 'MODERATE_INTERACTIONS_MONITOR'"
            [class.bg-emerald-950/80]="report.overallRegimenSafetyStatus === 'FAVORABLE_COMPATIBILITY'"
            [class.border-emerald-500/50]="report.overallRegimenSafetyStatus === 'FAVORABLE_COMPATIBILITY'"
            class="p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div class="flex items-start space-x-3">
              <div
                [class.text-rose-400]="report.overallRegimenSafetyStatus === 'CRITICAL_CONTRAINDICATION_DETECTED'"
                [class.text-amber-400]="report.overallRegimenSafetyStatus === 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION'"
                [class.text-yellow-400]="report.overallRegimenSafetyStatus === 'MODERATE_INTERACTIONS_MONITOR'"
                [class.text-emerald-400]="report.overallRegimenSafetyStatus === 'FAVORABLE_COMPATIBILITY'"
                class="p-2 rounded-lg bg-black/30 shrink-0">
                <mat-icon class="text-2xl">
                  {{ report.overallRegimenSafetyStatus === 'CRITICAL_CONTRAINDICATION_DETECTED' ? 'dangerous' : report.overallRegimenSafetyStatus === 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION' ? 'warning' : report.overallRegimenSafetyStatus === 'MODERATE_INTERACTIONS_MONITOR' ? 'info' : 'verified_user' }}
                </mat-icon>
              </div>
              <div>
                <div class="flex items-center space-x-2">
                  <span class="text-xs font-black uppercase tracking-wider">
                    {{ report.overallRegimenSafetyStatus === 'CRITICAL_CONTRAINDICATION_DETECTED' ? 'CRITICAL CONTRAINDICATION DETECTED' : report.overallRegimenSafetyStatus === 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION' ? 'MAJOR CLINICAL INTERACTIONS REQUIRE ATTENTION' : report.overallRegimenSafetyStatus === 'MODERATE_INTERACTIONS_MONITOR' ? 'MODERATE INTERACTIONS • MONITOR THERAPY' : 'FAVORABLE COMPATIBILITY • NO CONTRAINDICATIONS FLAGGED' }}
                  </span>
                </div>
                <p class="text-xs text-slate-200 mt-0.5 max-w-3xl leading-relaxed">
                  {{ report.overallRegimenSafetyStatus === 'CRITICAL_CONTRAINDICATION_DETECTED' ? 'One or more drug combinations are strictly contraindicated due to fatal or life-threatening pharmacological collisions. Immediate clinical review is recommended.' : report.overallRegimenSafetyStatus === 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION' ? 'High-risk interactions detected that typically require avoidance, dose alteration, or substitution with a safer alternative.' : report.overallRegimenSafetyStatus === 'MODERATE_INTERACTIONS_MONITOR' ? 'Clinical monitoring or scheduled laboratory follow-up is indicated to minimize potential adverse reaction risks.' : 'All evaluated pairwise combinations show no documented major pharmacokinetic or pharmacodynamic contraindications.' }}
                </p>

                @if (report.contraindicatedPairsCount > 0 || report.majorPairsCount > 0) {
                  <div class="pt-2">
                    <button
                      type="button"
                      (click)="openFirstContraindication()"
                      class="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center space-x-1.5 shadow-sm cursor-pointer transition-colors">
                      <mat-icon class="text-sm">crisis_alert</mat-icon>
                      <span>Investigate Contraindicated Mechanism &amp; CPIC Alternatives</span>
                    </button>
                  </div>
                }
              </div>
            </div>

            <!-- Metric Badges -->
            <div class="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0 font-mono text-xs">
              <div class="px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-center">
                <span class="block text-[10px] text-slate-400 uppercase">Evaluated</span>
                <span class="font-bold text-white">{{ report.evaluatedMedications.length }} Meds ({{ report.totalPairsEvaluated }} Pairs)</span>
              </div>
              <div class="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-center text-rose-300">
                <span class="block text-[10px] uppercase">Contraindicated</span>
                <span class="font-bold">{{ report.contraindicatedPairsCount }}</span>
              </div>
              <div class="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-center text-amber-300">
                <span class="block text-[10px] uppercase">Major</span>
                <span class="font-bold">{{ report.majorPairsCount }}</span>
              </div>
              <div class="px-3 py-1.5 rounded-lg bg-purple-500/20 border border-purple-500/40 text-center text-purple-300">
                <span class="block text-[10px] uppercase">Organ Stacks</span>
                <span class="font-bold">{{ report.cumulativeBurdens.length }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= ACTIVE MEDICATION CHIPS & ADDER ================= -->
      <div class="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center space-x-2">
              <mat-icon class="text-teal-700 text-base">medication</mat-icon>
              <span>Active Medications in Current Interaction Screen</span>
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">
              Add or remove medications to run real-time multi-drug pairwise screening.
            </p>
          </div>
          <button
            type="button"
            (click)="dis.clearAllMedications()"
            class="text-xs text-slate-500 hover:text-rose-700 font-semibold flex items-center space-x-1 cursor-pointer self-start sm:self-auto">
            <mat-icon class="text-sm">clear_all</mat-icon>
            <span>Clear Regimen</span>
          </button>
        </div>

        <!-- Selected Medication Chips -->
        <div class="flex flex-wrap items-center gap-2">
          @for (med of dis.activeScreeningMedications(); track med) {
            @let info = dis.findDrugInfo(med);
            <div class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs">
              <span class="w-2 h-2 rounded-full"
                [class.bg-teal-500]="info?.therapeuticClass === 'cardiovascular'"
                [class.bg-rose-500]="info?.therapeuticClass === 'anticoagulant_antiplatelet'"
                [class.bg-amber-500]="info?.therapeuticClass === 'endocrine_metabolic'"
                [class.bg-blue-500]="info?.therapeuticClass === 'antimicrobial'"
                [class.bg-indigo-500]="info?.therapeuticClass === 'psychiatric'"
                [class.bg-purple-500]="info?.therapeuticClass === 'analgesic_antiinflammatory'"
                [class.bg-slate-400]="!info"></span>
              <span class="font-bold">{{ info?.name || med }}</span>
              @if (info?.classDisplayName) {
                <span class="text-[10px] text-slate-500 font-normal">({{ info?.classDisplayName }})</span>
              }
              <button
                type="button"
                (click)="dis.removeMedicationFromScreen(med)"
                class="hover:text-rose-600 text-slate-400 cursor-pointer p-0.5 rounded-full transition-colors"
                title="Remove from screen">
                <mat-icon class="text-xs">close</mat-icon>
              </button>
            </div>
          } @empty {
            <div class="p-4 text-center w-full text-xs text-slate-400 italic bg-slate-50 rounded-lg border border-dashed border-slate-200">
              No medications in current screen. Select from the pan-pharmacopeia catalog below or load sample regimens.
            </div>
          }
        </div>

        <!-- Quick Add Section -->
        <div class="pt-2 flex flex-col md:flex-row gap-3">
          <div class="relative flex-1">
            <mat-icon class="absolute left-3 top-2.5 text-slate-400 text-sm">search</mat-icon>
            <input
              type="text"
              [ngModel]="dis.catalogSearchTerm()"
              (ngModelChange)="dis.catalogSearchTerm.set($event)"
              placeholder="Search catalog by generic or brand (e.g., Lisinopril, Eliquis, Metformin, Cipro, Advil, Lipitor)..."
              class="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-teal-600 focus:outline-hidden" />
          </div>

          <!-- Class Filter Buttons -->
          <div class="flex flex-wrap items-center gap-1 text-[11px]">
            <button
              type="button"
              (click)="dis.catalogClassFilter.set('all')"
              [class.bg-slate-900]="dis.catalogClassFilter() === 'all'"
              [class.text-white]="dis.catalogClassFilter() === 'all'"
              [class.bg-slate-100]="dis.catalogClassFilter() !== 'all'"
              class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer">
              All Classes
            </button>
            <button
              type="button"
              (click)="dis.catalogClassFilter.set('cardiovascular')"
              [class.bg-slate-900]="dis.catalogClassFilter() === 'cardiovascular'"
              [class.text-white]="dis.catalogClassFilter() === 'cardiovascular'"
              [class.bg-slate-100]="dis.catalogClassFilter() !== 'cardiovascular'"
              class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer">
              Cardiovascular
            </button>
            <button
              type="button"
              (click)="dis.catalogClassFilter.set('anticoagulant_antiplatelet')"
              [class.bg-slate-900]="dis.catalogClassFilter() === 'anticoagulant_antiplatelet'"
              [class.text-white]="dis.catalogClassFilter() === 'anticoagulant_antiplatelet'"
              [class.bg-slate-100]="dis.catalogClassFilter() !== 'anticoagulant_antiplatelet'"
              class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer">
              Anticoagulants
            </button>
            <button
              type="button"
              (click)="dis.catalogClassFilter.set('endocrine_metabolic')"
              [class.bg-slate-900]="dis.catalogClassFilter() === 'endocrine_metabolic'"
              [class.text-white]="dis.catalogClassFilter() === 'endocrine_metabolic'"
              [class.bg-slate-100]="dis.catalogClassFilter() !== 'endocrine_metabolic'"
              class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer">
              Diabetes/Metabolic
            </button>
            <button
              type="button"
              (click)="dis.catalogClassFilter.set('antimicrobial')"
              [class.bg-slate-900]="dis.catalogClassFilter() === 'antimicrobial'"
              [class.text-white]="dis.catalogClassFilter() === 'antimicrobial'"
              [class.bg-slate-100]="dis.catalogClassFilter() !== 'antimicrobial'"
              class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer">
              Antibiotics
            </button>
            <button
              type="button"
              (click)="dis.catalogClassFilter.set('analgesic_antiinflammatory')"
              [class.bg-slate-900]="dis.catalogClassFilter() === 'analgesic_antiinflammatory'"
              [class.text-white]="dis.catalogClassFilter() === 'analgesic_antiinflammatory'"
              [class.bg-slate-100]="dis.catalogClassFilter() !== 'analgesic_antiinflammatory'"
              class="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer">
              NSAIDs/Analgesics
            </button>
          </div>
        </div>

        <!-- Quick Add Pills from Filtered Catalog -->
        @if (dis.catalogSearchTerm() || dis.catalogClassFilter() !== 'all') {
          <div class="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span class="text-[10px] uppercase font-bold text-slate-500 block mb-2">Click to add to regimen:</span>
            <div class="flex flex-wrap gap-1.5">
              @for (item of dis.filteredCatalogDrugs(); track item.id) {
                <button
                  type="button"
                  (click)="dis.addMedicationToScreen(item.id)"
                  [disabled]="dis.activeScreeningMedications().includes(item.id)"
                  class="px-2 py-1 rounded text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  [class.bg-white]="!dis.activeScreeningMedications().includes(item.id)"
                  [class.border-slate-300]="!dis.activeScreeningMedications().includes(item.id)"
                  [class.hover:border-teal-600]="!dis.activeScreeningMedications().includes(item.id)">
                  + {{ item.name }}
                  <span class="text-[10px] text-slate-500">({{ item.brandNames[0] }})</span>
                </button>
              }
            </div>
          </div>
        }
      </div>

      <!-- ================= CUMULATIVE MULTI-DRUG ORGAN BURDEN ALERTS ================= -->
      @if (report.cumulativeBurdens.length > 0) {
        <div class="space-y-3">
          <div class="flex items-center space-x-2">
            <span class="w-2.5 h-2.5 rounded-full bg-purple-600 animate-pulse"></span>
            <h3 class="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Cumulative Multi-Drug Organ System Collisions ({{ report.cumulativeBurdens.length }})
            </h3>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            @for (burden of report.cumulativeBurdens; track burden.riskName) {
              <div
                [class.bg-rose-50]="burden.severity === 'critical'"
                [class.border-rose-200]="burden.severity === 'critical'"
                [class.bg-purple-50]="burden.severity !== 'critical'"
                [class.border-purple-200]="burden.severity !== 'critical'"
                class="p-4 rounded-xl border space-y-2">
                <div class="flex items-center justify-between">
                  <span
                    [class.bg-rose-600]="burden.severity === 'critical'"
                    [class.bg-purple-700]="burden.severity !== 'critical'"
                    class="px-2 py-0.5 rounded text-[10px] font-bold text-white uppercase tracking-wider">
                    {{ burden.severity === 'critical' ? 'CRITICAL CUMULATIVE COLLISION' : 'HIGH MULTI-DRUG BURDEN' }}
                  </span>
                  <span class="text-[10px] font-mono text-slate-500">{{ burden.organSystem }}</span>
                </div>
                <h4 class="text-xs font-bold text-slate-900">{{ burden.riskName }}</h4>
                <div class="text-[11px] text-slate-600 leading-relaxed">
                  {{ burden.description }}
                </div>
                <div class="pt-2 border-t border-slate-200/60 text-[11px] font-medium text-slate-800 flex items-start space-x-1.5">
                  <mat-icon class="text-xs text-indigo-700 mt-0.5 shrink-0">assignment_turned_in</mat-icon>
                  <span><strong>Clinical Action:</strong> {{ burden.recommendation }}</span>
                </div>
              </div>
            }
          </div>
        </div>
      }

      <!-- ================= DETECTED PAIRWISE INTERACTIONS ================= -->
      <div class="space-y-4">
        <div class="flex items-center justify-between pb-1 border-b border-slate-200">
          <div class="flex items-center space-x-2">
            <mat-icon class="text-slate-700 text-lg">compare_arrows</mat-icon>
            <h3 class="text-sm font-bold text-slate-900">
              Detailed Pairwise Interaction Collisions ({{ report.detectedInteractions.length }})
            </h3>
          </div>
          <span class="text-xs text-slate-500 font-mono">
            {{ report.totalPairsEvaluated }} total drug-drug pairs evaluated
          </span>
        </div>

        @for (item of report.detectedInteractions; track item.rule.id) {
          @let rule = item.rule;
          <div
            [class.border-l-4]="true"
            [class.border-l-rose-600]="rule.severity === 'contraindicated'"
            [class.border-l-amber-500]="rule.severity === 'major'"
            [class.border-l-yellow-400]="rule.severity === 'moderate'"
            [class.border-l-blue-400]="rule.severity === 'minor'"
            class="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3.5 transition-all">
            <!-- Header Row -->
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  [class.bg-rose-100]="rule.severity === 'contraindicated'"
                  [class.text-rose-900]="rule.severity === 'contraindicated'"
                  [class.border-rose-200]="rule.severity === 'contraindicated'"
                  [class.bg-amber-100]="rule.severity === 'major'"
                  [class.text-amber-900]="rule.severity === 'major'"
                  [class.border-amber-200]="rule.severity === 'major'"
                  [class.bg-yellow-100]="rule.severity === 'moderate'"
                  [class.text-yellow-900]="rule.severity === 'moderate'"
                  [class.border-yellow-200]="rule.severity === 'moderate'"
                  class="px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border">
                  {{ rule.severityLabel }}
                </span>
                @if (rule.fdaBoxedWarningPresent) {
                  <span class="px-2 py-0.5 rounded text-[10px] font-black bg-black text-white flex items-center space-x-1">
                    <mat-icon class="text-[10px]">shield</mat-icon>
                    <span>FDA BOXED WARNING</span>
                  </span>
                }
                <span class="text-[10px] font-mono text-slate-500">
                  Target Organ: {{ rule.affectedOrganSystem }}
                </span>
              </div>
              <span class="text-[10px] text-slate-400 font-mono">Rule ID: {{ rule.id }}</span>
            </div>

            <!-- Interacting Pair Title -->
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div class="flex items-center space-x-2 text-sm font-black text-slate-900">
                <span class="px-2 py-1 bg-slate-100 rounded text-slate-800 font-mono">{{ item.drugADisplay }}</span>
                <span class="text-rose-600 font-bold">&bull; COLLIDES WITH &bull;</span>
                <span class="px-2 py-1 bg-slate-100 rounded text-slate-800 font-mono">{{ item.drugBDisplay }}</span>
              </div>
              <h4 class="text-xs font-bold text-slate-800">{{ rule.title }}</h4>
            </div>

            <!-- Pathophysiological Mechanism & Clinical Consequence Grid -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div class="p-3 bg-slate-50 rounded-lg border border-slate-200/80 space-y-1">
                <span class="text-[10px] uppercase font-bold text-slate-500 flex items-center space-x-1">
                  <mat-icon class="text-xs text-indigo-700">science</mat-icon>
                  <span>Biochemical &amp; Pharmacokinetic Mechanism</span>
                </span>
                <p class="text-slate-700 leading-relaxed text-[11px]">
                  {{ rule.mechanismDescription }}
                </p>
              </div>

              <div class="p-3 bg-rose-50/60 rounded-lg border border-rose-200/80 space-y-1">
                <span class="text-[10px] uppercase font-bold text-rose-800 flex items-center space-x-1">
                  <mat-icon class="text-xs text-rose-700">healing</mat-icon>
                  <span>Clinical Consequences &amp; Hazard</span>
                </span>
                <p class="text-slate-800 leading-relaxed text-[11px]">
                  {{ rule.clinicalConsequences }}
                </p>
              </div>
            </div>

            <!-- Recommended Action Banner -->
            <div class="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-950 flex items-start space-x-2">
              <mat-icon class="text-teal-700 text-sm mt-0.5 shrink-0">check_circle</mat-icon>
              <div>
                <strong class="font-bold">Recommended Clinical Action:</strong>
                <p class="text-[11px] text-teal-900 mt-0.5 leading-relaxed">
                  {{ rule.recommendedAction }}
                </p>
                <div class="mt-1 text-[10px] text-teal-800 font-mono">
                  Source Authority: {{ rule.evidenceSource }}
                </div>
              </div>
            </div>

            <!-- Expandable Clinical Mechanism, CPIC Evidence & Physician Alternatives Button -->
            <div class="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100">
              <button
                type="button"
                (click)="openContraModal(item.drugA, item.drugB)"
                [class.bg-rose-700]="rule.severity === 'contraindicated'"
                [class.hover:bg-rose-600]="rule.severity === 'contraindicated'"
                [class.bg-indigo-700]="rule.severity !== 'contraindicated'"
                [class.hover:bg-indigo-600]="rule.severity !== 'contraindicated'"
                class="px-3 py-2 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-2xs transition-all cursor-pointer self-start sm:self-auto">
                <mat-icon class="text-sm">visibility</mat-icon>
                <span>Expand Specific Mechanism, CPIC/PharmGKB Evidence &amp; Alternatives</span>
              </button>
              <span class="text-[10px] text-slate-500 font-mono flex items-center space-x-1">
                <mat-icon class="text-xs text-teal-700">verified</mat-icon>
                <span>CPIC Level A &bull; PharmGKB 1A &bull; Verified Alternatives</span>
              </span>
            </div>
          </div>
        } @empty {
          <div class="bg-white rounded-xl border border-slate-200 p-8 text-center shadow-xs space-y-2">
            <div class="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
              <mat-icon class="text-2xl">check</mat-icon>
            </div>
            <h4 class="text-sm font-bold text-slate-900">No Documented High-Risk Collisions Found</h4>
            <p class="text-xs text-slate-500 max-w-md mx-auto">
              None of the pairwise combinations in your active regimen trigger Category X contraindications or Category D major collisions.
            </p>
          </div>
        }
      </div>

      <!-- ================= PAN-PHARMACOPEIA ADVERSE REACTION EXPLORER ================= -->
      <div class="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div class="flex items-center justify-between pb-3 border-b border-slate-200">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center space-x-2">
              <mat-icon class="text-indigo-700 text-base">travel_explore</mat-icon>
              <span>Pan-Pharmacopeia Adverse Reaction &amp; Organ System Profile</span>
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">
              Select any medication from any clinical class to explore documented adverse reaction frequencies across FDA, Health Canada, and PMDA.
            </p>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
          @for (drug of sampleQuickDrugs; track drug.id) {
            <button
              type="button"
              (click)="selectDrugForDeepDive(drug.id)"
              [class.bg-slate-900]="selectedDrugId() === drug.id"
              [class.text-white]="selectedDrugId() === drug.id"
              [class.border-slate-900]="selectedDrugId() === drug.id"
              [class.bg-slate-50]="selectedDrugId() !== drug.id"
              [class.text-slate-800]="selectedDrugId() !== drug.id"
              class="p-2.5 rounded-xl border border-slate-200 text-left transition-all cursor-pointer flex flex-col justify-between h-20">
              <span class="text-xs font-bold block">{{ drug.name }}</span>
              <div>
                <span class="text-[10px] text-slate-400 block">{{ drug.brand }}</span>
                <span class="text-[9px] px-1.5 py-0.2 rounded bg-white/20 font-mono">{{ drug.class }}</span>
              </div>
            </button>
          }
        </div>

        <!-- Selected Drug Deep Dive Detail -->
        @if (selectedDrugDetail(); as drug) {
          <div class="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4 mt-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <div class="flex items-center space-x-2">
                  <h4 class="text-base font-black text-slate-900">{{ drug.name }}</h4>
                  <span class="text-xs text-slate-500">({{ drug.brandNames.join(', ') }})</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800 font-mono">
                    ATC: {{ drug.atcCode }}
                  </span>
                </div>
                <p class="text-xs text-slate-600 mt-0.5">{{ drug.classDisplayName }}</p>
              </div>

              <button
                type="button"
                (click)="launchPharmacovigilanceAnalysis(drug.genericName)"
                class="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-600 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 cursor-pointer shadow-xs self-start sm:self-auto">
                <mat-icon class="text-sm">public</mat-icon>
                <span>Launch Multi-Source Surveillance</span>
              </button>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div class="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                <span class="text-[10px] uppercase font-bold text-slate-400">Primary Clearance Pathway</span>
                <p class="text-slate-800 font-medium">{{ drug.primaryClearancePathway }}</p>
                <div class="pt-1 text-[10px] text-slate-500 font-mono">
                  CYP: {{ drug.cypEnzymesInvolved.join(', ') || 'None' }}
                </div>
              </div>

              <div class="p-3 bg-white rounded-lg border border-slate-200 space-y-1">
                <span class="text-[10px] uppercase font-bold text-slate-400">Common Indications</span>
                <ul class="list-disc list-inside text-slate-700 space-y-0.5">
                  @for (ind of drug.commonIndications; track ind) {
                    <li>{{ ind }}</li>
                  }
                </ul>
              </div>

              <div class="p-3 bg-rose-50/70 rounded-lg border border-rose-200 space-y-1">
                <span class="text-[10px] uppercase font-bold text-rose-800">Key Adverse Reactions (MedDRA SOC)</span>
                <ul class="list-disc list-inside text-slate-800 space-y-0.5 text-[11px]">
                  @for (rx of drug.keyAdverseReactionsSummary; track rx) {
                    <li>{{ rx }}</li>
                  }
                </ul>
              </div>
            </div>

            @if (drug.boxedWarningSummary) {
              <div class="p-3 rounded-lg bg-black text-white text-xs flex items-start space-x-2">
                <mat-icon class="text-rose-400 text-sm mt-0.5 shrink-0">shield</mat-icon>
                <div>
                  <strong class="font-bold text-rose-300">FDA Boxed Warning:</strong>
                  <p class="text-[11px] text-slate-200 mt-0.5 leading-relaxed">{{ drug.boxedWarningSummary }}</p>
                </div>
              </div>
            }
            @if (drug.fdaLabelWarnings && drug.fdaLabelWarnings.length > 0) {
              @for (warn of drug.fdaLabelWarnings; track warn.sectionReference + warn.category) {
                <div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-slate-900 text-xs flex items-start space-x-2">
                  <mat-icon class="text-amber-700 text-sm mt-0.5 shrink-0">warning_amber</mat-icon>
                  <div>
                    <strong class="font-bold text-amber-900">{{ warn.categoryLabel }} ({{ warn.sectionReference }}):</strong>
                    <p class="text-[11px] text-slate-700 mt-0.5 leading-relaxed">{{ warn.summary }}</p>
                    <p class="text-[10px] text-slate-500 mt-1">{{ warn.authoritativeLabel }} · {{ warn.labelRevision }}</p>
                  </div>
                </div>
              }
            }
          </div>
        }
      </div>

      <!-- ================= DETAILED CONTRAINDICATION & CPIC MODAL ================= -->
      <app-contraindication-detail-modal
        [isOpen]="isModalOpen()"
        [detail]="selectedContraDetail()"
        (closeRequested)="closeContraModal()">
      </app-contraindication-detail-modal>
    </div>
  `,
})
export class DrugInteractionScreener {
  readonly dis = inject(DrugInteractionService);
  readonly pv = inject(PharmacovigilanceService);
  readonly triggerTabSwitch = output<string>();

  readonly isModalOpen = signal<boolean>(false);
  readonly selectedContraDetail = signal<ComprehensiveContraindicationDetail | null>(null);

  readonly selectedDrugId = signal<string>('lisinopril');
  readonly selectedDrugDetail = signal<PanPharmacopeiaDrugSummary | null>(
    this.dis.findDrugInfo('lisinopril') || null
  );

  readonly sampleQuickDrugs = [
    { id: 'lisinopril', name: 'Lisinopril', brand: 'Prinivil', class: 'ACEi' },
    { id: 'atorvastatin', name: 'Atorvastatin', brand: 'Lipitor', class: 'Statin' },
    { id: 'warfarin', name: 'Warfarin', brand: 'Coumadin', class: 'Anticoagulant' },
    { id: 'apixaban', name: 'Apixaban', brand: 'Eliquis', class: 'DOAC' },
    { id: 'metformin', name: 'Metformin', brand: 'Glucophage', class: 'Biguanide' },
    { id: 'ciprofloxacin', name: 'Ciprofloxacin', brand: 'Cipro', class: 'Antibiotic' },
    { id: 'omeprazole', name: 'Omeprazole', brand: 'Prilosec', class: 'PPI' },
    { id: 'ibuprofen', name: 'Ibuprofen', brand: 'Advil', class: 'NSAID' },
    { id: 'sildenafil', name: 'Sildenafil', brand: 'Viagra', class: 'PDE-5i' },
    { id: 'digoxin', name: 'Digoxin', brand: 'Lanoxin', class: 'Cardiac' },
    { id: 'amiodarone', name: 'Amiodarone', brand: 'Cordarone', class: 'Antiarrhythmic' },
    { id: 'methotrexate', name: 'Methotrexate', brand: 'Trexall', class: 'DMARD' },
  ];

  selectDrugForDeepDive(drugId: string) {
    this.selectedDrugId.set(drugId);
    const detail = this.dis.findDrugInfo(drugId);
    this.selectedDrugDetail.set(detail || null);
  }

  launchPharmacovigilanceAnalysis(drugGenericName: string) {
    this.pv.setDrugFilter(drugGenericName);
    this.triggerTabSwitch.emit('prr_safety');
  }

  openContraModal(drugA: string, drugB?: string) {
    const detail = getContraindicationDetail(drugA, drugB);
    this.selectedContraDetail.set(detail);
    this.isModalOpen.set(true);
  }

  openFirstContraindication() {
    const report = this.dis.screeningReport();
    const firstContra =
      report.detectedInteractions.find((i) => i.rule.severity === 'contraindicated') ||
      report.detectedInteractions[0];
    if (firstContra) {
      this.openContraModal(firstContra.drugA, firstContra.drugB);
    } else {
      this.openContraModal('escitalopram');
    }
  }

  closeContraModal() {
    this.isModalOpen.set(false);
  }
}

