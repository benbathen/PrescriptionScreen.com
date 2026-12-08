import { Injectable } from '@angular/core';
import {
  PrrCalculationResult,
  PublishedBenchmark,
  LiveFaersPrrResult,
} from '../models/health.models';
import { getApiUrl } from '../utils/api.utils';
import {
  calculatePrrDeterministic,
  totalsToCells,
  validateContingencyCells,
  PrrTotalsInput,
  FAERS_POPULATION_DISCLAIMER,
} from '../utils/prr-math';
import {
  VERIFIED_HISTORICAL_BENCHMARKS,
} from '../utils/historical-benchmarks';

export type { PublishedBenchmark } from '../models/health.models';
export { FAERS_POPULATION_DISCLAIMER, type PrrContingencyCells, type PrrTotalsInput } from '../utils/prr-math';
export { VERIFIED_HISTORICAL_BENCHMARKS, MOORE_2010_DATASET_TOTALS } from '../utils/historical-benchmarks';

// Alias for existing imports
export const PUBLISHED_BENCHMARKS = VERIFIED_HISTORICAL_BENCHMARKS;
export const FAERS_DISCLAIMER = FAERS_POPULATION_DISCLAIMER;

@Injectable({
  providedIn: 'root',
})
export class PrrCalculatorService {
  /**
   * Deterministic Evans Proportional Reporting Ratio (PRR) Calculation.
   *
   * STRICT 2x2 CONTINGENCY TABLE INPUTS (No heuristics, no guessing):
   * a = eligible reports involving target drug WITH target adverse event
   * b = eligible reports involving target drug WITHOUT target adverse event
   * c = eligible comparator reports WITH target adverse event
   * d = eligible comparator reports WITHOUT target adverse event
   */
  calculateEvansPrr(
    a: number,
    b: number,
    c: number,
    d: number,
    drugName = 'Evaluated Substance',
    eventName = 'Reported Event',
    pgxOptions?: { gene?: string; phenotype?: string; customMultiplier?: number }
  ): PrrCalculationResult {
    const validated = validateContingencyCells({ a, b, c, d });
    if (!validated.valid) {
      return {
        drugName,
        adverseEventCategory: eventName,
        contingency: { a: Number(a) || 0, b: Number(b) || 0, c: Number(c) || 0, d: Number(d) || 0, totalEvaluated: 0 },
        case_count_a: Number(a) || 0,
        ror: null,
        ror_lower_ci: null,
        ror_upper_ci: null,
        prr: null,
        prr_lower_ci: null,
        prr_upper_ci: null,
        chi_square: null,
        is_high_risk_signal: false,
        composite_score: null,
        pgx_multiplier: 1.0,
        prrDisplay: `Invalid input: ${validated.error}`,
        prrLowerCi: null,
        prrUpperCi: null,
        chiSquare: null,
        reportingOddsRatio: null,
        isEstimable: false,
        isRedFlag: false,
        provenance: {
          database: 'Population Surveillance Dataset',
          reportingPeriod: 'Specified Query Interval',
          comparatorDefinition: 'Comparator cohort (c + d)',
          methodology: 'Dual ROR/PRR screening logic with Yates chi-square and PGx integration',
          disclaimer: FAERS_POPULATION_DISCLAIMER,
        },
      };
    }

    const output = calculatePrrDeterministic(validated.cells, pgxOptions);

    return {
      drugName,
      adverseEventCategory: eventName,
      contingency: {
        a: output.contingency.a,
        b: output.contingency.b,
        c: output.contingency.c,
        d: output.contingency.d,
        totalEvaluated: output.contingency.totalEvaluated,
      },
      case_count_a: output.case_count_a,
      ror: output.ror,
      ror_lower_ci: output.ror_lower_ci,
      ror_upper_ci: output.ror_upper_ci,
      prr: output.prr,
      prr_lower_ci: output.prr_lower_ci,
      prr_upper_ci: output.prr_upper_ci,
      chi_square: output.chi_square,
      is_high_risk_signal: output.is_high_risk_signal,
      composite_score: output.composite_score,
      pgx_multiplier: output.pgx_multiplier,
      prrDisplay: output.prrFormatted,
      prrLowerCi: output.prrLowerCi,
      prrUpperCi: output.prrUpperCi,
      chiSquare: output.chiSquare,
      reportingOddsRatio: output.reportingOddsRatio,
      isEstimable: output.isEstimable,
      isRedFlag: output.is_high_risk_signal || output.moore2010Signal,
      provenance: {
        database: 'Population Adverse Event Surveillance Dataset',
        reportingPeriod: 'Specified Query Interval',
        comparatorDefinition: 'All other reports in surveillance dataset cohort',
        methodology: output.provenance.methodology,
        disclaimer: output.provenance.disclaimer,
      },
    };
  }

  /**
   * Explicit adapter for computing PRR from cohort totals.
   * e.g. target drug total reports and comparator total reports.
   * Rejects event counts exceeding totals and validates non-negative safe integers.
   */
  calculatePrrFromTotals(
    input: PrrTotalsInput,
    drugName = 'Evaluated Substance',
    eventName = 'Reported Event',
    pgxOptions?: { gene?: string; phenotype?: string; customMultiplier?: number }
  ): PrrCalculationResult {
    const adapted = totalsToCells(input);
    if (!adapted.valid) {
      return {
        drugName,
        adverseEventCategory: eventName,
        contingency: { a: 0, b: 0, c: 0, d: 0, totalEvaluated: 0 },
        case_count_a: 0,
        ror: null,
        ror_lower_ci: null,
        ror_upper_ci: null,
        prr: null,
        prr_lower_ci: null,
        prr_upper_ci: null,
        chi_square: null,
        is_high_risk_signal: false,
        composite_score: null,
        pgx_multiplier: 1.0,
        prrDisplay: `Invalid cohort totals: ${adapted.error}`,
        prrLowerCi: null,
        prrUpperCi: null,
        chiSquare: null,
        reportingOddsRatio: null,
        isEstimable: false,
        isRedFlag: false,
        provenance: {
          database: 'Population Surveillance Dataset',
          reportingPeriod: 'Specified Query Interval',
          comparatorDefinition: 'Comparator cohort',
          methodology: 'Totals-to-cells adapter with Dual ROR/PRR and Yates chi-square',
          disclaimer: FAERS_POPULATION_DISCLAIMER,
        },
      };
    }

    const { a, b, c, d } = adapted.cells;
    return this.calculateEvansPrr(a, b, c, d, drugName, eventName, pgxOptions);
  }

  /**
   * Lookup historical published benchmark from literature by substance name
   */
  findBenchmark(medicationName: string): PublishedBenchmark | null {
    if (!medicationName) return null;
    const clean = medicationName.toLowerCase().trim();

    for (const [key, benchmark] of Object.entries(VERIFIED_HISTORICAL_BENCHMARKS)) {
      if (
        clean.includes(key) ||
        (benchmark.name && benchmark.name.toLowerCase().includes(clean)) ||
        (benchmark.generic && clean.includes(benchmark.generic.toLowerCase())) ||
        (benchmark.drug && clean.includes(benchmark.drug.toLowerCase()))
      ) {
        return benchmark;
      }
    }

    return null;
  }

  /**
   * Fetch live statistics from FDA FAERS / AEMS and calculate PRR and ROR on live data
   * using the Moore, Glenmullen & Furberg (PLoS ONE 2010) algorithm and log-space 95% CIs.
   */
  async fetchLiveFaersPrr(
    drugName: string,
    forceRefresh = false,
    options?: { gene?: string; phenotype?: string; customMultiplier?: number }
  ): Promise<LiveFaersPrrResult> {
    const clean = drugName.trim();
    if (!clean) {
      throw new Error('A drug name is required to calculate live FAERS PRR.');
    }
    const params = new URLSearchParams({ drug: clean });
    if (forceRefresh) params.set('refresh', 'true');
    if (options?.gene) params.set('gene', options.gene);
    if (options?.phenotype) params.set('phenotype', options.phenotype);
    if (options?.customMultiplier !== undefined) params.set('multiplier', options.customMultiplier.toString());
    const url = getApiUrl(`/api/openfda/faers-prr?${params.toString()}`);
    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status} retrieving live FAERS statistics`);
    }
    return res.json();
  }

  /**
   * Fetch live calculated PRR benchmarks for all 31 drugs in Moore/Glenmullen/Furberg database
   */
  async fetchLiveBenchmarks(forceRefresh = false): Promise<LiveFaersPrrResult[]> {
    const refreshParam = forceRefresh ? '?refresh=true' : '';
    const url = getApiUrl(`/api/openfda/live-benchmarks${refreshParam}`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to retrieve live benchmarks (HTTP ${res.status})`);
    }
    return res.json();
  }

  /**
   * Fetch live database global stats (total reports, total violence cases, timestamp)
   */
  async fetchDatabaseStats(): Promise<{
    totalReports: number;
    totalViolenceReports: number;
    lastUpdated: string;
    liveFaersApiKeyActive: boolean;
  }> {
    const url = getApiUrl('/api/openfda/database-stats');
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to retrieve database stats (HTTP ${res.status})`);
    }
    return res.json();
  }
}
