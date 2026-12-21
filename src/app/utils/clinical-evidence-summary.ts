/**
 * Shared 5-Category Clinical Evidence Summary Builder
 *
 * Single deterministic source of truth consumed identically by BOTH:
 *  1. The free screening dashboard (App component)
 *  2. The paid Physician Discussion Packet PDF (PdfExportService)
 *
 * Separates all findings into five strictly distinct evidence categories:
 *  1. Established drug-drug interactions (Absolute Contraindications vs. Warnings & Precautions)
 *  2. Actionable pharmacogenomic guidance (drug-specific CPIC/FDA rules)
 *  3. FDA labeling warnings (official Boxed Warnings & prescribing precautions)
 *  4. Statistical pharmacovigilance signals (FAERS PRR/ROR with full 2x2 disclosure; never a contraindication)
 *  5. Unknown or insufficient information (untested pharmacogenes, conflicting lab results, unavailable live FAERS)
 */

import {
  ClinicalInteractionClassification,
  DetectedPairwiseInteraction,
} from '../models/drug-interaction.models';
import {
  ConfirmedAdverseReactionRecord,
  FaersDataProvenance,
  FaersStatisticalDisclosure,
  LiveFaersPrrResult,
  PublishedBenchmark,
} from '../models/health.models';
import {
  ClinicalPgxEvaluation,
  ClinicalResearchCitation,
  ResolvedGeneStatus,
  evaluateDrugSpecificPgx,
  getGeneFunctionalRole,
  getPharmacogeneForMedication,
  normalizeDrugGenericKey,
} from './clinical-pgx-rules';
import { PAN_PHARMACOPEIA_DRUGS } from './drug-interaction-database';
import { FAERS_POPULATION_DISCLAIMER } from './prr-math';
import { MOORE_2010_DATASET_TOTALS } from './historical-benchmarks';

export interface EstablishedDdiEvidenceItem {
  id: string;
  drugA: string;
  drugB: string;
  title: string;
  severity: 'contraindicated' | 'major' | 'moderate' | 'minor';
  classification: ClinicalInteractionClassification;
  classificationLabel: 'Absolute Contraindication' | 'Warning & Precaution' | 'Monitoring Advised';
  mechanism: string;
  clinicalConsequences: string;
  recommendedAction: string;
  evidenceCitation: string;
  fdaBoxedWarningPresent: boolean;
}

export interface ActionablePgxEvidenceItem {
  medicationName: string;
  genericKey: string;
  drugRole: ClinicalPgxEvaluation['drugRole'];
  gene: string;
  geneRole: ClinicalPgxEvaluation['geneRole'];
  geneRoleLabel: string;
  genotype: string;
  phenotype: string;
  clinicalActionTier: ClinicalPgxEvaluation['clinicalActionTier'];
  actionBadgeLabel: string;
  isActionable: boolean;
  isAbsoluteContraindication: boolean;
  pharmacokineticDirection: ClinicalPgxEvaluation['pharmacokineticDirection'];
  mechanismSummary: string;
  clinicalImplications: string;
  prescribingGuidance: string;
  guidelineCitation: string;
  guidelineVersion: string;
  fdaLabelReference: string;
  limitations?: string;
  independentResearchCitations?: ClinicalResearchCitation[];
}

export type FdaWarningDisplayType =
  | 'FDA Boxed Warning'
  | 'FDA Contraindication'
  | 'FDA Dosage Restriction'
  | 'FDA Warning & Precaution'
  | 'FDA Drug Interaction Warning'
  | 'FDA Drug Safety Communication'
  | 'FDA Labeling Precaution';

export interface FdaLabelWarningEvidenceItem {
  medicationName: string;
  genericKey: string;
  warningType: FdaWarningDisplayType;
  summary: string;
  sourceCitation: string;
  sectionReference?: string;
  labelRevision?: string;
}

export interface StatisticalSignalEvidenceItem {
  medicationName: string;
  genericKey: string;
  dataProvenance: FaersDataProvenance;
  isVerifiedLiveFaers: boolean;
  provenanceLabel: string;
  prr: number;
  prrLowerCi: number | null;
  prrUpperCi: number | null;
  ror: number | null;
  rorLowerCi: number | null;
  rorUpperCi: number | null;
  chiSquare: number | null;
  caseCountA: number;
  establishesContraindication: false;
  disclosure: FaersStatisticalDisclosure;
}

export type UnknownInfoReasonType =
  | 'untested_gene'
  | 'conflicting_genetic_result'
  | 'unavailable_faers_data'
  | 'no_dna_uploaded';

export interface UnknownInformationEvidenceItem {
  reasonType: UnknownInfoReasonType;
  medicationName: string;
  gene?: string;
  title: string;
  detail: string;
  recommendedAction: string;
}

export interface ClinicalEvidenceSummary {
  establishedDrugInteractions: EstablishedDdiEvidenceItem[];
  actionablePharmacogenomicGuidance: ActionablePgxEvidenceItem[];
  normalPharmacogenomicControls: ActionablePgxEvidenceItem[];
  confirmedAdverseReactions: ConfirmedAdverseReactionRecord[];
  fdaLabelingWarnings: FdaLabelWarningEvidenceItem[];
  statisticalPharmacovigilanceSignals: StatisticalSignalEvidenceItem[];
  unknownOrInsufficientInformation: UnknownInformationEvidenceItem[];
  counts: {
    establishedDdiContraindications: number;
    establishedDdiWarningsPrecautions: number;
    actionablePgx: number;
    normalPgxControls: number;
    confirmedSeriousAdrs: number;
    fdaLabelingWarnings: number;
    statisticalSignals: number;
    unknownOrInsufficient: number;
  };
  clinicalReviewNotice: string;
}

export interface ClinicalEvidenceMedicationInput {
  name: string;
  genericName?: string;
  dosage?: string;
  status?: string;
  indication?: string;
  boxedWarningSummary?: string;
}

export interface ClinicalEvidenceInput {
  medications: ClinicalEvidenceMedicationInput[];
  resolvedGenes: Record<string, ResolvedGeneStatus>;
  hasUploadedGeneticData: boolean;
  detectedInteractions: DetectedPairwiseInteraction[];
  confirmedAdverseReactions?: ConfirmedAdverseReactionRecord[];
  faersByMedication?: Record<string, LiveFaersPrrResult | null | undefined>;
  publishedBenchmarksByMedication?: Record<string, PublishedBenchmark | null | undefined>;
  fdaLabelWarningsByMedication?: Record<string, string | null | undefined>;
}

function getActionBadgeLabel(tier: ClinicalPgxEvaluation['clinicalActionTier']): string {
  switch (tier) {
    case 'contraindicated':
      return 'FDA Contraindication / Avoid';
    case 'avoid_or_alternative':
      return 'Actionable CPIC Guidance: Use Alternative';
    case 'dose_adjustment_or_alternative':
      return 'Actionable CPIC Guidance: Dose Adjustment or Alternative';
    case 'caution_monitor':
      return 'Actionable CPIC Guidance: Monitor / Caution';
    case 'informational_pk_only':
      return 'Informational Pharmacokinetic Association (No Actionable Dosing Change)';
    case 'standard_use':
      return 'Normal Metabolizer / Normal Function Control';
    case 'conflicting_results':
      return 'Conflicting / Indeterminate Genetic Result';
    case 'untested':
    default:
      return 'Gene Not Tested';
  }
}

function getGeneRoleLabel(gene: string): string {
  const role = getGeneFunctionalRole(gene);
  if (role === 'hepatic_uptake_transporter') {
    if (gene.toUpperCase() === 'ABCG2') {
      return `${gene} Hepatic / Intestinal Efflux Transporter (BCRP)`;
    }
    return `${gene} Hepatic Uptake Transporter (OATP1B1)`;
  }
  if (role === 'pharmacodynamic_target') {
    return `${gene} Pharmacodynamic Target`;
  }
  if (role === 'hla_immune_risk') {
    return `${gene} Immune / HLA Hypersensitivity Marker`;
  }
  return `${gene} Metabolic Enzyme`;
}

function getClassificationLabel(
  classification: ClinicalInteractionClassification
): EstablishedDdiEvidenceItem['classificationLabel'] {
  if (classification === 'contraindication') return 'Absolute Contraindication';
  if (classification === 'warning_precaution') return 'Warning & Precaution';
  return 'Monitoring Advised';
}

function buildMooreBenchmarkDisclosure(benchmark: PublishedBenchmark): FaersStatisticalDisclosure {
  const a = Number(benchmark.violenceCases ?? 0);
  const targetTotal = Number(benchmark.allCauseCases ?? 0);
  const validCells =
    Number.isSafeInteger(a) &&
    Number.isSafeInteger(targetTotal) &&
    a >= 0 &&
    targetTotal >= a &&
    MOORE_2010_DATASET_TOTALS.totalViolenceCases >= a &&
    MOORE_2010_DATASET_TOTALS.totalAllCauseCases >= targetTotal;
  const b = validCells ? targetTotal - a : 0;
  const c = validCells ? MOORE_2010_DATASET_TOTALS.totalViolenceCases - a : 0;
  const d = validCells ? MOORE_2010_DATASET_TOTALS.totalAllCauseCases - targetTotal - c : 0;

  return {
    dataProvenance: 'published_literature_benchmark',
    isVerifiedLiveFaers: false,
    adverseEventDefinition:
      'Moore et al. (PLoS ONE 2010) violence cluster MedDRA Preferred Terms (homicide, physical assault, physical abuse, homicidal ideation, violence-related symptom — separate from akathisia)',
    dataPeriod: '2004 Q1 through 2009 Q3 (Published FDA AERS retrospective dataset — Moore, Glenmullen & Furberg, PLoS ONE 2010; NOT a live query)',
    comparatorDefinition:
      'All other eligible FDA AERS reports excluding the target drug (voluntary reporting proportion comparator only; NOT prescription volume, patient exposure, or incidence rate)',
    suspectDrugCriteria: 'Historical FDA AERS primary-suspect role code (PS), per Moore et al. 2010 published methodology',
    contingencyTable: validCells && d >= 0
      ? {
          a,
          b,
          c,
          d,
          targetTotal: a + b,
          comparatorTotal: c + d,
          totalEvaluated: a + b + c + d,
        }
      : null,
    calculationMethod:
      'Evans Proportional Reporting Ratio PRR = [a/(a+b)] / [c/(c+d)], Reporting Odds Ratio ROR = (a*d)/(b*c), log-space 95% confidence intervals, and Yates-corrected chi-square (no genetic multipliers)',
    interpretationGuardrail: FAERS_POPULATION_DISCLAIMER,
  };
}

/**
 * openFDA SPL `boxed_warning` arrays frequently concatenate BOTH the full
 * Boxed Warning AND the Highlights of Prescribing Information ("WARNING: ...
 * See full prescribing information for complete boxed warning. ...") back-to-back,
 * repeating the exact same warning paragraph twice. Strip the redundant Highlights
 * block when substantial full boxed-warning text already precedes it.
 */
export function cleanOpenFdaBoxedWarningText(raw: string): string {
  const normalized = (raw || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';

  const highlightsIdx = normalized.search(
    /\bWARNING\s*:[^.]{0,160}See full prescribing information for complete boxed warning\.?/i
  );
  if (highlightsIdx > 80) {
    return normalized.slice(0, highlightsIdx).replace(/\s*[•·\-–—]+\s*$/, '').trim();
  }

  return normalized;
}

export function buildClinicalEvidenceSummary(input: ClinicalEvidenceInput): ClinicalEvidenceSummary {
  const establishedDrugInteractions: EstablishedDdiEvidenceItem[] = [];
  const actionablePharmacogenomicGuidance: ActionablePgxEvidenceItem[] = [];
  const normalPharmacogenomicControls: ActionablePgxEvidenceItem[] = [];
  const fdaLabelingWarnings: FdaLabelWarningEvidenceItem[] = [];
  const statisticalPharmacovigilanceSignals: StatisticalSignalEvidenceItem[] = [];
  const unknownOrInsufficientInformation: UnknownInformationEvidenceItem[] = [];

  // CATEGORY 1: ESTABLISHED DRUG-DRUG INTERACTIONS
  const seenDdiKeys = new Set<string>();
  for (const interaction of input.detectedInteractions || []) {
    const pairKey = [interaction.drugA, interaction.drugB].sort().join('|') + '|' + interaction.rule.id;
    if (seenDdiKeys.has(pairKey)) continue;
    seenDdiKeys.add(pairKey);

    const classification: ClinicalInteractionClassification =
      interaction.rule.clinicalClassification ??
      (interaction.rule.severity === 'contraindicated'
        ? 'contraindication'
        : interaction.rule.severity === 'major'
          ? 'warning_precaution'
          : 'monitoring_advised');

    establishedDrugInteractions.push({
      id: interaction.rule.id,
      drugA: interaction.drugADisplay || interaction.drugA,
      drugB: interaction.drugBDisplay || interaction.drugB,
      title: interaction.rule.title,
      severity: interaction.rule.severity,
      classification,
      classificationLabel: getClassificationLabel(classification),
      mechanism: interaction.rule.mechanismDescription,
      clinicalConsequences: interaction.rule.clinicalConsequences,
      recommendedAction: interaction.rule.recommendedAction,
      evidenceCitation: interaction.rule.evidenceSource,
      fdaBoxedWarningPresent: Boolean(interaction.rule.fdaBoxedWarningPresent),
    });
  }

  // Deduplicate active medications by generic key while preserving original display names
  const uniqueMedications: Array<{ med: ClinicalEvidenceMedicationInput; genericKey: string }> = [];
  const seenMedKeys = new Set<string>();
  for (const med of input.medications || []) {
    const genericKey = normalizeDrugGenericKey(med.genericName || med.name);
    const dedupKey = genericKey || med.name.toLowerCase().trim();
    if (!dedupKey || seenMedKeys.has(dedupKey)) continue;
    seenMedKeys.add(dedupKey);
    uniqueMedications.push({ med, genericKey });
  }

  // CATEGORIES 2, 3, 4, 5: PER-MEDICATION EVALUATION
  let recordedUntestedOrConflictForAnyMed = false;

  for (const { med, genericKey } of uniqueMedications) {
    const displayName = med.name;

    // Category 2 & Category 5 (PGx)
    const relevantGeneTarget = getPharmacogeneForMedication(med.name, med.genericName);
    if (relevantGeneTarget) {
      const evaluation = evaluateDrugSpecificPgx(displayName, med.genericName, input.resolvedGenes || {});

      if (evaluation) {
        const pgxItem: ActionablePgxEvidenceItem = {
          medicationName: displayName,
          genericKey: evaluation.genericKey,
          drugRole: evaluation.drugRole,
          gene: evaluation.gene,
          geneRole: evaluation.geneRole,
          geneRoleLabel: getGeneRoleLabel(evaluation.gene),
          genotype: evaluation.genotype,
          phenotype: evaluation.phenotype,
          clinicalActionTier: evaluation.clinicalActionTier,
          actionBadgeLabel: getActionBadgeLabel(evaluation.clinicalActionTier),
          isActionable: evaluation.isActionable,
          isAbsoluteContraindication: evaluation.isAbsoluteContraindication,
          pharmacokineticDirection: evaluation.pharmacokineticDirection,
          mechanismSummary: evaluation.mechanismSummary,
          clinicalImplications: evaluation.clinicalImplications,
          prescribingGuidance: evaluation.prescribingGuidance,
          guidelineCitation: evaluation.guidelineCitation,
          guidelineVersion: evaluation.guidelineVersion,
          fdaLabelReference: evaluation.fdaLabelReference,
          limitations: evaluation.limitations,
          independentResearchCitations: evaluation.independentResearchCitations,
        };

        if (evaluation.clinicalActionTier === 'untested') {
          recordedUntestedOrConflictForAnyMed = true;
          unknownOrInsufficientInformation.push({
            reasonType: 'untested_gene',
            medicationName: displayName,
            gene: evaluation.gene,
            title: `${displayName}: ${evaluation.gene} Not Tested`,
            detail: evaluation.clinicalImplications,
            recommendedAction: evaluation.prescribingGuidance,
          });
        } else if (evaluation.clinicalActionTier === 'conflicting_results') {
          recordedUntestedOrConflictForAnyMed = true;
          unknownOrInsufficientInformation.push({
            reasonType: 'conflicting_genetic_result',
            medicationName: displayName,
            gene: evaluation.gene,
            title: `${displayName}: Conflicting ${evaluation.gene} Lab Results`,
            detail: evaluation.conflictDetails
              ? `${evaluation.conflictDetails} ${evaluation.clinicalImplications}`
              : evaluation.clinicalImplications,
            recommendedAction: evaluation.prescribingGuidance,
          });
        } else if (evaluation.isActionable) {
          actionablePharmacogenomicGuidance.push(pgxItem);
        } else {
          normalPharmacogenomicControls.push(pgxItem);
        }
      }
    }

    // Category 3: Official FDA Labeling Warnings (strictly separated by regulatory warning class, deduplicated per medication)
    const catalogDrug = PAN_PHARMACOPEIA_DRUGS[genericKey];
    const openFdaWarning =
      input.fdaLabelWarningsByMedication?.[genericKey] ??
      input.fdaLabelWarningsByMedication?.[displayName.toLowerCase()];
    const seenFdaWarningKeysForMed = new Set<string>();
    const pushUniqueFdaWarning = (item: FdaLabelWarningEvidenceItem) => {
      const normalizedSection = (item.sectionReference || '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
      const normalizedSummary = item.summary
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .slice(0, 120);
      // Enforce at most ONE FDA Boxed Warning per medication (prevents duplicating live SPL vs catalog summary)
      const dedupKey =
        item.warningType === 'FDA Boxed Warning'
          ? `${genericKey}|FDA Boxed Warning`
          : `${genericKey}|${item.warningType}|${normalizedSection || normalizedSummary}`;
      if (seenFdaWarningKeysForMed.has(dedupKey)) return;
      seenFdaWarningKeysForMed.add(dedupKey);
      fdaLabelingWarnings.push(item);
    };

    const hasStructuredBoxedWarning = Boolean(
      catalogDrug?.fdaLabelWarnings?.some((w) => w.category === 'boxed_warning')
    );

    // Prefer structured curated FDA label warnings (with exact sectionReference & revision) first
    if (catalogDrug?.fdaLabelWarnings && catalogDrug.fdaLabelWarnings.length > 0) {
      for (const structuredWarn of catalogDrug.fdaLabelWarnings) {
        const mappedWarningType: FdaWarningDisplayType =
          structuredWarn.category === 'boxed_warning'
            ? 'FDA Boxed Warning'
            : structuredWarn.category === 'contraindication'
              ? 'FDA Contraindication'
              : structuredWarn.category === 'dosage_restriction'
                ? 'FDA Dosage Restriction'
                : structuredWarn.category === 'drug_interaction'
                  ? 'FDA Drug Interaction Warning'
                  : structuredWarn.category === 'safety_communication'
                    ? 'FDA Drug Safety Communication'
                    : 'FDA Warning & Precaution';

        pushUniqueFdaWarning({
          medicationName: displayName,
          genericKey,
          warningType: mappedWarningType,
          summary: structuredWarn.summary,
          sourceCitation: `${structuredWarn.authoritativeLabel} (${structuredWarn.labelRevision})`,
          sectionReference: structuredWarn.sectionReference,
          labelRevision: structuredWarn.labelRevision,
        });
      }
    }

    // Only append fallback/live openFDA Boxed Warning when no structured Boxed Warning was already emitted
    const rawBoxedWarningText = openFdaWarning || med.boxedWarningSummary || catalogDrug?.boxedWarningSummary;
    const boxedWarningText = rawBoxedWarningText ? cleanOpenFdaBoxedWarningText(rawBoxedWarningText) : '';
    if (!hasStructuredBoxedWarning && boxedWarningText.length > 0) {
      pushUniqueFdaWarning({
        medicationName: displayName,
        genericKey,
        warningType: 'FDA Boxed Warning',
        summary: boxedWarningText,
        sourceCitation: catalogDrug?.authoritativeLabelSource
          ? `${catalogDrug.authoritativeLabelSource}${catalogDrug.labelRevision ? ` (${catalogDrug.labelRevision})` : ''}`
          : `FDA Prescribing Information (Structured Product Labeling) for ${displayName}`,
        sectionReference: 'Boxed Warning',
        labelRevision: catalogDrug?.labelRevision,
      });
    }

    // Category 4: Statistical Pharmacovigilance Signals (FAERS PRR/ROR)
    const liveFaers =
      input.faersByMedication?.[genericKey] ??
      input.faersByMedication?.[displayName.toLowerCase()];
    const benchmark =
      input.publishedBenchmarksByMedication?.[genericKey] ??
      input.publishedBenchmarksByMedication?.[displayName.toLowerCase()];

    const liveProvenance: FaersDataProvenance | undefined = liveFaers?.dataProvenance;

    if (liveFaers && liveProvenance === 'provisional_unavailable') {
      unknownOrInsufficientInformation.push({
        reasonType: 'unavailable_faers_data',
        medicationName: displayName,
        title: `${displayName}: Live FDA FAERS Statistics Unavailable`,
        detail:
          'A verified live openFDA FAERS query could not be completed for this medication. No provisional or placeholder statistics are displayed.',
        recommendedAction:
          'Consult official FDA prescribing information (DailyMed / Drugs@FDA) or retry when openFDA surveillance services are reachable.',
      });
    } else if (
      liveFaers &&
      typeof liveFaers.livePrr === 'number' &&
      Number.isFinite(liveFaers.livePrr) &&
      liveFaers.livePrr >= 2.0 &&
      (liveFaers.liveA ?? liveFaers.caseCount ?? 0) >= 3 &&
      (liveFaers.liveChiSquare === null || liveFaers.liveChiSquare === undefined || liveFaers.liveChiSquare >= 4.0)
    ) {
      const isVerifiedLive = Boolean(liveFaers.isVerifiedLiveFaers && liveProvenance === 'verified_live_faers');
      const a = Number(liveFaers.liveA ?? liveFaers.caseCount ?? 0);
      const totalDrug = Number(liveFaers.liveTotalDrug ?? 0);
      const b = typeof liveFaers.liveB === 'number' ? liveFaers.liveB : totalDrug - a;
      const c = Number(liveFaers.liveC ?? 0);
      const totalOther = Number(liveFaers.liveTotalOther ?? 0);
      const d = typeof liveFaers.liveD === 'number' ? liveFaers.liveD : totalOther - c;
      const hasValidContingency =
        Number.isSafeInteger(a) &&
        Number.isSafeInteger(b) &&
        Number.isSafeInteger(c) &&
        Number.isSafeInteger(d) &&
        a >= 0 &&
        b >= 0 &&
        c >= 0 &&
        d >= 0 &&
        a + b > 0 &&
        c + d > 0;

      const disclosure: FaersStatisticalDisclosure = liveFaers.statisticalDisclosure ?? {
        dataProvenance: isVerifiedLive ? 'verified_live_faers' : 'published_literature_benchmark',
        isVerifiedLiveFaers: isVerifiedLive,
        adverseEventDefinition:
          'Reported Aggression / Violence MedDRA Preferred Terms: Homicide, Homicidal Ideation, Aggression, Physical Assault (Akathisia is excluded and tracked separately)',
        dataPeriod: isVerifiedLive
          ? 'Cumulative openFDA exploratory FAERS public archive (2004 Q1 to retrieval date)'
          : '2004 Q1 through 2009 Q3 (Published FDA AERS dataset — Moore et al., PLoS ONE 2010)',
        comparatorDefinition:
          'All other eligible openFDA FAERS reports excluding the target drug (voluntary reporting proportion comparator only; NOT prescription volume, patient exposure, or incidence rate)',
        suspectDrugCriteria: isVerifiedLive
          ? 'Exploratory openFDA suspect-drug filter (patient.drug.drugcharacterization:1 — matches reports with at least one suspect drug; does NOT verify primary-suspect role of the named drug in multi-drug cases)'
          : 'Historical FDA AERS primary-suspect role code (PS), per Moore et al. 2010 methodology',
        contingencyTable: hasValidContingency
          ? {
              a,
              b,
              c,
              d,
              targetTotal: a + b,
              comparatorTotal: c + d,
              totalEvaluated: a + b + c + d,
            }
          : null,
        calculationMethod:
          'Evans Proportional Reporting Ratio PRR = [a/(a+b)] / [c/(c+d)], Reporting Odds Ratio ROR = (a*d)/(b*c), log-space 95% confidence intervals, and Yates-corrected chi-square (no genetic multipliers)',
        interpretationGuardrail: FAERS_POPULATION_DISCLAIMER,
      };

      statisticalPharmacovigilanceSignals.push({
        medicationName: displayName,
        genericKey,
        dataProvenance: disclosure.dataProvenance,
        isVerifiedLiveFaers: disclosure.isVerifiedLiveFaers,
        provenanceLabel: disclosure.isVerifiedLiveFaers
          ? 'Verified Live openFDA FAERS Query'
          : 'Published Literature Benchmark (Moore et al., PLoS ONE 2010; 2004–2009 FAERS — Not Live Query)',
        prr: liveFaers.livePrr,
        prrLowerCi: liveFaers.prrLowerCi ?? null,
        prrUpperCi: liveFaers.prrUpperCi ?? null,
        ror: liveFaers.ror ?? null,
        rorLowerCi: liveFaers.rorLowerCi ?? null,
        rorUpperCi: liveFaers.rorUpperCi ?? null,
        chiSquare: liveFaers.liveChiSquare ?? null,
        caseCountA: a,
        establishesContraindication: false,
        disclosure,
      });
    } else if (benchmark && benchmark.publishedPrr >= 2.0 && benchmark.violenceCases >= 3) {
      const disclosure = buildMooreBenchmarkDisclosure(benchmark);
      statisticalPharmacovigilanceSignals.push({
        medicationName: displayName,
        genericKey,
        dataProvenance: 'published_literature_benchmark',
        isVerifiedLiveFaers: false,
        provenanceLabel:
          'Published Literature Benchmark (Moore et al., PLoS ONE 2010; 2004–2009 FAERS — Not Live Query)',
        prr: benchmark.publishedPrr,
        prrLowerCi: null,
        prrUpperCi: null,
        ror: null,
        rorLowerCi: null,
        rorUpperCi: null,
        chiSquare: benchmark.publishedChiSquare ?? null,
        caseCountA: benchmark.violenceCases,
        establishesContraindication: false,
        disclosure,
      });
    }
  }

  for (const [geneKey, status] of Object.entries(input.resolvedGenes || {})) {
    if (status?.hasConflict) {
      const alreadyReported = unknownOrInsufficientInformation.some(
        (u) => u.reasonType === 'conflicting_genetic_result' && u.gene === geneKey
      );
      if (!alreadyReported) {
        unknownOrInsufficientInformation.push({
          reasonType: 'conflicting_genetic_result',
          medicationName: 'Patient Genetic Profile',
          gene: geneKey,
          title: `${geneKey}: Conflicting Genetic Lab Results`,
          detail:
            status.conflictSummary ||
            `Multiple uploaded lab records reported conflicting ${geneKey} phenotypes (${status.observations
              .map((o) => `${o.phenotype}${o.genotype ? ` (${o.genotype})` : ''}`)
              .join(' vs ')}).`,
          recommendedAction:
            'Confirm the authoritative clinical pharmacogenomic lab report with your physician or clinical pharmacist before making medication decisions.',
        });
      }
    }
  }

  if (!input.hasUploadedGeneticData && !recordedUntestedOrConflictForAnyMed && uniqueMedications.length > 0) {
    unknownOrInsufficientInformation.push({
      reasonType: 'no_dna_uploaded',
      medicationName: 'All Active Medications',
      title: 'Pharmacogenomic DNA Profile Not Provided',
      detail:
        'No pharmacogenomic laboratory report has been uploaded for this session. CYP450 enzymes and hepatic uptake transporters (such as SLCO1B1) have not been evaluated.',
      recommendedAction:
        'Upload an existing clinical PGx panel or discuss targeted pharmacogenomic testing with your physician or pharmacist if clinically appropriate.',
    });
  }

  // Deduplicate unknown/insufficient items by reasonType + medication + gene
  const dedupedUnknownInfo: UnknownInformationEvidenceItem[] = [];
  const seenUnknownKeys = new Set<string>();
  for (const item of unknownOrInsufficientInformation) {
    const key = `${item.reasonType}|${item.medicationName.toLowerCase().trim()}|${(item.gene || '').toUpperCase().trim()}`;
    if (seenUnknownKeys.has(key)) continue;
    seenUnknownKeys.add(key);
    dedupedUnknownInfo.push(item);
  }

  // Only explicitly confirmed adverse reactions enter deterministic screening (deduplicated by drug + reaction + severity)
  const confirmedAdverseReactions: ConfirmedAdverseReactionRecord[] = [];
  const seenAdrKeys = new Set<string>();
  for (const adr of input.confirmedAdverseReactions || []) {
    if (!adr || adr.confirmed !== true || !adr.drugName?.trim() || !adr.reaction?.trim()) continue;
    const drugKey = normalizeDrugGenericKey(adr.genericName || adr.drugName) || adr.drugName.toLowerCase().trim();
    const rxKey = adr.reaction.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const dedupKey = `${drugKey}|${rxKey}|${adr.severity}`;
    if (seenAdrKeys.has(dedupKey)) continue;
    seenAdrKeys.add(dedupKey);
    confirmedAdverseReactions.push(adr);
  }

  return {
    establishedDrugInteractions,
    actionablePharmacogenomicGuidance,
    normalPharmacogenomicControls,
    confirmedAdverseReactions,
    fdaLabelingWarnings,
    statisticalPharmacovigilanceSignals,
    unknownOrInsufficientInformation: dedupedUnknownInfo,
    counts: {
      establishedDdiContraindications: establishedDrugInteractions.filter(
        (d) => d.classification === 'contraindication'
      ).length,
      establishedDdiWarningsPrecautions: establishedDrugInteractions.filter(
        (d) => d.classification !== 'contraindication'
      ).length,
      actionablePgx: actionablePharmacogenomicGuidance.length,
      normalPgxControls: normalPharmacogenomicControls.length,
      confirmedSeriousAdrs: confirmedAdverseReactions.filter((adr) => adr.severity === 'serious').length,
      fdaLabelingWarnings: fdaLabelingWarnings.length,
      statisticalSignals: statisticalPharmacovigilanceSignals.length,
      unknownOrInsufficient: dedupedUnknownInfo.length,
    },
    clinicalReviewNotice:
      'Evidence categories are strictly separated to distinguish formal contraindications, high-priority patient-specific safety alerts, established drug-drug interactions, actionable CPIC/FDA pharmacogenomic guidance, confirmed prior adverse reaction histories, official FDA labeling warnings, statistical FAERS reporting signals, and untested/conflicting data. Statistical FAERS reporting ratios alone never establish a clinical contraindication or individual risk probability. Review all findings with a licensed physician or clinical pharmacist before modifying any medication.',
  };
}
