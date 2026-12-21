/**
 * Drug-Drug Contraindication & Clinical Interaction Models
 *
 * Implements clinical pharmacotherapy classification:
 * - Category X: Strictly Contraindicated / Life-Threatening Collision (Avoid combination)
 * - Category D: Major Clinical Interaction (Avoid or use specific alternative / close monitoring)
 * - Category C: Moderate Clinical Interaction (Monitor therapy & adjust dose)
 * - Category B: Minor / Minimal Clinical Significance
 *
 * Grounded in FDA Boxed Warnings, CPIC Guidelines, and Pharmacovigilance Evidence.
 */

export type InteractionSeverity = 'contraindicated' | 'major' | 'moderate' | 'minor';

/**
 * Distinguishes true FDA/clinical absolute contraindications from
 * warnings & precautions or routine monitoring advisories.
 */
export type ClinicalInteractionClassification =
  | 'contraindication'
  | 'warning_precaution'
  | 'monitoring_advised';

export type InteractionMechanism =
  | 'pharmacodynamic_antagonism'
  | 'pharmacodynamic_synergism'
  | 'pharmacokinetic_cyp_inhibition'
  | 'pharmacokinetic_cyp_induction'
  | 'pharmacokinetic_transporter'
  | 'chelation_absorption'
  | 'renal_clearance_competition'
  | 'additive_qt_prolongation'
  | 'additive_hyperkalemia'
  | 'additive_bleeding_risk'
  | 'additive_cns_depression'
  | 'additive_serotonergic_toxicity'
  | 'additive_nephrotoxicity';

export interface DrugInteractionRule {
  id: string;
  drug1: string; // Generic normalized identifier
  drug2: string; // Generic normalized identifier
  drug1Display: string;
  drug2Display: string;
  drug1BrandExamples: string[];
  drug2BrandExamples: string[];
  severity: InteractionSeverity;
  severityLabel: string;
  clinicalClassification?: ClinicalInteractionClassification;
  title: string;
  mechanismCategory: InteractionMechanism;
  mechanismDescription: string;
  clinicalConsequences: string;
  recommendedAction: string;
  evidenceSource: string;
  fdaBoxedWarningPresent: boolean;
  affectedOrganSystem: string;
}

export interface DetectedPairwiseInteraction {
  drugA: string;
  drugB: string;
  drugADisplay: string;
  drugBDisplay: string;
  rule: DrugInteractionRule;
  timestamp: string;
}

export interface CumulativeOrganSystemBurden {
  organSystem: string;
  riskName: string;
  severity: 'critical' | 'high' | 'moderate' | 'low';
  contributingDrugs: string[];
  description: string;
  recommendation: string;
}

export interface MultiDrugScreeningReport {
  evaluatedMedications: {
    name: string;
    genericName: string;
    therapeuticClass: string;
  }[];
  totalPairsEvaluated: number;
  contraindicatedPairsCount: number;
  majorPairsCount: number;
  moderatePairsCount: number;
  overallRegimenSafetyStatus:
    | 'CRITICAL_CONTRAINDICATION_DETECTED'
    | 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION'
    | 'MODERATE_INTERACTIONS_MONITOR'
    | 'FAVORABLE_COMPATIBILITY';
  detectedInteractions: DetectedPairwiseInteraction[];
  cumulativeBurdens: CumulativeOrganSystemBurden[];
  generatedAt: string;
  clinicalGovernanceNotice: string;
}

export type FdaLabelWarningCategory =
  | 'boxed_warning'
  | 'contraindication'
  | 'dosage_restriction'
  | 'warning_precaution'
  | 'drug_interaction'
  | 'safety_communication';

export interface StructuredFdaLabelWarning {
  category: FdaLabelWarningCategory;
  categoryLabel: string;
  summary: string;
  sectionReference: string;
  authoritativeLabel: string;
  labelRevision: string;
}

export interface PanPharmacopeiaDrugSummary {
  id: string;
  name: string;
  genericName: string;
  brandNames: string[];
  therapeuticClass:
    | 'cardiovascular'
    | 'anticoagulant_antiplatelet'
    | 'endocrine_metabolic'
    | 'antimicrobial'
    | 'analgesic_antiinflammatory'
    | 'gastrointestinal'
    | 'neurologic'
    | 'psychiatric'
    | 'respiratory'
    | 'oncology_immunosuppressive';
  classDisplayName: string;
  atcCode: string;
  commonIndications: string[];
  /** Present ONLY when the drug carries an actual FDA Boxed Warning in DailyMed / SPL prescribing information. */
  boxedWarningSummary?: string;
  /** Structured FDA label warnings separated by authoritative regulatory category, section, and label revision. */
  fdaLabelWarnings?: StructuredFdaLabelWarning[];
  authoritativeLabelSource?: string;
  labelRevision?: string;
  primaryClearancePathway: string;
  cypEnzymesInvolved: string[];
  transportersInvolved: string[];
  keyAdverseReactionsSummary: string[];
}
