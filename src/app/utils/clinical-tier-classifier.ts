/**
 * Shared Deterministic 5-Tier Clinical Evidence Classification Module
 *
 * Consumed identically by BOTH the free screening dashboard (App) and the
 * Physician Discussion Packet PDF (PdfExportService).
 *
 * Five strictly separated, explainable evidence tiers:
 *  - RED    : Established contraindication, specifically applicable & authoritatively supported.
 *  - ORANGE : Actionable clinical finding or documented warning requiring clinician review.
 *  - YELLOW : Statistical surveillance signal or research/PK association; NEVER a contraindication.
 *  - GRAY   : Missing, unsupported, uncertain, or conflicting information.
 *  - GREEN  : No supported conflict identified within screening coverage; NOT a guarantee of safety.
 *
 * Guardrails:
 *  - Multiple findings coexist independently per medication.
 *  - Unrelated evidence (e.g., reduced metabolism + FAERS PRR) is NEVER combined into a contraindication.
 *  - An applicable RED contraindication is NEVER hidden or downgraded by a composite/heuristic score.
 *  - Deterministic rules govern all clinical classification; never instructs autonomous medication changes.
 */

import {
  ClinicalContextVariables,
  PhenoconversionAdvisory,
  evaluateDrugSpecificPgx,
  evaluatePhenoconversionAdvisories,
  normalizeDrugGenericKey,
  ResolvedGeneStatus,
} from './clinical-pgx-rules';
import {
  ClinicalEvidenceSummary,
  ClinicalEvidenceMedicationInput,
} from './clinical-evidence-summary';
import { FAERS_POPULATION_DISCLAIMER } from './prr-math';

export type ClinicalEvidenceTier = 'RED' | 'ORANGE' | 'YELLOW' | 'GRAY' | 'GREEN';

export type ClinicalFindingEvidenceType =
  | 'FDA Labeling (Contraindication)'
  | 'FDA Labeling (Boxed Warning)'
  | 'FDA Labeling (Dosage Restriction / Warning)'
  | 'CPIC / FDA Pharmacogenomic Guideline'
  | 'Established Drug-Drug Interaction'
  | 'Phenoconversion Advisory'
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
}

export interface MedicationTierSummary {
  drugName: string;
  activeIngredient: string;
  highestTier: ClinicalEvidenceTier;
  tierLabel: string;
  tierShortLabel: string;
  isContraindicated: boolean;
  findings: ExplainableClinicalFinding[];
  coexistingTierCounts: Record<ClinicalEvidenceTier, number>;
  notAGuaranteeOfSafetyNotice: string;
}

export interface ClinicalTierClassificationReport {
  medications: MedicationTierSummary[];
  allFindings: ExplainableClinicalFinding[];
  tierCounts: Record<ClinicalEvidenceTier, number>;
  medicationTierCounts: Record<ClinicalEvidenceTier, number>;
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
}

export const TIER_PRIORITY_ORDER: Record<ClinicalEvidenceTier, number> = {
  RED: 5,
  ORANGE: 4,
  YELLOW: 3,
  GRAY: 2,
  GREEN: 1,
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
    label: 'RED · Established Contraindication',
    shortLabel: 'Established Contraindication',
    description:
      'Specifically applicable, authoritatively supported contraindication (FDA Section 4, Boxed Warning contraindication, or CPIC/FDA contraindicated drug-gene/DDI pair).',
  },
  ORANGE: {
    label: 'ORANGE · Actionable Clinical Finding',
    shortLabel: 'Actionable Warning',
    description:
      'Actionable CPIC/FDA pharmacogenomic recommendation, official FDA labeling warning/dosage restriction, established DDI warning, or supported phenoconversion advisory requiring clinician review.',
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
  'Any medications, doses, allergies, or genetic genotypes extracted from uploaded files must be reviewed and confirmed against your original pharmacy bottles and laboratory reports before clinical discussion.';

export const SCOPE_AND_LIMITATIONS_NOTICE =
  'Prescription Screen organizes documented medication-safety evidence and structured questions for clinician review. Independent clinical validation has not been completed; screening coverage is limited to verified rules and available public datasets. A "No Supported Conflict Identified" result is NOT a guarantee of safety.';

function emptyTierCounts(): Record<ClinicalEvidenceTier, number> {
  return { RED: 0, ORANGE: 0, YELLOW: 0, GRAY: 0, GREEN: 0 };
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

/**
 * Deterministic 5-tier clinical evidence classifier shared between the dashboard and PDF.
 */
export function buildClinicalTierClassification(
  input: ClinicalTierClassifierInput
): ClinicalTierClassificationReport {
  const ev = input.evidenceSummary;
  const resolvedGenes = input.resolvedGenes ?? {};
  const hasDna = Boolean(input.hasUploadedGeneticData);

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

    // 0. Confirmed documented allergy match -> RED contraindication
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

    // 1. Established Drug-Drug Interactions (RED for contraindication, ORANGE for warning/monitoring)
    for (const ddi of ev.establishedDrugInteractions) {
      const involvesDrug =
        matchesMedicationName(drugName, genericKey, ddi.drugA) ||
        matchesMedicationName(drugName, genericKey, ddi.drugB);
      if (!involvesDrug) continue;

      const partner = matchesMedicationName(drugName, genericKey, ddi.drugA) ? ddi.drugB : ddi.drugA;
      const tier: ClinicalEvidenceTier = ddi.classification === 'contraindication' ? 'RED' : 'ORANGE';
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

    // 2. Actionable Pharmacogenomic Guidance (RED if contraindicated, ORANGE if actionable)
    for (const pgx of ev.actionablePharmacogenomicGuidance) {
      if (!matchesMedicationName(drugName, genericKey, pgx.medicationName, pgx.genericKey)) continue;
      const tier: ClinicalEvidenceTier =
        pgx.clinicalActionTier === 'contraindicated' || pgx.isAbsoluteContraindication
          ? 'RED'
          : 'ORANGE';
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
          'Applies only if the reported genotype came from a validated clinical pharmacogenomic assay. Non-genetic factors (dose, organ function, co-medications) must also be evaluated by the prescriber.',
        clinicianQuestions: [
          `My lab report lists ${pgx.gene} ${pgx.genotype || ''} (${pgx.phenotype}). Does this warrant a dose adjustment or alternative to ${drugName}?`,
          'Should my genetic result be verified with a clinical CLIA-certified laboratory report before making any therapy change?',
        ],
      });
    }

    // 2B. Informational Pharmacokinetic / Research PGx Associations (e.g., bupropion/CYP2B6, fluoxetine/CYP2D6) -> YELLOW
    if (hasDna) {
      const directEval = evaluateDrugSpecificPgx(drugName, med.genericName, resolvedGenes);
      if (directEval && directEval.clinicalActionTier === 'informational_pk_only') {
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
            'Pharmacokinetic variation alone does not establish an actionable prescribing guideline or contraindication. CPIC / FDA currently do not recommend genotype-guided dosing changes solely for this pair.',
          clinicianQuestions: [
            `My report shows ${directEval.gene} ${directEval.genotype || ''} (${directEval.phenotype}). Even though there is no formal genotype-based dosing rule for ${drugName}, should we monitor clinically for tolerability or response?`,
          ],
        });
      }
    }

    // 2C. Supported Phenoconversion Advisories (never mutates inherited genotype) -> ORANGE
    for (const advisory of phenoconversionAdvisories) {
      if (!matchesMedicationName(drugName, genericKey, advisory.substrateDrug)) continue;
      const mechanismLabel = advisory.mechanism.replace(/_/g, ' ');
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

    // 3. Official FDA Labeling Warnings -> ORANGE (general/conditional label warnings require clinician applicability check;
    //    patient-specifically applicable contraindications such as concurrent DDI pairs, verified HLA/PGx contraindications,
    //    or confirmed allergies are classified as RED above).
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

    // 4. Statistical Pharmacovigilance Signals (ALWAYS YELLOW — NEVER RED/Contraindication)
    for (const sig of ev.statisticalPharmacovigilanceSignals) {
      if (!matchesMedicationName(drugName, genericKey, sig.medicationName, sig.genericKey)) continue;
      const table = sig.disclosure.contingencyTable;
      const countsText = table
        ? `2x2 counts: a=${table.a}, b=${table.b}, c=${table.c}, d=${table.d}`
        : `Case count a=${sig.caseCountA}`;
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
          gap.gene ? `Pharmacogene status: ${gap.gene} (${gap.reasonType.replace(/_/g, ' ')})` : `Data gap: ${gap.reasonType.replace(/_/g, ' ')}`,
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

    // 6. Verified Normal Control / No Supported Conflict in Coverage -> GREEN (ONLY when zero RED/ORANGE/YELLOW/GRAY exist, OR add a GREEN control note if normal PGx verified)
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
          : 'No supported conflict identified within current screening coverage (checked against curated DDI rules, verified PGx rules, and available FDA labeling/FAERS data). NOT a guarantee of safety.',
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

    // Sort findings strictly RED > ORANGE > YELLOW > GRAY > GREEN so a RED contraindication is ALWAYS first
    findings.sort((a, b) => TIER_PRIORITY_ORDER[b.tier] - TIER_PRIORITY_ORDER[a.tier]);

    const coexisting = emptyTierCounts();
    for (const f of findings) {
      coexisting[f.tier] += 1;
      globalTierCounts[f.tier] += 1;
      allFindings.push(f);
    }

    // Highest tier is strictly the maximum tier across all coexisting findings — RED can NEVER be hidden
    const highestTier: ClinicalEvidenceTier =
      coexisting.RED > 0
        ? 'RED'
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
      tierLabel: TIER_METADATA[highestTier].label,
      tierShortLabel: TIER_METADATA[highestTier].shortLabel,
      isContraindicated: highestTier === 'RED',
      findings,
      coexistingTierCounts: coexisting,
      notAGuaranteeOfSafetyNotice:
        highestTier === 'GREEN'
          ? 'No supported conflict identified within screening coverage — NOT a guarantee of safety.'
          : 'Review all coexisting evidence categories independently with a licensed physician or clinical pharmacist.',
    });
  }

  // Sort medications strictly RED > ORANGE > YELLOW > GRAY > GREEN
  medicationSummaries.sort(
    (a, b) => TIER_PRIORITY_ORDER[b.highestTier] - TIER_PRIORITY_ORDER[a.highestTier]
  );

  return {
    medications: medicationSummaries,
    allFindings,
    tierCounts: globalTierCounts,
    medicationTierCounts,
    urgentSymptomNotice: URGENT_SYMPTOM_EVALUATION_NOTICE,
    extractedRecordReviewNotice: EXTRACTED_RECORD_REVIEW_NOTICE,
    scopeAndLimitationsNotice: SCOPE_AND_LIMITATIONS_NOTICE,
  };
}
