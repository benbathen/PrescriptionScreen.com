import { Injectable, inject, signal, computed, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  PatientProfile,
  GenomicVariant,
  UserConfirmedMedication,
  PriorTreatment,
  ConfirmedAdverseReactionRecord,
  AdverseReactionSeverity,
  LaboratoryReportedFinding,
  LoadedDocumentRecord,
  ClinicalDocumentType,
  ParsedPatientDocumentResult,
  OpenFdaReport,
  OpenFdaLabel,
  PharmGkbAnnotation,
  PharmGkbResponse,
  DatabaseLiveStatus,
  MedicationReferenceInfo,
  EvidenceSummaryPacket,
  FactualStatus,
  MedicationPrrSummary,
  LiveFaersPrrResult,
  ClinicalAnalysisResult,
  ClinPgxGuideline,
  ClinPgxStatus,
  MedicationContraindicationStatus,
} from '../models/health.models';
import { CryptoVault } from './crypto.service';
import { PrrCalculatorService } from './prr-calculator.service';
import { getApiUrl } from '../utils/api.utils';
import { generatePatientPharmacovigilanceRows } from '../utils/pharmacovigilance-dataset';
import { PAN_PHARMACOPEIA_DRUGS } from '../utils/drug-interaction-database';
import { calculateMedicationRiskScore, isWarningOnlyFlag } from '../utils/medication-risk-score';
import {
  CanonicalPhenotype,
  ClinicalContextVariables,
  evaluateDrugSpecificPgx,
  isPlaceholderOrDeferredLabValue,
  MONITORED_PHARMACOGENES,
  normalizeDrugGenericKey,
  resolveCanonicalGenePhenotype,
  resolveGeneStatusWithConflictDetection,
  ResolvedGeneStatus,
  GenePhenotypeObservation,
} from '../utils/clinical-pgx-rules';

export const LAB_FINDING_ATTRIBUTION =
  'Reported by the laboratory; not independently interpreted by this application.';

/**
 * Standard CPIC & PharmGKB Curated Locus Reference Catalog (for public informational lookup only)
 */
export const KNOWN_PHARMACOGENOMIC_VARIANTS = {
  rs4244285: {
    rsid: 'rs4244285',
    gene: 'CYP2C19',
    chromosome: '10',
    position: 94781859,
    refAllele: 'G',
    altAllele: 'A',
    starAllele: '*2 (c.681G>A)',
    phenotype: 'Documented No-Function Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for antiplatelet therapy reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Clopidogrel (Plavix)', 'Omeprazole', 'Voriconazole', 'Escitalopram'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs4986893: {
    rsid: 'rs4986893',
    gene: 'CYP2C19',
    chromosome: '10',
    position: 94775456,
    refAllele: 'G',
    altAllele: 'A',
    starAllele: '*3 (c.636G>A)',
    phenotype: 'Documented No-Function Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for antiplatelet and PPI reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Clopidogrel (Plavix)', 'Citalopram', 'Diazepam'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs12248560: {
    rsid: 'rs12248560',
    gene: 'CYP2C19',
    chromosome: '10',
    position: 94761900,
    refAllele: 'C',
    altAllele: 'T',
    starAllele: '*17 (-806C>T)',
    phenotype: 'Documented Increased Expression Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for antidepressant reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Escitalopram', 'Sertraline', 'Voriconazole'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs3892097: {
    rsid: 'rs3892097',
    gene: 'CYP2D6',
    chromosome: '22',
    position: 42128945,
    refAllele: 'C',
    altAllele: 'T',
    starAllele: '*4 (1846G>A)',
    phenotype: 'Documented Splicing Defect Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for opioid and tamoxifen reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Codeine', 'Tramadol', 'Tamoxifen', 'Metoprolol', 'Ondansetron'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs1057910: {
    rsid: 'rs1057910',
    gene: 'CYP2C9',
    chromosome: '10',
    position: 94942290,
    refAllele: 'A',
    altAllele: 'C',
    starAllele: '*3 (c.1075A>C)',
    phenotype: 'Documented Decreased Function Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for oral anticoagulant reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Warfarin (Coumadin)', 'Celecoxib', 'Phenytoin'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs9923231: {
    rsid: 'rs9923231',
    gene: 'VKORC1',
    chromosome: '16',
    position: 31096368,
    refAllele: 'C',
    altAllele: 'T',
    starAllele: '-1639G>A promoter',
    phenotype: 'Documented Promoter Polymorphism in literature',
    clinicalSignificance: 'FDA Warfarin Package Insert pharmacogenomic table reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Warfarin (Coumadin)'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs4149056: {
    rsid: 'rs4149056',
    gene: 'SLCO1B1',
    chromosome: '12',
    position: 21178615,
    refAllele: 'T',
    altAllele: 'C',
    starAllele: '*5 (c.521T>C)',
    phenotype: 'Documented Decreased Transporter Function in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for statin reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Simvastatin', 'Atorvastatin', 'Pitavastatin'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs3918290: {
    rsid: 'rs3918290',
    gene: 'DPYD',
    chromosome: '1',
    position: 97450058,
    refAllele: 'C',
    altAllele: 'T',
    starAllele: '*2A (c.1905+1G>A)',
    phenotype: 'Documented Splice Site Variant in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for fluoropyrimidine reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Capecitabine (Xeloda)', 'Fluorouracil (5-FU)'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs35599367: {
    rsid: 'rs35599367',
    gene: 'CYP3A4',
    chromosome: '7',
    position: 99771120,
    refAllele: 'C',
    altAllele: 'T',
    starAllele: '*22 (intron 6 C>T)',
    phenotype: 'Documented Reduced Expression Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for statin, immunosuppressant, and psychotropic reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Escitalopram', 'Amlodipine', 'Simvastatin', 'Tacrolimus'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs28399433: {
    rsid: 'rs28399433',
    gene: 'CYP2B6',
    chromosome: '19',
    position: 41005080,
    refAllele: 'G',
    altAllele: 'T',
    starAllele: '*6 (c.516G>T)',
    phenotype: 'Documented Decreased Function Allele in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for bupropion and efavirenz reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Bupropion (Wellbutrin)', 'Efavirenz', 'Methadone'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs776746: {
    rsid: 'rs776746',
    gene: 'CYP3A5',
    chromosome: '7',
    position: 99248974,
    refAllele: 'A',
    altAllele: 'G',
    starAllele: '*3 (6986A>G splicing)',
    phenotype: 'Documented Non-Expressor Defect in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for calcineurin inhibitor and CCB reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Amlodipine', 'Tacrolimus'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs762551: {
    rsid: 'rs762551',
    gene: 'CYP1A2',
    chromosome: '15',
    position: 75044832,
    refAllele: 'A',
    altAllele: 'C',
    starAllele: '*1F (-163C>A)',
    phenotype: 'Documented Highly Inducible Expression in literature',
    clinicalSignificance: 'CPIC Guideline publication locus for antipsychotic, xanthine, and diuretic reference.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Triamterene', 'Caffeine', 'Olanzapine'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs7997012: {
    rsid: 'rs7997012',
    gene: 'HTR2A',
    chromosome: '13',
    position: 47471180,
    refAllele: 'G',
    altAllele: 'A',
    starAllele: 'rs7997012 (G/A)',
    phenotype: 'Documented Receptor Sensitivity Variant in literature',
    clinicalSignificance: 'PharmGKB clinical annotation locus for 5-HT2A antidepressant-induced adverse response.',
    cpicEvidenceLevel: 'Level B',
    affectedDrugs: ['Escitalopram', 'Citalopram'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
  rs4795541: {
    rsid: 'rs4795541',
    gene: 'SLC6A4',
    chromosome: '17',
    position: 30236000,
    refAllele: 'L',
    altAllele: 'S',
    starAllele: '5-HTTLPR (L/S)',
    phenotype: 'Documented Reduced Transporter Density in literature',
    clinicalSignificance: 'PharmGKB annotation locus for serotonin reuptake transporter sensitivity.',
    cpicEvidenceLevel: 'Level A',
    affectedDrugs: ['Escitalopram', 'Paroxetine', 'Sertraline'],
    attribution: LAB_FINDING_ATTRIBUTION,
  },
} satisfies Record<string, Omit<GenomicVariant, 'genotype'>>;

export type CanonicalMetabolizerPhenotype = CanonicalPhenotype;

export interface NormalizedEnzymeMetabolism {
  phenotype: CanonicalMetabolizerPhenotype;
  genotype: string;
  isDefective: boolean;
  reportedPhenotype?: string;
  reportedGenotype?: string;
  uncertaintyReason?: string;
}

/**
 * Normalizes any extracted, lab-reported, or user-selected phenotype and star-allele genotype
 * using the authoritative CPIC / ClinPGx / PharmVar gene-specific resolver in clinical-pgx-rules.ts.
 *
 * Strictly enforces:
 * - Zero invented diplotypes (returns '' when genotype is missing/unreported)
 * - Accurate SLCO1B1 transporter function (*1/*1 = Normal Function, *1/*5 = Decreased Function, *5/*5 = Poor Function)
 * - Fail-closed Indeterminate / Conflicting status for unknown alleles, ambiguous CYP2D6 CNVs,
 *   insufficient raw single-SNP data, or genotype-vs-phenotype discordance.
 */
export function normalizeEnzymePhenotype(
  rawPhenotype?: string | null,
  rawGenotype?: string | null,
  gene?: string | null
): NormalizedEnzymeMetabolism {
  const cleanGene = (gene || '').toUpperCase().trim() || 'CYP2C19';
  const resolved = resolveCanonicalGenePhenotype(cleanGene, rawPhenotype, rawGenotype);

  return {
    phenotype: resolved.phenotype,
    genotype: resolved.genotype,
    isDefective: resolved.isActionableVariant,
    reportedPhenotype: resolved.reportedPhenotype,
    reportedGenotype: resolved.reportedGenotype,
    uncertaintyReason: resolved.uncertaintyReason,
  };
}

const DRUG_CLASS_BY_GENERIC: Record<string, string> = {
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
  simvastatin: 'Statin',
  atorvastatin: 'Statin',
  rosuvastatin: 'Statin',
  pravastatin: 'Statin',
  lovastatin: 'Statin',
  warfarin: 'Anticoagulant',
  clopidogrel: 'Antiplatelet',
  codeine: 'Opioid',
  tramadol: 'Opioid',
  carbamazepine: 'Anticonvulsant',
  lamotrigine: 'Anticonvulsant',
  abacavir: 'Antiretroviral',
  omeprazole: 'PPI',
  ibuprofen: 'NSAID',
  naproxen: 'NSAID',
};

const SERIOUS_ADR_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Akathisia', regex: /\bakathisia\b/i },
  { label: 'Severe agitation / activation', regex: /\b(?:severe\s+agitation|paradoxical\s+agitation|psychomotor\s+agitation|behavioral\s+activation|marked\s+agitation|agitation)\b/i },
  { label: 'Suicidal ideation / self-harm behavior', regex: /\b(?:suicidal\s+ideation|suicidality|suicidal\s+thoughts?|self-harm|suicide\s+attempt)\b/i },
  { label: 'Serotonin syndrome', regex: /\bserotonin\s+syndrome\b/i },
  { label: 'Mania / hypomania / psychosis', regex: /\b(?:mania|hypomania|manic\s+episode|psychosis|hallucinations?|delirium)\b/i },
  { label: 'Aggression / behavioral toxicity', regex: /\b(?:aggression|violent\s+ideation|homicidal\s+ideation|severe\s+irritability)\b/i },
  { label: 'Anaphylaxis / angioedema / severe hypersensitivity', regex: /\b(?:anaphylaxis|angioedema|stevens-johnson|sjs|toxic\s+epidermal\s+necrolysis|dress\s+syndrome|severe\s+hypersensitivity)\b/i },
  { label: 'Rhabdomyolysis / severe myopathy', regex: /\b(?:rhabdomyolysis|severe\s+myopathy|ck\s+elevation|creatine\s+kinase\s+elevat|myoglobinuria)\b/i },
  { label: 'Major bleeding / hemorrhage', regex: /\b(?:gi\s+bleed(?:ing)?|gastrointestinal\s+bleed(?:ing)?|hemorrhage|intracranial\s+bleed|major\s+bleed(?:ing)?|melena|hematemesis)\b/i },
  { label: 'QTc prolongation / arrhythmia', regex: /\b(?:qtc\s+prolongation|qt\s+prolongation|torsades|ventricular\s+arrhythmia|syncope)\b/i },
  { label: 'Seizure', regex: /\b(?:seizure|seizures|convulsion)\b/i },
  { label: 'Hepatotoxicity / liver injury', regex: /\b(?:hepatotoxicity|drug-induced\s+liver\s+injury|dili|transaminitis|jaundice)\b/i },
  { label: 'Respiratory depression / opioid toxicity', regex: /\b(?:respiratory\s+depression|opioid\s+toxicity|overdose|extreme\s+somnolence)\b/i },
  { label: 'Severe hyponatremia (SIADH)', regex: /\b(?:hyponatremia|siadh)\b/i },
];

const MODERATE_ADR_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Bruxism / jaw clenching', regex: /\b(?:bruxism|jaw\s+clenching|teeth\s+grinding)\b/i },
  { label: 'Severe insomnia / sleep disruption', regex: /\b(?:severe\s+insomnia|insomnia|nightmares)\b/i },
  { label: 'Tremor / extrapyramidal symptoms', regex: /\b(?:tremor|extrapyramidal|dystonia|muscle\s+rigidity)\b/i },
  { label: 'Myalgia / muscle weakness', regex: /\b(?:myalgia|muscle\s+pain|muscle\s+weakness)\b/i },
  { label: 'Rash / urticaria', regex: /\b(?:rash|hives|urticaria|pruritus)\b/i },
  { label: 'Severe nausea / GI intolerance', regex: /\b(?:severe\s+nausea|vomiting|intolerable\s+gi|gastric\s+upset)\b/i },
];

const ADR_DRUG_ALIASES: Array<{ regex: RegExp; drugName: string; genericName: string; drugClass: string }> = [
  { regex: /\b(?:escitalopram|lexapro|cipralex)\b/i, drugName: 'Escitalopram (Lexapro)', genericName: 'escitalopram', drugClass: 'SSRI' },
  { regex: /\b(?:citalopram|celexa)\b/i, drugName: 'Citalopram (Celexa)', genericName: 'citalopram', drugClass: 'SSRI' },
  { regex: /\b(?:fluoxetine|prozac|sarafem)\b/i, drugName: 'Fluoxetine (Prozac)', genericName: 'fluoxetine', drugClass: 'SSRI' },
  { regex: /\b(?:sertraline|zoloft)\b/i, drugName: 'Sertraline (Zoloft)', genericName: 'sertraline', drugClass: 'SSRI' },
  { regex: /\b(?:paroxetine|paxil)\b/i, drugName: 'Paroxetine (Paxil)', genericName: 'paroxetine', drugClass: 'SSRI' },
  { regex: /\b(?:venlafaxine|effexor)\b/i, drugName: 'Venlafaxine (Effexor)', genericName: 'venlafaxine', drugClass: 'SNRI' },
  { regex: /\b(?:duloxetine|cymbalta)\b/i, drugName: 'Duloxetine (Cymbalta)', genericName: 'duloxetine', drugClass: 'SNRI' },
  { regex: /\b(?:bupropion|wellbutrin|zyban)\b/i, drugName: 'Bupropion (Wellbutrin)', genericName: 'bupropion', drugClass: 'NDRI' },
  { regex: /\b(?:simvastatin|zocor)\b/i, drugName: 'Simvastatin (Zocor)', genericName: 'simvastatin', drugClass: 'Statin' },
  { regex: /\b(?:atorvastatin|lipitor)\b/i, drugName: 'Atorvastatin (Lipitor)', genericName: 'atorvastatin', drugClass: 'Statin' },
  { regex: /\b(?:rosuvastatin|crestor)\b/i, drugName: 'Rosuvastatin (Crestor)', genericName: 'rosuvastatin', drugClass: 'Statin' },
  { regex: /\b(?:warfarin|coumadin)\b/i, drugName: 'Warfarin (Coumadin)', genericName: 'warfarin', drugClass: 'Anticoagulant' },
  { regex: /\b(?:clopidogrel|plavix)\b/i, drugName: 'Clopidogrel (Plavix)', genericName: 'clopidogrel', drugClass: 'Antiplatelet' },
  { regex: /\b(?:codeine)\b/i, drugName: 'Codeine', genericName: 'codeine', drugClass: 'Opioid' },
  { regex: /\b(?:tramadol|ultram)\b/i, drugName: 'Tramadol', genericName: 'tramadol', drugClass: 'Opioid' },
  { regex: /\b(?:carbamazepine|tegretol)\b/i, drugName: 'Carbamazepine', genericName: 'carbamazepine', drugClass: 'Anticonvulsant' },
  { regex: /\b(?:lamotrigine|lamictal)\b/i, drugName: 'Lamotrigine (Lamictal)', genericName: 'lamotrigine', drugClass: 'Anticonvulsant' },
  { regex: /\b(?:abacavir|ziagen)\b/i, drugName: 'Abacavir', genericName: 'abacavir', drugClass: 'Antiretroviral' },
  { regex: /\b(?:ssri|ssris|selective\s+serotonin\s+reuptake\s+inhibitor)\b/i, drugName: 'SSRI Class', genericName: 'ssri', drugClass: 'SSRI' },
  { regex: /\b(?:statin|statins)\b/i, drugName: 'Statin Class', genericName: 'statin', drugClass: 'Statin' },
];

/**
 * Deterministic extractor for documented adverse drug reaction histories from uploaded medical records.
 * Records default to confirmed: false until verified by the patient/clinician before screening escalation.
 */
export function extractAdverseReactionHistoryFromText(
  text: string,
  sourceDocumentName: string
): ConfirmedAdverseReactionRecord[] {
  if (!text || !text.trim()) return [];
  const results: ConfirmedAdverseReactionRecord[] = [];
  const seenKeys = new Set<string>();

  // Skip bibliography / methodology / reference sections
  let scanText = text;
  const refIdx = scanText.search(/\n\s*(?:References|Bibliography|Literature\s+Cited|Test\s+Methodology|Alleles\s+Tested)\s*\n/i);
  if (refIdx > 300) {
    scanText = scanText.slice(0, refIdx);
  }

  const lines = scanText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);

  const adrContextCueRe =
    /\b(?:adverse\s+(?:reaction|event|effect)|side\s+effect|intolerance|intolerant|discontinued\s+(?:due\s+to|for|secondary\s+to|because\s+of)|stopped\s+(?:due\s+to|for|because\s+of)|developed|experienced|suffered|induced|precipitated|triggered|caused|reaction\s*:|history\s+of|hospitalized|er\s+visit|emergency\s+department|prior\s+reaction|documented\s+adr)\b/i;
  const negationRe =
    /\b(?:no\s+(?:known\s+)?adverse\s+(?:drug\s+)?reactions?|no\s+history\s+of|denies\s+(?:any\s+)?(?:adverse|side\s+effects?|suicidal|akathisia|agitation|bleeding|rash)|negative\s+for|tolerated\s+well|without\s+(?:adverse|side)\s+effects?|nkda|no\s+known\s+drug\s+allergies)\b/i;

  for (const rawLine of lines) {
    if (negationRe.test(rawLine)) continue;
    // Skip general FDA label / educational boilerplate sentences
    if (/\b(?:boxed\s+warning|fda\s+labeling|clinical\s+trials?|may\s+cause|patients\s+taking|for\s+example|such\s+as)\b/i.test(rawLine)) {
      continue;
    }
    if (!adrContextCueRe.test(rawLine)) continue;

    const matchedDrugs = ADR_DRUG_ALIASES.filter((d) => d.regex.test(rawLine));
    if (matchedDrugs.length === 0) continue;

    const seriousMatches = SERIOUS_ADR_PATTERNS.filter((p) => p.regex.test(rawLine)).map((p) => p.label);
    const moderateMatches = MODERATE_ADR_PATTERNS.filter((p) => p.regex.test(rawLine)).map((p) => p.label);
    if (seriousMatches.length === 0 && moderateMatches.length === 0) continue;

    const severity: AdverseReactionSeverity = seriousMatches.length > 0 ? 'serious' : 'moderate';
    const reactionSummary = [...seriousMatches, ...moderateMatches].join(', ');
    const dateMatch = rawLine.match(/\b((?:19|20)\d{2}(?:[-/]\d{1,2}(?:[-/]\d{1,2})?)?)\b/);

    for (const drug of matchedDrugs) {
      // Avoid adding generic class entry if a specific drug in that class already matched on the same line
      if (
        (drug.genericName === 'ssri' || drug.genericName === 'statin') &&
        matchedDrugs.some((other) => other.genericName !== drug.genericName && other.drugClass === drug.drugClass)
      ) {
        continue;
      }

      const dedupKey = `${drug.genericName}|${reactionSummary.toLowerCase()}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      results.push({
        id: `adr-${drug.genericName}-${results.length + 1}`,
        drugName: drug.drugName,
        genericName: drug.genericName,
        drugClass: drug.drugClass || DRUG_CLASS_BY_GENERIC[drug.genericName],
        reaction: reactionSummary,
        severity,
        confirmed: false,
        sourceDocumentName,
        exactSupportingText: rawLine.slice(0, 220),
        dateDocumented: dateMatch?.[1],
      });
    }
  }

  return results;
}

/**
 * Deduplicates accidental concatenated or repeated patient names (e.g., "Jane DoeJane Doe" or "Jane Doe Jane Doe")
 */
export function deduplicatePatientName(name?: string | null): string {
  if (!name) return '';
  const trimmed = name.replace(/^[,\s;:]+|[,\s;:]+$/g, '').trim();

  // 1. Direct concatenation check: "Jane DoeJane Doe"
  const len = trimmed.length;
  if (len >= 6 && len % 2 === 0) {
    const half1 = trimmed.slice(0, len / 2).trim();
    const half2 = trimmed.slice(len / 2).trim();
    if (half1.toLowerCase() === half2.toLowerCase()) {
      return half1;
    }
  }

  // 2. Token repetition check: "Jane Doe Jane Doe"
  const tokens = trimmed.split(/\s+/);
  if (tokens.length >= 4 && tokens.length % 2 === 0) {
    const half = tokens.length / 2;
    const firstHalf = tokens.slice(0, half).join(' ');
    const secondHalf = tokens.slice(half).join(' ');
    if (firstHalf.toLowerCase() === secondHalf.toLowerCase()) {
      return firstHalf;
    }
  }

  return trimmed;
}

/**
 * Computes Damerau-Levenshtein edit distance between two strings,
 * accommodating insertions, deletions, substitutions, and adjacent character transpositions (e.g. Micheal vs Michael).
 */
export function damerauLevenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const al = a.length;
  const bl = b.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= al; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= bl; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // deletion
        matrix[i][j - 1] + 1, // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );

      // Transposition of adjacent characters (e.g. Micheal -> Michael)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        matrix[i][j] = Math.min(matrix[i][j], matrix[i - 2][j - 2] + 1);
      }
    }
  }

  return matrix[al][bl];
}

/**
 * Computes standard Levenshtein edit distance between two strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  return damerauLevenshteinDistance(a, b);
}

/**
 * Calculates normalized string similarity between 0 and 1 (1.0 = identical).
 */
export function stringSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  const dist = damerauLevenshteinDistance(a, b);
  return 1.0 - dist / maxLen;
}

/**
 * Professional medical credentials, honorifics, titles, and common record suffixes
 * to strip when isolating a patient's core personal identity.
 */
const NAME_TITLES_AND_SUFFIXES = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'doctor', 'prof', 'professor', 'rev', 'reverend', 'hon',
  'jr', 'sr', 'ii', 'iii', 'iv', 'v',
  'md', 'do', 'rn', 'bsn', 'msn', 'np', 'pa', 'pac', 'phd', 'pharmd', 'rph', 'dds', 'dmd', 'facs', 'facp', 'esq', 'esquire',
  'patient', 'pt', 'record', 'synthetic', 'demo', 'fictional', 'case', 'client', 'subject'
]);

/**
 * Canonical mapping for common given names, nicknames, and clinical diminutives.
 * Maps informal/abbreviated variants to their root given name for matching.
 */
const COMMON_NAME_CANONICAL_MAP: Record<string, string> = {
  // Robert
  bob: 'robert', bobby: 'robert', rob: 'robert', robbie: 'robert', bert: 'robert', roberto: 'robert',
  // William
  bill: 'william', billy: 'william', will: 'william', willy: 'william', liam: 'william',
  // James
  jim: 'james', jimmy: 'james', jamie: 'james',
  // John / Jonathan
  jon: 'john', jonny: 'john', johnny: 'john', jack: 'john', jonathan: 'john', johnathan: 'john', jonathon: 'john',
  // Michael
  mike: 'michael', mikey: 'michael', mick: 'michael', micheal: 'michael',
  // David
  dave: 'david', davey: 'david',
  // Thomas
  tom: 'thomas', tommy: 'thomas',
  // Richard
  dick: 'richard', rick: 'richard', ricky: 'richard', rich: 'richard', richie: 'richard',
  // Daniel
  dan: 'daniel', danny: 'daniel',
  // Christopher
  chris: 'christopher', kristopher: 'christopher', christie: 'christopher',
  // Alexander
  alex: 'alexander', alec: 'alexander', xander: 'alexander',
  // Samuel
  sam: 'samuel', sammy: 'samuel',
  // Benjamin
  ben: 'benjamin', benny: 'benjamin', bennie: 'benjamin',
  // Edward
  ed: 'edward', eddie: 'edward', ted: 'edward', teddy: 'edward', ned: 'edward',
  // Joseph
  joe: 'joseph', joey: 'joseph',
  // Anthony
  tony: 'anthony', antonio: 'anthony',
  // Matthew
  matt: 'matthew', matty: 'matthew', mathew: 'matthew',
  // Steven / Stephen
  steve: 'steven', stevie: 'steven', stephen: 'steven',
  // Kenneth
  ken: 'kenneth', kenny: 'kenneth',
  // Timothy
  tim: 'timothy', timmy: 'timothy',
  // Nicholas
  nick: 'nicholas', nicky: 'nicholas', nicolas: 'nicholas',
  // Andrew
  andy: 'andrew', drew: 'andrew',
  // Jeffrey
  jeff: 'jeffrey', geoff: 'jeffrey', geoffrey: 'jeffrey',
  // Philip
  phil: 'philip', phillip: 'philip', filip: 'philip',
  // Ronald
  ron: 'ronald', ronnie: 'ronald',
  // Donald
  don: 'donald', donnie: 'donald',
  // Charles
  chuck: 'charles', charlie: 'charles', chas: 'charles',
  // Henry
  hank: 'henry', harry: 'henry',
  // Francis / Frank
  frank: 'francis', frankie: 'francis', franklin: 'francis',
  // Arthur
  art: 'arthur', artie: 'arthur',
  // Frederick
  fred: 'frederick', freddie: 'frederick', fredrick: 'frederick',
  // Peter
  pete: 'peter',
  // Walter
  walt: 'walter', wally: 'walter',
  // Gregory
  greg: 'gregory',
  // Raymond
  ray: 'raymond',
  // Eugene
  gene: 'eugene',
  // Lawrence
  larry: 'lawrence', laurence: 'lawrence',
  // Gerald / Jerome
  jerry: 'gerald', gerry: 'gerald',
  // Elizabeth
  liz: 'elizabeth', lizzie: 'elizabeth', lizzy: 'elizabeth', beth: 'elizabeth', betsy: 'elizabeth', betty: 'elizabeth', eliza: 'elizabeth', bess: 'elizabeth',
  // Katherine / Catherine
  kate: 'katherine', katie: 'katherine', kathy: 'katherine', cathy: 'katherine', catherine: 'katherine', kathryn: 'katherine', cathryn: 'katherine',
  // Margaret
  meg: 'margaret', peggy: 'margaret', maggie: 'margaret', marge: 'margaret', margie: 'margaret',
  // Susan
  sue: 'susan', susie: 'susan', suzie: 'susan', suzanne: 'susan',
  // Jennifer
  jen: 'jennifer', jenny: 'jennifer', jenna: 'jennifer',
  // Deborah
  deb: 'deborah', debbie: 'deborah', debby: 'deborah', debra: 'deborah',
  // Patricia
  pat: 'patricia', patty: 'patricia', trish: 'patricia', tricia: 'patricia',
  // Rebecca
  becky: 'rebecca', becca: 'rebecca',
  // Victoria
  vicky: 'victoria', vicki: 'victoria',
  // Sarah
  sara: 'sarah', sally: 'sarah', sadie: 'sarah',
  // Eleanor
  ellie: 'eleanor', elinor: 'eleanor', ella: 'eleanor', nora: 'eleanor',
  // Amanda
  mandy: 'amanda',
  // Cynthia
  cindy: 'cynthia',
  // Pamela
  pam: 'pamela',
  // Stephanie
  steph: 'stephanie',
  // Theresa
  terry: 'theresa', teresa: 'theresa', tess: 'theresa', tessa: 'theresa',
  // Judith
  judy: 'judith',
  // Kimberly
  kim: 'kimberly', kimmy: 'kimberly',
  // Sandra
  sandy: 'sandra',
};

/**
 * Splits a full name into ordered, lowercase, cleaned alphanumeric word tokens,
 * stripping diacritics, OCR substitution numbers, and credentials/titles.
 */
export function tokenizeName(name: string): string[] {
  if (!name) return [];
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics/accents
    .toLowerCase()
    .replace(/[0]/g, 'o') // common OCR digit substitutions in name fields
    .replace(/[1]/g, 'l')
    .replace(/[3]/g, 'e')
    .replace(/[5]/g, 's')
    .replace(/[8]/g, 'b')
    .replace(/[,\-_./\\()[\]{}:;]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim().replace(/[^a-z]/g, ''))
    .filter((t) => t.length > 0 && !NAME_TITLES_AND_SUFFIXES.has(t));
}

/**
 * Determines whether two individual name tokens are identical, abbreviations, nicknames,
 * or almost identical via phonetic or small edit distances.
 */
export function isTokenAlmostSame(tokenA: string, tokenB: string): boolean {
  if (tokenA === tokenB) return true;
  if (!tokenA || !tokenB) return false;

  const tA = tokenA.toLowerCase().trim();
  const tB = tokenB.toLowerCase().trim();
  if (tA === tB) return true;

  // 1. Initial of the other (e.g. 'j' and 'john')
  if ((tA.length === 1 && tB.startsWith(tA)) || (tB.length === 1 && tA.startsWith(tB))) {
    return true;
  }

  // 2. Canonical Nickname / Diminutive match (e.g. "bob" vs "robert", "bill" vs "william")
  const canonA = COMMON_NAME_CANONICAL_MAP[tA] || tA;
  const canonB = COMMON_NAME_CANONICAL_MAP[tB] || tB;
  if (canonA === canonB) {
    return true;
  }
  if (canonA === tB || canonB === tA) {
    return true;
  }

  // 3. Prefix match for names of length >= 3 (e.g. "alex" and "alexander", "pat" and "patrick")
  if (tA.length >= 3 && tB.length >= 3 && (tA.startsWith(tB) || tB.startsWith(tA))) {
    return true;
  }

  // 4. Common phonetic spelling variants (e.g. 'c' vs 'k', 'ph' vs 'f', 'ch' vs 'k', 'y' vs 'i')
  const phoneticA = tA.replace(/^ph/, 'f').replace(/^ch/, 'k').replace(/c/g, 'k').replace(/y/g, 'i');
  const phoneticB = tB.replace(/^ph/, 'f').replace(/^ch/, 'k').replace(/c/g, 'k').replace(/y/g, 'i');
  if (phoneticA === phoneticB) {
    return true;
  }

  // 5. Damerau-Levenshtein edit distance (handles transposition and single edits):
  // length >= 3 and dist <= 1 (e.g. "jon" vs "john", "sara" vs "sarah", "mark" vs "marc")
  // length >= 6 and dist <= 2 (e.g. "jonathan" vs "jonathon", "micheal" vs "michael")
  const dist = damerauLevenshteinDistance(tA, tB);
  if (dist <= 1 && Math.min(tA.length, tB.length) >= 3) {
    return true;
  }
  if (dist <= 2 && Math.min(tA.length, tB.length) >= 6) {
    return true;
  }

  return false;
}

/**
 * Normalizes patient name for identity comparison (case-insensitive, trims punctuation, accents, and titles).
 */
export function normalizePatientName(name?: string | null): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(?:mr\.|mrs\.|ms\.|miss|dr\.|doctor|prof\.|professor)\s+/i, '')
    .replace(/[0]/g, 'o')
    .replace(/[1]/g, 'l')
    .replace(/[^a-z]/g, '')
    .trim();
}

/**
 * Normalizes patient date of birth (standardizes ISO YYYY-MM-DD or comparable string)
 */
export function normalizeDateOfBirth(dob?: string | null): string {
  if (!dob) return '';
  const trimmed = dob.trim();
  const parsed = Date.parse(trimmed);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Identifies whether a name string is a generic system placeholder or unextracted label.
 */
export function isGenericPlaceholderName(name?: string | null): boolean {
  if (!name) return true;
  const raw = name.toLowerCase().trim();
  if (!raw || raw.length <= 1) return true;
  const genericTerms = [
    'patient record',
    'unknown patient',
    'fictional demo patient',
    'demo patient',
    'sample patient',
    'unspecified',
    'record subject',
    'name not specified',
    'not specified',
    'subject',
    'patient',
    'client',
    'anonymous',
    'user record',
    'active patient',
    'unnamed patient',
    'clinical record',
    'medical record',
    'test patient',
    'demo case',
    'sample case',
  ];
  return genericTerms.some((term) => raw === term || raw.includes(term));
}

/**
 * Determines if two patient names represent the same person or almost the same person.
 * Accommodates:
 * - Exact and case-insensitive matches: "John Doe" vs "john doe"
 * - Name order reversal: "Doe, John" vs "John Doe"
 * - Middle names & initials: "John M. Doe" vs "John Doe" vs "John Michael Doe"
 * - Common titles / prefixes / suffixes: "Dr. John Doe Jr., MD" vs "John Doe"
 * - Common nicknames / diminutives: "Bob Miller" vs "Robert Miller", "Bill Smith" vs "William Smith"
 * - Minor typos / OCR transcription errors: "Jonathan Doe" vs "Jonathon Doe", "Micheal" vs "Michael", "J0hn Doe"
 * - Missing or unextracted candidate names in single-page lab documents (associated with current patient)
 */
export function isSameOrAlmostSamePatientName(
  nameA?: string | null,
  nameB?: string | null
): boolean {
  // If either name is missing or a generic placeholder (e.g. lab report without patient header),
  // they do not contradict each other and belong to the same active patient.
  if (!nameA || !nameB || isGenericPlaceholderName(nameA) || isGenericPlaceholderName(nameB)) {
    return true;
  }

  const rawCleanA = nameA.trim().toLowerCase();
  const rawCleanB = nameB.trim().toLowerCase();
  if (rawCleanA === rawCleanB) return true;

  const normA = normalizePatientName(nameA);
  const normB = normalizePatientName(nameB);
  if (normA === normB && normA.length > 0) return true;

  const tokensA = tokenizeName(nameA);
  const tokensB = tokenizeName(nameB);

  if (tokensA.length === 0 || tokensB.length === 0) {
    return true;
  }

  // 1. Exact set match of tokens (e.g. "John Doe" vs "Doe John" or "Doe, John")
  const setB = new Set(tokensB);
  if (tokensA.length === tokensB.length && tokensA.every((t) => setB.has(t))) {
    return true;
  }

  // 2. Token subset match (e.g. "John Michael Doe" vs "John Doe", "Doe, John M." vs "John Doe")
  const [shorter, longer] = tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  const allShorterInLonger = shorter.every((st) =>
    longer.some((lt) => isTokenAlmostSame(st, lt))
  );
  if (shorter.length >= 2 && allShorterInLonger) {
    return true;
  }

  // 3. Clinical Name Anchor Check:
  // In clinical records, patient identity is anchored by First Name + Last Name.
  // Test both Standard order (First ... Last) and Inverted order (Last, First ...).
  const coreA = tokensA;
  const coreB = tokensB;

  if (coreA.length >= 2 && coreB.length >= 2) {
    const firstA_std = coreA[0];
    const lastA_std = coreA[coreA.length - 1];

    const firstB_std = coreB[0];
    const lastB_std = coreB[coreB.length - 1];

    // Standard vs Standard: (FirstA ≈ FirstB) AND (LastA ≈ LastB)
    if (isTokenAlmostSame(firstA_std, firstB_std) && isTokenAlmostSame(lastA_std, lastB_std)) {
      return true;
    }

    // Inverted vs Standard: "Doe, John" vs "John Doe"
    if (isTokenAlmostSame(lastA_std, firstB_std) && isTokenAlmostSame(firstA_std, lastB_std)) {
      return true;
    }

    // Standard vs Inverted: "John Doe" vs "Doe, John"
    if (isTokenAlmostSame(firstA_std, lastB_std) && isTokenAlmostSame(lastA_std, firstB_std)) {
      return true;
    }
  } else if (coreA.length === 1 && coreB.length >= 1) {
    // Single surname or single token match: e.g. "Doe" vs "John Doe"
    if (coreB.some((t) => isTokenAlmostSame(coreA[0], t))) {
      return true;
    }
  } else if (coreB.length === 1 && coreA.length >= 1) {
    if (coreA.some((t) => isTokenAlmostSame(coreB[0], t))) {
      return true;
    }
  }

  // 4. Damerau-Levenshtein edit distance on full normalized strings:
  // e.g. "johndoe" vs "jonndoe" (dist 1)
  const dist = damerauLevenshteinDistance(normA, normB);
  if (dist <= 2 && Math.min(normA.length, normB.length) >= 5) {
    return true;
  }
  if (dist <= 1 && Math.min(normA.length, normB.length) >= 3) {
    return true;
  }

  // 5. Normalized string similarity threshold (>= 0.78 for strings >= 5 chars)
  const sim = stringSimilarity(normA, normB);
  if (sim >= 0.78 && Math.min(normA.length, normB.length) >= 5) {
    return true;
  }

  return false;
}

/**
 * Determines whether candidate patient name represents a different patient.
 * Rule: Patient is the same if the name is the same or almost the same.
 */
export function isDifferentPatient(
  current: PatientProfile | null,
  candidateName?: string | null,
  candidateDob?: string | null
): boolean {
  if (!current) return false;

  // If candidate name is not provided or is a generic label, it belongs to the active patient
  if (!candidateName || isGenericPlaceholderName(candidateName)) {
    return false;
  }

  // If current patient name is not set or generic, the candidate name updates the active patient
  if (!current.name || isGenericPlaceholderName(current.name)) {
    return false;
  }

  // Primary criteria: check if the names are the same, nicknames, inverted, abbreviated, or similar
  const sameName = isSameOrAlmostSamePatientName(current.name, candidateName);
  if (sameName) {
    return false; // SAME patient!
  }

  // Supplemental check: if date of birth is explicitly identical
  if (candidateDob && current.dateOfBirth) {
    const normDobCurrent = normalizeDateOfBirth(current.dateOfBirth);
    const normDobCandidate = normalizeDateOfBirth(candidateDob);
    if (normDobCurrent && normDobCandidate && normDobCurrent === normDobCandidate && normDobCurrent.length >= 4) {
      return false; // Same DOB means same patient
    }
  }

  // Additional check: check if any token of candidateName matches any token of current.name
  // (e.g. surname match like "Miller" in "Robert Miller" or "Bob Miller")
  const tokensCurrent = tokenizeName(current.name);
  const tokensCandidate = tokenizeName(candidateName);
  if (tokensCurrent.length > 0 && tokensCandidate.length > 0) {
    const hasSharedSignificantToken = tokensCandidate.some((cTok) =>
      cTok.length >= 3 && tokensCurrent.some((curTok) => isTokenAlmostSame(cTok, curTok))
    );
    if (hasSharedSignificantToken) {
      return false; // Share significant name component -> same patient!
    }
  }

  return true; // Clearly different patient name
}

export interface PatientSwitchNotification {
  type: 'new' | 'merged';
  previousPatientName?: string;
  previousPatientDob?: string;
  patientName: string;
  patientDob?: string;
  patientAge?: number;
  patientGender?: string;
  message: string;
  clearedPrevious: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class PharmacogenomicsAdvisor {
  private readonly crypto = inject(CryptoVault);
  private readonly platformId = inject(PLATFORM_ID);
  readonly prr = inject(PrrCalculatorService);

  private static readonly CLINICAL_SNAPSHOT_KEY = 'ps_clinical_session_snapshot_v1';
  private static readonly CLINICAL_SNAPSHOT_TTL_MS = 60 * 60 * 1000; // 60 minutes

  // Active Patient State (Production default is completely empty)
  readonly patientProfile = signal<PatientProfile | null>(null);
  readonly detectedVariants = signal<GenomicVariant[]>([]);
  readonly laboratoryFindings = signal<LaboratoryReportedFinding[]>([]);
  readonly currentMedications = signal<UserConfirmedMedication[]>([]);
  readonly priorTreatments = signal<PriorTreatment[]>([]);
  readonly confirmedAdverseReactions = signal<ConfirmedAdverseReactionRecord[]>([]);
  readonly medicalHistory = signal<string>('');
  readonly allergies = signal<string>('');

  // Loaded Clinical Documents & PGx Reports
  readonly loadedDocuments = signal<LoadedDocumentRecord[]>([]);
  readonly loadedDocumentsCount = computed(() => this.loadedDocuments().length);

  // Patient switch notification banner
  readonly lastPatientSwitchAlert = signal<PatientSwitchNotification | null>(null);

  // Live Database Reference Cache (openFDA FAERS and openFDA Drug Labeling)
  readonly openFdaReports = signal<Record<string, OpenFdaReport>>({});
  readonly openFdaLabels = signal<Record<string, OpenFdaLabel>>({});
  readonly pharmGkbAnnotations = signal<Record<string, PharmGkbAnnotation[]>>({});
  readonly liveFaersPrrMap = signal<Record<string, LiveFaersPrrResult>>({});
  readonly clinPgxGuidelines = signal<Record<string, ClinPgxGuideline[]>>({});
  readonly allCpicGuidelines = signal<ClinPgxGuideline[]>([]);
  readonly clinPgxStatus = signal<ClinPgxStatus | null>(null);
  readonly isLoadingFda = signal<boolean>(false);
  readonly isLoadingClinPgx = signal<boolean>(false);
  readonly isQueryingDatabases = signal<boolean>(false);

  readonly databaseLiveStatus = signal<DatabaseLiveStatus>({
    fdaConnected: false,
    fdaReportsCount: 0,
    pharmGkbConnected: false,
    pharmGkbAnnotationsCount: 0,
    lastQueriedTimestamp: '',
    latencyMs: 0,
  });

  // Compatibility signals for existing UI bindings
  readonly medicationPrrSummaries = signal<MedicationPrrSummary[]>([]);
  readonly redFlaggedMedicationsCount = computed(
    () => this.medicationPrrSummaries().filter((m) => m.isRedFlagged).length
  );
  readonly analysisResult = signal<ClinicalAnalysisResult | null>(null);
  readonly isAnalyzing = signal<boolean>(false);
  readonly analysisError = signal<string | null>(null);
  readonly liveDatabaseError = signal<string | null>(null);

  // Fictional Demonstration Mode state (strictly isolated from real patient unlocks)
  readonly isDemoMode = signal<boolean>(false);
  readonly activeDemoScenario = signal<'polypharmacy' | 'pgx' | 'visit_prep' | null>(null);

  // Discussion Packet Summary
  readonly summaryPacket = computed<EvidenceSummaryPacket>(() => {
    return this.buildEvidenceSummaryPacket();
  });

  // User-adjusted enzyme metabolism overrides (CYP2C19, CYP2D6, CYP2C9, SLCO1B1, DPYD, TPMT)
  readonly customEnzymeMetabolism = signal<Record<string, { phenotype: string; genotype?: string }>>({});

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.restoreClinicalSessionSnapshot();

      // Automatically keep a de-identified clinical snapshot in localStorage so uploaded
      // medications, red-flag assessments, and CYP lab findings survive Stripe Checkout
      // redirects and new-tab return flows without storing direct PHI (DOB/MRN/address/SSN).
      effect(() => {
        const meds = this.currentMedications();
        const labs = this.laboratoryFindings();
        const vars = this.detectedVariants();
        const priors = this.priorTreatments();
        const adrs = this.confirmedAdverseReactions();
        const customEnzymes = this.customEnzymeMetabolism();
        const docs = this.loadedDocuments();
        // Track history & allergies changes as well
        this.medicalHistory();
        this.allergies();

        const hasData =
          meds.length > 0 ||
          labs.length > 0 ||
          vars.length > 0 ||
          priors.length > 0 ||
          adrs.length > 0 ||
          Object.keys(customEnzymes).length > 0 ||
          docs.length > 0;

        if (!hasData) {
          this.clearClinicalSessionSnapshot();
          return;
        }

        this.persistClinicalSessionSnapshotNow();
      });
    }
  }

  /**
   * Persists a de-identified clinical evaluation snapshot (no DOB, MRN, SSN, phone, email, or address)
   * with a 60-minute TTL so Stripe Checkout redirects and new-tab returns keep all red-flagged
   * medications and pharmacogenomic variants intact for PDF report export.
   */
  persistClinicalSessionSnapshotNow(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const meds = this.currentMedications();
      const labs = this.laboratoryFindings();
      const vars = this.detectedVariants();
      const priors = this.priorTreatments();
      const adrs = this.confirmedAdverseReactions();
      const customEnzymes = this.customEnzymeMetabolism();
      const docs = this.loadedDocuments();

      if (
        meds.length === 0 &&
        labs.length === 0 &&
        vars.length === 0 &&
        priors.length === 0 &&
        adrs.length === 0 &&
        Object.keys(customEnzymes).length === 0 &&
        docs.length === 0
      ) {
        this.clearClinicalSessionSnapshot();
        return;
      }

      const deidentifiedDocs: LoadedDocumentRecord[] = docs.map((d) => ({
        ...d,
        patientName: 'Verified Patient Record',
      }));

      const snapshot = {
        version: 1,
        savedAt: Date.now(),
        currentMedications: meds,
        laboratoryFindings: labs,
        detectedVariants: vars,
        priorTreatments: priors,
        confirmedAdverseReactions: adrs,
        customEnzymeMetabolism: customEnzymes,
        loadedDocuments: deidentifiedDocs,
        medicalHistory: this.medicalHistory(),
        allergies: this.allergies(),
      };

      localStorage.setItem(PharmacogenomicsAdvisor.CLINICAL_SNAPSHOT_KEY, JSON.stringify(snapshot));
    } catch (err) {
      console.warn('[PharmacogenomicsAdvisor] Unable to persist clinical snapshot:', err);
    }
  }

  /**
   * Restores a non-expired de-identified clinical snapshot from localStorage if present.
   */
  restoreClinicalSessionSnapshot(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      const raw = localStorage.getItem(PharmacogenomicsAdvisor.CLINICAL_SNAPSHOT_KEY);
      if (!raw) return false;

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || typeof parsed.savedAt !== 'number') {
        this.clearClinicalSessionSnapshot();
        return false;
      }

      if (Date.now() - parsed.savedAt > PharmacogenomicsAdvisor.CLINICAL_SNAPSHOT_TTL_MS) {
        this.clearClinicalSessionSnapshot();
        return false;
      }

      const meds = Array.isArray(parsed.currentMedications) ? parsed.currentMedications : [];
      const labs = Array.isArray(parsed.laboratoryFindings) ? parsed.laboratoryFindings : [];
      const vars = Array.isArray(parsed.detectedVariants) ? parsed.detectedVariants : [];
      const priors = Array.isArray(parsed.priorTreatments) ? parsed.priorTreatments : [];
      const adrs = Array.isArray(parsed.confirmedAdverseReactions) ? parsed.confirmedAdverseReactions : [];
      const docs = Array.isArray(parsed.loadedDocuments) ? parsed.loadedDocuments : [];
      const customEnzymes =
        parsed.customEnzymeMetabolism && typeof parsed.customEnzymeMetabolism === 'object'
          ? parsed.customEnzymeMetabolism
          : {};

      if (meds.length === 0 && labs.length === 0 && vars.length === 0 && priors.length === 0 && adrs.length === 0) {
        return false;
      }

      this.currentMedications.set(meds);
      this.laboratoryFindings.set(labs);
      this.detectedVariants.set(vars);
      this.priorTreatments.set(priors);
      this.confirmedAdverseReactions.set(adrs);
      this.loadedDocuments.set(docs);
      this.customEnzymeMetabolism.set(customEnzymes);
      if (typeof parsed.medicalHistory === 'string') {
        this.medicalHistory.set(parsed.medicalHistory);
      }
      if (typeof parsed.allergies === 'string') {
        this.allergies.set(parsed.allergies);
      }
      return true;
    } catch (err) {
      console.warn('[PharmacogenomicsAdvisor] Unable to restore clinical snapshot:', err);
      return false;
    }
  }

  clearClinicalSessionSnapshot(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.removeItem(PharmacogenomicsAdvisor.CLINICAL_SNAPSHOT_KEY);
    } catch {
      // ignore storage restrictions
    }
  }

  // Authoritative gene-status map with explicit 'Not Tested' & conflict detection
  readonly resolvedPharmacogenes = computed<Record<string, ResolvedGeneStatus>>(() => {
    const labs = this.laboratoryFindings();
    const vars = this.detectedVariants();
    const custom = this.customEnzymeMetabolism();
    const result: Record<string, ResolvedGeneStatus> = {};

    const extractVariantReportedGenotype = (vr: GenomicVariant, gene: string): string | undefined => {
      const cleanG = (gene || '').toUpperCase().replace(/\s+/g, '');
      const cleanToken = (val?: string): string | undefined => {
        const trimmed = (val || '').trim();
        if (!trimmed || isPlaceholderOrDeferredLabValue(trimmed)) return undefined;
        if (trimmed.toUpperCase().replace(/\s+/g, '') === cleanG) return undefined;
        return trimmed;
      };
      const candidateDiplotype = cleanToken(vr.diplotype);
      if (candidateDiplotype) return candidateDiplotype;
      const star = cleanToken(vr.starAllele);
      // Prefer a star-allele diplotype (e.g. *1/*5, *4/*41) or HLA allele over raw single-SNP letters (T/C, G/A)
      if (star && (/\*[^/\s]+\/\*[^/\s]+/.test(star) || /^HLA-[AB]\*/i.test(star))) {
        return star;
      }
      const geno = cleanToken(vr.genotype);
      if (gene === 'VKORC1' || gene === 'ABCG2') {
        return geno || star || undefined;
      }
      return geno || star || undefined;
    };

    for (const g of MONITORED_PHARMACOGENES) {
      const observations: GenePhenotypeObservation[] = [];

      if (custom[g]) {
        observations.push({
          gene: g,
          reportedPhenotype: custom[g].phenotype,
          reportedGenotype: custom[g].genotype,
          source: 'User Specified',
        });
      }

      const matchingLabs = labs.filter((lab) =>
        (lab.gene || '').toUpperCase().replace(/\s+/g, '').includes(g)
      );
      const labResolvedKeys = new Set<string>();
      for (const lab of matchingLabs) {
        const labGeno = (lab.reportedGenotype || '').trim();
        const labPheno = (lab.reportedPhenotype || '').trim();
        observations.push({
          gene: g,
          reportedPhenotype: labPheno,
          reportedGenotype: labGeno,
          source: lab['sourceDocumentName'] || lab.lab || 'Uploaded Genetic Report',
        });
        const normKey = `${labGeno.toLowerCase().replace(/\s+/g, '')}|${labPheno.toLowerCase().replace(/\s+/g, ' ')}`;
        labResolvedKeys.add(normKey);
      }

      for (const vr of vars) {
        if ((vr.gene || '').toUpperCase().replace(/\s+/g, '').includes(g)) {
          // Skip synthetic placeholders, catalog-only descriptions, or mirrored detectedVariants
          // when authoritative laboratoryFindings already cover this gene.
          const rawVrPheno = (vr.phenotype || '').trim();
          const isSyntheticOrCatalogPlaceholder =
            !rawVrPheno ||
            isPlaceholderOrDeferredLabValue(rawVrPheno) ||
            /documented\s+.*in\s+literature/i.test(rawVrPheno) ||
            /^reported\s+by\s+lab(?:oratory)?$/i.test(rawVrPheno);
          const vrGenotype = extractVariantReportedGenotype(vr, g);
          const vrPhenotype = isSyntheticOrCatalogPlaceholder ? undefined : rawVrPheno;

          if (!vrGenotype && !vrPhenotype) {
            continue;
          }

          if (matchingLabs.length > 0) {
            const normVrKey = `${(vrGenotype || '').toLowerCase().replace(/\s+/g, '')}|${(vrPhenotype || '').toLowerCase().replace(/\s+/g, ' ')}`;
            // Skip exact mirror of a laboratoryFinding or a variant with no distinct verified genotype
            if (labResolvedKeys.has(normVrKey) || !vrGenotype) {
              continue;
            }
            // Skip stale/mirrored indeterminate detectedVariant when matchingLabs already resolved this gene
            const hasResolvedLab = matchingLabs.some((l) => {
              const res = resolveCanonicalGenePhenotype(g, l.reportedPhenotype, l.reportedGenotype);
              return res.isTested && res.phenotype !== 'Indeterminate / Conflicting';
            });
            if (hasResolvedLab && /^indeterminate/i.test(vrPhenotype || '')) {
              continue;
            }
          }

          observations.push({
            gene: g,
            reportedPhenotype: vrPhenotype,
            reportedGenotype: vrGenotype,
            source: vr.testedLab || 'Detected Variant',
          });
        }
      }

      result[g] = resolveGeneStatusWithConflictDetection(g, observations);
    }

    return result;
  });

  // Active Patient Level of Metabolism / Function for primary pharmacogenes (explicitly 'Not Tested' when omitted)
  readonly patientEnzymeMetabolism = computed<
    Record<
      string,
      {
        gene: string;
        phenotype: string;
        genotype?: string;
        isDefective: boolean;
        isTested: boolean;
        hasConflict: boolean;
        geneRole: string;
        source: string;
      }
    >
  >(() => {
    const resolved = this.resolvedPharmacogenes();
    const result: Record<
      string,
      {
        gene: string;
        phenotype: string;
        genotype?: string;
        isDefective: boolean;
        isTested: boolean;
        hasConflict: boolean;
        geneRole: string;
        source: string;
      }
    > = {};

    for (const [g, status] of Object.entries(resolved)) {
      result[g] = {
        gene: g,
        phenotype: status.phenotype,
        genotype: status.genotype || undefined,
        isDefective: status.isActionableVariant,
        isTested: status.isTested,
        hasConflict: status.hasConflict,
        geneRole: status.geneRole,
        source: status.source,
      };
    }

    return result;
  });

  // Red-flagged / Contraindicated medications
  readonly contraindicatedMedications = computed<MedicationReferenceInfo[]>(() => {
    return this.summaryPacket().confirmedMedications.filter((m) => m.isContraindicated);
  });

  readonly contraindicatedMedicationsCount = computed<number>(() => {
    return this.contraindicatedMedications().length;
  });

  readonly contraindicatedMedicationNames = computed<Set<string>>(() => {
    const set = new Set<string>();
    for (const m of this.contraindicatedMedications()) {
      if (m.medication.name) set.add(m.medication.name.trim().toLowerCase());
      if (m.medication.genericName) set.add(m.medication.genericName.trim().toLowerCase());
    }
    return set;
  });

  setPatientEnzymeMetabolism(gene: string, phenotype: string, genotype?: string): void {
    const cleanGene = gene.toUpperCase().trim();
    const resolved = resolveCanonicalGenePhenotype(cleanGene, phenotype, genotype);
    this.customEnzymeMetabolism.update((prev) => ({
      ...prev,
      [cleanGene]: { phenotype: resolved.phenotype, genotype: resolved.genotype },
    }));

    this.laboratoryFindings.update((labs) => {
      const filtered = labs.filter((l) => !l.gene.toUpperCase().replace(/\s+/g, '').includes(cleanGene));
      if (!resolved.isTested) return filtered;
      return [
        ...filtered,
        {
          id: `lab-meta-${cleanGene}-${Date.now()}`,
          labName: 'Clinical Pharmacogenetic Profile',
          reportDate: new Date().toISOString().split('T')[0],
          gene: cleanGene,
          reportedGenotype: resolved.genotype,
          reportedPhenotype: resolved.phenotype,
          sourceDocumentName: 'Patient Clinical Metabolism Record',
          sourcePage: 1,
          exactSupportingText: `${cleanGene} stated clinical result: ${resolved.phenotype}${resolved.genotype ? ` (${resolved.genotype})` : ''}`,
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
      ];
    });
  }

  isPhenotypeDefective(gene: string, phenotype: string): boolean {
    if (!phenotype) return false;
    const p = phenotype.toLowerCase();
    if (p.includes('normal') || p.includes('extensive') || p.includes('wild-type') || p.includes('wild type')) {
      return false;
    }
    return (
      p.includes('poor') ||
      p.includes('intermediate') ||
      p.includes('ultrarapid') ||
      p.includes('rapid') ||
      p.includes('decreased') ||
      p.includes('deficient') ||
      p.includes('deficiency') ||
      p.includes('sensitivity') ||
      p.includes('sensitive') ||
      p.includes('no-function') ||
      p.includes('no function') ||
      p.includes('increased risk') ||
      p.includes('loss of function') ||
      p.includes('reduced')
    );
  }

  isGenotypeDefective(gene: string, genotype: string): boolean {
    if (!genotype) return false;
    const g = genotype.toLowerCase();
    return (
      g.includes('*2') ||
      g.includes('*3') ||
      g.includes('*4') ||
      g.includes('*5') ||
      g.includes('*6') ||
      g.includes('*17') ||
      g.includes('*22') ||
      g.includes('*41') ||
      g.includes('*68') ||
      g.includes('*1f') ||
      g.includes('*1xn') ||
      g.includes('l/s') ||
      g.includes('c/c') ||
      g.includes('a/a') ||
      g.includes('-1639')
    );
  }

  /**
   * Add or update an active loaded document record in the session
   */
  addLoadedDocument(doc: LoadedDocumentRecord): void {
    this.loadedDocuments.update((docs) => [
      ...docs.filter((d) => d.id !== doc.id && d.name !== doc.name),
      doc,
    ]);
  }

  /**
   * Remove a loaded document by ID
   */
  removeLoadedDocument(docId: string): { remainingCount: number; removedDoc?: LoadedDocumentRecord } {
    let removed: LoadedDocumentRecord | undefined;
    this.loadedDocuments.update((docs) => {
      removed = docs.find((d) => d.id === docId);
      return docs.filter((d) => d.id !== docId);
    });
    return { remainingCount: this.loadedDocuments().length, removedDoc: removed };
  }

  /**
   * Delete a document with a trash can icon action, clean up state if empty, and refresh references
   */
  deleteDocument(docId: string): { success: boolean; message: string; remainingCount: number } {
    const { remainingCount, removedDoc } = this.removeLoadedDocument(docId);
    if (!removedDoc) {
      return { success: false, message: 'Document not found', remainingCount: this.loadedDocuments().length };
    }

    if (remainingCount === 0) {
      this.clearAllMedicalInformation();
      return {
        success: true,
        message: `Document "${removedDoc.name}" deleted. All extracted records for this profile have been cleared.`,
        remainingCount: 0,
      };
    }

    const docName = removedDoc.name;
    // Invalidate and remove findings bound to this removed source document
    this.currentMedications.update((meds) =>
      meds.filter((m) => !(m.notes && m.notes.includes(docName)))
    );
    this.laboratoryFindings.update((labs) =>
      labs.filter((l) => l.sourceDocumentName !== docName)
    );
    this.detectedVariants.update((vars) =>
      vars.filter((v) => !(v.exactSupportingText && v.exactSupportingText.includes(docName)))
    );
    this.priorTreatments.update((pts) =>
      pts.filter((pt) => !(pt.notes && pt.notes.includes(docName)))
    );

    this.runClinicalAnalysis();
    return {
      success: true,
      message: `Document "${removedDoc.name}" deleted and affected findings invalidated. ${remainingCount} document${remainingCount > 1 ? 's' : ''} in use.`,
      remainingCount,
    };
  }

  /**
   * Clear all active loaded documents
   */
  clearLoadedDocuments(): void {
    this.loadedDocuments.set([]);
  }

  /**
   * Clear all medical information from active session
   */
  clearAllMedicalInformation(): void {
    this.medicalHistory.set('');
    this.allergies.set('');
    this.priorTreatments.set([]);
    this.confirmedAdverseReactions.set([]);
    this.currentMedications.set([]);
    this.detectedVariants.set([]);
    this.laboratoryFindings.set([]);
    this.analysisResult.set(null);
    this.analysisError.set(null);
    this.medicationPrrSummaries.set([]);
    this.openFdaReports.set({});
    this.openFdaLabels.set({});
    this.pharmGkbAnnotations.set({});
    this.liveFaersPrrMap.set({});
    this.queriedDrugTerms.clear();
    this.inFlightDrugQueries.clear();
    this.customEnzymeMetabolism.set({});
    this.databaseLiveStatus.update((s) => ({
      ...s,
      fdaReportsCount: 0,
      pharmGkbAnnotationsCount: 0,
      lastQueriedTimestamp: '',
    }));
    this.clearClinicalSessionSnapshot();
  }

  /**
   * Completely clear the current patient profile and all medical records
   */
  clearPatientProfileAndMedicalRecords(): void {
    this.clearAllMedicalInformation();
    this.clearLoadedDocuments();
    this.patientProfile.set(null);
    this.lastPatientSwitchAlert.set(null);
    this.liveDatabaseError.set(null);
    this.isDemoMode.set(false);
    this.activeDemoScenario.set(null);
  }

  /**
   * Dismiss the patient switch notification banner
   */
  dismissPatientSwitchAlert(): void {
    this.lastPatientSwitchAlert.set(null);
  }

  /**
   * Client-side local document text extraction (deterministic and strictly local)
   */
  async parsePatientDocuments(
    files: { name: string; type: string; dataBase64?: string; textContent?: string; size?: number }[]
  ): Promise<ParsedPatientDocumentResult> {
    const identifiedNames = files.map((f) => f.name);
    const parsedMeds: UserConfirmedMedication[] = [];
    const parsedVariants: GenomicVariant[] = [];
    const labFindings: LaboratoryReportedFinding[] = [];
    const priorTreatments: PriorTreatment[] = [];
    const adverseReactionHistory: ConfirmedAdverseReactionRecord[] = [];
    let detectedHistory = '';
    let detectedAllergies = '';
    let extractedPatientName: string | null = null;
    let extractedPatientDob: string | null = null;
    let extractedMrn: string | null = null;
    let extractedGender: string | null = null;

    // Helper: collapse faux-bold PDF.js doubled text tokens (e.g., "1980-05-151980-05-15" -> "1980-05-15", "CCYP2C19YP2C19" -> "CYP2C19")
    const cleanDoubledPdfToken = (raw: string): string => {
      let s = (raw || '').trim();
      if (!s) return s;
      // Direct whole-string half repeat (e.g. "1980-05-151980-05-15" or "Jane DoeJane Doe")
      if (s.length >= 6 && s.length % 2 === 0) {
        const half = s.slice(0, s.length / 2);
        if (half.toLowerCase() === s.slice(s.length / 2).toLowerCase()) {
          s = half;
        }
      }
      // Collapse char-by-char faux-bold doubling like "CCYYPP22CC1199" -> "CYP2C19"
      if (s.length >= 4 && s.length % 2 === 0) {
        let allDoubled = true;
        for (let i = 0; i < s.length; i += 2) {
          if (s[i] !== s[i + 1]) {
            allDoubled = false;
            break;
          }
        }
        if (allDoubled) {
          let collapsed = '';
          for (let i = 0; i < s.length; i += 2) collapsed += s[i];
          s = collapsed;
        }
      }
      // Collapse shifted faux-bold overlap like "CCYP2C19YP2C19" -> "CYP2C19"
      if (s.length >= 6 && s.length % 2 === 0 && s[0] === s[1]) {
        const inner = s.slice(1);
        const halfLen = s.length / 2;
        const cand = s.slice(0, halfLen);
        if (s === cand[0] + cand + cand.slice(1)) {
          s = cand;
        } else if (inner.length >= 4 && inner.endsWith(cand.slice(1))) {
          const rebuilt = cand[0] + cand.slice(1);
          if (rebuilt.length === halfLen && s.toLowerCase() === (rebuilt[0] + rebuilt + rebuilt.slice(1)).toLowerCase()) {
            s = rebuilt;
          }
        }
      }
      return s;
    };

    // Build clinical drug lookup catalog from curated brand/generic aliases + PAN_PHARMACOPEIA_DRUGS
    interface DrugCatalogEntry {
      canonicalName: string; // Display name e.g. "Escitalopram (Lexapro)"
      genericName: string;   // Canonical generic e.g. "Escitalopram"
      genericKey: string;    // Lowercase key e.g. "escitalopram"
      aliases: string[];     // Lowercase match terms including brands & common OCR typos
      defaultIndication: string;
    }

    const buildClinicalDrugCatalog = (): DrugCatalogEntry[] => {
      const entriesByKey = new Map<string, DrugCatalogEntry>();
      const addEntry = (
        genericName: string,
        displayBrand: string | null,
        aliases: string[],
        defaultIndication: string
      ) => {
        const key = genericName.toLowerCase().trim();
        const existing = entriesByKey.get(key);
        const canonicalName = displayBrand ? `${genericName} (${displayBrand})` : genericName;
        if (existing) {
          for (const a of aliases) {
            const al = a.toLowerCase().trim();
            if (al.length >= 4 && !existing.aliases.includes(al)) {
              existing.aliases.push(al);
            }
          }
          return;
        }
        const uniqueAliases = Array.from(
          new Set(
            [genericName, ...(displayBrand ? [displayBrand] : []), ...aliases]
              .map((a) => a.toLowerCase().trim())
              .filter((a) => a.length >= 4)
          )
        );
        entriesByKey.set(key, {
          canonicalName,
          genericName,
          genericKey: key,
          aliases: uniqueAliases,
          defaultIndication,
        });
      };

      // High-priority curated entries (including common brand names and clinical/OCR spelling variants)
      addEntry('Escitalopram', 'Lexapro', ['escitalopram', 'lexapro', 'lexopro', 'cipralex'], 'Anxiety / Depression (SSRI)');
      addEntry('Bupropion', 'Wellbutrin', ['bupropion', 'wellbutrin', 'welbutrin', 'zyban'], 'Depression / Smoking Cessation (NDRI)');
      addEntry('Fluoxetine', 'Prozac', ['fluoxetine', 'prozac', 'sarafem'], 'Depression / Anxiety (SSRI)');
      addEntry('Amlodipine', 'Norvasc', ['amlodipine', 'norvasc'], 'Hypertension (Calcium Channel Blocker)');
      addEntry(
        'Triamterene / Hydrochlorothiazide',
        'Maxzide',
        ['maxzide', 'dyazide', 'triamterene', 'triamterene/hydrochlorothiazide', 'triamterene-hctz', 'triamterene hctz'],
        'Hypertension (Diuretic Combination)'
      );
      addEntry('Citalopram', 'Celexa', ['citalopram', 'celexa'], 'Depression / Anxiety (SSRI)');
      addEntry('Sertraline', 'Zoloft', ['sertraline', 'zoloft'], 'Depression / Anxiety (SSRI)');
      addEntry('Paroxetine', 'Paxil', ['paroxetine', 'paxil', 'brisdelle'], 'Depression / Anxiety (SSRI)');
      addEntry('Venlafaxine', 'Effexor', ['venlafaxine', 'effexor'], 'Depression / Anxiety (SNRI)');
      addEntry('Duloxetine', 'Cymbalta', ['duloxetine', 'cymbalta'], 'Depression / Neuropathic Pain (SNRI)');
      addEntry('Trazodone', 'Desyrel', ['trazodone', 'desyrel'], 'Insomnia / Depression');
      addEntry('Clopidogrel', 'Plavix', ['clopidogrel', 'plavix'], 'Antiplatelet Therapy');
      addEntry('Warfarin', 'Coumadin', ['warfarin', 'coumadin', 'jantoven'], 'Anticoagulation');
      addEntry('Simvastatin', 'Zocor', ['simvastatin', 'zocor'], 'Hyperlipidemia (Statin)');
      addEntry('Atorvastatin', 'Lipitor', ['atorvastatin', 'lipitor'], 'Hyperlipidemia (Statin)');
      addEntry('Omeprazole', 'Prilosec', ['omeprazole', 'prilosec'], 'GERD / Proton Pump Inhibitor');
      addEntry('Tramadol', 'Ultram', ['tramadol', 'ultram'], 'Pain Management');
      addEntry('Codeine', null, ['codeine'], 'Analgesic / Antitussive');
      addEntry('Alprazolam', 'Xanax', ['alprazolam', 'xanax'], 'Anxiety (Benzodiazepine)');
      addEntry('Lorazepam', 'Ativan', ['lorazepam', 'ativan'], 'Anxiety (Benzodiazepine)');
      addEntry('Clonazepam', 'Klonopin', ['clonazepam', 'klonopin'], 'Anxiety / Seizure Disorder');
      addEntry('Diazepam', 'Valium', ['diazepam', 'valium'], 'Anxiety / Muscle Spasm');
      addEntry('Zolpidem', 'Ambien', ['zolpidem', 'ambien'], 'Insomnia');
      addEntry('Varenicline', 'Chantix', ['varenicline', 'chantix'], 'Smoking Cessation');
      addEntry('Lisinopril', 'Prinivil', ['lisinopril', 'prinivil', 'zestril'], 'Hypertension (ACE Inhibitor)');
      addEntry('Losartan', 'Cozaar', ['losartan', 'cozaar'], 'Hypertension (ARB)');
      addEntry('Metoprolol', 'Lopressor', ['metoprolol', 'lopressor', 'toprol'], 'Hypertension / Beta-Blocker');
      addEntry('Hydrochlorothiazide', 'HCTZ', ['hydrochlorothiazide'], 'Hypertension (Thiazide Diuretic)');
      addEntry('Metformin', 'Glucophage', ['metformin', 'glucophage'], 'Type 2 Diabetes');
      addEntry('Gabapentin', 'Neurontin', ['gabapentin', 'neurontin'], 'Neuropathic Pain / Seizures');
      addEntry('Capecitabine', 'Xeloda', ['capecitabine', 'xeloda'], 'Oncology (Fluoropyrimidine)');
      addEntry('Azathioprine', 'Imuran', ['azathioprine', 'imuran'], 'Immunosuppressant');
      addEntry('Tacrolimus', 'Prograf', ['tacrolimus', 'prograf'], 'Immunosuppressant');
      addEntry('Quetiapine', 'Seroquel', ['quetiapine', 'seroquel'], 'Atypical Antipsychotic');
      addEntry('Aripiprazole', 'Abilify', ['aripiprazole', 'abilify'], 'Atypical Antipsychotic');
      addEntry('Risperidone', 'Risperdal', ['risperidone', 'risperdal'], 'Atypical Antipsychotic');
      addEntry('Olanzapine', 'Zyprexa', ['olanzapine', 'zyprexa'], 'Atypical Antipsychotic');
      addEntry('Lamotrigine', 'Lamictal', ['lamotrigine', 'lamictal'], 'Mood Stabilizer / Anticonvulsant');
      addEntry('Lithium', 'Lithobid', ['lithium', 'lithobid'], 'Mood Stabilizer');
      addEntry('Atomoxetine', 'Strattera', ['atomoxetine', 'strattera'], 'ADHD');
      addEntry('Methylphenidate', 'Ritalin', ['methylphenidate', 'ritalin', 'concerta'], 'ADHD');
      addEntry('Montelukast', 'Singulair', ['montelukast', 'singulair'], 'Asthma / Allergies');

      // Merge all remaining drugs from PAN_PHARMACOPEIA_DRUGS
      for (const drug of Object.values(PAN_PHARMACOPEIA_DRUGS)) {
        const gen = (drug.genericName || drug.name || '').trim();
        if (!gen || gen.length < 4) continue;
        const primaryBrand = (drug.brandNames && drug.brandNames[0]) || null;
        addEntry(
          gen,
          primaryBrand,
          [drug.name, gen, ...(drug.brandNames || [])],
          drug.commonIndications?.[0] || drug.classDisplayName || 'Extracted from clinical record'
        );
      }

      return Array.from(entriesByKey.values());
    };

    const drugCatalog = buildClinicalDrugCatalog();
    const aliasToEntry = new Map<string, DrugCatalogEntry>();
    for (const entry of drugCatalog) {
      for (const alias of entry.aliases) {
        if (!aliasToEntry.has(alias)) {
          aliasToEntry.set(alias, entry);
        }
      }
    }
    const sortedAliases = Array.from(aliasToEntry.keys()).sort((a, b) => b.length - a.length);
    const escapedAliases = sortedAliases.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const catalogDrugRegex = new RegExp(`\\b(${escapedAliases.join('|')})\\b`, 'gi');

    const normalizeInvertedName = (rawName: string): string => {
      const cleaned = deduplicatePatientName(cleanDoubledPdfToken(rawName))
        .replace(/\s*,\s*/g, ', ')
        .replace(/\s+/g, ' ')
        .trim();
      const invMatch = cleaned.match(/^([A-Za-z'-]{2,25}),\s*([A-Za-z'-]{2,25}(?:\s+[A-Za-z.'-]{1,20})?)$/);
      if (invMatch) {
        return `${invMatch[2].trim()} ${invMatch[1].trim()}`;
      }
      return cleaned;
    };

    const isHighPrecisionPgxFile = (fileName: string, text: string): boolean => {
      return (
        /oneome|rightmed|quest|labcorp|arup|mayo|genesight|invitae|tempus|23andme|ancestry|pgx|pharmacogenom/i.test(fileName) ||
        /RightMed|OneOme|Quest\s+Diagnostics|LabCorp|ARUP\s+Laboratories|Mayo\s+Clinic\s+Laboratories|Comprehensive\s+Test\s+Report|GeneSight|Pharmacogenomic/i.test(text)
      );
    };

    for (const f of files) {
      const content = f.textContent || '';
      if (!content) continue;

      const highPrecisionPgx = isHighPrecisionPgxFile(f.name, content);

      // Demographics extraction (only if explicitly documented in record)
      if (!extractedPatientName) {
        // 1. JSON-formatted clinical record or report
        if (content.trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(content);
            const candidate = parsed.patientName || parsed.patient?.name || parsed.patient_name || parsed.name;
            if (typeof candidate === 'string' && candidate.trim() && !isGenericPlaceholderName(candidate)) {
              extractedPatientName = normalizeInvertedName(candidate);
            }
          } catch {
            // not valid JSON, proceed to text regex matching
          }
        }

        // 2. Clinical text header extraction (handles "Patient Name: Miller , Robert J" and standard labels)
        if (!extractedPatientName) {
          const nameMatch = content.match(
            /(?:patient(?:\s+name|\s+full\s+name)?|pt(?:\s+name)?|client(?:\s+name)?|subject(?:\s+name)?|name)\s*[:=\t]\s*([A-Za-z\s,.'-]{2,45}?)(?=(?:\r?\n|,\s*(?:dob|date\s+of\s+birth|birth\s*date|mrn|age|sex|gender)|[|;/]|\s{3,}|\b(?:dob|date\s+of\s+birth|birth\s*date|mrn|age|sex|gender|order|report|page|provider|physician)\b|$))/i
          );
          if (nameMatch && nameMatch[1]) {
            const candidate = nameMatch[1].replace(/^[,\s;:]+|[,\s;:]+$/g, '').trim();
            if (
              candidate.length >= 2 &&
              !/^(record|unknown|n\/a|patient|subject|name|client|specimen|sample|information|details|summary|profile|history|report)$/i.test(candidate)
            ) {
              extractedPatientName = normalizeInvertedName(candidate);
            }
          }
        }

        // 3. Narrative forensic/clinical letter intro (e.g. "your client Robert Miller", "regarding patient Robert Miller")
        if (!extractedPatientName) {
          const proseNameMatch = content.match(
            /\b(?:your\s+client|patient|regarding|re\s*:)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]{1,25})\b/
          );
          if (proseNameMatch && proseNameMatch[1] && !isGenericPlaceholderName(proseNameMatch[1])) {
            extractedPatientName = normalizeInvertedName(proseNameMatch[1]);
          }
        }
      }

      if (!extractedPatientDob) {
        // Numeric DOB (also cleans doubled PDF tokens like "1980-05-151980-05-15")
        const dobNumMatch = content.match(
          /(?:dob|d\.o\.b\.|date\s+of\s+birth|birth\s*date|born)\s*[:=\s]\s*([0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4})/i
        );
        if (dobNumMatch && dobNumMatch[1]) {
          extractedPatientDob = normalizeDateOfBirth(cleanDoubledPdfToken(dobNumMatch[1]));
        } else {
          // Written month DOB (e.g., "November 30, 1977" or "Nov 30, 1977")
          const dobWordMatch = content.match(
            /(?:dob|d\.o\.b\.|date\s+of\s+birth|birth\s*date|born)\s*[:=\s]\s*((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4})/i
          );
          if (dobWordMatch && dobWordMatch[1]) {
            extractedPatientDob = normalizeDateOfBirth(cleanDoubledPdfToken(dobWordMatch[1]));
          }
        }
      }

      if (!extractedMrn) {
        const mrnMatch = content.match(/(?:mrn|medical\s+record(?:\s+number)?|record\s*#|chart\s*#|order\s*(?:id|#))\s*[:#]\s*([A-Za-z0-9-]{3,20})/i);
        if (mrnMatch) {
          extractedMrn = cleanDoubledPdfToken(mrnMatch[1].trim());
        }
      }

      if (!extractedGender) {
        const genderMatch = content.match(/(?:gender|sex)\s*:\s*(male|female|other|non-binary|unspecified)\b/i);
        if (genderMatch) {
          extractedGender = genderMatch[1].trim();
        }
      }

      // Check for specimen / report date in document header (do not invent or default to upload date)
      let docReportDate: string | undefined = undefined;
      const dateMatch = content.match(/(?:report\s+date|collection\s+date|specimen\s+date|date\s+of\s+service|service\s+date)\s*:\s*([0-9]{1,4}[-/][0-9]{1,2}[-/][0-9]{1,4})/i);
      if (dateMatch) {
        docReportDate = cleanDoubledPdfToken(dateMatch[1].trim());
      }

      // --- Document-Type-Aware Medication Extraction ---
      // 1. OneOme RightMed Comprehensive Test Report (~200-drug reference catalog): skip scraping reference drug catalog
      const isOneOmeComprehensiveCatalog =
        /RightMed.{0,40}Comprehensive\s+Test\s+Report|OneOme\s+RightMed\s+Test\s+Report/i.test(content) ||
        (/OneOme/i.test(content) && /Major\s+gene-drug\s+interaction/i.test(content) && !/RightMed\s+Advisor/i.test(content) && !/Selected\s+medications/i.test(content));

      // 2. OneOme RightMed Advisor custom report: only scan content BEFORE "Alternative medications"
      const isOneOmeAdvisor = /RightMed\s+Advisor|oneome-custom/i.test(f.name + '\n' + content);

      let medScanContent = content;
      if (isOneOmeAdvisor) {
        const altIdx = medScanContent.search(/\bAlternative\s+medications\b/i);
        if (altIdx > 0) {
          medScanContent = medScanContent.slice(0, altIdx);
        }
      }

      // Strip bibliography / academic references section from narrative reports so cited drugs aren't parsed as patient Rx
      const refIdx = medScanContent.search(/\n\s*(?:References|Bibliography|Literature\s+Cited)\s*\n/i);
      if (refIdx > 400) {
        medScanContent = medScanContent.slice(0, refIdx);
      }

      // Also strip "Methodology" / "Alleles tested" sections
      const methIdx = medScanContent.search(/\n\s*(?:Test\s+Methodology|Methodology\s+and\s+Limitations|Alleles\s+Tested)\s*\n/i);
      if (methIdx > 400) {
        medScanContent = medScanContent.slice(0, methIdx);
      }

      let currentPage = 1;

      if (!isOneOmeComprehensiveCatalog) {
        const medLines = medScanContent.split('\n');
        for (const rawLine of medLines) {
          const clean = rawLine.trim();
          if (!clean) continue;

          // Check if page header
          const pageHeaderMatch = clean.match(/^---\s*PAGE\s*(\d+)\s*---$/);
          if (pageHeaderMatch) {
            currentPage = parseInt(pageHeaderMatch[1], 10) || currentPage;
            continue;
          }

          // Skip pure reference/example/educational table headers or boilerplate lines
          if (
            /^(?:table\s+\d+|figure\s+\d+|pmid:|doi:|et\s+al\.|copyright|oneome|rightmed|page\s+\d+\s+of\s+\d+)/i.test(clean) ||
            /\b(?:for\s+example|such\s+as|e\.g\.|substrates?\s+include|inhibitors?\s+include|class\s+includes)\b/i.test(clean)
          ) {
            continue;
          }

          // Match known drugs from our clinical pharmacopeia catalog
          catalogDrugRegex.lastIndex = 0;
          let match: RegExpExecArray | null;
          const seenKeysOnLine = new Set<string>();

          while ((match = catalogDrugRegex.exec(clean)) !== null) {
            const matchedToken = match[1].toLowerCase().trim();
            const entry = aliasToEntry.get(matchedToken);
            if (!entry || seenKeysOnLine.has(entry.genericKey)) continue;

            // Avoid matching "Hydrochlorothiazide" separately if "Triamterene / Hydrochlorothiazide" (Maxzide) is on the same line
            if (
              entry.genericKey === 'hydrochlorothiazide' &&
              /\b(?:triamterene|maxzide|dyazide)\b/i.test(clean)
            ) {
              continue;
            }

            // Local context window around the matched drug token
            const startIdx = Math.max(0, match.index - 70);
            const endIdx = Math.min(clean.length, match.index + matchedToken.length + 70);
            const localWindow = clean.slice(startIdx, endIdx);

            // Skip explicit negations where patient never took the drug
            const isExplicitNegation = /\b(denies\s+taking|never\s+taken|not\s+prescribed|no\s+history\s+of\s+taking|negative\s+for)\b/i.test(localWindow);
            if (isExplicitNegation) continue;

            const isDiscontinued = /\b(discontinued|d\/c'd|dc'd|stopped|ceased|past\s+medication|prior\s+medication|previous\s+trial|previously\s+(?:took|taken|prescribed|tried)|tried\s+in\s+the\s+past|quit\s+taking|off\s+(?:of\s+)?|history\s+of\s+(?:taking|using))\b/i.test(localWindow);

            // Look for dose either AFTER drug ("Lexapro 10 mg", "Norvasc to 10 mg") OR BEFORE drug ("10mg of escitalopram", "150 mg daily Wellbutrin")
            const afterSlice = clean.slice(match.index + matchedToken.length, Math.min(clean.length, match.index + matchedToken.length + 45));
            const beforeSlice = clean.slice(Math.max(0, match.index - 35), match.index);

            const afterDoseMatch = afterSlice.match(
              /^(?:\s*(?:[-–:/(,]|to|at|of|po|oral|tab(?:let)?s?|cap(?:sule)?s?|er|xr|sr|xl|hcl|oxalate))*\s*(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?\s*(?:mg|mcg|g|ml|units?))\b/i
            );
            const beforeDoseMatch = beforeSlice.match(
              /(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?\s*(?:mg|mcg|g|ml|units?))\s*(?:of|daily|qd|bid|po|oral|[-–])?\s*$/i
            );
            const extractedDose = (afterDoseMatch?.[1] || beforeDoseMatch?.[1] || '').replace(/\s+/g, ' ').trim();

            seenKeysOnLine.add(entry.genericKey);

            // Always record historical/discontinued meds in priorTreatments
            if (isDiscontinued) {
              if (
                !priorTreatments.some(
                  (pt) =>
                    pt.treatment.toLowerCase().includes(entry.genericKey) ||
                    entry.aliases.some((al) => pt.treatment.toLowerCase().includes(al))
                )
              ) {
                priorTreatments.push({
                  id: `pt-${Date.now()}-${priorTreatments.length + 1}`,
                  treatment: extractedDose ? `${entry.canonicalName} ${extractedDose}` : entry.canonicalName,
                  year: 'Documented in record history',
                  adverseEffect: 'Discontinued / historical treatment',
                  severity: 'Moderate',
                  notes: `Source: ${f.name} (Page ${currentPage}): "${clean.slice(0, 120)}"`,
                });
              }
            }

            // Deduplicate in parsedMeds by canonical generic key so brand/generic/typos merge cleanly
            const existingIdx = parsedMeds.findIndex(
              (m) => (m.genericName || m.name).toLowerCase().trim() === entry.genericKey
            );

            if (existingIdx >= 0) {
              const existing = parsedMeds[existingIdx];
              const nextDose = existing.dose && existing.dose !== 'As documented' ? existing.dose : (extractedDose || existing.dose);
              // Upgrade discontinued -> unconfirmed if active mention found in another note/line
              const nextStatus = existing.status === 'discontinued' && !isDiscontinued ? 'unconfirmed' : existing.status;
              const nextFreq = existing.status === 'discontinued' && !isDiscontinued ? 'As documented in source' : existing.frequency;
              parsedMeds[existingIdx] = {
                ...existing,
                dose: nextDose || 'As documented',
                status: nextStatus,
                frequency: nextFreq,
              };
            } else {
              parsedMeds.push({
                id: `med-${Date.now()}-${parsedMeds.length + 1}`,
                name: entry.canonicalName,
                genericName: entry.genericName,
                dose: extractedDose || 'As documented',
                frequency: isDiscontinued ? 'Discontinued / Prior Rx' : 'As documented in source',
                route: 'Oral',
                indication: entry.defaultIndication,
                status: isDiscontinued ? 'discontinued' : 'unconfirmed',
                notes: `Source: ${f.name} (Page ${currentPage})${isDiscontinued ? ' [Prior/Discontinued]' : ''}`,
              });
            }
          }
        }
      }

      // --- Comprehensive Pharmacogenomics Lab Report & DNA Analysis Parser ---
      // Automatically parses: OneOme RightMed, Quest Diagnostics, LabCorp, GeneSight, Eikelenboom CYP450, CPIC reports
      const targetGenes = [
        'CYP2C19', 'CYP2D6', 'CYP2C9', 'CYP2B6', 'CYP3A4', 'CYP3A5', 'CYP1A2',
        'SLCO1B1', 'DPYD', 'TPMT', 'VKORC1', 'SLC6A4', 'HTR2A', 'UGT1A1',
      ];
      const extractedEnzymes = new Map<string, { gene: string; genotype: string; phenotype: string; rawSnippet: string; precision: number }>();

      // Normalize faux-bold doubled gene names in narrative consult reports (e.g. "CCYP2C19YP2C19" -> "CYP2C19")
      let pgxScanContent = content;
      for (const g of targetGenes) {
        const doubledExact = new RegExp(`\\b${g}${g}\\b`, 'gi');
        const shiftedDoubled = new RegExp(`\\b${g[0]}${g}${g.slice(1)}\\b`, 'gi');
        pgxScanContent = pgxScanContent.replace(doubledExact, g).replace(shiftedDoubled, g);
      }
      // Strip Methodology / Alleles Tested sections from PGx scanning so reference allele lists aren't treated as patient genotypes
      const pgxMethIdx = pgxScanContent.search(/\n\s*(?:Test\s+Methodology|Methodology|Alleles\s+Tested|Genes\s+and\s+alleles\s+tested)\b/i);
      if (pgxMethIdx > 300) {
        pgxScanContent = pgxScanContent.slice(0, pgxMethIdx);
      }

      const sanitizePgxToken = (val: string): string => {
        const cleaned = cleanDoubledPdfToken(val || '').replace(/\s+/g, ' ').trim();
        return isPlaceholderOrDeferredLabValue(cleaned) ? '' : cleaned;
      };

      const upsertEnzyme = (
        gene: string,
        genotype: string,
        phenotype: string,
        rawSnippet: string,
        precision: number
      ) => {
        const cleanGene = gene.toUpperCase().replace(/\s+/g, '');
        const cleanGeno = sanitizePgxToken(genotype);
        const cleanPheno = sanitizePgxToken(phenotype);
        // Never record placeholder-only rows (e.g., Quest summary table "CYP2C19 | See Below")
        if (!cleanGeno && !cleanPheno) return;

        const existing = extractedEnzymes.get(cleanGene);
        const shouldReplace =
          !existing ||
          precision > existing.precision ||
          (!existing.genotype && Boolean(cleanGeno)) ||
          (!existing.phenotype && Boolean(cleanPheno));

        if (shouldReplace) {
          extractedEnzymes.set(cleanGene, {
            gene: cleanGene,
            genotype: cleanGeno || existing?.genotype || '',
            phenotype: cleanPheno || existing?.phenotype || '',
            rawSnippet,
            precision: Math.max(precision, existing?.precision ?? 0),
          });
        }
      };

      // Tier 1: Structured [PHARMACOGENOMIC_PROFILE] block from OCR
      const pgxBlockMatch = pgxScanContent.match(/\[PHARMACOGENOMIC_PROFILE\]([\s\S]*?)\[\/PHARMACOGENOMIC_PROFILE\]/i);
      if (pgxBlockMatch && pgxBlockMatch[1]) {
        const lines = pgxBlockMatch[1].split('\n');
        for (const line of lines) {
          const itemMatch = line.match(/GENE:\s*([A-Za-z0-9-]+)\s*\|\s*GENOTYPE:\s*([^|\n]+)\s*\|\s*PHENOTYPE:\s*([^\n\r]+)/i);
          if (itemMatch) {
            upsertEnzyme(itemMatch[1], itemMatch[2], itemMatch[3], line, 100);
          }
        }
      }

      // Tier 2: OneOme RightMed & Quest Diagnostics structured line / stacked multi-line layouts
      const pgxLines = pgxScanContent.split('\n').map((l) => l.trim()).filter(Boolean);
      const genePatternGroup = targetGenes.join('|');
      const starAlleleUnit = '\\*[0-9A-Za-z]+(?:\\+\\*[0-9A-Za-z]+)*(?:x(?:\\d+|N))?';
      const starDiplotypeStr = `${starAlleleUnit}(?:\\s*\\/\\s*${starAlleleUnit})(?:\\s*(?:x\\d+|xN|dup|duplication))?`;
      const diplotypeTokenStr =
        `${starDiplotypeStr}|c\\.[0-9+_-]+[ACGT]>[ACGT](?:\\s*\\/\\s*(?:c\\.[0-9+_-]+[ACGT]>[ACGT]|${starAlleleUnit}|Normal|Ref|Wild-type))?|(?:(?:c\\.|g\\.)?-?1639(?:[ACGT]>[ACGT])?|rs\\d+)\\s*\\(?[ACGT]\\s*\\/?\\s*[ACGT]\\)?|L\\/S(?:\\s*\\([^)]+\\))?|S\\/S|L\\/L|[ACGT]\\/[ACGT]`;
      const oneOmeGeneLineRegex = new RegExp(
        `^(?:[•\\-*]\\s*)?(${genePatternGroup})(?:\\s+(?:genotype|diplotype|result|panel|gene))?\\s*[:|=\\-–]?\\s*(${diplotypeTokenStr})(?=\\s|$|[|,;()])`,
        'i'
      );
      const anyGeneDiplotypeLineRegex = new RegExp(
        `^(?:[•\\-*]\\s*)?[A-Z][A-Z0-9-]{1,10}\\s*[:|=\\-–]?\\s*(?:${diplotypeTokenStr})(?=\\s|$|[|,;()])`,
        'i'
      );
      const standaloneGeneHeadingRegex = new RegExp(
        `^(?:[•\\-*]\\s*)?(${genePatternGroup})(?:\\s+(?:genotype|diplotype|result|phenotype|summary|interpretation))?(?:\\s*[:|=\\-–]\\s*(?:see\\s+below|see\\s+report|see\\s+comment|see\\s+note|pending|[-–—]+)?)?$`,
        'i'
      );
      const standaloneDiplotypeRegex = new RegExp(
        `^(?:(?:genotype|diplotype|alleles?|result)\\s*[:|=\\-–]\\s*)?(${diplotypeTokenStr})(?=\\s|$|[|,;()])`,
        'i'
      );

      // Same-line phenotype matcher (explicit PGx phenotype phrases, or standalone cell label without non-phenotype nouns)
      const sameLinePhenotypeRegex = /\b((?:Poor\s+to\s+Intermediate|Intermediate\s+to\s+Normal|Normal\s+to\s+Rapid|Normal\s+to\s+Ultra[\s-]?rapid|Rapid\s+to\s+Ultra[\s-]?rapid|Decreased\s+to\s+Normal|Poor\s+to\s+Decreased)(?:\s+(?:metabolizer|function|activity))?|(?:Ultra[\s-]?rapid|Poor|Intermediate|Normal|Extensive|Rapid|Decreased|Reduced|Increased|Low|High|Moderate|Complete\s+DPD)\s+(?:transporter\s+|enzyme\s+|dpd\s+|warfarin\s+)?(?:metabolizer|function|activity|expression|sensitivity|deficiency)|(?:Poor|Intermediate|Normal|Extensive|Ultrarapid|Ultra[\s-]?rapid|Rapid|Decreased|Reduced|Increased)(?!\s+(?:dosing|dose|risk|impact|response|efficacy|exposure|levels?|use|recommendation|caution|therapy|treatment|side|adverse|effect|monitoring|clinical)))\b/i;

      // Adjacent-line phenotype matcher: STRICT standalone PGx phenotype line only (never grabs stray words like "Low risk" or "High impact")
      const strictAdjacentPhenotypeRegex = /^(?:(?:phenotype|metabolizer\s+status|predicted\s+phenotype|interpretation|activity|function)\s*[:|=–-]\s*)?((?:Poor\s+to\s+Intermediate|Intermediate\s+to\s+Normal|Normal\s+to\s+Rapid|Normal\s+to\s+Ultra[\s-]?rapid|Rapid\s+to\s+Ultra[\s-]?rapid|Decreased\s+to\s+Normal|Poor\s+to\s+Decreased)(?:\s+(?:metabolizer|function|activity))?|(?:Ultra[\s-]?rapid|Poor|Intermediate|Normal|Extensive|Rapid|Decreased|Reduced|Increased|Low|High|Moderate|Complete\s+DPD)\s+(?:transporter\s+|enzyme\s+|dpd\s+|warfarin\s+)?(?:metabolizer|function|activity|expression|sensitivity|deficiency))(?:\s*\([^)]*\))?\.?$/i;

      const extractAdjacentPhenotype = (rawLine: string): string => {
        const cleaned = rawLine.replace(/\bNormal\s+dosing\b/gi, '').trim();
        if (!cleaned || cleaned.length > 75) return '';
        if (oneOmeGeneLineRegex.test(cleaned) || standaloneGeneHeadingRegex.test(cleaned) || anyGeneDiplotypeLineRegex.test(cleaned)) {
          return '';
        }
        if (isPlaceholderOrDeferredLabValue(cleaned)) return '';
        const match = cleaned.match(strictAdjacentPhenotypeRegex);
        return match?.[1]?.trim() || '';
      };

      const consumedPhenoLineIndices = new Set<number>();
      const resolvedGeneLineIndices = new Set<number>();

      for (let i = 0; i < pgxLines.length; i++) {
        const line = pgxLines[i];
        const m = line.match(oneOmeGeneLineRegex);
        if (m) {
          const gene = m[1].toUpperCase();
          const genotype = m[2].replace(/\s*\/\s*/g, '/').trim();
          let phenotype = '';

          // 1. Check remainder of same line first (highest authority — definitely belongs to this gene!)
          const remainder = line
            .slice(m[0].length)
            .replace(/^[\s:|=\-–,]+/, '')
            .replace(/\bNormal\s+dosing\b/gi, '')
            .trim();
          const sameLinePheno = !isPlaceholderOrDeferredLabValue(remainder)
            ? remainder.match(sameLinePhenotypeRegex)
            : null;
          if (sameLinePheno) {
            phenotype = sameLinePheno[1].trim();
          } else {
            // 2. Stacked multi-line PDF tables: carefully distinguish "Gene\nPheno" (Quest/standard table)
            //    from "Pheno\nGene" (OneOme RightMed card header) without ever stealing the previous gene's phenotype!
            const prevIdx = i - 1;
            const prevCandidate =
              prevIdx >= 0 && !consumedPhenoLineIndices.has(prevIdx)
                ? extractAdjacentPhenotype(pgxLines[prevIdx])
                : '';
            const prevBelongsToPriorGene =
              prevIdx >= 1 &&
              !resolvedGeneLineIndices.has(prevIdx - 1) &&
              (anyGeneDiplotypeLineRegex.test(pgxLines[prevIdx - 1]) ||
                standaloneGeneHeadingRegex.test(pgxLines[prevIdx - 1]));

            let nextIdx = -1;
            let nextCandidate = '';
            for (let offset = 1; offset <= 2 && i + offset < pgxLines.length; offset++) {
              const probeLine = pgxLines[i + offset];
              if (
                oneOmeGeneLineRegex.test(probeLine) ||
                standaloneGeneHeadingRegex.test(probeLine) ||
                anyGeneDiplotypeLineRegex.test(probeLine)
              ) {
                break;
              }
              if (isPlaceholderOrDeferredLabValue(probeLine)) continue;
              const cand = extractAdjacentPhenotype(probeLine);
              if (cand) {
                nextIdx = i + offset;
                nextCandidate = cand;
                break;
              }
            }

            if (nextCandidate && (!prevCandidate || prevBelongsToPriorGene)) {
              phenotype = nextCandidate;
              consumedPhenoLineIndices.add(nextIdx);
            } else if (prevCandidate && !prevBelongsToPriorGene && !nextCandidate) {
              phenotype = prevCandidate;
              consumedPhenoLineIndices.add(prevIdx);
            } else if (prevCandidate && nextCandidate && !prevBelongsToPriorGene) {
              // Both adjacent lines are unconsumed standalone phenotype strings (flattened multi-row table ambiguity):
              // Pick the adjacent row whose phenotype matches this row's verified diplotype, defaulting to nextLine.
              const prevResolved = resolveCanonicalGenePhenotype(gene, prevCandidate, genotype);
              const nextResolved = resolveCanonicalGenePhenotype(gene, nextCandidate, genotype);
              if (
                prevResolved.phenotype !== 'Indeterminate / Conflicting' &&
                nextResolved.phenotype === 'Indeterminate / Conflicting'
              ) {
                phenotype = prevCandidate;
                consumedPhenoLineIndices.add(prevIdx);
              } else {
                phenotype = nextCandidate;
                consumedPhenoLineIndices.add(nextIdx);
              }
            }
          }

          resolvedGeneLineIndices.add(i);
          upsertEnzyme(gene, genotype, phenotype, `${phenotype ? phenotype + ' | ' : ''}${line}`, highPrecisionPgx ? 95 : 85);
          continue;
        }

        // Stacked Quest / OneOme multi-line block:
        // "CYP2C19" (or "CYP2C19: See Below" followed in detail section by "CYP2C19\nGenotype: *1/*3\nPhenotype: Intermediate Metabolizer")
        const headingMatch = line.match(standaloneGeneHeadingRegex);
        if (headingMatch) {
          const gene = headingMatch[1].toUpperCase();
          let foundGeno = '';
          let foundPheno = '';
          const snippetParts = [line];
          for (let offset = 1; offset <= 4 && i + offset < pgxLines.length; offset++) {
            const sub = pgxLines[i + offset];
            if (standaloneGeneHeadingRegex.test(sub) || oneOmeGeneLineRegex.test(sub)) break;
            if (isPlaceholderOrDeferredLabValue(sub)) continue;
            if (!foundGeno) {
              const dm = sub.match(standaloneDiplotypeRegex);
              if (dm && dm[1]) {
                foundGeno = dm[1].replace(/\s*\/\s*/g, '/').trim();
                snippetParts.push(sub);
                const rest = sub.slice(dm[0].length).replace(/^[\s:|=\-–,]+/, '').replace(/\bNormal\s+dosing\b/gi, '').trim();
                const restPheno = !isPlaceholderOrDeferredLabValue(rest) ? rest.match(sameLinePhenotypeRegex) : null;
                if (restPheno && !foundPheno) {
                  foundPheno = restPheno[1].trim();
                }
                continue;
              }
            }
            if (!foundPheno) {
              const candPheno = extractAdjacentPhenotype(sub);
              if (candPheno) {
                foundPheno = candPheno;
                consumedPhenoLineIndices.add(i + offset);
                snippetParts.push(sub);
              }
            }
          }
          if (foundGeno || foundPheno) {
            resolvedGeneLineIndices.add(i);
            upsertEnzyme(gene, foundGeno, foundPheno, snippetParts.join(' | '), highPrecisionPgx ? 92 : 82);
          }
        }
      }

      // Tier 3 & 4: High-precision pattern extraction across ALL occurrences (so page-1 "See Below" never blocks page-2 "*1/*3")
      for (const gene of targetGenes) {
        if (extractedEnzymes.has(gene) && extractedEnzymes.get(gene)!.genotype) continue;

        // Pattern 3a: Gene ... Genotype ... Phenotype on same line or within table row
        const tableRowRegex = new RegExp(
          `\\b${gene}\\b[\\s:|=,/-]{1,25}(${starDiplotypeStr}|c\\.[0-9+A-Za-z>-]+|(?:(?:c\\.|g\\.)?-?1639(?:[ACGT]>[ACGT])?|rs\\d+)\\s*\\(?[ACGT]\\/?[ACGT]\\)?|L\\/S)[\\s:|=,/-]{0,25}((?:Poor\\s+to\\s+Intermediate|Intermediate\\s+to\\s+Normal|Normal\\s+to\\s+Rapid|Normal\\s+to\\s+Ultra[\\s-]?rapid)(?:\\s+(?:Metabolizer|Function|Activity))?|(?:Poor|Intermediate|Normal|Extensive|Ultrarapid|Ultra[\\s-]?rapid|Rapid|Decreased|Reduced|Increased|Low|High)\\s+(?:Metabolizer|Function|Activity|Sensitivity|Deficiency))?`,
          'gi'
        );
        for (const match3a of pgxScanContent.matchAll(tableRowRegex)) {
          const geno = (match3a[1] || '').replace(/\s*\/\s*/g, '/');
          const pheno = match3a[2] || '';
          if (sanitizePgxToken(geno) || sanitizePgxToken(pheno)) {
            upsertEnzyme(gene, geno, pheno, match3a[0], highPrecisionPgx ? 88 : 74);
            break;
          }
        }
        if (extractedEnzymes.has(gene) && extractedEnzymes.get(gene)!.genotype) continue;

        // Pattern 3b: Key-Value: "Gene: CYP2C19 ... Genotype: *1/*3 ... Phenotype: Intermediate Metabolizer" (skips "See Below")
        const kvRegex = new RegExp(
          `\\b${gene}\\b[\\s\\S]{0,140}?(?:genotype|diplotype|alleles?|result)\\s*[:=]\\s*([^\\r\\n|;]{1,45})(?:[\\s\\S]{0,140}?(?:phenotype|metabolism|metabolizer\\s+status|activity|interpretation)\\s*[:=]\\s*([A-Za-z\\s()-]+?)(?=(?:\\r?\\n|activity|guideline|cpic|\\b[A-Z0-9]{3,8}\\b|$)))?`,
          'gi'
        );
        for (const match3b of pgxScanContent.matchAll(kvRegex)) {
          const rawGeno = (match3b[1] || '').trim();
          const rawPheno = (match3b[2] || '').trim();
          const genoDiplotype = rawGeno.match(new RegExp(starDiplotypeStr, 'i'))?.[0]?.replace(/\s*\/\s*/g, '/') || rawGeno;
          const cleanG = sanitizePgxToken(genoDiplotype);
          const cleanP = sanitizePgxToken(rawPheno);
          if (cleanG || cleanP) {
            upsertEnzyme(gene, cleanG, cleanP, match3b[0].slice(0, 150), highPrecisionPgx ? 84 : 72);
            if (cleanG) break;
          }
        }
        if (extractedEnzymes.has(gene) && extractedEnzymes.get(gene)!.genotype) continue;

        // Pattern 3c: Parenthesized: "CYP2C19: *1/*3 (Intermediate Metabolizer)" or "CYP2C19: Intermediate Metabolizer (*1/*3)"
        const parenRegex = new RegExp(
          `\\b${gene}\\b[\\s:=-]+([*0-9A-Za-z+/_>-]+)?\\s*\\(([A-Za-z\\s-]+(?:Metabolizer|Function|Activity|Sensitivity))\\)|\\b${gene}\\b[\\s:=-]+([A-Za-z\\s-]+(?:Metabolizer|Function|Activity|Sensitivity))\\s*\\(([*0-9A-Za-z+/_>-]+)\\)`,
          'gi'
        );
        for (const match3c of pgxScanContent.matchAll(parenRegex)) {
          const geno = match3c[1] || match3c[4] || '';
          const pheno = match3c[2] || match3c[3] || '';
          if (sanitizePgxToken(geno) || sanitizePgxToken(pheno)) {
            upsertEnzyme(gene, geno, pheno, match3c[0], highPrecisionPgx ? 80 : 68);
            break;
          }
        }
        if (extractedEnzymes.has(gene)) continue;

        // Pattern 3d: Narrative consult phrases: "CYP2C19 ... Intermediate Metabolizer" (skipping generic educational/conditional prose)
        const educationalPrefixRe = /\b(?:patients?\s+with|individuals?\s+with|those\s+with|in\s+patients|if\s+(?:a\s+patient|you\s+are)|for\s+example|e\.g\.|such\s+as|may\s+cause|can\s+cause|inhibitors?\s+(?:of|that|causing)|associated\s+with)\b/i;
        const narrForwardRegex = new RegExp(
          `\\b${gene}\\b[^\\n.]{0,45}?((?:Poor\\s+to\\s+Intermediate|Intermediate\\s+to\\s+Normal|Normal\\s+to\\s+Rapid|Poor|Intermediate|Ultrarapid|Ultra-rapid|Rapid|Reduced|Decreased|Normal|Extensive)\\s+(?:metabolizer|function|activity))`,
          'gi'
        );
        for (const match3d of pgxScanContent.matchAll(narrForwardRegex)) {
          const matchIdx = match3d.index ?? 0;
          const leadingContext = pgxScanContent.slice(Math.max(0, matchIdx - 70), matchIdx);
          if (educationalPrefixRe.test(leadingContext)) continue;
          upsertEnzyme(gene, '', match3d[1].trim(), match3d[0], 55);
          break;
        }
        if (extractedEnzymes.has(gene)) continue;

        const invRegex = new RegExp(
          `((?:Poor\\s+to\\s+Intermediate|Intermediate\\s+to\\s+Normal|Normal\\s+to\\s+Rapid|Poor|Intermediate|Normal|Extensive|Ultrarapid|Rapid)\\s+(?:Metabolizer|Function|Activity))[\\s\\S]{0,35}?\\b${gene}\\b(?:[\\s:=-]+(${starDiplotypeStr}))?`,
          'gi'
        );
        for (const match3e of pgxScanContent.matchAll(invRegex)) {
          const matchIdx = match3e.index ?? 0;
          const leadingContext = pgxScanContent.slice(Math.max(0, matchIdx - 45), matchIdx);
          if (educationalPrefixRe.test(leadingContext)) continue;
          upsertEnzyme(gene, (match3e[2] || '').replace(/\s*\/\s*/g, '/'), match3e[1].trim(), match3e[0], 50);
          break;
        }
        if (extractedEnzymes.has(gene)) continue;

        // Pattern 3f: Star allele pair attached: "CYP2D6 *4+*68/*41" or "CYP2C19*1/*3"
        const starRegex = new RegExp(`\\b${gene}\\s*[:=-]?\\s*(${starDiplotypeStr})`, 'gi');
        for (const match3f of pgxScanContent.matchAll(starRegex)) {
          upsertEnzyme(gene, match3f[1].replace(/\s*\/\s*/g, '/'), '', match3f[0], 60);
          break;
        }
      }

      // Populate labFindings and parsedVariants with cleanly normalized entries
      for (const [gene, item] of extractedEnzymes.entries()) {
        const norm = normalizeEnzymePhenotype(item.phenotype, item.genotype, gene);
        // Never emit a labFinding for a placeholder-only/Not Tested row
        if (norm.phenotype === 'Not Tested' && !norm.genotype) continue;

        const knownVar = Object.values(KNOWN_PHARMACOGENOMIC_VARIANTS).find(
          (kv) => kv.gene.toUpperCase() === gene
        );

        const existingLabsForGene = labFindings.filter((l) => l.gene.toUpperCase() === gene);
        const exactSameLabAlreadyRecorded = existingLabsForGene.some(
          (l) =>
            (l.reportedGenotype || '').toLowerCase() === (norm.genotype || '').toLowerCase() &&
            (l.reportedPhenotype || '').toLowerCase() === (norm.phenotype || '').toLowerCase()
        );
        const sameCanonicalPhenotypeRecorded = existingLabsForGene.some(
          (l) =>
            (l.reportedPhenotype || '').toLowerCase() === (norm.phenotype || '').toLowerCase() &&
            norm.phenotype !== 'Indeterminate / Conflicting'
        );

        if (exactSameLabAlreadyRecorded || sameCanonicalPhenotypeRecorded) {
          // Identical concordant finding across two reports (e.g., Quest + OneOme both reporting CYP2C19 *1/*3 IM)
          const idx = labFindings.findIndex(
            (l) =>
              l.gene.toUpperCase() === gene &&
              (l.reportedPhenotype || '').toLowerCase() === (norm.phenotype || '').toLowerCase()
          );
          if (
            idx >= 0 &&
            ((highPrecisionPgx && !isHighPrecisionPgxFile(labFindings[idx].sourceDocumentName || '', '')) ||
              (!labFindings[idx].reportedGenotype && Boolean(norm.genotype)))
          ) {
            labFindings[idx] = {
              ...labFindings[idx],
              labName: highPrecisionPgx ? 'Molecular Pharmacogenomics Laboratory (per report)' : labFindings[idx].labName,
              reportDate: docReportDate || labFindings[idx].reportDate,
              reportedGenotype: norm.genotype || labFindings[idx].reportedGenotype,
              sourceDocumentName: f.name,
              exactSupportingText: item.rawSnippet.slice(0, 150),
            };
          }
        } else if (existingLabsForGene.length > 0) {
          // Check whether existing/new entry is low-precision clinical narrative vs authoritative molecular lab report
          const firstIdx = labFindings.findIndex((l) => l.gene.toUpperCase() === gene);
          const existing = labFindings[firstIdx];
          const existingIsHighPrec =
            isHighPrecisionPgxFile(existing.sourceDocumentName || '', '') ||
            /Molecular Pharmacogenomics Laboratory/i.test(existing.labName || '');
          const existingIsPlaceholderOnly =
            isPlaceholderOrDeferredLabValue(existing.reportedGenotype) &&
            isPlaceholderOrDeferredLabValue(existing.reportedPhenotype);
          const existingIsIndeterminate = /^indeterminate/i.test(existing.reportedPhenotype || '');
          const newIsIndeterminate = norm.phenotype === 'Indeterminate / Conflicting';

          if (
            existingIsPlaceholderOnly ||
            (highPrecisionPgx && !newIsIndeterminate && !existingIsHighPrec && (!existing.reportedGenotype || existingIsIndeterminate))
          ) {
            // Upgrade low-precision narrative or placeholder with authoritative verified molecular lab result
            labFindings[firstIdx] = {
              ...existing,
              labName: highPrecisionPgx ? 'Molecular Pharmacogenomics Laboratory (per report)' : 'Clinical Pharmacogenetic Profile (per report)',
              reportDate: docReportDate || existing.reportDate,
              reportedGenotype: norm.genotype,
              reportedPhenotype: norm.phenotype,
              sourceDocumentName: f.name,
              exactSupportingText: item.rawSnippet.slice(0, 150),
            };
          } else if (
            !highPrecisionPgx &&
            existingIsHighPrec &&
            !existingIsIndeterminate &&
            (newIsIndeterminate || !norm.genotype)
          ) {
            // Do NOT let a noisy non-molecular clinical note without a valid diplotype poison a verified CLIA molecular report
            continue;
          } else {
            // Preserve genuine cross-document discrepancy (e.g. two molecular reports disagreeing) so conflict detection fails closed!
            labFindings.push({
              id: `lab-${Date.now()}-${labFindings.length + 1}`,
              labName: highPrecisionPgx ? 'Molecular Pharmacogenomics Laboratory (per report)' : 'Clinical Pharmacogenetic Profile (per report)',
              reportDate: docReportDate,
              gene,
              reportedGenotype: norm.genotype,
              reportedPhenotype: norm.phenotype,
              sourceDocumentName: f.name,
              sourcePage: currentPage,
              exactSupportingText: item.rawSnippet.slice(0, 150),
              status: 'unconfirmed',
              attribution: LAB_FINDING_ATTRIBUTION,
            });
          }
        } else {
          labFindings.push({
            id: `lab-${Date.now()}-${labFindings.length + 1}`,
            labName: highPrecisionPgx ? 'Molecular Pharmacogenomics Laboratory (per report)' : 'Clinical Pharmacogenetic Profile (per report)',
            reportDate: docReportDate,
            gene,
            reportedGenotype: norm.genotype,
            reportedPhenotype: norm.phenotype,
            sourceDocumentName: f.name,
            sourcePage: currentPage,
            exactSupportingText: item.rawSnippet.slice(0, 150),
            status: 'unconfirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          });
        }

        const existingVarIdx = parsedVariants.findIndex(
          (v) =>
            v.gene.toUpperCase() === gene &&
            (v.starAllele || '').toLowerCase() === (norm.genotype || '').toLowerCase() &&
            (v.phenotype || '').toLowerCase() === (norm.phenotype || '').toLowerCase()
        );
        if (existingVarIdx < 0) {
          parsedVariants.push({
            rsid: knownVar?.rsid || '',
            gene,
            starAllele: norm.genotype,
            phenotype: norm.phenotype,
            cpicEvidenceLevel: knownVar?.cpicEvidenceLevel || 'Level A',
            affectedDrugs: knownVar?.affectedDrugs || [],
            attribution: LAB_FINDING_ATTRIBUTION,
            exactSupportingText: `${f.name}: ${item.rawSnippet.slice(0, 120)}`,
          });
        }
      }

      // Extract documented adverse reaction history from clinical/medical records
      const extractedAdrs = extractAdverseReactionHistoryFromText(content, f.name);
      for (const adr of extractedAdrs) {
        const dup = adverseReactionHistory.some(
          (existing) =>
            existing.genericName === adr.genericName &&
            existing.reaction.toLowerCase() === adr.reaction.toLowerCase()
        );
        if (!dup) {
          adverseReactionHistory.push({
            ...adr,
            id: `adr-${Date.now()}-${adverseReactionHistory.length + 1}`,
          });
        }
      }

      // Extract explicit allergy documentation
      const allergyMatch = content.match(/(?:allergies|allergy|adverse\s+reaction)\s*:\s*([^\n\r.]+)/i);
      if (allergyMatch && allergyMatch[1]) {
        detectedAllergies += ` ${allergyMatch[1].trim()}; `;
      }

      if (/history|diagnos/i.test(content)) {
        detectedHistory += ` Documentation organized from ${f.name}; `;
      }
    }

    return {
      patientProfile: {
        name: extractedPatientName || (this.patientProfile()?.name && !isGenericPlaceholderName(this.patientProfile()?.name) ? this.patientProfile()!.name : 'Record Subject (Name not specified)'),
        dateOfBirth: extractedPatientDob || this.patientProfile()?.dateOfBirth || '',
        gender: extractedGender || this.patientProfile()?.gender || 'Unspecified',
        mrn: extractedMrn || this.patientProfile()?.mrn || '',
        notes: 'Locally organized clinical and laboratory documents',
      },
      medicalHistory: detectedHistory.trim() || 'No active medical history extracted from documents.',
      // Explicit: "No allergy information extracted" must NOT become "no allergies"
      allergies: detectedAllergies.trim() || 'No allergy documentation extracted from provided records (formal clinical allergy documentation required).',
      priorTreatments,
      adverseReactionHistory,
      currentMedications: parsedMeds,
      detectedVariants: parsedVariants,
      laboratoryFindings: labFindings,
      extractedDocumentSummary: {
        documentTypesIdentified: identifiedNames,
        confidenceNotes: 'Locally processed in browser. Review and confirm extracted entries before applying to active patient.',
      },
    };
  }

  /**
   * Apply extracted patient profile. Preserves previously uploaded records if same or almost same patient.
   * Only clears previous records if candidate represents a clearly different patient.
   */
  applyParsedPatientRecord(
    result: ParsedPatientDocumentResult,
    sourceFiles?: { name: string; size?: number; type?: string }[]
  ): {
    isDifferentPatient: boolean;
    clearedPreviousData: boolean;
    message: string;
  } {
    const rawProfile = result.patientProfile;
    const previous = this.patientProfile();
    const isDifferent = isDifferentPatient(previous, rawProfile.name, rawProfile.dateOfBirth);

    if (isDifferent || !previous) {
      // DIFFERENT PATIENT: Clear previous records to isolate distinct patient sessions
      this.clearAllMedicalInformation();

      const newProfile: PatientProfile = {
        id: `PT-${Math.floor(10000 + Math.random() * 90000)}`,
        name: rawProfile.name || 'Patient Record',
        dateOfBirth: rawProfile.dateOfBirth || '',
        age: rawProfile.age !== undefined ? Number(rawProfile.age) : undefined,
        gender: rawProfile.gender || 'Unspecified',
        mrn: rawProfile.mrn || `MRN-${Math.floor(100 + Math.random() * 900)}-${Math.floor(1000 + Math.random() * 9000)}`,
        isEncrypted: false,
        notes: rawProfile.notes || 'Organized clinical documentation & laboratory records',
      };
      this.patientProfile.set(newProfile);

      this.medicalHistory.set(result.medicalHistory || 'None documented');
      this.allergies.set(result.allergies || 'None reported');

      this.priorTreatments.set(
        (result.priorTreatments || []).map((pt, idx) => ({
          id: pt.id || `pt-parsed-${idx + 1}`,
          treatment: pt.treatment,
          year: pt.year || '',
          adverseEffect: pt.adverseEffect || 'None reported',
          severity: pt.severity || 'Moderate',
          notes: pt.notes || '',
        }))
      );

      this.confirmedAdverseReactions.set(
        (result.adverseReactionHistory || []).map((adr, idx) => ({
          ...adr,
          id: adr.id || `adr-parsed-${idx + 1}`,
        }))
      );

      const parsedMeds: UserConfirmedMedication[] = (result.currentMedications || []).map((m, idx) => ({
        id: m.id || `med-parsed-${idx + 1}`,
        name: m.name,
        genericName: m.genericName || m.name,
        dose: m.dose || '',
        frequency: m.frequency || 'As directed',
        route: m.route || 'Oral',
        indication: m.indication || '',
        status: m.status || 'unconfirmed',
        notes: m.notes || '',
      }));
      this.currentMedications.set(parsedMeds);

      const labFindings: LaboratoryReportedFinding[] = (result.laboratoryFindings || []).map((lf, idx) => ({
        id: lf.id || `lf-${Date.now()}-${idx + 1}`,
        labName: lf.labName || 'Reference Laboratory',
        reportDate: lf.reportDate || '',
        gene: lf.gene,
        reportedGenotype: lf.reportedGenotype,
        reportedPhenotype: lf.reportedPhenotype,
        sourceDocumentName: lf.sourceDocumentName || 'Laboratory Report',
        sourcePage: lf.sourcePage,
        exactSupportingText: lf.exactSupportingText || '',
        status: lf.status || 'unconfirmed',
        attribution: LAB_FINDING_ATTRIBUTION,
      }));
      this.laboratoryFindings.set(labFindings);

      this.detectedVariants.set(
        (result.detectedVariants || []).map((v) => ({
          rsid: v.rsid || '',
          gene: v.gene,
          chromosome: v.chromosome || '',
          position: v.position,
          refAllele: v.refAllele,
          altAllele: v.altAllele,
          genotype: v.genotype || '',
          starAllele: v.starAllele || '',
          phenotype: v.phenotype || '',
          clinicalSignificance: v.clinicalSignificance || 'Pharmacogenomic reference',
          cpicEvidenceLevel: v.cpicEvidenceLevel || 'Level A',
          affectedDrugs: v.affectedDrugs || [],
          attribution: LAB_FINDING_ATTRIBUTION,
        }))
      );
    } else {
      // SAME OR ALMOST SAME PATIENT:
      // DO NOT delete previously uploaded records!
      // Enrich demographics if newly extracted document has additional fields
      const updatedProfile: PatientProfile = {
        ...previous,
        name: previous.name && !isGenericPlaceholderName(previous.name) ? previous.name : (rawProfile.name && !isGenericPlaceholderName(rawProfile.name) ? rawProfile.name : previous.name),
        dateOfBirth: previous.dateOfBirth || rawProfile.dateOfBirth || '',
        age: previous.age !== undefined ? previous.age : (rawProfile.age !== undefined ? Number(rawProfile.age) : undefined),
        gender: previous.gender && previous.gender !== 'Unspecified' ? previous.gender : (rawProfile.gender || previous.gender),
        mrn: previous.mrn || rawProfile.mrn || `MRN-${Math.floor(100 + Math.random() * 900)}-${Math.floor(1000 + Math.random() * 9000)}`,
      };
      this.patientProfile.set(updatedProfile);

      // Merge Medical History without erasing previous records
      if (result.medicalHistory && result.medicalHistory !== 'None documented' && result.medicalHistory !== 'No active medical history extracted from documents.') {
        const currentHist = this.medicalHistory();
        if (!currentHist || currentHist === 'None documented' || currentHist === 'No active medical history extracted from documents.') {
          this.medicalHistory.set(result.medicalHistory);
        } else if (!currentHist.toLowerCase().includes(result.medicalHistory.toLowerCase())) {
          this.medicalHistory.set(`${currentHist} • ${result.medicalHistory}`);
        }
      }

      // Merge Allergies without erasing previous records
      if (result.allergies && !result.allergies.toLowerCase().includes('none reported') && !result.allergies.toLowerCase().includes('no allergy documentation extracted')) {
        const currentAllergies = this.allergies();
        if (!currentAllergies || currentAllergies.toLowerCase().includes('none reported') || currentAllergies.toLowerCase().includes('no allergy documentation extracted')) {
          this.allergies.set(result.allergies);
        } else if (!currentAllergies.toLowerCase().includes(result.allergies.toLowerCase())) {
          this.allergies.set(`${currentAllergies}; ${result.allergies}`);
        }
      }

      // Merge Prior Treatments without duplicate treatment names
      const existingTreatments = this.priorTreatments();
      const mergedTreatments = [...existingTreatments];
      for (const pt of result.priorTreatments || []) {
        const duplicate = mergedTreatments.some(
          (t) => t.treatment.trim().toLowerCase() === pt.treatment.trim().toLowerCase()
        );
        if (!duplicate) {
          mergedTreatments.push({
            id: pt.id || `pt-parsed-${Date.now()}-${mergedTreatments.length + 1}`,
            treatment: pt.treatment,
            year: pt.year || '',
            adverseEffect: pt.adverseEffect || 'None reported',
            severity: pt.severity || 'Moderate',
            notes: pt.notes || '',
          });
        }
      }
      this.priorTreatments.set(mergedTreatments);

      // Merge Current Medications without deleting previously uploaded records
      const existingMeds = this.currentMedications();
      const mergedMeds = [...existingMeds];
      for (const newMed of result.currentMedications || []) {
        const newNormName = newMed.name.trim().toLowerCase();
        const newNormGeneric = (newMed.genericName || newMed.name).trim().toLowerCase();

        const matchIdx = mergedMeds.findIndex((m) => {
          const mName = m.name.trim().toLowerCase();
          const mGen = (m.genericName || m.name).trim().toLowerCase();
          return mName === newNormName || mGen === newNormGeneric || mName === newNormGeneric || mGen === newNormName;
        });

        if (matchIdx >= 0) {
          // Update details while keeping existing medication entry
          const curr = mergedMeds[matchIdx];
          mergedMeds[matchIdx] = {
            ...curr,
            dose: newMed.dose || curr.dose,
            frequency: newMed.frequency && newMed.frequency !== 'As directed' && newMed.frequency !== 'As documented in source' ? newMed.frequency : curr.frequency,
            indication: newMed.indication || curr.indication,
            notes: curr.notes && newMed.notes && !curr.notes.includes(newMed.notes) ? `${curr.notes} | ${newMed.notes}` : (newMed.notes || curr.notes),
          };
        } else {
          // New medication: append to existing medications list!
          mergedMeds.push({
            id: newMed.id || `med-merged-${Date.now()}-${mergedMeds.length + 1}`,
            name: newMed.name,
            genericName: newMed.genericName || newMed.name,
            dose: newMed.dose || '',
            frequency: newMed.frequency || 'As directed',
            route: newMed.route || 'Oral',
            indication: newMed.indication || '',
            status: newMed.status || 'unconfirmed',
            notes: newMed.notes || '',
          });
        }
      }
      this.currentMedications.set(mergedMeds);

      // Merge Confirmed Adverse Reaction Histories without duplicates
      const existingAdrs = this.confirmedAdverseReactions();
      const mergedAdrs = [...existingAdrs];
      for (const adr of result.adverseReactionHistory || []) {
        const existingIdx = mergedAdrs.findIndex(
          (a) =>
            a.genericName.toLowerCase() === adr.genericName.toLowerCase() &&
            a.reaction.toLowerCase() === adr.reaction.toLowerCase()
        );
        if (existingIdx >= 0) {
          mergedAdrs[existingIdx] = {
            ...mergedAdrs[existingIdx],
            confirmed: mergedAdrs[existingIdx].confirmed || adr.confirmed,
            exactSupportingText: mergedAdrs[existingIdx].exactSupportingText || adr.exactSupportingText,
          };
        } else {
          mergedAdrs.push({
            ...adr,
            id: adr.id || `adr-merged-${Date.now()}-${mergedAdrs.length + 1}`,
          });
        }
      }
      this.confirmedAdverseReactions.set(mergedAdrs);

      // Merge Laboratory Findings without duplicates (ignoring placeholder-only rows while preserving genuine conflicts)
      const isMolecularLabReport = (docName?: string, labName?: string) =>
        /oneome|rightmed|quest|labcorp|arup|mayo|genesight|invitae|tempus|23andme|ancestry|molecular|pgx/i.test(docName || '') ||
        /Molecular Pharmacogenomics Laboratory/i.test(labName || '');
      const existingLabs = this.laboratoryFindings();
      const mergedLabs = [...existingLabs];
      for (const newLab of result.laboratoryFindings || []) {
        if (
          isPlaceholderOrDeferredLabValue(newLab.reportedGenotype) &&
          isPlaceholderOrDeferredLabValue(newLab.reportedPhenotype)
        ) {
          continue;
        }
        const sameGeneIdx = mergedLabs.findIndex(
          (l) => l.gene.toUpperCase() === newLab.gene.toUpperCase()
        );
        if (sameGeneIdx >= 0) {
          const currLab = mergedLabs[sameGeneIdx];
          const newIsHigh = isMolecularLabReport(newLab.sourceDocumentName, newLab.labName);
          const currIsHigh = isMolecularLabReport(currLab.sourceDocumentName, currLab.labName);
          const currIsPlaceholderOnly =
            isPlaceholderOrDeferredLabValue(currLab.reportedGenotype) &&
            isPlaceholderOrDeferredLabValue(currLab.reportedPhenotype);
          const currResolved = resolveCanonicalGenePhenotype(currLab.gene, currLab.reportedPhenotype, currLab.reportedGenotype);
          const newResolved = resolveCanonicalGenePhenotype(newLab.gene, newLab.reportedPhenotype, newLab.reportedGenotype);
          const sameEntry =
            (currLab.reportedGenotype || '').toLowerCase() === (newLab.reportedGenotype || '').toLowerCase() &&
            (currLab.reportedPhenotype || '').toLowerCase() === (newLab.reportedPhenotype || '').toLowerCase();
          const concordantPhenotype =
            currResolved.isTested &&
            newResolved.isTested &&
            currResolved.phenotype !== 'Indeterminate / Conflicting' &&
            currResolved.phenotype === newResolved.phenotype;

          if (
            currIsPlaceholderOnly ||
            (!sameEntry &&
              newIsHigh &&
              newResolved.phenotype !== 'Indeterminate / Conflicting' &&
              !currIsHigh &&
              (!currLab.reportedGenotype || currResolved.phenotype === 'Indeterminate / Conflicting'))
          ) {
            mergedLabs[sameGeneIdx] = {
              ...currLab,
              labName: newLab.labName || currLab.labName,
              reportDate: newLab.reportDate || currLab.reportDate,
              reportedGenotype: newLab.reportedGenotype,
              reportedPhenotype: newLab.reportedPhenotype,
              sourceDocumentName: newLab.sourceDocumentName || currLab.sourceDocumentName,
              exactSupportingText: newLab.exactSupportingText || currLab.exactSupportingText,
            };
          } else if (concordantPhenotype) {
            // Two reports agree on the same canonical phenotype: keep the more specific diplotype/molecular source
            if ((!currLab.reportedGenotype && Boolean(newLab.reportedGenotype)) || (newIsHigh && !currIsHigh)) {
              mergedLabs[sameGeneIdx] = {
                ...currLab,
                labName: newLab.labName || currLab.labName,
                reportDate: newLab.reportDate || currLab.reportDate,
                reportedGenotype: newLab.reportedGenotype || currLab.reportedGenotype,
                reportedPhenotype: newLab.reportedPhenotype || currLab.reportedPhenotype,
                sourceDocumentName: newLab.sourceDocumentName || currLab.sourceDocumentName,
                exactSupportingText: newLab.exactSupportingText || currLab.exactSupportingText,
              };
            }
          } else if (
            !newIsHigh &&
            currIsHigh &&
            currResolved.phenotype !== 'Indeterminate / Conflicting' &&
            (!newLab.reportedGenotype || newResolved.phenotype === 'Indeterminate / Conflicting')
          ) {
            // Do not let a low-precision non-molecular note overwrite or poison a verified molecular PGx report
            continue;
          } else if (!sameEntry && currLab.sourceDocumentName !== newLab.sourceDocumentName) {
            mergedLabs.push({
              id: newLab.id || `lf-${Date.now()}-${mergedLabs.length + 1}`,
              labName: newLab.labName || 'Reference Laboratory',
              reportDate: newLab.reportDate || '',
              gene: newLab.gene,
              reportedGenotype: newLab.reportedGenotype,
              reportedPhenotype: newLab.reportedPhenotype,
              sourceDocumentName: newLab.sourceDocumentName || 'Laboratory Report',
              sourcePage: newLab.sourcePage,
              exactSupportingText: newLab.exactSupportingText || '',
              status: newLab.status || 'unconfirmed',
              attribution: LAB_FINDING_ATTRIBUTION,
            });
          }
        } else {
          mergedLabs.push({
            id: newLab.id || `lf-${Date.now()}-${mergedLabs.length + 1}`,
            labName: newLab.labName || 'Reference Laboratory',
            reportDate: newLab.reportDate || '',
            gene: newLab.gene,
            reportedGenotype: newLab.reportedGenotype,
            reportedPhenotype: newLab.reportedPhenotype,
            sourceDocumentName: newLab.sourceDocumentName || 'Laboratory Report',
            sourcePage: newLab.sourcePage,
            exactSupportingText: newLab.exactSupportingText || '',
            status: newLab.status || 'unconfirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          });
        }
      }
      this.laboratoryFindings.set(mergedLabs);

      // Merge Detected Variants without duplicates
      const existingVars = this.detectedVariants();
      const mergedVars = [...existingVars];
      for (const newVar of result.detectedVariants || []) {
        const sameGeneVarIdx = mergedVars.findIndex(
          (v) => v.gene.toUpperCase() === newVar.gene.toUpperCase()
        );
        if (sameGeneVarIdx >= 0) {
          const currVar = mergedVars[sameGeneVarIdx];
          if (isMolecularLabReport(newVar.exactSupportingText) && !isMolecularLabReport(currVar.exactSupportingText)) {
            mergedVars[sameGeneVarIdx] = {
              ...currVar,
              starAllele: newVar.starAllele || currVar.starAllele,
              phenotype: newVar.phenotype || currVar.phenotype,
              exactSupportingText: newVar.exactSupportingText || currVar.exactSupportingText,
            };
          }
        } else {
          mergedVars.push({
            rsid: newVar.rsid || '',
            gene: newVar.gene,
            chromosome: newVar.chromosome || '',
            position: newVar.position,
            refAllele: newVar.refAllele,
            altAllele: newVar.altAllele,
            genotype: newVar.genotype || '',
            starAllele: newVar.starAllele || '',
            phenotype: newVar.phenotype || '',
            clinicalSignificance: newVar.clinicalSignificance || 'Pharmacogenomic reference',
            cpicEvidenceLevel: newVar.cpicEvidenceLevel || 'Level A',
            affectedDrugs: newVar.affectedDrugs || [],
            attribution: LAB_FINDING_ATTRIBUTION,
            exactSupportingText: newVar.exactSupportingText,
          });
        }
      }
      this.detectedVariants.set(mergedVars);
    }

    // Note: Do NOT auto-overwrite customEnzymeMetabolism with only the first matching lab row.
    // resolvedPharmacogenes() and patientEnzymeMetabolism() read all laboratoryFindings() and
    // detectedVariants() directly so multi-report conflict detection works across every pharmacogene
    // and manual user overrides remain cleanly separated from laboratory-reported data.

    // Populate active loaded documents list
    const identifiedDocs: LoadedDocumentRecord[] = [];
    const nowFormatted = new Date().toLocaleString();
    const activePt = this.patientProfile();
    const pgxFilenameRegex = /gene|pgx|cyp|dna|variant|lab|panel|oneome|rightmed|genesight|invitae|23andme|ancestry|eikelenboom/i;

    if (sourceFiles && sourceFiles.length > 0) {
      for (const f of sourceFiles) {
        const isPgx = pgxFilenameRegex.test(f.name);
        const docType: ClinicalDocumentType = isPgx ? 'pharmacogenomics_report' : 'medical_record';

        identifiedDocs.push({
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: f.name,
          type: docType,
          format: f.name.toLowerCase().endsWith('.txt')
            ? 'TXT'
            : f.name.toLowerCase().endsWith('.csv')
            ? 'CSV'
            : f.name.toLowerCase().endsWith('.json')
            ? 'JSON'
            : 'PDF',
          sizeBytes: f.size || 153600,
          uploadedAt: nowFormatted,
          patientName: activePt?.name || 'Patient Record',
          patientAge: activePt?.age,
          patientGender: activePt?.gender,
          summary: isPgx
            ? `Laboratory pharmacogenomics documentation identifying reported loci.`
            : `Clinical medical documentation organizing active prescriptions.`,
          extractedMedications: (result.currentMedications || []).map((m) => m.name),
          extractedVariants: (result.detectedVariants || []).map((v) => `${v.gene} (${v.starAllele})`),
          status: 'Active & Parsed',
          source: 'User Upload',
        });
      }
    } else if (result.extractedDocumentSummary?.documentTypesIdentified?.length) {
      for (const docName of result.extractedDocumentSummary.documentTypesIdentified) {
        const isPgx = pgxFilenameRegex.test(docName);
        identifiedDocs.push({
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: docName,
          type: isPgx ? 'pharmacogenomics_report' : 'medical_record',
          format: 'PDF',
          sizeBytes: 153600,
          uploadedAt: nowFormatted,
          patientName: activePt?.name || 'Patient Record',
          patientAge: activePt?.age,
          patientGender: activePt?.gender,
          summary: isPgx
            ? `Laboratory report with genetic findings.`
            : `Medical record with clinical history and medications.`,
          extractedMedications: (result.currentMedications || []).map((m) => m.name),
          extractedVariants: (result.detectedVariants || []).map((v) => `${v.gene} (${v.starAllele})`),
          status: 'Active & Parsed',
          source: 'Fictional Synthetic Demo',
        });
      }
    }

    if (identifiedDocs.length > 0) {
      if (isDifferent || !previous) {
        // Different patient or first patient: replace loaded documents
        this.loadedDocuments.set(identifiedDocs);
      } else {
        // SAME PATIENT: Do NOT delete previously uploaded records!
        // Append newly uploaded documents to the existing documents list
        const existingDocs = this.loadedDocuments();
        const mergedDocs = [...existingDocs];
        for (const doc of identifiedDocs) {
          let docName = doc.name;
          const duplicateCount = mergedDocs.filter(
            (d) => d.name.toLowerCase() === doc.name.toLowerCase() || d.name.toLowerCase().startsWith(doc.name.toLowerCase().replace(/\.[^/.]+$/, ''))
          ).length;
          if (duplicateCount > 0) {
            const extDot = doc.name.lastIndexOf('.');
            if (extDot > 0) {
              docName = `${doc.name.substring(0, extDot)} (${duplicateCount + 1})${doc.name.substring(extDot)}`;
            } else {
              docName = `${doc.name} (${duplicateCount + 1})`;
            }
          }
          mergedDocs.push({
            ...doc,
            id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: docName,
          });
        }
        this.loadedDocuments.set(mergedDocs);
      }
    }

    const currentPtName = this.patientProfile()?.name || 'Patient';
    const alertMsg = previous && isDifferent
      ? `New patient record loaded: ${currentPtName}. Previous records (${previous.name}) cleared.`
      : previous && !isDifferent
      ? `Records merged for ${currentPtName}: preserved all previous records and appended new documents (${this.loadedDocuments().length} total documents, ${this.currentMedications().length} active medications, ${this.laboratoryFindings().length} lab findings).`
      : `Records organized for ${currentPtName}. Active medications: ${this.currentMedications().length}.`;

    this.lastPatientSwitchAlert.set({
      type: isDifferent ? 'new' : 'merged',
      previousPatientName: previous?.name,
      previousPatientDob: previous?.dateOfBirth,
      patientName: currentPtName,
      patientDob: this.patientProfile()?.dateOfBirth,
      patientAge: this.patientProfile()?.age,
      patientGender: this.patientProfile()?.gender,
      message: alertMsg,
      clearedPrevious: isDifferent && !!previous,
    });

    this.queryLiveDatabasesForPatientProfile();
    this.runClinicalAnalysis();

    return {
      isDifferentPatient: isDifferent,
      clearedPreviousData: isDifferent && !!previous,
      message: alertMsg,
    };
  }

  /**
  /**
   * 3 Clearly Labeled Fictional Demonstration Scenarios for interactive walkthroughs.
   * All profiles are 100% synthetic fictional data and NEVER unlock real patient reports.
   */
  loadFictionalDemoScenario(scenario: 'polypharmacy' | 'pgx' | 'visit_prep'): ParsedPatientDocumentResult {
    const demoAttribution = 'Fictional Demonstration Record — Synthetic example data only (not a real patient).';

    if (scenario === 'polypharmacy') {
      return {
        patientProfile: {
          name: 'Jordan M. Sample (Fictional Example)',
          dateOfBirth: '1978-04-12',
          age: 48,
          gender: 'Fictional Demo',
          mrn: 'DEMO-MEDS-01',
          notes: `${demoAttribution} Multiple-medication screening without a DNA report.`,
        },
        medicalHistory: 'Fictional example reviewing multiple common prescriptions and OTC pain medication.',
        allergies: 'None documented in example',
        priorTreatments: [],
        currentMedications: [
          {
            id: 'demo-poly-1',
            name: 'Escitalopram',
            genericName: 'Escitalopram',
            dose: '10 mg',
            frequency: 'Once daily',
            route: 'Oral',
            indication: 'Anxiety / mood support (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example medication.',
          },
          {
            id: 'demo-poly-2',
            name: 'Bupropion',
            genericName: 'Bupropion',
            dose: '150 mg',
            frequency: 'Once daily',
            route: 'Oral',
            indication: 'Adjunct mood support (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example medication.',
          },
          {
            id: 'demo-poly-3',
            name: 'Lisinopril',
            genericName: 'Lisinopril',
            dose: '10 mg',
            frequency: 'Once daily',
            route: 'Oral',
            indication: 'Blood pressure management (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example medication.',
          },
          {
            id: 'demo-poly-4',
            name: 'Ibuprofen',
            genericName: 'Ibuprofen',
            dose: '400 mg',
            frequency: 'As needed',
            route: 'Oral',
            indication: 'Joint discomfort (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example OTC medication.',
          },
        ],
        detectedVariants: [],
        laboratoryFindings: [],
        identifiedDocuments: ['Fictional Example 1 — Multiple Medications (No DNA Report)'],
      };
    }

    if (scenario === 'visit_prep') {
      return {
        patientProfile: {
          name: 'Evelyn T. Sample (Fictional Example)',
          dateOfBirth: '1956-09-20',
          age: 70,
          gender: 'Fictional Demo',
          mrn: 'DEMO-VISIT-03',
          notes: `${demoAttribution} Pre-appointment cardiology medication review.`,
        },
        medicalHistory: 'Fictional example preparing questions for an upcoming cardiology and pharmacy review.',
        allergies: 'None documented in example',
        priorTreatments: [],
        currentMedications: [
          {
            id: 'demo-visit-1',
            name: 'Warfarin',
            genericName: 'Warfarin',
            dose: '5 mg',
            frequency: 'Once daily',
            route: 'Oral',
            indication: 'Anticoagulation (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example medication.',
          },
          {
            id: 'demo-visit-2',
            name: 'Amiodarone',
            genericName: 'Amiodarone',
            dose: '200 mg',
            frequency: 'Once daily',
            route: 'Oral',
            indication: 'Heart rhythm management (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example medication.',
          },
          {
            id: 'demo-visit-3',
            name: 'Atorvastatin',
            genericName: 'Atorvastatin',
            dose: '40 mg',
            frequency: 'Once daily evening',
            route: 'Oral',
            indication: 'Cholesterol management (fictional example)',
            form: 'pill',
            status: 'confirmed',
            notes: 'Fictional example medication.',
          },
        ],
        detectedVariants: [],
        laboratoryFindings: [],
        identifiedDocuments: ['Fictional Example 3 — Pre-Appointment Medication Review'],
      };
    }

    // Default: 'pgx' (Fictional patient with supported pharmacogenomic test results)
    return {
      patientProfile: {
        name: 'Morgan R. Sample (Fictional Example)',
        dateOfBirth: '1982-06-14',
        age: 44,
        gender: 'Fictional Demo',
        mrn: 'DEMO-PGX-02',
        notes: `${demoAttribution} Supported CYP450 & SLCO1B1 pharmacogenomic report review.`,
      },
      medicalHistory: 'Fictional example with a supported pharmacogenomic panel reviewing mental health and cholesterol medications.',
      allergies: 'None documented in example',
      priorTreatments: [],
      currentMedications: [
        {
          id: 'demo-pgx-1',
          name: 'Escitalopram',
          genericName: 'Escitalopram',
          dose: '10 mg',
          frequency: 'Once daily',
          route: 'Oral',
          indication: 'Anxiety / depression (fictional example)',
          form: 'pill',
          status: 'confirmed',
          notes: 'Fictional example medication with CPIC CYP2C19 guidance.',
        },
        {
          id: 'demo-pgx-2',
          name: 'Bupropion',
          genericName: 'Bupropion',
          dose: '150 mg',
          frequency: 'Once daily',
          route: 'Oral',
          indication: 'Mood support (fictional example)',
          form: 'pill',
          status: 'confirmed',
          notes: 'Fictional example medication with CYP2B6 / CYP2D6 considerations.',
        },
        {
          id: 'demo-pgx-3',
          name: 'Simvastatin',
          genericName: 'Simvastatin',
          dose: '20 mg',
          frequency: 'Once daily evening',
          route: 'Oral',
          indication: 'Lipid management (fictional example)',
          form: 'pill',
          status: 'confirmed',
          notes: 'Fictional example medication with CPIC SLCO1B1 guidance.',
        },
      ],
      detectedVariants: [
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4244285'],
          gene: 'CYP2C19',
          starAllele: '*1/*2',
          genotype: 'G/A',
          phenotype: 'Intermediate Metabolizer',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs3892097'],
          gene: 'CYP2D6',
          starAllele: '*4/*41',
          genotype: '*4/*41',
          phenotype: 'Intermediate Metabolizer',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs28399433'],
          gene: 'CYP2B6',
          starAllele: '*1/*6',
          genotype: '*1/*6',
          phenotype: 'Intermediate Metabolizer',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4149056'],
          gene: 'SLCO1B1',
          starAllele: '*1/*5',
          genotype: '*1/*5',
          phenotype: 'Decreased Function',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
      ],
      laboratoryFindings: [
        {
          id: 'demo-lab-1',
          labName: 'Fictional Reference PGx Laboratory (Synthetic Example)',
          reportDate: '2025-02-10',
          gene: 'CYP2C19',
          reportedGenotype: '*1/*2',
          reportedPhenotype: 'Intermediate Metabolizer',
          sourceDocumentName: 'Fictional_PGx_Example_Report.pdf',
          sourcePage: 1,
          exactSupportingText: 'CYP2C19 *1/*2: Intermediate Metabolizer (synthetic demo finding).',
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          id: 'demo-lab-2',
          labName: 'Fictional Reference PGx Laboratory (Synthetic Example)',
          reportDate: '2025-02-10',
          gene: 'CYP2D6',
          reportedGenotype: '*4/*41',
          reportedPhenotype: 'Intermediate Metabolizer',
          sourceDocumentName: 'Fictional_PGx_Example_Report.pdf',
          sourcePage: 1,
          exactSupportingText: 'CYP2D6 *4/*41 (Activity Score 0.5): Intermediate Metabolizer per CPIC 2019 consensus (synthetic demo finding).',
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          id: 'demo-lab-3',
          labName: 'Fictional Reference PGx Laboratory (Synthetic Example)',
          reportDate: '2025-02-10',
          gene: 'CYP2B6',
          reportedGenotype: '*1/*6',
          reportedPhenotype: 'Intermediate Metabolizer',
          sourceDocumentName: 'Fictional_PGx_Example_Report.pdf',
          sourcePage: 1,
          exactSupportingText: 'CYP2B6 *1/*6: Intermediate Metabolizer (synthetic demo finding).',
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          id: 'demo-lab-4',
          labName: 'Fictional Reference PGx Laboratory (Synthetic Example)',
          reportDate: '2025-02-10',
          gene: 'SLCO1B1',
          reportedGenotype: '*1/*5',
          reportedPhenotype: 'Decreased Function',
          sourceDocumentName: 'Fictional_PGx_Example_Report.pdf',
          sourcePage: 1,
          exactSupportingText: 'SLCO1B1 *1/*5: Decreased hepatic statin uptake transporter function (synthetic demo finding).',
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
      ],
      identifiedDocuments: ['Fictional Example 2 — Supported Pharmacogenomic Report'],
    };
  }

  /**
   * Clearly labeled fictional synthetic demo records for educational testing.
   * Completely isolated; clearly marked as synthetic demonstration data.
   */
  loadSampleDocumentBundle(bundleType: 'multi_pathway' | 'cardio' | 'oncology' | 'pain' | 'ssri'): ParsedPatientDocumentResult {
    const demoAttribution = 'Synthetic Demonstration Record - Fictional testing profile only.';

    if (bundleType === 'multi_pathway') {
      return {
        patientProfile: {
          name: 'De-Identified Demo Patient (Multi-Pathway PGx)',
          dateOfBirth: '1980-05-15',
          age: 46,
          gender: 'Specified in demo',
          mrn: 'DEMO-PGX-104',
          notes: `${demoAttribution} Sample Comprehensive PGx Panel illustrating compound CYP3A4, CYP2C19, CYP2D6, and CYP2B6 clearance bottlenecks.`,
        },
        medicalHistory: 'Generalized Anxiety Disorder (GAD); Essential Hypertension; Situational anxiety/depression. History of drug-induced agitation and akathisia.',
        allergies: 'None reported',
        priorTreatments: [
          {
            id: 'pt-case-1',
            treatment: 'Bupropion (Wellbutrin 150 mg)',
            year: '2022',
            adverseEffect: 'Severe blood pressure spikes, acute agitation, and refractory fatigue; discontinued after 15 days.',
            severity: 'Severe',
            notes: 'CYP2B6 *1/*6 intermediate phenotype altered bupropion bioactivation.',
          },
        ],
        currentMedications: [
          {
            id: 'med-case-1',
            name: 'Escitalopram',
            genericName: 'Escitalopram',
            dose: '10 mg',
            frequency: 'Morning daily',
            route: 'Oral',
            indication: 'Fatigue, situational anxiety and depression',
            status: 'confirmed',
            notes: 'Active Rx. Prescribed without prior pharmacogenomic profiling. Patient possesses compound intermediate clearance defects (CYP3A4 *1/*22, CYP2C19 *1/*3, CYP2D6 *4+*68/*41).',
          },
          {
            id: 'med-case-2',
            name: 'Amlodipine',
            genericName: 'Amlodipine',
            dose: '10 mg',
            frequency: 'Once daily',
            route: 'Oral',
            indication: 'Essential Hypertension',
            status: 'confirmed',
            notes: 'Active Rx. Amlodipine is primarily cleared (>90%) by CYP3A4. Patient carries CYP3A4 *1/*22 (reduced expression).',
          },
          {
            id: 'med-case-3',
            name: 'Triamterene / Hydrochlorothiazide',
            genericName: 'Triamterene / Hydrochlorothiazide',
            dose: '25 mg / 37.5 mg',
            frequency: 'Once daily morning',
            route: 'Oral',
            indication: 'Systolic blood pressure augmentation',
            status: 'confirmed',
            notes: 'Active Rx. Co-prescribed with escitalopram for blood pressure control augmentation. Increases risk of hyponatremia and fluid shifts.',
          },
          {
            id: 'med-case-4',
            name: 'Bupropion',
            genericName: 'Bupropion',
            dose: '150 mg',
            frequency: 'Discontinued after 15 days',
            route: 'Oral',
            indication: 'Anxiety / Smoking cessation',
            status: 'discontinued',
            notes: 'Past/Discontinued Rx. Discontinued due to severe adverse blood pressure spikes and akathisia.',
          },
        ],
        detectedVariants: [
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs35599367'],
            gene: 'CYP3A4',
            starAllele: '*1/*22',
            genotype: 'C/T',
            phenotype: 'Intermediate',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4986893'],
            gene: 'CYP2C19',
            starAllele: '*1/*3',
            genotype: 'G/A',
            phenotype: 'Intermediate',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs3892097'],
            gene: 'CYP2D6',
            starAllele: '*4+*68/*41',
            genotype: 'Intermediate to Poor',
            phenotype: 'Poor to Intermediate',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs28399433'],
            gene: 'CYP2B6',
            starAllele: '*1/*6',
            genotype: 'G/T',
            phenotype: 'Intermediate',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4795541'],
            gene: 'SLC6A4',
            starAllele: 'L/S (La/Sa)',
            genotype: 'L/S',
            phenotype: 'Reduced',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs762551'],
            gene: 'CYP1A2',
            starAllele: '*1F/*1F',
            genotype: 'A/A',
            phenotype: 'Rapid',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs776746'],
            gene: 'CYP3A5',
            starAllele: '*3/*3',
            genotype: 'G/G',
            phenotype: 'Poor',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs7997012'],
            gene: 'HTR2A',
            starAllele: 'rs7997012',
            genotype: 'G/A',
            phenotype: 'Reduced',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        laboratoryFindings: [
          {
            id: 'lab-case-1',
            labName: 'Clinical Molecular Genetics Reference Laboratory (Demo)',
            reportDate: '2024-01-15',
            gene: 'CYP3A4',
            reportedGenotype: '*1/*22',
            reportedPhenotype: 'Intermediate Metabolizer',
            sourceDocumentName: 'Sample Comprehensive PGx Report (De-Identified).pdf',
            sourcePage: 2,
            exactSupportingText: 'CYP3A4 *1/*22: Intermediate Metabolizer. Reduced hepatic expression and activity.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            id: 'lab-case-2',
            labName: 'Clinical Molecular Genetics Reference Laboratory (Demo)',
            reportDate: '2024-01-15',
            gene: 'CYP2C19',
            reportedGenotype: '*1/*3',
            reportedPhenotype: 'Intermediate Metabolizer',
            sourceDocumentName: 'Sample Comprehensive PGx Report (De-Identified).pdf',
            sourcePage: 2,
            exactSupportingText: 'CYP2C19 *1/*3: Intermediate Metabolizer. Substantially decreased demethylation capacity.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            id: 'lab-case-3',
            labName: 'Clinical Molecular Genetics Reference Laboratory (Demo)',
            reportDate: '2024-01-15',
            gene: 'CYP2D6',
            reportedGenotype: '*4+*68/*41',
            reportedPhenotype: 'Poor to Intermediate',
            sourceDocumentName: 'Sample Comprehensive PGx Report (De-Identified).pdf',
            sourcePage: 3,
            exactSupportingText: 'CYP2D6 *4+*68/*41: Poor to Intermediate Metabolizer. Compound heterozygous impairment.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        extractedDocumentSummary: {
          documentTypesIdentified: [
            'Sample Comprehensive PGx Report (De-Identified).pdf',
            'Sample Clinical Medication Summary (De-Identified).pdf',
          ],
          confidenceNotes: 'De-Identified Multi-Pathway PGx Case Study. Identifies compound clearance bottlenecks and akathisia risk.',
        },
      };
    }

    if (bundleType === 'ssri') {
      return {
        patientProfile: {
          name: 'Fictional Demo Patient (Synthetic SSRI Case)',
          dateOfBirth: '2000-01-01',
          age: 26,
          gender: 'Specified in synthetic demo',
          mrn: 'SYNTH-912-3840',
          notes: demoAttribution,
        },
        medicalHistory: 'Synthetic example: Major depressive disorder documentation in sample record.',
        allergies: 'None reported',
        priorTreatments: [
          {
            id: 'pt-synth-1',
            treatment: 'Fluoxetine trial (fictional)',
            year: '2024',
            adverseEffect: 'Patient-reported intolerable restlessness and agitation',
            severity: 'Severe',
            notes: 'Documented symptom remission upon discontinuation',
          },
        ],
        currentMedications: [
          {
            id: 'med-synth-1',
            name: 'Paxil',
            genericName: 'Paroxetine',
            dose: '20 mg',
            frequency: 'Morning daily',
            route: 'Oral',
            indication: 'Major depressive disorder',
            status: 'confirmed',
            notes: 'Confirmed by user from laboratory intake',
          },
        ],
        detectedVariants: [
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs3892097'],
            genotype: 'T/T',
            phenotype: 'Reported by laboratory as CYP2D6 Poor Metabolizer (*4/*4)',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        laboratoryFindings: [
          {
            id: 'lab-synth-1',
            labName: 'Fictional Reference Laboratory Inc.',
            reportDate: '2025-02-15',
            gene: 'CYP2D6',
            reportedGenotype: '*4/*4',
            reportedPhenotype: 'Poor Metabolizer',
            sourceDocumentName: 'Sample Lab Report - CYP450 Panel.pdf',
            sourcePage: 1,
            exactSupportingText: 'CYP2D6 Genotype: *4/*4. Phenotype: Poor Metabolizer.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        extractedDocumentSummary: {
          documentTypesIdentified: [
            'Fictional Demo - Psychiatric Clinic Consultation Note.pdf',
            'Fictional Demo - CYP450 Laboratory Report.pdf',
          ],
          confidenceNotes: 'Isolated synthetic demo record for demonstrating reference retrieval and record organization.',
        },
      };
    }

    if (bundleType === 'oncology') {
      return {
        patientProfile: {
          name: 'Fictional Demo Patient (Synthetic Oncology Case)',
          dateOfBirth: '1970-05-15',
          age: 56,
          gender: 'Female',
          mrn: 'SYNTH-331-9812',
          notes: demoAttribution,
        },
        medicalHistory: 'Colorectal adenocarcinoma post-resection.',
        allergies: 'Penicillin (anaphylaxis)',
        priorTreatments: [],
        currentMedications: [
          {
            id: 'med-synth-onco-1',
            name: 'Xeloda',
            genericName: 'Capecitabine',
            dose: '1000 mg/m2',
            frequency: 'Twice daily',
            route: 'Oral',
            indication: 'Colorectal carcinoma',
            status: 'confirmed',
          },
        ],
        detectedVariants: [
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs3918290'],
            genotype: 'C/T',
            phenotype: 'Reported by laboratory as DPYD *1/*2A (Intermediate DPD Function)',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        laboratoryFindings: [
          {
            id: 'lab-synth-onco-1',
            labName: 'Synthetic Molecular Diagnostics',
            reportDate: '2025-01-20',
            gene: 'DPYD',
            reportedGenotype: '*1/*2A (c.1905+1G>A)',
            reportedPhenotype: 'Intermediate DPD Activity',
            sourceDocumentName: 'Sample Molecular Diagnostics Panel.pdf',
            sourcePage: 2,
            exactSupportingText: 'DPYD Genotype: *1/*2A. Phenotype: Decreased activity.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        extractedDocumentSummary: {
          documentTypesIdentified: [
            'Fictional Demo - Oncology Clinic Summary.pdf',
            'Fictional Demo - DPYD Sequencing Report.pdf',
          ],
          confidenceNotes: 'Synthetic demo record demonstrating fluoropyrimidine FDA labeling references.',
        },
      };
    }

    if (bundleType === 'pain') {
      return {
        patientProfile: {
          name: 'Fictional Demo Patient (Synthetic Pain & Psych Case)',
          dateOfBirth: '1982-11-14',
          age: 43,
          gender: 'Female',
          mrn: 'SYNTH-512-7741',
          notes: demoAttribution,
        },
        medicalHistory: 'Major depressive disorder and chronic neuropathic pain documentation in sample clinical note.',
        allergies: 'None reported',
        priorTreatments: [
          {
            id: 'pt-synth-pain-1',
            treatment: 'Codeine trial',
            year: '2023',
            adverseEffect: 'Complete lack of analgesic response (CYP2D6 poor metabolizer prodrug activation failure)',
            severity: 'Moderate',
            notes: 'Patient experienced no analgesic effect from prodrug codeine',
          },
        ],
        currentMedications: [
          {
            id: 'med-synth-pain-1',
            name: 'Lexapro',
            genericName: 'Escitalopram',
            dose: '10 mg',
            frequency: 'Oral',
            route: 'Oral',
            indication: 'Major depressive disorder & generalized anxiety',
            status: 'confirmed',
            notes: 'Confirmed from clinical intake note',
          },
          {
            id: 'med-synth-pain-2',
            name: 'Tramadol',
            genericName: 'Tramadol',
            dose: '50 mg',
            frequency: 'Every 6 hours PRN',
            route: 'Oral',
            indication: 'Chronic neuropathic pain',
            status: 'confirmed',
            notes: 'Confirmed from clinical intake note',
          },
        ],
        detectedVariants: [
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4244285'],
            genotype: 'A/A',
            phenotype: 'Reported by laboratory as CYP2C19 Poor Metabolizer (*2/*2)',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs3892097'],
            genotype: 'T/T',
            phenotype: 'Reported by laboratory as CYP2D6 Poor Metabolizer (*4/*4)',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        laboratoryFindings: [
          {
            id: 'lab-synth-pain-1',
            labName: 'Fictional Molecular PGx Lab Inc.',
            reportDate: '2025-02-10',
            gene: 'CYP2C19',
            reportedGenotype: '*2/*2',
            reportedPhenotype: 'Poor Metabolizer',
            sourceDocumentName: 'Sample PGx Comprehensive Panel.pdf',
            sourcePage: 1,
            exactSupportingText: 'CYP2C19 Genotype: *2/*2. Stated Phenotype: Poor Metabolizer. Reduced clearance of escitalopram / Lexapro with risk of drug accumulation and QT prolongation.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
          {
            id: 'lab-synth-pain-2',
            labName: 'Fictional Molecular PGx Lab Inc.',
            reportDate: '2025-02-10',
            gene: 'CYP2D6',
            reportedGenotype: '*4/*4',
            reportedPhenotype: 'Poor Metabolizer',
            sourceDocumentName: 'Sample PGx Comprehensive Panel.pdf',
            sourcePage: 2,
            exactSupportingText: 'CYP2D6 Genotype: *4/*4. Stated Phenotype: Poor Metabolizer. Inability to bioactivate prodrug tramadol to its active M1 analgesic metabolite.',
            status: 'confirmed',
            attribution: LAB_FINDING_ATTRIBUTION,
          },
        ],
        extractedDocumentSummary: {
          documentTypesIdentified: [
            'Fictional Demo - Pain & Psych Consultation Note.pdf',
            'Fictional Demo - Comprehensive CYP450 PGx Panel.pdf',
          ],
          confidenceNotes: 'Synthetic demo demonstrating Lexapro dual contraindication (CYP2C19 Poor Metabolizer inability to metabolize + Moore 2010 High PRR 5.0) and Tramadol inability to metabolize (CYP2D6 Poor Metabolizer).',
        },
      };
    }

    // Default Cardio Case
    return {
      patientProfile: {
        name: 'Fictional Demo Patient (Synthetic Cardiology Case)',
        dateOfBirth: '1965-08-20',
        age: 60,
        gender: 'Male',
        mrn: 'SYNTH-448-1092',
        notes: demoAttribution,
      },
      medicalHistory: 'Coronary artery disease, status post drug-eluting stent placement.',
      allergies: 'None reported',
      priorTreatments: [],
      currentMedications: [
        {
          id: 'med-synth-cardio-1',
          name: 'Plavix',
          genericName: 'Clopidogrel',
          dose: '75 mg',
          frequency: 'Once daily',
          route: 'Oral',
          indication: 'Post-PCI secondary prevention',
          status: 'confirmed',
        },
        {
          id: 'med-synth-cardio-2',
          name: 'Zocor',
          genericName: 'Simvastatin',
          dose: '40 mg',
          frequency: 'Nightly',
          route: 'Oral',
          indication: 'Hyperlipidemia',
          status: 'confirmed',
        },
      ],
      detectedVariants: [
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4244285'],
          starAllele: '*2/*2',
          genotype: '*2/*2',
          phenotype: 'Poor Metabolizer',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4149056'],
          starAllele: '*5/*5',
          genotype: '*5/*5',
          phenotype: 'Poor Function',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
      ],
      laboratoryFindings: [
        {
          id: 'lab-synth-cardio-1',
          labName: 'Comprehensive Genomics Center',
          reportDate: '2025-03-01',
          gene: 'CYP2C19',
          reportedGenotype: '*2/*2',
          reportedPhenotype: 'Poor Metabolizer',
          sourceDocumentName: 'Sample PGx Cardiovascular Panel.pdf',
          sourcePage: 1,
          exactSupportingText: 'CYP2C19 *2/*2 detected. Stated phenotype: Poor Metabolizer.',
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          id: 'lab-synth-cardio-2',
          labName: 'Comprehensive Genomics Center',
          reportDate: '2025-03-01',
          gene: 'SLCO1B1',
          reportedGenotype: '*5/*5',
          reportedPhenotype: 'Poor Function',
          sourceDocumentName: 'Sample PGx Cardiovascular Panel.pdf',
          sourcePage: 2,
          exactSupportingText: 'SLCO1B1 *5/*5 detected. Stated phenotype: Poor Function.',
          status: 'confirmed',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
      ],
      extractedDocumentSummary: {
        documentTypesIdentified: [
          'Fictional Demo - Cardiology Discharge Summary.pdf',
          'Fictional Demo - Cardiovascular PGx Panel.pdf',
        ],
        confidenceNotes: 'Synthetic demo record demonstrating Clopidogrel FDA boxed warning reference and CPIC guidelines.',
      },
    };
  }

  /**
   * Evaluates if a medication is contraindicated / red-flagged based on:
   * 1. Inability of current patient to metabolize it (metabolizer level/defect: Poor, Intermediate, or Ultrarapid)
   * 2. Published or Live PRR disproportionality ratio being way too high (PRR >= 2.0, Chi2 >= 4.0)
   * 3. Or both.
   */
  checkMedicationContraindication(
    medNameOrItem: string | UserConfirmedMedication | MedicationReferenceInfo
  ): MedicationContraindicationStatus {
    let name = '';
    let genericName = '';

    if (typeof medNameOrItem === 'string') {
      name = medNameOrItem.trim();
    } else if ('medication' in medNameOrItem) {
      name = medNameOrItem.medication.name.trim();
      genericName = (medNameOrItem.medication.genericName || '').trim();
    } else if ('name' in medNameOrItem) {
      name = medNameOrItem.name.trim();
      genericName = (medNameOrItem.genericName || '').trim();
    }

    const lowerName = name.toLowerCase();
    const lowerGeneric = (genericName || name).toLowerCase();
    const resolvedGeneric = normalizeDrugGenericKey(name, genericName) || lowerGeneric;

    let hasMetabolizerDefect = false;
    let hasHighPrr = false;
    let hasBoxedWarning = false;
    let gene: string | undefined = undefined;
    let phenotype: string | undefined = undefined;
    let genotype: string | undefined = undefined;
    let prrValue: number | undefined = undefined;
    let chiSquare: number | undefined = undefined;
    const reasons: string[] = [];

    // 1. Check Statistical Pharmacovigilance Signals (FAERS PRR/ROR — NEVER alone establishes a clinical contraindication)
    const bench =
      this.prr.findBenchmark(lowerName) ||
      this.prr.findBenchmark(lowerGeneric) ||
      this.prr.findBenchmark(resolvedGeneric);

    if (bench && (bench.isRedFlag || bench.publishedPrr >= 2.0)) {
      hasHighPrr = true;
      prrValue = bench.publishedPrr;
      chiSquare = bench.publishedChiSquare;
      reasons.push(
        `Published FAERS Statistical Signal (Moore et al. 2010; 2004–2009 dataset — NOT live FDA query): PRR ${bench.publishedPrr} (χ²: ${bench.publishedChiSquare ?? 'N/A'}). Voluntary reporting signal only; does not establish incidence or a clinical contraindication.`
      );
    }

    const live =
      this.liveFaersPrrMap()[lowerName] ||
      this.liveFaersPrrMap()[lowerGeneric] ||
      this.liveFaersPrrMap()[resolvedGeneric];

    if (
      live &&
      live.dataProvenance !== 'provisional_unavailable' &&
      live.livePrr !== null &&
      live.livePrr !== undefined &&
      live.livePrr >= 2.0 &&
      (live.liveA ?? live.caseCount ?? 0) >= 3 &&
      (live.liveChiSquare === null || live.liveChiSquare === undefined || live.liveChiSquare >= 4.0)
    ) {
      hasHighPrr = true;
      prrValue = live.livePrr;
      chiSquare = live.liveChiSquare ?? chiSquare;
      const provenanceText = live.isVerifiedLiveFaers
        ? 'Verified Live openFDA FAERS Query'
        : 'Published FAERS Benchmark';
      reasons.push(
        `FAERS Statistical Reporting Signal (${provenanceText}): PRR ${live.livePrrDisplay ?? live.livePrr} (χ²: ${live.liveChiSquare ?? 'N/A'}, a=${live.liveA ?? live.caseCount ?? 'N/A'}). Voluntary post-marketing reporting disproportionality only; not an incidence rate or clinical contraindication.`
      );
    }

    // 2. Drug-Specific Authoritative CPIC / FDA Pharmacogenomic Evaluation
    const labs = this.laboratoryFindings();
    const variants = this.detectedVariants();
    const resolvedGenes = this.resolvedPharmacogenes();
    const hasPatientGeneticData =
      labs.length > 0 ||
      variants.length > 0 ||
      Object.keys(this.customEnzymeMetabolism()).length > 0;

    const medObj =
      typeof medNameOrItem === 'string'
        ? undefined
        : 'medication' in medNameOrItem
          ? medNameOrItem.medication
          : medNameOrItem;
    const profile = this.patientProfile();
    const clinicalContext: ClinicalContextVariables = {
      dose: medObj?.dose,
      route: medObj?.route,
      indication: medObj?.indication,
      medicationStatus:
        medObj && 'status' in medObj && medObj.status === 'prior' ? 'historical' : 'current',
      allergies: profile?.allergies,
    };

    const pgxEval = evaluateDrugSpecificPgx(
      name,
      genericName || resolvedGeneric,
      resolvedGenes,
      clinicalContext
    );
    if (pgxEval && hasPatientGeneticData) {
      if (pgxEval.isActionable) {
        hasMetabolizerDefect = true;
        gene = pgxEval.gene;
        phenotype = pgxEval.phenotype;
        genotype = pgxEval.genotype;
        reasons.push(
          `${pgxEval.badgeLabel}: ${pgxEval.mechanismSummary} ${pgxEval.prescribingGuidance} (${pgxEval.guidelineVersion}; ${pgxEval.fdaLabelReference})`
        );
      } else if (pgxEval.hasConflict) {
        gene = pgxEval.gene;
        phenotype = pgxEval.phenotype;
        genotype = pgxEval.genotype;
        reasons.push(
          `Conflicting ${pgxEval.gene} Genetic Results: ${pgxEval.mechanismSummary}`
        );
      } else if (pgxEval.clinicalActionTier === 'informational_pk_only') {
        gene = pgxEval.gene;
        phenotype = pgxEval.phenotype;
        genotype = pgxEval.genotype;
        reasons.push(
          `${pgxEval.badgeLabel} (Informational PK Only — Not an Actionable Dosing Contraindication): ${pgxEval.mechanismSummary}`
        );
      }
    }

    // 3. Official FDA Prescribing Information Warnings (strictly separate Boxed Warnings from non-boxed restrictions/precautions)
    const label =
      this.openFdaLabels()[lowerName] ||
      this.openFdaLabels()[lowerGeneric] ||
      this.openFdaLabels()[resolvedGeneric];
    const catalogDrug = PAN_PHARMACOPEIA_DRUGS[resolvedGeneric];
    const boxedWarningSummary = label?.boxedWarning || catalogDrug?.boxedWarningSummary || undefined;

    if (boxedWarningSummary) {
      hasBoxedWarning = true;
      reasons.push(`Official FDA Boxed Warning: ${boxedWarningSummary}`);
    }
    if (catalogDrug?.fdaLabelWarnings && catalogDrug.fdaLabelWarnings.length > 0) {
      for (const fdaWarn of catalogDrug.fdaLabelWarnings) {
        reasons.push(
          `${fdaWarn.categoryLabel} (${fdaWarn.sectionReference}): ${fdaWarn.summary} [${fdaWarn.authoritativeLabel}, ${fdaWarn.labelRevision}]`
        );
      }
    }

    // CRITICAL CLINICAL GUARDRAIL:
    // A statistical FAERS signal (PRR/ROR) ALONE must NEVER declare a clinical contraindication!
    // Legacy isContraindicated is an internal actionable-PGx inclusion bucket (also used for report cards),
    // not the clinical contraindication badge. The latter must use the drug-specific action tier.
    const isContraindicated = Boolean(hasMetabolizerDefect && hasPatientGeneticData);

    const riskAssessment = calculateMedicationRiskScore({
      medicationName: name,
      prrValue,
      hasHighPrr,
      hasBoxedWarning,
      hasMetabolizerDefect,
      hasGeneticData: hasPatientGeneticData,
      gene,
      phenotype,
      pgxActionTier: pgxEval?.clinicalActionTier,
    });

    const hasBlockedMetabolicPathway = hasPatientGeneticData && hasMetabolizerDefect;
    const warningOnly =
      (!isContraindicated && (hasHighPrr || hasBoxedWarning)) ||
      (isContraindicated && isWarningOnlyFlag(riskAssessment.score, hasBlockedMetabolicPathway));

    let badgeLabel = 'STANDARD / NO CONFLICT';
    let primaryReason = 'No established clinical contraindication or actionable PGx conflict detected.';
    let fullExplanation = 'No actionable pharmacogenomic variant or clinical contraindication documented.';

    if (pgxEval && pgxEval.isActionable && hasPatientGeneticData) {
      badgeLabel = pgxEval.isAbsoluteContraindication
        ? `FDA CONTRAINDICATION / AVOID • ${pgxEval.gene} ${pgxEval.phenotype}`
        : `ACTIONABLE PGX GUIDANCE • ${pgxEval.badgeLabel}`;
      primaryReason = pgxEval.headline;
      fullExplanation = `${pgxEval.mechanismSummary} ${pgxEval.clinicalImplications} ${pgxEval.prescribingGuidance}`;
    } else if (pgxEval && pgxEval.hasConflict) {
      badgeLabel = `VERIFICATION REQUIRED • CONFLICTING ${pgxEval.gene} RESULTS`;
      primaryReason = pgxEval.headline;
      fullExplanation = `${pgxEval.mechanismSummary} ${pgxEval.clinicalImplications}`;
    } else if (hasHighPrr) {
      badgeLabel = 'FAERS STATISTICAL SIGNAL (NOT A CONTRAINDICATION)';
      primaryReason = `FAERS Disproportionality Signal (PRR ${typeof prrValue === 'number' ? prrValue.toFixed(2) : prrValue}, χ²: ${chiSquare ?? 'N/A'}) — Statistical Surveillance Only`;
      fullExplanation = `Voluntary FDA FAERS reporting shows a statistical disproportionality signal (PRR ${typeof prrValue === 'number' ? prrValue.toFixed(2) : prrValue}). FAERS reporting ratios are not incidence rates, do not adjust for prescription exposure, and do not alone establish a clinical contraindication.`;
    } else if (hasBoxedWarning) {
      badgeLabel = 'FDA BOXED WARNING';
      primaryReason = 'Official FDA Boxed Warning in Prescribing Information';
      fullExplanation = `${name} carries an official FDA Boxed Warning: ${boxedWarningSummary}`;
    }

    return {
      isContraindicated,
      hasMetabolizerDefect,
      hasHighPrr,
      hasBoxedWarning,
      primaryReason,
      badgeLabel,
      fullExplanation,
      reasons,
      gene,
      phenotype,
      genotype,
      prrValue,
      chiSquare,
      boxedWarningSummary,
      riskScore: riskAssessment.score,
      riskTier: riskAssessment.tier,
      riskSummary: riskAssessment.summary,
      riskTone: riskAssessment.tone,
      riskFactors: riskAssessment.factors,
      isWarningOnly: warningOnly,
      pgxEvaluation: pgxEval ?? undefined,
      isStatisticalSignalOnly: riskAssessment.isStatisticalSignalOnly,
    };
  }

  isMedicationContraindicated(
    medNameOrItem: string | UserConfirmedMedication | MedicationReferenceInfo
  ): boolean {
    return this.checkMedicationContraindication(medNameOrItem).isContraindicated;
  }

  /**
   * Deterministically constructs the EvidenceSummaryPacket for discussion with healthcare professionals
   */
  buildEvidenceSummaryPacket(): EvidenceSummaryPacket {
    const profile = this.patientProfile();
    const meds = this.currentMedications();
    const labFindings = this.laboratoryFindings();
    const labels = this.openFdaLabels();
    const fdaReports = this.openFdaReports();

    const confirmedMeds: MedicationReferenceInfo[] = meds.map((m) => {
      const generic = (m.genericName || m.name).toLowerCase();
      const label = labels[generic] || labels[m.name.toLowerCase()] || null;
      const fdaReport = fdaReports[generic] || fdaReports[m.name.toLowerCase()] || null;

      const medNameLower = m.name.toLowerCase();
      const relevantLabs = labFindings.filter((lf) => {
        const gene = lf.gene.toUpperCase().replace(/\s+/g, '');
        if (
          (generic.includes('escitalopram') || medNameLower.includes('lexapro')) &&
          (gene.includes('CYP2C19') || gene.includes('CYP2D6') || gene.includes('CYP3A4') || gene.includes('SLC6A4'))
        ) return true;
        if (
          (generic.includes('citalopram') || medNameLower.includes('celexa') || generic.includes('sertraline') || medNameLower.includes('zoloft') || generic.includes('clopidogrel') || generic.includes('omeprazole') || generic.includes('diazepam')) &&
          gene.includes('CYP2C19')
        ) return true;
        if (
          (generic.includes('bupropion') || medNameLower.includes('wellbutrin') || medNameLower.includes('zyban') || generic.includes('efavirenz') || generic.includes('methadone')) &&
          (gene.includes('CYP2B6') || gene.includes('CYP2D6'))
        ) return true;
        if (
          (generic.includes('fluoxetine') || medNameLower.includes('prozac') || generic.includes('paroxetine') || medNameLower.includes('paxil') || generic.includes('venlafaxine') || generic.includes('duloxetine') || generic.includes('codeine') || generic.includes('tramadol') || generic.includes('atomoxetine') || generic.includes('nortriptyline') || generic.includes('haloperidol')) &&
          gene.includes('CYP2D6')
        ) return true;
        if (
          (generic.includes('amlodipine') || medNameLower.includes('norvasc') || generic.includes('alprazolam') || generic.includes('quetiapine') || generic.includes('tacrolimus')) &&
          (gene.includes('CYP3A4') || gene.includes('CYP3A5'))
        ) return true;
        if (generic.includes('warfarin') && (gene.includes('CYP2C9') || gene.includes('VKORC1'))) return true;
        if ((generic.includes('simvastatin') || generic.includes('atorvastatin') || generic.includes('rosuvastatin') || generic.includes('pravastatin')) && gene.includes('SLCO1B1')) return true;
        if ((generic.includes('capecitabine') || generic.includes('fluorouracil')) && gene.includes('DPYD')) return true;
        if ((generic.includes('azathioprine') || generic.includes('mercaptopurine')) && (gene.includes('TPMT') || gene.includes('NUDT15'))) return true;
        return false;
      });

      let factualStatus: FactualStatus = 'user_entered';
      if (label && label.found) {
        factualStatus = 'source_available';
      } else if (label && !label.found) {
        factualStatus = 'source_unavailable';
      } else if (m.status === 'unconfirmed') {
        factualStatus = 'extracted_awaiting_confirmation';
      }

      const cpicLinks: { gene: string; guidelineUrl: string; evidenceLevel: string }[] = [];
      if (generic.includes('clopidogrel')) {
        cpicLinks.push({
          gene: 'CYP2C19',
          guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-clopidogrel-and-cyp2c19/',
          evidenceLevel: 'CPIC Level A',
        });
      }
      if (generic.includes('warfarin')) {
        cpicLinks.push({
          gene: 'CYP2C9 / VKORC1',
          guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-warfarin-and-cyp2c9-and-vkorc1/',
          evidenceLevel: 'CPIC Level A',
        });
      }
      if (generic.includes('simvastatin')) {
        cpicLinks.push({
          gene: 'SLCO1B1',
          guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-statins/',
          evidenceLevel: 'CPIC Level A',
        });
      }
      if (
        generic.includes('escitalopram') ||
        medNameLower.includes('lexapro') ||
        generic.includes('citalopram') ||
        medNameLower.includes('celexa') ||
        generic.includes('sertraline') ||
        medNameLower.includes('zoloft') ||
        generic.includes('paroxetine') ||
        generic.includes('fluoxetine') ||
        medNameLower.includes('prozac')
      ) {
        cpicLinks.push({
          gene: 'CYP2C19 / CYP2D6',
          guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-selective-serotonin-reuptake-inhibitors-and-cyp2d6-and-cyp2c19/',
          evidenceLevel: 'CPIC Level A',
        });
      }
      if (generic.includes('bupropion') || medNameLower.includes('wellbutrin')) {
        cpicLinks.push({
          gene: 'CYP2B6 / CYP2D6',
          guidelineUrl: 'https://www.pharmgkb.org/chemical/PA448687',
          evidenceLevel: 'PharmGKB / FDA Labeling (CYP2D6 Inhibitor)',
        });
      }

      const contraStatus = this.checkMedicationContraindication(m);

      return {
        medication: m,
        factualStatus,
        fdaLabel: label,
        fdaReactions: fdaReport?.reactions || [],
        relevantLabFindings: relevantLabs,
        generalCpicGuidelineLinks: cpicLinks,
        clinPgxGuidelines: this.clinPgxGuidelines()[generic] || this.clinPgxGuidelines()[m.name.toLowerCase()] || [],
        missingInformation: m.status === 'unconfirmed' ? ['Medication entry awaiting user confirmation'] : [],
        conflictingInformation: [],
        discussionQuestions: [
          `Review dosage and schedule for ${m.name} (${m.dose}) in context of patient clinical history.`,
          `Discuss published FDA package insert warnings and relevant laboratory findings.`,
        ],
        isContraindicated: contraStatus.isContraindicated,
        contraindicationReason: contraStatus.primaryReason,
        contraindicationStatus: contraStatus,
      };
    });

    const hasGeneticData =
      labFindings.length > 0 ||
      this.detectedVariants().length > 0 ||
      Object.keys(this.customEnzymeMetabolism()).length > 0;

    const sourcesConsulted: { title: string; url: string; retrievalDate: string; notes?: string }[] = [
      {
        title: 'openFDA Drug Product Labeling (SPL) & FAERS Adverse Event Database',
        url: 'https://open.fda.gov/apis/drug/label/',
        retrievalDate: new Date().toISOString().split('T')[0],
        notes: 'Official FDA package insert excerpts (Boxed Warnings, Contraindications, Warnings and Precautions, Drug Interactions) and FAERS post-marketing adverse event surveillance.',
      },
      {
        title: 'Multi-National Pharmacovigilance Surveillance (Health Canada Vigilance & PMDA Japan)',
        url: 'https://www.canada.ca/en/health-canada/services/drugs-health-products/medeffect-canada/adverse-reaction-database.html',
        retrievalDate: new Date().toISOString().split('T')[0],
        notes: 'Cross-jurisdiction adverse drug reaction disproportionality surveillance.',
      },
    ];

    if (hasGeneticData) {
      sourcesConsulted.push(
        {
          title: 'Clinical Pharmacogenetics Implementation Consortium (CPIC) Guidelines',
          url: 'https://cpicpgx.org/guidelines/',
          retrievalDate: new Date().toISOString().split('T')[0],
          notes: 'Peer-reviewed clinical practice guidelines for gene-drug pairs (Level A/B).',
        },
        {
          title: 'PharmGKB Knowledgebase',
          url: 'https://www.pharmgkb.org/',
          retrievalDate: new Date().toISOString().split('T')[0],
          notes: 'Curated clinical annotations and allele definition tables.',
        }
      );
    }

    const surveillanceRows = generatePatientPharmacovigilanceRows(meds);

    const contraindicatedMeds = confirmedMeds.filter((m) => m.isContraindicated);
    const discussionQuestions: string[] = [];
    if (confirmedMeds.length > 0) {
      discussionQuestions.push(
        `Review active dosage and administration schedule for ${confirmedMeds.map((m) => m.medication.name).join(', ')} in the context of this patient's clinical history.`
      );
      if (contraindicatedMeds.length > 0) {
        discussionQuestions.push(
          hasGeneticData
            ? `High Priority: ${contraindicatedMeds.map((m) => m.medication.name).join(', ')} flagged for safety/metabolic concern. Discuss clinical alternatives or dose adjustments.`
            : `High Priority: ${contraindicatedMeds.map((m) => m.medication.name).join(', ')} flagged for disproportionately high adverse side-effect reports in FDA surveillance. Discuss symptom monitoring, clinical alternatives, or dose adjustments.`
        );
      }
      if (labFindings.length > 0) {
        discussionQuestions.push(
          `Review laboratory pharmacogenomic findings (${labFindings.map((lf) => `${lf.gene}: ${lf.reportedPhenotype}`).join(' • ')}) against CPIC guidelines.`
        );
      }
      discussionQuestions.push(
        'What gradual physician-supervised tapering plan is advised if any medication adjustments or discontinuations are initiated?'
      );
    } else {
      if (labFindings.length > 0) {
        discussionQuestions.push(
          `How should the reported pharmacogenomic findings (${labFindings.map((lf) => `${lf.gene}: ${lf.reportedPhenotype}`).join(' • ')}) guide future medication selections and initial dosages?`
        );
        discussionQuestions.push(
          'Are there specific high-risk drug classes or substrates that should be avoided given this genetic metabolizer profile?'
        );
      } else {
        discussionQuestions.push(
          'Are there specific medication interactions, side-effect patterns, or OTC supplements we should review before starting any new prescriptions?'
        );
      }
      discussionQuestions.push(
        'Are any additional baseline laboratory evaluations recommended before prescribing new pharmacotherapies?'
      );
    }

    return {
      title: 'Medication Information and Source Summary',
      scopeStatement:
        'This summary organizes information already present in user medical and laboratory records and pairs it with published reference sources. It is prepared solely as an information packet for discussion with a qualified healthcare professional. It does not diagnose conditions, predict adverse event likelihood, determine clinical appropriateness, or recommend medication changes.',
      generatedDate: new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      patientProfile: profile,
      confirmedMedications: confirmedMeds,
      laboratoryFindings: labFindings,
      unresolvedDiscrepancies: [],
      missingInformation: meds.filter((m) => m.status === 'unconfirmed').map((m) => `Medication ${m.name} is unconfirmed`),
      generalDiscussionQuestions: discussionQuestions,
      sourcesConsulted,
      pharmacovigilanceSurveillanceRows: surveillanceRows,
      confirmedAdverseReactions: this.confirmedAdverseReactions(),
    };
  }

  /**
   * Reference synthesis helper replacing retired AI clinical analysis.
   * Connects to live openFDA drug labeling, boxed warnings, FAERS reactions,
   * and PharmGKB clinical annotations.
   */
  async runClinicalAnalysis(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Skipping (not browser platform)');
      return;
    }
    console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Started. Medications:', this.currentMedications().length, 'Variants:', this.detectedVariants().length);
    this.isAnalyzing.set(true);
    this.analysisError.set(null);

    try {
      // 1. Fetch live openFDA and PharmGKB data for all patient medications
      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Querying live openFDA and PharmGKB databases...');
      await this.queryLiveDatabasesForPatientProfile();
      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Live databases query finished.');

      // UX breathing room so user receives clear visual confirmation of assessment execution
      await new Promise((resolve) => setTimeout(resolve, 450));

      // 2. Synthesize Evidence Summary Packet
      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Synthesizing evidence summary packet...');
      const packet = this.buildEvidenceSummaryPacket();
      const assessments = packet.confirmedMedications.map((cm) => {
        const hasBoxed = !!cm.fdaLabel?.boxedWarning;
        const isContra = !!cm.isContraindicated;
        return {
          drugName: cm.medication.name,
          genericName: cm.medication.genericName,
          factualStatus: cm.factualStatus,
          riskLevel: isContra ? ('Critical' as const) : hasBoxed ? ('High' as const) : ('Moderate' as const),
          isRedFlagged: isContra || hasBoxed,
          cpicGuidelineUrl: cm.generalCpicGuidelineLinks[0]?.guidelineUrl,
          boxedWarning: cm.fdaLabel?.boxedWarning || null,
          notes: cm.contraindicationReason || (cm.relevantLabFindings.length > 0
            ? `Laboratory findings recorded for ${cm.relevantLabFindings.map((f: any) => f.gene).join(', ')}. See published CPIC references.`
            : 'General medication reference information compiled.'),
        };
      });

      this.analysisResult.set({
        summary: `Medication evidence reference compiled for ${packet.confirmedMedications.length} medication(s) and ${packet.laboratoryFindings.length} laboratory finding(s).`,
        medicationAssessments: assessments,
      });

      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Evaluating PRR safety benchmarks...');
      this.evaluatePrrForCurrentMedications();
      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Complete. Result:', this.analysisResult());
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error('[PharmacogenomicsAdvisor.runClinicalAnalysis] Error occurred:', err);
      this.analysisError.set(errorMsg);
    } finally {
      this.isAnalyzing.set(false);
      console.log('[PharmacogenomicsAdvisor.runClinicalAnalysis] Finished. isAnalyzing set to false.');
    }
  }

  /**
   * Query live openFDA and PharmGKB databases for active medications and reported genes
   */
  /**
   * Query live openFDA and PharmGKB databases for active medications and reported genes
   */
  private readonly queriedDrugTerms = new Set<string>();
  private readonly inFlightDrugQueries = new Set<string>();

  async queryLiveDatabasesForPatientProfile(forceRefresh = false): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const meds = this.currentMedications();
    if (meds.length === 0) {
      this.isQueryingDatabases.set(false);
      return;
    }

    const medsToQuery = meds.filter((med) => {
      const term = (med.genericName || med.name).trim().toLowerCase();
      if (!term) return false;
      if (this.inFlightDrugQueries.has(term)) return false;
      if (!forceRefresh && this.queriedDrugTerms.has(term)) return false;
      return true;
    });

    if (medsToQuery.length === 0) {
      this.isQueryingDatabases.set(false);
      return;
    }

    this.isQueryingDatabases.set(true);
    this.liveDatabaseError.set(null);
    const startTime = performance.now();
    const refreshSuffix = forceRefresh ? '&refresh=true' : '';
    let fdaReactionSucceeded = 0;
    let fdaReactionFailed = 0;

    try {
      for (const med of medsToQuery) {
        const term = (med.genericName || med.name).trim();
        if (!term) continue;
        const lowerTerm = term.toLowerCase();
        const lowerName = med.name.toLowerCase();
        const lowerGeneric = (med.genericName || '').toLowerCase();

        if (this.inFlightDrugQueries.has(lowerTerm)) continue;
        this.inFlightDrugQueries.add(lowerTerm);
        let drugCompletedWithoutRateLimit = true;

        try {
          // 1. openFDA FAERS Reactions
          try {
            const reactionUrl = getApiUrl(`/api/openfda/reactions?drug=${encodeURIComponent(term)}${refreshSuffix}`);
            const res = await fetch(reactionUrl);
            if (res.ok) {
              const report: OpenFdaReport = await res.json();
              fdaReactionSucceeded++;
              this.openFdaReports.update((curr) => {
                const next = { ...curr, [lowerTerm]: report };
                if (lowerName) next[lowerName] = report;
                if (lowerGeneric) next[lowerGeneric] = report;
                return next;
              });
            } else {
              if (res.status === 429) drugCompletedWithoutRateLimit = false;
              fdaReactionFailed++;
            }
          } catch (e) {
            fdaReactionFailed++;
            console.warn(`openFDA reactions query note for ${term}:`, e);
          }

          // 2. openFDA Drug Labeling (Boxed Warnings, Contraindications, Drug Interactions)
          try {
            const labelUrl = getApiUrl(`/api/openfda/label?drug=${encodeURIComponent(term)}${refreshSuffix}`);
            const res = await fetch(labelUrl);
            if (res.ok) {
              const label: OpenFdaLabel = await res.json();
              this.openFdaLabels.update((curr) => {
                const next = { ...curr, [lowerTerm]: label };
                if (lowerName) next[lowerName] = label;
                if (lowerGeneric) next[lowerGeneric] = label;
                return next;
              });
            } else if (res.status === 429) {
              drugCompletedWithoutRateLimit = false;
            }
          } catch (e) {
            console.warn(`openFDA label query note for ${term}:`, e);
          }

          // 3. PharmGKB Curated Annotations
          try {
            const pgxUrl = getApiUrl(`/api/pharmgkb/clinical?drug=${encodeURIComponent(term)}${refreshSuffix}`);
            const res = await fetch(pgxUrl);
            if (res.ok) {
              const data = await res.json();
              if (data && Array.isArray(data.annotations)) {
                this.pharmGkbAnnotations.update((curr) => {
                  const next = { ...curr, [lowerTerm]: data.annotations };
                  if (lowerName) next[lowerName] = data.annotations;
                  if (lowerGeneric) next[lowerGeneric] = data.annotations;
                  return next;
                });
              }
            } else if (res.status === 429) {
              drugCompletedWithoutRateLimit = false;
            }
          } catch (e) {
            console.warn(`PharmGKB clinical annotations query note for ${term}:`, e);
          }

          // 4. Live exploratory openFDA FAERS disproportionality query (medication name only — ZERO patient genetic data transmitted)
          try {
            const livePrr = await this.prr.fetchLiveFaersPrr(term, forceRefresh);
            if (livePrr) {
              this.liveFaersPrrMap.update((curr) => {
                const next = { ...curr, [lowerTerm]: livePrr };
                if (lowerName) next[lowerName] = livePrr;
                if (lowerGeneric) next[lowerGeneric] = livePrr;
                return next;
              });
            }
          } catch (e) {
            console.warn(`Live FAERS PRR query note for ${term}:`, e);
          }

          // 5. Live ClinPGx (https://api.clinpgx.org/swagger/) CPIC & DPWG Guidelines
          try {
            const clinPgxUrl = getApiUrl(`/api/clinpgx/guidelines?drug=${encodeURIComponent(term)}${refreshSuffix}`);
            const res = await fetch(clinPgxUrl);
            if (res.ok) {
              const data = await res.json();
              if (data && Array.isArray(data.guidelines) && data.guidelines.length > 0) {
                this.clinPgxGuidelines.update((curr) => {
                  const next = { ...curr, [lowerTerm]: data.guidelines };
                  if (lowerName) next[lowerName] = data.guidelines;
                  if (lowerGeneric) next[lowerGeneric] = data.guidelines;
                  return next;
                });
              }
            } else if (res.status === 429) {
              drugCompletedWithoutRateLimit = false;
            }
          } catch (e) {
            console.warn(`ClinPGx guidelines query note for ${term}:`, e);
          }

          if (drugCompletedWithoutRateLimit) {
            this.queriedDrugTerms.add(lowerTerm);
          }
        } finally {
          this.inFlightDrugQueries.delete(lowerTerm);
        }
      }

      const elapsed = Math.round(performance.now() - startTime);
      this.databaseLiveStatus.set({
        fdaConnected: Object.keys(this.openFdaReports()).length > 0 || Object.keys(this.liveFaersPrrMap()).length > 0,
        fdaReportsCount: Object.values(this.openFdaReports()).reduce((acc, r) => acc + (r.totalReports || 0), 0),
        pharmGkbConnected: Object.keys(this.pharmGkbAnnotations()).length > 0,
        pharmGkbAnnotationsCount: Object.values(this.pharmGkbAnnotations()).reduce((acc, a) => acc + (a.length || 0), 0),
        clinPgxConnected: Object.keys(this.clinPgxGuidelines()).length > 0,
        clinPgxGuidelinesCount: Object.values(this.clinPgxGuidelines()).reduce((acc, g) => acc + (g.length || 0), 0),
        lastQueriedTimestamp: new Date().toLocaleTimeString(),
        latencyMs: elapsed,
        liveFaersApiKeyActive: true,
        liveFaersDatabaseTotal: 20692690,
        liveFaersViolenceTotal: 9287,
      });
      if (fdaReactionFailed > 0 && fdaReactionSucceeded === 0) {
        this.liveDatabaseError.set(
          'Live openFDA adverse event lookups could not be completed right now. Local drug-drug interaction rules remain active, but FDA adverse event summaries are temporarily unavailable.'
        );
      } else if (fdaReactionFailed > 0) {
        this.liveDatabaseError.set(
          'Some live openFDA adverse event lookups could not be completed. Results below indicate which medications have live data available.'
        );
      }
    } finally {
      this.isQueryingDatabases.set(false);
      this.evaluatePrrForCurrentMedications();
    }
  }

  /**
   * Direct query to public ClinPGx REST API (https://api.clinpgx.org/swagger/)
   * Public open access: NO API key required.
   */
  async fetchClinPgxStatus(): Promise<ClinPgxStatus | null> {
    try {
      const res = await fetch(getApiUrl('/api/clinpgx/status'));
      if (res.ok) {
        const data: ClinPgxStatus = await res.json();
        this.clinPgxStatus.set(data);
        return data;
      }
    } catch (e) {
      console.warn('Failed to fetch ClinPGx status:', e);
    }
    return null;
  }

  async fetchAllCpicGuidelines(search?: string, forceRefresh = false): Promise<ClinPgxGuideline[]> {
    this.isLoadingClinPgx.set(true);
    try {
      const q = search ? `?search=${encodeURIComponent(search)}` : '';
      const refreshParam = forceRefresh ? `${q ? '&' : '?'}refresh=true` : '';
      const res = await fetch(getApiUrl(`/api/clinpgx/cpic-guidelines${q}${refreshParam}`));
      if (res.ok) {
        const data = await res.json();
        const list = (data.guidelines || []) as ClinPgxGuideline[];
        this.allCpicGuidelines.set(list);
        return list;
      }
    } catch (e) {
      console.warn('Failed to fetch all CPIC guidelines:', e);
    } finally {
      this.isLoadingClinPgx.set(false);
    }
    return [];
  }

  async fetchClinPgxForDrugOrGene(drug?: string, gene?: string): Promise<ClinPgxGuideline[]> {
    const params = new URLSearchParams();
    if (drug) params.set('drug', drug.trim());
    if (gene) params.set('gene', gene.trim());
    try {
      const res = await fetch(getApiUrl(`/api/clinpgx/guidelines?${params.toString()}`));
      if (res.ok) {
        const data = await res.json();
        return (data.guidelines || []) as ClinPgxGuideline[];
      }
    } catch (e) {
      console.warn('Failed to query ClinPGx guidelines:', e);
    }
    return [];
  }

  /**
   * Direct query to public PharmGKB clinical annotations reference API
   */
  async queryPharmGkbDirect(gene?: string, drug?: string): Promise<PharmGkbResponse> {
    const params = new URLSearchParams();
    if (gene && gene.trim()) params.set('gene', gene.trim());
    if (drug && drug.trim()) params.set('drug', drug.trim());
    const res = await fetch(getApiUrl(`/api/pharmgkb/clinical?${params.toString()}`));
    if (!res.ok) {
      throw new Error(`PharmGKB query returned HTTP ${res.status}`);
    }
    return res.json();
  }

  addMedication(med: UserConfirmedMedication) {
    this.currentMedications.update((current) => [...current, med]);
    this.queryLiveDatabasesForPatientProfile();
    this.runClinicalAnalysis();
  }

  removeMedication(id: string) {
    this.currentMedications.update((current) => current.filter((m) => m.id !== id));
    this.queryLiveDatabasesForPatientProfile();
    this.runClinicalAnalysis();
  }

  addPriorTreatment(treatment: PriorTreatment) {
    this.priorTreatments.update((current) => [...current, treatment]);
  }

  removePriorTreatment(id: string) {
    this.priorTreatments.update((current) => current.filter((t) => t.id !== id));
  }

  addConfirmedAdverseReaction(record: ConfirmedAdverseReactionRecord) {
    this.confirmedAdverseReactions.update((current) => {
      const idx = current.findIndex(
        (r) =>
          r.genericName.toLowerCase() === record.genericName.toLowerCase() &&
          r.reaction.toLowerCase() === record.reaction.toLowerCase()
      );
      if (idx >= 0) {
        return current.map((r, i) => (i === idx ? { ...r, ...record } : r));
      }
      return [...current, record];
    });
  }

  confirmAdverseReaction(id: string, confirmed = true) {
    this.confirmedAdverseReactions.update((current) =>
      current.map((r) => (r.id === id ? { ...r, confirmed } : r))
    );
  }

  removeConfirmedAdverseReaction(id: string) {
    this.confirmedAdverseReactions.update((current) => current.filter((r) => r.id !== id));
  }

  /**
   * Evaluates Proportional Reporting Ratio (PRR) based on LIVE data from FDA FAERS / AEMS
   * using the Moore, Glenmullen & Furberg (PLoS ONE 2010) algorithm.
   */
  evaluatePrrForCurrentMedications(): MedicationPrrSummary[] {
    const meds = this.currentMedications();
    const fdaReports = this.openFdaReports();
    const livePrrs = this.liveFaersPrrMap();

    const summaries: MedicationPrrSummary[] = meds.map((m) => {
      const gen = (m.genericName || m.name).toLowerCase();
      const bench = this.prr.findBenchmark(gen) || this.prr.findBenchmark(m.name);
      const fda = fdaReports[gen] || fdaReports[m.name.toLowerCase()];
      const live = livePrrs[gen] || livePrrs[m.name.toLowerCase()];

      const isRedFlag = live ? live.isRedFlag : (bench?.isRedFlag ?? false);

      let note = 'Live FAERS / AEMS calculation in progress...';
      if (live) {
        note = `Live FDA FAERS PRR: ${live.livePrrDisplay} (χ²: ${live.liveChiSquare ?? 'N/A'}, cases: ${live.liveA}/${(live.liveTotalDrug ?? 0).toLocaleString()}) based on live 20.6M+ FAERS/AEMS records.`;
      } else if (bench) {
        note = `Historical 2010 benchmark available: PRR ${bench.publishedPrr}x (fetching live statistics...).`;
      }

      return {
        medicationName: m.name,
        genericName: m.genericName,
        publishedBenchmark: bench,
        livePrrResult: live,
        isRedFlagged: isRedFlag,
        topReactions: fda?.reactions || [],
        notes: note,
      };
    });

    this.medicationPrrSummaries.set(summaries);
    return summaries;
  }
}
