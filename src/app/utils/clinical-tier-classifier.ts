/**
 * Shared Deterministic Medication Safety Classification Module
 *
 * Consumed identically by BOTH the free screening dashboard (App) and the
 * Physician Discussion Packet PDF (PdfExportService).
 *
 * Strictly separates formal regulatory/guideline contraindications from
 * high-priority patient-specific safety alerts and lower evidence tiers:
 *  - RED                  : Formal Contraindication — official FDA Section 4 / Boxed
 *                           Contraindication, absolute CPIC contraindication, contraindicated DDI,
 *                           or confirmed severe drug allergy.
 *  - HIGH_PRIORITY_ALERT  : Red HIGH-PRIORITY SAFETY ALERT — clinically significant patient-specific
 *                           convergence of verified drug-specific actionable PGx, confirmed prior
 *                           serious adverse reactions, relevant drug interactions/phenoconversion,
 *                           and/or serious pharmacovigilance signals (or direct re-exposure to a
 *                           confirmed prior serious ADR). NEVER misrepresents statistical
 *                           associations as formal contraindications and NEVER computes unsupported
 *                           individual risk probabilities.
 *  - ORANGE               : Actionable clinical finding or documented warning requiring clinician review.
 *  - YELLOW               : Statistical surveillance signal or informational PK/research association;
 *                           NEVER a contraindication.
 *  - GRAY                 : Missing, unsupported, uncertain, or conflicting information.
 *  - GREEN                : No supported conflict identified within screening coverage; NOT a guarantee of safety.
 *
 * Guardrails:
 *  - Multiple findings coexist independently per medication.
 *  - FAERS statistical signals alone NEVER trigger RED or HIGH_PRIORITY_ALERT.
 *  - Non-actionable informational PK associations (e.g., CPIC Level C) + FAERS NEVER trigger RED or HIGH_PRIORITY_ALERT.
 *  - An applicable RED Formal Contraindication is NEVER hidden or downgraded by a composite/heuristic score.
 *  - Independent clinical & pharmacokinetic research citations include explicit evidence limitations.
 *  - Deterministic rules govern all clinical classification; never instructs autonomous medication changes.
 */

import {
  ClinicalContextVariables,
  ClinicalResearchCitation,
  PhenoconversionAdvisory,
  evaluateDrugSpecificPgx,
  evaluatePhenoconversionAdvisories,
  getIndependentClinicalResearchCitations,
  normalizeDrugGenericKey,
  ResolvedGeneStatus,
} from './clinical-pgx-rules';
import {
  ClinicalEvidenceSummary,
  ClinicalEvidenceMedicationInput,
} from './clinical-evidence-summary';
import { ConfirmedAdverseReactionRecord } from '../models/health.models';
import { FAERS_POPULATION_DISCLAIMER } from './prr-math';

export type ClinicalEvidenceTier =
  | 'RED'
  | 'HIGH_PRIORITY_ALERT'
  | 'ORANGE'
  | 'YELLOW'
  | 'GRAY'
  | 'GREEN';

export type MedicationSafetyClassification =
  | 'FORMAL_CONTRAINDICATION'
  | 'HIGH_PRIORITY_SAFETY_ALERT'
  | 'ACTIONABLE_CLINICAL_WARNING'
  | 'SURVEILLANCE_OR_RESEARCH_SIGNAL'
  | 'DATA_GAP_OR_CONFLICT'
  | 'NO_SUPPORTED_CONFLICT';

export type ClinicalFindingEvidenceType =
  | 'FDA Labeling (Contraindication)'
  | 'FDA Labeling (Boxed Warning)'
  | 'FDA Labeling (Dosage Restriction / Warning)'
  | 'CPIC / FDA Pharmacogenomic Guideline'
  | 'Established Drug-Drug Interaction'
  | 'Phenoconversion Advisory'
  | 'Confirmed Prior Adverse Reaction History'
  | 'Converging Patient-Specific Safety Alert'
  | 'Statistical Pharmacovigilance Surveillance (FAERS)'
  | 'Research / Pharmacokinetic Association'
  | 'Data Gap / Conflicting Result'
  | 'Screening Coverage Control';

export interface ExplainableClinicalFinding {
  id: string;
  tier: ClinicalEvidenceTier;
  tierLabel: string;
  drugName: string;
  activeIngredient: string;
  relevantPatientInputs: string[];
  exactFinding: string;
  evidenceType: ClinicalFindingEvidenceType;
  mechanism: string;
  sourceAndVersion: string;
  limitations: string;
  clinicianQuestions: string[];
  independentResearchCitations?: ClinicalResearchCitation[];
}

export interface MedicationTierSummary {
  drugName: string;
  activeIngredient: string;
  highestTier: ClinicalEvidenceTier;
  safetyClassification: MedicationSafetyClassification;
  tierLabel: string;
  tierShortLabel: string;
  isContraindicated: boolean;
  isHighPrioritySafetyAlert: boolean;
  contributingAlertFactors: string[];
  confirmedAdverseReactions: ConfirmedAdverseReactionRecord[];
  independentResearchCitations: ClinicalResearchCitation[];
  findings: ExplainableClinicalFinding[];
  coexistingTierCounts: Record<ClinicalEvidenceTier, number>;
  notAGuaranteeOfSafetyNotice: string;
}

export interface ClinicalTierClassificationReport {
  medications: MedicationTierSummary[];
  allFindings: ExplainableClinicalFinding[];
  tierCounts: Record<ClinicalEvidenceTier, number>;
  medicationTierCounts: Record<ClinicalEvidenceTier, number>;
  highPriorityAlertCount: number;
  confirmedAdverseReactions: ConfirmedAdverseReactionRecord[];
  urgentSymptomNotice: string;
  extractedRecordReviewNotice: string;
  scopeAndLimitationsNotice: string;
}

export interface ClinicalTierClassifierInput {
  medications: ClinicalEvidenceMedicationInput[];
  evidenceSummary: ClinicalEvidenceSummary;
  resolvedGenes?: Record<string, ResolvedGeneStatus>;
  hasUploadedGeneticData?: boolean;
  clinicalContext?: ClinicalContextVariables;
  confirmedAdverseReactions?: ConfirmedAdverseReactionRecord[];
}

export const TIER_PRIORITY_ORDER: Record<ClinicalEvidenceTier, number> = {
  RED: 6,
  HIGH_PRIORITY_ALERT: 5,
  ORANGE: 4,
  YELLOW: 3,
  GRAY: 2,
  GREEN: 1,
};

export const TIER_TO_SAFETY_CLASSIFICATION: Record<
  ClinicalEvidenceTier,
  MedicationSafetyClassification
> = {
  RED: 'FORMAL_CONTRAINDICATION',
  HIGH_PRIORITY_ALERT: 'HIGH_PRIORITY_SAFETY_ALERT',
  ORANGE: 'ACTIONABLE_CLINICAL_WARNING',
  YELLOW: 'SURVEILLANCE_OR_RESEARCH_SIGNAL',
  GRAY: 'DATA_GAP_OR_CONFLICT',
  GREEN: 'NO_SUPPORTED_CONFLICT',
};

export const TIER_METADATA: Record<
  ClinicalEvidenceTier,
  {
    label: string;
    shortLabel: string;
    description: string;
  }
> = {
  RED: {
    label: 'RED · Formal Contraindication',
    shortLabel: 'Formal Contraindication',
    description:
      'Specifically applicable, authoritatively supported formal contraindication (FDA Section 4, Boxed Warning contraindication, absolute CPIC/FDA contraindicated drug-gene/DDI pair, or confirmed drug allergy).',
  },
  HIGH_PRIORITY_ALERT: {
    label: 'HIGH-PRIORITY SAFETY ALERT',
    shortLabel: 'High-Priority Safety Alert',
    description:
      'Red patient-specific safety alert triggered by clinically significant converging risk factors (verified drug-specific actionable PGx, confirmed prior serious adverse reaction history, relevant drug interactions/phenoconversion, and/or serious pharmacovigilance signals). NOT a formal FDA contraindication and does NOT calculate an unsupported individual risk probability.',
  },
  ORANGE: {
    label: 'ORANGE · Actionable Clinical Finding',
    shortLabel: 'Actionable Warning',
    description:
      'Actionable CPIC/FDA pharmacogenomic recommendation, official FDA labeling warning/dosage restriction, established DDI warning, confirmed prior adverse reaction, or supported phenoconversion advisory requiring clinician review.',
  },
  YELLOW: {
    label: 'YELLOW · Surveillance / Research Association',
    shortLabel: 'Surveillance / Research',
    description:
      'Statistical pharmacovigilance reporting signal (FAERS PRR/ROR) or informational pharmacokinetic/research association. NOT a contraindication, incidence rate, or individual probability of harm.',
  },
  GRAY: {
    label: 'GRAY · Missing, Uncertain, or Conflicting',
    shortLabel: 'Missing / Uncertain',
    description:
      'Relevant pharmacogene not tested, unsupported allele, copy-number ambiguity, conflicting laboratory reports, or unavailable live surveillance data. Affected actionable guidance is withheld pending verification.',
  },
  GREEN: {
    label: 'GREEN · No Supported Conflict Identified',
    shortLabel: 'No Conflict in Coverage',
    description:
      'No supported conflict identified within screening coverage. NOT a guarantee of medication safety — unscreened genes, clinical variables, and rare adverse effects remain possible.',
  },
};

export const URGENT_SYMPTOM_EVALUATION_NOTICE =
  'Do not start, stop, or adjust any prescribed medication on your own. If you experience urgent or severe symptoms (such as chest pain, difficulty breathing, severe rash/swelling, acute agitation/akathisia, suicidal thoughts, or severe bleeding), seek immediate in-person medical or emergency evaluation rather than relying on an automated tool.';

export const EXTRACTED_RECORD_REVIEW_NOTICE =
  'Any medications, doses, allergies, prior adverse reactions, or genetic genotypes extracted from uploaded files must be reviewed and confirmed against your original pharmacy bottles and laboratory reports before clinical discussion.';

export const SCOPE_AND_LIMITATIONS_NOTICE =
  'Prescription Screen organizes documented medication-safety evidence and structured questions for clinician review. Formal contraindications are strictly separated from patient-specific HIGH-PRIORITY SAFETY ALERTS and statistical FAERS signals; individual risk probabilities are never calculated. Independent clinical validation has not been completed; a "No Supported Conflict Identified" result is NOT a guarantee of safety.';

const PHARMACOLOGICAL_CLASS_MAP: Record<string, string> = {
  escitalopram: 'SSRI',
  citalopram: 'SSRI',
  fluoxetine: 'SSRI',
  sertraline: 'SSRI',
  paroxetine: 'SSRI',
  fluvoxamine: 'SSRI',
  venlafaxine: 'SNRI',
  desvenlafaxine: 'SNRI',
  duloxetine: 'SNRI',
  bupropion: 'NDRI',
  amitriptyline: 'TCA',
  nortriptyline: 'TCA',
  imipramine: 'TCA',
  clomipramine: 'TCA',
  simvastatin: 'Statin',
  atorvastatin: 'Statin',
  rosuvastatin: 'Statin',
  pravastatin: 'Statin',
  lovastatin: 'Statin',
  fluvastatin: 'Statin',
  pitavastatin: 'Statin',
  codeine: 'Opioid',
  tramadol: 'Opioid',
  oxycodone: 'Opioid',
  hydrocodone: 'Opioid',
  morphine: 'Opioid',
  warfarin: 'Anticoagulant',
  apixaban: 'Anticoagulant',
  rivaroxaban: 'Anticoagulant',
  dabigatran: 'Anticoagulant',
  clopidogrel: 'Antiplatelet',
  prasugrel: 'Antiplatelet',
  ticagrelor: 'Antiplatelet',
  ibuprofen: 'NSAID',
  naproxen: 'NSAID',
  celecoxib: 'NSAID',
  meloxicam: 'NSAID',
  diclofenac: 'NSAID',
  ketorolac: 'NSAID',
  omeprazole: 'PPI',
  esomeprazole: 'PPI',
  lansoprazole: 'PPI',
  pantoprazole: 'PPI',
};

function getDrugPharmacologicalClass(genericKey: string): string | null {
  return PHARMACOLOGICAL_CLASS_MAP[genericKey] ?? null;
}

function emptyTierCounts(): Record<ClinicalEvidenceTier, number> {
  return {
    RED: 0,
    HIGH_PRIORITY_ALERT: 0,
    ORANGE: 0,
    YELLOW: 0,
    GRAY: 0,
    GREEN: 0,
  };
}

function matchesMedicationName(
  targetName: string,
  targetGenericKey: string,
  candidateName: string,
  candidateGenericKey?: string
): boolean {
  const normTarget = targetGenericKey || normalizeDrugGenericKey(targetName);
  const normCand = candidateGenericKey || normalizeDrugGenericKey(candidateName);
  if (normTarget && normCand && normTarget === normCand) return true;
  const tLow = targetName.toLowerCase().trim();
  const cLow = candidateName.toLowerCase().trim();
  if (!tLow || !cLow) return false;
  return tLow === cLow || tLow.includes(cLow) || cLow.includes(tLow);
}

interface MatchedAdverseReaction {
  record: ConfirmedAdverseReactionRecord;
  matchType: 'exact_drug' | 'same_class';
}

function matchConfirmedAdverseReactions(
  drugName: string,
  genericKey: string,
  confirmedAdrs: ConfirmedAdverseReactionRecord[]
): MatchedAdverseReaction[] {
  const drugClass = getDrugPharmacologicalClass(genericKey);
  const matches: MatchedAdverseReaction[] = [];

  for (const adr of confirmedAdrs) {
    if (!adr || adr.confirmed !== true) continue;
    const suspectedGeneric = normalizeDrugGenericKey(adr.genericName || adr.drugName);

    if (matchesMedicationName(drugName, genericKey, adr.drugName, suspectedGeneric)) {
      matches.push({ record: adr, matchType: 'exact_drug' });
      continue;
    }

    const adrClass =
      adr.drugClass?.trim().toUpperCase() ||
      (suspectedGeneric ? getDrugPharmacologicalClass(suspectedGeneric)?.toUpperCase() : undefined) ||
      (/\bssri\b/i.test(adr.drugName) ? 'SSRI' : undefined) ||
      (/\bsnri\b/i.test(adr.drugName) ? 'SNRI' : undefined) ||
      (/\bstatin\b/i.test(adr.drugName) ? 'STATIN' : undefined) ||
      (/\bopioid\b/i.test(adr.drugName) ? 'OPIOID' : undefined) ||
      (/\bnsaid\b/i.test(adr.drugName) ? 'NSAID' : undefined);

    if (drugClass && adrClass && drugClass.toUpperCase() === adrClass) {
      matches.push({ record: adr, matchType: 'same_class' });
    }
  }

  return matches;
}

function dedupeResearchCitations(citations: ClinicalResearchCitation[]): ClinicalResearchCitation[] {
  const seen = new Set<string>();
  const out: ClinicalResearchCitation[] = [];
  for (const c of citations) {
    const key = (c?.pmidOrDoi || c?.citation || '').trim().toLowerCase();
    if (!c || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

/**
 * Deterministic clinical safety classifier shared identically between the dashboard and PDF.
 */
export function buildClinicalTierClassification(
  input: ClinicalTierClassifierInput
): ClinicalTierClassificationReport {
  const ev = input.evidenceSummary;
  const resolvedGenes = input.resolvedGenes ?? {};
  const hasDna = Boolean(input.hasUploadedGeneticData);

  // Use explicitly confirmed ADRs from input or evidenceSummary (unconfirmed items excluded, duplicates merged)
  const confirmedAdrs: ConfirmedAdverseReactionRecord[] = [];
  const seenAdrKeys = new Set<string>();
  for (const adr of input.confirmedAdverseReactions ?? ev.confirmedAdverseReactions ?? []) {
    if (!adr || adr.confirmed !== true || !adr.drugName?.trim()) continue;
    const drugKey = normalizeDrugGenericKey(adr.genericName || adr.drugName) || adr.drugName.toLowerCase().trim();
    const rxKey = (adr.reaction || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const dedupKey = `${drugKey}|${rxKey}|${adr.severity}`;
    if (seenAdrKeys.has(dedupKey)) continue;
    seenAdrKeys.add(dedupKey);
    confirmedAdrs.push(adr);
  }

  // Deduplicate medications by normalized generic key
  const uniqueMeds: Array<{ med: ClinicalEvidenceMedicationInput; genericKey: string }> = [];
  const seenKeys = new Set<string>();
  for (const med of input.medications || []) {
    const genericKey = normalizeDrugGenericKey(med.genericName || med.name);
    const dedupKey = genericKey || med.name.toLowerCase().trim();
    if (!dedupKey || seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    uniqueMeds.push({ med, genericKey });
  }

  // Evaluate supported phenoconversion advisories across the regimen (never mutates inherited genotype)
  const phenoconversionAdvisories: PhenoconversionAdvisory[] =
    uniqueMeds.length > 1
      ? evaluatePhenoconversionAdvisories(
          uniqueMeds.map((u) => ({ name: u.med.name, genericName: u.med.genericName })),
          resolvedGenes
        )
      : [];

  const allFindings: ExplainableClinicalFinding[] = [];
  const medicationSummaries: MedicationTierSummary[] = [];
  const globalTierCounts = emptyTierCounts();
  const medicationTierCounts = emptyTierCounts();

  const ctx = input.clinicalContext;
  const documentedAllergies: string[] = (ctx?.allergies ?? '')
    .split(/[,;\n]+/)
    .map((a: string) => a.trim().toLowerCase())
    .filter((a: string) => a.length > 0);

  for (const { med, genericKey } of uniqueMeds) {
    const drugName = med.name;
    const activeIngredient = genericKey || med.genericName || med.name;
    const findings: ExplainableClinicalFinding[] = [];
    const medCitations: ClinicalResearchCitation[] = [
      ...getIndependentClinicalResearchCitations(genericKey),
    ];

    const baseInputs: string[] = [
      `Medication: ${drugName}${med.dosage ? ` (${med.dosage})` : ''}${med.status ? ` [${med.status}]` : ''}`,
    ];
    if (med.indication) {
      baseInputs.push(`Documented indication: ${med.indication}`);
    }
    if (ctx?.patientAge !== undefined) {
      baseInputs.push(`Age: ${ctx.patientAge} years`);
    }
    if (ctx?.renalImpairment) {
      baseInputs.push('Documented renal impairment');
    }
    if (ctx?.hepaticImpairment) {
      baseInputs.push('Documented hepatic impairment');
    }

    // Track converging high-priority safety factors independently (distinct from Formal Contraindications)
    const alertFactorCategories = new Set<
      'verified_actionable_pgx' | 'confirmed_prior_serious_adr' | 'relevant_ddi_or_phenoconversion' | 'serious_pharmacovigilance_signal'
    >();
    const contributingAlertFactors: string[] = [];
    let hasDirectReexposureSeriousAdr = false;

    // 0. Confirmed documented allergy match -> RED Formal Contraindication
    const matchedAllergy = documentedAllergies.find(
      (allergy) =>
        allergy === activeIngredient.toLowerCase() ||
        drugName.toLowerCase().includes(allergy) ||
        (activeIngredient.length >= 4 && allergy.includes(activeIngredient.toLowerCase()))
    );
    if (matchedAllergy) {
      findings.push({
        id: `allergy-${genericKey}`,
        tier: 'RED',
        tierLabel: TIER_METADATA.RED.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [...baseInputs, `Documented allergy: ${matchedAllergy}`],
        exactFinding: `Documented patient allergy matches active ingredient (${activeIngredient}).`,
        evidenceType: 'FDA Labeling (Contraindication)',
        mechanism:
          'Prior hypersensitivity or allergic reaction to the active ingredient or closely related moiety creates risk of severe hypersensitivity or anaphylaxis upon re-exposure.',
        sourceAndVersion: `FDA Prescribing Information — Section 4 (Contraindications: Hypersensitivity) for ${drugName}`,
        limitations:
          'Relies on user-confirmed allergy history; cross-reactivity assessment and reaction severity require direct physician/pharmacist verification.',
        clinicianQuestions: [
          `My record lists an allergy to ${matchedAllergy}. Should ${drugName} be avoided and replaced with a non-cross-reactive alternative?`,
          'Can we verify the nature and severity of the prior allergic reaction in my chart?',
        ],
      });
    }

    // 1. Established Drug-Drug Interactions (RED for formal contraindication, ORANGE for warning/monitoring)
    for (const ddi of ev.establishedDrugInteractions) {
      const involvesDrug =
        matchesMedicationName(drugName, genericKey, ddi.drugA) ||
        matchesMedicationName(drugName, genericKey, ddi.drugB);
      if (!involvesDrug) continue;

      const partner = matchesMedicationName(drugName, genericKey, ddi.drugA) ? ddi.drugB : ddi.drugA;
      const tier: ClinicalEvidenceTier = ddi.classification === 'contraindication' ? 'RED' : 'ORANGE';
      if (ddi.classification !== 'contraindication') {
        alertFactorCategories.add('relevant_ddi_or_phenoconversion');
        contributingAlertFactors.push(
          `Relevant Drug Interaction: ${ddi.drugA} + ${ddi.drugB} (${ddi.title})`
        );
      }

      findings.push({
        id: `ddi-${ddi.id}-${genericKey}`,
        tier,
        tierLabel: TIER_METADATA[tier].label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [...baseInputs, `Co-prescribed medication: ${partner}`],
        exactFinding: `${ddi.classificationLabel}: ${ddi.title} (${ddi.drugA} + ${ddi.drugB}). ${ddi.clinicalConsequences}`,
        evidenceType: 'Established Drug-Drug Interaction',
        mechanism: ddi.mechanism,
        sourceAndVersion: ddi.evidenceCitation,
        limitations:
          'Clinical impact depends on actual concurrent dosing schedule, dose strength, organ function, and whether both prescriptions are currently active.',
        clinicianQuestions: [
          `Are ${ddi.drugA} and ${ddi.drugB} currently intended to be taken together, and does this interaction require changing one of them?`,
          ddi.recommendedAction
            ? `Clinical guidance notes: "${ddi.recommendedAction}" — how does this apply to my current regimen?`
            : `What monitoring or alternative regimen would you recommend for ${ddi.drugA} and ${ddi.drugB}?`,
        ],
      });
    }

    // 2. Actionable Pharmacogenomic Guidance (RED if formal contraindication, ORANGE if actionable)
    for (const pgx of ev.actionablePharmacogenomicGuidance) {
      if (!matchesMedicationName(drugName, genericKey, pgx.medicationName, pgx.genericKey)) continue;
      const isFormalContra =
        pgx.clinicalActionTier === 'contraindicated' || pgx.isAbsoluteContraindication;
      const tier: ClinicalEvidenceTier = isFormalContra ? 'RED' : 'ORANGE';

      if (pgx.independentResearchCitations && pgx.independentResearchCitations.length > 0) {
        medCitations.push(...pgx.independentResearchCitations);
      }

      if (!isFormalContra && pgx.isActionable && pgx.clinicalActionTier !== 'informational_pk_only') {
        alertFactorCategories.add('verified_actionable_pgx');
        contributingAlertFactors.push(
          `Verified Actionable PGx: ${pgx.gene} ${pgx.genotype || ''} (${pgx.phenotype}) affecting ${drugName}`
        );
      }

      findings.push({
        id: `pgx-actionable-${pgx.gene}-${genericKey}`,
        tier,
        tierLabel: TIER_METADATA[tier].label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [
          ...baseInputs,
          `Pharmacogene: ${pgx.gene} (${pgx.genotype || 'Genotype per report'} — ${pgx.phenotype})`,
        ],
        exactFinding: `${pgx.actionBadgeLabel}: ${pgx.clinicalImplications} ${pgx.prescribingGuidance}`,
        evidenceType: 'CPIC / FDA Pharmacogenomic Guideline',
        mechanism: pgx.mechanismSummary,
        sourceAndVersion: `${pgx.guidelineCitation} (${pgx.guidelineVersion}); ${pgx.fdaLabelReference}`,
        limitations:
          pgx.limitations ||
          'Applies only if the reported genotype came from a validated clinical pharmacogenomic assay. Non-genetic factors (dose, organ function, co-medications) must also be evaluated by the prescriber.',
        clinicianQuestions: [
          `My lab report lists ${pgx.gene} ${pgx.genotype || ''} (${pgx.phenotype}). Does this warrant a dose adjustment or alternative to ${drugName}?`,
          'Should my genetic result be verified with a clinical CLIA-certified laboratory report before making any therapy change?',
        ],
        independentResearchCitations: pgx.independentResearchCitations,
      });
    }

    // 2B. Informational Pharmacokinetic / Research PGx Associations (e.g., bupropion/CYP2B6, fluoxetine/CYP2D6) -> YELLOW
    //     NEVER counts as verified_actionable_pgx and NEVER escalates into HIGH_PRIORITY_ALERT or RED.
    if (hasDna) {
      const directEval = evaluateDrugSpecificPgx(drugName, med.genericName, resolvedGenes);
      if (directEval && directEval.clinicalActionTier === 'informational_pk_only') {
        if (directEval.independentResearchCitations && directEval.independentResearchCitations.length > 0) {
          medCitations.push(...directEval.independentResearchCitations);
        }
        findings.push({
          id: `pgx-info-${directEval.gene}-${genericKey}`,
          tier: 'YELLOW',
          tierLabel: TIER_METADATA.YELLOW.label,
          drugName,
          activeIngredient,
          relevantPatientInputs: [
            ...baseInputs,
            `Pharmacogene: ${directEval.gene} (${directEval.genotype || 'Genotype per report'} — ${directEval.phenotype})`,
          ],
          exactFinding: `Informational Pharmacokinetic Association (No Actionable Dosing Change): ${directEval.clinicalImplications} ${directEval.prescribingGuidance}`,
          evidenceType: 'Research / Pharmacokinetic Association',
          mechanism: directEval.mechanismSummary,
          sourceAndVersion: `${directEval.guidelineCitation} (${directEval.guidelineVersion}); ${directEval.fdaLabelReference}`,
          limitations:
            directEval.limitations ||
            'Pharmacokinetic variation alone does not establish an actionable prescribing guideline or contraindication. CPIC / FDA currently do not recommend genotype-guided dosing changes solely for this pair.',
          clinicianQuestions: [
            `My report shows ${directEval.gene} ${directEval.genotype || ''} (${directEval.phenotype}). Even though there is no formal genotype-based dosing rule for ${drugName}, should we monitor clinically for tolerability or response?`,
          ],
          independentResearchCitations: directEval.independentResearchCitations,
        });
      }
    }

    // 2C. Supported Phenoconversion Advisories (never mutates inherited genotype) -> ORANGE
    for (const advisory of phenoconversionAdvisories) {
      if (!matchesMedicationName(drugName, genericKey, advisory.substrateDrug)) continue;
      const mechanismLabel = advisory.mechanism.replace(/_/g, ' ');
      alertFactorCategories.add('relevant_ddi_or_phenoconversion');
      contributingAlertFactors.push(
        `Phenoconversion Advisory: ${advisory.perpetratorDrug} (${mechanismLabel} of ${advisory.enzyme})`
      );

      findings.push({
        id: `phenoconversion-${advisory.enzyme}-${normalizeDrugGenericKey(advisory.perpetratorDrug)}-${genericKey}`,
        tier: 'ORANGE',
        tierLabel: TIER_METADATA.ORANGE.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [
          ...baseInputs,
          `Co-prescribed enzyme modifier: ${advisory.perpetratorDrug} (${mechanismLabel} of ${advisory.enzyme})`,
          `Inherited ${advisory.enzyme}: ${advisory.inheritedPhenotype} (preserved unchanged)`,
        ],
        exactFinding: `${advisory.advisoryTitle}: ${advisory.explanation} ${advisory.clinicalGuidance}`,
        evidenceType: 'Phenoconversion Advisory',
        mechanism: `${advisory.perpetratorDrug} causes documented ${mechanismLabel} of ${advisory.enzyme}, altering functional clearance of ${drugName} without changing inherited germline genotype.`,
        sourceAndVersion: advisory.evidenceSource,
        limitations:
          'Phenoconversion is reversible upon discontinuing the modifier (accounting for washout half-life such as norfluoxetine) and depends on verified concurrent adherence and dose.',
        clinicianQuestions: [
          `Because ${advisory.perpetratorDrug} modifies ${advisory.enzyme} activity, could it affect how my body processes ${drugName} even if my inherited DNA test did not show poor metabolism?`,
          'If either medicine is adjusted or stopped, what monitoring or washout window should we plan?',
        ],
      });
    }

    // 2D. Confirmed Prior Adverse Reaction History (from uploaded medical records / verified clinical history)
    const matchedAdrs = matchConfirmedAdverseReactions(drugName, genericKey, confirmedAdrs);
    for (const { record: adr, matchType } of matchedAdrs) {
      const scopeLabel =
        matchType === 'exact_drug'
          ? `Same-Drug Prior Reaction (${adr.drugName})`
          : `Same-Class Prior Reaction (${adr.drugName}${adr.drugClass ? ` / ${adr.drugClass}` : ''})`;

      if (adr.severity === 'serious') {
        alertFactorCategories.add('confirmed_prior_serious_adr');
        contributingAlertFactors.push(
          `Confirmed Prior Serious Adverse Reaction (${scopeLabel}): ${adr.reaction}`
        );
        if (matchType === 'exact_drug') {
          hasDirectReexposureSeriousAdr = true;
        }
      }

      findings.push({
        id: `adr-${adr.id}-${genericKey}`,
        tier: 'ORANGE',
        tierLabel: TIER_METADATA.ORANGE.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [
          ...baseInputs,
          `Confirmed medical-record history (${scopeLabel}): ${adr.reaction}`,
          ...(adr.sourceDocumentName ? [`Source record: ${adr.sourceDocumentName}`] : []),
          ...(adr.dateDocumented ? [`Recorded date: ${adr.dateDocumented}`] : []),
        ],
        exactFinding: `Confirmed Prior ${adr.severity === 'serious' ? 'Serious' : 'Documented'} Adverse Reaction (${scopeLabel}): ${adr.reaction}.${adr.exactSupportingText ? ` Chart note excerpt: "${adr.exactSupportingText}"` : ''}`,
        evidenceType: 'Confirmed Prior Adverse Reaction History',
        mechanism:
          matchType === 'exact_drug'
            ? `Documented prior adverse reaction directly attributed to ${adr.drugName} indicates potential recurrence risk upon re-exposure.`
            : `Documented prior adverse reaction to ${adr.drugName} within the same pharmacological class (${getDrugPharmacologicalClass(genericKey) || adr.drugClass || 'shared class'}) warrants heightened clinician evaluation for class-related intolerance or cross-reactivity.`,
        sourceAndVersion: adr.sourceDocumentName
          ? `Patient-Confirmed Medical Record (${adr.sourceDocumentName})`
          : 'Patient-Confirmed Clinical Adverse Reaction History',
        limitations:
          'Historical adverse reaction records depend on clinical chart attribution, concomitant therapies, and dosing context at the time of the event. A documented prior reaction does not automatically constitute a formal FDA contraindication and does not calculate a numeric recurrence probability.',
        clinicianQuestions: [
          `My medical records document a prior ${adr.severity} reaction (${adr.reaction}) linked to ${adr.drugName}. How does this history affect prescribing or monitoring ${drugName}?`,
          'Should we consider an alternative pharmacological class, slower titration, or closer early symptom follow-up?',
        ],
      });
    }

    // 3. Official FDA Labeling Warnings -> ORANGE (general/conditional label warnings require clinician applicability check;
    //    patient-specifically applicable formal contraindications are classified as RED above).
    for (const warn of ev.fdaLabelingWarnings) {
      if (!matchesMedicationName(drugName, genericKey, warn.medicationName, warn.genericKey)) continue;
      const isFdaContra = warn.warningType === 'FDA Contraindication';
      const tier: ClinicalEvidenceTier = 'ORANGE';
      const evidenceType: ClinicalFindingEvidenceType = isFdaContra
        ? 'FDA Labeling (Contraindication)'
        : warn.warningType === 'FDA Boxed Warning'
          ? 'FDA Labeling (Boxed Warning)'
          : 'FDA Labeling (Dosage Restriction / Warning)';
      findings.push({
        id: `fda-${warn.warningType.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${genericKey}-${findings.length}`,
        tier,
        tierLabel: TIER_METADATA[tier].label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [...baseInputs],
        exactFinding: `${warn.warningType}${warn.sectionReference ? ` (${warn.sectionReference})` : ''}: ${warn.summary}`,
        evidenceType,
        mechanism:
          'Official FDA-approved prescribing information safety warning derived from clinical trials, pharmacological class data, and post-marketing safety evaluations.',
        sourceAndVersion: `${warn.sourceCitation}${warn.labelRevision && !warn.sourceCitation.includes(warn.labelRevision) ? ` (${warn.labelRevision})` : ''}`,
        limitations:
          'Labeling warnings apply across defined patient populations or dose ceilings (e.g., age groups, maximum daily doses, or concomitant inhibitors); verify applicability to your exact dose and indication with your clinician.',
        clinicianQuestions: [
          `How does the ${warn.warningType} for ${drugName} apply to my current dose (${med.dosage || 'as prescribed'}) and clinical history?`,
          'What specific symptoms or laboratory checks should we monitor while taking this medication?',
        ],
      });
    }

    // 4. Statistical Pharmacovigilance Signals (ALWAYS YELLOW — NEVER a Formal Contraindication alone)
    for (const sig of ev.statisticalPharmacovigilanceSignals) {
      if (!matchesMedicationName(drugName, genericKey, sig.medicationName, sig.genericKey)) continue;
      const table = sig.disclosure.contingencyTable;
      const countsText = table
        ? `2x2 counts: a=${table.a}, b=${table.b}, c=${table.c}, d=${table.d}`
        : `Case count a=${sig.caseCountA}`;

      // Track as a supporting pharmacovigilance factor ONLY (cannot trigger HIGH_PRIORITY_ALERT without a patient-specific clinical factor)
      if (
        sig.prr >= 2.0 &&
        sig.caseCountA >= 3 &&
        (sig.chiSquare === null || sig.chiSquare >= 4.0)
      ) {
        alertFactorCategories.add('serious_pharmacovigilance_signal');
        contributingAlertFactors.push(
          `Serious Pharmacovigilance Signal (${sig.provenanceLabel}): PRR ${sig.prr.toFixed(2)}x (a=${sig.caseCountA}; population disproportionality only)`
        );
      }

      findings.push({
        id: `faers-${sig.dataProvenance}-${genericKey}`,
        tier: 'YELLOW',
        tierLabel: TIER_METADATA.YELLOW.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [...baseInputs, `Surveillance source: ${sig.provenanceLabel}`],
        exactFinding: `Statistical Pharmacovigilance Signal (${sig.provenanceLabel}): PRR ${sig.prr.toFixed(2)}x${sig.ror !== null ? `, ROR ${sig.ror.toFixed(2)}x` : ''}${sig.chiSquare !== null ? `, Yates chi-square ${sig.chiSquare.toFixed(1)}` : ''} (${countsText}). Statistical reporting signal only — NOT a clinical contraindication.`,
        evidenceType: 'Statistical Pharmacovigilance Surveillance (FAERS)',
        mechanism:
          'No causal mechanism is established by spontaneous reporting disproportionality alone. Signals reflect reporting frequency relative to all other drugs in the surveillance database.',
        sourceAndVersion: `${sig.provenanceLabel} | Period: ${sig.disclosure.dataPeriod} | Event terms: ${sig.disclosure.adverseEventDefinition}`,
        limitations: `${FAERS_POPULATION_DISCLAIMER} Suspect criteria: ${sig.disclosure.suspectDrugCriteria}.`,
        clinicianQuestions: [
          `FDA post-marketing surveillance lists a statistical reporting signal for ${drugName}. How should we weigh this population-level signal against the documented benefits and official FDA labeling for my treatment?`,
          'Are there specific early warning symptoms (such as restlessness, mood changes, or unusual side effects) I should report promptly?',
        ],
      });
    }

    // 4B. Red HIGH-PRIORITY SAFETY ALERT (Strictly separated from Formal Contraindications!)
    // Triggers ONLY when:
    //  (a) >= 2 distinct verified risk factor categories converge AND at least 1 is a patient-specific
    //      clinical factor (verified actionable PGx, confirmed prior serious ADR, or relevant DDI/phenoconversion), OR
    //  (b) A confirmed prior serious adverse reaction directly matches the exact active drug (re-exposure alert).
    // NEVER triggers from FAERS alone, and NEVER triggers from non-actionable Level C PK associations + FAERS.
    const hasPatientSpecificAlertFactor =
      alertFactorCategories.has('verified_actionable_pgx') ||
      alertFactorCategories.has('confirmed_prior_serious_adr') ||
      alertFactorCategories.has('relevant_ddi_or_phenoconversion');

    const qualifiesForHighPriorityAlert =
      hasDirectReexposureSeriousAdr ||
      (hasPatientSpecificAlertFactor && alertFactorCategories.size >= 2);

    const uniqueCitations = dedupeResearchCitations(medCitations);

    if (qualifiesForHighPriorityAlert) {
      const factorSummary = contributingAlertFactors.join(' + ');
      findings.push({
        id: `high-priority-alert-${genericKey}`,
        tier: 'HIGH_PRIORITY_ALERT',
        tierLabel: TIER_METADATA.HIGH_PRIORITY_ALERT.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [...baseInputs, ...contributingAlertFactors],
        exactFinding: `HIGH-PRIORITY SAFETY ALERT (Patient-Specific Converging Risks — Not a Formal Contraindication): ${drugName} combines ${contributingAlertFactors.length} verified safety factors (${factorSummary}). Prompt prescriber review is strongly recommended before initiating, continuing, or escalating therapy.`,
        evidenceType: 'Converging Patient-Specific Safety Alert',
        mechanism:
          'Multiple independent lines of patient-specific clinical evidence (verified actionable pharmacogenomics, confirmed prior serious adverse reaction history, established drug interactions/phenoconversion, and/or serious post-marketing pharmacovigilance signals) converge on this medication. Each contributing evidence source is presented transparently below without merging statistical surveillance into a contraindication or estimating an unsupported individual probability.',
        sourceAndVersion:
          'Prescription Screen Deterministic Multi-Factor Safety Classifier (CPIC/FDA PGx + Confirmed Medical-Record ADR History + Curated DDI/Phenoconversion + Disclosed Pharmacovigilance Signals)',
        limitations:
          'This HIGH-PRIORITY SAFETY ALERT is NOT a formal FDA Section 4 contraindication and does NOT calculate an individual risk probability. Statistical FAERS signals reflect voluntary population reporting only; clinical decisions require individualized physician or pharmacist evaluation.',
        clinicianQuestions: [
          `Because ${drugName} triggered a HIGH-PRIORITY SAFETY ALERT across multiple converging factors (${contributingAlertFactors.slice(0, 2).join('; ')}), should we consider an alternative therapy, lower starting dose, or structured early monitoring?`,
          'How should we weigh my verified pharmacogenomic/clinical history against the expected therapeutic benefit before making any medication change?',
        ],
        independentResearchCitations: uniqueCitations.length > 0 ? uniqueCitations : undefined,
      });
    }

    // 5. Unknown, Untested, Conflicting, or Unavailable Data -> GRAY
    for (const gap of ev.unknownOrInsufficientInformation) {
      const appliesToMed =
        gap.medicationName === 'All Active Medications' ||
        matchesMedicationName(drugName, genericKey, gap.medicationName);
      if (!appliesToMed) continue;

      findings.push({
        id: `gap-${gap.reasonType}-${gap.gene || 'general'}-${genericKey}`,
        tier: 'GRAY',
        tierLabel: TIER_METADATA.GRAY.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: [
          ...baseInputs,
          gap.gene
            ? `Pharmacogene status: ${gap.gene} (${gap.reasonType.replace(/_/g, ' ')})`
            : `Data gap: ${gap.reasonType.replace(/_/g, ' ')}`,
        ],
        exactFinding: `${gap.title}: ${gap.detail}`,
        evidenceType: 'Data Gap / Conflicting Result',
        mechanism:
          'Actionable genetic or surveillance interpretation cannot be established when required molecular results are missing, conflicting, ambiguous (e.g., unphased/CNV-ambiguous), or external API data are unavailable.',
        sourceAndVersion: 'CPIC / ClinPGx / PharmVar Verification Standard & openFDA Availability Policy',
        limitations:
          'Missing or conflicting data must NOT be treated as normal metabolism or absence of risk. Affected actionable recommendations are withheld pending verification.',
        clinicianQuestions: [
          gap.recommendedAction,
          gap.gene
            ? `Would clinical pharmacogenomic testing or verification of ${gap.gene} be helpful before adjusting ${drugName}?`
            : `Are there any missing laboratory values or records we should confirm before reviewing ${drugName}?`,
        ],
      });
    }

    // 6. Verified Normal Control / No Supported Conflict in Coverage -> GREEN (ONLY when zero higher/GRAY findings exist)
    const normalPgxControl = ev.normalPharmacogenomicControls.find(
      (n) =>
        n.clinicalActionTier === 'standard_use' &&
        matchesMedicationName(drugName, genericKey, n.medicationName, n.genericKey)
    );

    if (findings.length === 0) {
      findings.push({
        id: `green-control-${genericKey}`,
        tier: 'GREEN',
        tierLabel: TIER_METADATA.GREEN.label,
        drugName,
        activeIngredient,
        relevantPatientInputs: normalPgxControl
          ? [
              ...baseInputs,
              `Verified normal control: ${normalPgxControl.gene} ${normalPgxControl.genotype || ''} (${normalPgxControl.phenotype})`,
            ]
          : [...baseInputs],
        exactFinding: normalPgxControl
          ? `No supported conflict identified within screening coverage. Verified ${normalPgxControl.gene} (${normalPgxControl.genotype || normalPgxControl.phenotype}) supports standard FDA label-recommended dosing. NOT a guarantee of safety.`
          : 'No supported conflict identified within current screening coverage (checked against curated DDI rules, verified PGx rules, confirmed ADR history, and available FDA labeling/FAERS data). NOT a guarantee of safety.',
        evidenceType: 'Screening Coverage Control',
        mechanism: normalPgxControl
          ? normalPgxControl.mechanismSummary
          : 'No established interaction, contraindication, or actionable PGx conflict was matched within current rule coverage.',
        sourceAndVersion: normalPgxControl
          ? `${normalPgxControl.guidelineCitation} (${normalPgxControl.guidelineVersion})`
          : 'Prescription Screen Deterministic Evidence Screening Rules (Versioned CPIC/ClinPGx & FDA SPL Coverage)',
        limitations:
          'NOT a guarantee of safety. Unscreened genes, non-genetic patient factors (organ function, allergies, pregnancy, diet, OTC supplements), and rare or idiosyncratic adverse reactions are not ruled out.',
        clinicianQuestions: [
          `Are there any non-genetic factors (kidney/liver function, other OTC products, or dose considerations) we should still review for ${drugName}?`,
        ],
      });
    }

    // Defensive per-medication deduplication before sorting & counting (guarantees zero duplicate cards in Dashboard & PDF)
    const dedupedFindings: ExplainableClinicalFinding[] = [];
    const seenFindingKeys = new Set<string>();
    for (const f of findings) {
      const normalizedText = f.exactFinding
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .slice(0, 140);
      const dedupKey =
        f.evidenceType === 'FDA Labeling (Boxed Warning)'
          ? `${f.tier}|FDA Labeling (Boxed Warning)`
          : f.evidenceType === 'Statistical Pharmacovigilance Surveillance (FAERS)'
            ? `${f.tier}|FAERS`
            : `${f.tier}|${f.evidenceType}|${normalizedText}`;
      if (seenFindingKeys.has(dedupKey)) continue;
      seenFindingKeys.add(dedupKey);
      dedupedFindings.push(f);
    }

    // Sort findings strictly RED > HIGH_PRIORITY_ALERT > ORANGE > YELLOW > GRAY > GREEN
    dedupedFindings.sort((a, b) => TIER_PRIORITY_ORDER[b.tier] - TIER_PRIORITY_ORDER[a.tier]);

    const coexisting = emptyTierCounts();
    for (const f of dedupedFindings) {
      coexisting[f.tier] += 1;
      globalTierCounts[f.tier] += 1;
      allFindings.push(f);
    }

    // Highest tier is strictly the maximum tier across all coexisting findings — RED can NEVER be hidden
    const highestTier: ClinicalEvidenceTier =
      coexisting.RED > 0
        ? 'RED'
        : coexisting.HIGH_PRIORITY_ALERT > 0
          ? 'HIGH_PRIORITY_ALERT'
          : coexisting.ORANGE > 0
            ? 'ORANGE'
            : coexisting.YELLOW > 0
              ? 'YELLOW'
              : coexisting.GRAY > 0
                ? 'GRAY'
                : 'GREEN';

    medicationTierCounts[highestTier] += 1;

    medicationSummaries.push({
      drugName,
      activeIngredient,
      highestTier,
      safetyClassification: TIER_TO_SAFETY_CLASSIFICATION[highestTier],
      tierLabel: TIER_METADATA[highestTier].label,
      tierShortLabel: TIER_METADATA[highestTier].shortLabel,
      isContraindicated: highestTier === 'RED',
      isHighPrioritySafetyAlert: coexisting.HIGH_PRIORITY_ALERT > 0,
      contributingAlertFactors,
      confirmedAdverseReactions: matchedAdrs.map((m) => m.record),
      independentResearchCitations: uniqueCitations,
      findings: dedupedFindings,
      coexistingTierCounts: coexisting,
      notAGuaranteeOfSafetyNotice:
        highestTier === 'GREEN'
          ? 'No supported conflict identified within screening coverage — NOT a guarantee of safety.'
          : highestTier === 'HIGH_PRIORITY_ALERT'
            ? 'Patient-specific HIGH-PRIORITY SAFETY ALERT — NOT a formal FDA contraindication and does NOT calculate an individual risk probability. Review all contributing evidence with a licensed clinician.'
            : 'Review all coexisting evidence categories independently with a licensed physician or clinical pharmacist.',
    });
  }

  // Sort medications strictly RED > HIGH_PRIORITY_ALERT > ORANGE > YELLOW > GRAY > GREEN
  medicationSummaries.sort(
    (a, b) => TIER_PRIORITY_ORDER[b.highestTier] - TIER_PRIORITY_ORDER[a.highestTier]
  );

  return {
    medications: medicationSummaries,
    allFindings,
    tierCounts: globalTierCounts,
    medicationTierCounts,
    highPriorityAlertCount: medicationTierCounts.HIGH_PRIORITY_ALERT,
    confirmedAdverseReactions: confirmedAdrs,
    urgentSymptomNotice: URGENT_SYMPTOM_EVALUATION_NOTICE,
    extractedRecordReviewNotice: EXTRACTED_RECORD_REVIEW_NOTICE,
    scopeAndLimitationsNotice: SCOPE_AND_LIMITATIONS_NOTICE,
  };
}

export interface UnifiedDetailedSafetyFindingCard {
  id: string;
  tier: ClinicalEvidenceTier;
  tierLabel: string;
  tierShortLabel: string;
  safetyClassification: MedicationSafetyClassification;
  drugName: string;
  activeIngredient: string;
  evidenceType: ClinicalFindingEvidenceType;
  exactFinding: string;
  relevantPatientInputs: string[];
  mechanism: string;
  sourceAndVersion: string;
  limitations: string;
  clinicianQuestions: string[];
  contributingAlertFactors: string[];
  independentResearchCitations: ClinicalResearchCitation[];
  isContraindicated: boolean;
  isHighPrioritySafetyAlert: boolean;
  medicationHighestTier: ClinicalEvidenceTier;
  coexistingMedicationFindingCount: number;
}

export interface UnifiedMedicationSafetyCard {
  id: string;
  drugName: string;
  activeIngredient: string;
  highestTier: ClinicalEvidenceTier;
  tierLabel: string;
  tierShortLabel: string;
  safetyClassification: MedicationSafetyClassification;
  isContraindicated: boolean;
  isHighPrioritySafetyAlert: boolean;
  coexistingTierCounts: Record<ClinicalEvidenceTier, number>;
  contributingAlertFactors: string[];
  findings: UnifiedDetailedSafetyFindingCard[];
  clinicianQuestions: string[];
  independentResearchCitations: ClinicalResearchCitation[];
}

export interface UnifiedDetailedSafetyFindingsView {
  /** Flat canonical list of all flagged findings (strictly ordered by tier) */
  cards: UnifiedDetailedSafetyFindingCard[];
  /** Consolidated 1-card-per-flagged-medication view for Detailed Safety Findings (zero repeated medication cards) */
  medicationGroups: UnifiedMedicationSafetyCard[];
  greenControlMedications: MedicationTierSummary[];
  tierCounts: Record<ClinicalEvidenceTier, number>;
  medicationTierCounts: Record<ClinicalEvidenceTier, number>;
  totalFlaggedFindings: number;
  criticalAndHighPriorityCount: number;
  actionableWarningCount: number;
  surveillanceCount: number;
  missingOrConflictingCount: number;
  greenControlCount: number;
  hasRedOrHighPriority: boolean;
}

/**
 * Derives the Detailed Safety Findings cards and summary counts directly from the
 * canonical 6-tier ClinicalTierClassificationReport so that:
 *   1. Evidence-Based Medication Safety Classification,
 *   2. Detailed Safety Findings (grouped cleanly 1 card per flagged medication), and
 *   3. The Physician Discussion Packet PDF
 * share identical counts, severity tiers, badges, and underlying evidence with zero drift
 * and zero repeated medication cards.
 */
export function buildUnifiedDetailedSafetyFindings(
  report: ClinicalTierClassificationReport
): UnifiedDetailedSafetyFindingsView {
  const medByKey = new Map<string, MedicationTierSummary>();
  for (const med of report.medications) {
    medByKey.set(med.drugName.toLowerCase().trim(), med);
  }

  const cards: UnifiedDetailedSafetyFindingCard[] = [];
  const medicationGroups: UnifiedMedicationSafetyCard[] = [];

  for (const med of report.medications) {
    const medCards: UnifiedDetailedSafetyFindingCard[] = [];
    const seenQuestions = new Set<string>();
    const dedupedQuestions: string[] = [];
    const combinedCitations: ClinicalResearchCitation[] = [
      ...(med.independentResearchCitations ?? []),
    ];

    for (const f of med.findings) {
      if (f.tier === 'GREEN') continue;

      const findingCitations = f.independentResearchCitations ?? [];
      if (findingCitations.length > 0) {
        combinedCitations.push(...findingCitations);
      }

      for (const q of f.clinicianQuestions || []) {
        const key = q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (!key || seenQuestions.has(key)) continue;
        seenQuestions.add(key);
        dedupedQuestions.push(q);
      }

      const card: UnifiedDetailedSafetyFindingCard = {
        id: f.id,
        tier: f.tier,
        tierLabel: f.tierLabel,
        tierShortLabel: TIER_METADATA[f.tier].shortLabel,
        safetyClassification: TIER_TO_SAFETY_CLASSIFICATION[f.tier],
        drugName: f.drugName,
        activeIngredient: f.activeIngredient,
        evidenceType: f.evidenceType,
        exactFinding: f.exactFinding,
        relevantPatientInputs: f.relevantPatientInputs,
        mechanism: f.mechanism,
        sourceAndVersion: f.sourceAndVersion,
        limitations: f.limitations,
        clinicianQuestions: f.clinicianQuestions,
        contributingAlertFactors:
          f.tier === 'HIGH_PRIORITY_ALERT' ? med.contributingAlertFactors : [],
        independentResearchCitations: findingCitations,
        isContraindicated: f.tier === 'RED',
        isHighPrioritySafetyAlert: f.tier === 'HIGH_PRIORITY_ALERT',
        medicationHighestTier: med.highestTier,
        coexistingMedicationFindingCount: med.findings.length,
      };
      cards.push(card);
      medCards.push(card);
    }

    if (medCards.length > 0) {
      medCards.sort((a, b) => TIER_PRIORITY_ORDER[b.tier] - TIER_PRIORITY_ORDER[a.tier]);
      const slug = (med.activeIngredient || med.drugName)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      medicationGroups.push({
        id: `med-group-${slug || medicationGroups.length}`,
        drugName: med.drugName,
        activeIngredient: med.activeIngredient,
        highestTier: med.highestTier,
        tierLabel: med.tierLabel,
        tierShortLabel: med.tierShortLabel,
        safetyClassification: med.safetyClassification,
        isContraindicated: med.isContraindicated,
        isHighPrioritySafetyAlert: med.isHighPrioritySafetyAlert,
        coexistingTierCounts: { ...med.coexistingTierCounts },
        contributingAlertFactors: Array.from(new Set(med.contributingAlertFactors || [])),
        findings: medCards,
        clinicianQuestions: dedupedQuestions,
        independentResearchCitations: dedupeResearchCitations(combinedCitations),
      });
    }
  }

  // Strictly order cards RED > HIGH_PRIORITY_ALERT > ORANGE > YELLOW > GRAY
  cards.sort((a, b) => {
    const tierDiff = TIER_PRIORITY_ORDER[b.tier] - TIER_PRIORITY_ORDER[a.tier];
    if (tierDiff !== 0) return tierDiff;
    const medA = medByKey.get(a.drugName.toLowerCase().trim());
    const medB = medByKey.get(b.drugName.toLowerCase().trim());
    const medTierDiff =
      (medB ? TIER_PRIORITY_ORDER[medB.highestTier] : 0) -
      (medA ? TIER_PRIORITY_ORDER[medA.highestTier] : 0);
    if (medTierDiff !== 0) return medTierDiff;
    return a.drugName.localeCompare(b.drugName);
  });

  // Strictly order medication groups RED > HIGH_PRIORITY_ALERT > ORANGE > YELLOW > GRAY
  medicationGroups.sort((a, b) => {
    const tierDiff = TIER_PRIORITY_ORDER[b.highestTier] - TIER_PRIORITY_ORDER[a.highestTier];
    if (tierDiff !== 0) return tierDiff;
    return a.drugName.localeCompare(b.drugName);
  });

  const greenControlMedications = report.medications.filter((m) => m.highestTier === 'GREEN');
  const tc = report.tierCounts;
  const totalFlaggedFindings =
    tc.RED + tc.HIGH_PRIORITY_ALERT + tc.ORANGE + tc.YELLOW + tc.GRAY;
  const criticalAndHighPriorityCount = tc.RED + tc.HIGH_PRIORITY_ALERT;

  return {
    cards,
    medicationGroups,
    greenControlMedications,
    tierCounts: { ...tc },
    medicationTierCounts: { ...report.medicationTierCounts },
    totalFlaggedFindings,
    criticalAndHighPriorityCount,
    actionableWarningCount: tc.ORANGE,
    surveillanceCount: tc.YELLOW,
    missingOrConflictingCount: tc.GRAY,
    greenControlCount: tc.GREEN,
    hasRedOrHighPriority: criticalAndHighPriorityCount > 0,
  };
}

