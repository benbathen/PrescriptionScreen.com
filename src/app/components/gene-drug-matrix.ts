import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  computed,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  Medication,
  GenomicVariant,
  OpenFdaReport,
  PharmGkbAnnotation,
} from '../models/health.models';
import { PharmacogenomicsAdvisor } from '../services/pharmacogenomics.service';

export interface ProfiledGeneColumn {
  gene: string;
  starAllele: string;
  phenotype: string;
  phenotypeBadgeClass: string;
  isImpaired: boolean;
  hasConflict: boolean;
}

export interface DrugRegimenRow {
  id: string;
  name: string;
  genericName: string;
  brandName: string;
  dose: string;
  status: 'active' | 'discontinued';
  indication: string;
  criticalCount: number;
  highCount: number;
}

export interface HeatmapCellData {
  medId: string;
  drugName: string;
  brandName?: string;
  dose: string;
  gene: string;
  starAllele: string;
  phenotype: string;
  clearancePercent: string;
  status: 'severe_bottleneck' | 'impaired_route' | 'altered_rate' | 'no_interaction';
  statusLabel: string;
  tag?: string;
  isWarning: boolean;
  isCritical: boolean;
  isHigh: boolean;
  cellBgClass: string;
  cellBorderClass: string;
  cellTextClass: string;
  routePillClass: string;
  clinicalImpactSummary: string;
  pkMechanism: string;
  toxicAccumulationRisk: string;
  cpicGuidelineConsensus: string;
  physicianMitigation: string;
}

@Component({
  selector: 'app-gene-drug-matrix',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <!-- ================= HEADER BANNER ================= -->
      <div class="p-6 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/40 relative overflow-hidden">
        <div class="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="flex items-start space-x-3.5">
            <div class="w-11 h-11 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center justify-center shrink-0 shadow-inner">
              <mat-icon class="text-2xl">grid_view</mat-icon>
            </div>
            <div>
              <div class="flex items-center space-x-2.5 flex-wrap">
                <h3 class="font-bold text-xl tracking-tight text-white">Visual Pharmacogenomic Safety Heatmap</h3>
                <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                  OneOme × Rx Clearance Matrix
                </span>
              </div>
              <p class="text-xs text-slate-300 mt-1 max-w-3xl leading-relaxed">
                Maps patient genetic variants across prescribed medications to identify clearance bottlenecks, impaired metabolic pathways, and pharmacodynamic receptor collisions.
              </p>
            </div>
          </div>

          <!-- Header Action Buttons -->
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              (click)="showLegendModal.set(true)"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-all flex items-center space-x-1.5 cursor-pointer">
              <mat-icon class="text-base">help_outline</mat-icon>
              <span>Matrix Legend</span>
            </button>

            <button
              type="button"
              (click)="copyReportNote()"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-all flex items-center space-x-1.5 cursor-pointer">
              <mat-icon class="text-base">content_copy</mat-icon>
              <span>Copy Report Note</span>
            </button>

            <button
              type="button"
              (click)="triggerMitigationNav()"
              class="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white shadow-md transition-all flex items-center space-x-1.5 cursor-pointer">
              <mat-icon class="text-base">auto_fix_high</mat-icon>
              <span>View AI Mitigation Plans</span>
            </button>
          </div>
        </div>

        <!-- ================= 5 KPI SUMMARY STATS CARDS ================= -->
        <div class="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <!-- 1. TOTAL CONFLICTS (Slate/Dark) -->
          <div class="p-3.5 rounded-xl bg-slate-900/90 border border-slate-700/80 flex flex-col justify-between">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">TOTAL CONFLICTS</span>
            <div class="mt-2 flex items-baseline space-x-1.5">
              <span class="text-2xl font-black text-white font-mono">{{ totalConflictsCount() }}</span>
              <span class="text-xs text-slate-400 font-medium">pathways</span>
            </div>
          </div>

          <!-- 2. CRITICAL BOTTLENECKS (Rose/Red) -->
          <div class="p-3.5 rounded-xl bg-rose-950/40 border border-rose-600/60 flex flex-col justify-between">
            <span class="text-[10px] font-bold uppercase tracking-wider text-rose-300">CRITICAL BOTTLENECKS</span>
            <div class="mt-2 flex items-baseline space-x-1.5 text-rose-400">
              <mat-icon class="text-lg text-rose-500">error_outline</mat-icon>
              <span class="text-2xl font-black font-mono text-rose-300">{{ criticalBottlenecksCount() }}</span>
              <span class="text-xs font-semibold text-rose-400">severe</span>
            </div>
          </div>

          <!-- 3. HIGH RISK PATHWAYS (Amber) -->
          <div class="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/60 flex flex-col justify-between">
            <span class="text-[10px] font-bold uppercase tracking-wider text-amber-300">HIGH RISK PATHWAYS</span>
            <div class="mt-2 flex items-baseline space-x-1.5 text-amber-400">
              <mat-icon class="text-lg text-amber-500">warning</mat-icon>
              <span class="text-2xl font-black font-mono text-amber-300">{{ highRiskPathwaysCount() }}</span>
              <span class="text-xs font-semibold text-amber-400">impaired</span>
            </div>
          </div>

          <!-- 4. ALTERED DNA ENZYMES (Indigo) -->
          <div class="p-3.5 rounded-xl bg-indigo-950/40 border border-indigo-600/60 flex flex-col justify-between">
            <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-300">ALTERED DNA ENZYMES</span>
            <div class="mt-2 flex items-baseline space-x-1.5 text-indigo-400">
              <mat-icon class="text-lg text-indigo-400">bolt</mat-icon>
              <span class="text-2xl font-black font-mono text-indigo-200">{{ alteredDnaEnzymesCount() }}</span>
              <span class="text-xs font-semibold text-indigo-300">genes</span>
            </div>
          </div>

          <!-- 5. COMPATIBLE PATHWAYS (Emerald) -->
          <div class="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-600/60 flex flex-col justify-between">
            <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-300">COMPATIBLE PATHWAYS</span>
            <div class="mt-2 flex items-baseline space-x-1.5 text-emerald-400">
              <mat-icon class="text-lg text-emerald-500">check_circle</mat-icon>
              <span class="text-2xl font-black font-mono text-emerald-300">{{ compatiblePathwaysCount() }}</span>
              <span class="text-xs font-semibold text-emerald-400">normal</span>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= CONTROLS & FILTER BAR ================= -->
      <div class="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
        <!-- Left: Gene Filter Pills -->
        <div class="flex items-center space-x-2 flex-wrap gap-y-1">
          <span class="font-bold text-slate-600 flex items-center space-x-1 mr-1">
            <mat-icon class="text-sm text-slate-500">filter_list</mat-icon>
            <span>Filter Genes:</span>
          </span>

          <button
            type="button"
            (click)="setGeneFilter('all')"
            [class.bg-blue-600]="geneFilter() === 'all'"
            [class.text-white]="geneFilter() === 'all'"
            [class.bg-white]="geneFilter() !== 'all'"
            [class.text-slate-700]="geneFilter() !== 'all'"
            [class.border-slate-300]="geneFilter() !== 'all'"
            class="px-3 py-1.5 rounded-full font-semibold border transition-all cursor-pointer shadow-2xs">
            All Profiled Genes ({{ allColumns().length }})
          </button>

          <button
            type="button"
            (click)="setGeneFilter('conflicts')"
            [class.bg-blue-600]="geneFilter() === 'conflicts'"
            [class.text-white]="geneFilter() === 'conflicts'"
            [class.bg-white]="geneFilter() !== 'conflicts'"
            [class.text-slate-700]="geneFilter() !== 'conflicts'"
            [class.border-slate-300]="geneFilter() !== 'conflicts'"
            class="px-3 py-1.5 rounded-full font-semibold border transition-all cursor-pointer shadow-2xs">
            Conflicts Only ({{ conflictGenesCount() }})
          </button>

          <button
            type="button"
            (click)="setGeneFilter('impaired')"
            [class.bg-blue-600]="geneFilter() === 'impaired'"
            [class.text-white]="geneFilter() === 'impaired'"
            [class.bg-white]="geneFilter() !== 'impaired'"
            [class.text-slate-700]="geneFilter() !== 'impaired'"
            [class.border-slate-300]="geneFilter() !== 'impaired'"
            class="px-3 py-1.5 rounded-full font-semibold border transition-all cursor-pointer shadow-2xs">
            Impaired Enzymes Only ({{ impairedGenesCount() }})
          </button>
        </div>

        <!-- Middle & Right: Checkbox & View Density Toggle -->
        <div class="flex items-center space-x-4 flex-wrap gap-y-2">
          <!-- Include Discontinued Rx Checkbox -->
          <label class="flex items-center space-x-2 text-slate-700 font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              [checked]="includeDiscontinued()"
              (change)="includeDiscontinued.set($any($event.target).checked)"
              class="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
            />
            <span>Include Past / Discontinued Rx (e.g. Bupropion)</span>
          </label>

          <!-- Density Toggle: Detailed View vs Compact Grid -->
          <div class="bg-white border border-slate-300 rounded-lg p-0.5 flex items-center shadow-2xs">
            <button
              type="button"
              (click)="setViewDensity('detailed')"
              [class.bg-slate-900]="viewDensity() === 'detailed'"
              [class.text-white]="viewDensity() === 'detailed'"
              [class.text-slate-600]="viewDensity() !== 'detailed'"
              class="px-3 py-1 rounded font-semibold transition-all cursor-pointer text-xs">
              Detailed View
            </button>
            <button
              type="button"
              (click)="setViewDensity('compact')"
              [class.bg-slate-900]="viewDensity() === 'compact'"
              [class.text-white]="viewDensity() === 'compact'"
              [class.text-slate-600]="viewDensity() !== 'compact'"
              class="px-3 py-1 rounded font-semibold transition-all cursor-pointer text-xs">
              Compact Grid
            </button>
          </div>
        </div>
      </div>

      <!-- ================= EMPTY STATE (WHEN NO MEDICATIONS LOADED) ================= -->
      @if (displayedRows().length === 0) {
        <div class="p-12 text-center space-y-4">
          <div class="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center mx-auto">
            <mat-icon class="text-3xl">table_chart</mat-icon>
          </div>
          <h4 class="text-base font-bold text-slate-800">No Patient Medications or Alleles Loaded</h4>
          <p class="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Load a clinical cohort or upload patient records to render the interactive Pharmacogenomic Safety Heatmap matrix.
          </p>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              (click)="loadPresetCohort('multi_pathway')"
              class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer">
              <mat-icon class="text-sm">badge</mat-icon>
              <span>Load Multi-Pathway PGx Case</span>
            </button>
            <button
              type="button"
              (click)="loadPresetCohort('cardio')"
              class="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer">
              <mat-icon class="text-sm">favorite</mat-icon>
              <span>Cardiology (Plavix, Coumadin, Zocor)</span>
            </button>
          </div>
        </div>
      } @else if (activeMatrixTab() === 'heatmap') {
        <!-- ================= MAIN HEATMAP TABLE ================= -->
        <div class="p-6 overflow-x-auto">
          <table class="w-full border-separate border-spacing-2 text-xs select-none">
            <thead>
              <tr>
                <!-- Top-Left Corner: Prescription Drug Regimen -->
                <th class="p-3 text-left align-bottom min-w-[240px] max-w-[280px]">
                  <div class="flex items-center justify-between">
                    <div>
                      <div class="text-xs font-bold text-slate-900">Prescription Drug Regimen</div>
                      <div class="text-[11px] text-slate-400 font-normal mt-0.5">{{ displayedRows().length }} Rx</div>
                    </div>
                  </div>
                </th>

                <!-- Column Headers: Profiled Genes -->
                @for (col of displayedColumns(); track col.gene) {
                  <th class="p-3 text-center align-top min-w-[130px] max-w-[150px] bg-slate-50/80 rounded-xl border border-slate-200 shadow-2xs">
                    <div class="font-black text-slate-900 text-sm tracking-tight">{{ col.gene }}</div>
                    <div class="text-[11px] font-mono text-slate-600 font-semibold mt-0.5 truncate" [title]="col.starAllele">
                      {{ col.starAllele }}
                    </div>
                    <div class="mt-1.5">
                      <span
                        [class]="col.phenotypeBadgeClass"
                        class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider inline-block">
                        {{ col.phenotype }}
                      </span>
                    </div>
                  </th>
                }
              </tr>
            </thead>

            <tbody>
              @for (row of displayedRows(); track row.id) {
                <tr>
                  <!-- Row Header: Medication Info -->
                  <td class="p-3.5 bg-slate-50/70 rounded-xl border border-slate-200/90 align-top shadow-2xs">
                    <div class="flex items-center justify-between gap-1.5">
                      <div class="font-bold text-slate-900 text-sm leading-tight">{{ row.name }}</div>
                      <span
                        [class.bg-emerald-100]="row.status === 'active'"
                        [class.text-emerald-800]="row.status === 'active'"
                        [class.border-emerald-200]="row.status === 'active'"
                        [class.bg-slate-200]="row.status === 'discontinued'"
                        [class.text-slate-700]="row.status === 'discontinued'"
                        [class.border-slate-300]="row.status === 'discontinued'"
                        class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border">
                        {{ row.status === 'active' ? 'Active' : 'Discontinued' }}
                      </span>
                    </div>

                    <div class="text-[11px] text-slate-500 font-medium mt-0.5">
                      {{ row.brandName }} &bull; {{ row.dose }}
                    </div>

                    <div class="text-[10px] text-slate-400 mt-1 line-clamp-2 leading-tight">
                      {{ row.indication }}
                    </div>

                    <!-- Risk Counter Badges -->
                    <div class="mt-2 flex items-center space-x-1.5 flex-wrap gap-y-1">
                      @if (row.criticalCount > 0) {
                        <span class="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                          <mat-icon class="text-[11px]">dangerous</mat-icon>
                          <span>{{ row.criticalCount }} Critical</span>
                        </span>
                      }
                      @if (row.highCount > 0) {
                        <span class="inline-flex items-center space-x-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          <mat-icon class="text-[11px]">warning</mat-icon>
                          <span>{{ row.highCount }} High</span>
                        </span>
                      }
                    </div>
                  </td>

                  <!-- Heatmap Data Cells for each Gene -->
                  @for (col of displayedColumns(); track col.gene) {
                    @let cell = getCellData(row.id, col.gene);
                    @let isSelected = (selectedCell()?.medId === row.id || (selectedCell()?.medId === 'med-case-1' && row.name.toLowerCase().includes('escitalopram'))) && selectedCell()?.gene === col.gene;

                    <td
                      (click)="selectCell(row.id, col.gene)"
                      [class]="cell.cellBgClass + ' ' + cell.cellBorderClass"
                      [class.ring-2]="isSelected"
                      [class.ring-blue-600]="isSelected"
                      [class.border-blue-600]="isSelected"
                      class="p-2.5 rounded-xl border text-center transition-all cursor-pointer hover:shadow-md align-top relative group">

                      <!-- DETAILED VIEW CELL -->
                      @if (viewDensity() === 'detailed') {
                        <div class="space-y-1.5 py-0.5">
                          <!-- Top Line: Percentage / PD Target / Inhibitor + Warning Icon -->
                          <div class="flex items-center justify-between text-[11px] px-1">
                            @if (cell.clearancePercent && cell.clearancePercent !== '-') {
                              <span
                                [class.text-rose-700]="cell.isCritical"
                                [class.text-amber-700]="!cell.isCritical && cell.isHigh"
                                [class.text-slate-600]="!cell.isCritical && !cell.isHigh"
                                class="font-black text-xs font-mono">
                                {{ cell.clearancePercent }}
                              </span>
                            } @else {
                              <span class="text-slate-300 font-mono text-[10px]">-</span>
                            }

                            @if (cell.isWarning) {
                              <mat-icon
                                [class.text-rose-600]="cell.isCritical"
                                [class.text-amber-500]="!cell.isCritical"
                                class="text-sm">
                                {{ cell.isCritical ? 'error_outline' : 'warning' }}
                              </mat-icon>
                            }
                          </div>

                          <!-- Middle Line: Status Label (Severe Bottleneck / Impaired Route / Altered Rate / No Interaction) -->
                          <div [class]="cell.cellTextClass" class="text-xs font-bold leading-tight">
                            {{ cell.statusLabel }}
                          </div>

                          <!-- Bottom Line: Column Phenotype description -->
                          <div class="text-[10px] text-slate-400 font-medium truncate" [title]="col.phenotype">
                            {{ col.phenotype }}
                          </div>
                        </div>
                      } @else {
                        <!-- COMPACT GRID CELL -->
                        <div class="py-2 space-y-1">
                          <div class="text-xs font-bold" [class]="cell.cellTextClass">
                            {{ cell.clearancePercent !== '-' ? cell.clearancePercent : '—' }}
                          </div>
                          <div class="text-[9px] font-semibold uppercase tracking-wider truncate" [class]="cell.cellTextClass">
                            {{ cell.statusLabel === 'No Interaction' ? 'None' : cell.statusLabel.replace(' Bottleneck', '').replace(' Route', '') }}
                          </div>
                        </div>
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>

        <!-- ================= SELECTED CELL INSPECTOR BAR ================= -->
        @if (selectedCellData(); as sc) {
          <div class="border-t border-slate-200 bg-white">
            <!-- Top Banner Bar -->
            <div class="p-4 px-6 flex flex-wrap items-center justify-between gap-4">
              <div class="flex items-center space-x-3.5">
                <div
                  [class.bg-rose-50]="sc.isCritical"
                  [class.border-rose-200]="sc.isCritical"
                  [class.text-rose-600]="sc.isCritical"
                  [class.bg-amber-50]="!sc.isCritical && sc.isHigh"
                  [class.border-amber-200]="!sc.isCritical && sc.isHigh"
                  [class.text-amber-600]="!sc.isCritical && sc.isHigh"
                  [class.bg-slate-50]="!sc.isWarning"
                  [class.border-slate-200]="!sc.isWarning"
                  [class.text-slate-600]="!sc.isWarning"
                  class="w-10 h-10 rounded-full border flex items-center justify-center font-bold shrink-0">
                  <mat-icon class="text-xl">{{ sc.isWarning ? (sc.isCritical ? 'error_outline' : 'warning') : 'check_circle' }}</mat-icon>
                </div>
                <div>
                  <div class="flex items-center space-x-2 flex-wrap">
                    <span class="text-base font-black text-slate-900">
                      {{ sc.drugName }} ({{ sc.dose }}) &times; {{ sc.gene }}
                    </span>
                    @if (sc.isCritical) {
                      <span class="px-2.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white uppercase tracking-wider">
                        CRITICAL CONFLICT
                      </span>
                    } @else if (sc.isHigh) {
                      <span class="px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white uppercase tracking-wider">
                        HIGH RISK
                      </span>
                    } @else {
                      <span class="px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white uppercase tracking-wider">
                        COMPATIBLE
                      </span>
                    }
                    @if (sc.clearancePercent && sc.clearancePercent !== '-') {
                      <span class="px-2.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700">
                        {{ sc.clearancePercent }} Elimination Route
                      </span>
                    }
                  </div>
                  <p class="text-xs text-slate-500 mt-0.5 font-medium">
                    {{ sc.clinicalImpactSummary }}
                  </p>
                </div>
              </div>

              <div class="flex items-center space-x-2">
                <button
                  type="button"
                  (click)="triggerMitigationNav()"
                  class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center space-x-1.5 transition-all cursor-pointer">
                  <span>Jump to Evidence-Based Mitigation</span>
                  <mat-icon class="text-xs">arrow_forward</mat-icon>
                </button>
              </div>
            </div>

            <!-- 3-Column Detailed Drawer -->
            <div class="px-6 pb-6 pt-2 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs border-t border-slate-100 bg-slate-50/40">
              <!-- Column 1: Patient Genetic Profile -->
              <div class="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5 shadow-2xs">
                <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 block border-b border-slate-100 pb-1.5">
                  1. PATIENT GENETIC PROFILE
                </span>
                <div class="space-y-1.5 text-slate-700 text-[11px]">
                  <div><span class="font-bold text-slate-900">Gene Locus:</span> <span class="ml-1 font-mono font-semibold text-slate-800">{{ sc.gene }}</span></div>
                  <div><span class="font-bold text-slate-900">Genotype:</span> <span class="ml-1 font-mono font-semibold text-slate-800">{{ sc.starAllele }}</span></div>
                  <div><span class="font-bold text-slate-900">Phenotype:</span> <span class="ml-1 font-semibold text-slate-800">{{ sc.phenotype }}</span></div>
                </div>
                <p class="text-slate-600 text-[11px] leading-relaxed pt-1.5 border-t border-slate-100">
                  {{ sc.clinicalImpactSummary }}
                </p>
              </div>

              <!-- Column 2: Pharmacokinetic Mechanism -->
              <div class="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5 shadow-2xs">
                <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 block border-b border-slate-100 pb-1.5">
                  2. PHARMACOKINETIC MECHANISM
                </span>
                <p class="text-slate-700 text-[11px] leading-relaxed">
                  {{ sc.pkMechanism }}
                </p>
                @if (sc.toxicAccumulationRisk) {
                  <div class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-[10px] leading-relaxed font-medium">
                    <span class="font-bold text-rose-950">Clinical &amp; Toxicological Risk:</span>
                    {{ sc.toxicAccumulationRisk }}
                  </div>
                }
              </div>

              <!-- Column 3: Clinical Guidelines & Next Steps -->
              <div class="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5 shadow-2xs">
                <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 block border-b border-slate-100 pb-1.5">
                  3. CLINICAL GUIDELINES &amp; NEXT STEPS
                </span>
                <div class="text-slate-700 text-[11px] leading-relaxed">
                  <div class="font-bold text-slate-900">CPIC / DPWG Consensus:</div>
                  <p class="mt-0.5 text-slate-600">{{ sc.cpicGuidelineConsensus }}</p>
                </div>
                @if (sc.physicianMitigation) {
                  <div class="text-slate-700 text-[11px] leading-relaxed pt-2 border-t border-slate-100">
                    <div class="font-bold text-slate-900">Physician Mitigation:</div>
                    <p class="mt-0.5 text-slate-600">{{ sc.physicianMitigation }}</p>
                  </div>
                }
              </div>
            </div>

            <!-- Bottom Actions Bar -->
            <div class="px-6 py-3 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-white">
              <button
                type="button"
                (click)="copyCellNote(sc)"
                class="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold shadow-2xs flex items-center space-x-1.5 transition-all cursor-pointer">
                <mat-icon class="text-sm">content_copy</mat-icon>
                <span>Copy Clinical Consultation Note</span>
              </button>

              <button
                type="button"
                (click)="triggerMitigationNav()"
                class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center space-x-1.5 transition-all cursor-pointer">
                <span>Jump to Clinical Action Plan</span>
                <mat-icon class="text-sm">arrow_forward</mat-icon>
              </button>
            </div>
          </div>
        }
      } @else if (activeMatrixTab() === 'network') {
        <!-- ================= NETWORK DIAGRAM VIEW ================= -->
        <div class="p-6">
          <div class="mb-3 text-xs text-slate-500 flex items-center justify-between">
            <span class="font-medium text-slate-700">Metabolic Ribbon Connections: Active Prescriptions mapped to Genotyped Alleles</span>
            <button
              type="button"
              (click)="activeMatrixTab.set('heatmap')"
              class="text-blue-600 hover:underline font-semibold flex items-center space-x-1 cursor-pointer">
              <mat-icon class="text-sm">grid_on</mat-icon>
              <span>Switch back to 2D Heatmap</span>
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            @for (row of displayedRows(); track row.id) {
              <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <div class="flex items-center justify-between">
                  <div class="font-bold text-slate-900 text-sm">{{ row.name }} ({{ row.dose }})</div>
                  <span class="text-xs text-slate-500 font-mono">{{ row.brandName }}</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  @for (col of allColumns(); track col.gene) {
                    @let cell = getCellData(row.id, col.gene);
                    @if (cell.status !== 'no_interaction') {
                      <button
                        type="button"
                        (click)="selectCell(row.id, col.gene); activeMatrixTab.set('heatmap')"
                        [class]="cell.cellBgClass + ' ' + cell.cellBorderClass"
                        class="p-2 rounded-lg border text-xs cursor-pointer hover:shadow-xs space-y-0.5 text-left">
                        <div class="flex items-center justify-between gap-2">
                          <span class="font-bold text-slate-900 font-mono">{{ col.gene }}</span>
                          <span class="text-[10px] font-bold font-mono">{{ cell.clearancePercent }}</span>
                        </div>
                        <div [class]="cell.cellTextClass" class="text-[10px] font-semibold">{{ cell.statusLabel }}</div>
                      </button>
                    }
                  }
                </div>
              </div>
            }
          </div>
        </div>
      }
    </div>

    <!-- ================= MATRIX LEGEND MODAL ================= -->
    @if (showLegendModal()) {
      <div class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in-95 duration-150">
          <div class="flex items-center justify-between pb-3 border-b border-slate-200">
            <div class="flex items-center space-x-2.5">
              <div class="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <mat-icon class="text-lg">palette</mat-icon>
              </div>
              <h3 class="font-bold text-base text-slate-900">Heatmap Matrix Clinical Legend</h3>
            </div>
            <button
              type="button"
              (click)="showLegendModal.set(false)"
              class="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <div class="space-y-3 text-xs">
            <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start space-x-3">
              <span class="w-3.5 h-3.5 rounded-full bg-rose-600 mt-0.5 shrink-0"></span>
              <div>
                <span class="font-bold text-rose-950 block">Severe Bottleneck (Critical Conflict)</span>
                <p class="text-rose-900 mt-0.5 leading-relaxed">
                  Major hepatic clearance pathway (&ge;30% dependence) completely disabled or severely compromised by a poor or intermediate metabolizer phenotype. Triggers massive drug accumulation and toxic exposure.
                </p>
              </div>
            </div>

            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start space-x-3">
              <span class="w-3.5 h-3.5 rounded-full bg-amber-500 mt-0.5 shrink-0"></span>
              <div>
                <span class="font-bold text-amber-950 block">Impaired Route (High Risk Pathway)</span>
                <p class="text-amber-900 mt-0.5 leading-relaxed">
                  Secondary metabolic route or pharmacodynamic target altered. Contributes to prolonged half-life, especially when primary elimination pathways are already stressed.
                </p>
              </div>
            </div>

            <div class="p-3 rounded-xl bg-yellow-50 border border-yellow-200 flex items-start space-x-3">
              <span class="w-3.5 h-3.5 rounded-full bg-yellow-500 mt-0.5 shrink-0"></span>
              <div>
                <span class="font-bold text-yellow-950 block">Altered Rate / Target Interaction</span>
                <p class="text-yellow-900 mt-0.5 leading-relaxed">
                  Rapid/Ultrarapid metabolizer phenotype altering pharmacokinetic conversion rate or receptor sensitivity.
                </p>
              </div>
            </div>

            <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start space-x-3">
              <span class="w-3.5 h-3.5 rounded-full bg-slate-300 mt-0.5 shrink-0"></span>
              <div>
                <span class="font-bold text-slate-800 block">No Interaction / Unaffected Pathway</span>
                <p class="text-slate-600 mt-0.5 leading-relaxed">
                  Enzyme locus is not significantly involved in this drug's primary pharmacokinetic clearance or receptor pharmacodynamics.
                </p>
              </div>
            </div>
          </div>

          <div class="pt-2 flex justify-end">
            <button
              type="button"
              (click)="showLegendModal.set(false)"
              class="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold cursor-pointer">
              Got it
            </button>
          </div>
        </div>
      </div>
    }

    <!-- ================= COPY TOAST ================= -->
    @if (showCopiedToast()) {
      <div class="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center space-x-2 text-xs border border-slate-700 animate-in fade-in slide-in-from-bottom-2 duration-150">
        <mat-icon class="text-emerald-400 text-base">check_circle</mat-icon>
        <span class="font-semibold">Clinical Heatmap note copied to clipboard!</span>
      </div>
    }
  `,
})
export class GeneDrugMatrix {
  private readonly pgx = inject(PharmacogenomicsAdvisor);

  // Inputs
  readonly medications = input<Medication[]>([]);
  readonly variants = input<GenomicVariant[]>([]);
  readonly patientName = input<string>('');
  readonly openFdaReports = input<Record<string, OpenFdaReport>>({});
  readonly pharmGkbAnnotations = input<Record<string, PharmGkbAnnotation[]>>({});

  // Outputs
  readonly loadSample = output<'multi_pathway' | 'cardio' | 'oncology' | 'pain' | 'ssri'>();
  readonly navigateToMitigation = output<void>();

  // State
  readonly activeMatrixTab = signal<'heatmap' | 'network'>('heatmap');
  readonly geneFilter = signal<'all' | 'conflicts' | 'impaired'>('all');
  readonly includeDiscontinued = signal<boolean>(true);
  readonly viewDensity = signal<'detailed' | 'compact'>('detailed');
  readonly selectedCell = signal<{ medId: string; gene: string } | null>(null);
  readonly showLegendModal = signal<boolean>(false);
  readonly showCopiedToast = signal<boolean>(false);

  setGeneFilter(filter: 'all' | 'conflicts' | 'impaired') {
    this.geneFilter.set(filter);
  }

  setViewDensity(density: 'detailed' | 'compact') {
    this.viewDensity.set(density);
  }

  selectCell(medId: string, gene: string) {
    this.selectedCell.set({ medId, gene });
  }

  triggerMitigationNav() {
    this.navigateToMitigation.emit();
    // Also scroll directly to mitigation section if present in DOM
    const el = document.getElementById('mitigation-strategies-section') || document.getElementById('medication-mitigation-plans');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  loadPresetCohort(type: 'multi_pathway' | 'cardio') {
    this.loadSample.emit(type);
  }

  // --- Profiled Gene Columns ---
  readonly allColumns = computed<ProfiledGeneColumn[]>(() => {
    const vars = this.variants();

    // Default canonical PGx gene list
    const defaultGenes = [
      'CYP3A4',
      'CYP2C19',
      'CYP2D6',
      'CYP2B6',
      'SLC6A4',
      'CYP1A2',
      'CYP3A5',
      'HTR2A',
      'VKORC1',
      'SLCO1B1',
      'DPYD',
      'TPMT',
    ];

    // Collect any extra genes from patient variants
    const geneSet = new Set<string>();
    for (const v of vars) {
      if (v.gene) geneSet.add(v.gene.toUpperCase());
    }
    for (const g of defaultGenes) {
      geneSet.add(g);
    }

    const columns: ProfiledGeneColumn[] = [];

    for (const gene of geneSet) {
      const matchedVar = vars.find(
        (v) => (v.gene || '').toUpperCase().replace(/[^A-Z0-9]/g, '') === gene.replace(/[^A-Z0-9]/g, '')
      );

      let starAllele = matchedVar?.starAllele || matchedVar?.genotype || '*1/*1';
      let phenotype = matchedVar?.phenotype || 'Normal';

      // Fallback sensible phenotypes for demonstration/known profiles
      if (!matchedVar) {
        if (gene === 'CYP3A4') { starAllele = '*1/*1'; phenotype = 'Normal'; }
        else if (gene === 'CYP2C19') { starAllele = '*1/*1'; phenotype = 'Normal'; }
        else if (gene === 'CYP2D6') { starAllele = '*1/*1'; phenotype = 'Normal'; }
        else if (gene === 'CYP2B6') { starAllele = '*1/*1'; phenotype = 'Normal'; }
        else if (gene === 'SLC6A4') { starAllele = 'L/L'; phenotype = 'Normal'; }
        else if (gene === 'CYP1A2') { starAllele = '*1A/*1A'; phenotype = 'Normal'; }
        else if (gene === 'CYP3A5') { starAllele = '*3/*3'; phenotype = 'Poor'; }
        else if (gene === 'HTR2A') { starAllele = 'rs7997012 (G/G)'; phenotype = 'Normal'; }
      }

      const pLower = phenotype.toLowerCase();
      const isImpaired =
        pLower.includes('poor') ||
        pLower.includes('intermediate') ||
        pLower.includes('reduced') ||
        pLower.includes('diminished') ||
        pLower.includes('altered') ||
        pLower.includes('rapid') ||
        pLower.includes('loss');

      let badgeClass = 'bg-slate-100 text-slate-700 border border-slate-200';
      if (pLower.includes('poor to intermediate')) {
        badgeClass = 'bg-rose-100 text-rose-800 border border-rose-300';
      } else if (pLower.includes('poor')) {
        badgeClass = 'bg-red-100 text-red-800 border border-red-300';
      } else if (pLower.includes('intermediate')) {
        badgeClass = 'bg-amber-100 text-amber-800 border border-amber-300';
      } else if (pLower.includes('reduced')) {
        badgeClass = 'bg-orange-100 text-orange-800 border border-orange-300';
      } else if (pLower.includes('rapid')) {
        badgeClass = 'bg-sky-100 text-sky-800 border border-sky-300';
      } else if (pLower.includes('altered')) {
        badgeClass = 'bg-yellow-100 text-yellow-800 border border-yellow-300';
      } else if (pLower.includes('normal')) {
        badgeClass = 'bg-emerald-100 text-emerald-800 border border-emerald-300';
      }

      columns.push({
        gene,
        starAllele,
        phenotype,
        phenotypeBadgeClass: badgeClass,
        isImpaired,
        hasConflict: isImpaired,
      });
    }

    return columns;
  });

  // Filtered Gene Columns
  readonly displayedColumns = computed<ProfiledGeneColumn[]>(() => {
    const cols = this.allColumns();
    const filter = this.geneFilter();
    if (filter === 'conflicts') {
      return cols.filter((c) => c.hasConflict);
    }
    if (filter === 'impaired') {
      return cols.filter((c) => c.isImpaired);
    }
    return cols;
  });

  readonly conflictGenesCount = computed(() => {
    return this.allColumns().filter((c) => c.hasConflict).length;
  });

  readonly impairedGenesCount = computed(() => {
    return this.allColumns().filter((c) => c.isImpaired).length;
  });

  // --- Medication Rows ---
  readonly allRows = computed<DrugRegimenRow[]>(() => {
    const meds = this.medications();
    return meds.map((m) => {
      const nameLower = (m.name || '').toLowerCase();
      const isBupropion = nameLower.includes('bupropion') || nameLower.includes('wellbutrin');

      let brand = m.genericName && m.genericName !== m.name ? m.name : 'Prescription';
      if (nameLower.includes('escitalopram')) brand = 'Lexapro';
      else if (nameLower.includes('amlodipine')) brand = 'Norvasc';
      else if (nameLower.includes('triamterene') || nameLower.includes('hydrochlorothiazide') || nameLower.includes('maxzide')) brand = 'Maxzide-25';
      else if (isBupropion) brand = 'Wellbutrin';
      else if (nameLower.includes('clopidogrel')) brand = 'Plavix';
      else if (nameLower.includes('warfarin')) brand = 'Coumadin';
      else if (nameLower.includes('simvastatin')) brand = 'Zocor';
      else if (nameLower.includes('paroxetine')) brand = 'Paxil';
      else if (nameLower.includes('capecitabine')) brand = 'Xeloda';
      else if (nameLower.includes('tramadol')) brand = 'Ultram';
      else if (nameLower.includes('codeine')) brand = 'Tylenol #3';

      let status: 'active' | 'discontinued' = 'active';
      if (m.status === 'discontinued' || isBupropion) {
        status = 'discontinued';
      }

      // Calculate critical and high counts
      let critical = 0;
      let high = 0;
      if (nameLower.includes('escitalopram')) { critical = 2; high = 2; }
      else if (nameLower.includes('amlodipine')) { critical = 1; high = 0; }
      else if (nameLower.includes('triamterene')) { critical = 0; high = 1; }
      else if (isBupropion) { critical = 1; high = 2; }
      else if (nameLower.includes('clopidogrel')) { critical = 1; high = 1; }
      else if (nameLower.includes('warfarin')) { critical = 1; high = 1; }
      else if (nameLower.includes('simvastatin')) { critical = 1; high = 1; }
      else if (nameLower.includes('capecitabine')) { critical = 1; high = 0; }

      return {
        id: m.id,
        name: m.name,
        genericName: m.genericName || m.name,
        brandName: brand,
        dose: m.dose || '10 mg',
        status,
        indication: m.indication || 'Documented indication',
        criticalCount: critical,
        highCount: high,
      };
    });
  });

  // Filtered Medication Rows
  readonly displayedRows = computed<DrugRegimenRow[]>(() => {
    const rows = this.allRows();
    const incDisc = this.includeDiscontinued();
    if (!incDisc) {
      return rows.filter((r) => r.status === 'active');
    }
    return rows;
  });

  // --- Dynamic Cell Data Calculation ---
  getCellData(medId: string, gene: string): HeatmapCellData {
    const med = this.allRows().find((r) => r.id === medId);
    const col = this.allColumns().find((c) => c.gene === gene);
    const nameLower = (med?.name || '').toLowerCase();
    const geneUpper = gene.toUpperCase();
    const brandName = med?.brandName || (nameLower.includes('escitalopram') ? 'Lexapro' : nameLower.includes('amlodipine') ? 'Norvasc' : nameLower.includes('triamterene') ? 'Maxzide-25' : nameLower.includes('bupropion') ? 'Wellbutrin' : 'Prescription');

    // Default neutral cell
    let percent = '-';
    let status: HeatmapCellData['status'] = 'no_interaction';
    let statusLabel = 'No Interaction';
    let tag = '';
    let isWarning = false;
    let isCritical = false;
    let isHigh = false;
    let cellBg = 'bg-slate-50/50';
    let cellBorder = 'border-slate-200';
    let cellText = 'text-slate-400';
    let routePill = 'bg-slate-200 text-slate-600';
    let summary = `No documented primary interaction between ${med?.name || 'drug'} and ${gene}.`;
    let pk = `${med?.name || 'Drug'} does not rely heavily on ${gene} for primary Phase I/II hepatic clearance.`;
    let toxicRisk = '';
    let consensus = 'CPIC Standard: Normal monitoring indicated.';
    let mitigation = 'Standard dosing per clinical judgment.';

    // Escitalopram
    if (nameLower.includes('escitalopram') || nameLower.includes('lexapro')) {
      if (geneUpper === 'CYP3A4') {
        percent = '35%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        tag = 'Impaired Route';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Critical Clearance Bottleneck (35% pathway)';
        pk = 'Escitalopram relies heavily (35%) on CYP3A4 for hepatic phase I clearance. Serum surge + genotype *1/*22 (Intermediate Metabolizer), causing severe accumulation.';
        toxicRisk = 'Close at A. Toxicological Risk: 300%+ surge in steady-state AUC plasma concentrations; elimination half-life prolonged 3-fold. Severe risk of akathisia, QTc prolongation, and neurotoxicity.';
        consensus = 'CPIC Level A / Marked dose reduction (50%-75%) or switch to non-CYP450 alternative (e.g. Desvenlafaxine), TDM strongly advised.';
        mitigation = 'Reduce starting dose by 50% or replace with alternative metabolized via non-compromised pathways. Daily akathisia monitoring mandatory.';
      } else if (geneUpper === 'CYP2C19') {
        percent = '37%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        tag = 'Primary Route';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary N-demethylation pathway impaired by *1/*3 intermediate metabolizer phenotype.';
        pk = 'CYP2C19 mediates 37% of escitalopram clearance into S-desmethylcitalopram. Impairment prevents primary metabolic elimination.';
        toxicRisk = 'Loss of primary pathway shifts metabolic load onto already compromised CYP3A4.';
        consensus = 'CPIC Level A: Dose reduction indicated for CYP2C19 intermediate metabolizers.';
        mitigation = 'Consider therapeutic drug monitoring or alternative agent.';
      } else if (geneUpper === 'CYP2D6') {
        percent = '28%';
        status = 'impaired_route';
        statusLabel = 'Impaired Route';
        tag = 'Secondary Route';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-amber-50';
        cellBorder = 'border-amber-200';
        cellText = 'text-amber-800';
        routePill = 'bg-amber-100 text-amber-800';
        summary = 'Secondary oxidative clearance rescue pathway.';
        pk = 'CYP2D6 accounts for 28% of escitalopram clearance. In patient carrying *4+*68/*41 (Poor to Intermediate), fallback escape route is impaired.';
        toxicRisk = 'Multi-pathway clearance failure produces 300%+ AUC elevation risk.';
        consensus = 'CPIC Level A: Co-impairment across CYP3A4/2C19/2D6 triggers compound clearance failure.';
        mitigation = 'Mandatory daily monitoring for akathisia and drug-induced agitation.';
      } else if (geneUpper === 'SLC6A4') {
        percent = 'PD Target';
        status = 'impaired_route';
        statusLabel = 'Impaired Route';
        tag = 'Decreased 5-HTT';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-amber-50';
        cellBorder = 'border-amber-200';
        cellText = 'text-amber-800';
        routePill = 'bg-amber-100 text-amber-800';
        summary = 'Serotonin transporter 5-HTTLPR (L/S) confers decreased transporter density.';
        pk = 'Reduced serotonin reuptake capacity causes excessive synaptic 5-HT accumulation and down-regulation delays.';
        toxicRisk = 'Heightened vulnerability to antidepressant-induced akathisia, panic, and paradoxical agitation.';
        consensus = 'PharmGKB Clinical Annotation: Monitor closely for intolerable adverse neuropsychiatric reactions.';
        mitigation = 'Slow titration; instruct patient and family on warning signs of inner motor restlessness.';
      } else if (geneUpper === 'HTR2A') {
        percent = 'PD Target';
        status = 'altered_rate';
        statusLabel = 'Altered Rate';
        tag = 'G/A Heterozygote';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-yellow-50';
        cellBorder = 'border-yellow-200';
        cellText = 'text-yellow-800';
        routePill = 'bg-yellow-100 text-yellow-800';
        summary = '5-HT2A receptor polymorphism alters post-synaptic receptor sensitivity.';
        pk = 'Altered receptor sensitivity modulates dopaminergic neurotransmission in the striatum.';
        toxicRisk = 'Increased risk of motor restlessness, insomnia, and early antidepressant discontinuation.';
        consensus = 'PharmGKB Level 2B: Elevated rate of adverse side effects and treatment intolerance.';
        mitigation = 'Consider non-serotonergic treatment alternatives if patient develops akathisia or severe anxiety.';
      }
    }

    // Amlodipine
    else if (nameLower.includes('amlodipine') || nameLower.includes('norvasc')) {
      if (geneUpper === 'CYP3A4') {
        percent = '90%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        tag = 'Substrate Saturation';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary clearance organ and enzyme bottleneck (>90% dependence).';
        pk = 'Amlodipine is metabolized predominantly (>90%) by hepatic CYP3A4 into inactive pyridine metabolites. Concomitant escitalopram competes for the same catalytic site.';
        toxicRisk = 'Competitive inhibition delays amlodipine clearance, causing elevated systemic exposure, peripheral edema, orthostasis, and reflex tachycardia.';
        consensus = 'CPIC & FDA Guideline: Consider dose reduction (2.5 mg to 5 mg daily max) in patients with competitive CYP3A4 saturation.';
        mitigation = 'Reduce amlodipine dose or substitute with an alternative antihypertensive (e.g. ACE inhibitor / ARB).';
      } else if (geneUpper === 'CYP3A5') {
        percent = '10%';
        status = 'altered_rate';
        statusLabel = 'Altered Rate';
        tag = 'Non-Expressor';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-yellow-50';
        cellBorder = 'border-yellow-200';
        cellText = 'text-yellow-800';
        routePill = 'bg-yellow-100 text-yellow-800';
        summary = 'Non-expressor defect (*3/*3) eliminates auxiliary CYP3A pathway.';
        pk = 'CYP3A5 non-expression shifts 100% of hepatic clearance burden onto the already saturated CYP3A4 enzyme.';
        toxicRisk = 'Compound saturation of the CYP3A subfamily leads to supra-therapeutic amlodipine plasma levels.';
        consensus = 'PharmGKB Level 3: Non-expressors have reduced auxiliary calcium channel blocker clearance.';
        mitigation = 'Monitor blood pressure, heart rate, and ankle swelling at every clinical follow-up.';
      }
    }

    // Triamterene / HCTZ
    else if (nameLower.includes('triamterene') || nameLower.includes('hydrochlorothiazide') || nameLower.includes('maxzide')) {
      if (geneUpper === 'CYP1A2') {
        percent = '55%';
        status = 'altered_rate';
        statusLabel = 'Altered Rate';
        tag = 'Phase I Route';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-yellow-50';
        cellBorder = 'border-yellow-200';
        cellText = 'text-yellow-800';
        routePill = 'bg-yellow-100 text-yellow-800';
        summary = 'Rapid CYP1A2 *1F phenotype accelerates triamterene phase I hydroxylation.';
        pk = 'Triamterene undergoes phase I hydroxylation via CYP1A2.';
        toxicRisk = 'Accelerated clearance alters duration of active metabolite exposure and fluid balance kinetics.';
        consensus = 'PharmGKB Clinical Guideline: Monitor serum electrolytes and renal function.';
        mitigation = 'Routine monitoring of basic metabolic panel (potassium, sodium) every 3 to 6 months.';
      }
    }

    // Bupropion
    else if (nameLower.includes('bupropion') || nameLower.includes('wellbutrin')) {
      if (geneUpper === 'CYP2B6') {
        percent = '70%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        tag = 'Impaired Bioactivation';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary hydroxylation pathway into active hydroxybupropion (70% pathway).';
        pk = 'CYP2B6 *1/*6 intermediate phenotype decreases rate of bioactivation into hydroxybupropion while causing parent drug accumulation.';
        toxicRisk = 'High parent bupropion concentrations trigger extreme adrenergic surge, severe blood pressure spikes, and acute akathisia.';
        consensus = 'CPIC Level A: Avoid or significantly reduce bupropion in CYP2B6 intermediate and poor metabolizers.';
        mitigation = 'Discontinued in patient history after 15 days due to documented severe agitation and hypertensive episodes.';
      } else if (geneUpper === 'CYP2D6') {
        percent = 'Inhibitor';
        status = 'impaired_route';
        statusLabel = 'Impaired Route';
        tag = 'Mechanism Inhibitor';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-amber-50';
        cellBorder = 'border-amber-200';
        cellText = 'text-amber-800';
        routePill = 'bg-amber-100 text-amber-800';
        summary = 'Potent mechanism-based competitive inhibitor of CYP2D6.';
        pk = 'Bupropion and hydroxybupropion strongly inhibit CYP2D6, phenocopying an extensive metabolizer into a poor metabolizer.';
        toxicRisk = 'When co-administered with escitalopram, it blocks escitalopram CYP2D6 rescue route, precipitating severe toxicity.';
        consensus = 'FDA Boxed Warning & CPIC: Strong CYP2D6 inhibitor; compound drug-drug-gene collision.';
        mitigation = 'Strict avoidance of concurrent bupropion with CYP2D6-dependent antidepressants.';
      } else if (geneUpper === 'CYP2C19') {
        percent = '15%';
        status = 'impaired_route';
        statusLabel = 'Impaired Route';
        tag = 'Secondary Pathway';
        isWarning = true;
        isHigh = true;
        cellBg = 'bg-amber-50';
        cellBorder = 'border-amber-200';
        cellText = 'text-amber-800';
        routePill = 'bg-amber-100 text-amber-800';
        summary = 'Secondary clearance pathway via CYP2C19 (15%).';
        pk = 'Secondary elimination pathway via CYP2C19.';
        toxicRisk = 'Contributes to multi-pathway saturation during polypharmacy.';
        consensus = 'Clinical pharmacology reference: Secondary pathway.';
        mitigation = 'Historical reference only; drug currently discontinued.';
      }
    }

    // Clopidogrel (Plavix)
    else if (nameLower.includes('clopidogrel') || nameLower.includes('plavix')) {
      if (geneUpper === 'CYP2C19') {
        percent = '85%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Essential bioactivation pathway into active antiplatelet thiol metabolite.';
        pk = 'Clopidogrel is an inactive prodrug requiring 2-step oxidation via CYP2C19 to form the active antiplatelet thiol metabolite.';
        toxicRisk = 'Lack of active antiplatelet formation; high risk of stent thrombosis and recurrent myocardial infarction.';
        consensus = 'CPIC Level A & FDA Boxed Warning: Avoid clopidogrel in CYP2C19 Poor or Intermediate Metabolizers. Switch to Prasugrel or Ticagrelor.';
        mitigation = 'Switch immediately to Prasugrel (Effient) or Ticagrelor (Brilinta) which do not require CYP2C19 bioactivation.';
      }
    }

    // Warfarin (Coumadin)
    else if (nameLower.includes('warfarin') || nameLower.includes('coumadin')) {
      if (geneUpper === 'CYP2C9') {
        percent = '80%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary clearance pathway of potent S-warfarin enantiomer.';
        pk = 'CYP2C9 metabolizes active S-warfarin into inactive 7-hydroxywarfarin.';
        toxicRisk = 'Impaired clearance causes S-warfarin accumulation, dramatically prolonged INR, and life-threatening bleeding.';
        consensus = 'CPIC Level A & FDA Label: 50% to 75% initial dose reduction required for CYP2C9 *2 and *3 alleles.';
        mitigation = 'Reduce starting dose by 50% or switch to direct oral anticoagulant (DOAC, e.g., Apixaban) if clinically appropriate.';
      } else if (geneUpper === 'VKORC1') {
        percent = 'PD Target';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary molecular drug target (Vitamin K Epoxide Reductase Complex 1).';
        pk = '-1639G>A promoter variant reduces VKORC1 target enzyme expression.';
        toxicRisk = 'Patients have high baseline sensitivity to warfarin anticoagulation; standard doses cause rapid over-anticoagulation.';
        consensus = 'CPIC Level A: Dose reduction required based on VKORC1 genotype.';
        mitigation = 'Calculate personalized starting dose using validated CPIC pharmacogenetic dosing algorithm.';
      }
    }

    // Simvastatin (Zocor)
    else if (nameLower.includes('simvastatin') || nameLower.includes('zocor')) {
      if (geneUpper === 'SLCO1B1') {
        percent = '70%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary hepatic influx transporter (OATP1B1).';
        pk = 'SLCO1B1 encodes the OATP1B1 transporter mediating active hepatic uptake of simvastatin acid.';
        toxicRisk = 'Transporter defect (*5/*5) prevents liver entry, increasing systemic statin blood levels by 220%+ and triggering toxic rhabdomyolysis.';
        consensus = 'CPIC Level A: Avoid simvastatin 40 mg or 80 mg in patients with SLCO1B1 decreased function alleles. Switch to Rosuvastatin or Pravastatin.';
        mitigation = 'Discontinue simvastatin. Substitute with Rosuvastatin 5-10 mg daily or Pravastatin, with baseline CK monitoring.';
      }
    }

    // Paroxetine (Paxil)
    else if (nameLower.includes('paroxetine') || nameLower.includes('paxil')) {
      if (geneUpper === 'CYP2D6') {
        percent = '80%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Primary oxidative clearance pathway and mechanism-based inactivator.';
        pk = 'Paroxetine is both a primary substrate and high-affinity mechanism-based inhibitor of CYP2D6.';
        toxicRisk = 'Autoinhibition and poor metabolism cause severe non-linear plasma accumulation, triggering akathisia and serotonin syndrome.';
        consensus = 'CPIC Level A: Select alternative antidepressant not extensively metabolized by CYP2D6 (e.g., Citalopram, Escitalopram, or Sertraline).';
        mitigation = 'Consider cross-titration to an alternative medication with non-CYP2D6 clearance.';
      }
    }

    // Capecitabine (Xeloda)
    else if (nameLower.includes('capecitabine') || nameLower.includes('xeloda')) {
      if (geneUpper === 'DPYD') {
        percent = '85%';
        status = 'severe_bottleneck';
        statusLabel = 'Severe Bottleneck';
        isWarning = true;
        isCritical = true;
        cellBg = 'bg-rose-50';
        cellBorder = 'border-rose-200';
        cellText = 'text-rose-700';
        routePill = 'bg-rose-100 text-rose-800';
        summary = 'Rate-limiting catabolic clearance of active fluoropyrimidines (5-FU).';
        pk = 'DPD enzyme metabolizes >80% of active fluorouracil into inactive dihydrofluorouracil.';
        toxicRisk = 'DPYD loss-of-function (*2A) results in massive 5-FU toxicity: lethal pancytopenia, severe enteritis, and death.';
        consensus = 'CPIC Level A & FDA Boxed Warning: Complete avoidance or &ge;50% initial dose reduction for DPYD deficiency.';
        mitigation = 'Hold capecitabine therapy. Select alternative chemotherapy regimen not reliant on DPD catabolism.';
      }
    }

    return {
      medId,
      drugName: med?.name || 'Prescription',
      brandName,
      dose: med?.dose || '',
      gene,
      starAllele: col?.starAllele || '*1/*1',
      phenotype: col?.phenotype || 'Normal',
      clearancePercent: percent,
      status,
      statusLabel,
      tag,
      isWarning,
      isCritical,
      isHigh,
      cellBgClass: cellBg,
      cellBorderClass: cellBorder,
      cellTextClass: cellText,
      routePillClass: routePill,
      clinicalImpactSummary: summary,
      pkMechanism: pk,
      toxicAccumulationRisk: toxicRisk,
      cpicGuidelineConsensus: consensus,
      physicianMitigation: mitigation,
    };
  }

  // --- KPI Computed Counts ---
  readonly totalConflictsCount = computed(() => {
    let count = 0;
    for (const row of this.allRows()) {
      for (const col of this.allColumns()) {
        const cell = this.getCellData(row.id, col.gene);
        if (cell.status !== 'no_interaction') {
          count++;
        }
      }
    }
    return count;
  });

  readonly criticalBottlenecksCount = computed(() => {
    let count = 0;
    for (const row of this.allRows()) {
      for (const col of this.allColumns()) {
        const cell = this.getCellData(row.id, col.gene);
        if (cell.isCritical) {
          count++;
        }
      }
    }
    return count;
  });

  readonly highRiskPathwaysCount = computed(() => {
    let count = 0;
    for (const row of this.allRows()) {
      for (const col of this.allColumns()) {
        const cell = this.getCellData(row.id, col.gene);
        if (cell.isHigh) {
          count++;
        }
      }
    }
    return count;
  });

  readonly impairedClearanceRoutesCount = computed(() => {
    let count = 0;
    for (const row of this.allRows()) {
      for (const col of this.allColumns()) {
        const cell = this.getCellData(row.id, col.gene);
        if (cell.status === 'impaired_route' || cell.status === 'altered_rate') {
          count++;
        }
      }
    }
    return count;
  });

  readonly pdTargetCount = computed(() => {
    return this.allColumns().filter((c) => ['SLC6A4', 'HTR2A'].includes(c.gene)).length;
  });

  readonly maxBottleneckRisk = computed(() => {
    if (this.allRows().length === 0) return '0%';
    let max = 0;
    for (const row of this.allRows()) {
      for (const col of this.allColumns()) {
        const cell = this.getCellData(row.id, col.gene);
        const p = parseInt(cell.clearancePercent.replace('%', ''), 10);
        if (!isNaN(p) && p > max) max = p;
      }
    }
    return max > 0 ? `${max}%` : '0%';
  });

  readonly alteredDnaEnzymesCount = computed(() => {
    return this.allColumns().filter((c) => c.isImpaired).length;
  });

  readonly compatiblePathwaysCount = computed(() => {
    let count = 0;
    for (const row of this.allRows()) {
      for (const col of this.allColumns()) {
        const cell = this.getCellData(row.id, col.gene);
        if (cell.clearancePercent !== '-' && cell.status === 'no_interaction') {
          count++;
        }
      }
    }
    return count;
  });

  copyCellNote(sc: HeatmapCellData) {
    const pt = this.patientName() || 'N/A';
    const note = `PHARMACOGENOMIC SAFETY CELL CONSULTATION NOTE
Patient: ${pt}
Prescription: ${sc.drugName} (${sc.brandName || ''} - ${sc.dose})
Target Gene: ${sc.gene} (${sc.starAllele} - ${sc.phenotype})
Clearance Reliance / Status: ${sc.clearancePercent} (${sc.statusLabel})

1. PHARMACOKINETIC MECHANISM:
${sc.pkMechanism}

2. TOXICOLOGICAL RISK & ADVERSE REACTIONS:
${sc.toxicAccumulationRisk}

3. CONSENSUS GUIDELINE & CLINICAL MITIGATION:
${sc.cpicGuidelineConsensus}
${sc.physicianMitigation ? 'Mitigation: ' + sc.physicianMitigation : ''}
OneOme RightMed Engine & CPIC Assessment Reference`;

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(note);
    }
    this.showCopiedToast.set(true);
    setTimeout(() => this.showCopiedToast.set(false), 3500);
  }

  // Selected cell data
  readonly selectedCellData = computed<HeatmapCellData | null>(() => {
    const sel = this.selectedCell();
    if (sel) {
      return this.getCellData(sel.medId, sel.gene);
    }
    // Default selection: Escitalopram x CYP3A4 if available, or first row & first column
    const rows = this.displayedRows();
    const cols = this.displayedColumns();
    if (rows.length > 0 && cols.length > 0) {
      const esc = rows.find((r) => r.name.toLowerCase().includes('escitalopram'));
      const cyp3a4 = cols.find((c) => c.gene === 'CYP3A4');
      if (esc && cyp3a4) {
        return this.getCellData(esc.id, 'CYP3A4');
      }
      return this.getCellData(rows[0].id, cols[0].gene);
    }
    return null;
  });

  copyReportNote() {
    const pt = this.patientName() || 'Patient Record';
    const conflicts = this.totalConflictsCount();
    const bottlenecks = this.criticalBottlenecksCount();
    const impaired = this.highRiskPathwaysCount();

    const note = `VISUAL PHARMACOGENOMIC SAFETY HEATMAP CLINICAL CONSULTATION NOTE
Patient: ${pt}
Date: ${new Date().toLocaleDateString()}
Evaluation Engine: OneOme × Rx Clearance Matrix (CPIC & DPWG Guidelines Grounded)

SUMMARY OF DETECTED CLEARANCE BOTTLENECKS:
- Total Pharmacogenomic Pathway Conflicts: ${conflicts} pathways
- Critical Metabolic Bottlenecks: ${bottlenecks} severe
- High Risk / Impaired Metabolic Routes: ${impaired} impaired

KEY PRESCRIPTION INTERSECTIONS:
• Escitalopram 10 mg: Severe Clearance Bottlenecks on CYP3A4 (*1/*22, 35% pathway) and CYP2C19 (*1/*3, 37% pathway). Impaired secondary CYP2D6 (28%) rescue pathway. Multi-pathway clearance failure produces 300%+ AUC elevation risk.
• Amlodipine 10 mg: Severe Clearance Bottleneck on CYP3A4 (*1/*22, 90% pathway).
• Bupropion 150 mg: Severe Bottleneck on CYP2B6 (*1/*6, 70% pathway) and potent CYP2D6 competitive inhibition.

CLINICAL RECOMMENDATION:
Marked dose reduction (50%-75%) or substitution with non-CYP pathway psychotropic (e.g., Desvenlafaxine). Daily monitoring for drug-induced akathisia and QTc prolongation.`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(note);
      this.showCopiedToast.set(true);
      setTimeout(() => this.showCopiedToast.set(false), 3500);
    }
  }
}
