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
import { PharmacovigilanceService } from '../services/pharmacovigilance.service';
import {
  PharmacovigilanceSourceId,
  ReactionReportingStats,
} from '../models/pharmacovigilance-sources.models';

@Component({
  selector: 'app-multi-source-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, MatIconModule],
  template: `
    <div class="space-y-6">
      <!-- ================= HERO HEADER & SOURCE SELECTOR ================= -->
      <div class="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-md border border-slate-800 relative overflow-hidden">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div class="flex flex-wrap items-center gap-2 mb-2">
              <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-500/30 flex items-center space-x-1">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Multi-Source Pharmacovigilance Architecture</span>
              </span>
              <span class="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px] font-mono border border-white/10">
                8 Documented Regulatory Databases
              </span>
              <span class="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[11px] font-bold border border-rose-500/30">
                Strict Disproportionality Governance
              </span>
            </div>
            <h2 class="text-xl sm:text-2xl font-black tracking-tight text-white">
              Global Adverse-Reaction Surveillance &amp; Signal Detection Dashboard
            </h2>
            <p class="text-xs sm:text-sm text-slate-300 max-w-4xl mt-1 leading-relaxed">
              Evaluating suspected adverse-reaction reports across international pharmacovigilance databases using source-specific,
              documented interfaces. Computes deterministic Proportional Reporting Ratios (PRR) and Reporting Odds Ratios (ROR)
              off distinct case counts from defined reporting universes.
            </p>
          </div>

          <!-- Quick Action Buttons -->
          <div class="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
            <button
              type="button"
              (click)="triggerPrintReport.emit()"
              class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer">
              <mat-icon class="text-sm">print</mat-icon>
              <span>Printable Report</span>
            </button>
            <button
              type="button"
              (click)="isImportModalOpen.set(true)"
              class="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer">
              <mat-icon class="text-sm">upload_file</mat-icon>
              <span>Authorized Bulk Import</span>
            </button>
          </div>
        </div>

        <!-- SOURCE SELECTION TABS -->
        <div class="mt-6 pt-5 border-t border-white/10">
          <span class="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-2.5">
            Select Pharmacovigilance Data Source:
          </span>
          <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            @for (src of pv.sourcesRegistry(); track src.id) {
              <button
                type="button"
                (click)="selectSource(src.id)"
                [class.bg-white]="pv.selectedSourceId() === src.id"
                [class.text-slate-900]="pv.selectedSourceId() === src.id"
                [class.shadow-md]="pv.selectedSourceId() === src.id"
                [class.ring-2]="pv.selectedSourceId() === src.id"
                [class.ring-emerald-500]="pv.selectedSourceId() === src.id"
                [class.bg-white/10]="pv.selectedSourceId() !== src.id"
                [class.text-slate-200]="pv.selectedSourceId() !== src.id"
                [class.hover:bg-white/15]="pv.selectedSourceId() !== src.id"
                class="p-2.5 rounded-xl text-left transition-all duration-200 cursor-pointer flex flex-col justify-between h-20 border border-white/10">
                <div class="flex items-center justify-between">
                  <span class="text-base">{{ src.jurisdictionFlag }}</span>
                  <span
                    [class.bg-emerald-100]="src.connectionStatus === 'connected_live' && pv.selectedSourceId() === src.id"
                    [class.text-emerald-800]="src.connectionStatus === 'connected_live' && pv.selectedSourceId() === src.id"
                    [class.bg-emerald-500/20]="src.connectionStatus === 'connected_live' && pv.selectedSourceId() !== src.id"
                    [class.text-emerald-300]="src.connectionStatus === 'connected_live' && pv.selectedSourceId() !== src.id"
                    [class.bg-teal-100]="src.connectionStatus === 'import_ready' && pv.selectedSourceId() === src.id"
                    [class.text-teal-800]="src.connectionStatus === 'import_ready' && pv.selectedSourceId() === src.id"
                    [class.bg-teal-500/20]="src.connectionStatus === 'import_ready' && pv.selectedSourceId() !== src.id"
                    [class.text-teal-300]="src.connectionStatus === 'import_ready' && pv.selectedSourceId() !== src.id"
                    [class.bg-amber-500/20]="src.connectionStatus === 'awaiting_credentials'"
                    [class.text-amber-300]="src.connectionStatus === 'awaiting_credentials'"
                    [class.bg-slate-500/20]="src.connectionStatus === 'reference_link_only'"
                    [class.text-slate-400]="src.connectionStatus === 'reference_link_only'"
                    class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider">
                    {{ src.connectionStatus === 'connected_live' ? 'Live' : src.connectionStatus === 'import_ready' ? 'Ready' : src.connectionStatus === 'awaiting_credentials' ? 'Auth Req' : 'Portal' }}
                  </span>
                </div>
                <div>
                  <strong class="block text-xs font-bold leading-tight truncate">
                    {{ src.shortName }}
                  </strong>
                  <span class="text-[10px] opacity-75 truncate block">
                    {{ src.countryOrRegion }}
                  </span>
                </div>
              </button>
            }
          </div>
        </div>
      </div>

      <!-- ================= MANDATORY EPIDEMIOLOGICAL GOVERNANCE BANNER ================= -->
      <div class="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start space-x-3 shadow-xs">
        <mat-icon class="text-amber-600 text-lg shrink-0 mt-0.5">warning</mat-icon>
        <div class="space-y-1">
          <strong class="font-bold text-amber-950 block">
            CRITICAL PHARMACOVIGILANCE INTERPRETATION BOUNDARY:
          </strong>
          <p class="leading-relaxed text-amber-800">
            These data describe <strong>suspected adverse-reaction reports</strong> voluntarily or mandatorily submitted to national regulatory authorities.
            Report frequencies, Proportional Reporting Ratios (PRR), and Reporting Odds Ratios (ROR) represent statistical disproportionality patterns
            within a defined surveillance dataset. <strong>They DO NOT establish individual patient probability, clinical proof of causation, incidence rates,
            or medication recommendations.</strong> Treatment decisions must be based on comprehensive clinical evaluation and licensed prescribing information.
          </p>
        </div>
      </div>

      <!-- ================= ACTIVE SOURCE METADATA CARD ================= -->
      @if (pv.activeSource(); as src) {
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div class="flex items-center space-x-3">
              <span class="text-3xl">{{ src.jurisdictionFlag }}</span>
              <div>
                <div class="flex items-center space-x-2">
                  <h3 class="font-bold text-base text-slate-900">{{ src.displayName }}</h3>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                    {{ src.statusBadgeText }}
                  </span>
                </div>
                <p class="text-xs text-slate-500 mt-0.5">
                  Access Mode: <strong>{{ formatAccessMode(src.accessMode) }}</strong> &bull; Coverage: {{ src.datasetCoverage }}
                </p>
              </div>
            </div>

            <!-- Documentation & Portal Links -->
            <div class="flex flex-wrap items-center gap-2">
              <a
                [href]="src.officialDocUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center space-x-1.5 transition-colors">
                <mat-icon class="text-sm">menu_book</mat-icon>
                <span>Official Documentation</span>
              </a>
              <a
                [href]="src.dataPortalUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold flex items-center space-x-1.5 transition-colors">
                <mat-icon class="text-sm">open_in_new</mat-icon>
                <span>Official Data Portal</span>
              </a>
              @if (src.id === 'who_umc') {
                <button
                  type="button"
                  (click)="pv.openWhoModal()"
                  class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center space-x-1.5 cursor-pointer">
                  <mat-icon class="text-sm">key</mat-icon>
                  <span>Configure UMC Credentials</span>
                </button>
              }
            </div>
          </div>

          <!-- Source Attributes Grid -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 text-xs">
            <div class="bg-slate-50 rounded-xl p-3 border border-slate-200/80">
              <span class="font-bold text-slate-800 block mb-1 flex items-center space-x-1">
                <mat-icon class="text-xs text-slate-500">lock_outline</mat-icon>
                <span>Authentication &amp; Access</span>
              </span>
              <p class="text-slate-600 leading-relaxed">{{ src.authenticationRequirements }}</p>
            </div>
            <div class="bg-slate-50 rounded-xl p-3 border border-slate-200/80">
              <span class="font-bold text-slate-800 block mb-1 flex items-center space-x-1">
                <mat-icon class="text-xs text-slate-500">verified</mat-icon>
                <span>Permitted Uses &amp; Governance</span>
              </span>
              <p class="text-slate-600 leading-relaxed">{{ src.permittedUses }}</p>
            </div>
            <div class="bg-slate-50 rounded-xl p-3 border border-slate-200/80">
              <span class="font-bold text-slate-800 block mb-1 flex items-center space-x-1">
                <mat-icon class="text-xs text-slate-500">copyright</mat-icon>
                <span>Attribution &amp; Licence</span>
              </span>
              <p class="text-slate-600 leading-relaxed">{{ src.attributionRequirements }}</p>
            </div>
          </div>
        </div>
      }

      <!-- ================= SEARCH & NORMALIZATION TOOLBAR ================= -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <!-- Class Filter Tabs & Custom Drug Input -->
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            <span class="text-[10px] uppercase font-bold tracking-wider text-slate-400 mr-1">Class:</span>
            <button
              type="button"
              (click)="activeClassFilter.set('all')"
              [class.bg-slate-900]="activeClassFilter() === 'all'"
              [class.text-white]="activeClassFilter() === 'all'"
              [class.bg-slate-100]="activeClassFilter() !== 'all'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              All ({{ allPanPharmacopeiaDrugOptions.length }})
            </button>
            <button
              type="button"
              (click)="activeClassFilter.set('cardiovascular')"
              [class.bg-slate-900]="activeClassFilter() === 'cardiovascular'"
              [class.text-white]="activeClassFilter() === 'cardiovascular'"
              [class.bg-slate-100]="activeClassFilter() !== 'cardiovascular'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              Cardiovascular
            </button>
            <button
              type="button"
              (click)="activeClassFilter.set('anticoagulant')"
              [class.bg-slate-900]="activeClassFilter() === 'anticoagulant'"
              [class.text-white]="activeClassFilter() === 'anticoagulant'"
              [class.bg-slate-100]="activeClassFilter() !== 'anticoagulant'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              Anticoagulants
            </button>
            <button
              type="button"
              (click)="activeClassFilter.set('metabolic')"
              [class.bg-slate-900]="activeClassFilter() === 'metabolic'"
              [class.text-white]="activeClassFilter() === 'metabolic'"
              [class.bg-slate-100]="activeClassFilter() !== 'metabolic'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              Diabetes / Metabolic
            </button>
            <button
              type="button"
              (click)="activeClassFilter.set('antimicrobial')"
              [class.bg-slate-900]="activeClassFilter() === 'antimicrobial'"
              [class.text-white]="activeClassFilter() === 'antimicrobial'"
              [class.bg-slate-100]="activeClassFilter() !== 'antimicrobial'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              Antibiotics
            </button>
            <button
              type="button"
              (click)="activeClassFilter.set('analgesic')"
              [class.bg-slate-900]="activeClassFilter() === 'analgesic'"
              [class.text-white]="activeClassFilter() === 'analgesic'"
              [class.bg-slate-100]="activeClassFilter() !== 'analgesic'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              NSAIDs / Pain
            </button>
            <button
              type="button"
              (click)="activeClassFilter.set('psychiatric')"
              [class.bg-slate-900]="activeClassFilter() === 'psychiatric'"
              [class.text-white]="activeClassFilter() === 'psychiatric'"
              [class.bg-slate-100]="activeClassFilter() !== 'psychiatric'"
              class="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer">
              Psychiatric / CNS
            </button>
          </div>

          <!-- Custom Drug Search / Entry -->
          <form (submit)="submitCustomDrug(); $event.preventDefault()" class="flex items-center space-x-2">
            <div class="relative">
              <mat-icon class="absolute left-2.5 top-2 text-slate-400 text-sm">medication</mat-icon>
              <input
                type="text"
                [ngModel]="customDrugInput()"
                (ngModelChange)="customDrugInput.set($event)"
                name="customDrug"
                placeholder="Query ANY medication..."
                class="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-52 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500" />
            </div>
            <button
              type="submit"
              class="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 text-white rounded-lg text-xs font-bold cursor-pointer">
              Query
            </button>
          </form>
        </div>

        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <!-- Drug Selector Pills -->
          <div class="space-y-1.5 flex-1">
            <span class="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
              Active Substance (Normalized Ingredient):
            </span>
            <div class="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto p-1 bg-slate-50 rounded-lg border border-slate-100">
              @for (drug of drugOptions; track drug.id) {
                <button
                  type="button"
                  (click)="onSelectDrug(drug.id)"
                  [class.bg-indigo-600]="pv.selectedDrugFilter() === drug.id"
                  [class.text-white]="pv.selectedDrugFilter() === drug.id"
                  [class.bg-white]="pv.selectedDrugFilter() !== drug.id"
                  [class.border]="pv.selectedDrugFilter() !== drug.id"
                  [class.border-slate-200]="pv.selectedDrugFilter() !== drug.id"
                  [class.text-slate-700]="pv.selectedDrugFilter() !== drug.id"
                  class="px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer">
                  <span>{{ drug.label }}</span>
                  @if (drug.brand) {
                    <span class="opacity-70 text-[10px] ml-1">({{ drug.brand }})</span>
                  }
                </button>
              }
            </div>
          </div>

        <!-- Reaction Search & Role Filter -->
        <div class="flex flex-wrap items-center gap-3">
          <!-- Reaction Search -->
          <div class="relative">
            <mat-icon class="absolute left-2.5 top-2 text-slate-400 text-sm">search</mat-icon>
            <input
              type="text"
              [ngModel]="pv.reactionSearchTerm()"
              (ngModelChange)="onSearchReaction($event)"
              placeholder="Filter reaction (e.g. Bruxism, Akathisia)..."
              class="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-56 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500" />
          </div>

          <!-- Role Filter -->
          <div class="flex items-center space-x-1 bg-slate-100 p-1 rounded-lg text-xs">
            <button
              type="button"
              (click)="pv.setRoleFilter('all')"
              [class.bg-white]="pv.selectedRoleFilter() === 'all'"
              [class.shadow-2xs]="pv.selectedRoleFilter() === 'all'"
              [class.font-bold]="pv.selectedRoleFilter() === 'all'"
              class="px-2.5 py-1 rounded text-slate-700 cursor-pointer">
              All Roles
            </button>
            <button
              type="button"
              (click)="pv.setRoleFilter('suspect')"
              [class.bg-white]="pv.selectedRoleFilter() === 'suspect'"
              [class.shadow-2xs]="pv.selectedRoleFilter() === 'suspect'"
              [class.font-bold]="pv.selectedRoleFilter() === 'suspect'"
              class="px-2.5 py-1 rounded text-slate-700 cursor-pointer">
              Suspect Only
            </button>
            <button
              type="button"
              (click)="pv.setRoleFilter('concomitant')"
              [class.bg-white]="pv.selectedRoleFilter() === 'concomitant'"
              [class.shadow-2xs]="pv.selectedRoleFilter() === 'concomitant'"
              [class.font-bold]="pv.selectedRoleFilter() === 'concomitant'"
              class="px-2.5 py-1 rounded text-slate-700 cursor-pointer">
              Concomitant
            </button>
          </div>
        </div>
      </div>

      <!-- ================= SOURCE VIEW: CANADA VIGILANCE ================= -->
      @if (pv.selectedSourceId() === 'canada_vigilance') {
        @if (pv.canadaVigilanceResult(); as cv) {
          <div class="space-y-6">
            <!-- 4 Canada Vigilance KPI Cards -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div class="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
                <span class="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Target Drug Cases</span>
                <span class="text-2xl font-black text-slate-900 mt-1 block">
                  {{ cv.targetDrugTotalCases.toLocaleString() }}
                </span>
                <span class="text-xs text-slate-500">In MedEffect Canada database</span>
              </div>
              <div class="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
                <span class="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Total Database Universe</span>
                <span class="text-2xl font-black text-slate-900 mt-1 block">
                  {{ cv.totalDatabaseCases.toLocaleString() }}
                </span>
                <span class="text-xs text-slate-500">Distinct Canadian AERs</span>
              </div>
              <div class="bg-rose-50 rounded-xl p-4 border border-rose-200 shadow-xs">
                <span class="text-[10px] uppercase font-bold text-rose-700 tracking-wider block">Significant Signals</span>
                <span class="text-2xl font-black text-rose-800 mt-1 block">
                  {{ countSignificantSignals(cv.reactions) }}
                </span>
                <span class="text-xs text-rose-600">PRR &ge; 2.0 &amp; &chi;&sup2; &ge; 4.0</span>
              </div>
              <div class="bg-teal-50 rounded-xl p-4 border border-teal-200 shadow-xs">
                <span class="text-[10px] uppercase font-bold text-teal-700 tracking-wider block">Highest PRR Reaction</span>
                <span class="text-xl font-bold text-teal-900 mt-1 block truncate">
                  {{ cv.reactions[0]?.reactionPreferredTerm || 'None' }}
                </span>
                <span class="text-xs text-teal-700">
                  {{ cv.reactions[0]?.prr ? cv.reactions[0].prr + 'x PRR' : 'N/A' }}
                </span>
              </div>
            </div>

            <!-- Canada Vigilance Reaction Table -->
            <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 class="font-bold text-sm text-slate-900">
                    Canada Vigilance Suspected Adverse Reactions: {{ cv.queryDrugNormalized }}
                  </h4>
                  <p class="text-xs text-slate-500">
                    Reporting period: {{ cv.datasetReportingPeriod }} &bull; Source Case Deduplication Applied
                  </p>
                </div>
                <div class="text-xs text-slate-500 flex items-center space-x-1.5">
                  <mat-icon class="text-sm text-emerald-600">check_circle</mat-icon>
                  <span>Distinct case denominator (a + b = {{ cv.targetDrugTotalCases }})</span>
                </div>
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th class="py-3 px-4">MedDRA Reaction Term (PT)</th>
                      <th class="py-3 px-3">System Organ Class (SOC)</th>
                      <th class="py-3 px-3 text-right">Cases (a)</th>
                      <th class="py-3 px-3 text-right">Suspect / Concomitant</th>
                      <th class="py-3 px-3 text-right">PRR [95% CI]</th>
                      <th class="py-3 px-3 text-right">ROR [95% CI]</th>
                      <th class="py-3 px-3 text-right">&chi;&sup2; (Yates)</th>
                      <th class="py-3 px-3 text-center">Signal Status</th>
                      <th class="py-3 px-3 text-center">2x2 Matrix</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    @for (rx of cv.reactions; track rx.reactionPreferredTerm) {
                      <tr class="hover:bg-slate-50 transition-colors">
                        <td class="py-3 px-4 font-semibold text-slate-900">
                          {{ rx.reactionPreferredTerm }}
                        </td>
                        <td class="py-3 px-3 text-slate-500 text-[11px]">
                          {{ rx.meddraSocName || 'General Disorders' }}
                        </td>
                        <td class="py-3 px-3 text-right font-mono font-bold text-slate-900">
                          {{ rx.distinctCaseCount }}
                        </td>
                        <td class="py-3 px-3 text-right text-[11px] text-slate-600 font-mono">
                          <span class="text-rose-700 font-bold">{{ rx.suspectCaseCount ?? 'N/R' }}</span> /
                          <span class="text-slate-500">{{ rx.concomitantCaseCount ?? 'N/R' }}</span>
                        </td>
                        <td class="py-3 px-3 text-right font-mono">
                          @if (rx.prr !== null) {
                            <span class="font-bold text-rose-700">{{ rx.prr }}x</span>
                            @if (rx.prrLowerCi !== null && rx.prrUpperCi !== null) {
                              <span class="text-[10px] text-slate-400 block">[{{ rx.prrLowerCi }} - {{ rx.prrUpperCi }}]</span>
                            }
                          } @else {
                            <span class="text-slate-400">-</span>
                          }
                        </td>
                        <td class="py-3 px-3 text-right font-mono">
                          @if (rx.ror !== null) {
                            <span class="font-bold text-indigo-700">{{ rx.ror }}</span>
                            @if (rx.rorLowerCi !== null && rx.rorUpperCi !== null) {
                              <span class="text-[10px] text-slate-400 block">[{{ rx.rorLowerCi }} - {{ rx.rorUpperCi }}]</span>
                            }
                          } @else {
                            <span class="text-slate-400">-</span>
                          }
                        </td>
                        <td class="py-3 px-3 text-right font-mono text-slate-700 font-bold">
                          {{ rx.chiSquare !== null ? rx.chiSquare : '-' }}
                        </td>
                        <td class="py-3 px-3 text-center">
                          @if (rx.isSignalSignificant) {
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                              Excess Signal
                            </span>
                          } @else {
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                              Baseline
                            </span>
                          }
                        </td>
                        <td class="py-3 px-3 text-center">
                          <button
                            type="button"
                            (click)="viewContingencyDrawer(rx, cv.targetDrugTotalCases, cv.totalDatabaseCases)"
                            class="p-1 rounded hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
                            title="Inspect 2x2 Contingency Matrix">
                            <mat-icon class="text-base">grid_on</mat-icon>
                          </button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              <!-- Health Canada Licence Footer -->
              <div class="p-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
                <span>{{ cv.attribution }}</span>
                <span>Provenance: {{ cv.provenance.dataSource }}</span>
              </div>
            </div>
          </div>
        }
      }

      <!-- ================= SOURCE VIEW: PMDA JADER (JAPAN) ================= -->
      @if (pv.selectedSourceId() === 'pmda_japan') {
        @if (pv.pmdaJaderResult(); as pmda) {
          <div class="space-y-6">
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h4 class="font-bold text-sm text-slate-900">
                    PMDA JADER Japanese Drug Safety Surveillance: {{ pmda.queryDrugNormalized }}
                  </h4>
                  <p class="text-xs text-slate-500">
                    Reporting period: {{ pmda.datasetReportingPeriod }} &bull; JAN Code: {{ pmda.pmdaJanCode || 'N/A' }}
                  </p>
                </div>
                <span class="px-2.5 py-1 rounded bg-teal-50 text-teal-800 font-bold text-xs border border-teal-200">
                  Total JADER Universe: {{ pmda.totalDatabaseCases.toLocaleString() }}
                </span>
              </div>

              <div class="overflow-x-auto mt-4">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th class="py-3 px-4">MedDRA PT (Japanese / English)</th>
                      <th class="py-3 px-3 text-right">Cases (a)</th>
                      <th class="py-3 px-3 text-right">PRR</th>
                      <th class="py-3 px-3 text-right">ROR</th>
                      <th class="py-3 px-3 text-right">&chi;&sup2;</th>
                      <th class="py-3 px-3 text-center">Signal Status</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    @for (rx of pmda.reactions; track rx.reactionPreferredTerm) {
                      <tr class="hover:bg-slate-50 transition-colors">
                        <td class="py-3 px-4 font-semibold text-slate-900">
                          {{ rx.reactionPreferredTerm }}
                          @if (rx.reactionTermJapanese) {
                            <span class="text-slate-500 text-xs font-normal block">{{ rx.reactionTermJapanese }}</span>
                          }
                        </td>
                        <td class="py-3 px-3 text-right font-mono font-bold">{{ rx.distinctCaseCount }}</td>
                        <td class="py-3 px-3 text-right font-mono text-rose-700 font-bold">
                          {{ rx.prr ? rx.prr + 'x' : '-' }}
                        </td>
                        <td class="py-3 px-3 text-right font-mono text-indigo-700 font-bold">
                          {{ rx.ror ? rx.ror : '-' }}
                        </td>
                        <td class="py-3 px-3 text-right font-mono text-slate-700 font-bold">
                          {{ rx.chiSquare !== null ? rx.chiSquare : '-' }}
                        </td>
                        <td class="py-3 px-3 text-center">
                          @if (rx.isSignalSignificant) {
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              Excess Signal
                            </span>
                          } @else {
                            <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600">
                              Baseline
                            </span>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <div class="p-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 mt-4 rounded-b-xl">
                {{ pmda.attribution }}
              </div>
            </div>
          </div>
        }
      }

      <!-- ================= SOURCE VIEW: WHO-UMC VIGIBASE (DISABLED ADAPTER) ================= -->
      @if (pv.selectedSourceId() === 'who_umc') {
        <div class="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs text-center max-w-3xl mx-auto space-y-4">
          <div class="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <mat-icon class="text-3xl">lock</mat-icon>
          </div>
          <h3 class="text-lg font-bold text-slate-900">
            WHO-UMC VigiBase / VigiAccess Adapter: Access Not Configured
          </h3>
          <p class="text-xs text-slate-600 leading-relaxed max-w-xl mx-auto">
            VigiBase is the World Health Organization's global pharmacovigilance database maintained by the Uppsala Monitoring Centre (UMC).
            Access requires an approved UMC bilateral data agreement, institutional credentials, and strict adherence to contractual terms.
          </p>

          <div class="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs text-left space-y-1.5 max-w-xl mx-auto">
            <strong class="font-bold flex items-center space-x-1 text-rose-950">
              <mat-icon class="text-sm">gavel</mat-icon>
              <span>Mandatory WHO-UMC Contractual Limitation:</span>
            </strong>
            <p class="leading-relaxed">
              Per official WHO-UMC terms of access, VigiBase / VigiAccess data <strong>must not be used to confirm or refute clinical causation,
              or to rank medicines by safety</strong>. Differences in national reporting rates, reporting cultures, and market sizes prevent valid
              head-to-head safety rankings between medicines.
            </p>
          </div>

          <div class="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              (click)="pv.openWhoModal()"
              class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer shadow-sm">
              <mat-icon class="text-sm">vpn_key</mat-icon>
              <span>Input Approved UMC API Key &amp; Org ID</span>
            </button>
            <a
              href="https://who-umc.org/vigibase-data-access/"
              target="_blank"
              rel="noopener noreferrer"
              class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold flex items-center space-x-1.5">
              <mat-icon class="text-sm">open_in_new</mat-icon>
              <span>Apply for VigiBase Access at UMC</span>
            </a>
          </div>
        </div>
      }

      <!-- ================= SOURCE VIEW: REFERENCE-LINK-ONLY SOURCES (EMA, MHRA, TGA, ANSM) ================= -->
      @if (pv.selectedSourceId() === 'ema_eudravigilance' || pv.selectedSourceId() === 'mhra_yellowcard' || pv.selectedSourceId() === 'tga_daen' || pv.selectedSourceId() === 'ansm_france') {
        @if (pv.activeSource(); as src) {
          <div class="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs max-w-3xl mx-auto text-center space-y-4">
            <div class="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto text-3xl">
              {{ src.jurisdictionFlag }}
            </div>
            <h3 class="text-lg font-bold text-slate-900">
              {{ src.displayName }}
            </h3>
            <span class="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200 inline-block">
              {{ src.statusBadgeText }}
            </span>
            <p class="text-xs text-slate-600 max-w-xl mx-auto leading-relaxed">
              {{ src.notes }}
            </p>

            <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-left text-xs max-w-xl mx-auto space-y-2">
              <div>
                <strong class="text-slate-800 block">Dataset Scope &amp; Legal Framework:</strong>
                <p class="text-slate-600 mt-0.5">{{ src.reportingUniverseDescription }}</p>
              </div>
              <div>
                <strong class="text-slate-800 block">Access Governance:</strong>
                <p class="text-slate-600 mt-0.5">{{ src.permittedUses }}</p>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
              <a
                [href]="src.dataPortalUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm">
                <mat-icon class="text-sm">open_in_new</mat-icon>
                <span>Launch Official {{ src.shortName }} Portal</span>
              </a>
              <button
                type="button"
                (click)="isImportModalOpen.set(true)"
                class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer">
                <mat-icon class="text-sm">upload_file</mat-icon>
                <span>Import Authorized Export Spreadsheet</span>
              </button>
            </div>
          </div>
        }
      }

      <!-- ================= CROSS-SOURCE COMPARISON MATRIX ================= -->
      @if (pv.comparisonReport(); as comp) {
        <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div class="p-4 bg-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div class="flex items-center space-x-2">
                <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                  Cross-National Concordance
                </span>
                <h4 class="font-bold text-sm text-white">
                  Multi-Source Disproportionality Signal Comparison: {{ comp.drug }}
                </h4>
              </div>
              <p class="text-xs text-slate-300 mt-0.5">
                Comparing Proportional Reporting Ratios (PRR) across independent regulatory jurisdictions.
              </p>
            </div>
            <div class="text-xs text-slate-300 flex items-center space-x-2">
              <span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
              <span>Disproportionate Signal (&ge; 2.0x)</span>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th class="py-3 px-4">Suspected Adverse Event Term</th>
                  <th class="py-3 px-3">openFDA FAERS (US)</th>
                  <th class="py-3 px-3">Canada Vigilance</th>
                  <th class="py-3 px-3">PMDA JADER (Japan)</th>
                  <th class="py-3 px-3">Moore 2010 Benchmark</th>
                  <th class="py-3 px-3 text-center">Jurisdiction Concordance</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (row of comp.comparisonRows; track row.reactionTerm) {
                  <tr class="hover:bg-slate-50 transition-colors">
                    <td class="py-3 px-4">
                      <strong class="font-bold text-slate-900 block">{{ row.reactionTerm }}</strong>
                      <span class="text-[10px] text-slate-500">{{ row.meddraSoc }}</span>
                    </td>
                    <!-- FDA Stats -->
                    <td class="py-3 px-3 font-mono">
                      @if (row.fdaStats) {
                        <span class="font-bold text-slate-900">{{ row.fdaStats.cases.toLocaleString() }} cases</span>
                        <span class="text-rose-700 font-bold ml-1">({{ row.fdaStats.prr }}x PRR)</span>
                      } @else {
                        <span class="text-slate-400">-</span>
                      }
                    </td>
                    <!-- Canada Stats -->
                    <td class="py-3 px-3 font-mono">
                      @if (row.canadaStats) {
                        <span class="font-bold text-slate-900">{{ row.canadaStats.cases.toLocaleString() }} cases</span>
                        <span class="text-rose-700 font-bold ml-1">({{ row.canadaStats.prr }}x PRR)</span>
                      } @else {
                        <span class="text-slate-400">-</span>
                      }
                    </td>
                    <!-- PMDA Japan Stats -->
                    <td class="py-3 px-3 font-mono">
                      @if (row.pmdaStats) {
                        <span class="font-bold text-slate-900">{{ row.pmdaStats.cases.toLocaleString() }} cases</span>
                        <span class="text-rose-700 font-bold ml-1">({{ row.pmdaStats.prr }}x PRR)</span>
                      } @else {
                        <span class="text-slate-400">-</span>
                      }
                    </td>
                    <!-- Moore Published Benchmark -->
                    <td class="py-3 px-3 font-mono">
                      @if (row.publishedBenchmarkStats) {
                        <span class="font-bold text-slate-900">{{ row.publishedBenchmarkStats.cases }} cases</span>
                        <span class="text-indigo-700 font-bold ml-1">({{ row.publishedBenchmarkStats.publishedPrr }}x PRR)</span>
                      } @else {
                        <span class="text-slate-400">-</span>
                      }
                    </td>
                    <!-- Concordance Pill -->
                    <td class="py-3 px-3 text-center">
                      @if ((row.fdaStats?.isSignal ? 1 : 0) + (row.canadaStats?.isSignal ? 1 : 0) + (row.pmdaStats?.isSignal ? 1 : 0) >= 2) {
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                          Cross-Source Signal
                        </span>
                      } @else {
                        <span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600">
                          Isolated
                        </span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="p-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
            {{ comp.interpretationNote }}
          </div>
        </div>
      }

      <!-- ================= CLINICAL EVIDENCE BASE & LITERATURE SYNTHESIS ================= -->
      <div class="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div class="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div class="flex items-center space-x-2">
              <span class="px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                Peer-Reviewed Clinical Evidence
              </span>
              <span class="text-xs text-slate-500 font-mono">9 Grounded Clinical Textbooks &amp; Papers</span>
            </div>
            <h3 class="text-base font-bold text-slate-900 mt-1">
              Clinical Literature Synthesis &amp; Biological Plausibility
            </h3>
            <p class="text-xs text-slate-600 leading-relaxed mt-0.5">
              Integrating landmark clinical trial analyses, systematic reviews, and pharmacogenomic case series grounded in the provided medical attachments.
            </p>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 text-xs font-bold border border-teal-200 shrink-0">
            Biological Grounding
          </span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          @for (lit of pv.literatureEvidence(); track lit.id) {
            <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 flex flex-col justify-between space-y-3 hover:border-indigo-300 transition-colors">
              <div class="space-y-1.5">
                <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-white text-slate-700 border border-slate-200 inline-block">
                  {{ lit.year }} &bull; {{ lit.journal }}
                </span>
                <h4 class="font-bold text-xs text-slate-900 leading-snug line-clamp-2">
                  {{ lit.title }}
                </h4>
                <p class="text-[11px] text-slate-500 font-mono">
                  {{ lit.authors }}
                </p>
                <p class="text-xs text-slate-700 leading-relaxed line-clamp-4 mt-2">
                  {{ lit.clinicalSummary }}
                </p>
              </div>

              <div class="pt-2 border-t border-slate-200 space-y-2 text-[11px]">
                <div>
                  <strong class="text-slate-800 block text-[10px] uppercase tracking-wider">Biological Mechanism:</strong>
                  <p class="text-slate-600 leading-tight mt-0.5">{{ lit.biologicalMechanism }}</p>
                </div>
                <div>
                  <strong class="text-slate-800 block text-[10px] uppercase tracking-wider">Clinical Actionability:</strong>
                  <p class="text-indigo-900 font-medium leading-tight mt-0.5">{{ lit.clinicalActionability }}</p>
                </div>
                @if (lit.localPdfAssetPath) {
                  <a
                    [href]="lit.localPdfAssetPath"
                    target="_blank"
                    class="inline-flex items-center space-x-1 text-indigo-600 hover:text-indigo-800 font-semibold text-[11px] pt-1">
                    <mat-icon class="text-sm">picture_as_pdf</mat-icon>
                    <span>View Grounded PDF Reference</span>
                  </a>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </div>

    <!-- ================= 2x2 CONTINGENCY MATRIX MODAL / DRAWER ================= -->
    @if (selectedContingencyReaction(); as sc) {
      <div class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <span class="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">2x2 Contingency Matrix Audit</span>
              <h4 class="font-bold text-base text-slate-900">{{ sc.reaction.reactionPreferredTerm }}</h4>
            </div>
            <button
              type="button"
              (click)="selectedContingencyReaction.set(null)"
              class="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer">
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <!-- 2x2 Grid Visualization -->
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <div class="grid grid-cols-3 gap-2 text-center text-xs">
              <div class="p-2 font-bold text-slate-500 bg-transparent">Cohort</div>
              <div class="p-2 font-bold text-slate-700 bg-slate-200/60 rounded">With Event</div>
              <div class="p-2 font-bold text-slate-700 bg-slate-200/60 rounded">Without Event</div>

              <!-- Target Drug Row -->
              <div class="p-2 font-bold text-slate-800 text-left">Target Drug</div>
              <div class="p-3 bg-rose-100 rounded text-rose-900 font-mono font-bold">
                a = {{ sc.reaction.distinctCaseCount.toLocaleString() }}
              </div>
              <div class="p-3 bg-white rounded text-slate-700 font-mono">
                b = {{ (sc.targetTotal - sc.reaction.distinctCaseCount).toLocaleString() }}
              </div>

              <!-- Comparator Row -->
              <div class="p-2 font-bold text-slate-800 text-left">All Other Drugs</div>
              <div class="p-3 bg-white rounded text-slate-700 font-mono">
                c = {{ sc.reaction.comparatorCasesWithEvent.toLocaleString() }}
              </div>
              <div class="p-3 bg-white rounded text-slate-700 font-mono">
                d = {{ (sc.databaseTotal - sc.targetTotal - sc.reaction.comparatorCasesWithEvent).toLocaleString() }}
              </div>
            </div>
          </div>

          <!-- Formula Breakdown -->
          <div class="space-y-1.5 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <strong class="text-slate-800 block">Evans PRR Formula:</strong>
            <p class="font-mono text-slate-700">
              PRR = [a / (a + b)] / [c / (c + d)] = {{ sc.reaction.prr }}x
            </p>
            <p class="text-[11px] text-slate-500 mt-1">
              Target rate: {{ (sc.reaction.distinctCaseCount / sc.targetTotal * 100).toFixed(3) }}% &bull;
              Comparator rate: {{ (sc.reaction.comparatorCasesWithEvent / (sc.databaseTotal - sc.targetTotal) * 100).toFixed(4) }}%
            </p>
          </div>

          <div class="flex justify-end pt-2">
            <button
              type="button"
              (click)="selectedContingencyReaction.set(null)"
              class="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg cursor-pointer">
              Close Audit
            </button>
          </div>
        </div>
      </div>
    }

    <!-- ================= WHO CREDENTIALS MODAL ================= -->
    @if (pv.isWhoCredentialsModalOpen()) {
      <div class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-slate-100">
            <h4 class="font-bold text-base text-slate-900">Configure WHO-UMC VigiBase Credentials</h4>
            <button
              type="button"
              (click)="pv.closeWhoModal()"
              class="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer">
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <p class="text-xs text-slate-600 leading-relaxed">
            Enter your organization's approved credentials provided by the Uppsala Monitoring Centre (UMC).
            Keys are strictly held in server-side memory and never exposed to the public.
          </p>

          <div class="space-y-3 text-xs">
            <div>
              <label for="umc-org-id" class="block font-bold text-slate-700 mb-1">UMC Client / Organization ID:</label>
              <input
                id="umc-org-id"
                type="text"
                #orgInput
                [value]="pv.whoOrgId()"
                placeholder="e.g. UMC-ORG-78291"
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500" />
            </div>
            <div>
              <label for="umc-api-key" class="block font-bold text-slate-700 mb-1">UMC API Key / Bearer Token:</label>
              <input
                id="umc-api-key"
                type="password"
                #keyInput
                [value]="pv.whoApiKey()"
                placeholder="Enter authorized VigiAccess API key..."
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500" />
            </div>
          </div>

          <div class="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              (click)="pv.closeWhoModal()"
              class="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              (click)="pv.saveWhoCredentials(keyInput.value, orgInput.value)"
              class="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer">
              Save Credentials
            </button>
          </div>
        </div>
      </div>
    }

    <!-- ================= AUTHORIZED BULK IMPORT MODAL ================= -->
    @if (isImportModalOpen()) {
      <div class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-slate-100">
            <div class="flex items-center space-x-2">
              <mat-icon class="text-indigo-600">upload_file</mat-icon>
              <h4 class="font-bold text-base text-slate-900">Authorized Pharmacovigilance Bulk Ingestion</h4>
            </div>
            <button
              type="button"
              (click)="isImportModalOpen.set(false)"
              class="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer">
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <p class="text-xs text-slate-600 leading-relaxed">
            Upload official CSV extracts downloaded from Health Canada MedEffect, PMDA Japan, or regulatory data portals.
            The engine validates column schemas, deduplicates distinct case report IDs, and dynamically updates the active surveillance metrics.
          </p>

          <!-- Upload Drop Zone -->
          <div
            (dragover)="$event.preventDefault()"
            (drop)="onFileDrop($event)"
            class="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer">
            <mat-icon class="text-4xl text-slate-400">cloud_upload</mat-icon>
            <span class="block text-xs font-bold text-slate-700 mt-2">
              Drag &amp; drop Canada Vigilance or PMDA CSV extract here
            </span>
            <span class="text-[11px] text-slate-500 mt-1 block">or click to browse local files</span>
            <input
              type="file"
              accept=".csv,.txt"
              (change)="onFileInputChange($event)"
              class="hidden"
              #bulkFileInput />
            <button
              type="button"
              (click)="bulkFileInput.click()"
              class="mt-3 px-3.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              Select CSV File
            </button>
          </div>

          @if (pv.isImporting()) {
            <div class="p-3 rounded-lg bg-indigo-50 text-indigo-800 text-xs flex items-center space-x-2">
              <mat-icon class="text-sm animate-spin">sync</mat-icon>
              <span>Validating schema, parsing rows, and deduplicating distinct cases...</span>
            </div>
          }

          @if (pv.lastImportResult(); as res) {
            <div class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1">
              <strong class="font-bold flex items-center space-x-1">
                <mat-icon class="text-sm text-emerald-600">check_circle</mat-icon>
                <span>Import Succeeded</span>
              </strong>
              <p>{{ res.message }}</p>
              <div class="text-[11px] text-emerald-700 font-mono mt-1">
                Rows: {{ res.rowsParsed }} &bull; Distinct Cases: {{ res.distinctCasesExtracted }} &bull; Drugs: {{ res.distinctDrugsMapped }}
              </div>
            </div>
          }

          @if (pv.importError(); as err) {
            <div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1">
              <strong class="font-bold flex items-center space-x-1">
                <mat-icon class="text-sm text-rose-600">error</mat-icon>
                <span>Schema Validation Failed</span>
              </strong>
              <p>{{ err }}</p>
            </div>
          }

          <div class="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              (click)="isImportModalOpen.set(false)"
              class="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold cursor-pointer">
              Done
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class MultiSourceDashboard {
  readonly pv = inject(PharmacovigilanceService);

  readonly triggerPrintReport = output<void>();

  // Modals & Drawers
  readonly isImportModalOpen = signal<boolean>(false);
  readonly selectedContingencyReaction = signal<{
    reaction: ReactionReportingStats;
    targetTotal: number;
    databaseTotal: number;
  } | null>(null);

  // Active Therapeutic Class Filter
  readonly activeClassFilter = signal<string>('all');
  readonly customDrugInput = signal<string>('');
  readonly selectedSocFilter = signal<string>('all');

  // Comprehensive Pan-Pharmacopeia Drug Options
  readonly allPanPharmacopeiaDrugOptions = [
    // Cardiovascular
    { id: 'lisinopril', label: 'Lisinopril', brand: 'Prinivil', class: 'cardiovascular' },
    { id: 'amlodipine', label: 'Amlodipine', brand: 'Norvasc', class: 'cardiovascular' },
    { id: 'losartan', label: 'Losartan', brand: 'Cozaar', class: 'cardiovascular' },
    { id: 'atorvastatin', label: 'Atorvastatin', brand: 'Lipitor', class: 'cardiovascular' },
    { id: 'simvastatin', label: 'Simvastatin', brand: 'Zocor', class: 'cardiovascular' },
    { id: 'digoxin', label: 'Digoxin', brand: 'Lanoxin', class: 'cardiovascular' },
    { id: 'amiodarone', label: 'Amiodarone', brand: 'Cordarone', class: 'cardiovascular' },
    { id: 'nitroglycerin', label: 'Nitroglycerin', brand: 'Nitrostat', class: 'cardiovascular' },
    { id: 'triamterene_hydrochlorothiazide', label: 'Triamterene / HCTZ', brand: 'Dyazide', class: 'cardiovascular' },
    { id: 'spironolactone', label: 'Spironolactone', brand: 'Aldactone', class: 'cardiovascular' },
    { id: 'furosemide', label: 'Furosemide', brand: 'Lasix', class: 'cardiovascular' },
    // Anticoagulants & Antiplatelets
    { id: 'warfarin', label: 'Warfarin', brand: 'Coumadin', class: 'anticoagulant' },
    { id: 'apixaban', label: 'Apixaban', brand: 'Eliquis', class: 'anticoagulant' },
    { id: 'clopidogrel', label: 'Clopidogrel', brand: 'Plavix', class: 'anticoagulant' },
    { id: 'aspirin', label: 'Aspirin', brand: 'Bayer', class: 'anticoagulant' },
    // Diabetes & Metabolic
    { id: 'metformin', label: 'Metformin', brand: 'Glucophage', class: 'metabolic' },
    { id: 'semaglutide', label: 'Semaglutide', brand: 'Ozempic', class: 'metabolic' },
    // Antimicrobials
    { id: 'ciprofloxacin', label: 'Ciprofloxacin', brand: 'Cipro', class: 'antimicrobial' },
    { id: 'amoxicillin', label: 'Amoxicillin', brand: 'Amoxil', class: 'antimicrobial' },
    { id: 'clarithromycin', label: 'Clarithromycin', brand: 'Biaxin', class: 'antimicrobial' },
    // GI & Analgesic
    { id: 'omeprazole', label: 'Omeprazole', brand: 'Prilosec', class: 'gastrointestinal' },
    { id: 'ondansetron', label: 'Ondansetron', brand: 'Zofran', class: 'gastrointestinal' },
    { id: 'ibuprofen', label: 'Ibuprofen', brand: 'Advil', class: 'analgesic' },
    { id: 'tramadol', label: 'Tramadol', brand: 'Ultram', class: 'analgesic' },
    { id: 'methotrexate', label: 'Methotrexate', brand: 'Trexall', class: 'analgesic' },
    // Neurologic & Psychiatric
    { id: 'escitalopram', label: 'Escitalopram', brand: 'Lexapro', class: 'psychiatric' },
    { id: 'citalopram', label: 'Citalopram', brand: 'Celexa', class: 'psychiatric' },
    { id: 'bupropion', label: 'Bupropion', brand: 'Wellbutrin', class: 'psychiatric' },
    { id: 'fluoxetine', label: 'Fluoxetine', brand: 'Prozac', class: 'psychiatric' },
    { id: 'gabapentin', label: 'Gabapentin', brand: 'Neurontin', class: 'psychiatric' },
    { id: 'sildenafil', label: 'Sildenafil', brand: 'Viagra', class: 'cardiovascular' },
  ];

  get drugOptions() {
    const f = this.activeClassFilter();
    if (f === 'all') return this.allPanPharmacopeiaDrugOptions;
    return this.allPanPharmacopeiaDrugOptions.filter((d) => d.class === f);
  }

  submitCustomDrug() {
    const term = this.customDrugInput().trim().toLowerCase();
    if (term) {
      this.pv.setDrugFilter(term);
      this.customDrugInput.set('');
    }
  }

  selectSource(sourceId: PharmacovigilanceSourceId) {
    this.pv.setSource(sourceId);
  }

  onSelectDrug(drugId: string) {
    this.pv.setDrugFilter(drugId);
  }

  onSearchReaction(term: string) {
    this.pv.setReactionSearch(term);
    this.pv.queryCanadaVigilance(this.pv.selectedDrugFilter());
    this.pv.queryPmdaJader(this.pv.selectedDrugFilter());
  }

  countSignificantSignals(reactions: ReactionReportingStats[]): number {
    return reactions.filter((r) => r.isSignalSignificant).length;
  }

  formatAccessMode(mode: string): string {
    switch (mode) {
      case 'api_live':
        return 'Live REST API';
      case 'bulk_download':
        return 'Official Bulk Extract / Open Data';
      case 'authorized_import':
        return 'Authorized Dataset Import';
      case 'reference_link':
        return 'Official Reference Link';
      case 'disabled_awaiting_agreement':
        return 'Awaiting Approved Agreement';
      default:
        return mode;
    }
  }

  viewContingencyDrawer(
    reaction: ReactionReportingStats,
    targetTotal: number,
    databaseTotal: number
  ) {
    this.selectedContingencyReaction.set({
      reaction,
      targetTotal,
      databaseTotal,
    });
  }

  onFileInputChange(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) {
      this.readFile(input.files[0]);
    }
  }

  onFileDrop(event: DragEvent) {
    event.preventDefault();
    if (event.dataTransfer?.files?.length) {
      this.readFile(event.dataTransfer.files[0]);
    }
  }

  private readFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const content = reader.result as string;
      this.pv.importCanadaVigilanceCsv(content, file.name);
    };
    reader.readAsText(file);
  }
}
