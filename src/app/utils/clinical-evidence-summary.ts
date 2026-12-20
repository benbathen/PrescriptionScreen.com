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
  FaersDataProvenance,
  FaersStatisticalDisclosure,
  LiveFaersPrrResult,
  PublishedBenchmark,
} from '../models/health.models';
import {
  ClinicalPgxEvaluation,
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
}

export interface FdaLabelWarningEvidenceItem {
  medicationName: string;
  genericKey: string;
  warningType: 'FDA Boxed Warning' | 'FDA Labeling Precaution';
  summary: string;
  sourceCitation: string;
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
  fdaLabelingWarnings: FdaLabelWarningEvidenceItem[];
  statisticalPharmacovigilanceSignals: StatisticalSignalEvidenceItem[];
  unknownOrInsufficientInformation: UnknownInformationEvidenceItem[];
  counts: {
    establishedDdiContraindications: number;
    establishedDdiWarningsPrecautions: number;
    actionablePgx: number;
    normalPgxControls: number;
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
    return `${gene} Hepatic Uptake Transporter (OATP1B1)`;
  }
  if (role === 'pharmacodynamic_target') {
    return `${gene} Pharmacodynamic Target`;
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
  const b = Math.max(0, targetTotal - a);
  const c = Math.max(0, MOORE_2010_DATASET_TOTALS.totalViolenceCases - a);
  const d = Math.max(0, MOORE_2010_DATASET_TOTALS.totalAllCauseCases - targetTotal - c);

  return {
    dataProvenance: 'published_literature_benchmark',
    isVerifiedLiveFaers: false,
    adverseEventDefinition:
      'Moore et al. (PLoS ONE 2010) violence cluster MedDRA Preferred Terms (homicide, physical assault, physical abuse, homicidal ideation, violence-related symptom)',
    dataPeriod: '2004 Q1 through 2009 Q3 (Published FDA FAERS dataset — Moore, Glenmullen & Furberg, PLoS ONE 2010)',
    comparatorDefinition:
      'All other eligible FAERS reports excluding the target drug (voluntary reporting proportion comparator only; NOT prescription volume, patient exposure, or incidence rate)',
    suspectDrugCriteria: 'Primary suspect drug only (drugcharacterization = 1), per Moore et al. 2010 methodology',
    contingencyTable: {
      a,
      b,
      c,
      d,
      targetTotal: a + b,
      comparatorTotal: c + d,
      totalEvaluated: a + b + c + d,
    },
    calculationMethod:
      'Evans Proportional Reporting Ratio PRR = [a/(a+b)] / [c/(c+d)], Reporting Odds Ratio ROR = (a*d)/(b*c), log-space 95% confidence intervals, and Yates-corrected chi-square',
    interpretationGuardrail: FAERS_POPULATION_DISCLAIMER,
  };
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
            detail: evaluation.clinicalImplications,
            recommendedAction: evaluation.prescribingGuidance,
          });
        } else if (evaluation.isActionable) {
          actionablePharmacogenomicGuidance.push(pgxItem);
        } else {
          normalPharmacogenomicControls.push(pgxItem);
        }
      }
    }

    // Category 3: Official FDA Labeling Warnings
    const catalogDrug = PAN_PHARMACOPEIA_DRUGS[genericKey];
    const openFdaWarning =
      input.fdaLabelWarningsByMedication?.[genericKey] ??
      input.fdaLabelWarningsByMedication?.[displayName.toLowerCase()];
    const warningText = openFdaWarning || med.boxedWarningSummary || catalogDrug?.boxedWarningSummary;

    if (warningText && warningText.trim().length > 0) {
      fdaLabelingWarnings.push({
        medicationName: displayName,
        genericKey,
        warningType: 'FDA Boxed Warning',
        summary: warningText.trim(),
        sourceCitation: `FDA Prescribing Information (Structured Product Labeling) for ${displayName}`,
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
      const b = typeof liveFaers.liveB === 'number' ? liveFaers.liveB : Math.max(0, totalDrug - a);
      const c = Number(liveFaers.liveC ?? 0);
      const totalOther = Number(liveFaers.liveTotalOther ?? 0);
      const d = typeof liveFaers.liveD === 'number' ? liveFaers.liveD : Math.max(0, totalOther - c);

      const disclosure: FaersStatisticalDisclosure = liveFaers.statisticalDisclosure ?? {
        dataProvenance: isVerifiedLive ? 'verified_live_faers' : 'published_literature_benchmark',
        isVerifiedLiveFaers: isVerifiedLive,
        adverseEventDefinition:
          'MedDRA Preferred Terms: Homicide, Homicidal Ideation, Aggression, Physical Assault, Akathisia',
        dataPeriod: isVerifiedLive
          ? 'Cumulative openFDA FAERS public archive (2004 Q1 to retrieval date)'
          : '2004 Q1 through 2009 Q3 (Published FDA FAERS dataset — Moore et al., PLoS ONE 2010)',
        comparatorDefinition:
          'All other eligible FAERS reports excluding the target drug (voluntary reporting proportion comparator only; NOT prescription volume, patient exposure, or incidence rate)',
        suspectDrugCriteria: 'Primary suspect drug reports (drugcharacterization = 1)',
        contingencyTable:
          totalDrug > 0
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
          'Evans Proportional Reporting Ratio PRR = [a/(a+b)] / [c/(c+d)], Reporting Odds Ratio ROR = (a*d)/(b*c), log-space 95% confidence intervals, and Yates-corrected chi-square',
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

  return {
    establishedDrugInteractions,
    actionablePharmacogenomicGuidance,
    normalPharmacogenomicControls,
    fdaLabelingWarnings,
    statisticalPharmacovigilanceSignals,
    unknownOrInsufficientInformation,
    counts: {
      establishedDdiContraindications: establishedDrugInteractions.filter(
        (d) => d.classification === 'contraindication'
      ).length,
      establishedDdiWarningsPrecautions: establishedDrugInteractions.filter(
        (d) => d.classification !== 'contraindication'
      ).length,
      actionablePgx: actionablePharmacogenomicGuidance.length,
      normalPgxControls: normalPharmacogenomicControls.length,
      fdaLabelingWarnings: fdaLabelingWarnings.length,
      statisticalSignals: statisticalPharmacovigilanceSignals.length,
      unknownOrInsufficient: unknownOrInsufficientInformation.length,
    },
    clinicalReviewNotice:
      'Evidence categories are strictly separated to distinguish established drug-drug interactions, actionable CPIC/FDA pharmacogenomic guidance, official FDA labeling warnings, statistical FAERS reporting signals, and untested/conflicting data. Statistical FAERS reporting ratios alone never establish a clinical contraindication. Review all findings with a licensed physician or clinical pharmacist before modifying any medication.',
  };
}
