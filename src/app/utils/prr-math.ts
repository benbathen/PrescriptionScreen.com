/**
 * Deterministic Proportional Reporting Ratio (PRR) and Pharmacovigilance Disproportionality Module
 *
 * Used by BOTH Angular frontend services and Express backend routes.
 *
 * DEFINITION:
 * PRR is a population-level disproportionality surveillance metric comparing the reporting rate
 * of a specific adverse event for a target drug against all other drugs in an adverse event database.
 *
 * IT IS NOT AN INDIVIDUAL PATIENT'S PROBABILITY OR RISK SCORE.
 * It does not establish clinical causation or incidence.
 *
 * 2x2 CONTINGENCY TABLE FORMULATION:
 * a = eligible reports involving target drug WITH target adverse event
 * b = eligible reports involving target drug WITHOUT target adverse event
 * c = eligible comparator reports WITH target adverse event
 * d = eligible comparator reports WITHOUT target adverse event
 *
 * Target drug cohort total = a + b
 * Comparator cohort total = c + d
 * Total evaluated surveillance database = N = a + b + c + d
 *
 * FORMULAS:
 * Target event proportion = a / (a + b)
 * Comparator event proportion = c / (c + d)
 * PRR = [a / (a + b)] / [c / (c + d)]
 *
 * Standard Error of ln(PRR):
 * SE(ln PRR) = sqrt( 1/a - 1/(a + b) + 1/c - 1/(c + d) )
 * 95% Confidence Interval: exp( ln(PRR) ± 1.96 * SE )
 *
 * Yates-Corrected Chi-Square:
 * N = a + b + c + d
 * diff = max(0, |a*d - b*c| - N/2)
 * chi2 = [N * (diff^2)] / [ (a + b) * (c + d) * (a + c) * (b + d) ]
 */

export interface PrrContingencyCells {
  a: number; // target drug WITH event
  b: number; // target drug WITHOUT event
  c: number; // comparator WITH event
  d: number; // comparator WITHOUT event
}

export interface PrrTotalsInput {
  targetEventCount: number; // a
  targetTotalReports: number; // a + b
  comparatorEventCount: number; // c
  comparatorTotalReports: number; // c + d
}

export interface PrrValidationSuccess {
  valid: true;
  cells: PrrContingencyCells;
}

export interface PrrValidationError {
  valid: false;
  error: string;
}

export type PrrValidationResult = PrrValidationSuccess | PrrValidationError;

export interface DualSignalCriteriaMet {
  ror_threshold_met: boolean; // ROR >= 2.0
  ror_ci_threshold_met: boolean; // Lower 95% CI > 1.0
  prr_threshold_met: boolean; // PRR >= 2.0
  chi_square_threshold_met: boolean; // Chi-Square >= 4.0
  case_count_threshold_met: boolean; // case count a >= 3
  high_risk_signal: boolean; // BOTH condition a and condition b met
}

export interface PgxRiskMultiplierInput {
  gene?: string;
  phenotype?: string;
  customMultiplier?: number;
}

export interface PrrCalculationOutput {
  contingency: {
    a: number;
    b: number;
    c: number;
    d: number;
    targetTotal: number;
    comparatorTotal: number;
    totalEvaluated: number;
  };
  case_count_a: number;
  // Core Dual-Metric Output Data Structure (PRR & ROR with 95% log-space CIs)
  ror: number | null;
  ror_lower_ci: number | null;
  ror_upper_ci: number | null;
  prr: number | null;
  prr_lower_ci: number | null;
  prr_upper_ci: number | null;
  chi_square: number | null;
  is_high_risk_signal: boolean;
  dual_signal_criteria_met: DualSignalCriteriaMet;
  composite_score: number | null;
  pgx_multiplier: number;
  // Legacy camelCase properties for backward compatibility with existing views
  prrFormatted: string;
  prrLowerCi: number | null;
  prrUpperCi: number | null;
  chiSquare: number | null;
  reportingOddsRatio: number | null;
  isEstimable: boolean;
  evansSignal: boolean; // a >= 3 && PRR >= 2.0 && chiSquare >= 4.0
  moore2010Signal: boolean; // a >= 5 && PRR >= 2.0 && chiSquare >= 4.0 (Moore, Glenmullen, Furberg 2010)
  signalStatus: 'evans_signal' | 'moore_signal' | 'no_signal' | 'not_estimable' | 'zero_events';
  explanation: string;
  provenance: {
    methodology: string;
    disclaimer: string;
  };
}

export const FAERS_POPULATION_DISCLAIMER =
  'FAERS Proportional Reporting Ratios (PRR) and Reporting Odds Ratios (ROR) are voluntary post-marketing reporting disproportionality signals only. ' +
  'They are NOT incidence rates, do NOT adjust for prescription volume or patient exposure without validated denominator data, do NOT prove causation, do NOT quantify individual clinical risk, and NEVER alone establish a clinical contraindication.';

/**
 * Validates that a value is a strict, non-negative safe integer.
 * Rejects undefined, null, NaN, booleans, floating-point numbers, negative values, and non-numeric inputs.
 */
export function isNonNegativeSafeInteger(val: unknown): val is number {
  if (typeof val !== 'number') return false;
  return Number.isSafeInteger(val) && val >= 0;
}

/**
 * Explicit totals-to-cells adapter.
 * Converts cohort totals (e.g. all-cause reports) and event counts into strict 2x2 contingency table cells.
 * Rejects missing/blank inputs before numeric coercion, and rejects event counts exceeding totals.
 */
export function totalsToCells(input: PrrTotalsInput): PrrValidationResult {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Input must be a valid object containing cohort counts.' };
  }

  const { targetEventCount, targetTotalReports, comparatorEventCount, comparatorTotalReports } = input;

  if (!isNonNegativeSafeInteger(targetEventCount)) {
    return { valid: false, error: 'targetEventCount must be a non-negative safe integer.' };
  }
  if (!isNonNegativeSafeInteger(targetTotalReports)) {
    return { valid: false, error: 'targetTotalReports must be a non-negative safe integer.' };
  }
  if (!isNonNegativeSafeInteger(comparatorEventCount)) {
    return { valid: false, error: 'comparatorEventCount must be a non-negative safe integer.' };
  }
  if (!isNonNegativeSafeInteger(comparatorTotalReports)) {
    return { valid: false, error: 'comparatorTotalReports must be a non-negative safe integer.' };
  }

  if (targetEventCount > targetTotalReports) {
    return {
      valid: false,
      error: `Target event count (${targetEventCount}) cannot exceed target total reports (${targetTotalReports}).`,
    };
  }

  if (comparatorEventCount > comparatorTotalReports) {
    return {
      valid: false,
      error: `Comparator event count (${comparatorEventCount}) cannot exceed comparator total reports (${comparatorTotalReports}).`,
    };
  }

  const a = targetEventCount;
  const b = targetTotalReports - targetEventCount;
  const c = comparatorEventCount;
  const d = comparatorTotalReports - comparatorEventCount;

  return {
    valid: true,
    cells: { a, b, c, d },
  };
}

/**
 * Validates explicit 2x2 contingency cells { a, b, c, d }.
 */
export function validateContingencyCells(cells: unknown): PrrValidationResult {
  if (!cells || typeof cells !== 'object') {
    return { valid: false, error: 'Contingency table must be an object with non-negative integer cells { a, b, c, d }.' };
  }

  const c = cells as Record<string, unknown>;
  const a = c['a'];
  const b = c['b'];
  const compC = c['c'];
  const d = c['d'];

  if (!isNonNegativeSafeInteger(a) || !isNonNegativeSafeInteger(b) || !isNonNegativeSafeInteger(compC) || !isNonNegativeSafeInteger(d)) {
    return { valid: false, error: 'All 2x2 contingency cells (a, b, c, d) must be non-negative safe integers.' };
  }

  return {
    valid: true,
    cells: { a, b, c: compC, d },
  };
}

/**
 * Pharmacogenomic (CYP450 DNA profile) risk multiplier logic.
 * Maps patient metabolizer phenotypes to disproportionality risk multipliers:
 * - Poor Metabolizer (PM) / Loss of Function: 2.5x multiplier
 * - Intermediate Metabolizer (IM) / Decreased Function: 1.5x multiplier
 * - Ultrarapid Metabolizer (UM): 2.0x multiplier
 * - Rapid Metabolizer (RM): 1.3x multiplier
 * - Normal Metabolizer (NM) / Functional: 1.0x standard baseline
 */
export function getCyp450RiskMultiplier(gene?: string, phenotype?: string): number {
  if (!phenotype) return 1.0;
  const p = phenotype.toLowerCase().trim();
  if (
    p.includes('poor') ||
    p.includes('deficient') ||
    p.includes('deficiency') ||
    p.includes('non-functional') ||
    p.includes('no-function') ||
    p.includes('no function') ||
    p.includes('loss of function') ||
    p === 'pm'
  ) {
    return 2.5;
  }
  if (
    p.includes('intermediate') ||
    p.includes('decreased') ||
    p.includes('reduced') ||
    p.includes('moderate') ||
    p === 'im'
  ) {
    return 1.5;
  }
  if (p.includes('ultrarapid') || p.includes('ultra-rapid') || p === 'um') {
    return 2.0;
  }
  if (p.includes('rapid') || p === 'rm') {
    return 1.3;
  }
  return 1.0;
}

/**
 * Deterministic PRR, ROR, Yates Chi-Square, and 95% Confidence Interval Calculator.
 *
 * Strictly adheres to pharmacovigilance statistical standards:
 * 1. Mathematical Specifications:
 *    - ROR = (a * d) / (b * c)
 *    - PRR = (a / (a + b)) / (c / (c + d))
 *    - Computes 95% Confidence Intervals for both metrics in log-space.
 * 2. Output Data Structure:
 *    - `ror`, `ror_lower_ci`, `ror_upper_ci`, `prr`, `prr_lower_ci`, `prr_upper_ci`, `case_count_a`.
 * 3. Dual-Signal Threshold Logic:
 *    - Mark an adverse event as a "High-Risk Signal" if BOTH conditions are met:
 *      a) ROR >= 2.0 (with Lower 95% CI > 1.0)
 *      b) PRR >= 2.0 (with Chi-Square >= 4.0 and case count a >= 3)
 * 4. Integration:
 *    - Preserves existing pharmacogenomic (CYP450 DNA profile) risk multiplier logic
 *      and applies it to the calculated composite score.
 */
export function calculatePrrDeterministic(
  cells: PrrContingencyCells,
  options?: PgxRiskMultiplierInput
): PrrCalculationOutput {
  const { a, b, c, d } = cells;
  const targetTotal = a + b;
  const comparatorTotal = c + d;
  const totalEvaluated = targetTotal + comparatorTotal;
  const pgxMultiplier = options?.customMultiplier ?? getCyp450RiskMultiplier(options?.gene, options?.phenotype);

  const contingency = {
    a,
    b,
    c,
    d,
    targetTotal,
    comparatorTotal,
    totalEvaluated,
  };

  const provenance = {
    methodology:
      'Dual Reporting Odds Ratio (ROR) & Proportional Reporting Ratio (PRR) with log-space 95% confidence intervals, ' +
      'Yates-corrected chi-square, dual-signal threshold validation (ROR >= 2.0 & lower CI > 1.0; PRR >= 2.0 & chi2 >= 4.0 & a >= 3), ' +
      'and pharmacogenomic (CYP450 DNA profile) risk multiplier integration.',
    disclaimer: FAERS_POPULATION_DISCLAIMER,
  };

  // EDGE CASE 1: Empty Cohorts (no denominator)
  if (targetTotal === 0 || comparatorTotal === 0) {
    return {
      contingency,
      case_count_a: a,
      ror: null,
      ror_lower_ci: null,
      ror_upper_ci: null,
      prr: null,
      prr_lower_ci: null,
      prr_upper_ci: null,
      chi_square: null,
      is_high_risk_signal: false,
      dual_signal_criteria_met: {
        ror_threshold_met: false,
        ror_ci_threshold_met: false,
        prr_threshold_met: false,
        chi_square_threshold_met: false,
        case_count_threshold_met: false,
        high_risk_signal: false,
      },
      composite_score: null,
      pgx_multiplier: pgxMultiplier,
      prrFormatted: 'Not estimable',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: null,
      isEstimable: false,
      evansSignal: false,
      moore2010Signal: false,
      signalStatus: 'not_estimable',
      explanation:
        targetTotal === 0
          ? 'Target drug cohort has zero reports (denominator is 0).'
          : 'Comparator cohort has zero reports (denominator is 0).',
      provenance,
    };
  }

  // EDGE CASE 2: Zero comparator events (c = 0)
  // PRR denominator [c / (c + d)] is zero -> PRR is mathematically undefined (division by zero)
  if (c === 0) {
    return {
      contingency,
      case_count_a: a,
      ror: null,
      ror_lower_ci: null,
      ror_upper_ci: null,
      prr: null,
      prr_lower_ci: null,
      prr_upper_ci: null,
      chi_square: null,
      is_high_risk_signal: false,
      dual_signal_criteria_met: {
        ror_threshold_met: false,
        ror_ci_threshold_met: false,
        prr_threshold_met: false,
        chi_square_threshold_met: false,
        case_count_threshold_met: a >= 3,
        high_risk_signal: false,
      },
      composite_score: null,
      pgx_multiplier: pgxMultiplier,
      prrFormatted: 'Not estimable (comparator event rate is zero)',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: null,
      isEstimable: false,
      evansSignal: false,
      moore2010Signal: false,
      signalStatus: 'not_estimable',
      explanation: 'Comparator cohort reported zero events of this type. PRR denominator is zero.',
      provenance,
    };
  }

  // EDGE CASE 3: Zero target events (a = 0)
  if (a === 0) {
    // Target event proportion is 0. Comparator is > 0.
    // PRR is 0. Log CI is undefined because ln(0) is -Infinity.
    return {
      contingency,
      case_count_a: 0,
      ror: 0,
      ror_lower_ci: null,
      ror_upper_ci: null,
      prr: 0,
      prr_lower_ci: null,
      prr_upper_ci: null,
      chi_square: null,
      is_high_risk_signal: false,
      dual_signal_criteria_met: {
        ror_threshold_met: false,
        ror_ci_threshold_met: false,
        prr_threshold_met: false,
        chi_square_threshold_met: false,
        case_count_threshold_met: false,
        high_risk_signal: false,
      },
      composite_score: 0,
      pgx_multiplier: pgxMultiplier,
      prrFormatted: '0.00',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: 0,
      isEstimable: true,
      evansSignal: false,
      moore2010Signal: false,
      signalStatus: 'zero_events',
      explanation: 'Zero reports of the target event observed for this substance in the evaluated dataset.',
      provenance,
    };
  }

  // 1. PROPORTIONAL REPORTING RATIO (PRR)
  // PRR = (a / (a + b)) / (c / (c + d))
  const targetRate = a / targetTotal;
  const comparatorRate = c / comparatorTotal;
  const rawPrr = targetRate / comparatorRate;
  const roundedPrr = Math.round(rawPrr * 100) / 100;

  // Standard Error of ln(PRR) in log-space:
  // SE(ln PRR) = sqrt( 1/a - 1/(a + b) + 1/c - 1/(c + d) )
  const varianceLnPrr = 1 / a - 1 / targetTotal + 1 / c - 1 / comparatorTotal;
  let prrLowerCi: number | null = null;
  let prrUpperCi: number | null = null;

  if (varianceLnPrr >= 0) {
    const seLnPrr = Math.sqrt(varianceLnPrr);
    const lower = Math.exp(Math.log(rawPrr) - 1.96 * seLnPrr);
    const upper = Math.exp(Math.log(rawPrr) + 1.96 * seLnPrr);
    prrLowerCi = Math.round(lower * 100) / 100;
    prrUpperCi = Math.round(upper * 100) / 100;
  }

  // 2. REPORTING ODDS RATIO (ROR)
  // ROR = (a * d) / (b * c)
  // Standard Error of ln(ROR) in log-space:
  // SE(ln ROR) = sqrt( 1/a + 1/b + 1/c + 1/d )
  let rawRor: number | null = null;
  let roundedRor: number | null = null;
  let rorLowerCi: number | null = null;
  let rorUpperCi: number | null = null;

  if (a > 0 && b > 0 && c > 0 && d > 0) {
    rawRor = (a * d) / (b * c);
    roundedRor = Math.round(rawRor * 100) / 100;
    const varianceLnRor = 1 / a + 1 / b + 1 / c + 1 / d;
    const seLnRor = Math.sqrt(varianceLnRor);
    const lowerRor = Math.exp(Math.log(rawRor) - 1.96 * seLnRor);
    const upperRor = Math.exp(Math.log(rawRor) + 1.96 * seLnRor);
    rorLowerCi = Math.round(lowerRor * 100) / 100;
    rorUpperCi = Math.round(upperRor * 100) / 100;
  }

  // 3. YATES-CORRECTED CHI-SQUARE:
  // N = a + b + c + d
  // diff = max(0, |a*d - b*c| - N/2)
  // chi2 = [N * (diff^2)] / [ (a + b) * (c + d) * (a + c) * (b + d) ]
  const N = totalEvaluated;
  const denomChi2 = targetTotal * comparatorTotal * (a + c) * (b + d);
  let rawChiSquare: number | null = null;
  let roundedChiSquare: number | null = null;

  if (denomChi2 > 0) {
    const diff = Math.max(0, Math.abs(a * d - b * c) - N / 2);
    rawChiSquare = (N * (diff * diff)) / denomChi2;
    roundedChiSquare = Math.round(rawChiSquare * 100) / 100;
  }

  // 4. DUAL-SIGNAL THRESHOLD LOGIC:
  // Mark an adverse event as a "High-Risk Signal" if BOTH conditions are met:
  // a) ROR >= 2.0 (with Lower 95% CI > 1.0)
  // b) PRR >= 2.0 (with Chi-Square >= 4.0 and case count a >= 3)
  const rorThresholdMet = rawRor !== null && rawRor >= 2.0;
  const rorCiThresholdMet = rorLowerCi !== null && rorLowerCi > 1.0;
  const conditionA = rorThresholdMet && rorCiThresholdMet;

  const prrThresholdMet = rawPrr >= 2.0;
  const chiSquareThresholdMet = rawChiSquare !== null && rawChiSquare >= 4.0;
  const caseCountThresholdMet = a >= 3;
  const conditionB = prrThresholdMet && chiSquareThresholdMet && caseCountThresholdMet;

  const isHighRiskSignal = conditionA && conditionB;

  const dualSignalCriteriaMet: DualSignalCriteriaMet = {
    ror_threshold_met: rorThresholdMet,
    ror_ci_threshold_met: rorCiThresholdMet,
    prr_threshold_met: prrThresholdMet,
    chi_square_threshold_met: chiSquareThresholdMet,
    case_count_threshold_met: caseCountThresholdMet,
    high_risk_signal: isHighRiskSignal,
  };

  // 5. INTEGRATION:
  // Preserve existing pharmacogenomic (CYP450 DNA profile) risk multiplier logic
  // and apply it to the calculated composite score.
  const baseScore = rawRor !== null ? (rawRor + rawPrr) / 2 : rawPrr;
  const compositeScore = Math.round(baseScore * pgxMultiplier * 100) / 100;

  // Evans and Moore signals (preserved for existing views)
  const evansSignal = a >= 3 && prrThresholdMet && chiSquareThresholdMet;
  const moore2010Signal = a >= 5 && prrThresholdMet && chiSquareThresholdMet;

  let signalStatus: 'moore_signal' | 'evans_signal' | 'no_signal' = 'no_signal';
  if (moore2010Signal) {
    signalStatus = 'moore_signal';
  } else if (evansSignal) {
    signalStatus = 'evans_signal';
  }

  return {
    contingency,
    case_count_a: a,
    ror: roundedRor,
    ror_lower_ci: rorLowerCi,
    ror_upper_ci: rorUpperCi,
    prr: roundedPrr,
    prr_lower_ci: prrLowerCi,
    prr_upper_ci: prrUpperCi,
    chi_square: roundedChiSquare,
    is_high_risk_signal: isHighRiskSignal,
    dual_signal_criteria_met: dualSignalCriteriaMet,
    composite_score: compositeScore,
    pgx_multiplier: pgxMultiplier,
    prrFormatted: roundedPrr.toFixed(2),
    prrLowerCi,
    prrUpperCi,
    chiSquare: roundedChiSquare,
    reportingOddsRatio: roundedRor,
    isEstimable: true,
    evansSignal,
    moore2010Signal,
    signalStatus,
    explanation: isHighRiskSignal
      ? `Meets Dual-Signal High-Risk Criteria: ROR = ${roundedRor?.toFixed(2)} (95% CI: ${rorLowerCi?.toFixed(2)}-${rorUpperCi?.toFixed(2)}), PRR = ${roundedPrr.toFixed(2)}, χ² = ${roundedChiSquare?.toFixed(1)}, a = ${a}. Composite score with PGx (${pgxMultiplier}x): ${compositeScore.toFixed(2)}.`
      : moore2010Signal
      ? `Meets Moore et al. 2010 signal threshold (a = ${a} >= 5, PRR = ${roundedPrr.toFixed(2)} >= 2.0, chi2 = ${roundedChiSquare?.toFixed(1)} >= 4.0).`
      : evansSignal
      ? `Meets Evans 3-case signal threshold (a = ${a} >= 3, PRR = ${roundedPrr.toFixed(2)} >= 2.0, chi2 = ${roundedChiSquare?.toFixed(1)} >= 4.0).`
      : `Below signal threshold (a = ${a}, PRR = ${roundedPrr.toFixed(2)}, ROR = ${roundedRor ?? 'N/A'}, chi2 = ${roundedChiSquare ?? 'N/A'}).`,
    provenance,
  };
}
