/**
 * Clinical Contraindication Detail & Decision Support Models
 *
 * Provides comprehensive data structures for deep-dive clinical evaluation of
 * contraindicated medications (Gene-Drug, Drug-Drug Category X/D, and High PRR Signals).
 *
 * Standardized to CPIC (Level A/B), PharmGKB (Level 1A/1B), and FDA Boxed Warnings.
 */

export interface PhysicianAlternativeOption {
  id: string;
  name: string;
  genericName: string;
  brandName: string;
  therapeuticClass: string;
  preferenceLevel: 'preferred' | 'viable_alternative' | 'monitored_alternative';
  preferenceBadge: string;
  pharmacologicalRationale: string;
  cpicEvidenceLevel: 'Level A' | 'Level B' | 'Standard of Care' | 'Guideline Supported';
  dosageGuideline: string;
  safetyProfile: string;
  clinicalMonitoringRequirements: string[];
  isSuggestedSubstitution: boolean;
}

export interface ClinicalEvidenceCpicPharmGkb {
  cpicLevel: 'Level A' | 'Level B' | 'Level C' | 'N/A (Clinical DDI)';
  cpicLevelDescription: string;
  cpicGuidelineTitle: string;
  cpicGuidelineUrl?: string;
  pharmGkbLevel: 'Level 1A' | 'Level 1B' | 'Level 2A' | 'Level 2B' | 'N/A';
  pharmGkbLevelDescription: string;
  pharmGkbAnnotationId: string;
  primaryBiomarker: string;
  patientGenotypeObserved?: string;
  patientPhenotypeObserved?: string;
  clinicalConsequence: string;
  guidelineCitation: string;
  fdaBoxedWarningExcerpt?: string;
  accAhaOrClinicalConsensus?: string;
  faersPrrSignal?: {
    prrValue: number;
    chiSquare?: number;
    benchmarkStudy: string;
    signalInterpretation: string;
  };
}

export interface InteractionMechanismDetail {
  title: string;
  type:
    | 'pharmacokinetic_cyp'
    | 'pharmacodynamic_synergism'
    | 'transporter_inhibition'
    | 'dual_metabolic_accumulation'
    | 'additive_organ_toxicity';
  typeDisplay: string;
  summary: string;
  enzymesInvolved: string[];
  transportersInvolved: string[];
  stepByStepCascade: string[];
  affectedOrganSystems: string[];
  secondaryRiskFactors: string;
}

export interface ComprehensiveContraindicationDetail {
  id: string;
  medicationName: string;
  genericName: string;
  brandName: string;
  therapeuticClass: string;
  category:
    | 'gene_drug_metabolism'
    | 'drug_drug_collision'
    | 'high_prr_surveillance'
    | 'dual_contraindication';
  severity:
    | 'critical_dual_contraindication'
    | 'contraindicated_category_x'
    | 'major_category_d'
    | 'metabolic_contraindication';
  severityBadge: string;
  collidingDrug?: string;
  collidingDrugBrand?: string;
  headline: string;
  clinicalSummary: string;
  interactionMechanism: InteractionMechanismDetail;
  clinicalEvidence: ClinicalEvidenceCpicPharmGkb;
  physicianAlternatives: PhysicianAlternativeOption[];
  suggestedActionForPhysician: string;
  monitoringProtocol: string[];
  ehrDocumentationTemplate: string;
}
