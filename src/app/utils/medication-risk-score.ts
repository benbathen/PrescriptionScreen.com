export type MedicationRiskTier =
  | 'Low Risk'
  | 'Moderate Risk'
  | 'Elevated Risk'
  | 'High Risk'
  | 'Critical Risk';

export interface MedicationRiskFactor {
  category: 'fda_surveillance' | 'fda_boxed_warning' | 'drug_interaction' | 'genetic_metabolism' | 'allergy';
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
  interactionSeverities?: string[];
  allergySeverities?: string[];
}

/**
 * Computes a transparent, deterministic 1–10 prescribing risk score for a medication.
 * Scale: 1 = Lowest Risk, 10 = Highest Risk.
 * Strictly excludes pharmacogenomic factors when no patient genetic data is present.
 */
export function calculateMedicationRiskScore(input: RiskScoreInput): MedicationRiskAssessment {
  let rawScore = 1; // Baseline score for any prescription medication
  const factors: MedicationRiskFactor[] = [];

  // 1. FDA Adverse Side-Effect Disproportionality (PRR vs 1.0x baseline average)
  const prr = typeof input.prrValue === 'number' && Number.isFinite(input.prrValue) ? input.prrValue : null;
  if (prr !== null && prr >= 15.0) {
    rawScore += 6;
    factors.push({
      category: 'fda_surveillance',
      label: `Very High Adverse Side-Effect Rate (${prr.toFixed(1)}x baseline)`,
      points: 6,
      detail: `Serious side effects are reported roughly ${prr.toFixed(1)}x more often than the baseline average of all other prescription drugs.`,
    });
  } else if (prr !== null && prr >= 8.0) {
    rawScore += 5;
    factors.push({
      category: 'fda_surveillance',
      label: `High Adverse Side-Effect Rate (${prr.toFixed(1)}x baseline)`,
      points: 5,
      detail: `Serious side effects are reported roughly ${prr.toFixed(1)}x more often than the baseline average across prescription drugs.`,
    });
  } else if (prr !== null && prr >= 4.0) {
    rawScore += 4;
    factors.push({
      category: 'fda_surveillance',
      label: `Elevated Adverse Side-Effect Rate (${prr.toFixed(1)}x baseline)`,
      points: 4,
      detail: `Serious side effects are reported roughly ${prr.toFixed(1)}x more often than the baseline average across prescription drugs.`,
    });
  } else if ((prr !== null && prr >= 2.0) || input.hasHighPrr) {
    rawScore += 3;
    const rateLabel = prr !== null ? `${prr.toFixed(1)}x baseline` : '≥ 2.0x baseline';
    factors.push({
      category: 'fda_surveillance',
      label: `Above-Average Adverse Side-Effect Rate (${rateLabel})`,
      points: 3,
      detail: `Exceeds the FDA pharmacovigilance threshold (2.0x baseline average) for disproportionate serious side-effect reporting.`,
    });
  } else if (prr !== null && prr >= 1.5) {
    rawScore += 1;
    factors.push({
      category: 'fda_surveillance',
      label: `Mildly Elevated Reporting Rate (${prr.toFixed(1)}x baseline)`,
      points: 1,
      detail: `Slightly above the 1.0x baseline average in FDA adverse event records, below the 2.0x red-flag threshold.`,
    });
  }

  // 2. Official FDA Boxed Warning
  if (input.hasBoxedWarning) {
    rawScore += 1;
    factors.push({
      category: 'fda_boxed_warning',
      label: 'Official FDA Boxed Warning',
      points: 1,
      detail: 'The FDA prescribing label carries a Boxed Warning highlighting serious clinical precautions.',
    });
  }

  // 3. Drug-Drug Interactions involving this medication
  const severities = (input.interactionSeverities || []).map((s) => (s || '').toLowerCase());
  const significantDDIs = severities.filter(
    (s) => s.includes('contraindicated') || s.includes('major') || s.includes('severe') || s.includes('moderate')
  );
  if (significantDDIs.length > 0) {
    let ddiPoints = 0;
    let highestLabel = 'Moderate Drug Interaction';
    if (significantDDIs.some((s) => s.includes('contraindicated'))) {
      ddiPoints = 5;
      highestLabel = 'Contraindicated Drug Interaction';
    } else if (significantDDIs.some((s) => s.includes('major') || s.includes('severe'))) {
      ddiPoints = 3;
      highestLabel = 'Major Drug Interaction';
    } else {
      ddiPoints = 2;
      highestLabel = 'Moderate Drug Interaction';
    }

    if (significantDDIs.length >= 2) {
      ddiPoints = Math.min(6, ddiPoints + 1);
    }

    rawScore += ddiPoints;
    factors.push({
      category: 'drug_interaction',
      label:
        significantDDIs.length > 1
          ? `${highestLabel} (${significantDDIs.length} active interactions)`
          : highestLabel,
      points: ddiPoints,
      detail: 'Interacts with one or more other medications in the current regimen, increasing combined side-effect risk.',
    });
  }

  // 4. Pharmacogenomic / CYP450 Metabolizer Conflict (ONLY when genetic data exists)
  const useGenetic = Boolean(input.hasMetabolizerDefect && input.hasGeneticData !== false);
  if (useGenetic) {
    const phenoLower = (input.phenotype || '').toLowerCase();
    const geneText = (input.gene || 'CYP').trim();
    const isSevereGenetic =
      geneText.includes('/') ||
      geneText.toUpperCase().includes('DPYD') ||
      geneText.toUpperCase().includes('TPMT') ||
      phenoLower.includes('poor') ||
      phenoLower.includes('ultrarapid') ||
      phenoLower.includes('deficient') ||
      phenoLower.includes('no-function') ||
      phenoLower.includes('no function');

    const pgxPoints = isSevereGenetic ? 4 : 3;
    rawScore += pgxPoints;
    factors.push({
      category: 'genetic_metabolism',
      label: `${geneText} ${input.phenotype || 'Altered Metabolizer'}`,
      points: pgxPoints,
      detail: `Documented genetic test indicates altered ${geneText} processing for ${input.medicationName || 'this medication'}.`,
    });
  }

  // 5. Documented Allergy Conflict
  const allergySevs = (input.allergySeverities || []).map((s) => (s || '').toLowerCase());
  if (allergySevs.length > 0) {
    const isSevereAllergy = allergySevs.some(
      (s) => s.includes('severe') || s.includes('anaphyl') || s.includes('life') || s.includes('critical')
    );
    const allergyPoints = isSevereAllergy ? 6 : 3;
    rawScore += allergyPoints;
    factors.push({
      category: 'allergy',
      label: isSevereAllergy ? 'Severe Drug Allergy Match' : 'Documented Allergy Precaution',
      points: allergyPoints,
      detail: 'Matches a documented patient allergy or cross-reactive drug class.',
    });
  }

  const score = Math.max(1, Math.min(10, Math.round(rawScore)));
  const { tier, tone, summary } = classifyRiskTier(score, factors);

  return {
    score,
    tier,
    summary,
    factors,
    tone,
  };
}

export function classifyRiskTier(
  score: number,
  factors: MedicationRiskFactor[] = []
): { tier: MedicationRiskTier; tone: 'emerald' | 'sky' | 'amber' | 'red' | 'crimson'; summary: string } {
  if (score >= 9) {
    return {
      tier: 'Critical Risk',
      tone: 'crimson',
      summary: 'Multiple major or severe safety factors detected; prompt physician review advised.',
    };
  }
  if (score >= 7) {
    return {
      tier: 'High Risk',
      tone: 'red',
      summary: 'Strong adverse-event or conflict signal detected; discuss alternatives or close monitoring with your prescriber.',
    };
  }
  if (score >= 5) {
    return {
      tier: 'Elevated Risk',
      tone: 'amber',
      summary: 'Elevated safety considerations found; review risk-benefit profile and symptom monitoring with your doctor.',
    };
  }
  if (score >= 3) {
    return {
      tier: 'Moderate Risk',
      tone: 'amber',
      summary: 'Moderate precaution or safety warning noted; confirm monitoring plan with your doctor or pharmacist.',
    };
  }
  return {
    tier: 'Low Risk',
    tone: 'emerald',
    summary:
      factors.length > 0
        ? 'Standard baseline risk with minor labeling precautions; continue taking as prescribed.'
        : 'No elevated adverse-event rate or conflict signals matched in our screening databases.',
  };
}

export type FlagSeverityVisual = 'high_red' | 'warning_amber' | 'none';

/**
 * Returns true when a flagged medication should display an orangish-yellow (amber) caution warning
 * instead of a high-risk red marker:
 *  - its prescribing risk score is strictly less than 7 (i.e. Low, Moderate, or Elevated Risk — NOT High/Critical Risk).
 * High-risk red styling is reserved strictly for High Risk (7–8/10) and Critical Risk (9–10/10).
 */
export function isWarningOnlyFlag(
  score: number,
  _hasBlockedMetabolicPathway: boolean = false
): boolean {
  return score < 7;
}

/**
 * Resolves the visual marker severity for any medication card, chip, table row, or PDF callout.
 */
export function getFlagSeverityVisual(
  isFlagged: boolean,
  score: number,
  hasBlockedMetabolicPathway: boolean
): FlagSeverityVisual {
  if (!isFlagged) return 'none';
  return isWarningOnlyFlag(score, hasBlockedMetabolicPathway) ? 'warning_amber' : 'high_red';
}
