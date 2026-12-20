export type MedicationRiskTier =
  | 'Low Risk'
  | 'Moderate Risk'
  | 'Elevated Risk'
  | 'High Risk'
  | 'Critical Risk';

export type EvidenceCategoryTag =
  | 'established_ddi'
  | 'actionable_pgx'
  | 'fda_labeling_warning'
  | 'statistical_pharmacovigilance'
  | 'documented_allergy';

export interface MedicationRiskFactor {
  category: 'fda_surveillance' | 'fda_boxed_warning' | 'drug_interaction' | 'genetic_metabolism' | 'allergy';
  evidenceCategory: EvidenceCategoryTag;
  label: string;
  points: number;
  detail: string;
}

export interface MedicationRiskAssessment {
  /** Integer prescribing risk score from 1 (lowest risk) to 10 (highest risk) */
  score: number;
  tier: MedicationRiskTier;
  summary: string;
  factors: MedicationRiskFactor[];
  /** Visual styling helpers (Tailwind tokens) */
  tone: 'emerald' | 'sky' | 'amber' | 'red' | 'crimson';
  /** True when the ONLY elevated factor is a statistical FAERS reporting signal (never a clinical contraindication) */
  isStatisticalSignalOnly: boolean;
  /**
   * True when the patient has a blocked or reduced-function metabolic pathway for this drug
   * AND the same drug carries a disproportionately high ADR reporting rate (PRR >= 2.0 / high PRR).
   * Medications meeting both criteria are outlined in red and marked Contraindicated.
   */
  isDualMetabolicAdrContraindicated: boolean;
}

export interface RiskScoreInput {
  medicationName: string;
  prrValue?: number | null;
  hasHighPrr?: boolean;
  hasBoxedWarning?: boolean;
  hasMetabolizerDefect?: boolean;
  hasGeneticData?: boolean;
  gene?: string;
  phenotype?: string;
  pgxActionTier?:
    | 'contraindicated'
    | 'avoid_or_alternative'
    | 'dose_adjustment_or_alternative'
    | 'caution_monitor'
    | 'standard_use'
    | 'untested'
    | 'conflicting_results';
  interactionSeverities?: string[];
  allergySeverities?: string[];
}

/**
 * Returns true when a pharmacogenomic phenotype indicates a blocked or reduced-function
 * metabolic or hepatic uptake pathway (Poor/Intermediate Metabolizer, Poor/Decreased Function).
 * Explicitly excludes Normal, Ultrarapid, Rapid, Increased, Untested, and Conflicting phenotypes.
 */
export function isBlockedOrReducedMetabolicPhenotype(phenotype?: string | null): boolean {
  const p = (phenotype || '').toLowerCase().trim();
  if (!p) return false;
  if (
    p.includes('normal') ||
    p.includes('extensive') ||
    p.includes('ultrarapid') ||
    p.includes('ultra-rapid') ||
    p.includes('rapid') ||
    p.includes('increased') ||
    p.includes('not tested') ||
    p.includes('untested') ||
    p.includes('indeterminate') ||
    p.includes('conflicting')
  ) {
    return false;
  }
  return (
    p.includes('poor') ||
    p.includes('intermediate') ||
    p.includes('reduced') ||
    p.includes('decreased') ||
    p.includes('deficient') ||
    p.includes('deficiency') ||
    p.includes('no function') ||
    p.includes('no-function') ||
    p.includes('loss of function') ||
    p.includes('non-functional') ||
    p.includes('impaired') ||
    p.includes('blocked') ||
    p.includes('null') ||
    p === 'pm' ||
    p === 'im'
  );
}

/**
 * Computes a transparent, clinically validated 1–10 summary score for a medication
 * while strictly separating clinical evidence categories:
 *
 * CRITICAL CLINICAL GUARDRAILS:
 * - A statistical FAERS pharmacovigilance signal (PRR/ROR) ALONE is capped at +2 points
 *   (maximum total score 3/10 Moderate Risk, amber/warning-only) so a reporting disproportionality
 *   signal can NEVER alone create High Risk (7+), Critical Risk (9+), or a clinical contraindication.
 * - When a patient has BOTH a blocked/reduced metabolic pathway for a specific drug AND a
 *   disproportionately high ADR rate (PRR >= 2.0) for that same drug, the medication is flagged
 *   as Dual-Risk Contraindicated (score >= 7/10, red outline, Contraindicated badge).
 */
export function calculateMedicationRiskScore(input: RiskScoreInput): MedicationRiskAssessment {
  let rawScore = 1; // Baseline score for any prescription medication
  const factors: MedicationRiskFactor[] = [];

  // 1. Statistical Pharmacovigilance Signal (FAERS PRR/ROR — strictly capped at +2 points)
  const prr = typeof input.prrValue === 'number' && Number.isFinite(input.prrValue) ? input.prrValue : null;
  const hasDisproportionateAdr = (prr !== null && prr >= 2.0) || Boolean(input.hasHighPrr);
  if (hasDisproportionateAdr) {
    const rateLabel = prr !== null ? `PRR ${prr.toFixed(1)}` : 'PRR >= 2.0';
    rawScore += 2;
    factors.push({
      category: 'fda_surveillance',
      evidenceCategory: 'statistical_pharmacovigilance',
      label: `FAERS Statistical Reporting Signal (${rateLabel})`,
      points: 2,
      detail:
        'Voluntary FDA FAERS reporting disproportionality signal only (not an incidence rate, does not adjust for prescription volume, and does not alone establish a contraindication).',
    });
  } else if (prr !== null && prr >= 1.5) {
    rawScore += 1;
    factors.push({
      category: 'fda_surveillance',
      evidenceCategory: 'statistical_pharmacovigilance',
      label: `Mild FAERS Reporting Elevation (PRR ${prr.toFixed(1)})`,
      points: 1,
      detail:
        'Slightly above 1.0 in voluntary FAERS reporting proportion; below standard signal threshold and not an individual clinical risk rate.',
    });
  }

  // 2. Official FDA Labeling Boxed Warning
  if (input.hasBoxedWarning) {
    rawScore += 1;
    factors.push({
      category: 'fda_boxed_warning',
      evidenceCategory: 'fda_labeling_warning',
      label: 'Official FDA Boxed Warning',
      points: 1,
      detail: 'The official FDA prescribing information carries a Boxed Warning highlighting important clinical precautions.',
    });
  }

  // 3. Established Drug-Drug Interactions
  const severities = (input.interactionSeverities || []).map((s) => (s || '').toLowerCase());
  const significantDDIs = severities.filter(
    (s) => s.includes('contraindicated') || s.includes('major') || s.includes('severe') || s.includes('moderate')
  );
  if (significantDDIs.length > 0) {
    let ddiPoints = 0;
    let highestLabel = 'Moderate Drug Interaction';
    if (significantDDIs.some((s) => s.includes('contraindicated'))) {
      ddiPoints = 6;
      highestLabel = 'Established Contraindicated Drug Interaction';
    } else if (significantDDIs.some((s) => s.includes('major') || s.includes('severe'))) {
      ddiPoints = 4;
      highestLabel = 'Major Drug Interaction (Warning & Precaution)';
    } else {
      ddiPoints = 2;
      highestLabel = 'Moderate Drug Interaction (Monitoring Advised)';
    }

    if (significantDDIs.length >= 2) {
      ddiPoints = Math.min(7, ddiPoints + 1);
    }

    rawScore += ddiPoints;
    factors.push({
      category: 'drug_interaction',
      evidenceCategory: 'established_ddi',
      label:
        significantDDIs.length > 1
          ? `${highestLabel} (${significantDDIs.length} active interactions)`
          : highestLabel,
      points: ddiPoints,
      detail: 'Established drug-drug interaction identified in the current medication regimen per FDA prescribing information.',
    });
  }

  // 4. Actionable Pharmacogenomic Guidance (ONLY when verified genetic data exists)
  const useGenetic = Boolean(input.hasMetabolizerDefect && input.hasGeneticData !== false);
  const hasBlockedOrReducedPathway =
    useGenetic && (input.phenotype ? isBlockedOrReducedMetabolicPhenotype(input.phenotype) : true);

  if (useGenetic) {
    const phenoLower = (input.phenotype || '').toLowerCase();
    const geneText = (input.gene || 'PGx').trim();
    const isTransporter = geneText.toUpperCase().includes('SLCO1B1') || geneText.toUpperCase().includes('OATP1B1');

    let pgxPoints = 4;
    if (input.pgxActionTier === 'contraindicated') {
      pgxPoints = 7;
    } else if (input.pgxActionTier === 'avoid_or_alternative') {
      pgxPoints = 5;
    } else if (input.pgxActionTier === 'dose_adjustment_or_alternative') {
      pgxPoints = 4;
    } else if (input.pgxActionTier === 'caution_monitor') {
      pgxPoints = 2;
    } else {
      const isSevereGenetic =
        geneText.toUpperCase().includes('DPYD') ||
        geneText.toUpperCase().includes('TPMT') ||
        phenoLower.includes('poor') ||
        phenoLower.includes('ultrarapid') ||
        phenoLower.includes('deficient') ||
        phenoLower.includes('no-function') ||
        phenoLower.includes('no function');
      pgxPoints = isSevereGenetic ? 5 : 3;
    }

    rawScore += pgxPoints;
    factors.push({
      category: 'genetic_metabolism',
      evidenceCategory: 'actionable_pgx',
      label: `${geneText} ${input.phenotype || (isTransporter ? 'Altered Transporter Function' : 'Altered Metabolizer')}`,
      points: pgxPoints,
      detail: isTransporter
        ? `Documented genetic test indicates altered ${geneText} (OATP1B1) hepatic uptake transporter function for ${input.medicationName || 'this medication'}.`
        : `Documented genetic test indicates actionable ${geneText} pharmacogenomic guidance for ${input.medicationName || 'this medication'}.`,
    });
  }

  // 5. Documented Allergy Conflict
  const allergySevs = (input.allergySeverities || []).map((s) => (s || '').toLowerCase());
  if (allergySevs.length > 0) {
    const isSevereAllergy = allergySevs.some(
      (s) => s.includes('severe') || s.includes('anaphyl') || s.includes('life') || s.includes('critical')
    );
    const allergyPoints = isSevereAllergy ? 7 : 4;
    rawScore += allergyPoints;
    factors.push({
      category: 'allergy',
      evidenceCategory: 'documented_allergy',
      label: isSevereAllergy ? 'Severe Drug Allergy Match' : 'Documented Allergy Precaution',
      points: allergyPoints,
      detail: 'Matches a documented patient allergy or cross-reactive drug class.',
    });
  }

  // Compound Rule: Blocked/Reduced metabolic pathway + Disproportionately high ADR rate => Contraindicated (Red, >= 7/10)
  const isDualMetabolicAdrContraindicated = Boolean(hasBlockedOrReducedPathway && hasDisproportionateAdr);
  if (isDualMetabolicAdrContraindicated && rawScore < 7) {
    rawScore = 7;
  }

  const hasEstablishedClinicalFactor = factors.some(
    (f) => f.evidenceCategory !== 'statistical_pharmacovigilance'
  );
  const isStatisticalSignalOnly =
    factors.length > 0 && !hasEstablishedClinicalFactor;

  // Hard guardrail: Statistical signal alone can NEVER exceed 4/10 (Moderate Risk / amber)
  const boundedScore = isStatisticalSignalOnly
    ? Math.min(4, Math.max(1, Math.round(rawScore)))
    : Math.max(1, Math.min(10, Math.round(rawScore)));

  const { tier, tone, summary } = classifyRiskTier(
    boundedScore,
    factors,
    isStatisticalSignalOnly,
    isDualMetabolicAdrContraindicated
  );

  return {
    score: boundedScore,
    tier,
    summary,
    factors,
    tone,
    isStatisticalSignalOnly,
    isDualMetabolicAdrContraindicated,
  };
}

export function classifyRiskTier(
  score: number,
  factors: MedicationRiskFactor[] = [],
  isStatisticalSignalOnly: boolean = false,
  isDualMetabolicAdrContraindicated: boolean = false
): { tier: MedicationRiskTier; tone: 'emerald' | 'sky' | 'amber' | 'red' | 'crimson'; summary: string } {
  if (isStatisticalSignalOnly) {
    return {
      tier: score >= 3 ? 'Moderate Risk' : 'Low Risk',
      tone: 'amber',
      summary:
        'Statistical FAERS reporting signal noted (not an incidence rate or clinical contraindication); review alongside clinical history and FDA labeling.',
    };
  }
  if (score >= 9) {
    return {
      tier: 'Critical Risk',
      tone: 'crimson',
      summary: 'High-priority clinical contraindication or multiple established safety factors detected; prompt physician or pharmacist review advised.',
    };
  }
  if (score >= 7 || isDualMetabolicAdrContraindicated) {
    return {
      tier: 'High Risk',
      tone: 'red',
      summary: isDualMetabolicAdrContraindicated
        ? 'Contraindicated: blocked or reduced metabolic pathway combined with a disproportionately high adverse drug reaction signal; review alternatives with your prescriber.'
        : 'Established clinical pharmacogenomic, allergy, or interaction conflict detected; discuss alternatives or dose guidance with your prescriber.',
    };
  }
  if (score >= 5) {
    return {
      tier: 'Elevated Risk',
      tone: 'amber',
      summary: 'Actionable clinical precaution or major warning identified; review dosing, monitoring, or alternatives with your physician or pharmacist.',
    };
  }
  if (score >= 3) {
    return {
      tier: 'Moderate Risk',
      tone: 'amber',
      summary: 'Moderate precaution, labeling warning, or surveillance signal noted; confirm monitoring plan with your doctor or pharmacist.',
    };
  }
  return {
    tier: 'Low Risk',
    tone: 'emerald',
    summary:
      factors.length > 0
        ? 'Standard baseline risk with minor labeling precautions; continue taking as prescribed.'
        : 'No established drug-drug interaction or actionable pharmacogenomic conflicts matched in our screening databases.',
  };
}

export type FlagSeverityVisual = 'high_red' | 'warning_amber' | 'none';

export function isWarningOnlyFlag(
  score: number,
  _hasBlockedMetabolicPathway: boolean = false,
  isDualMetabolicAdrContraindicated: boolean = false
): boolean {
  if (isDualMetabolicAdrContraindicated) return false;
  return score < 7;
}

export function getFlagSeverityVisual(
  isFlagged: boolean,
  score: number,
  hasBlockedMetabolicPathway: boolean,
  isDualMetabolicAdrContraindicated: boolean = false
): FlagSeverityVisual {
  if (!isFlagged) return 'none';
  return isWarningOnlyFlag(score, hasBlockedMetabolicPathway, isDualMetabolicAdrContraindicated)
    ? 'warning_amber'
    : 'high_red';
}
