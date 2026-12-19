import { Injectable, inject, signal, computed, effect, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  PatientProfile,
  GenomicVariant,
  UserConfirmedMedication,
  PriorTreatment,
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

export type CanonicalMetabolizerPhenotype =
  | 'Normal Metabolizer'
  | 'Poor Metabolizer'
  | 'Intermediate Metabolizer'
  | 'Ultrarapid Metabolizer'
  | 'Rapid Metabolizer';

export interface NormalizedEnzymeMetabolism {
  phenotype: CanonicalMetabolizerPhenotype;
  genotype: string;
  isDefective: boolean;
}

/**
 * Normalizes any extracted, lab-reported, or user-selected phenotype and star-allele genotype
 * into standard CPIC / ClinPGx canonical metabolism phenotypes:
 * - 'Normal Metabolizer'
 * - 'Poor Metabolizer'
 * - 'Intermediate Metabolizer'
 * - 'Ultrarapid Metabolizer'
 * - 'Rapid Metabolizer'
 *
 * Guarantees that the phenotype is NEVER blank, undefined, or unrecognized by HTML select dropdowns.
 */
export function normalizeEnzymePhenotype(
  rawPhenotype?: string | null,
  rawGenotype?: string | null,
  gene?: string | null
): NormalizedEnzymeMetabolism {
  const p = (rawPhenotype || '').toLowerCase().trim();
  const g = (rawGenotype || '').toLowerCase().trim();
  const cleanGene = (gene || '').toUpperCase().trim();

  let phenotype: CanonicalMetabolizerPhenotype = 'Normal Metabolizer';
  let isDefective = false;

  // 1. Textual Phenotype matching
  if (
    p.includes('poor') ||
    p.includes('deficient') ||
    p.includes('deficiency') ||
    p.includes('non-functional') ||
    p.includes('no-function') ||
    p.includes('no function') ||
    p.includes('loss of function') ||
    p.includes('null') ||
    p === 'pm' ||
    ((cleanGene.includes('SLCO1B1') || cleanGene.includes('DPYD')) && (p.includes('poor function') || p.includes('decreased function')))
  ) {
    phenotype = 'Poor Metabolizer';
    isDefective = true;
  } else if (
    p.includes('intermediate') ||
    p.includes('reduced') ||
    p.includes('moderate') ||
    p.includes('decreased') ||
    p === 'im'
  ) {
    phenotype = 'Intermediate Metabolizer';
    isDefective = true;
  } else if (
    p.includes('ultrarapid') ||
    p.includes('ultra-rapid') ||
    p === 'um'
  ) {
    phenotype = 'Ultrarapid Metabolizer';
    isDefective = true;
  } else if (
    p.includes('rapid') ||
    p === 'rm' ||
    p.includes('increased')
  ) {
    phenotype = 'Rapid Metabolizer';
    isDefective = true;
  } else if (
    p.includes('normal') ||
    p.includes('extensive') ||
    p.includes('functional') ||
    p.includes('wild-type') ||
    p.includes('wild type') ||
    p === 'nm' ||
    p === 'em'
  ) {
    phenotype = 'Normal Metabolizer';
    isDefective = false;
  } else {
    // 2. Genotype inference if phenotype string was unspecified, generic, or missing
    if (
      g.includes('*2/*2') ||
      g.includes('*3/*3') ||
      g.includes('*4/*4') ||
      g.includes('*5/*5') ||
      g.includes('*6/*6') ||
      g.includes('*2/*3') ||
      g.includes('*3/*4') ||
      g.includes('*4/*5') ||
      g.includes('*2a') ||
      g.includes('c.1905+1g>a') ||
      (cleanGene.includes('CYP2D6') && (g.includes('*4/*4') || g.includes('*4/*5') || g.includes('*5/*5'))) ||
      (cleanGene.includes('CYP2C19') && (g.includes('*2/*2') || g.includes('*3/*3') || g.includes('*2/*3'))) ||
      (cleanGene.includes('SLCO1B1') && g.includes('*5/*5'))
    ) {
      phenotype = 'Poor Metabolizer';
      isDefective = true;
    } else if (
      g.includes('*1/*2') ||
      g.includes('*1/*3') ||
      g.includes('*1/*4') ||
      g.includes('*1/*5') ||
      g.includes('*1/*6') ||
      g.includes('*1/*9') ||
      g.includes('*1/*10') ||
      g.includes('*1/*22') ||
      g.includes('*1/*41') ||
      g.includes('*4+*68') ||
      g.includes('*41') ||
      g.includes('*22') ||
      g.includes('*2/*17') ||
      g.includes('*1/*3a') ||
      g.includes('521t>c') ||
      g.includes('l/s') ||
      g.includes('la/sa') ||
      g.includes('*4') ||
      g.includes('*2') ||
      g.includes('*3') ||
      g.includes('*6')
    ) {
      phenotype = 'Intermediate Metabolizer';
      isDefective = true;
    } else if (
      g.includes('*1/*17') ||
      g.includes('*1/*1xn') ||
      g.includes('*1f/*1f') ||
      g.includes('*1/*1f')
    ) {
      phenotype = 'Rapid Metabolizer';
      isDefective = true;
    } else if (
      g.includes('*17/*17') ||
      g.includes('*2xn') ||
      g.includes('*1xn/*1xn')
    ) {
      phenotype = 'Ultrarapid Metabolizer';
      isDefective = true;
    } else {
      // Default to Standard Functional Clearance
      phenotype = 'Normal Metabolizer';
      isDefective = false;
    }
  }

  // Genotype string formatting: clean away spurious tokens like "and", "gene", "unspecified"
  let cleanGenotype = (rawGenotype || '').trim();
  if (
    !cleanGenotype ||
    /^(and|gene|unspecified|unknown|reference|cyp|not\s*evaluated|unspecified\s*genotype)$/i.test(cleanGenotype) ||
    cleanGenotype.length < 2
  ) {
    if (phenotype === 'Poor Metabolizer') {
      cleanGenotype = cleanGene.includes('CYP2D6')
        ? '*4/*4'
        : cleanGene.includes('CYP3A5')
        ? '*3/*3'
        : cleanGene.includes('SLCO1B1')
        ? '*5/*5'
        : cleanGene.includes('DPYD')
        ? '*2A/*2A'
        : '*2/*2';
    } else if (phenotype === 'Intermediate Metabolizer') {
      cleanGenotype = cleanGene.includes('CYP2D6')
        ? '*1/*4'
        : cleanGene.includes('CYP2B6')
        ? '*1/*6'
        : cleanGene.includes('CYP3A4')
        ? '*1/*22'
        : cleanGene.includes('TPMT')
        ? '*1/*3A'
        : '*1/*2';
    } else if (phenotype === 'Rapid Metabolizer') {
      cleanGenotype = cleanGene.includes('CYP1A2') ? '*1F/*1F' : '*1/*17';
    } else if (phenotype === 'Ultrarapid Metabolizer') {
      cleanGenotype = cleanGene.includes('CYP2D6') ? '*1/*1xN' : '*17/*17';
    } else {
      cleanGenotype = '*1/*1';
    }
  }

  return { phenotype, genotype: cleanGenotype, isDefective };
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
      const customEnzymes = this.customEnzymeMetabolism();
      const docs = this.loadedDocuments();

      if (
        meds.length === 0 &&
        labs.length === 0 &&
        vars.length === 0 &&
        priors.length === 0 &&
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
      const docs = Array.isArray(parsed.loadedDocuments) ? parsed.loadedDocuments : [];
      const customEnzymes =
        parsed.customEnzymeMetabolism && typeof parsed.customEnzymeMetabolism === 'object'
          ? parsed.customEnzymeMetabolism
          : {};

      if (meds.length === 0 && labs.length === 0 && vars.length === 0 && priors.length === 0) {
        return false;
      }

      this.currentMedications.set(meds);
      this.laboratoryFindings.set(labs);
      this.detectedVariants.set(vars);
      this.priorTreatments.set(priors);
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

  // Active Patient Level of Metabolism for primary pharmacogenes
  readonly patientEnzymeMetabolism = computed<Record<string, { gene: string; phenotype: string; genotype?: string; isDefective: boolean; source: string }>>(() => {
    const labs = this.laboratoryFindings();
    const vars = this.detectedVariants();
    const custom = this.customEnzymeMetabolism();

    const genes = ['CYP2C19', 'CYP2D6', 'CYP2C9', 'CYP2B6', 'CYP3A4', 'CYP3A5', 'CYP1A2', 'SLCO1B1', 'DPYD', 'TPMT'];
    const result: Record<string, { gene: string; phenotype: string; genotype?: string; isDefective: boolean; source: string }> = {};

    for (const g of genes) {
      if (custom[g]) {
        const norm = normalizeEnzymePhenotype(custom[g].phenotype, custom[g].genotype, g);
        result[g] = { gene: g, phenotype: norm.phenotype, genotype: norm.genotype, isDefective: norm.isDefective, source: 'User Specified' };
        continue;
      }

      const lab = labs.find((l) => l.gene.toUpperCase().replace(/\s+/g, '').includes(g));
      const v = vars.find((vr) => vr.gene.toUpperCase().replace(/\s+/g, '').includes(g));

      if (lab || v) {
        const rawPheno = lab?.reportedPhenotype || v?.phenotype;
        const rawGeno = lab?.reportedGenotype || v?.starAllele;
        const norm = normalizeEnzymePhenotype(rawPheno, rawGeno, g);
        result[g] = { gene: g, phenotype: norm.phenotype, genotype: norm.genotype, isDefective: norm.isDefective, source: lab?.sourceDocumentName || 'Documented Lab Finding' };
      } else {
        result[g] = { gene: g, phenotype: 'Normal Metabolizer', genotype: '*1/*1', isDefective: false, source: 'Standard Functional Clearance' };
      }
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
    const norm = normalizeEnzymePhenotype(phenotype, genotype, cleanGene);
    this.customEnzymeMetabolism.update((prev) => ({
      ...prev,
      [cleanGene]: { phenotype: norm.phenotype, genotype: norm.genotype },
    }));

    // Synchronize to laboratory findings
    this.laboratoryFindings.update((labs) => {
      const filtered = labs.filter((l) => !l.gene.toUpperCase().replace(/\s+/g, '').includes(cleanGene));
      return [
        ...filtered,
        {
          id: `lab-meta-${cleanGene}-${Date.now()}`,
          labName: 'Clinical Pharmacogenetic Profile',
          reportDate: new Date().toISOString().split('T')[0],
          gene: cleanGene,
          reportedGenotype: norm.genotype,
          reportedPhenotype: norm.phenotype,
          sourceDocumentName: 'Patient Clinical Metabolism Record',
          sourcePage: 1,
          exactSupportingText: `${cleanGene} stated clinical metabolism: ${norm.phenotype} (${norm.genotype})`,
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
        /oneome|rightmed|genesight|invitae|tempus|23andme|ancestry|pgx|pharmacogenom/i.test(fileName) ||
        /RightMed|OneOme|Comprehensive Test Report|GeneSight/i.test(text)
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
      // Automatically parses: OneOme RightMed, GeneSight, Eikelenboom CYP450 DNA Analysis, CPIC reports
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

      const upsertEnzyme = (
        gene: string,
        genotype: string,
        phenotype: string,
        rawSnippet: string,
        precision: number
      ) => {
        const cleanGene = gene.toUpperCase().replace(/\s+/g, '');
        const cleanGeno = cleanDoubledPdfToken(genotype).trim();
        const cleanPheno = phenotype.trim();
        const existing = extractedEnzymes.get(cleanGene);
        if (!existing || precision > existing.precision || (!existing.genotype && cleanGeno)) {
          extractedEnzymes.set(cleanGene, {
            gene: cleanGene,
            genotype: cleanGeno || existing?.genotype || '',
            phenotype: cleanPheno || existing?.phenotype || '',
            rawSnippet,
            precision,
          });
        }
      };

      // Tier 1: Structured [PHARMACOGENOMIC_PROFILE] block from Gemini Multimodal OCR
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

      // Tier 2: OneOme RightMed stacked two-line layout ("Phenotype\nGENE *allele/*allele" or "GENE *allele/*allele" with phenotype on previous line)
      const pgxLines = pgxScanContent.split('\n').map((l) => l.trim()).filter(Boolean);
      const genePatternGroup = targetGenes.join('|');
      const oneOmeGeneLineRegex = new RegExp(
        `^(${genePatternGroup})\\s+(\\*[0-9A-Za-z+/_-]+\\/\\*[0-9A-Za-z+/_-]+|L\\/S(?:\\s*\\([^)]+\\))?|S\\/S|L\\/L|rs\\d+\\s+[ACGT]{2}|[ACGT]\\/[ACGT]|-?\\d+[ACGT]>[ACGT]\\s+[ACGT]{2})\\b`,
        'i'
      );
      const phenotypeLineRegex = /\b(Poor\s+to\s+Intermediate|Intermediate\s+to\s+Normal|Normal\s+to\s+Rapid|Poor|Intermediate|Normal|Extensive|Ultrarapid|Ultra-rapid|Rapid|Decreased|Reduced|Increased|Low|High|Altered)(?:\s+(?:metabolizer|function|activity|expression|response|sensitivity))?\b/i;

      for (let i = 0; i < pgxLines.length; i++) {
        const line = pgxLines[i];
        const m = line.match(oneOmeGeneLineRegex);
        if (!m) continue;

        const gene = m[1].toUpperCase();
        const genotype = m[2].trim();
        let phenotype = '';

        // Check remainder of same line first (excluding "Normal dosing" clinical guidance note!)
        const remainder = line.slice(m[0].length).replace(/\bNormal\s+dosing\b/gi, '').trim();
        const sameLinePheno = remainder.match(phenotypeLineRegex);
        if (sameLinePheno) {
          phenotype = sameLinePheno[0].trim();
        } else if (i > 0) {
          // OneOme puts phenotype on the line directly above "GENE *allele/*allele"
          const prevLine = pgxLines[i - 1].replace(/\bNormal\s+dosing\b/gi, '').trim();
          // Guard: previous line should not be another gene row
          if (!oneOmeGeneLineRegex.test(prevLine) && prevLine.length <= 65) {
            const prevPheno = prevLine.match(phenotypeLineRegex);
            if (prevPheno) {
              phenotype = prevPheno[0].trim();
            }
          }
        }
        // Fallback: check next line if short phenotype label
        if (!phenotype && i + 1 < pgxLines.length) {
          const nextLine = pgxLines[i + 1].replace(/\bNormal\s+dosing\b/gi, '').trim();
          if (!oneOmeGeneLineRegex.test(nextLine) && nextLine.length <= 45) {
            const nextPheno = nextLine.match(phenotypeLineRegex);
            if (nextPheno) {
              phenotype = nextPheno[0].trim();
            }
          }
        }

        upsertEnzyme(gene, genotype, phenotype, `${phenotype ? phenotype + ' | ' : ''}${line}`, highPrecisionPgx ? 95 : 85);
      }

      // Tier 3 & 4: High-precision pattern extraction across document content (tables, key-value, parenthesized, narrative letters)
      for (const gene of targetGenes) {
        if (extractedEnzymes.has(gene)) continue;

        // Pattern 3a: Gene ... Genotype ... Phenotype on same line or within table row
        const tableRowRegex = new RegExp(
          `\\b${gene}\\b[\\s:|=,/-]{1,25}(\\*[0-9A-Za-z+/_>-]+\\/\\*[0-9A-Za-z+/_>-]+|c\\.[0-9+A-Za-z>-]+|rs\\d+\\s*[ACGT/]{2,3}|L\\/S)[\\s:|=,/-]{0,25}(Poor\\s+to\\s+Intermediate|Intermediate\\s+to\\s+Normal|Poor(?:\\s+Metabolizer|\\s+Function)?|Intermediate(?:\\s+Metabolizer|\\s+Function)?|Normal(?:\\s+Metabolizer|\\s+Function|\\s+Extensive)?|Extensive(?:\\s+Metabolizer)?|Ultrarapid(?:\\s+Metabolizer)?|Rapid(?:\\s+Metabolizer)?|Deficient|Decreased(?:\\s+Function)?|Reduced|Increased(?:\\s+Function)?)?`,
          'i'
        );
        const match3a = pgxScanContent.match(tableRowRegex);
        if (match3a && (match3a[1] || match3a[2])) {
          upsertEnzyme(gene, match3a[1] || '', match3a[2] || '', match3a[0], highPrecisionPgx ? 80 : 70);
          continue;
        }

        // Pattern 3b: Key-Value: "Gene: CYP2D6 ... Genotype: *4/*4 ... Phenotype: Poor Metabolizer"
        const kvRegex = new RegExp(
          `\\b${gene}\\b[\\s\\S]{0,120}?(?:genotype|alleles?|result)\\s*[:=]\\s*([*0-9A-Za-z+/_>-]+)[\\s\\S]{0,120}?(?:phenotype|metabolism|activity)\\s*[:=]\\s*([A-Za-z\\s()-]+?)(?=(?:\\r?\\n|activity|guideline|cpic|\\b[A-Z0-9]{3,8}\\b|$))`,
          'i'
        );
        const match3b = pgxScanContent.match(kvRegex);
        if (match3b) {
          upsertEnzyme(gene, match3b[1], match3b[2], match3b[0].slice(0, 150), highPrecisionPgx ? 78 : 68);
          continue;
        }

        // Pattern 3c: Parenthesized: "CYP2D6: *4/*4 (Poor Metabolizer)" or "CYP2D6: Poor Metabolizer (*4/*4)"
        const parenRegex = new RegExp(
          `\\b${gene}\\b[\\s:=-]+([*0-9A-Za-z+/_>-]+)?\\s*\\(([A-Za-z\\s-]+(?:Metabolizer|Function|Activity)?)\\)|\\b${gene}\\b[\\s:=-]+([A-Za-z\\s-]+(?:Metabolizer|Function|Activity)?)\\s*\\(([*0-9A-Za-z+/_>-]+)\\)`,
          'i'
        );
        const match3c = pgxScanContent.match(parenRegex);
        if (match3c) {
          const geno = match3c[1] || match3c[4] || '';
          const pheno = match3c[2] || match3c[3] || '';
          upsertEnzyme(gene, geno, pheno, match3c[0], highPrecisionPgx ? 75 : 65);
          continue;
        }

        // Pattern 3d: Narrative consult phrases: "CYP2C19 ... Intermediate Metabolizer" or "Poor Metabolizer for CYP2D6"
        const narrForwardRegex = new RegExp(
          `\\b${gene}\\b[^\\n.]{0,55}?(Poor\\s+to\\s+Intermediate|Intermediate\\s+to\\s+Normal|Poor|Intermediate|Ultrarapid|Ultra-rapid|Rapid|Reduced|Decreased|Normal|Extensive)\\s+(?:metabolizer|function|activity|clearance)`,
          'i'
        );
        const match3d = pgxScanContent.match(narrForwardRegex);
        if (match3d) {
          upsertEnzyme(gene, '', `${match3d[1].trim()} Metabolizer`, match3d[0], 55);
          continue;
        }

        const invRegex = new RegExp(
          `(Poor\\s+to\\s+Intermediate|Intermediate\\s+to\\s+Normal|Poor|Intermediate|Normal|Extensive|Ultrarapid|Rapid)\\s+(?:Metabolizer|Function|Activity)[\\s\\S]{0,45}?\\b${gene}\\b(?:[\\s:=-]+(\\*[0-9A-Za-z+/_-]+))?`,
          'i'
        );
        const match3e = pgxScanContent.match(invRegex);
        if (match3e) {
          upsertEnzyme(gene, match3e[2] || '', `${match3e[1].trim()} Metabolizer`, match3e[0], 50);
          continue;
        }

        // Pattern 3f: Star allele pair attached: "CYP2D6 *4+*68/*41" or "CYP2C19*1/*3"
        const starRegex = new RegExp(`\\b${gene}\\s*(\\*[0-9A-Za-z+]+\\/\\*[0-9A-Za-z+]+)`, 'i');
        const match3f = pgxScanContent.match(starRegex);
        if (match3f) {
          upsertEnzyme(gene, match3f[1], '', match3f[0], 60);
          continue;
        }
      }

      // Populate labFindings and parsedVariants with cleanly normalized entries
      for (const [gene, item] of extractedEnzymes.entries()) {
        const norm = normalizeEnzymePhenotype(item.phenotype, item.genotype, gene);
        const knownVar = Object.values(KNOWN_PHARMACOGENOMIC_VARIANTS).find(
          (kv) => kv.gene.toUpperCase() === gene
        );

        // Prefer higher-precision lab report if the same gene appears across multiple files in this batch
        const existingLabIdx = labFindings.findIndex((l) => l.gene.toUpperCase() === gene);
        if (existingLabIdx >= 0) {
          const existingIsHighPrec = isHighPrecisionPgxFile(labFindings[existingLabIdx].sourceDocumentName, '');
          if (highPrecisionPgx && !existingIsHighPrec) {
            labFindings[existingLabIdx] = {
              ...labFindings[existingLabIdx],
              labName: highPrecisionPgx ? 'Molecular Pharmacogenomics Laboratory (per report)' : 'Clinical Pharmacogenetic Profile (per report)',
              reportDate: docReportDate || labFindings[existingLabIdx].reportDate,
              reportedGenotype: norm.genotype,
              reportedPhenotype: norm.phenotype,
              sourceDocumentName: f.name,
              exactSupportingText: item.rawSnippet.slice(0, 150),
            };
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

        const existingVarIdx = parsedVariants.findIndex((v) => v.gene.toUpperCase() === gene);
        if (existingVarIdx >= 0) {
          if (highPrecisionPgx) {
            parsedVariants[existingVarIdx] = {
              ...parsedVariants[existingVarIdx],
              starAllele: norm.genotype,
              phenotype: norm.phenotype,
              exactSupportingText: `${f.name}: ${item.rawSnippet.slice(0, 120)}`,
            };
          }
        } else {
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
          starAllele: v.starAllele || v.gene,
          phenotype: v.phenotype || 'Reported by laboratory',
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

      // Merge Laboratory Findings without duplicates (preferring high-precision molecular PGx reports over narrative summaries)
      const isMolecularLabReport = (docName?: string) =>
        /oneome|rightmed|genesight|invitae|tempus|23andme|ancestry|molecular|pgx/i.test(docName || '');
      const existingLabs = this.laboratoryFindings();
      const mergedLabs = [...existingLabs];
      for (const newLab of result.laboratoryFindings || []) {
        const sameGeneIdx = mergedLabs.findIndex(
          (l) => l.gene.toUpperCase() === newLab.gene.toUpperCase()
        );
        if (sameGeneIdx >= 0) {
          const currLab = mergedLabs[sameGeneIdx];
          const newIsHigh = isMolecularLabReport(newLab.sourceDocumentName);
          const currIsHigh = isMolecularLabReport(currLab.sourceDocumentName);
          const sameEntry =
            currLab.reportedGenotype === newLab.reportedGenotype &&
            currLab.reportedPhenotype === newLab.reportedPhenotype;

          if (!sameEntry && (newIsHigh && !currIsHigh)) {
            mergedLabs[sameGeneIdx] = {
              ...currLab,
              labName: newLab.labName || currLab.labName,
              reportDate: newLab.reportDate || currLab.reportDate,
              reportedGenotype: newLab.reportedGenotype,
              reportedPhenotype: newLab.reportedPhenotype,
              sourceDocumentName: newLab.sourceDocumentName || currLab.sourceDocumentName,
              exactSupportingText: newLab.exactSupportingText || currLab.exactSupportingText,
            };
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
            starAllele: newVar.starAllele || newVar.gene,
            phenotype: newVar.phenotype || 'Reported by laboratory',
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

    // Automatically synchronize extracted enzyme phenotypes into customEnzymeMetabolism
    // so the Patient Level of Metabolism dropdowns and red-flag checks are immediately populated with report findings
    const coreEnzymeGenes = ['CYP2C19', 'CYP2D6', 'CYP2C9', 'CYP2B6', 'CYP3A4', 'CYP3A5', 'CYP1A2', 'SLCO1B1', 'DPYD', 'TPMT'];
    for (const gene of coreEnzymeGenes) {
      const matchingLabs = (this.laboratoryFindings() || []).filter((l) =>
        l.gene.toUpperCase().replace(/\s+/g, '').includes(gene)
      );
      const foundLab =
        matchingLabs.find((l) => /oneome|rightmed|genesight|invitae|molecular/i.test(l.sourceDocumentName || '')) ||
        matchingLabs[0];
      const foundVar = (this.detectedVariants() || []).find((v) =>
        v.gene.toUpperCase().replace(/\s+/g, '').includes(gene)
      );
      if (foundLab || foundVar) {
        const rawP = foundLab?.reportedPhenotype || foundVar?.phenotype;
        const rawG = foundLab?.reportedGenotype || foundVar?.starAllele;
        const norm = normalizeEnzymePhenotype(rawP, rawG, gene);
        this.customEnzymeMetabolism.update((prev) => ({
          ...prev,
          [gene]: { phenotype: norm.phenotype, genotype: norm.genotype },
        }));
      }
    }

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
          genotype: 'Intermediate to Poor',
          phenotype: 'Poor to Intermediate Metabolizer',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs28399433'],
          gene: 'CYP2B6',
          starAllele: '*1/*6',
          genotype: 'G/T',
          phenotype: 'Intermediate Metabolizer',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4149056'],
          gene: 'SLCO1B1',
          starAllele: '*1/*5',
          genotype: 'T/C',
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
          reportedPhenotype: 'Poor to Intermediate Metabolizer',
          sourceDocumentName: 'Fictional_PGx_Example_Report.pdf',
          sourcePage: 1,
          exactSupportingText: 'CYP2D6 *4/*41: Reduced CYP2D6 metabolic activity (synthetic demo finding).',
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
          genotype: 'A/A',
          phenotype: 'Reported by laboratory as CYP2C19 Poor Metabolizer (*2/*2)',
          attribution: LAB_FINDING_ATTRIBUTION,
        },
        {
          ...KNOWN_PHARMACOGENOMIC_VARIANTS['rs4149056'],
          genotype: 'C/C',
          phenotype: 'Reported by laboratory as SLCO1B1 Decreased Function (*5/*5)',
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

    // Mapping brand names to clinical generic pharmacological terms
    const brandToGeneric: Record<string, string> = {
      lexapro: 'escitalopram',
      celexa: 'citalopram',
      plavix: 'clopidogrel',
      paxil: 'paroxetine',
      prozac: 'fluoxetine',
      zoloft: 'sertraline',
      effexor: 'venlafaxine',
      cymbalta: 'duloxetine',
      wellbutrin: 'bupropion',
      zyban: 'bupropion',
      chantix: 'varenicline',
      strattera: 'atomoxetine',
      adderall: 'amphetamine',
      ritalin: 'methylphenidate',
      concerta: 'methylphenidate',
      ambien: 'zolpidem',
      xanax: 'alprazolam',
      valium: 'diazepam',
      klonopin: 'clonazepam',
      coumadin: 'warfarin',
      zocor: 'simvastatin',
      lipitor: 'atorvastatin',
      pravachol: 'pravastatin',
      crestor: 'rosuvastatin',
      ultram: 'tramadol',
      tylenol3: 'codeine',
      xeloda: 'capecitabine',
      ziagen: 'abacavir',
      tegretol: 'carbamazepine',
      haldol: 'haloperidol',
      keppra: 'levetiracetam',
      dilantin: 'phenytoin',
      imuran: 'azathioprine',
      singulair: 'montelukast',
      norvasc: 'amlodipine',
    };

    // Resolve exact or parenthesized brand-to-generic names (e.g., "Escitalopram (Lexapro)" -> "escitalopram", "Bupropion (Wellbutrin)" -> "bupropion")
    let resolvedGeneric = brandToGeneric[lowerName] || brandToGeneric[lowerGeneric] || lowerGeneric;
    if (resolvedGeneric === lowerGeneric) {
      const combinedSearch = `${lowerName} ${lowerGeneric}`;
      for (const [brand, gen] of Object.entries(brandToGeneric)) {
        if (combinedSearch.includes(brand) || combinedSearch.includes(gen)) {
          resolvedGeneric = gen;
          break;
        }
      }
    }

    let hasMetabolizerDefect = false;
    let hasHighPrr = false;
    let hasBoxedWarning = false;
    let gene: string | undefined = undefined;
    let phenotype: string | undefined = undefined;
    let prrValue: number | undefined = undefined;
    let chiSquare: number | undefined = undefined;
    const reasons: string[] = [];

    // 1. Check Historical and Live PRR
    const bench =
      this.prr.findBenchmark(lowerName) ||
      this.prr.findBenchmark(lowerGeneric) ||
      this.prr.findBenchmark(resolvedGeneric);

    if (bench && (bench.isRedFlag || bench.publishedPrr >= 2.0)) {
      hasHighPrr = true;
      prrValue = bench.publishedPrr;
      chiSquare = bench.publishedChiSquare;
      reasons.push(
        `Critical Disproportionality Signal: Moore/Glenmullen/Furberg PRR ${bench.publishedPrr}x (χ²: ${bench.publishedChiSquare}) for adverse events/violence.`
      );
    }

    const live =
      this.liveFaersPrrMap()[lowerName] ||
      this.liveFaersPrrMap()[lowerGeneric] ||
      this.liveFaersPrrMap()[resolvedGeneric];

    if (live && (live.isRedFlag || (live.livePrr !== null && live.livePrr !== undefined && live.livePrr >= 2.0 && live.signalCriteriaMet?.chiSquareMet))) {
      hasHighPrr = true;
      prrValue = live.livePrr ?? prrValue;
      chiSquare = live.liveChiSquare ?? chiSquare;
      reasons.push(
        `Live FDA FAERS/AEMS Signal: PRR ${live.livePrrDisplay} (χ²: ${live.liveChiSquare ?? 'N/A'}, cases: ${live.liveA}) across 20.6M+ records.`
      );
    }

    // 2. Check Patient Level of Metabolism / Inability to Metabolize
    const labs = this.laboratoryFindings();
    const variants = this.detectedVariants();
    const enzymeMeta = this.patientEnzymeMetabolism();

    // Check CYP2C19 Substrates
    const isCyp2c19Drug =
      resolvedGeneric.includes('escitalopram') ||
      lowerName.includes('lexapro') ||
      resolvedGeneric.includes('citalopram') ||
      lowerName.includes('celexa') ||
      resolvedGeneric.includes('clopidogrel') ||
      lowerName.includes('plavix') ||
      resolvedGeneric.includes('voriconazole') ||
      resolvedGeneric.includes('omeprazole') ||
      resolvedGeneric.includes('diazepam') ||
      lowerName.includes('valium') ||
      resolvedGeneric.includes('sertraline') ||
      lowerName.includes('zoloft');

    if (isCyp2c19Drug) {
      const meta = enzymeMeta['CYP2C19'];
      const cyp2c19Lab = labs.find((l) => l.gene.toUpperCase().replace(/\s+/g, '').includes('CYP2C19'));
      const cyp2c19Var = variants.find((v) => v.gene.toUpperCase().replace(/\s+/g, '').includes('CYP2C19'));
      const phenoText = (meta?.phenotype || cyp2c19Lab?.reportedPhenotype || cyp2c19Var?.phenotype || '').toLowerCase();
      const genoText = (meta?.genotype || cyp2c19Lab?.reportedGenotype || cyp2c19Var?.starAllele || '').toLowerCase();

      const isDefect =
        (meta && meta.isDefective) ||
        phenoText.includes('poor') ||
        phenoText.includes('intermediate') ||
        phenoText.includes('ultrarapid') ||
        phenoText.includes('rapid') ||
        phenoText.includes('no-function') ||
        phenoText.includes('no function') ||
        phenoText.includes('increased expression') ||
        genoText.includes('*2') ||
        genoText.includes('*3') ||
        genoText.includes('*17');

      if (isDefect) {
        hasMetabolizerDefect = true;
        gene = 'CYP2C19';
        phenotype = meta?.phenotype || cyp2c19Lab?.reportedPhenotype || cyp2c19Var?.phenotype || 'Altered Metabolizer';
        reasons.push(
          `Impaired CYP2C19 Metabolism (${phenotype}): Patient is unable to metabolize ${name} at standard levels, causing toxic drug accumulation or therapeutic failure.`
        );
      }
    }

    // Multi-pathway compound clearance check for Escitalopram / Lexapro (CYP2C19 + CYP2D6 + CYP3A4)
    if (resolvedGeneric.includes('escitalopram') || lowerName.includes('lexapro')) {
      const impairedEsciGenes: string[] = [];
      const impairedEsciDetails: string[] = [];
      for (const pathwayGene of ['CYP2C19', 'CYP2D6', 'CYP3A4'] as const) {
        const m = enzymeMeta[pathwayGene];
        if (m && m.isDefective) {
          impairedEsciGenes.push(pathwayGene);
          impairedEsciDetails.push(`${pathwayGene} (${m.phenotype}${m.genotype ? ' ' + m.genotype : ''})`);
        }
      }
      if (impairedEsciGenes.length >= 2) {
        hasMetabolizerDefect = true;
        gene = impairedEsciGenes.join(' / ');
        phenotype = impairedEsciDetails.join(', ');
        reasons.push(
          `Compound Multi-Pathway Clearance Deficit (${impairedEsciDetails.join(', ')}): Escitalopram depends on CYP2C19, CYP2D6, and CYP3A4; simultaneous defects sharply elevate systemic exposure, akathisia, and QT prolongation risk.`
        );
      } else if (impairedEsciGenes.length === 1 && !hasMetabolizerDefect) {
        const g = impairedEsciGenes[0];
        hasMetabolizerDefect = true;
        gene = g;
        phenotype = enzymeMeta[g]?.phenotype || 'Altered Metabolizer';
        reasons.push(
          `Impaired ${g} Metabolism (${phenotype}): Reduces clearance of ${name} and increases risk of dose-dependent adverse reactions.`
        );
      }
    }

    // Check CYP2B6 Substrates & CYP2D6 Inhibition / Phenoconversion (Bupropion / Wellbutrin, Efavirenz, Methadone)
    const isCyp2b6Drug =
      resolvedGeneric.includes('bupropion') ||
      lowerName.includes('wellbutrin') ||
      lowerName.includes('zyban') ||
      resolvedGeneric.includes('efavirenz') ||
      resolvedGeneric.includes('methadone');

    if (isCyp2b6Drug) {
      const meta2b6 = enzymeMeta['CYP2B6'];
      const lab2b6 = labs.find((l) => l.gene.toUpperCase().replace(/\s+/g, '').includes('CYP2B6'));
      const var2b6 = variants.find((v) => v.gene.toUpperCase().replace(/\s+/g, '').includes('CYP2B6'));
      const pheno2b6 = (meta2b6?.phenotype || lab2b6?.reportedPhenotype || var2b6?.phenotype || '').toLowerCase();
      const geno2b6 = (meta2b6?.genotype || lab2b6?.reportedGenotype || var2b6?.starAllele || '').toLowerCase();

      const is2b6Defect =
        (meta2b6 && meta2b6.isDefective) ||
        pheno2b6.includes('poor') ||
        pheno2b6.includes('intermediate') ||
        pheno2b6.includes('rapid') ||
        pheno2b6.includes('ultrarapid') ||
        geno2b6.includes('*6') ||
        geno2b6.includes('*4') ||
        geno2b6.includes('*18');

      const meta2d6 = enzymeMeta['CYP2D6'];
      const isBupropion = resolvedGeneric.includes('bupropion') || lowerName.includes('wellbutrin') || lowerName.includes('zyban');

      if (is2b6Defect) {
        hasMetabolizerDefect = true;
        const disp2b6 = meta2b6?.phenotype || lab2b6?.reportedPhenotype || var2b6?.phenotype || 'Intermediate Metabolizer';
        gene = isBupropion && meta2d6?.isDefective ? 'CYP2B6 / CYP2D6' : 'CYP2B6';
        phenotype = isBupropion && meta2d6?.isDefective
          ? `CYP2B6 ${disp2b6} + CYP2D6 ${meta2d6.phenotype}`
          : disp2b6;
        reasons.push(
          `Impaired CYP2B6 Metabolism (${disp2b6}): Alters ${name} bioactivation/clearance, raising parent drug levels and adverse reaction risk (agitation, blood pressure spikes, seizure risk).`
        );
      }

      if (isBupropion && meta2d6?.isDefective) {
        hasMetabolizerDefect = true;
        if (!gene) gene = 'CYP2D6';
        if (!phenotype) phenotype = meta2d6.phenotype;
        reasons.push(
          `Potent CYP2D6 Inhibition / Phenoconversion Alert: Bupropion strongly inhibits CYP2D6 on top of your existing CYP2D6 ${meta2d6.phenotype} (${meta2d6.genotype || ''}) status, amplifying toxicity of co-administered CYP2D6 substrates.`
        );
      }
    }

    // Check High-Dependency CYP3A4 Substrates (excluding Amlodipine so it is not falsely contraindicated)
    const isHighRiskCyp3a4Drug =
      resolvedGeneric.includes('tacrolimus') ||
      resolvedGeneric.includes('alprazolam') ||
      lowerName.includes('xanax') ||
      resolvedGeneric.includes('quetiapine') ||
      lowerName.includes('seroquel');

    if (isHighRiskCyp3a4Drug) {
      const meta3a4 = enzymeMeta['CYP3A4'];
      const lab3a4 = labs.find((l) => l.gene.toUpperCase().replace(/\s+/g, '').includes('CYP3A4'));
      if ((meta3a4 && meta3a4.isDefective) || (lab3a4 && this.isPhenotypeDefective('CYP3A4', lab3a4.reportedPhenotype || ''))) {
        hasMetabolizerDefect = true;
        gene = 'CYP3A4';
        phenotype = meta3a4?.phenotype || lab3a4?.reportedPhenotype || 'Intermediate Metabolizer';
        reasons.push(
          `Impaired CYP3A4 Clearance (${phenotype}): Reduced CYP3A4 enzyme capacity elevates systemic exposure to ${name}.`
        );
      }
    }

    // Check CYP2D6 Substrates
    const isCyp2d6Drug =
      resolvedGeneric.includes('codeine') ||
      resolvedGeneric.includes('tramadol') ||
      lowerName.includes('ultram') ||
      resolvedGeneric.includes('paroxetine') ||
      lowerName.includes('paxil') ||
      resolvedGeneric.includes('fluoxetine') ||
      lowerName.includes('prozac') ||
      resolvedGeneric.includes('tamoxifen') ||
      resolvedGeneric.includes('venlafaxine') ||
      resolvedGeneric.includes('duloxetine') ||
      resolvedGeneric.includes('atomoxetine') ||
      resolvedGeneric.includes('nortriptyline') ||
      resolvedGeneric.includes('haloperidol');

    if (isCyp2d6Drug) {
      const meta = enzymeMeta['CYP2D6'];
      const cyp2d6Lab = labs.find((l) => l.gene.toUpperCase().replace(/\s+/g, '').includes('CYP2D6'));
      const cyp2d6Var = variants.find((v) => v.gene.toUpperCase().replace(/\s+/g, '').includes('CYP2D6'));
      const phenoText = (meta?.phenotype || cyp2d6Lab?.reportedPhenotype || cyp2d6Var?.phenotype || '').toLowerCase();
      const genoText = (meta?.genotype || cyp2d6Lab?.reportedGenotype || cyp2d6Var?.starAllele || '').toLowerCase();

      const isDefect =
        (meta && meta.isDefective) ||
        phenoText.includes('poor') ||
        phenoText.includes('intermediate') ||
        phenoText.includes('ultrarapid') ||
        phenoText.includes('rapid') ||
        genoText.includes('*4') ||
        genoText.includes('*3') ||
        genoText.includes('*5') ||
        genoText.includes('*6') ||
        genoText.includes('*41') ||
        genoText.includes('*68') ||
        genoText.includes('*1xn');

      if (isDefect) {
        hasMetabolizerDefect = true;
        gene = 'CYP2D6';
        phenotype = meta?.phenotype || cyp2d6Lab?.reportedPhenotype || cyp2d6Var?.phenotype || 'Altered Metabolizer';
        reasons.push(
          `Impaired CYP2D6 Metabolism (${phenotype}): Inability to metabolize ${name} normally. Severe toxicity in ultrarapid metabolizers; lack of therapeutic activation in poor metabolizers.`
        );
      }
    }

    // Check CYP2C9 / VKORC1 Substrates
    const isCyp2c9Drug =
      resolvedGeneric.includes('warfarin') ||
      lowerName.includes('coumadin') ||
      resolvedGeneric.includes('celecoxib') ||
      resolvedGeneric.includes('phenytoin');

    if (isCyp2c9Drug) {
      const meta = enzymeMeta['CYP2C9'];
      const cyp2c9Lab = labs.find((l) => l.gene.toUpperCase().includes('CYP2C9') || l.gene.toUpperCase().includes('VKORC1'));
      const cyp2c9Var = variants.find((v) => v.gene.toUpperCase().includes('CYP2C9') || v.gene.toUpperCase().includes('VKORC1'));
      const phenoText = (meta?.phenotype || cyp2c9Lab?.reportedPhenotype || cyp2c9Var?.phenotype || '').toLowerCase();
      const genoText = (meta?.genotype || cyp2c9Lab?.reportedGenotype || cyp2c9Var?.starAllele || '').toLowerCase();

      const isDefect =
        (meta && meta.isDefective) ||
        phenoText.includes('poor') ||
        phenoText.includes('intermediate') ||
        phenoText.includes('high sensitivity') ||
        phenoText.includes('sensitive') ||
        genoText.includes('*2') ||
        genoText.includes('*3') ||
        genoText.includes('a/a') ||
        genoText.includes('-1639');

      if (isDefect) {
        hasMetabolizerDefect = true;
        gene = cyp2c9Lab?.gene || 'CYP2C9/VKORC1';
        phenotype = meta?.phenotype || cyp2c9Lab?.reportedPhenotype || cyp2c9Var?.phenotype || 'High Sensitivity / Poor Metabolizer';
        reasons.push(
          `Impaired ${gene} Clearance (${phenotype}): Inability to clear S-warfarin normally leads to extreme bleeding and hemorrhage hazard.`
        );
      }
    }

    // Check SLCO1B1 Substrates
    const isSlco1b1Drug =
      resolvedGeneric.includes('simvastatin') ||
      lowerName.includes('zocor') ||
      resolvedGeneric.includes('atorvastatin') ||
      resolvedGeneric.includes('pravastatin') ||
      resolvedGeneric.includes('rosuvastatin');

    if (isSlco1b1Drug) {
      const meta = enzymeMeta['SLCO1B1'];
      const slcoLab = labs.find((l) => l.gene.toUpperCase().includes('SLCO1B1'));
      const slcoVar = variants.find((v) => v.gene.toUpperCase().includes('SLCO1B1'));
      const phenoText = (meta?.phenotype || slcoLab?.reportedPhenotype || slcoVar?.phenotype || '').toLowerCase();
      const genoText = (meta?.genotype || slcoLab?.reportedGenotype || slcoVar?.starAllele || '').toLowerCase();

      const isDefect =
        (meta && meta.isDefective) ||
        phenoText.includes('poor') ||
        phenoText.includes('decreased') ||
        genoText.includes('*5') ||
        genoText.includes('c/c') ||
        genoText.includes('t/c');

      if (isDefect) {
        hasMetabolizerDefect = true;
        gene = 'SLCO1B1';
        phenotype = meta?.phenotype || slcoLab?.reportedPhenotype || slcoVar?.phenotype || 'Poor / Decreased Function';
        reasons.push(
          `Impaired SLCO1B1 Hepatic Transporter (${phenotype}): Drug cannot be cleared into hepatocytes, causing high systemic levels and severe rhabdomyolysis.`
        );
      }
    }

    // Check DPYD Substrates
    const isDpydDrug =
      resolvedGeneric.includes('capecitabine') ||
      lowerName.includes('xeloda') ||
      resolvedGeneric.includes('fluorouracil') ||
      resolvedGeneric.includes('5-fu');

    if (isDpydDrug) {
      const meta = enzymeMeta['DPYD'];
      const dpydLab = labs.find((l) => l.gene.toUpperCase().includes('DPYD'));
      const dpydVar = variants.find((v) => v.gene.toUpperCase().includes('DPYD'));
      const phenoText = (meta?.phenotype || dpydLab?.reportedPhenotype || dpydVar?.phenotype || '').toLowerCase();

      if ((meta && meta.isDefective) || dpydLab || dpydVar || phenoText.includes('deficient') || phenoText.includes('intermediate') || phenoText.includes('poor')) {
        hasMetabolizerDefect = true;
        gene = 'DPYD';
        phenotype = meta?.phenotype || dpydLab?.reportedPhenotype || dpydVar?.phenotype || 'Dihydropyrimidine Dehydrogenase Deficiency';
        reasons.push(
          `DPYD Deficiency (${phenotype}): Inability to catabolize fluoropyrimidines causes life-threatening systemic toxicity; strictly contraindicated per FDA and CPIC.`
        );
      }
    }

    // Check TPMT / NUDT15 Substrates
    const isTpmtDrug =
      resolvedGeneric.includes('azathioprine') ||
      lowerName.includes('imuran') ||
      resolvedGeneric.includes('mercaptopurine') ||
      resolvedGeneric.includes('thioguanine');

    if (isTpmtDrug) {
      const meta = enzymeMeta['TPMT'];
      const tpmtLab = labs.find((l) => l.gene.toUpperCase().includes('TPMT') || l.gene.toUpperCase().includes('NUDT15'));
      if ((meta && meta.isDefective) || tpmtLab) {
        hasMetabolizerDefect = true;
        gene = 'TPMT/NUDT15';
        phenotype = meta?.phenotype || tpmtLab?.reportedPhenotype || 'Deficient Function';
        reasons.push(
          `TPMT/NUDT15 Deficiency (${phenotype}): Inability to metabolize thiopurines results in fatal myelosuppression and severe bone marrow failure.`
        );
      }
    }

    // Check ClinPGx CPIC/DPWG Guideline Recommendations only when patient has genetic data
    const hasPatientGeneticData =
      labs.length > 0 ||
      variants.length > 0 ||
      Object.keys(this.customEnzymeMetabolism()).length > 0;

    if (hasPatientGeneticData) {
      const guidelines = this.clinPgxGuidelines()[resolvedGeneric] || this.clinPgxGuidelines()[lowerName] || [];
      for (const g of guidelines) {
        const rec = (typeof g.summaryMarkdown === 'string' ? g.summaryMarkdown : '').toLowerCase();
        if (rec.includes('contraindicated') || rec.includes('avoid') || rec.includes('alternative recommended')) {
          reasons.push(`ClinPGx Guideline Alert: Published recommendation indicates "${g.name}" mandates avoidance or alternate therapy.`);
        }
      }
    }

    // 3. Check FDA Boxed Warning
    const label =
      this.openFdaLabels()[lowerName] ||
      this.openFdaLabels()[lowerGeneric] ||
      this.openFdaLabels()[resolvedGeneric];

    if (label && label.boxedWarning) {
      hasBoxedWarning = true;
      reasons.push(`Official FDA Boxed Warning: Package insert mandates heightened clinical precaution.`);
    }

    // Core Decision: Contraindicated if metabolizer defect OR PRR way too high OR both
    const isContraindicated = hasMetabolizerDefect || hasHighPrr;

    const riskAssessment = calculateMedicationRiskScore({
      medicationName: name,
      prrValue,
      hasHighPrr,
      hasBoxedWarning,
      hasMetabolizerDefect,
      hasGeneticData: hasPatientGeneticData,
      gene,
      phenotype,
    });

    const hasBlockedMetabolicPathway = hasPatientGeneticData && hasMetabolizerDefect;
    const warningOnly = isContraindicated && isWarningOnlyFlag(riskAssessment.score, hasBlockedMetabolicPathway);

    let badgeLabel = 'SAFE / STANDARD';
    let primaryReason = 'No disproportionality or safety contraindication flagged.';
    let fullExplanation = 'No elevated safety signal documented.';

    if (hasMetabolizerDefect && hasHighPrr) {
      badgeLabel = 'CONTRAINDICATED • DUAL HIGH RISK (METABOLISM + PRR)';
      primaryReason = `Dual Contraindication: Impaired ${gene} (${phenotype}) Metabolism + Disproportionate Side-Effect Rate (PRR ${prrValue}x)`;
      fullExplanation = `${name} is strongly contraindicated: the patient cannot properly metabolize this drug due to their ${gene} (${phenotype}) status, and FDA adverse event records show serious side effects are reported roughly ${typeof prrValue === 'number' ? prrValue.toFixed(1) : prrValue}x more often than the baseline average across other prescription drugs (PRR ${prrValue}x, χ²: ${chiSquare ?? 'N/A'}).`;
    } else if (hasMetabolizerDefect) {
      badgeLabel = 'CONTRAINDICATED • INABILITY TO METABOLIZE';
      primaryReason = `Metabolic Contraindication: Inability to Metabolize via ${gene} (${phenotype})`;
      fullExplanation = `${name} is contraindicated because the patient cannot properly metabolize this medication due to documented ${gene} (${phenotype}) status. Standard dosing causes toxic drug accumulation or therapeutic failure.`;
    } else if (hasHighPrr && warningOnly) {
      const tierTag = riskAssessment.tier === 'Elevated Risk' ? 'ELEVATED RISK' : 'MODERATE SIGNAL';
      badgeLabel = `SAFETY WARNING • ${tierTag}`;
      primaryReason = `Safety Warning (${riskAssessment.tier}): Above-Average Adverse Side-Effect Rate (${typeof prrValue === 'number' ? prrValue.toFixed(1) : prrValue}x baseline average; PRR ${prrValue}x, χ²: ${chiSquare ?? 'N/A'})`;
      fullExplanation = `${name} carries a safety warning because FDA adverse event records show serious side effects are reported roughly ${typeof prrValue === 'number' ? prrValue.toFixed(1) : prrValue}x more often for this medication than the baseline average across all other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal; χ²: ${chiSquare ?? 'N/A'}).`;
    } else if (hasHighPrr) {
      badgeLabel = 'ELEVATED ADVERSE SIDE-EFFECT RATE';
      primaryReason = `Disproportionately High Adverse Side-Effect Rate (${typeof prrValue === 'number' ? prrValue.toFixed(1) : prrValue}x baseline average; PRR ${prrValue}x, χ²: ${chiSquare ?? 'N/A'})`;
      fullExplanation = `${name} was red-flagged because FDA adverse event records show serious side effects are reported roughly ${typeof prrValue === 'number' ? prrValue.toFixed(1) : prrValue}x more often for this medication than the baseline average across all other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal; χ²: ${chiSquare ?? 'N/A'}).`;
    } else if (hasBoxedWarning) {
      badgeLabel = 'FDA BOXED WARNING';
      primaryReason = 'Official FDA Black Box Warning in Package Insert';
      fullExplanation = `${name} carries an official FDA Boxed Warning requiring strict clinical review.`;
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
      prrValue,
      chiSquare,
      boxedWarningSummary: label?.boxedWarning || undefined,
      riskScore: riskAssessment.score,
      riskTier: riskAssessment.tier,
      riskSummary: riskAssessment.summary,
      riskTone: riskAssessment.tone,
      riskFactors: riskAssessment.factors,
      isWarningOnly: warningOnly,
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
  async queryLiveDatabasesForPatientProfile(forceRefresh = false): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const meds = this.currentMedications();
    if (meds.length === 0) {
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
      for (const med of meds) {
        const term = (med.genericName || med.name).trim();
        if (!term) continue;
        const lowerTerm = term.toLowerCase();
        const lowerName = med.name.toLowerCase();
        const lowerGeneric = (med.genericName || '').toLowerCase();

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
          }
        } catch (e) {
          console.warn(`PharmGKB clinical annotations query note for ${term}:`, e);
        }

        // Look up corresponding gene and phenotype for this medication from patient findings
        let matchedGene: string | undefined;
        let matchedPhenotype: string | undefined;
        for (const v of this.detectedVariants()) {
          const vGene = (v.gene || '').toUpperCase();
          const lTerm = term.toLowerCase();
          if (
            (vGene === 'CYP2C19' && (lTerm.includes('clopidogrel') || lTerm.includes('plavix') || lTerm.includes('escitalopram') || lTerm.includes('lexapro'))) ||
            (vGene === 'CYP2D6' && (lTerm.includes('paroxetine') || lTerm.includes('paxil') || lTerm.includes('tramadol') || lTerm.includes('codeine') || lTerm.includes('fluoxetine'))) ||
            (vGene === 'CYP2C9' && (lTerm.includes('warfarin') || lTerm.includes('coumadin') || lTerm.includes('celecoxib') || lTerm.includes('celebrex'))) ||
            (vGene === 'SLCO1B1' && (lTerm.includes('simvastatin') || lTerm.includes('zocor') || lTerm.includes('atorvastatin'))) ||
            (vGene === 'DPYD' && (lTerm.includes('capecitabine') || lTerm.includes('xeloda') || lTerm.includes('5-fu')))
          ) {
            matchedGene = v.gene;
            matchedPhenotype = v.phenotype;
            break;
          }
        }

        // 4. Live FDA FAERS / AEMS Disproportionality Calculation (Moore, Glenmullen & Furberg Algorithm)
        try {
          const livePrr = await this.prr.fetchLiveFaersPrr(term, forceRefresh, { gene: matchedGene, phenotype: matchedPhenotype });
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
          }
        } catch (e) {
          console.warn(`ClinPGx guidelines query note for ${term}:`, e);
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
