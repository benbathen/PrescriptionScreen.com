/**
 * Deterministic Proportional Reporting Ratio (PRR) and Pharmacovigilance Disproportionality Module
 *
 * Used by BOTH Angular frontend services and Express backend routes.
 *
 * DEFINITION:
 * PRR and ROR are population-level disproportionality surveillance metrics comparing the reporting
 * rate of a specific adverse event for a target drug against all other drugs in a spontaneous
 * adverse event reporting database.
 *
 * CRITICAL SCIENTIFIC & CLINICAL GUARDRAILS:
 * - Population-level reporting ratios MUST NEVER be multiplied by patient genetics (CYP450/PGx).
 * - Threshold decisions MUST use unrounded statistics (not rounded display strings).
 * - Invalid, negative, non-integer, or inconsistent contingency counts MUST be rejected (never clamped to zero).
 * - PRR/ROR are NOT incidence rates, do NOT adjust for prescribing volume, do NOT measure individual
 *   patient probability of harm, and NEVER alone establish a clinical contraindication.
 *
 * 2x2 CONTINGENCY TABLE FORMULATION:
 * a = distinct eligible reports involving target drug WITH target adverse event
 * b = distinct eligible reports involving target drug WITHOUT target adverse event
 * c = distinct eligible comparator reports WITH target adverse event
 * d = distinct eligible comparator reports WITHOUT target adverse event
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
  ror_threshold_met: boolean; // unrounded ROR >= 2.0
  ror_ci_threshold_met: boolean; // unrounded Lower 95% CI > 1.0
  prr_threshold_met: boolean; // unrounded PRR >= 2.0
  chi_square_threshold_met: boolean; // unrounded Yates Chi-Square >= 4.0
  case_count_threshold_met: boolean; // case count a >= 3
  high_risk_signal: boolean; // BOTH condition a and condition b met (statistical surveillance signal only)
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
  // Unrounded internal statistics preserved for exact auditing
  rawPrr: number | null;
  rawRor: number | null;
  rawRorLowerCi: number | null;
  rawChiSquare: number | null;
  is_high_risk_signal: boolean;
  dual_signal_criteria_met: DualSignalCriteriaMet;
  /** Deprecated: genetics never multiply population reporting ratios; always null. */
  composite_score: null;
  /** Deprecated: always 1.0 (genetics never modify population reporting ratios). */
  pgx_multiplier: 1.0;
  // Legacy camelCase properties for backward compatibility with existing views
  prrFormatted: string;
  prrLowerCi: number | null;
  prrUpperCi: number | null;
  chiSquare: number | null;
  reportingOddsRatio: number | null;
  isEstimable: boolean;
  isValidInput: boolean;
  validationError?: string;
  evansSignal: boolean; // unrounded: a >= 3 && rawPRR >= 2.0 && rawChiSquare >= 4.0
  moore2010Signal: boolean; // unrounded: a >= 5 && rawPRR >= 2.0 && rawChiSquare >= 4.0
  signalStatus:
    | 'evans_signal'
    | 'moore_signal'
    | 'no_signal'
    | 'not_estimable'
    | 'zero_events'
    | 'invalid_input';
  explanation: string;
  provenance: {
    methodology: string;
    disclaimer: string;
  };
}

export const FAERS_POPULATION_DISCLAIMER =
  'FAERS Proportional Reporting Ratios (PRR) and Reporting Odds Ratios (ROR) are voluntary post-marketing reporting disproportionality signals only. ' +
  'They are NOT incidence rates, do NOT adjust for prescription volume or patient exposure without validated denominator data, do NOT prove causation, do NOT quantify individual clinical risk, are NEVER modified by patient genetics, and NEVER alone establish a clinical contraindication.';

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
 * Never clamps impossible counts to zero.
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
    return {
      valid: false,
      error: 'Contingency table must be an object with non-negative integer cells { a, b, c, d }.',
    };
  }

  const c = cells as Record<string, unknown>;
  const a = c['a'];
  const b = c['b'];
  const compC = c['c'];
  const d = c['d'];

  if (
    !isNonNegativeSafeInteger(a) ||
    !isNonNegativeSafeInteger(b) ||
    !isNonNegativeSafeInteger(compC) ||
    !isNonNegativeSafeInteger(d)
  ) {
    return {
      valid: false,
      error: 'All 2x2 contingency cells (a, b, c, d) must be non-negative safe integers.',
    };
  }

  return {
    valid: true,
    cells: { a, b, c: compC, d },
  };
}

/**
 * Quarterly FAERS/AEMS Case Record for deduplicated Primary-Suspect (PS) cohort construction.
 */
export interface FaersQuarterlyCaseRecord {
  caseId: string;
  caseVersion: number;
  drugs: Array<{
    activeIngredient: string;
    roleCode: 'PS' | 'SS' | 'C' | 'I'; // Primary Suspect, Secondary Suspect, Concomitant, Interacting
  }>;
  reactions: string[]; // MedDRA Preferred Terms
}

export interface DeduplicatedCohortSummary {
  targetIngredient: string;
  eventTerms: string[];
  distinctEligibleCases: number;
  cells: PrrContingencyCells;
  /** True only when target and comparator cohorts are strictly disjoint (a+b + c+d === distinctEligibleCases) */
  cohortsNonOverlapping: boolean;
  /** Count of cases where target drug appeared ONLY as concomitant/interacting (excluded from PS numerator) */
  concomitantOnlyTargetCasesExcludedFromPs: number;
}

/**
 * Deduplicates quarterly FAERS/AEMS records by keeping only the latest `caseVersion` per `caseId`
 * and constructs strictly nonoverlapping target (roleCode === 'PS') vs comparator (all other eligible PS cases)
 * 2x2 contingency cells.
 *
 * Ensures multi-drug cases where the target drug is Concomitant ('C') while another drug is
 * Primary Suspect ('PS') are NOT miscounted in the target primary-suspect cohort.
 */
export function buildDeduplicatedPrimarySuspectCohort(
  records: FaersQuarterlyCaseRecord[],
  targetIngredient: string,
  eventPreferredTerms: string[]
): DeduplicatedCohortSummary {
  const targetNorm = targetIngredient.trim().toLowerCase();
  const eventSet = new Set(eventPreferredTerms.map((t) => t.trim().toLowerCase()).filter(Boolean));

  // 1. Follow-up deduplication: keep highest caseVersion per caseId
  const latestByCaseId = new Map<string, FaersQuarterlyCaseRecord>();
  for (const rec of records || []) {
    if (!rec?.caseId) continue;
    const prev = latestByCaseId.get(rec.caseId);
    if (!prev || rec.caseVersion > prev.caseVersion) {
      latestByCaseId.set(rec.caseId, rec);
    }
  }

  let a = 0;
  let b = 0;
  let c = 0;
  let d = 0;
  let concomitantOnlyTargetCasesExcludedFromPs = 0;

  for (const rec of latestByCaseId.values()) {
    const psDrugs = rec.drugs.filter((dr) => dr.roleCode === 'PS');
    if (psDrugs.length === 0) continue; // Only eligible PS cases

    const hasTargetAsPs = psDrugs.some(
      (dr) => dr.activeIngredient.trim().toLowerCase() === targetNorm
    );
    const hasTargetAsNonPs =
      !hasTargetAsPs &&
      rec.drugs.some(
        (dr) =>
          dr.roleCode !== 'PS' && dr.activeIngredient.trim().toLowerCase() === targetNorm
      );

    if (hasTargetAsNonPs) {
      concomitantOnlyTargetCasesExcludedFromPs += 1;
    }

    const hasEvent = rec.reactions.some((rx) => eventSet.has(rx.trim().toLowerCase()));

    if (hasTargetAsPs) {
      if (hasEvent) a += 1;
      else b += 1;
    } else {
      if (hasEvent) c += 1;
      else d += 1;
    }
  }

  const distinctEligibleCases = a + b + c + d;
  return {
    targetIngredient: targetNorm,
    eventTerms: Array.from(eventSet),
    distinctEligibleCases,
    cells: { a, b, c, d },
    cohortsNonOverlapping: a + b + c + d === distinctEligibleCases,
    concomitantOnlyTargetCasesExcludedFromPs,
  };
}

/**
 * Deterministic PRR, ROR, Yates Chi-Square, and 95% Confidence Interval Calculator.
 *
 * Strictly adheres to pharmacovigilance statistical standards:
 * 1. Rejects invalid, negative, non-integer, or missing contingency counts (never clamps).
 * 2. Computes unrounded ROR = (a * d) / (b * c) and PRR = [a / (a + b)] / [c / (c + d)]
 *    with log-space 95% Confidence Intervals and Yates-corrected chi-square.
 * 3. Performs ALL threshold checks on unrounded statistics.
 * 4. NEVER applies genetic multipliers or produces a genetic composite score.
 */
export function calculatePrrDeterministic(cells: PrrContingencyCells): PrrCalculationOutput {
  const provenance = {
    methodology:
      'Independent population-level Reporting Odds Ratio (ROR) & Proportional Reporting Ratio (PRR) with log-space 95% confidence intervals, ' +
      'Yates-corrected Pearson chi-square (1 df), and unrounded dual-signal screening thresholds (ROR >= 2.0 & lower 95% CI > 1.0; PRR >= 2.0 & chi2 >= 4.0 & a >= 3). ' +
      'No genetic multipliers or composite risk scores are applied.',
    disclaimer: FAERS_POPULATION_DISCLAIMER,
  };

  const validated = validateContingencyCells(cells);
  if (!validated.valid) {
    return {
      contingency: { a: 0, b: 0, c: 0, d: 0, targetTotal: 0, comparatorTotal: 0, totalEvaluated: 0 },
      case_count_a: 0,
      ror: null,
      ror_lower_ci: null,
      ror_upper_ci: null,
      prr: null,
      prr_lower_ci: null,
      prr_upper_ci: null,
      chi_square: null,
      rawPrr: null,
      rawRor: null,
      rawRorLowerCi: null,
      rawChiSquare: null,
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
      pgx_multiplier: 1.0,
      prrFormatted: 'Invalid contingency counts',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: null,
      isEstimable: false,
      isValidInput: false,
      validationError: validated.error,
      evansSignal: false,
      moore2010Signal: false,
      signalStatus: 'invalid_input',
      explanation: `Rejected invalid contingency table: ${validated.error}`,
      provenance,
    };
  }

  const { a, b, c, d } = validated.cells;
  const targetTotal = a + b;
  const comparatorTotal = c + d;
  const totalEvaluated = targetTotal + comparatorTotal;

  const contingency = {
    a,
    b,
    c,
    d,
    targetTotal,
    comparatorTotal,
    totalEvaluated,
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
      rawPrr: null,
      rawRor: null,
      rawRorLowerCi: null,
      rawChiSquare: null,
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
      pgx_multiplier: 1.0,
      prrFormatted: 'Not estimable',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: null,
      isEstimable: false,
      isValidInput: true,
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

  // EDGE CASE 2: Zero comparator events (c = 0) -> PRR & ROR undefined (division by zero)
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
      rawPrr: null,
      rawRor: null,
      rawRorLowerCi: null,
      rawChiSquare: null,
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
      pgx_multiplier: 1.0,
      prrFormatted: 'Not estimable (comparator event rate is zero)',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: null,
      isEstimable: false,
      isValidInput: true,
      evansSignal: false,
      moore2010Signal: false,
      signalStatus: 'not_estimable',
      explanation: 'Comparator cohort reported zero events of this type. PRR and ROR are undefined.',
      provenance,
    };
  }

  // EDGE CASE 3: Zero target events (a = 0) with valid positive cohorts
  if (a === 0) {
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
      rawPrr: 0,
      rawRor: 0,
      rawRorLowerCi: null,
      rawChiSquare: null,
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
      pgx_multiplier: 1.0,
      prrFormatted: '0.00',
      prrLowerCi: null,
      prrUpperCi: null,
      chiSquare: null,
      reportingOddsRatio: 0,
      isEstimable: true,
      isValidInput: true,
      evansSignal: false,
      moore2010Signal: false,
      signalStatus: 'zero_events',
      explanation: 'Zero reports of the target event observed for this substance in the evaluated dataset.',
      provenance,
    };
  }

  // 1. PROPORTIONAL REPORTING RATIO (PRR)
  const targetRate = a / targetTotal;
  const comparatorRate = c / comparatorTotal;
  const rawPrr = targetRate / comparatorRate;
  const roundedPrr = Math.round(rawPrr * 100) / 100;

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

  // 2. REPORTING ODDS RATIO (ROR) — undefined if b === 0 or d === 0
  let rawRor: number | null = null;
  let roundedRor: number | null = null;
  let rawRorLowerCi: number | null = null;
  let rorLowerCi: number | null = null;
  let rorUpperCi: number | null = null;

  if (a > 0 && b > 0 && c > 0 && d > 0) {
    rawRor = (a * d) / (b * c);
    roundedRor = Math.round(rawRor * 100) / 100;
    const varianceLnRor = 1 / a + 1 / b + 1 / c + 1 / d;
    const seLnRor = Math.sqrt(varianceLnRor);
    rawRorLowerCi = Math.exp(Math.log(rawRor) - 1.96 * seLnRor);
    const upperRor = Math.exp(Math.log(rawRor) + 1.96 * seLnRor);
    rorLowerCi = Math.round(rawRorLowerCi * 100) / 100;
    rorUpperCi = Math.round(upperRor * 100) / 100;
  }

  // 3. YATES-CORRECTED CHI-SQUARE
  const N = totalEvaluated;
  const denomChi2 = targetTotal * comparatorTotal * (a + c) * (b + d);
  let rawChiSquare: number | null = null;
  let roundedChiSquare: number | null = null;

  if (denomChi2 > 0) {
    const diff = Math.max(0, Math.abs(a * d - b * c) - N / 2);
    rawChiSquare = (N * (diff * diff)) / denomChi2;
    roundedChiSquare = Math.round(rawChiSquare * 100) / 100;
  }

  // 4. DUAL-SIGNAL THRESHOLD LOGIC (STRICTLY UNROUNDED STATISTICS)
  const rorThresholdMet = rawRor !== null && rawRor >= 2.0;
  const rorCiThresholdMet = rawRorLowerCi !== null && rawRorLowerCi > 1.0;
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

  // Evans and Moore signals evaluated strictly on unrounded values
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
    rawPrr,
    rawRor,
    rawRorLowerCi,
    rawChiSquare,
    is_high_risk_signal: isHighRiskSignal,
    dual_signal_criteria_met: dualSignalCriteriaMet,
    composite_score: null,
    pgx_multiplier: 1.0,
    prrFormatted: roundedPrr.toFixed(2),
    prrLowerCi,
    prrUpperCi,
    chiSquare: roundedChiSquare,
    reportingOddsRatio: roundedRor,
    isEstimable: true,
    isValidInput: true,
    evansSignal,
    moore2010Signal,
    signalStatus,
    explanation: isHighRiskSignal
      ? `Meets statistical disproportionality screening criteria: ROR = ${roundedRor?.toFixed(2)} (95% CI: ${rorLowerCi?.toFixed(2)}-${rorUpperCi?.toFixed(2)}), PRR = ${roundedPrr.toFixed(2)}, χ² = ${roundedChiSquare?.toFixed(1)}, a = ${a}. Statistical surveillance signal only; not a clinical contraindication or incidence rate.`
      : moore2010Signal
        ? `Meets Moore et al. 2010 statistical threshold (a = ${a} >= 5, PRR = ${roundedPrr.toFixed(2)} >= 2.0, χ² = ${roundedChiSquare?.toFixed(1)} >= 4.0). Statistical surveillance signal only.`
        : evansSignal
          ? `Meets Evans 3-case statistical threshold (a = ${a} >= 3, PRR = ${roundedPrr.toFixed(2)} >= 2.0, χ² = ${roundedChiSquare?.toFixed(1)} >= 4.0). Statistical surveillance signal only.`
          : `Below disproportionality signal threshold (a = ${a}, PRR = ${roundedPrr.toFixed(2)}, ROR = ${roundedRor ?? 'N/A'}, χ² = ${roundedChiSquare ?? 'N/A'}).`,
    provenance,
  };
}
