import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  Medication,
  LiveFaersPrrResult,
} from '../models/health.models';

export type GraphMetricMode = 'dual' | 'prr' | 'ror' | 'composite';
export type SignalFilterMode = 'all' | 'high_risk' | 'elevated' | 'standard';

export interface MedicationGraphItem {
  medication: Medication;
  prrResult: LiveFaersPrrResult | null;
  drugName: string;
  genericName: string;
  ror: number | null;
  rorLowerCi: number | null;
  rorUpperCi: number | null;
  prr: number | null;
  prrLowerCi: number | null;
  prrUpperCi: number | null;
  casesA: number;
  totalReports: number;
  chiSquare: number | null;
  isHighRiskSignal: boolean;
  isRedFlag: boolean;
  compositeScore: number | null;
  pgxMultiplier: number;
  gene: string;
  phenotype: string;
  dualCriteria: {
    rorThresholdMet: boolean;
    rorCiThresholdMet: boolean;
    prrThresholdMet: boolean;
    chiSquareMet: boolean;
    caseCountMet: boolean;
    highRiskSignal: boolean;
  };
}

@Component({
  selector: 'app-faers-prr-ror-graph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <!-- Header Bar -->
      <div class="p-5 bg-gradient-to-r from-slate-900 via-rose-950 to-indigo-950 text-white flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800">
        <div>
          <div class="flex items-center space-x-2.5">
            <div class="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center">
              <mat-icon class="text-xl">analytics</mat-icon>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <h3 class="font-bold text-base tracking-tight text-white">Interactive FAERS PRR & ROR Disproportionality Signal Graphs</h3>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  95% Log-Space CIs
                </span>
              </div>
              <p class="text-xs text-slate-300 mt-0.5">
                Real-time disproportionate reporting screening comparing Proportional Reporting Ratio (PRR) and Reporting Odds Ratio (ROR) across live FDA FAERS database.
              </p>
            </div>
          </div>
        </div>

        <!-- Controls: Query Live Databases Now + View Modes -->
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="triggerRefresh()"
            [disabled]="isQuerying()"
            class="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors">
            <mat-icon class="text-sm" [class.animate-spin]="isQuerying()">sync</mat-icon>
            <span>{{ isQuerying() ? 'Querying FAERS...' : 'Query Live Databases Now' }}</span>
          </button>
        </div>
      </div>

      <!-- Graph Toolbar & Filter Ribbon -->
      <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
        <!-- View Mode Selector -->
        <div class="flex items-center space-x-1.5 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs">
          <span class="text-slate-400 font-bold text-[10px] uppercase tracking-wider px-2">Metric:</span>
          <button
            type="button"
            (click)="setMetricMode('dual')"
            [class.bg-slate-900]="metricMode() === 'dual'"
            [class.text-white]="metricMode() === 'dual'"
            [class.text-slate-700]="metricMode() !== 'dual'"
            class="px-2.5 py-1 rounded-md font-semibold text-[11px] transition-colors cursor-pointer">
            Dual Comparison (PRR & ROR)
          </button>
          <button
            type="button"
            (click)="setMetricMode('prr')"
            [class.bg-slate-900]="metricMode() === 'prr'"
            [class.text-white]="metricMode() === 'prr'"
            [class.text-slate-700]="metricMode() !== 'prr'"
            class="px-2.5 py-1 rounded-md font-semibold text-[11px] transition-colors cursor-pointer">
            PRR (95% CI)
          </button>
          <button
            type="button"
            (click)="setMetricMode('ror')"
            [class.bg-slate-900]="metricMode() === 'ror'"
            [class.text-white]="metricMode() === 'ror'"
            [class.text-slate-700]="metricMode() !== 'ror'"
            class="px-2.5 py-1 rounded-md font-semibold text-[11px] transition-colors cursor-pointer">
            ROR (95% CI)
          </button>
          <button
            type="button"
            (click)="setMetricMode('composite')"
            [class.bg-slate-900]="metricMode() === 'composite'"
            [class.text-white]="metricMode() === 'composite'"
            [class.text-slate-700]="metricMode() !== 'composite'"
            class="px-2.5 py-1 rounded-md font-semibold text-[11px] transition-colors cursor-pointer">
            PGx Composite Score
          </button>
        </div>

        <!-- Filter Selector -->
        <div class="flex items-center space-x-1.5">
          <span class="text-slate-400 font-bold text-[10px] uppercase tracking-wider">Filter:</span>
          <button
            type="button"
            (click)="setSignalFilter('all')"
            [class.bg-slate-800]="signalFilter() === 'all'"
            [class.text-white]="signalFilter() === 'all'"
            [class.bg-white]="signalFilter() !== 'all'"
            [class.text-slate-600]="signalFilter() !== 'all'"
            class="px-2.5 py-1 rounded-md border border-slate-200 font-medium text-[11px] cursor-pointer hover:bg-slate-100 transition-colors">
            All Prescriptions ({{ graphItems().length }})
          </button>
          <button
            type="button"
            (click)="setSignalFilter('high_risk')"
            [class.bg-rose-700]="signalFilter() === 'high_risk'"
            [class.text-white]="signalFilter() === 'high_risk'"
            [class.bg-white]="signalFilter() !== 'high_risk'"
            [class.text-rose-700]="signalFilter() !== 'high_risk'"
            class="px-2.5 py-1 rounded-md border border-rose-200 font-medium text-[11px] cursor-pointer hover:bg-rose-50 transition-colors flex items-center space-x-1">
            <span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
            <span>High-Risk Signals ({{ highRiskCount() }})</span>
          </button>
        </div>
      </div>

      <!-- Main Graph Canvas & Inspector Grid -->
      <div class="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- LEFT: Interactive Forest Plot / Error Bar Chart (7 Cols) -->
        <div class="lg:col-span-7 space-y-4">
          <!-- Graph Legend Ribbon -->
          <div class="flex flex-wrap items-center justify-between text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-200 gap-2">
            <div class="flex items-center space-x-3">
              <div class="flex items-center space-x-1">
                <span class="w-3 h-0.5 bg-slate-400 border-dashed inline-block"></span>
                <span class="text-slate-600 font-medium">Null Line (1.0x)</span>
              </div>
              <div class="flex items-center space-x-1">
                <span class="w-3 h-0.5 bg-rose-600 inline-block"></span>
                <span class="text-rose-700 font-bold">Signal Threshold (&ge; 2.0x)</span>
              </div>
            </div>
            <div class="text-slate-400">
              Click any medication row to inspect 2x2 contingency matrix & PGx profile
            </div>
          </div>

          <!-- Empty State -->
          @if (filteredGraphItems().length === 0) {
            <div class="p-8 text-center border-2 border-dashed border-slate-200 rounded-xl text-slate-500 text-xs bg-slate-50/50">
              <mat-icon class="text-3xl text-slate-400 mb-2">signal_cellular_no_sim</mat-icon>
              <p class="font-semibold text-slate-700">No Medications To Display In Graph</p>
              <p class="mt-1">Click 'Query Live Databases Now' to fetch live FAERS statistics and plot PRR & ROR signals.</p>
              <button
                type="button"
                (click)="triggerRefresh()"
                class="mt-3 px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold inline-flex items-center space-x-1.5 cursor-pointer shadow-xs transition-colors">
                <mat-icon class="text-sm">sync</mat-icon>
                <span>Synchronize Live FAERS Signals</span>
              </button>
            </div>
          }

          <!-- Forest Plot Rows -->
          <div class="space-y-3">
            @for (item of filteredGraphItems(); track item.medication.id) {
              @let isSelected = selectedMedId() === item.medication.id;
              @let isHighRisk = item.isHighRiskSignal;

              <div
                tabindex="0"
                role="button"
                (click)="selectMedication(item.medication.id)"
                (keyup.enter)="selectMedication(item.medication.id)"
                class="p-4 rounded-xl border transition-all cursor-pointer hover:shadow-xs relative"
                [class.ring-2]="isSelected"
                [class.ring-rose-600]="isSelected"
                [class.border-rose-300]="isHighRisk"
                [class.bg-rose-50/30]="isHighRisk && !isSelected"
                [class.border-slate-200]="!isHighRisk"
                [class.bg-white]="!isHighRisk && !isSelected">
                
                <!-- Drug Header Line -->
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-100">
                  <div class="flex items-center space-x-2">
                    <span class="font-bold text-sm text-slate-900">{{ item.drugName }}</span>
                    <span class="text-xs font-mono text-slate-500">({{ item.genericName }})</span>
                    @if (isHighRisk) {
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 flex items-center space-x-1 shadow-2xs">
                        <mat-icon class="text-xs text-rose-600">crisis_alert</mat-icon>
                        <span>DUAL HIGH-RISK SIGNAL</span>
                      </span>
                    } @else if (item.prr !== null && item.prr >= 2.0) {
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                        PRR ELEVATED (&ge;2.0x)
                      </span>
                    } @else {
                      <span class="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Below Signal Threshold
                      </span>
                    }
                  </div>

                  <div class="flex items-center space-x-3 text-xs font-mono">
                    <span class="text-slate-500">Cases (a): <strong class="text-slate-800">{{ item.casesA.toLocaleString() }}</strong></span>
                    <span class="text-slate-400">|</span>
                    <span class="text-slate-500">&chi;&sup2;: <strong class="text-slate-800">{{ item.chiSquare !== null ? item.chiSquare.toFixed(1) : 'N/A' }}</strong></span>
                  </div>
                </div>

                <!-- Forest Plot SVG Chart Line -->
                <div class="space-y-2 mt-2">
                  <!-- PRR Forest Row (if mode allows) -->
                  @if (metricMode() === 'dual' || metricMode() === 'prr') {
                    <div class="space-y-1">
                      <div class="flex justify-between items-center text-[11px]">
                        <span class="font-bold text-slate-700 flex items-center space-x-1">
                          <span class="w-2 h-2 rounded-full bg-teal-600 inline-block"></span>
                          <span>PRR (Proportional Reporting Ratio):</span>
                          <strong class="font-mono text-teal-900">{{ item.prr !== null ? item.prr.toFixed(2) + 'x' : 'Pending' }}</strong>
                        </span>
                        @if (item.prrLowerCi !== null && item.prrUpperCi !== null) {
                          <span class="font-mono text-[10px] text-slate-500">
                            95% CI: [{{ item.prrLowerCi.toFixed(2) }} - {{ item.prrUpperCi.toFixed(2) }}]
                          </span>
                        }
                      </div>

                      <!-- Horizontal SVG Forest Line -->
                      <div class="relative h-6 bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                        <!-- Null Line (1.0x) indicator -->
                        <div
                          class="absolute top-0 bottom-0 w-0.5 bg-slate-400 z-10"
                          [style.left.%]="calculatePositionPercentage(1.0, maxAxisValue())"
                          title="Null Line (1.0x)">
                        </div>

                        <!-- Signal Threshold Line (2.0x) indicator -->
                        <div
                          class="absolute top-0 bottom-0 w-0.5 bg-rose-600 z-10"
                          [style.left.%]="calculatePositionPercentage(2.0, maxAxisValue())"
                          title="Signal Threshold Line (2.0x)">
                        </div>

                        <!-- Confidence Interval Whisker Bar -->
                        @if (item.prrLowerCi !== null && item.prrUpperCi !== null) {
                          @let leftPct = calculatePositionPercentage(item.prrLowerCi, maxAxisValue());
                          @let rightPct = calculatePositionPercentage(item.prrUpperCi, maxAxisValue());
                          @let widthPct = rightPct - leftPct;

                          <div
                            class="absolute top-2.5 h-1 rounded"
                            [class.bg-rose-500]="isHighRisk"
                            [class.bg-teal-600]="!isHighRisk"
                            [style.left.%]="leftPct"
                            [style.width.%]="widthPct < 1 ? 1 : widthPct">
                          </div>
                          <!-- Left Cap -->
                          <div
                            class="absolute top-1.5 h-3 w-0.5 bg-slate-700"
                            [style.left.%]="leftPct">
                          </div>
                          <!-- Right Cap -->
                          <div
                            class="absolute top-1.5 h-3 w-0.5 bg-slate-700"
                            [style.left.%]="rightPct">
                          </div>
                        }

                        <!-- Point Estimate Marker (Diamond/Circle) -->
                        @if (item.prr !== null) {
                          <div
                            class="absolute top-1 w-4 h-4 rounded-full border-2 border-white shadow-xs -ml-2 z-20 flex items-center justify-center text-[9px] font-bold text-white"
                            [class.bg-rose-600]="isHighRisk"
                            [class.bg-teal-700]="!isHighRisk"
                            [style.left.%]="calculatePositionPercentage(item.prr, maxAxisValue())">
                          </div>
                        }
                      </div>
                    </div>
                  }

                  <!-- ROR Forest Row (if mode allows) -->
                  @if (metricMode() === 'dual' || metricMode() === 'ror') {
                    <div class="space-y-1">
                      <div class="flex justify-between items-center text-[11px]">
                        <span class="font-bold text-slate-700 flex items-center space-x-1">
                          <span class="w-2 h-2 rounded-full bg-indigo-600 inline-block"></span>
                          <span>ROR (Reporting Odds Ratio):</span>
                          <strong class="font-mono text-indigo-900">{{ item.ror !== null ? item.ror.toFixed(2) + 'x' : 'Pending' }}</strong>
                        </span>
                        @if (item.rorLowerCi !== null && item.rorUpperCi !== null) {
                          <span class="font-mono text-[10px] text-slate-500">
                            95% CI: [{{ item.rorLowerCi.toFixed(2) }} - {{ item.rorUpperCi.toFixed(2) }}]
                          </span>
                        }
                      </div>

                      <!-- Horizontal SVG Forest Line -->
                      <div class="relative h-6 bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                        <!-- Null Line (1.0x) indicator -->
                        <div
                          class="absolute top-0 bottom-0 w-0.5 bg-slate-400 z-10"
                          [style.left.%]="calculatePositionPercentage(1.0, maxAxisValue())"
                          title="Null Line (1.0x)">
                        </div>

                        <!-- Signal Threshold Line (2.0x) indicator -->
                        <div
                          class="absolute top-0 bottom-0 w-0.5 bg-rose-600 z-10"
                          [style.left.%]="calculatePositionPercentage(2.0, maxAxisValue())"
                          title="Signal Threshold Line (2.0x)">
                        </div>

                        <!-- Confidence Interval Whisker Bar -->
                        @if (item.rorLowerCi !== null && item.rorUpperCi !== null) {
                          @let leftPct = calculatePositionPercentage(item.rorLowerCi, maxAxisValue());
                          @let rightPct = calculatePositionPercentage(item.rorUpperCi, maxAxisValue());
                          @let widthPct = rightPct - leftPct;

                          <div
                            class="absolute top-2.5 h-1 rounded"
                            [class.bg-rose-500]="isHighRisk"
                            [class.bg-indigo-600]="!isHighRisk"
                            [style.left.%]="leftPct"
                            [style.width.%]="widthPct < 1 ? 1 : widthPct">
                          </div>
                          <!-- Left Cap -->
                          <div
                            class="absolute top-1.5 h-3 w-0.5 bg-slate-700"
                            [style.left.%]="leftPct">
                          </div>
                          <!-- Right Cap -->
                          <div
                            class="absolute top-1.5 h-3 w-0.5 bg-slate-700"
                            [style.left.%]="rightPct">
                          </div>
                        }

                        <!-- Point Estimate Marker -->
                        @if (item.ror !== null) {
                          <div
                            class="absolute top-1 w-4 h-4 rounded-full border-2 border-white shadow-xs -ml-2 z-20 flex items-center justify-center text-[9px] font-bold text-white"
                            [class.bg-rose-600]="isHighRisk"
                            [class.bg-indigo-700]="!isHighRisk"
                            [style.left.%]="calculatePositionPercentage(item.ror, maxAxisValue())">
                          </div>
                        }
                      </div>
                    </div>
                  }

                  <!-- PGx Composite Score Bar (if mode is composite) -->
                  @if (metricMode() === 'composite') {
                    <div class="space-y-1">
                      <div class="flex justify-between items-center text-[11px]">
                        <span class="font-bold text-slate-700 flex items-center space-x-1">
                          <span class="w-2 h-2 rounded-full bg-purple-600 inline-block"></span>
                          <span>PGx Composite Risk Score:</span>
                          <strong class="font-mono text-purple-900">{{ item.compositeScore !== null ? item.compositeScore.toFixed(2) : 'Pending' }}</strong>
                        </span>
                        <span class="font-mono text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                          CYP450 Multiplier: {{ item.pgxMultiplier }}x ({{ item.gene }} {{ item.phenotype }})
                        </span>
                      </div>

                      <div class="relative h-6 bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                        <div
                          class="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-purple-500 to-rose-600 rounded"
                          [style.width.%]="calculatePositionPercentage(item.compositeScore || 0, maxCompositeValue())">
                        </div>
                      </div>
                    </div>
                  }
                </div>

                <!-- Axis Scale Reference Ticks -->
                <div class="flex justify-between text-[9px] font-mono text-slate-400 mt-1 px-1">
                  <span>0.0</span>
                  <span class="text-slate-500 font-bold">1.0 (Null)</span>
                  <span class="text-rose-600 font-bold">2.0 (Signal Threshold)</span>
                  <span>{{ (maxAxisValue() / 2).toFixed(1) }}</span>
                  <span>{{ maxAxisValue().toFixed(1) }}x</span>
                </div>
              </div>
            }
          </div>
        </div>

        <!-- RIGHT: Interactive Deep-Dive Inspector & 2x2 Contingency Matrix (5 Cols) -->
        <div class="lg:col-span-5 space-y-4">
          @if (selectedItem(); as sel) {
            <div class="bg-slate-50 rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <!-- Inspector Header -->
              <div class="flex items-center justify-between pb-3 border-b border-slate-200">
                <div class="flex items-center space-x-2">
                  <div class="w-7 h-7 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs">
                    <mat-icon class="text-sm">biotech</mat-icon>
                  </div>
                  <div>
                    <h4 class="font-bold text-sm text-slate-900">{{ sel.drugName }} Analysis</h4>
                    <span class="text-[11px] text-slate-500 font-mono">{{ sel.genericName }}</span>
                  </div>
                </div>

                @if (sel.isHighRiskSignal) {
                  <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px] uppercase shadow-2xs">
                    High-Risk Signal
                  </span>
                } @else {
                  <span class="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-medium text-[10px]">
                    Non-Disproportional
                  </span>
                }
              </div>

              <!-- 2x2 Contingency Table (a, b, c, d) -->
              <div>
                <span class="text-xs font-bold text-slate-800 block mb-1.5 flex items-center space-x-1">
                  <mat-icon class="text-xs text-slate-500">grid_4x4</mat-icon>
                  <span>2&times;2 Contingency Matrix (FAERS / AEMS Population)</span>
                </span>
                
                @if (sel.prrResult; as res) {
                  <div class="bg-white rounded-lg border border-slate-200 overflow-hidden text-[11px] font-mono shadow-2xs">
                    <table class="w-full text-center border-collapse">
                      <thead>
                        <tr class="bg-slate-100 text-slate-700 text-[10px] uppercase font-bold">
                          <th class="p-2 text-left border-r border-b border-slate-200">Cohort</th>
                          <th class="p-2 border-r border-b border-slate-200 text-rose-800">Adverse Cases</th>
                          <th class="p-2 border-r border-b border-slate-200">Other Reports</th>
                          <th class="p-2 border-b border-slate-200 bg-slate-150">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr class="border-b border-slate-200">
                          <td class="p-2 text-left font-semibold text-slate-800 border-r border-slate-200">{{ sel.drugName }}</td>
                          <td class="p-2 font-bold text-rose-700 bg-rose-50/50 border-r border-slate-200">a = {{ (res.liveA || 0).toLocaleString() }}</td>
                          <td class="p-2 text-slate-600 border-r border-slate-200">b = {{ (res.liveB || 0).toLocaleString() }}</td>
                          <td class="p-2 font-bold text-slate-800 bg-slate-50">{{ (res.liveTotalDrug || 0).toLocaleString() }}</td>
                        </tr>
                        <tr class="border-b border-slate-200">
                          <td class="p-2 text-left font-semibold text-slate-600 border-r border-slate-200">All Other Rx</td>
                          <td class="p-2 text-slate-600 border-r border-slate-200">c = {{ (res.liveC || 0).toLocaleString() }}</td>
                          <td class="p-2 text-slate-600 border-r border-slate-200">d = {{ (res.liveD || 0).toLocaleString() }}</td>
                          <td class="p-2 font-bold text-slate-800 bg-slate-50">{{ (res.liveTotalOther || 0).toLocaleString() }}</td>
                        </tr>
                        <tr class="bg-slate-100 text-slate-700 font-bold text-[10px]">
                          <td class="p-2 text-left border-r border-slate-200">Global FAERS</td>
                          <td class="p-2 border-r border-slate-200 text-rose-800">{{ ((res.liveA || 0) + (res.liveC || 0)).toLocaleString() }}</td>
                          <td class="p-2 border-r border-slate-200">{{ ((res.liveB || 0) + (res.liveD || 0)).toLocaleString() }}</td>
                          <td class="p-2 bg-slate-200 text-slate-900">{{ (res.liveTotalDatabase || 0).toLocaleString() }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                } @else {
                  <p class="text-xs text-slate-400 py-2">Click 'Query Live Databases Now' to populate exact 2x2 cells.</p>
                }
              </div>

              <!-- Dual-Signal Threshold Verification Checklist -->
              <div class="bg-white rounded-lg p-3.5 border border-slate-200 space-y-2 text-xs">
                <span class="font-bold text-slate-900 block text-[11px] uppercase tracking-wider">
                  Dual-Signal Threshold Verification
                </span>

                <div class="space-y-1.5 text-[11px]">
                  <!-- Condition 1: ROR >= 2.0 with Lower CI > 1.0 -->
                  <div class="flex items-center justify-between p-2 rounded" [class.bg-emerald-50]="sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet" [class.bg-slate-50]="!(sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet)">
                    <div class="flex items-center space-x-1.5">
                      <mat-icon class="text-xs" [class.text-emerald-600]="sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet" [class.text-slate-400]="!(sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet)">
                        {{ sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet ? 'check_circle' : 'radio_button_unchecked' }}
                      </mat-icon>
                      <span class="font-medium text-slate-800">Condition A: ROR &ge; 2.0 (Lower 95% CI &gt; 1.0)</span>
                    </div>
                    <span class="font-mono font-bold" [class.text-emerald-700]="sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet" [class.text-slate-500]="!(sel.dualCriteria.rorThresholdMet && sel.dualCriteria.rorCiThresholdMet)">
                      ROR: {{ sel.ror !== null ? sel.ror.toFixed(2) : 'N/A' }} (CI: {{ sel.rorLowerCi !== null ? sel.rorLowerCi.toFixed(2) : 'N/A' }})
                    </span>
                  </div>

                  <!-- Condition 2: PRR >= 2.0 with Chi2 >= 4.0 and a >= 3 -->
                  <div class="flex items-center justify-between p-2 rounded" [class.bg-emerald-50]="sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet" [class.bg-slate-50]="!(sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet)">
                    <div class="flex items-center space-x-1.5">
                      <mat-icon class="text-xs" [class.text-emerald-600]="sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet" [class.text-slate-400]="!(sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet)">
                        {{ sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet ? 'check_circle' : 'radio_button_unchecked' }}
                      </mat-icon>
                      <span class="font-medium text-slate-800">Condition B: PRR &ge; 2.0 (&chi;&sup2; &ge; 4.0, a &ge; 3)</span>
                    </div>
                    <span class="font-mono font-bold" [class.text-emerald-700]="sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet" [class.text-slate-500]="!(sel.dualCriteria.prrThresholdMet && sel.dualCriteria.chiSquareMet && sel.dualCriteria.caseCountMet)">
                      PRR: {{ sel.prr !== null ? sel.prr.toFixed(2) : 'N/A' }} (&chi;&sup2;: {{ sel.chiSquare !== null ? sel.chiSquare.toFixed(1) : 'N/A' }})
                    </span>
                  </div>
                </div>
              </div>

              <!-- Pharmacogenomic CYP450 DNA Integration Card -->
              <div class="bg-white rounded-lg p-3.5 border border-slate-200 space-y-2 text-xs">
                <span class="font-bold text-slate-900 block text-[11px] uppercase tracking-wider flex items-center space-x-1">
                  <mat-icon class="text-xs text-indigo-700">dna</mat-icon>
                  <span>CYP450 DNA Profile Multiplier</span>
                </span>

                <div class="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div class="bg-slate-50 p-2 rounded">
                    <span class="text-slate-500 text-[10px] block">Metabolic Pathway:</span>
                    <strong class="text-indigo-900">{{ sel.gene }} ({{ sel.phenotype }})</strong>
                  </div>
                  <div class="bg-slate-50 p-2 rounded">
                    <span class="text-slate-500 text-[10px] block">Risk Multiplier:</span>
                    <strong class="text-purple-700">{{ sel.pgxMultiplier }}x Multiplier</strong>
                  </div>
                </div>

                <div class="p-2.5 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-between text-xs">
                  <span class="font-semibold text-purple-950">Calculated Composite Score:</span>
                  <span class="font-bold font-mono text-purple-900 text-sm">
                    {{ sel.compositeScore !== null ? sel.compositeScore.toFixed(2) : 'Pending' }}
                  </span>
                </div>
              </div>
            </div>
          } @else {
            <div class="p-8 text-center border border-slate-200 rounded-xl text-slate-400 text-xs bg-slate-50">
              <mat-icon class="text-3xl mb-1 text-slate-300">touch_app</mat-icon>
              <p>Select any prescription in the forest plot to inspect its detailed FAERS disproportionality metrics.</p>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class FaersPrrRorGraph {
  readonly medications = input<Medication[]>([]);
  readonly liveFaersPrrMap = input<Record<string, LiveFaersPrrResult>>({});
  readonly isQuerying = input<boolean>(false);
  readonly refreshRequested = output<void>();

  readonly metricMode = signal<GraphMetricMode>('dual');
  readonly signalFilter = signal<SignalFilterMode>('all');
  readonly selectedMedId = signal<string | null>(null);

  readonly graphItems = computed<MedicationGraphItem[]>(() => {
    const meds = this.medications();
    const liveMap = this.liveFaersPrrMap();

    return meds.map((med) => {
      const lowerName = med.name.toLowerCase().trim();
      const lowerGeneric = (med.genericName || '').toLowerCase().trim();
      const prrResult = liveMap[lowerGeneric] || liveMap[lowerName] || null;

      const ror = prrResult?.ror ?? prrResult?.liveReportingOddsRatio ?? null;
      const rorLowerCi = prrResult?.ror_lower_ci ?? null;
      const rorUpperCi = prrResult?.ror_upper_ci ?? null;

      const prr = prrResult?.prr ?? prrResult?.livePrr ?? null;
      const prrLowerCi = prrResult?.prr_lower_ci ?? prrResult?.livePrrLowerCi ?? null;
      const prrUpperCi = prrResult?.prr_upper_ci ?? prrResult?.livePrrUpperCi ?? null;

      const casesA = prrResult?.case_count_a ?? prrResult?.liveA ?? 0;
      const totalReports = prrResult?.liveTotalDrug ?? 0;
      const chiSquare = prrResult?.chi_square ?? prrResult?.liveChiSquare ?? null;
      const isHighRiskSignal = prrResult?.is_high_risk_signal ?? false;
      const isRedFlag = prrResult?.isRedFlag ?? false;
      const compositeScore = prrResult?.composite_score ?? prr ?? null;
      const pgxMultiplier = prrResult?.pgx_multiplier ?? 1.0;
      const gene = prrResult?.pgx_profile?.gene || 'CYP450 Pathway';
      const phenotype = prrResult?.pgx_profile?.phenotype || 'Standard Clearance';

      const dualCriteria = {
        rorThresholdMet: prrResult?.dual_signal_criteria_met?.ror_threshold_met ?? (ror !== null && ror >= 2.0),
        rorCiThresholdMet: prrResult?.dual_signal_criteria_met?.ror_ci_threshold_met ?? (rorLowerCi !== null && rorLowerCi > 1.0),
        prrThresholdMet: prrResult?.dual_signal_criteria_met?.prr_threshold_met ?? (prr !== null && prr >= 2.0),
        chiSquareMet: prrResult?.dual_signal_criteria_met?.chi_square_threshold_met ?? (chiSquare !== null && chiSquare >= 4.0),
        caseCountMet: prrResult?.dual_signal_criteria_met?.case_count_threshold_met ?? (casesA >= 3),
        highRiskSignal: isHighRiskSignal,
      };

      return {
        medication: med,
        prrResult,
        drugName: med.name,
        genericName: med.genericName || med.name,
        ror,
        rorLowerCi,
        rorUpperCi,
        prr,
        prrLowerCi,
        prrUpperCi,
        casesA,
        totalReports,
        chiSquare,
        isHighRiskSignal,
        isRedFlag,
        compositeScore,
        pgxMultiplier,
        gene,
        phenotype,
        dualCriteria,
      };
    });
  });

  readonly highRiskCount = computed(
    () => this.graphItems().filter((i) => i.isHighRiskSignal).length
  );

  readonly filteredGraphItems = computed(() => {
    const list = this.graphItems();
    const filter = this.signalFilter();
    if (filter === 'high_risk') {
      return list.filter((i) => i.isHighRiskSignal);
    }
    if (filter === 'elevated') {
      return list.filter((i) => (i.prr !== null && i.prr >= 2.0) || (i.ror !== null && i.ror >= 2.0));
    }
    if (filter === 'standard') {
      return list.filter((i) => !i.isHighRiskSignal && (i.prr === null || i.prr < 2.0));
    }
    return list;
  });

  readonly maxAxisValue = computed(() => {
    const items = this.graphItems();
    let max = 5.0; // default minimum scale upper bound
    for (const item of items) {
      if (item.prrUpperCi && item.prrUpperCi > max) max = item.prrUpperCi;
      if (item.rorUpperCi && item.rorUpperCi > max) max = item.rorUpperCi;
      if (item.prr && item.prr > max) max = item.prr;
      if (item.ror && item.ror > max) max = item.ror;
    }
    return Math.min(Math.ceil(max * 1.15), 50.0);
  });

  readonly maxCompositeValue = computed(() => {
    const items = this.graphItems();
    let max = 10.0;
    for (const item of items) {
      if (item.compositeScore && item.compositeScore > max) max = item.compositeScore;
    }
    return Math.ceil(max * 1.2);
  });

  readonly selectedItem = computed<MedicationGraphItem | null>(() => {
    const items = this.filteredGraphItems();
    if (items.length === 0) return null;
    const selectedId = this.selectedMedId();
    if (selectedId) {
      const found = items.find((i) => i.medication.id === selectedId);
      if (found) return found;
    }
    // Default to first high-risk item or first item
    const highRisk = items.find((i) => i.isHighRiskSignal);
    return highRisk || items[0];
  });

  setMetricMode(mode: GraphMetricMode) {
    this.metricMode.set(mode);
  }

  setSignalFilter(filter: SignalFilterMode) {
    this.signalFilter.set(filter);
  }

  selectMedication(id: string) {
    this.selectedMedId.set(id);
  }

  triggerRefresh() {
    this.refreshRequested.emit();
  }

  calculatePositionPercentage(val: number, max: number): number {
    if (val <= 0) return 0;
    if (max <= 0) return 0;
    const pct = (val / max) * 100;
    return Math.min(Math.max(pct, 0), 100);
  }
}
