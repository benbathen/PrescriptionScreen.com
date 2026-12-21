/**
 * Authoritative Drug-Specific Pharmacogenomics (PGx) Interpretation Engine
 *
 * Replaces generalized CYP templates with drug-specific pharmacokinetic and
 * pharmacodynamic rules grounded in versioned CPIC guidelines and FDA prescribing
 * information. Explicitly distinguishes:
 * - Active parent drugs (e.g., escitalopram, citalopram, warfarin)
 * - Prodrugs requiring enzymatic bioactivation (e.g., clopidogrel, codeine, tramadol)
 * - Active parent drugs with active metabolites (e.g., bupropion, venlafaxine)
 * - Hepatic uptake transporters (e.g., SLCO1B1 / OATP1B1 for simvastatin/atorvastatin)
 *
 * Also handles:
 * - Normal-metabolizer / normal-function controls (standard dosing)
 * - Untested genes & incomplete DNA profiles (explicit 'untested' status)
 * - Conflicting lab results across multiple documents ('conflicting_results')
 */

import { escitalopramPbpkEvidenceSummary } from './pbpk-exposure';

export type GeneFunctionalRole =
  | 'metabolic_enzyme'
  | 'hepatic_uptake_transporter'
  | 'pharmacodynamic_target'
  | 'hla_immune_risk';

export type DrugPharmacologyRole =
  | 'active_parent_drug'
  | 'prodrug'
  | 'active_parent_with_active_metabolite'
  | 'transporter_substrate'
  | 'immune_hypersensitivity';

export type CanonicalPhenotype =
  | 'Normal Metabolizer'
  | 'Intermediate Metabolizer'
  | 'Poor Metabolizer'
  | 'Rapid Metabolizer'
  | 'Ultrarapid Metabolizer'
  | 'Normal Function'
  | 'Decreased Function'
  | 'Poor Function'
  | 'Increased Function'
  | 'Normal Sensitivity'
  | 'Intermediate Sensitivity'
  | 'High Sensitivity'
  | 'HLA Positive / Carrier'
  | 'HLA Negative / Non-Carrier'
  | 'Not Tested'
  | 'Indeterminate / Conflicting';

export type ClinicalActionTier =
  | 'contraindicated'
  | 'avoid_or_alternative'
  | 'dose_adjustment_or_alternative'
  | 'caution_monitor'
  | 'informational_pk_only'
  | 'standard_use'
  | 'untested'
  | 'conflicting_results';

export type PharmacokineticDirection =
  | 'increased_exposure_adverse_effect_concern'
  | 'lowered_exposure_efficacy_concern'
  | 'reduced_prodrug_bioactivation'
  | 'increased_active_metabolite_toxicity'
  | 'reduced_hepatic_uptake_increased_exposure'
  | 'altered_parent_metabolite_ratio'
  | 'increased_pharmacodynamic_sensitivity'
  | 'immune_mediated_hypersensitivity'
  | 'normal_expected_exposure'
  | 'unknown_or_conflicting';

export interface GenePhenotypeObservation {
  gene: string;
  reportedPhenotype?: string | null;
  reportedGenotype?: string | null;
  source?: string | null;
}

export interface ResolvedGeneStatus {
  gene: string;
  geneRole: GeneFunctionalRole;
  phenotype: CanonicalPhenotype;
  genotype: string;
  /** Independently preserved laboratory-reported genotype string (never invented). */
  reportedGenotype?: string;
  /** Independently preserved laboratory-reported phenotype string (never overwritten). */
  reportedPhenotype?: string;
  /** Authoritative allele definition table version used for translation. */
  alleleTableVersion?: string;
  isTested: boolean;
  isActionableVariant: boolean;
  hasConflict: boolean;
  conflictSummary?: string;
  uncertaintyReason?: string;
  observations: {
    phenotype: CanonicalPhenotype;
    genotype: string;
    reportedPhenotype?: string;
    reportedGenotype?: string;
    source: string;
  }[];
  source: string;
}

export interface ClinicalContextVariables {
  dose?: string;
  route?: string;
  medicationStatus?: 'current' | 'historical' | 'prn' | 'unknown';
  indication?: string;
  patientAge?: number;
  hepaticImpairment?: boolean;
  renalImpairment?: boolean;
  allergies?: string;
  priorAdverseReactions?: string;
}

export interface SecondaryGeneFinding {
  gene: string;
  geneRole: GeneFunctionalRole;
  phenotype: CanonicalPhenotype;
  genotype: string;
  note: string;
}

export interface ClinicalResearchCitation {
  citation: string;
  studyType: string;
  keyFinding: string;
  limitations: string;
  pmidOrDoi?: string;
}

export interface ClinicalPgxEvaluation {
  medicationName: string;
  genericKey: string;
  gene: string;
  geneRole: GeneFunctionalRole;
  drugRole: DrugPharmacologyRole;
  phenotype: CanonicalPhenotype;
  genotype: string;
  isTested: boolean;
  hasConflict: boolean;
  isActionable: boolean;
  /** True ONLY when FDA labeling / CPIC explicitly designates a contraindication (e.g., codeine + CYP2D6 UM, fluorouracil + DPYD PM, abacavir + HLA-B*57:01). */
  isAbsoluteContraindication: boolean;
  clinicalActionTier: ClinicalActionTier;
  pharmacokineticDirection: PharmacokineticDirection;
  badgeLabel: string;
  headline: string;
  mechanismSummary: string;
  clinicalImplications: string;
  prescribingGuidance: string;
  patientQuestion: string;
  cpicLevel: string;
  guidelineCitation: string;
  guidelineVersion: string;
  guidelineUrl: string;
  fdaLabelReference: string;
  conflictDetails?: string;
  secondaryGenes?: SecondaryGeneFinding[];
  clinicalContextNotes?: string[];
  limitations?: string;
  independentResearchCitations?: ClinicalResearchCitation[];
  evidenceCategory?:
    | 'cpic_guideline'
    | 'fda_labeling'
    | 'pharmacokinetic_research_only'
    | 'untested_or_conflicting';
}

export interface PhenoconversionAdvisory {
  id: string;
  substrateDrug: string;
  perpetratorDrug: string;
  enzyme: string;
  mechanism: 'strong_inhibition' | 'moderate_inhibition' | 'potent_induction';
  inheritedGenotype: string;
  inheritedPhenotype: CanonicalPhenotype;
  advisoryTitle: string;
  explanation: string;
  clinicalGuidance: string;
  evidenceSource: string;
}

export const PGX_ALLELE_TABLE_METADATA = {
  version: 'CPIC/ClinPGx & PharmVar v6.x Aligned Tables (2024–2025 Audit)',
  sources: {
    CYP2C19: 'CPIC CYP2C19 Allele Definition & Functionality Table (PharmVar v6.x; CPIC 2022/2023)',
    CYP2D6: 'CPIC/DPWG CYP2D6 Consensus Activity Score Table (Caudle et al., Clin Transl Sci 2020; PharmVar v6.x)',
    SLCO1B1: 'CPIC 2022 Statins SLCO1B1 Allele Functionality Table (Cooper-DeHoff et al., CPT 2022; PharmVar v6.x)',
    ABCG2: 'CPIC 2022 Statins ABCG2 rs2231142 Functionality Table (Cooper-DeHoff et al., CPT 2022)',
    CYP2C9: 'CPIC CYP2C9 Allele Functionality Table (CPIC 2017/2020; PharmVar v6.x)',
    CYP2B6: 'CPIC CYP2B6 Allele Functionality Table (CPIC 2019/2023; PharmVar v6.x)',
    VKORC1: 'CPIC 2017 Warfarin VKORC1 rs9923231 (-1639G>A) Table (Johnson et al., CPT 2017)',
    DPYD: 'CPIC 2018/2020 Fluoropyrimidines DPYD Activity Score Table (Amstutz et al., CPT 2018)',
    TPMT: 'CPIC 2018 Thiopurines TPMT Allele Functionality Table (Relling et al., CPT 2019)',
    NUDT15: 'CPIC 2018 Thiopurines NUDT15 Allele Functionality Table (Relling et al., CPT 2019)',
    HLA: 'CPIC HLA-B*57:01 (Abacavir 2014), HLA-B*15:02 & HLA-A*31:01 (Carbamazepine 2017) Guidelines',
  },
} as const;

export const BRAND_TO_GENERIC_MAP: Record<string, string> = {
  lexapro: 'escitalopram',
  cipralex: 'escitalopram',
  celexa: 'citalopram',
  cipramil: 'citalopram',
  plavix: 'clopidogrel',
  paxil: 'paroxetine',
  prozac: 'fluoxetine',
  sarafem: 'fluoxetine',
  zoloft: 'sertraline',
  effexor: 'venlafaxine',
  cymbalta: 'duloxetine',
  wellbutrin: 'bupropion',
  zyban: 'bupropion',
  aplenzin: 'bupropion',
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
  jantoven: 'warfarin',
  zocor: 'simvastatin',
  vytorin: 'simvastatin',
  flolipid: 'simvastatin',
  lipitor: 'atorvastatin',
  caduet: 'atorvastatin',
  pravachol: 'pravastatin',
  crestor: 'rosuvastatin',
  ultram: 'tramadol',
  conzip: 'tramadol',
  tylenol3: 'codeine',
  'tylenol #3': 'codeine',
  'tylenol with codeine': 'codeine',
  'acetaminophen/codeine': 'codeine',
  'acetaminophen-codeine': 'codeine',
  xeloda: 'capecitabine',
  ziagen: 'abacavir',
  triumeq: 'abacavir',
  epzicom: 'abacavir',
  tegretol: 'carbamazepine',
  carbatrol: 'carbamazepine',
  haldol: 'haloperidol',
  keppra: 'levetiracetam',
  dilantin: 'phenytoin',
  imuran: 'azathioprine',
  purinethol: 'mercaptopurine',
  singulair: 'montelukast',
  norvasc: 'amlodipine',
  advil: 'ibuprofen',
  motrin: 'ibuprofen',
  aleve: 'naproxen',
  naprosyn: 'naproxen',
  celebrex: 'celecoxib',
  mobic: 'meloxicam',
  voltaren: 'diclofenac',
  toradol: 'ketorolac',
  prilosec: 'omeprazole',
  protonix: 'pantoprazole',
  eliquis: 'apixaban',
  xarelto: 'rivaroxaban',
  viagra: 'sildenafil',
  cialis: 'tadalafil',
  nitrostat: 'nitroglycerin',
  imdur: 'isosorbide_mononitrate',
  lopressor: 'metoprolol',
  'toprol-xl': 'metoprolol',
};

export const MONITORED_PHARMACOGENES: readonly string[] = [
  'CYP2C19',
  'CYP2D6',
  'CYP2C9',
  'CYP2B6',
  'CYP3A4',
  'CYP3A5',
  'CYP1A2',
  'SLCO1B1',
  'ABCG2',
  'VKORC1',
  'DPYD',
  'TPMT',
  'NUDT15',
  'HLA-B',
  'HLA-A',
];

export function getGeneFunctionalRole(gene: string): GeneFunctionalRole {
  const g = (gene || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (g.includes('SLCO1B1') || g.includes('OATP1B1') || g.includes('ABCG2')) {
    return 'hepatic_uptake_transporter';
  }
  if (g.includes('VKORC1')) {
    return 'pharmacodynamic_target';
  }
  if (g.startsWith('HLA')) {
    return 'hla_immune_risk';
  }
  return 'metabolic_enzyme';
}

export function getGeneFunctionalRoleLabel(gene: string): string {
  const g = (gene || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const role = getGeneFunctionalRole(gene);
  if (role === 'hepatic_uptake_transporter') {
    if (g.includes('ABCG2')) return 'Efflux Transporter (BCRP / ABCG2)';
    return 'Hepatic Uptake Transporter (OATP1B1)';
  }
  if (role === 'pharmacodynamic_target') {
    return 'Pharmacodynamic Target';
  }
  if (role === 'hla_immune_risk') {
    return 'HLA Immune Hypersensitivity Marker';
  }
  return 'Metabolic Enzyme';
}

export function normalizeDrugGenericKey(nameOrGeneric: string, genericName?: string): string {
  const rawName = (nameOrGeneric || '').trim().toLowerCase();
  const rawGen = (genericName || '').trim().toLowerCase();
  const stripParens = (s: string) => s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanName = stripParens(rawName);
  const cleanGen = stripParens(rawGen);

  if (cleanGen && BRAND_TO_GENERIC_MAP[cleanGen]) return BRAND_TO_GENERIC_MAP[cleanGen];
  if (cleanName && BRAND_TO_GENERIC_MAP[cleanName]) return BRAND_TO_GENERIC_MAP[cleanName];

  const combined = `${rawName} ${rawGen}`;
  const knownGenerics = [
    'escitalopram',
    'citalopram',
    'clopidogrel',
    'codeine',
    'tramadol',
    'simvastatin',
    'atorvastatin',
    'rosuvastatin',
    'pravastatin',
    'warfarin',
    'bupropion',
    'sertraline',
    'paroxetine',
    'fluoxetine',
    'venlafaxine',
    'duloxetine',
    'capecitabine',
    'fluorouracil',
    'azathioprine',
    'mercaptopurine',
    'abacavir',
    'ibuprofen',
    'naproxen',
    'celecoxib',
    'meloxicam',
    'diclofenac',
    'ketorolac',
    'aspirin',
    'omeprazole',
    'pantoprazole',
    'nitroglycerin',
    'sildenafil',
    'tadalafil',
    'clarithromycin',
    'amiodarone',
    'digoxin',
    'methotrexate',
    'lithium',
    'alprazolam',
    'diazepam',
    'clonazepam',
    'amlodipine',
    'lisinopril',
    'furosemide',
    'metformin',
    'apixaban',
    'rivaroxaban',
    'carbamazepine',
    'phenytoin',
    'haloperidol',
    'atomoxetine',
    'nortriptyline',
    'metoprolol',
  ];

  for (const gen of knownGenerics) {
    if (combined.includes(gen)) return gen;
  }
  for (const [brand, gen] of Object.entries(BRAND_TO_GENERIC_MAP)) {
    if (combined.includes(brand)) return gen;
  }

  return cleanGen || cleanName;
}

const MISSING_TOKEN_RE = /^(?:|unknown|n\/a|na|none|not\s*tested|untested|nottested|unspecified|unspecified\s*genotype|not\s*evaluated|notevaluated|not\s*reported|not\s*available|not\s*applicable|not\s*performed|pending|in\s*progress|and|gene|reference|cyp|reported\s+by\s+lab(?:oratory)?|pharmacogenomic\s+reference|per\s+report|[-–—]+)$/i;

/**
 * Matches clinical laboratory report deferral / placeholder tokens commonly printed in
 * summary tables (e.g., Quest Diagnostics "See Below", OneOme "See Report", "Refer to Comment",
 * "See Note", "See Interpretation", "See Attached", "See Page 2").
 *
 * These tokens carry NO clinical genotype or phenotype assertion and must NEVER be treated
 * as unrecognized conflicting alleles/phenotypes or override real results from another section/report.
 */
const LAB_PLACEHOLDER_DEFERRAL_RE = /^(?:see\s+(?:below|above|report|attached|attachment|comment|comments|note|notes|text|summary|detail|details|interpretation|result|results|narrative|addendum|table|section|clinical\s+report|page\s*\d+)|refer\s+to\s+(?:below|report|comment|comments|note|notes|text|interpretation|attached|attachment|narrative|summary)|please\s+see\s+(?:below|report|comment|note|interpretation)|see|below|comment|comments|reported\s+below|reported\s+by\s+lab(?:oratory)?|attached|to\s+follow|pending\s+review)$/i;

export function isPlaceholderOrDeferredLabValue(val?: string | null): boolean {
  const cleaned = (val || '')
    .trim()
    .replace(/^[*•:()[\]\s-]+|[*•:()[\]\s.-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return true;
  return MISSING_TOKEN_RE.test(cleaned) || LAB_PLACEHOLDER_DEFERRAL_RE.test(cleaned);
}

function isMissingValue(val?: string | null): boolean {
  const trimmed = (val || '').trim();
  if (!trimmed) return true;
  const normalized = trimmed.replace(/\s+/g, ' ');
  return MISSING_TOKEN_RE.test(normalized) || isPlaceholderOrDeferredLabValue(normalized);
}

function isBareGeneToken(val: string | null | undefined, cleanGene: string): boolean {
  const compact = (val || '').toUpperCase().replace(/\s+/g, '');
  return Boolean(compact && cleanGene && compact === cleanGene);
}

interface ParsedPhenotypeResult {
  canonical: CanonicalPhenotype;
  /**
   * When a laboratory prints a clinical range label (e.g., OneOme RightMed "Intermediate to Normal"
   * or "Poor to Intermediate" or "Normal to Rapid"), any CPIC diplotype-derived phenotype inside
   * `compatible` is treated as concordant with the lab label rather than a false contradiction.
   */
  compatible: CanonicalPhenotype[];
}

function parseReportedEnzymePhenotypeDetailed(raw: string): ParsedPhenotypeResult | undefined {
  const p = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!p || isMissingValue(p)) return undefined;

  // OneOme / CLIA range phenotype labels (compatible with either boundary when paired with a verified diplotype)
  if (/\b(?:poor\s+to\s+intermediate|intermediate\s+to\s+poor)\b/.test(p)) {
    return {
      canonical: 'Intermediate Metabolizer',
      compatible: ['Poor Metabolizer', 'Intermediate Metabolizer'],
    };
  }
  if (/\b(?:intermediate\s+to\s+normal|normal\s+to\s+intermediate|reduced\s+to\s+normal|decreased\s+to\s+normal)\b/.test(p)) {
    return {
      canonical: 'Intermediate Metabolizer',
      compatible: ['Intermediate Metabolizer', 'Normal Metabolizer'],
    };
  }
  if (/\b(?:normal\s+to\s+rapid|rapid\s+to\s+normal|normal\s+to\s+increased)\b/.test(p)) {
    return {
      canonical: 'Rapid Metabolizer',
      compatible: ['Normal Metabolizer', 'Rapid Metabolizer'],
    };
  }
  if (/\b(?:normal\s+to\s+ultra[\s-]?rapid|rapid\s+to\s+ultra[\s-]?rapid)\b/.test(p)) {
    return {
      canonical: 'Ultrarapid Metabolizer',
      compatible: ['Normal Metabolizer', 'Rapid Metabolizer', 'Ultrarapid Metabolizer'],
    };
  }

  const exact: Record<string, CanonicalPhenotype> = {
    'normal metabolizer': 'Normal Metabolizer',
    'normal activity': 'Normal Metabolizer',
    'normal function': 'Normal Metabolizer',
    'normal enzyme activity': 'Normal Metabolizer',
    'normal dpd activity': 'Normal Metabolizer',
    normal: 'Normal Metabolizer',
    'extensive metabolizer': 'Normal Metabolizer',
    extensive: 'Normal Metabolizer',
    'extensive / normal': 'Normal Metabolizer',
    'normal / extensive': 'Normal Metabolizer',
    'wild-type': 'Normal Metabolizer',
    'wild type': 'Normal Metabolizer',
    nm: 'Normal Metabolizer',
    em: 'Normal Metabolizer',
    'intermediate metabolizer': 'Intermediate Metabolizer',
    'intermediate activity': 'Intermediate Metabolizer',
    'intermediate function': 'Intermediate Metabolizer',
    intermediate: 'Intermediate Metabolizer',
    im: 'Intermediate Metabolizer',
    'decreased activity': 'Intermediate Metabolizer',
    'reduced activity': 'Intermediate Metabolizer',
    'decreased function': 'Intermediate Metabolizer',
    'reduced function': 'Intermediate Metabolizer',
    'decreased enzyme activity': 'Intermediate Metabolizer',
    'reduced enzyme activity': 'Intermediate Metabolizer',
    'decreased dpd activity': 'Intermediate Metabolizer',
    'reduced dpd activity': 'Intermediate Metabolizer',
    decreased: 'Intermediate Metabolizer',
    reduced: 'Intermediate Metabolizer',
    'poor metabolizer': 'Poor Metabolizer',
    'poor function': 'Poor Metabolizer',
    'poor activity': 'Poor Metabolizer',
    'poor dpd activity': 'Poor Metabolizer',
    'low activity': 'Poor Metabolizer',
    poor: 'Poor Metabolizer',
    pm: 'Poor Metabolizer',
    'no function': 'Poor Metabolizer',
    'no-function': 'Poor Metabolizer',
    deficient: 'Poor Metabolizer',
    deficiency: 'Poor Metabolizer',
    'dpd deficiency': 'Poor Metabolizer',
    'complete dpd deficiency': 'Poor Metabolizer',
    'rapid metabolizer': 'Rapid Metabolizer',
    rapid: 'Rapid Metabolizer',
    rm: 'Rapid Metabolizer',
    'increased activity': 'Rapid Metabolizer',
    'increased function': 'Rapid Metabolizer',
    increased: 'Rapid Metabolizer',
    'ultrarapid metabolizer': 'Ultrarapid Metabolizer',
    'ultra-rapid metabolizer': 'Ultrarapid Metabolizer',
    'ultra rapid metabolizer': 'Ultrarapid Metabolizer',
    'ultra-rapid': 'Ultrarapid Metabolizer',
    ultrarapid: 'Ultrarapid Metabolizer',
    um: 'Ultrarapid Metabolizer',
    indeterminate: 'Indeterminate / Conflicting',
    'indeterminate / conflicting': 'Indeterminate / Conflicting',
  };
  if (Object.prototype.hasOwnProperty.call(exact, p)) {
    return { canonical: exact[p], compatible: [exact[p]] };
  }
  // Support laboratory report descriptive phrases (e.g., "Reported by laboratory as CYP2C19 Poor Metabolizer (*2/*2)")
  if (/\b(?:ultra[\s-]?rapid)\b/.test(p)) {
    return { canonical: 'Ultrarapid Metabolizer', compatible: ['Ultrarapid Metabolizer'] };
  }
  if (/\b(?:poor\s+metabolizer|complete\s+dpd\s+deficiency|poor\s+(?:dpd\s+)?activity|poor\s+function|no[\s-]function)\b/.test(p)) {
    return { canonical: 'Poor Metabolizer', compatible: ['Poor Metabolizer'] };
  }
  if (/\b(?:intermediate\s+metabolizer|decreased\s+(?:dpd\s+|enzyme\s+)?(?:activity|function)|reduced\s+(?:dpd\s+|enzyme\s+)?(?:activity|function)|intermediate\s+(?:activity|function))\b/.test(p)) {
    return { canonical: 'Intermediate Metabolizer', compatible: ['Intermediate Metabolizer'] };
  }
  if (/\b(?:rapid\s+metabolizer|increased\s+(?:enzyme\s+)?(?:activity|function))\b/.test(p)) {
    return { canonical: 'Rapid Metabolizer', compatible: ['Rapid Metabolizer'] };
  }
  if (/\b(?:normal\s+metabolizer|extensive\s+metabolizer|normal\s+(?:dpd\s+|enzyme\s+)?(?:activity|function))\b/.test(p)) {
    return { canonical: 'Normal Metabolizer', compatible: ['Normal Metabolizer'] };
  }
  return undefined;
}

function parseReportedTransporterPhenotypeDetailed(raw: string): ParsedPhenotypeResult | undefined {
  const p = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!p || isMissingValue(p)) return undefined;

  if (/\b(?:poor\s+to\s+(?:decreased|intermediate)|(?:decreased|intermediate)\s+to\s+poor)\b/.test(p)) {
    return {
      canonical: 'Decreased Function',
      compatible: ['Poor Function', 'Decreased Function'],
    };
  }
  if (/\b(?:(?:decreased|reduced|intermediate)\s+to\s+normal|normal\s+to\s+(?:decreased|reduced|intermediate))\b/.test(p)) {
    return {
      canonical: 'Decreased Function',
      compatible: ['Decreased Function', 'Normal Function'],
    };
  }

  const exact: Record<string, CanonicalPhenotype> = {
    'normal function': 'Normal Function',
    'normal transporter function': 'Normal Function',
    'normal activity': 'Normal Function',
    'normal transporter activity': 'Normal Function',
    'normal metabolizer': 'Normal Function',
    normal: 'Normal Function',
    nf: 'Normal Function',
    'decreased function': 'Decreased Function',
    'decreased transporter function': 'Decreased Function',
    'decreased activity': 'Decreased Function',
    'reduced function': 'Decreased Function',
    'reduced activity': 'Decreased Function',
    'intermediate function': 'Decreased Function',
    'intermediate activity': 'Decreased Function',
    'intermediate metabolizer': 'Decreased Function',
    decreased: 'Decreased Function',
    reduced: 'Decreased Function',
    df: 'Decreased Function',
    'poor function': 'Poor Function',
    'poor transporter function': 'Poor Function',
    'poor activity': 'Poor Function',
    'low function': 'Poor Function',
    'low activity': 'Poor Function',
    'no function': 'Poor Function',
    'poor metabolizer': 'Poor Function',
    poor: 'Poor Function',
    pf: 'Poor Function',
    'increased function': 'Increased Function',
    'increased transporter function': 'Increased Function',
    'increased activity': 'Increased Function',
    increased: 'Increased Function',
    indeterminate: 'Indeterminate / Conflicting',
    'indeterminate / conflicting': 'Indeterminate / Conflicting',
  };
  if (Object.prototype.hasOwnProperty.call(exact, p)) {
    return { canonical: exact[p], compatible: [exact[p]] };
  }
  if (/\b(?:poor\s+(?:transporter\s+)?(?:function|activity)|poor\s+metabolizer|low\s+(?:function|activity))\b/.test(p)) {
    return { canonical: 'Poor Function', compatible: ['Poor Function'] };
  }
  if (/\b(?:decreased\s+(?:transporter\s+)?(?:function|activity)|reduced\s+(?:transporter\s+)?(?:function|activity)|intermediate\s+(?:function|activity|metabolizer))\b/.test(p)) {
    return { canonical: 'Decreased Function', compatible: ['Decreased Function'] };
  }
  if (/\b(?:increased\s+(?:transporter\s+)?(?:function|activity))\b/.test(p)) {
    return { canonical: 'Increased Function', compatible: ['Increased Function'] };
  }
  if (/\b(?:normal\s+(?:transporter\s+)?(?:function|activity)|normal\s+metabolizer)\b/.test(p)) {
    return { canonical: 'Normal Function', compatible: ['Normal Function'] };
  }
  return undefined;
}

function parseReportedVkorc1PhenotypeDetailed(raw: string): ParsedPhenotypeResult | undefined {
  const p = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!p || isMissingValue(p)) return undefined;
  // Check explicit "normal" / "low sensitivity" BEFORE "low activity" so "low sensitivity" maps to Normal Sensitivity
  if (/\b(?:normal\s+(?:warfarin\s+)?sensitivity|normal\s+(?:vkorc1\s+)?(?:activity|function)|low\s+(?:warfarin\s+)?sensitivity|^normal$)\b/.test(p)) {
    return { canonical: 'Normal Sensitivity', compatible: ['Normal Sensitivity'] };
  }
  // OneOme RightMed frequently prints "Low activity" / "Reduced activity" / "Decreased activity" for both G/A and A/A
  if (/\b(?:low\s+(?:vkorc1\s+)?activity|poor\s+(?:vkorc1\s+)?activity)\b/.test(p)) {
    return {
      canonical: 'High Sensitivity',
      compatible: ['Intermediate Sensitivity', 'High Sensitivity'],
    };
  }
  if (/\b(?:reduced\s+(?:vkorc1\s+)?(?:activity|function)|decreased\s+(?:vkorc1\s+)?(?:activity|function)|increased\s+(?:warfarin\s+)?sensitivity)\b/.test(p)) {
    return {
      canonical: 'Intermediate Sensitivity',
      compatible: ['Intermediate Sensitivity', 'High Sensitivity'],
    };
  }
  if (/\b(?:high\s+(?:warfarin\s+)?sensitivity|^high$|\bsensitive\b)\b/.test(p)) {
    return { canonical: 'High Sensitivity', compatible: ['High Sensitivity'] };
  }
  if (/\b(?:intermediate\s+(?:warfarin\s+)?sensitivity|moderate\s+(?:warfarin\s+)?sensitivity|^intermediate$)\b/.test(p)) {
    return { canonical: 'Intermediate Sensitivity', compatible: ['Intermediate Sensitivity'] };
  }
  return undefined;
}

/**
 * CYP2D6 CPIC/DPWG Consensus Activity Score allele table (Caudle et al., 2020; PharmVar v6.x).
 * Returns activity score per single copy, or undefined if allele is unsupported/unrecognized.
 */
const CYP2D6_ALLELE_AS: Record<string, number> = {
  '*1': 1.0,
  '*2': 1.0,
  '*2a': 1.0,
  '*27': 1.0,
  '*33': 1.0,
  '*34': 1.0,
  '*35': 1.0,
  '*39': 1.0,
  '*43': 1.0,
  '*45': 1.0,
  '*46': 1.0,
  '*9': 0.5,
  '*17': 0.5,
  '*29': 0.5,
  '*41': 0.5,
  '*49': 0.5,
  '*59': 0.5,
  '*10': 0.25,
  '*36+*10': 0.25,
  '*10+*36': 0.25,
  '*3': 0.0,
  '*4': 0.0,
  '*4+*68': 0.0,
  '*68+*4': 0.0,
  '*5': 0.0,
  '*6': 0.0,
  '*7': 0.0,
  '*8': 0.0,
  '*11': 0.0,
  '*12': 0.0,
  '*14': 0.0,
  '*15': 0.0,
  '*19': 0.0,
  '*20': 0.0,
  '*21': 0.0,
  '*36': 0.0,
  '*38': 0.0,
  '*40': 0.0,
  '*42': 0.0,
  '*44': 0.0,
  '*56': 0.0,
  '*68': 0.0,
  '*69': 0.0,
  '*114': 0.0,
};

function classifyCyp2d6Diplotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const compact = trimmed.toLowerCase().replace(/\s+/g, '');

  // Detect unphased / ambiguous copy-number notation (e.g., "*1/*4 xN", "*1/*4 duplication", "dup", "cnv>=3")
  if (/\s+(?:xn|x2|x3|dup|duplication|cnv)\b/i.test(trimmed) || /(?:duplication|dup|cnv|>=|\?)/i.test(compact)) {
    const baseParts = compact
      .replace(/(?:duplication|dup|cnv.*|xn|x\d+)$/i, '')
      .split('/');
    // Only homozygous identical alleles with unphased duplication are unambiguous (e.g. *1/*1 duplication -> UM; *4/*4 dup -> PM)
    if (baseParts.length === 2 && baseParts[0] === baseParts[1] && baseParts[0] in CYP2D6_ALLELE_AS) {
      const asSingle = CYP2D6_ALLELE_AS[baseParts[0]];
      if (asSingle === 0) return { phenotype: 'Poor Metabolizer' };
      if (asSingle >= 1.0) return { phenotype: 'Ultrarapid Metabolizer' };
    }
    return {
      uncertaintyReason: `Ambiguous CYP2D6 copy-number or structural variation ("${trimmed}"): duplicated allele phase or exact copy count is not established; clinical laboratory confirmation is required.`,
    };
  }

  const parts = compact.split('/');
  if (parts.length !== 2) {
    return {
      uncertaintyReason: `Unsupported or incomplete CYP2D6 genotype format ("${trimmed}"); cannot infer star alleles from raw SNP or partial data.`,
    };
  }

  let minAs = 0;
  let maxAs = 0;
  for (const rawAllele of parts) {
    // Match optional copy suffix on phased allele, including tandem hybrids like *4+*68, *36+*10, *1x2, *1xN
    const m = rawAllele.match(/^(\*[0-9a-z]+?(?:\+\*[0-9a-z]+?)*)(?:x(n|[2-9]))?$/i);
    if (!m) {
      return {
        uncertaintyReason: `Unrecognized CYP2D6 allele token "${rawAllele}" in "${trimmed}".`,
      };
    }
    const baseAllele = m[1].toLowerCase();
    const copyToken = m[2]?.toLowerCase();
    if (!(baseAllele in CYP2D6_ALLELE_AS)) {
      return {
        uncertaintyReason: `CYP2D6 allele "${baseAllele}" is not in the verified CPIC/PharmVar activity-score table.`,
      };
    }
    const unitAs = CYP2D6_ALLELE_AS[baseAllele];
    if (!copyToken) {
      minAs += unitAs;
      maxAs += unitAs;
    } else if (copyToken === 'n') {
      // xN means >= 2 copies of this specific allele
      minAs += unitAs * 2;
      maxAs += unitAs * 4;
    } else {
      const copies = Number(copyToken);
      minAs += unitAs * copies;
      maxAs += unitAs * copies;
    }
  }

  const asToPhenotype = (as: number): CanonicalPhenotype => {
    if (as === 0) return 'Poor Metabolizer';
    if (as > 0 && as <= 1.0) return 'Intermediate Metabolizer';
    if (as > 1.0 && as <= 2.25) return 'Normal Metabolizer';
    return 'Ultrarapid Metabolizer';
  };

  const minPheno = asToPhenotype(minAs);
  const maxPheno = asToPhenotype(maxAs);

  // If unknown copy count xN spans two phenotypes (e.g., *4/*1xN: N=2 -> AS 2.0 NM vs N>=3 -> AS >=3.0 UM), fail closed!
  if (minPheno !== maxPheno) {
    return {
      uncertaintyReason: `CYP2D6 copy-number ambiguity ("${trimmed}"): exact copy number N determines whether activity score is ${minPheno} (AS ${minAs}) or ${maxPheno} (AS >= ${maxAs}).`,
    };
  }

  return { phenotype: minPheno };
}

function classifySlco1b1Diplotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const compact = trimmed.toLowerCase().replace(/\s+/g, '');
  const parts = compact.split('/');

  // Require verified star-allele diplotype; do NOT infer star alleles from raw single-SNP letters (e.g. T/C, C/C)
  if (parts.length !== 2 || !parts.every((a) => a.startsWith('*'))) {
    return {
      uncertaintyReason: `SLCO1B1 genotype "${trimmed}" is not a verified PharmVar star-allele diplotype (cannot infer star alleles from insufficient raw SNP data alone).`,
    };
  }

  const normalAlleles = new Set(['*1', '*1a', '*1b', '*4', '*37']);
  const increasedAlleles = new Set(['*14', '*20']);
  const noFunctionAlleles = new Set(['*2', '*3', '*5', '*6', '*9', '*15', '*17', '*23', '*31', '*46']);

  let noFuncCount = 0;
  let incCount = 0;
  for (const allele of parts) {
    if (noFunctionAlleles.has(allele)) {
      noFuncCount += 1;
    } else if (increasedAlleles.has(allele)) {
      incCount += 1;
    } else if (!normalAlleles.has(allele)) {
      return {
        uncertaintyReason: `SLCO1B1 allele "${allele}" is not in the verified CPIC 2022 / PharmVar functionality table.`,
      };
    }
  }

  // CPIC 2022 Statins SLCO1B1 translation:
  // 2 no-function alleles (*5/*5, *5/*15, *15/*15) => Poor Function
  // 1 no-function + 1 normal/increased (*1/*5, *1/*15, *14/*5) => Decreased Function
  // 0 no-function + >=1 increased (*1/*14, *14/*14) => Increased Function
  // 2 normal (*1/*1, *1A/*1A, *1B/*1B, *37/*37) => Normal Function
  if (noFuncCount === 2) return { phenotype: 'Poor Function' };
  if (noFuncCount === 1) return { phenotype: 'Decreased Function' };
  if (incCount >= 1) return { phenotype: 'Increased Function' };
  return { phenotype: 'Normal Function' };
}

function classifyAbcg2Diplotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const compact = trimmed.toLowerCase().replace(/\s+/g, '');
  if (compact === 'g/g' || compact === 'c/c' || compact === '*1/*1' || compact === 'rs2231142g/g') {
    return { phenotype: 'Normal Function' };
  }
  if (compact === 'g/t' || compact === 't/g' || compact === 'c/a' || compact === 'a/c') {
    return { phenotype: 'Decreased Function' };
  }
  if (compact === 't/t' || compact === 'a/a') {
    return { phenotype: 'Poor Function' };
  }
  return {
    uncertaintyReason: `Unsupported ABCG2 genotype "${trimmed}"; verified rs2231142 genotype required.`,
  };
}

function classifyCyp2c9Diplotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const parts = trimmed.toLowerCase().replace(/\s+/g, '').split('/');
  const asTable: Record<string, number> = {
    '*1': 1.0,
    '*2': 0.5,
    '*5': 0.5,
    '*8': 0.5,
    '*11': 0.5,
    '*3': 0.0,
    '*6': 0.0,
    '*13': 0.0,
  };
  if (parts.length !== 2 || !parts.every((a) => a in asTable)) {
    return {
      uncertaintyReason: `Unsupported CYP2C9 diplotype "${trimmed}" in verified CPIC/PharmVar allele table.`,
    };
  }
  const as = asTable[parts[0]] + asTable[parts[1]];
  if (as >= 2.0) return { phenotype: 'Normal Metabolizer' };
  if (as >= 1.0) return { phenotype: 'Intermediate Metabolizer' };
  return { phenotype: 'Poor Metabolizer' };
}

function classifyCyp2b6Diplotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const parts = trimmed.toLowerCase().replace(/\s+/g, '').split('/');
  const normal = new Set(['*1', '*2', '*5']);
  const increased = new Set(['*4', '*22']);
  const decreased = new Set(['*6', '*7', '*9', '*26']);
  const noFunc = new Set(['*11', '*16', '*18', '*38']);
  if (parts.length !== 2) {
    return { uncertaintyReason: `Unsupported CYP2B6 diplotype "${trimmed}".` };
  }
  let inc = 0;
  let decOrNo = 0;
  let norm = 0;
  for (const a of parts) {
    if (normal.has(a)) norm += 1;
    else if (increased.has(a)) inc += 1;
    else if (decreased.has(a) || noFunc.has(a)) decOrNo += 1;
    else return { uncertaintyReason: `Unrecognized CYP2B6 allele "${a}" in "${trimmed}".` };
  }
  if (decOrNo === 2) return { phenotype: 'Poor Metabolizer' };
  if (decOrNo === 1 && norm === 1) return { phenotype: 'Intermediate Metabolizer' };
  if (inc === 2) return { phenotype: 'Ultrarapid Metabolizer' };
  if (inc === 1 && norm === 1) return { phenotype: 'Rapid Metabolizer' };
  if (norm === 2) return { phenotype: 'Normal Metabolizer' };
  // 1 increased + 1 decreased/no-function: CPIC assigns Normal Metabolizer for *4/*6 and *4/*9
  if (inc === 1 && decOrNo === 1) return { phenotype: 'Normal Metabolizer' };
  return { uncertaintyReason: `Unresolved CYP2B6 diplotype "${trimmed}".` };
}

function classifyDpydDiplotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const compact = trimmed.toLowerCase().replace(/\s+/g, '');
  if (
    compact === 'negative' ||
    compact === 'normal' ||
    compact === 'wild-type' ||
    compact === 'wildtype' ||
    compact === 'novariantsdetected' ||
    compact === 'novariantdetected'
  ) {
    return { phenotype: 'Normal Metabolizer' };
  }
  const parts = compact.split('/');
  const asTable: Record<string, number> = {
    '*1': 1.0,
    '*4': 1.0,
    '*5': 1.0,
    '*6': 1.0,
    '*9a': 1.0,
    'normal': 1.0,
    'ref': 1.0,
    'reference': 1.0,
    'wild-type': 1.0,
    'wt': 1.0,
    'c.85t>c': 1.0,
    'c.496a>g': 1.0,
    'c.1601g>a': 1.0,
    'c.1627a>g': 1.0,
    'c.2194g>a': 1.0,
    'c.557a>g': 0.5,
    'c.2846a>t': 0.5,
    'hapb3': 0.5,
    'c.1129-5923c>g': 0.5,
    'c.1236g>a': 0.5,
    '*2a': 0.0,
    'c.1905+1g>a': 0.0,
    '*13': 0.0,
    'c.1679t>g': 0.0,
  };
  if (parts.length !== 2 || !parts.every((a) => a in asTable)) {
    return { uncertaintyReason: `Unsupported DPYD diplotype "${trimmed}" in verified CPIC DPYD table.` };
  }
  const as = asTable[parts[0]] + asTable[parts[1]];
  if (as >= 2.0) return { phenotype: 'Normal Metabolizer' };
  if (as >= 1.0) return { phenotype: 'Intermediate Metabolizer' };
  return { phenotype: 'Poor Metabolizer' };
}

function classifyTpmtOrNudt15Diplotype(gene: 'TPMT' | 'NUDT15', rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const parts = trimmed.toLowerCase().replace(/\s+/g, '').split('/');
  const normal = new Set(['*1']);
  const noFunc =
    gene === 'TPMT'
      ? new Set(['*2', '*3a', '*3b', '*3c', '*4'])
      : new Set(['*2', '*3']);
  if (parts.length !== 2 || !parts.every((a) => normal.has(a) || noFunc.has(a))) {
    return { uncertaintyReason: `Unsupported ${gene} diplotype "${trimmed}" in verified CPIC Thiopurine table.` };
  }
  const loss = parts.filter((a) => noFunc.has(a)).length;
  if (loss === 2) return { phenotype: 'Poor Metabolizer' };
  if (loss === 1) return { phenotype: 'Intermediate Metabolizer' };
  return { phenotype: 'Normal Metabolizer' };
}

function classifyVkorc1Genotype(rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  // Strip common OneOme / Quest prefixes like "VKORC1", "rs9923231", "c.-1639G>A", "-1639G>A", "g.-1639G>A", parentheses
  const compact = trimmed
    .toLowerCase()
    .replace(/\bvkorc1\b/g, '')
    .replace(/rs9923231/g, '')
    .replace(/(?:c\.|g\.)?-?1639(?:[acgt]>[acgt])?/g, '')
    .replace(/[():\s_-]+/g, '');
  if (compact === 'a/a' || compact === 'aa' || compact === 't/t' || compact === 'tt') {
    return { phenotype: 'High Sensitivity' };
  }
  if (compact === 'g/a' || compact === 'a/g' || compact === 'ga' || compact === 'ag' || compact === 'c/t' || compact === 't/c' || compact === 'ct' || compact === 'tc') {
    return { phenotype: 'Intermediate Sensitivity' };
  }
  if (compact === 'g/g' || compact === 'gg' || compact === 'c/c' || compact === 'cc') {
    return { phenotype: 'Normal Sensitivity' };
  }
  return { uncertaintyReason: `Unsupported VKORC1 genotype "${trimmed}".` };
}

function classifyOtherCypDiplotype(gene: string, rawGenotype: string): {
  phenotype?: CanonicalPhenotype;
  uncertaintyReason?: string;
} {
  const trimmed = rawGenotype.trim();
  const parts = trimmed.toLowerCase().replace(/\s+/g, '').split('/');
  if (parts.length !== 2) {
    return { uncertaintyReason: `Unsupported ${gene} genotype format "${trimmed}".` };
  }
  if (gene === 'CYP3A4') {
    const valid = new Set(['*1', '*1a', '*22']);
    if (!parts.every((a) => valid.has(a))) {
      return { uncertaintyReason: `Unsupported CYP3A4 diplotype "${trimmed}".` };
    }
    const reduced = parts.filter((a) => a === '*22').length;
    return { phenotype: reduced === 2 ? 'Poor Metabolizer' : reduced === 1 ? 'Intermediate Metabolizer' : 'Normal Metabolizer' };
  }
  if (gene === 'CYP3A5') {
    const normal = new Set(['*1']);
    const noFunc = new Set(['*3', '*6', '*7']);
    if (!parts.every((a) => normal.has(a) || noFunc.has(a))) {
      return { uncertaintyReason: `Unsupported CYP3A5 diplotype "${trimmed}".` };
    }
    const loss = parts.filter((a) => noFunc.has(a)).length;
    return { phenotype: loss === 2 ? 'Poor Metabolizer' : loss === 1 ? 'Intermediate Metabolizer' : 'Normal Metabolizer' };
  }
  if (gene === 'CYP1A2') {
    const valid = new Set(['*1', '*1a', '*1f']);
    if (!parts.every((a) => valid.has(a))) {
      return { uncertaintyReason: `Unsupported CYP1A2 diplotype "${trimmed}".` };
    }
    const inc = parts.filter((a) => a === '*1f').length;
    return { phenotype: inc >= 1 ? 'Rapid Metabolizer' : 'Normal Metabolizer' };
  }
  return { uncertaintyReason: `No verified allele translation table configured for gene "${gene}".` };
}

function classifyHlaObservation(
  rawPhenotype?: string | null,
  rawGenotype?: string | null
): {
  phenotype: CanonicalPhenotype;
  genotype: string;
  isActionableVariant: boolean;
  uncertaintyReason?: string;
} {
  const p = (rawPhenotype || '').toLowerCase().trim();
  const g = (rawGenotype || '').trim();
  const combined = `${p} ${g.toLowerCase()}`;

  const isNegative = /\b(?:negative|absent|non[\s-]?carrier|not\s+detected|0\s+copies)\b/.test(combined);
  const isPositive = /\b(?:positive|carrier|present|detected|heterozygous|homozygous)\b/.test(combined) ||
    (!isNegative && /\bhla-[ab]\*(?:15:02|57:01|31:01)\b/i.test(g) && !/negative|absent/i.test(p));

  if (isPositive && isNegative) {
    return {
      phenotype: 'Indeterminate / Conflicting',
      genotype: g,
      isActionableVariant: false,
      uncertaintyReason: 'Conflicting HLA positive/negative indicators in reported result.',
    };
  }
  if (isPositive) {
    return { phenotype: 'HLA Positive / Carrier', genotype: g, isActionableVariant: true };
  }
  if (isNegative) {
    return { phenotype: 'HLA Negative / Non-Carrier', genotype: g, isActionableVariant: false };
  }
  return {
    phenotype: 'Indeterminate / Conflicting',
    genotype: g,
    isActionableVariant: false,
    uncertaintyReason: `Unable to determine HLA carrier status from "${rawPhenotype || ''} ${g}".`,
  };
}

export function resolveCanonicalGenePhenotype(
  gene: string,
  rawPhenotype?: string | null,
  rawGenotype?: string | null
): {
  phenotype: CanonicalPhenotype;
  genotype: string;
  reportedGenotype?: string;
  reportedPhenotype?: string;
  alleleTableVersion?: string;
  uncertaintyReason?: string;
  isTested: boolean;
  isActionableVariant: boolean;
  geneRole: GeneFunctionalRole;
} {
  const cleanGene = (gene || '').toUpperCase().replace(/\s+/g, '');
  const geneRole = getGeneFunctionalRole(cleanGene);
  const genotypeMissing = isMissingValue(rawGenotype) || isBareGeneToken(rawGenotype, cleanGene);
  const phenotypeMissing = isMissingValue(rawPhenotype) || isBareGeneToken(rawPhenotype, cleanGene);

  if (genotypeMissing && phenotypeMissing) {
    return {
      phenotype: 'Not Tested',
      genotype: '',
      isTested: false,
      isActionableVariant: false,
      geneRole,
    };
  }

  const preservedGenotype = genotypeMissing ? '' : (rawGenotype || '').trim();
  const preservedPhenotype = phenotypeMissing ? undefined : (rawPhenotype || '').trim();

  // ---- 0. HLA Immune Hypersensitivity Markers (HLA-B*57:01, HLA-B*15:02, HLA-A*31:01) ----
  if (geneRole === 'hla_immune_risk') {
    const hla = classifyHlaObservation(rawPhenotype, rawGenotype);
    return {
      phenotype: hla.phenotype,
      genotype: preservedGenotype,
      reportedGenotype: preservedGenotype || undefined,
      reportedPhenotype: preservedPhenotype,
      alleleTableVersion: PGX_ALLELE_TABLE_METADATA.sources.HLA,
      uncertaintyReason: hla.uncertaintyReason,
      isTested: true,
      isActionableVariant: hla.isActionableVariant,
      geneRole,
    };
  }

  // ---- 1. CYP2C19: exact supported diplotypes only; no invented genotypes ----
  if (cleanGene === 'CYP2C19') {
    const g = preservedGenotype.toLowerCase().replace(/\s+/g, '');
    const reportedParsed = preservedPhenotype ? parseReportedEnzymePhenotypeDetailed(preservedPhenotype) : undefined;
    const reported = reportedParsed?.canonical;
    const alleles = g.split('/');
    const normalAlleles = new Set(['*1', '*11', '*13', '*15', '*28', '*38']);
    const decreasedAlleles = new Set(['*9', '*10']);
    const noFunction = new Set(['*2', '*3', '*4', '*4a', '*4b', '*5', '*6', '*7', '*8', '*35']);
    let inferred: CanonicalPhenotype | undefined;
    let uncertaintyReason: string | undefined;
    if (!genotypeMissing) {
      if (
        alleles.length === 2 &&
        alleles.every((a) => normalAlleles.has(a) || decreasedAlleles.has(a) || a === '*17' || noFunction.has(a))
      ) {
        const loss = alleles.filter((a) => noFunction.has(a)).length;
        const dec = alleles.filter((a) => decreasedAlleles.has(a)).length;
        const increased = alleles.filter((a) => a === '*17').length;
        inferred =
          loss === 2 || (loss === 1 && dec === 1) || dec === 2
            ? 'Poor Metabolizer'
            : loss === 1 || dec === 1
              ? 'Intermediate Metabolizer'
              : increased === 2
                ? 'Ultrarapid Metabolizer'
                : increased === 1
                  ? 'Rapid Metabolizer'
                  : 'Normal Metabolizer';
      } else {
        uncertaintyReason = `Unsupported or unrecognized CYP2C19 genotype "${preservedGenotype}" in verified CPIC/PharmVar allele table.`;
      }
    }

    const isCompatibleRange = Boolean(
      inferred && reportedParsed && reportedParsed.compatible.includes(inferred)
    );
    const hasConflict = Boolean(reported && inferred && !isCompatibleRange);

    if (hasConflict) {
      uncertaintyReason = `Reported CYP2C19 phenotype ("${preservedPhenotype}" -> ${reported}) conflicts with genotype "${preservedGenotype}" (${inferred}).`;
    } else if (!phenotypeMissing && !reported) {
      uncertaintyReason = `Unrecognized CYP2C19 reported phenotype "${preservedPhenotype}".`;
    }

    const phenotype: CanonicalPhenotype =
      (!genotypeMissing && !inferred) ||
      (!phenotypeMissing && !reported) ||
      hasConflict
        ? 'Indeterminate / Conflicting'
        : inferred || reported || 'Indeterminate / Conflicting';

    return {
      phenotype,
      genotype: preservedGenotype,
      reportedGenotype: preservedGenotype || undefined,
      reportedPhenotype: preservedPhenotype,
      alleleTableVersion: PGX_ALLELE_TABLE_METADATA.sources.CYP2C19,
      uncertaintyReason,
      isTested: true,
      isActionableVariant: phenotype !== 'Normal Metabolizer' && phenotype !== 'Indeterminate / Conflicting',
      geneRole,
    };
  }

  // ---- 2. Transporters: SLCO1B1 (OATP1B1) and ABCG2 (BCRP) ----
  if (geneRole === 'hepatic_uptake_transporter') {
    const isAbcg2 = cleanGene.includes('ABCG2');
    const reportedParsed = preservedPhenotype ? parseReportedTransporterPhenotypeDetailed(preservedPhenotype) : undefined;
    const reported = reportedParsed?.canonical;
    const genoRes = !genotypeMissing
      ? isAbcg2
        ? classifyAbcg2Diplotype(preservedGenotype)
        : classifySlco1b1Diplotype(preservedGenotype)
      : {};
    const inferred = genoRes.phenotype;
    let uncertaintyReason = genoRes.uncertaintyReason;

    const isCompatibleRange = Boolean(
      inferred && reportedParsed && reportedParsed.compatible.includes(inferred)
    );
    const hasConflict = Boolean(reported && inferred && !isCompatibleRange);

    if (hasConflict) {
      uncertaintyReason = `Reported ${cleanGene} phenotype ("${preservedPhenotype}" -> ${reported}) conflicts with genotype "${preservedGenotype}" (${inferred}).`;
    } else if (!phenotypeMissing && !reported) {
      uncertaintyReason = `Unrecognized ${cleanGene} reported phenotype "${preservedPhenotype}".`;
    }

    const phenotype: CanonicalPhenotype =
      (!genotypeMissing && !inferred) ||
      (!phenotypeMissing && !reported) ||
      hasConflict
        ? 'Indeterminate / Conflicting'
        : inferred || reported || 'Indeterminate / Conflicting';

    return {
      phenotype,
      genotype: preservedGenotype, // NEVER invent a diplotype!
      reportedGenotype: preservedGenotype || undefined,
      reportedPhenotype: preservedPhenotype,
      alleleTableVersion: isAbcg2
        ? PGX_ALLELE_TABLE_METADATA.sources.ABCG2
        : PGX_ALLELE_TABLE_METADATA.sources.SLCO1B1,
      uncertaintyReason,
      isTested: true,
      isActionableVariant: phenotype === 'Poor Function' || phenotype === 'Decreased Function',
      geneRole,
    };
  }

  // ---- 3. VKORC1 (Pharmacodynamic Target) ----
  if (geneRole === 'pharmacodynamic_target') {
    const reportedParsed = preservedPhenotype ? parseReportedVkorc1PhenotypeDetailed(preservedPhenotype) : undefined;
    const reported = reportedParsed?.canonical;
    const genoRes = !genotypeMissing ? classifyVkorc1Genotype(preservedGenotype) : {};
    const inferred = genoRes.phenotype;
    let uncertaintyReason = genoRes.uncertaintyReason;

    const isCompatibleRange = Boolean(
      inferred && reportedParsed && reportedParsed.compatible.includes(inferred)
    );
    const hasConflict = Boolean(reported && inferred && !isCompatibleRange);

    if (hasConflict) {
      uncertaintyReason = `Reported VKORC1 phenotype ("${preservedPhenotype}" -> ${reported}) conflicts with genotype "${preservedGenotype}" (${inferred}).`;
    } else if (!phenotypeMissing && !reported) {
      uncertaintyReason = `Unrecognized VKORC1 reported phenotype "${preservedPhenotype}".`;
    }

    const phenotype: CanonicalPhenotype =
      (!genotypeMissing && !inferred) ||
      (!phenotypeMissing && !reported) ||
      hasConflict
        ? 'Indeterminate / Conflicting'
        : inferred || reported || 'Indeterminate / Conflicting';

    return {
      phenotype,
      genotype: preservedGenotype, // NEVER invent A/A, G/A, or G/G!
      reportedGenotype: preservedGenotype || undefined,
      reportedPhenotype: preservedPhenotype,
      alleleTableVersion: PGX_ALLELE_TABLE_METADATA.sources.VKORC1,
      uncertaintyReason,
      isTested: true,
      isActionableVariant: phenotype === 'High Sensitivity' || phenotype === 'Intermediate Sensitivity',
      geneRole,
    };
  }

  // ---- 4. Metabolic Enzymes (CYP2D6, CYP2C9, CYP2B6, DPYD, TPMT, NUDT15, CYP3A4, CYP3A5, CYP1A2) ----
  const reportedParsed = preservedPhenotype ? parseReportedEnzymePhenotypeDetailed(preservedPhenotype) : undefined;
  const reported = reportedParsed?.canonical;
  let genoRes: { phenotype?: CanonicalPhenotype; uncertaintyReason?: string } = {};
  let alleleTableVersion: string = PGX_ALLELE_TABLE_METADATA.version;

  if (!genotypeMissing) {
    if (cleanGene === 'CYP2D6') {
      genoRes = classifyCyp2d6Diplotype(preservedGenotype);
      alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.CYP2D6;
    } else if (cleanGene === 'CYP2C9') {
      genoRes = classifyCyp2c9Diplotype(preservedGenotype);
      alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.CYP2C9;
    } else if (cleanGene === 'CYP2B6') {
      genoRes = classifyCyp2b6Diplotype(preservedGenotype);
      alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.CYP2B6;
    } else if (cleanGene === 'DPYD') {
      genoRes = classifyDpydDiplotype(preservedGenotype);
      alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.DPYD;
    } else if (cleanGene === 'TPMT' || cleanGene === 'NUDT15') {
      genoRes = classifyTpmtOrNudt15Diplotype(cleanGene, preservedGenotype);
      alleleTableVersion =
        cleanGene === 'TPMT'
          ? PGX_ALLELE_TABLE_METADATA.sources.TPMT
          : PGX_ALLELE_TABLE_METADATA.sources.NUDT15;
    } else {
      genoRes = classifyOtherCypDiplotype(cleanGene, preservedGenotype);
    }
  } else {
    if (cleanGene === 'CYP2D6') alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.CYP2D6;
    else if (cleanGene === 'CYP2C9') alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.CYP2C9;
    else if (cleanGene === 'CYP2B6') alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.CYP2B6;
    else if (cleanGene === 'DPYD') alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.DPYD;
    else if (cleanGene === 'TPMT') alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.TPMT;
    else if (cleanGene === 'NUDT15') alleleTableVersion = PGX_ALLELE_TABLE_METADATA.sources.NUDT15;
  }

  const inferred = genoRes.phenotype;
  let uncertaintyReason = genoRes.uncertaintyReason;

  const isCompatibleRange = Boolean(
    inferred && reportedParsed && reportedParsed.compatible.includes(inferred)
  );
  const hasConflict = Boolean(reported && inferred && !isCompatibleRange);

  if (hasConflict) {
    uncertaintyReason = `Reported ${cleanGene} phenotype ("${preservedPhenotype}" -> ${reported}) conflicts with diplotype "${preservedGenotype}" (${inferred}).`;
  } else if (!phenotypeMissing && !reported) {
    uncertaintyReason = `Unrecognized ${cleanGene} reported phenotype "${preservedPhenotype}".`;
  }

  const phenotype: CanonicalPhenotype =
    (!genotypeMissing && !inferred) ||
    (!phenotypeMissing && !reported) ||
    hasConflict
      ? 'Indeterminate / Conflicting'
      : inferred || reported || 'Indeterminate / Conflicting';

  return {
    phenotype,
    genotype: preservedGenotype, // NEVER invent a diplotype!
    reportedGenotype: preservedGenotype || undefined,
    reportedPhenotype: preservedPhenotype,
    alleleTableVersion,
    uncertaintyReason,
    isTested: true,
    isActionableVariant:
      phenotype !== 'Normal Metabolizer' &&
      phenotype !== 'Indeterminate / Conflicting' &&
      phenotype !== 'Not Tested',
    geneRole,
  };
}

export function resolveGeneStatusWithConflictDetection(
  gene: string,
  observations: GenePhenotypeObservation[]
): ResolvedGeneStatus {
  const cleanGene = (gene || '').toUpperCase().replace(/\s+/g, '');
  const geneRole = getGeneFunctionalRole(cleanGene);

  const validObs: {
    phenotype: CanonicalPhenotype;
    genotype: string;
    reportedPhenotype?: string;
    reportedGenotype?: string;
    alleleTableVersion?: string;
    uncertaintyReason?: string;
    source: string;
    isActionable: boolean;
  }[] = [];

  for (const obs of observations) {
    const resolved = resolveCanonicalGenePhenotype(cleanGene, obs.reportedPhenotype, obs.reportedGenotype);
    if (!resolved.isTested) continue;
    validObs.push({
      phenotype: resolved.phenotype,
      genotype: resolved.genotype,
      reportedPhenotype: resolved.reportedPhenotype,
      reportedGenotype: resolved.reportedGenotype,
      alleleTableVersion: resolved.alleleTableVersion,
      uncertaintyReason: resolved.uncertaintyReason,
      source: (obs.source || 'Uploaded Genetic Report').trim(),
      isActionable: resolved.isActionableVariant,
    });
  }

  if (validObs.length === 0) {
    return {
      gene: cleanGene,
      geneRole,
      phenotype: 'Not Tested',
      genotype: '',
      isTested: false,
      isActionableVariant: false,
      hasConflict: false,
      observations: [],
      source: 'Not Tested',
    };
  }

  const distinctPhenotypes = new Set(validObs.map((o) => o.phenotype));
  const distinctNonEmptyGenotypes = new Set(
    validObs.map((o) => o.genotype.toLowerCase().replace(/\s+/g, '')).filter(Boolean)
  );
  const hasIndeterminate = distinctPhenotypes.has('Indeterminate / Conflicting');

  if (distinctPhenotypes.size > 1 || hasIndeterminate) {
    const summaryParts = validObs.map(
      (o) =>
        `${o.source}: ${o.phenotype}${o.genotype ? ` (${o.genotype})` : ''}${o.uncertaintyReason ? ` [${o.uncertaintyReason}]` : ''}`
    );
    const firstReason = validObs.find((o) => o.uncertaintyReason)?.uncertaintyReason;
    return {
      gene: cleanGene,
      geneRole,
      phenotype: 'Indeterminate / Conflicting',
      genotype: Array.from(new Set(validObs.map((o) => o.genotype).filter(Boolean))).join(' vs. '),
      reportedGenotype: validObs.map((o) => o.reportedGenotype).filter(Boolean).join(' vs. ') || undefined,
      reportedPhenotype: validObs.map((o) => o.reportedPhenotype).filter(Boolean).join(' vs. ') || undefined,
      alleleTableVersion: validObs[0]?.alleleTableVersion,
      isTested: true,
      isActionableVariant: false,
      hasConflict: true,
      uncertaintyReason: firstReason,
      conflictSummary:
        firstReason ||
        `Unresolved or conflicting ${cleanGene} results detected (${summaryParts.join(' vs. ')}). Clinical laboratory verification is required before acting on ${cleanGene} dosing guidance.`,
      observations: validObs.map(({ phenotype, genotype, reportedPhenotype, reportedGenotype, source }) => ({
        phenotype,
        genotype,
        reportedPhenotype,
        reportedGenotype,
        source,
      })),
      source: hasIndeterminate && validObs.length === 1 ? validObs[0].source : 'Conflicting Laboratory Reports',
    };
  }

  const primary = validObs[0];
  const mergedGenotype = primary.genotype || validObs.find((o) => o.genotype)?.genotype || '';
  return {
    gene: cleanGene,
    geneRole,
    phenotype: primary.phenotype,
    genotype: mergedGenotype,
    reportedGenotype: primary.reportedGenotype || validObs.find((o) => o.reportedGenotype)?.reportedGenotype,
    reportedPhenotype: primary.reportedPhenotype || validObs.find((o) => o.reportedPhenotype)?.reportedPhenotype,
    alleleTableVersion: primary.alleleTableVersion,
    isTested: true,
    isActionableVariant: primary.isActionable,
    hasConflict: false,
    conflictSummary:
      distinctNonEmptyGenotypes.size > 1
        ? `Multiple diplotype strings (${Array.from(distinctNonEmptyGenotypes).join(', ')}) resolved to ${primary.phenotype}.`
        : undefined,
    observations: validObs.map(({ phenotype, genotype, reportedPhenotype, reportedGenotype, source }) => ({
      phenotype,
      genotype,
      reportedPhenotype,
      reportedGenotype,
      source,
    })),
    source: primary.source,
  };
}

export function resolvePatientGeneStatuses(
  observations: GenePhenotypeObservation[]
): Record<string, ResolvedGeneStatus> {
  const grouped = new Map<string, GenePhenotypeObservation[]>();
  for (const gene of MONITORED_PHARMACOGENES) {
    grouped.set(gene, []);
  }
  for (const obs of observations || []) {
    const cleanGene = (obs.gene || '').toUpperCase().replace(/\s+/g, '');
    if (!cleanGene) continue;
    const list = grouped.get(cleanGene) ?? [];
    list.push({ ...obs, gene: cleanGene });
    grouped.set(cleanGene, list);
  }
  const result: Record<string, ResolvedGeneStatus> = {};
  for (const [gene, list] of grouped.entries()) {
    result[gene] = resolveGeneStatusWithConflictDetection(gene, list);
  }
  return result;
}

export function getPharmacogeneForMedication(
  medicationName: string,
  genericName?: string
): {
  genericKey: string;
  primaryGene: string;
  secondaryGenes?: string[];
  drugRole: DrugPharmacologyRole;
  guidelineCitation: string;
  guidelineVersion: string;
  guidelineUrl: string;
  fdaLabelReference: string;
} | null {
  const genericKey = normalizeDrugGenericKey(medicationName, genericName);

  switch (genericKey) {
    case 'escitalopram':
      return {
        genericKey,
        primaryGene: 'CYP2C19',
        drugRole: 'active_parent_drug',
        guidelineCitation:
          'CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants (Bousman et al., Clin Pharmacol Ther. 2023;114(1):51-68)',
        guidelineVersion: 'CPIC 2023 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
        fdaLabelReference:
          'FDA Lexapro (escitalopram) Prescribing Information — Clinical Pharmacology (Section 12.3/12.5) & FDA Table of Pharmacogenetic Associations',
      };
    case 'citalopram':
      return {
        genericKey,
        primaryGene: 'CYP2C19',
        drugRole: 'active_parent_drug',
        guidelineCitation:
          'CPIC Guideline for Serotonin Reuptake Inhibitor Antidepressants (Bousman et al., Clin Pharmacol Ther. 2023;114(1):51-68)',
        guidelineVersion: 'CPIC 2023 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
        fdaLabelReference:
          'FDA Celexa (citalopram) Prescribing Information — Dosage & Administration (max 20 mg/day in CYP2C19 poor metabolizers)',
      };
    case 'sertraline':
      return {
        genericKey,
        primaryGene: 'CYP2C19',
        drugRole: 'active_parent_drug',
        guidelineCitation:
          'CPIC Guideline for Serotonin Reuptake Inhibitor Antidepressants (Bousman et al., Clin Pharmacol Ther. 2023;114(1):51-68)',
        guidelineVersion: 'CPIC 2023 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
        fdaLabelReference: 'FDA Zoloft (sertraline) Prescribing Information & FDA Table of Pharmacogenetic Associations',
      };
    case 'clopidogrel':
      return {
        genericKey,
        primaryGene: 'CYP2C19',
        drugRole: 'prodrug',
        guidelineCitation:
          'CPIC Guideline for CYP2C19 Genotype and Clopidogrel Therapy: 2022 Update (Lee et al., Clin Pharmacol Ther. 2022;112(5):959-967)',
        guidelineVersion: 'CPIC 2022 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-clopidogrel-and-cyp2c19/',
        fdaLabelReference:
          'FDA Plavix (clopidogrel) Prescribing Information — Boxed Warning (Diminished Antiplatelet Effect in CYP2C19 Poor Metabolizers)',
      };
    case 'codeine':
      return {
        genericKey,
        primaryGene: 'CYP2D6',
        drugRole: 'prodrug',
        guidelineCitation:
          'CPIC Guideline for CYP2D6, OPRM1, and COMT Genotypes and Select Opioid Therapy (Crews et al., Clin Pharmacol Ther. 2021;110(4):888-896)',
        guidelineVersion: 'CPIC 2021 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-codeine-and-cyp2d6/',
        fdaLabelReference:
          'FDA Codeine Sulfate Prescribing Information — Boxed Warning & Warnings/Precautions (Ultra-Rapid Metabolism of Codeine and Other Risk Factors for Life-Threatening Respiratory Depression)',
      };
    case 'tramadol':
      return {
        genericKey,
        primaryGene: 'CYP2D6',
        drugRole: 'prodrug',
        guidelineCitation:
          'CPIC Guideline for CYP2D6, OPRM1, and COMT Genotypes and Select Opioid Therapy (Crews et al., Clin Pharmacol Ther. 2021;110(4):888-896)',
        guidelineVersion: 'CPIC 2021 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-codeine-and-cyp2d6/',
        fdaLabelReference:
          'FDA Ultram (tramadol) Prescribing Information — Boxed Warning (Ultra-Rapid Metabolism of Tramadol via CYP2D6)',
      };
    case 'simvastatin':
      return {
        genericKey,
        primaryGene: 'SLCO1B1',
        drugRole: 'transporter_substrate',
        guidelineCitation:
          'CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 and Statin-Associated Musculoskeletal Symptoms (Cooper-DeHoff et al., Clin Pharmacol Ther. 2022;111(5):1007-1021)',
        guidelineVersion: 'CPIC 2022 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-statins/',
        fdaLabelReference:
          'FDA Zocor (simvastatin) Prescribing Information — Warnings and Precautions (Myopathy and Rhabdomyolysis) & FDA Table of Pharmacogenetic Associations',
      };
    case 'atorvastatin':
      return {
        genericKey,
        primaryGene: 'SLCO1B1',
        drugRole: 'transporter_substrate',
        guidelineCitation:
          'CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 and Statin-Associated Musculoskeletal Symptoms (Cooper-DeHoff et al., Clin Pharmacol Ther. 2022;111(5):1007-1021)',
        guidelineVersion: 'CPIC 2022 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-statins/',
        fdaLabelReference: 'FDA Lipitor (atorvastatin) Prescribing Information & CPIC 2022 Statin Guidelines',
      };
    case 'rosuvastatin':
      return {
        genericKey,
        primaryGene: 'ABCG2',
        secondaryGenes: ['SLCO1B1'],
        drugRole: 'transporter_substrate',
        guidelineCitation:
          'CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 and Statin-Associated Musculoskeletal Symptoms (Cooper-DeHoff et al., Clin Pharmacol Ther. 2022;111(5):1007-1021)',
        guidelineVersion: 'CPIC 2022 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-statins/',
        fdaLabelReference: 'FDA Crestor (rosuvastatin) Prescribing Information & CPIC 2022 Statin Guideline',
      };
    case 'warfarin':
      return {
        genericKey,
        primaryGene: 'CYP2C9',
        secondaryGenes: ['VKORC1'],
        drugRole: 'active_parent_drug',
        guidelineCitation:
          'CPIC Guideline for Pharmacogenetics-Guided Warfarin Dosing: 2017 Update (Johnson et al., Clin Pharmacol Ther. 2017;102(3):397-404)',
        guidelineVersion: 'CPIC 2017 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-warfarin-and-cyp2c9-and-vkorc1/',
        fdaLabelReference:
          'FDA Coumadin (warfarin) Prescribing Information — Dosage and Administration (Pharmacogenomics Dosing Table)',
      };
    case 'paroxetine':
    case 'fluoxetine':
    case 'venlafaxine':
    case 'atomoxetine':
    case 'nortriptyline':
    case 'haloperidol':
      return {
        genericKey,
        primaryGene: 'CYP2D6',
        drugRole: genericKey === 'venlafaxine' || genericKey === 'fluoxetine' ? 'active_parent_with_active_metabolite' : 'active_parent_drug',
        guidelineCitation:
          genericKey === 'atomoxetine'
            ? 'CPIC Guideline for CYP2D6 and Atomoxetine Therapy (Brown et al., Clin Pharmacol Ther. 2019;106(1):94-102)'
            : genericKey === 'nortriptyline'
              ? 'CPIC Guideline for CYP2D6 and CYP2C19 Genotypes and Dosing of Tricyclic Antidepressants (Hicks et al., Clin Pharmacol Ther. 2017;102(1):37-44)'
              : 'CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants (Bousman et al., Clin Pharmacol Ther. 2023;114(1):51-68)',
        guidelineVersion: genericKey === 'atomoxetine' ? 'CPIC 2019' : genericKey === 'nortriptyline' ? 'CPIC 2016 Update' : 'CPIC 2023 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
        fdaLabelReference: 'FDA Prescribing Information & FDA Table of Pharmacogenetic Associations',
      };
    case 'bupropion':
      return {
        genericKey,
        primaryGene: 'CYP2B6',
        drugRole: 'active_parent_with_active_metabolite',
        guidelineCitation:
          'PharmGKB/ClinPGx Clinical Annotation for CYP2B6 and Bupropion (PA448687; PK association only — no CPIC prescribing guideline)',
        guidelineVersion: 'PharmGKB/ClinPGx PK Association (No CPIC Guideline)',
        guidelineUrl: 'https://www.clinpgx.org/',
        fdaLabelReference:
          'FDA Wellbutrin (bupropion) Prescribing Information — Clinical Pharmacology (CYP2B6 metabolism to active hydroxybupropion) & Section 7 Drug Interactions (Strong CYP2D6 Inhibition)',
      };
    case 'capecitabine':
    case 'fluorouracil':
      return {
        genericKey,
        primaryGene: 'DPYD',
        drugRole: genericKey === 'capecitabine' ? 'prodrug' : 'active_parent_drug',
        guidelineCitation:
          'CPIC Guideline for Fluoropyrimidines and DPYD (Amstutz et al., Clin Pharmacol Ther. 2018;103(2):210-216; 2020 Update)',
        guidelineVersion: 'CPIC 2018/2020 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-fluoropyrimidines-and-dpyd/',
        fdaLabelReference: 'FDA Xeloda / Fluorouracil Prescribing Information — Warnings and Precautions (DPD Deficiency)',
      };
    case 'azathioprine':
    case 'mercaptopurine':
      return {
        genericKey,
        primaryGene: 'TPMT',
        secondaryGenes: ['NUDT15'],
        drugRole: 'prodrug',
        guidelineCitation:
          'CPIC Guideline for Thiopurines and TPMT and NUDT15 (Relling et al., Clin Pharmacol Ther. 2019;105(5):1095-1105)',
        guidelineVersion: 'CPIC 2018 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-thiopurines-and-tpmt/',
        fdaLabelReference:
          'FDA Imuran (azathioprine) / Purinethol (mercaptopurine) Prescribing Information — Warnings and Precautions',
      };
    case 'abacavir':
      return {
        genericKey,
        primaryGene: 'HLA-B',
        drugRole: 'immune_hypersensitivity',
        guidelineCitation:
          'CPIC Guideline for HLA-B Genotype and Abacavir Dosing: 2014 Update (Martin et al., Clin Pharmacol Ther. 2014;95(5):499-500)',
        guidelineVersion: 'CPIC 2014 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-abacavir-and-hla-b/',
        fdaLabelReference:
          'FDA Ziagen (abacavir) Prescribing Information — Boxed Warning & Section 4 Contraindications (HLA-B*57:01 Hypersensitivity)',
      };
    case 'carbamazepine':
      return {
        genericKey,
        primaryGene: 'HLA-B',
        secondaryGenes: ['HLA-A'],
        drugRole: 'immune_hypersensitivity',
        guidelineCitation:
          'CPIC Guideline for HLA Genotype and Use of Carbamazepine and Oxcarbazepine: 2017 Update (Phillips et al., Clin Pharmacol Ther. 2018;103(4):574-581)',
        guidelineVersion: 'CPIC 2017 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-carbamazepine-and-hla-b/',
        fdaLabelReference:
          'FDA Tegretol (carbamazepine) Prescribing Information — Boxed Warning (HLA-B*15:02 Serious Dermatologic Reactions SJS/TEN)',
      };
    default:
      return null;
  }
}

function buildClinicalContextNotes(
  genericKey: string,
  clinicalContext?: ClinicalContextVariables
): string[] {
  if (!clinicalContext) return [];
  const notes: string[] = [];
  const doseText = (clinicalContext.dose || '').trim();
  const mgMatch = doseText.match(/(\d+(?:\.\d+)?)\s*mg/i);
  const doseMg = mgMatch ? parseFloat(mgMatch[1]) : null;

  if (clinicalContext.medicationStatus === 'historical') {
    notes.push('Documented as a historical / prior medication rather than active therapy — confirm current status before clinical action.');
  }
  if (genericKey === 'simvastatin' && doseMg !== null && doseMg >= 80) {
    notes.push(`Confirmed dose (${doseText}) triggers the FDA Zocor Dosage Restriction against initiating 80 mg/day due to elevated myopathy/rhabdomyolysis risk (not an FDA Boxed Warning).`);
  } else if (genericKey === 'simvastatin' && doseMg !== null && doseMg > 20) {
    notes.push(`Confirmed dose (${doseText}) exceeds 20 mg/day; review SLCO1B1 transporter guidance and CYP3A4 inhibitors.`);
  }
  if (genericKey === 'citalopram' && ((doseMg !== null && doseMg > 20) || (clinicalContext.patientAge !== undefined && clinicalContext.patientAge > 60))) {
    notes.push('FDA Celexa labeling restricts maximum citalopram dose to 20 mg/day in patients >60 years old, hepatic impairment, or CYP2C19 poor metabolizers due to QTc prolongation.');
  }
  if (clinicalContext.hepaticImpairment) {
    notes.push('Confirmed hepatic impairment may further alter hepatic drug clearance independently of inherited genotype.');
  }
  if (clinicalContext.renalImpairment) {
    notes.push('Confirmed renal impairment requires renal dosing verification independently of CYP/transporter genotype.');
  }
  if (clinicalContext.allergies && clinicalContext.allergies.toLowerCase().includes(genericKey)) {
    notes.push(`Patient allergy record mentions "${genericKey}" — verify documented allergy or hypersensitivity history immediately.`);
  }
  if (clinicalContext.priorAdverseReactions && clinicalContext.priorAdverseReactions.toLowerCase().includes(genericKey)) {
    notes.push(`Prior adverse reaction documented in clinical record involving ${genericKey} — evaluate tolerability history with prescriber.`);
  }
  return notes;
}

export const INDEPENDENT_CLINICAL_RESEARCH_CITATIONS: Record<string, ClinicalResearchCitation[]> = {
  escitalopram: [
    {
      citation: 'Jukic MM, Haslemo T, Molden E, Ingelman-Sundberg M. Impact of CYP2C19 Genotype on Escitalopram Exposure and Therapeutic Failure: A Retrospective Study Based on 2,087 Patients. Am J Psychiatry. 2018;175(5):463-470.',
      studyType: 'Retrospective Clinical Pharmacokinetic Cohort (n = 2,087)',
      keyFinding:
        'CYP2C19 intermediate metabolizers (including *1/*2 and *1/*3) demonstrated ~1.6-fold higher dose-adjusted escitalopram serum concentrations, and CYP2C19 poor metabolizers ~3.3-fold higher concentrations, compared with normal metabolizers, with elevated treatment-switching rates in extreme metabolizer groups.',
      limitations:
        'Retrospective therapeutic drug monitoring cohort; reflects population-level exposure shifts and switching rates rather than an individual patient risk probability or formal contraindication.',
      pmidOrDoi: 'PMID: 29325448',
    },
    {
      citation: 'Milosavljevic F, Bukvic N, Pavlovic Z, et al. Association of CYP2C19 and CYP2D6 Poor and Intermediate Metabolizer Status With Antidepressant and Antipsychotic Exposure: A Systematic Review and Meta-Analysis. JAMA Psychiatry. 2021;78(3):270-280.',
      studyType: 'Systematic Review & Pharmacokinetic Meta-Analysis (94 studies)',
      keyFinding:
        'Confirmed statistically significant increases in escitalopram systemic exposure across both CYP2C19 poor and intermediate metabolizer cohorts compared with normal metabolizers.',
      limitations:
        'Meta-analysis quantifies steady-state pharmacokinetic exposure ratios; individual clinical tolerability also depends on dose, age, concomitant CYP inhibitors, hepatic function, and prior adverse reaction history.',
      pmidOrDoi: 'PMID: 33237321',
    },
    {
      citation: 'Bousman CA, Stevenson JM, Ramsey LB, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants. Clin Pharmacol Ther. 2023;114(1):51-68.',
      studyType: 'Peer-Reviewed Clinical Practice Guideline (CPIC 2023)',
      keyFinding:
        'Provides Moderate-strength dosing caution for CYP2C19 intermediate metabolizers (slower titration / lower maintenance dose) and Strong-strength dosing reduction or alternative SSRI recommendation for poor and ultrarapid metabolizers.',
      limitations:
        'Recommendations apply only when genotype is confirmed by a validated clinical assay and must be integrated with prescriber clinical judgment.',
      pmidOrDoi: 'PMID: 37032427',
    },
  ],
  citalopram: [
    {
      citation: 'Bousman CA, Stevenson JM, Ramsey LB, et al. CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants. Clin Pharmacol Ther. 2023;114(1):51-68.',
      studyType: 'Peer-Reviewed Clinical Practice Guideline (CPIC 2023)',
      keyFinding:
        'CYP2C19 poor metabolism raises citalopram plasma exposure and QTc prolongation susceptibility; FDA labeling caps citalopram at 20 mg/day in CYP2C19 poor metabolizers.',
      limitations:
        'Does not predict individual arrhythmia risk; ECG and electrolyte assessment depend on patient-specific cardiac risk factors.',
      pmidOrDoi: 'PMID: 37032427',
    },
  ],
  clopidogrel: [
    {
      citation: 'Mega JL, Close SL, Wiviott SD, et al. Cytochrome P-450 Polymorphisms and Response to Clopidogrel. N Engl J Med. 2009;360(4):354-362.',
      studyType: 'Genetic Substudy of Randomized Clinical Trial (TRITON-TIMI 38)',
      keyFinding:
        'Carriers of a reduced-function CYP2C19 allele (*2, *3) had ~32.4% lower plasma exposure to the active clopidogrel thiol metabolite and higher rates of major adverse cardiovascular events after ACS/PCI.',
      limitations:
        'Evidence is strongest in acute coronary syndrome and PCI populations; applicability in lower-risk non-PCI indications is less definitive.',
      pmidOrDoi: 'PMID: 19106084',
    },
  ],
  simvastatin: [
    {
      citation: 'SEARCH Collaborative Group, Link E, Parish S, et al. SLCO1B1 Variants and Statin-Induced Myopathy — A Genomewide Study. N Engl J Med. 2008;359(8):789-799.',
      studyType: 'Genome-Wide Association & Replication Study (SEARCH / HPS)',
      keyFinding:
        'The SLCO1B1 c.521T>C (*5/*15) decreased-function variant strongly increases systemic simvastatin acid concentrations and statin-associated myopathy risk, particularly at higher doses (40–80 mg/day).',
      limitations:
        'Original odds ratios were derived largely in high-dose (80 mg/day) simvastatin cohorts; absolute myopathy risk at <=20 mg/day is substantially lower and modulated by age, renal function, and CYP3A4 inhibitors.',
      pmidOrDoi: 'PMID: 18650507',
    },
  ],
  warfarin: [
    {
      citation: 'International Warfarin Pharmacogenetics Consortium (IWPC). Estimation of the Warfarin Dose with Clinical and Pharmacogenetic Data. N Engl J Med. 2009;360(8):753-764.',
      studyType: 'International Multi-Cohort Algorithm Derivation & Validation (n = 5,052)',
      keyFinding:
        'Combining CYP2C9 and VKORC1 genotypes with clinical variables improves prediction of stable warfarin maintenance dose, especially at the low and high dose extremes.',
      limitations:
        'Genotype-guided dosing complements—and never replaces—serial INR monitoring and dietary/drug interaction review.',
      pmidOrDoi: 'PMID: 19228618',
    },
  ],
  codeine: [
    {
      citation: 'Crews KR, Monte AA, Huddart R, et al. CPIC Guideline for CYP2D6, OPRM1, and COMT Genotypes and Select Opioid Therapy. Clin Pharmacol Ther. 2021;110(4):888-896.',
      studyType: 'Peer-Reviewed Clinical Practice Guideline (CPIC 2021)',
      keyFinding:
        'CYP2D6 ultrarapid metabolizers experience accelerated O-demethylation of codeine to morphine with documented life-threatening respiratory depression; poor metabolizers experience minimal morphine formation and reduced analgesia.',
      limitations:
        'CYP2D6 copy-number variations require phased clinical testing; unphased duplication calls must be treated as indeterminate.',
      pmidOrDoi: 'PMID: 33387367',
    },
  ],
  fluoxetine: [
    {
      citation: 'Bousman CA, Stevenson JM, Ramsey LB, et al. CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants. Clin Pharmacol Ther. 2023;114(1):51-68.',
      studyType: 'Peer-Reviewed Clinical Practice Guideline (CPIC 2023 · Level C)',
      keyFinding:
        'Although CYP2D6 alters parent fluoxetine clearance, the active metabolite norfluoxetine maintains pharmacologic activity and long half-life; CPIC assigns Level C (no genotype-based dosing recommendation).',
      limitations:
        'Lack of a CPIC dosing rule does not exclude clinical drug-drug interactions (fluoxetine is a strong CYP2D6 inhibitor) or non-genetic adverse effects.',
      pmidOrDoi: 'PMID: 37032427',
    },
  ],
  bupropion: [
    {
      citation: 'Benowitz NL, Zhu AZ, Tyndale RF, Dempsey D, Jacob P 3rd. Influence of CYP2B6 Genetic Variants on Plasma and Urine Concentrations of Bupropion and Metabolites at Steady State. Pharmacogenet Genomics. 2013;23(3):135-141.',
      studyType: 'Clinical Steady-State Pharmacokinetic Study',
      keyFinding:
        'Reduced-function CYP2B6 alleles (*6) decrease conversion of bupropion to hydroxybupropion at steady state, altering parent-to-metabolite ratios.',
      limitations:
        'Pharmacokinetic association only; neither CPIC nor FDA labeling currently establishes a genotype-guided bupropion dosing or avoidance recommendation.',
      pmidOrDoi: 'PMID: 23318508',
    },
  ],
};

export function getIndependentClinicalResearchCitations(genericKey: string): ClinicalResearchCitation[] {
  const key = (genericKey || '').toLowerCase().trim();
  return INDEPENDENT_CLINICAL_RESEARCH_CITATIONS[key] ? [...INDEPENDENT_CLINICAL_RESEARCH_CITATIONS[key]] : [];
}

export function evaluateDrugSpecificPgx(
  medicationName: string,
  genericName: string | undefined,
  geneStatuses: Record<string, ResolvedGeneStatus>,
  clinicalContext?: ClinicalContextVariables
): ClinicalPgxEvaluation | null {
  const target = getPharmacogeneForMedication(medicationName, genericName);
  if (!target) return null;

  const {
    genericKey,
    primaryGene,
    secondaryGenes = [],
    drugRole,
    guidelineCitation,
    guidelineVersion,
    guidelineUrl,
    fdaLabelReference,
  } = target;
  const geneRole = getGeneFunctionalRole(primaryGene);
  const status = geneStatuses[primaryGene];
  const contextNotes = buildClinicalContextNotes(genericKey, clinicalContext);
  const drugResearchCitations = getIndependentClinicalResearchCitations(genericKey);
  const withContext = (ev: ClinicalPgxEvaluation): ClinicalPgxEvaluation => ({
    ...ev,
    clinicalContextNotes: contextNotes.length > 0 ? contextNotes : ev.clinicalContextNotes,
    independentResearchCitations:
      ev.independentResearchCitations && ev.independentResearchCitations.length > 0
        ? ev.independentResearchCitations
        : drugResearchCitations.length > 0
          ? drugResearchCitations
          : undefined,
    limitations:
      ev.limitations ||
      'Genotype-based screening covers specific curated alleles only; unassayed rare variants, organ function, co-medications, and adherence also govern clinical response. Population pharmacokinetic ratios do not predict individual adverse-event probabilities.',
  });

  // Collect secondary gene statuses when multi-gene guidance applies
  const secondaryStatusList = secondaryGenes
    .map((sg) => geneStatuses[sg])
    .filter((s): s is ResolvedGeneStatus => Boolean(s));

  // If ANY required gene (primary or secondary) has conflicting/indeterminate results, withhold automated actionable guidance
  const conflictedSecondary = secondaryStatusList.find(
    (s) => s.hasConflict || s.phenotype === 'Indeterminate / Conflicting'
  );

  // Special multi-gene check: if primary is untested, check whether an actionable secondary gene IS tested (e.g., VKORC1 tested for warfarin, NUDT15 tested for azathioprine, SLCO1B1 tested for rosuvastatin, HLA-A*31:01 tested for carbamazepine)
  const testedSecondary = secondaryStatusList.filter(
    (s) => s.isTested && s.phenotype !== 'Not Tested' && !s.hasConflict && s.phenotype !== 'Indeterminate / Conflicting'
  );

  // 1. Untested primary gene (when no tested secondary gene provides authoritative guidance)
  if ((!status || !status.isTested || status.phenotype === 'Not Tested') && testedSecondary.length === 0) {
    if (conflictedSecondary) {
      return withContext({
        medicationName,
        genericKey,
        gene: conflictedSecondary.gene,
        geneRole: conflictedSecondary.geneRole,
        drugRole,
        phenotype: 'Indeterminate / Conflicting',
        genotype: conflictedSecondary.genotype,
        isTested: true,
        hasConflict: true,
        isActionable: false,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'conflicting_results',
        pharmacokineticDirection: 'unknown_or_conflicting',
        badgeLabel: `Conflicting ${conflictedSecondary.gene} Results`,
        headline: `Conflicting or indeterminate ${conflictedSecondary.gene} laboratory results prevent automated guidance for ${medicationName}.`,
        mechanismSummary: conflictedSecondary.conflictSummary || `Inconsistent or unsupported ${conflictedSecondary.gene} results.`,
        clinicalImplications: 'Automated dosing or avoidance recommendations are withheld until laboratory confirmation.',
        prescribingGuidance: 'Verify the original clinical pharmacogenomics lab report with your physician or pharmacist.',
        patientQuestion: `My uploaded records list conflicting or indeterminate ${conflictedSecondary.gene} results — how should we verify this before adjusting ${medicationName}?`,
        cpicLevel: 'Verification Required (Indeterminate / Conflicting Data)',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        conflictDetails: conflictedSecondary.conflictSummary,
        evidenceCategory: 'untested_or_conflicting',
      });
    }
    return withContext({
      medicationName,
      genericKey,
      gene: primaryGene,
      geneRole,
      drugRole,
      phenotype: 'Not Tested',
      genotype: '',
      isTested: false,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'untested',
      pharmacokineticDirection: 'unknown_or_conflicting',
      badgeLabel: `${primaryGene} Not Tested`,
      headline: `${primaryGene} genetic status has not been documented for ${medicationName}.`,
      mechanismSummary:
        geneRole === 'hepatic_uptake_transporter'
          ? `${medicationName} relies on the ${primaryGene} transporter, which is not yet tested in the uploaded records.`
          : genericKey === 'fluoxetine'
            ? 'CYP2D6 status is not documented. CPIC 2023 does not recommend genotype-based fluoxetine dosing.'
            : genericKey === 'bupropion'
              ? 'CYP2B6 status is not documented. No CPIC genotype-based prescribing recommendation exists for bupropion.'
              : `${medicationName} has established CPIC/FDA pharmacogenomic guidance for ${primaryGene}${secondaryGenes.length ? ` (and ${secondaryGenes.join(', ')})` : ''}, which is not yet tested in the uploaded records.`,
      clinicalImplications:
        'Without a verified genetic test result for this gene, pharmacogenomic dose adjustments cannot be determined. Untested genes are never assumed to be normal.',
      prescribingGuidance: `Consider discussing whether clinical ${primaryGene} genotyping is appropriate with your prescriber or pharmacist.`,
      patientQuestion: `Would a clinical ${primaryGene} pharmacogenomic test help inform my ${medicationName} therapy?`,
      cpicLevel:
        genericKey === 'fluoxetine'
          ? 'CPIC Level C · No Recommendation'
          : genericKey === 'bupropion'
            ? 'PharmGKB PK Association Only (No CPIC Guideline)'
            : 'CPIC Level A (Gene Not Tested)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      evidenceCategory: 'untested_or_conflicting',
    });
  }

  // 2. Conflicting or indeterminate primary or secondary gene results
  if (
    (status && (status.hasConflict || status.phenotype === 'Indeterminate / Conflicting')) ||
    conflictedSecondary
  ) {
    const conflictSource =
      status && (status.hasConflict || status.phenotype === 'Indeterminate / Conflicting')
        ? status
        : conflictedSecondary!;
    return withContext({
      medicationName,
      genericKey,
      gene: conflictSource.gene,
      geneRole: conflictSource.geneRole,
      drugRole,
      phenotype: 'Indeterminate / Conflicting',
      genotype: conflictSource.genotype,
      isTested: true,
      hasConflict: true,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'conflicting_results',
      pharmacokineticDirection: 'unknown_or_conflicting',
      badgeLabel: `Indeterminate / Conflicting ${conflictSource.gene} Results`,
      headline: `Indeterminate or conflicting ${conflictSource.gene} laboratory results prevent automated pharmacogenomic dosing guidance for ${medicationName}.`,
      mechanismSummary:
        conflictSource.conflictSummary ||
        `Uploaded records report inconsistent, unsupported, or ambiguous ${conflictSource.gene} results (${conflictSource.genotype}).`,
      clinicalImplications:
        'Because the genetic result is conflicting, unverified, or has unresolved allele/copy-number ambiguity, automated dosing or avoidance recommendations are withheld until the authoritative CLIA/CAP laboratory report is confirmed.',
      prescribingGuidance:
        'Verify the original clinical pharmacogenomics lab report with your physician or pharmacist before making any medication or dose changes.',
      patientQuestion: `My uploaded records list conflicting or indeterminate ${conflictSource.gene} results — which clinical lab result should guide my ${medicationName} prescription?`,
      cpicLevel: 'Verification Required (Indeterminate / Conflicting Data)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      conflictDetails: conflictSource.conflictSummary,
      evidenceCategory: 'untested_or_conflicting',
    });
  }

  const pheno: CanonicalPhenotype = status?.phenotype ?? 'Not Tested';
  const genoDisplay = status?.genotype ? ` (${status.genotype})` : '';

  // =========================================================================
  // RULE SET 1: ESCITALOPRAM + CYP2C19 (Active Parent Drug)
  // =========================================================================
  if (genericKey === 'escitalopram') {
    if (pheno === 'Ultrarapid Metabolizer') {
      return withContext({
        medicationName,
        genericKey,
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme',
        drugRole: 'active_parent_drug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative',
        pharmacokineticDirection: 'lowered_exposure_efficacy_concern',
        badgeLabel: 'CYP2C19 Ultrarapid Metabolizer · Lowered Exposure',
        headline: 'CYP2C19 ultrarapid metabolism generally lowers escitalopram exposure and may reduce efficacy.',
        mechanismSummary: `Escitalopram is an active parent SSRI predominantly cleared by CYP2C19. CYP2C19 Ultrarapid Metabolizer status${genoDisplay} accelerates enzymatic clearance and generally lowers systemic plasma concentrations of escitalopram.`,
        clinicalImplications:
          'Lower plasma concentrations increase the probability of inadequate clinical response or therapeutic failure at standard doses.',
        prescribingGuidance:
          'Per CPIC 2023 SSRI Guideline (Strong recommendation): consider a clinically appropriate alternative antidepressant not predominantly metabolized by CYP2C19. If escitalopram is clinically appropriate and response is inadequate, consider titration to a higher maintenance dose with clinical monitoring.',
        patientQuestion:
          'Because my CYP2C19 ultrarapid metabolizer result can lower escitalopram blood levels, should we evaluate symptom response or consider an alternative antidepressant?',
        cpicLevel: 'CPIC Level A · Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }

    if (pheno === 'Rapid Metabolizer') {
      return withContext({
        medicationName,
        genericKey,
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme',
        drugRole: 'active_parent_drug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'caution_monitor',
        pharmacokineticDirection: 'lowered_exposure_efficacy_concern',
        badgeLabel: 'CYP2C19 Rapid Metabolizer · Monitor Efficacy',
        headline: 'CYP2C19 rapid metabolism may modestly lower escitalopram plasma levels.',
        mechanismSummary: `Escitalopram is an active parent SSRI primarily metabolized by CYP2C19. CYP2C19 Rapid Metabolizer status${genoDisplay} increases clearance and may modestly lower systemic exposure compared with normal metabolizers.`,
        clinicalImplications:
          'Standard starting doses are generally reasonable, though reduced therapeutic response is possible in some patients.',
        prescribingGuidance:
          'Per CPIC 2023 SSRI Guideline (Optional recommendation): initiate therapy with the recommended starting dose. If the patient does not adequately respond to the recommended maintenance dose, consider an alternative antidepressant not predominantly metabolized by CYP2C19.',
        patientQuestion:
          'With my CYP2C19 rapid metabolizer status, how should we monitor whether escitalopram is reaching an effective response?',
        cpicLevel: 'CPIC Level A · Optional Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }

    if (pheno === 'Poor Metabolizer') {
      return withContext({
        medicationName,
        genericKey,
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme',
        drugRole: 'active_parent_drug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative',
        pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'CYP2C19 Poor Metabolizer · Dose Reduction / Alternative',
        headline: 'CYP2C19 poor metabolism increases escitalopram exposure; dose reduction or an alternative SSRI is advised.',
        mechanismSummary: `Escitalopram is an active parent drug cleared through several pathways, including CYP2C19 and CYP3A4. CYP2C19 Poor Metabolizer status${genoDisplay} can reduce clearance, leading to increased systemic exposure. ${escitalopramPbpkEvidenceSummary(pheno)}`,
        clinicalImplications:
          'Higher systemic exposure increases the risk of dose-dependent adverse effects, including QTc prolongation, sedation, or gastrointestinal and neuropsychiatric intolerance. This is an actionable dosing/selection precaution rather than an automatic absolute contraindication.',
        prescribingGuidance:
          'Per CPIC 2023 SSRI Guideline (Strong recommendation): consider an alternative not predominantly metabolized by CYP2C19; if escitalopram is appropriate, the prescriber may consider lower initial dosing, slower titration and a 50% reduction of standard maintenance dosing. Review interacting drugs, age and organ function.',
        patientQuestion:
          'Given my CYP2C19 poor metabolizer result, should we review escitalopram exposure, dosing, interacting medications or alternative therapy?',
        cpicLevel: 'CPIC Level A · Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }

    if (pheno === 'Intermediate Metabolizer') {
      return withContext({
        medicationName,
        genericKey,
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme',
        drugRole: 'active_parent_drug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'caution_monitor',
        pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'CYP2C19 Intermediate Metabolizer · Cautious Titration',
        headline: 'CYP2C19 intermediate metabolism modestly increases escitalopram exposure.',
        mechanismSummary: `Escitalopram is an active parent drug primarily metabolized by CYP2C19. CYP2C19 Intermediate Metabolizer status${genoDisplay} modestly decreases clearance, leading to higher steady-state plasma concentrations in published clinical pharmacokinetic cohorts (Jukic et al., Am J Psychiatry 2018; Milosavljevic et al., JAMA Psychiatry 2021).`,
        clinicalImplications:
          'Modestly increased systemic exposure may raise sensitivity to dose-dependent adverse effects during dose escalation, particularly when combined with interacting medications, prior SSRI intolerance, or other clinical risk factors. This is an actionable dosing precaution rather than a formal contraindication.',
        prescribingGuidance:
          'Per CPIC 2023 SSRI Guideline (Moderate recommendation): initiate therapy with the recommended starting dose; consider a slower titration schedule and lower maintenance dose than normal metabolizers.',
        patientQuestion:
          'Should we use a slower titration, lower maintenance dose, or alternative antidepressant based on my CYP2C19 intermediate metabolizer status?',
        cpicLevel: 'CPIC Level A · Moderate Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }

    return withContext({
      medicationName,
      genericKey,
      gene: 'CYP2C19',
      geneRole: 'metabolic_enzyme',
      drugRole: 'active_parent_drug',
      phenotype: 'Normal Metabolizer',
      genotype: status.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: 'CYP2C19 Normal Metabolizer · Standard Dosing',
      headline: 'Standard escitalopram metabolism is expected for CYP2C19 Normal Metabolizers.',
      mechanismSummary: `CYP2C19 Normal Metabolizer status${genoDisplay} is associated with typical clearance and expected plasma exposure of escitalopram.`,
      clinicalImplications: 'No pharmacogenomic dose adjustment is indicated based on CYP2C19 alone.',
      prescribingGuidance: 'Per CPIC 2023 SSRI Guideline (Strong recommendation): initiate therapy with the recommended starting dose.',
      patientQuestion: 'My CYP2C19 result is normal for escitalopram; are there any other clinical factors to monitor?',
      cpicLevel: 'CPIC Level A · Strong Recommendation (Standard Dosing)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      evidenceCategory: 'cpic_guideline',
    });
  }

  // =========================================================================
  // RULE SET 2: CLOPIDOGREL + CYP2C19 (Prodrug Bioactivation)
  // =========================================================================
  if (genericKey === 'clopidogrel') {
    if (pheno === 'Poor Metabolizer') {
      return {
        medicationName,
        genericKey,
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme',
        drugRole: 'prodrug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative',
        pharmacokineticDirection: 'reduced_prodrug_bioactivation',
        badgeLabel: 'CYP2C19 Poor Metabolizer · Reduced Active Metabolite',
        headline: 'CYP2C19 poor metabolism reduces formation of clopidogrel active metabolite and may diminish antiplatelet effect.',
        mechanismSummary: `Clopidogrel is an inactive prodrug that requires hepatic CYP2C19 bioactivation to form its active thiol metabolite. In CYP2C19 Poor Metabolizers${genoDisplay}, formation of the active metabolite is markedly reduced, resulting in diminished P2Y12 platelet inhibition.`,
        clinicalImplications:
          'Potentially reduced antiplatelet effect increases the risk of major adverse cardiovascular events (including stent thrombosis, myocardial infarction, and ischemic stroke), particularly in acute coronary syndrome (ACS) and percutaneous coronary intervention (PCI).',
        prescribingGuidance:
          'Per CPIC 2022 Clopidogrel Guideline (Strong recommendation for ACS/PCI) and FDA Plavix Boxed Warning: avoid clopidogrel if possible and use an alternative P2Y12 antiplatelet agent (e.g., prasugrel or ticagrelor) at standard dose if no contraindication exists. Do not stop clopidogrel without direct cardiology/prescriber supervision.',
        patientQuestion:
          'Because my CYP2C19 poor metabolizer status reduces activation of clopidogrel, should we consider an alternative antiplatelet such as prasugrel or ticagrelor?',
        cpicLevel: 'CPIC Level A · Strong Recommendation (FDA Boxed Warning)',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    if (pheno === 'Intermediate Metabolizer') {
      return {
        medicationName,
        genericKey,
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme',
        drugRole: 'prodrug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative',
        pharmacokineticDirection: 'reduced_prodrug_bioactivation',
        badgeLabel: 'CYP2C19 Intermediate Metabolizer · Reduced Activation',
        headline: 'CYP2C19 intermediate metabolism lowers clopidogrel active metabolite levels and platelet inhibition.',
        mechanismSummary: `Clopidogrel is a prodrug requiring CYP2C19 bioactivation. CYP2C19 Intermediate Metabolizer status${genoDisplay} reduces active thiol metabolite formation and lowers residual antiplatelet response.`,
        clinicalImplications:
          'Higher on-treatment platelet reactivity and increased risk of cardiovascular ischemic events, especially following ACS or coronary stenting.',
        prescribingGuidance:
          'Per CPIC 2022 Clopidogrel Guideline (Strong recommendation for ACS/PCI): avoid clopidogrel and use an alternative antiplatelet (prasugrel or ticagrelor) if no contraindication exists. Do not discontinue without physician direction.',
        patientQuestion:
          'Given my CYP2C19 intermediate metabolizer status, is clopidogrel still the best antiplatelet choice for my indication, or should we consider an alternative?',
        cpicLevel: 'CPIC Level A · Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    return {
      medicationName,
      genericKey,
      gene: 'CYP2C19',
      geneRole: 'metabolic_enzyme',
      drugRole: 'prodrug',
      phenotype: pheno,
      genotype: status.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: `CYP2C19 ${pheno} · Standard Dosing`,
      headline: `Expected clopidogrel bioactivation for CYP2C19 ${pheno}.`,
      mechanismSummary: `CYP2C19 ${pheno} status${genoDisplay} supports expected conversion of the clopidogrel prodrug into its active antiplatelet thiol metabolite.`,
      clinicalImplications: 'Standard label-recommended antiplatelet response is expected based on CYP2C19 genotype alone.',
      prescribingGuidance: 'Per CPIC 2022 Clopidogrel Guideline (Strong recommendation): use clopidogrel at standard label-recommended dosage.',
      patientQuestion: 'My CYP2C19 result supports normal clopidogrel activation; should we review any drug-drug interactions (such as omeprazole or NSAIDs)?',
      cpicLevel: 'CPIC Level A · Strong Recommendation (Standard Dosing)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
    };
  }

  // =========================================================================
  // RULE SET 3: CODEINE + CYP2D6 (Prodrug -> Morphine)
  // =========================================================================
  if (genericKey === 'codeine') {
    if (pheno === 'Poor Metabolizer') {
      return {
        medicationName,
        genericKey,
        gene: 'CYP2D6',
        geneRole: 'metabolic_enzyme',
        drugRole: 'prodrug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative',
        pharmacokineticDirection: 'reduced_prodrug_bioactivation',
        badgeLabel: 'CYP2D6 Poor Metabolizer · Reduced Morphine Formation',
        headline: 'CYP2D6 poor metabolism greatly reduces morphine formation from codeine, causing potentially inadequate analgesia.',
        mechanismSummary: `Codeine is a prodrug that requires CYP2D6-mediated O-demethylation to its active metabolite morphine for pain relief. In CYP2D6 Poor Metabolizers${genoDisplay}, conversion to morphine is severely reduced.`,
        clinicalImplications:
          'Patients typically experience inadequate or absent analgesia despite standard codeine dosing, while still remaining exposed to parent-drug side effects.',
        prescribingGuidance:
          'Per CPIC 2021 Opioid Guideline (Strong recommendation): avoid codeine because of lack of efficacy. Consider a non-opioid analgesic or an alternative opioid not reliant on CYP2D6 bioactivation (avoid tramadol as well).',
        patientQuestion:
          'Because my CYP2D6 poor metabolizer result prevents codeine from converting to morphine effectively, what non-CYP2D6 pain management alternative is safest for me?',
        cpicLevel: 'CPIC Level A · Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    if (pheno === 'Ultrarapid Metabolizer') {
      return {
        medicationName,
        genericKey,
        gene: 'CYP2D6',
        geneRole: 'metabolic_enzyme',
        drugRole: 'prodrug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: true,
        clinicalActionTier: 'contraindicated',
        pharmacokineticDirection: 'increased_active_metabolite_toxicity',
        badgeLabel: 'CYP2D6 Ultrarapid Metabolizer · High Morphine Toxicity Risk',
        headline: 'CYP2D6 ultrarapid metabolism causes rapid, increased morphine formation from codeine and serious toxicity concern.',
        mechanismSummary: `Codeine is a prodrug converted by CYP2D6 into active morphine. In CYP2D6 Ultrarapid Metabolizers${genoDisplay}, accelerated O-demethylation produces markedly increased systemic morphine concentrations even at standard doses.`,
        clinicalImplications:
          'Elevated morphine formation carries a serious risk of opioid overdose toxicity, extreme somnolence, confusion, and life-threatening respiratory depression (including in breastfed infants of ultrarapid-metabolizer mothers).',
        prescribingGuidance:
          'Per CPIC 2021 Opioid Guideline (Strong recommendation) and FDA Codeine Boxed Warning: AVOID codeine due to life-threatening toxicity risk. Select an alternative non-CYP2D6-dependent analgesic (avoid tramadol as well).',
        patientQuestion:
          'My CYP2D6 ultrarapid metabolizer result carries a serious risk of morphine toxicity from codeine — can we document codeine avoidance and choose a safer non-CYP2D6 alternative?',
        cpicLevel: 'CPIC Level A · Strong Recommendation (FDA Boxed Warning)',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    if (pheno === 'Intermediate Metabolizer') {
      return {
        medicationName,
        genericKey,
        gene: 'CYP2D6',
        geneRole: 'metabolic_enzyme',
        drugRole: 'prodrug',
        phenotype: pheno,
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'caution_monitor',
        pharmacokineticDirection: 'reduced_prodrug_bioactivation',
        badgeLabel: 'CYP2D6 Intermediate Metabolizer · Monitor Analgesia',
        headline: 'CYP2D6 intermediate metabolism reduces morphine formation from codeine.',
        mechanismSummary: `Codeine is a prodrug converted by CYP2D6 to morphine. CYP2D6 Intermediate Metabolizer status${genoDisplay} results in reduced morphine formation compared with normal metabolizers.`,
        clinicalImplications: 'May result in diminished analgesic efficacy; monitor pain response closely.',
        prescribingGuidance:
          'Per CPIC 2021 Opioid Guideline (Moderate recommendation): use codeine label-recommended age- or weight-specific dosing. If no response and opioid use is warranted, consider a non-tramadol alternative.',
        patientQuestion:
          'With my CYP2D6 intermediate metabolizer result, what should we do if codeine does not adequately control pain?',
        cpicLevel: 'CPIC Level A · Moderate Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    return {
      medicationName,
      genericKey,
      gene: 'CYP2D6',
      geneRole: 'metabolic_enzyme',
      drugRole: 'prodrug',
      phenotype: 'Normal Metabolizer',
      genotype: status.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: 'CYP2D6 Normal Metabolizer · Standard Dosing',
      headline: 'Normal codeine-to-morphine bioactivation is expected for CYP2D6 Normal Metabolizers.',
      mechanismSummary: `CYP2D6 Normal Metabolizer status${genoDisplay} supports expected O-demethylation of codeine to morphine.`,
      clinicalImplications: 'Standard age- and weight-specific dosing applies per FDA labeling precautions.',
      prescribingGuidance: 'Per CPIC 2021 Opioid Guideline (Strong recommendation): use label-recommended age- or weight-specific dosing.',
      patientQuestion: 'Are there any co-prescribed CYP2D6 inhibitors or CNS depressants that could alter my codeine response?',
      cpicLevel: 'CPIC Level A · Strong Recommendation (Standard Dosing)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
    };
  }

  // =========================================================================
  // RULE SET 4: SIMVASTATIN + SLCO1B1 (Hepatic Uptake Transporter)
  // =========================================================================
  if (genericKey === 'simvastatin') {
    if (pheno === 'Poor Function') {
      return {
        medicationName,
        genericKey,
        gene: 'SLCO1B1',
        geneRole: 'hepatic_uptake_transporter',
        drugRole: 'transporter_substrate',
        phenotype: 'Poor Function',
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative',
        pharmacokineticDirection: 'reduced_hepatic_uptake_increased_exposure',
        badgeLabel: 'SLCO1B1 Poor Function Transporter · Myopathy Risk',
        headline: 'SLCO1B1 poor transporter function increases systemic simvastatin acid exposure and myopathy concern.',
        mechanismSummary: `SLCO1B1 encodes the hepatic uptake transporter OATP1B1 (not a CYP enzyme). SLCO1B1 Poor Function${genoDisplay} substantially reduces hepatic uptake of active simvastatin acid, leading to increased systemic plasma exposure.`,
        clinicalImplications:
          'Increased systemic exposure significantly elevates the risk of statin-associated musculoskeletal symptoms (SAMS), skeletal muscle myopathy, and rhabdomyolysis.',
        prescribingGuidance:
          'Per CPIC 2022 Statin Guideline (Strong recommendation): prescribe an alternative statin depending on desired cardiovascular intensity (e.g., rosuvastatin, pravastatin, or fluvastatin) rather than simvastatin.',
        patientQuestion:
          'Because my SLCO1B1 poor transporter function increases simvastatin blood levels and myopathy risk, which alternative statin would be safer for me?',
        cpicLevel: 'CPIC Level A · Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    if (pheno === 'Decreased Function') {
      return {
        medicationName,
        genericKey,
        gene: 'SLCO1B1',
        geneRole: 'hepatic_uptake_transporter',
        drugRole: 'transporter_substrate',
        phenotype: 'Decreased Function',
        genotype: status.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative',
        pharmacokineticDirection: 'reduced_hepatic_uptake_increased_exposure',
        badgeLabel: 'SLCO1B1 Decreased Function Transporter · Myopathy Risk',
        headline: 'SLCO1B1 decreased transporter function increases systemic simvastatin exposure and myopathy risk.',
        mechanismSummary: `SLCO1B1 encodes the hepatic uptake transporter OATP1B1. SLCO1B1 Decreased Function${genoDisplay} impairs hepatic uptake of active simvastatin acid, increasing systemic plasma exposure.`,
        clinicalImplications:
          'Higher systemic exposure increases the risk of statin-associated myopathy and muscle symptoms, particularly at doses above 20 mg/day.',
        prescribingGuidance:
          'Per CPIC 2022 Statin Guideline (Strong recommendation): prescribe an alternative statin depending on desired intensity (e.g., rosuvastatin, pravastatin, or fluvastatin). If simvastatin is warranted, limit dose to <= 20 mg/day and monitor for muscle symptoms.',
        patientQuestion:
          'With my SLCO1B1 decreased transporter function, should we switch from simvastatin to an alternative statin or limit the dose?',
        cpicLevel: 'CPIC Level A · Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
      };
    }

    return {
      medicationName,
      genericKey,
      gene: 'SLCO1B1',
      geneRole: 'hepatic_uptake_transporter',
      drugRole: 'transporter_substrate',
      phenotype: pheno === 'Increased Function' ? 'Increased Function' : 'Normal Function',
      genotype: status.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: `SLCO1B1 ${pheno} · Standard Dosing`,
      headline: 'Normal hepatic OATP1B1 transporter uptake of simvastatin is expected.',
      mechanismSummary: `SLCO1B1 ${pheno}${genoDisplay} indicates typical hepatic uptake of simvastatin acid via the OATP1B1 transporter.`,
      clinicalImplications:
        'Standard baseline myopathy risk for label-recommended simvastatin dosing (note FDA restriction against initiating 80 mg/day).',
      prescribingGuidance:
        'Per CPIC 2022 Statin Guideline (Strong recommendation): prescribe desired starting dose and adjust based on disease-specific guidelines.',
      patientQuestion: 'My SLCO1B1 transporter function is normal; should we still watch for CYP3A4 drug interactions with simvastatin?',
      cpicLevel: 'CPIC Level A · Strong Recommendation (Standard Dosing)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
    };
  }

  // =========================================================================
  // ADDITIONAL VALIDATED DRUG-SPECIFIC RULES
  // =========================================================================
  if (genericKey === 'citalopram') {
    if (pheno === 'Ultrarapid Metabolizer') {
      return {
        medicationName, genericKey, gene: 'CYP2C19', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative', pharmacokineticDirection: 'lowered_exposure_efficacy_concern',
        badgeLabel: 'CYP2C19 Ultrarapid Metabolizer · Lowered Exposure',
        headline: 'CYP2C19 ultrarapid metabolism generally lowers citalopram plasma exposure and may reduce efficacy.',
        mechanismSummary: `Citalopram is an active parent SSRI cleared primarily by CYP2C19. Ultrarapid metabolism${genoDisplay} increases clearance and lowers systemic plasma concentrations.`,
        clinicalImplications: 'Increased risk of inadequate antidepressant efficacy at standard doses.',
        prescribingGuidance: 'Per CPIC 2023 SSRI Guideline (Moderate recommendation): consider a clinically appropriate alternative antidepressant not predominantly metabolized by CYP2C19.',
        patientQuestion: 'Should we consider an alternative antidepressant since CYP2C19 ultrarapid metabolism may lower citalopram levels?',
        cpicLevel: 'CPIC Level A · Moderate Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      };
    }
    if (pheno === 'Poor Metabolizer') {
      return {
        medicationName, genericKey, gene: 'CYP2C19', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'CYP2C19 Poor Metabolizer · Max 20 mg/day or Alternative',
        headline: 'CYP2C19 poor metabolism increases citalopram plasma exposure and QTc prolongation risk.',
        mechanismSummary: `Citalopram is an active parent SSRI cleared by CYP2C19. Poor Metabolizer status${genoDisplay} reduces clearance and raises systemic exposure.`,
        clinicalImplications: 'Elevated exposure increases QTc prolongation and dose-dependent adverse effect risk.',
        prescribingGuidance: 'Per CPIC 2023 SSRI Guideline and FDA Labeling: consider a 50% reduction in starting dose and do not exceed 20 mg/day, or select an alternative SSRI not primarily metabolized by CYP2C19.',
        patientQuestion: 'Should we cap my citalopram dose at 20 mg/day or switch to an alternative SSRI based on my CYP2C19 poor metabolizer status?',
        cpicLevel: 'CPIC Level A · Moderate Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      };
    }
  }

  if (genericKey === 'tramadol') {
    if (pheno === 'Ultrarapid Metabolizer') {
      return {
        medicationName, genericKey, gene: 'CYP2D6', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: true,
        clinicalActionTier: 'contraindicated', pharmacokineticDirection: 'increased_active_metabolite_toxicity',
        badgeLabel: 'CYP2D6 Ultrarapid Metabolizer · Opioid Toxicity Risk',
        headline: 'CYP2D6 ultrarapid metabolism increases formation of active O-desmethyltramadol and opioid toxicity risk.',
        mechanismSummary: `Tramadol requires CYP2D6 bioactivation to its potent mu-opioid active metabolite O-desmethyltramadol. Ultrarapid metabolism${genoDisplay} accelerates formation of this active metabolite.`,
        clinicalImplications: 'Risk of severe opioid toxicity and life-threatening respiratory depression.',
        prescribingGuidance: 'Per CPIC 2021 Opioid Guideline and FDA Boxed Warning: AVOID tramadol and select a non-CYP2D6 analgesic.',
        patientQuestion: 'Because CYP2D6 ultrarapid metabolism elevates tramadol active metabolite toxicity, what safer pain alternative should we use?',
        cpicLevel: 'CPIC Level A · Strong Recommendation (FDA Boxed Warning)', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      };
    }
    if (pheno === 'Poor Metabolizer') {
      return {
        medicationName, genericKey, gene: 'CYP2D6', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative', pharmacokineticDirection: 'reduced_prodrug_bioactivation',
        badgeLabel: 'CYP2D6 Poor Metabolizer · Reduced Analgesic Activation',
        headline: 'CYP2D6 poor metabolism reduces conversion of tramadol to its active analgesic metabolite.',
        mechanismSummary: `Tramadol relies on CYP2D6 to form active O-desmethyltramadol. CYP2D6 Poor Metabolizers${genoDisplay} have markedly reduced analgesic activation while retaining parent-drug serotonergic/seizure risks.`,
        clinicalImplications: 'Likely inadequate analgesia; avoid tramadol and codeine.',
        prescribingGuidance: 'Per CPIC 2021 Opioid Guideline (Strong recommendation): avoid tramadol due to lack of efficacy and choose a non-CYP2D6 analgesic.',
        patientQuestion: 'Should we choose a non-CYP2D6 pain reliever instead of tramadol given my CYP2D6 poor metabolizer result?',
        cpicLevel: 'CPIC Level A · Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      };
    }
  }

  // =========================================================================
  // MULTI-GENE RULE SET: WARFARIN + CYP2C9 & VKORC1 (CPIC 2017)
  // =========================================================================
  if (genericKey === 'warfarin') {
    const vkorc1 = geneStatuses['VKORC1'];
    const vkorc1Tested = Boolean(vkorc1 && vkorc1.isTested && vkorc1.phenotype !== 'Not Tested');
    const vkorc1Actionable = Boolean(
      vkorc1Tested && (vkorc1.phenotype === 'High Sensitivity' || vkorc1.phenotype === 'Intermediate Sensitivity')
    );
    const cyp2c9Actionable = pheno === 'Poor Metabolizer' || pheno === 'Intermediate Metabolizer';
    const secondary: SecondaryGeneFinding[] = vkorc1Tested
      ? [
          {
            gene: 'VKORC1',
            geneRole: 'pharmacodynamic_target',
            phenotype: vkorc1.phenotype,
            genotype: vkorc1.genotype,
            note:
              vkorc1.phenotype === 'High Sensitivity'
                ? 'VKORC1 High Sensitivity markedly lowers required warfarin maintenance dose.'
                : vkorc1.phenotype === 'Intermediate Sensitivity'
                  ? 'VKORC1 Intermediate Sensitivity modestly lowers required warfarin maintenance dose.'
                  : 'VKORC1 Normal Sensitivity supports standard pharmacodynamic warfarin sensitivity.',
          },
        ]
      : [];

    if (cyp2c9Actionable || vkorc1Actionable) {
      const genesCombined = vkorc1Actionable && cyp2c9Actionable ? 'CYP2C9 + VKORC1' : cyp2c9Actionable ? 'CYP2C9' : 'VKORC1';
      const primaryPheno = cyp2c9Actionable ? pheno : vkorc1!.phenotype;
      const primaryGeno = cyp2c9Actionable ? status?.genotype || '' : vkorc1!.genotype;
      return withContext({
        medicationName,
        genericKey,
        gene: genesCombined,
        geneRole: cyp2c9Actionable ? 'metabolic_enzyme' : 'pharmacodynamic_target',
        drugRole,
        phenotype: primaryPheno,
        genotype: primaryGeno,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative',
        pharmacokineticDirection: cyp2c9Actionable
          ? 'increased_exposure_adverse_effect_concern'
          : 'increased_pharmacodynamic_sensitivity',
        badgeLabel: `${genesCombined} · Lower Warfarin Dose Requirement`,
        headline: `${genesCombined} genetic profile indicates increased warfarin sensitivity and lower maintenance dose requirement.`,
        mechanismSummary: `${
          cyp2c9Actionable
            ? `S-warfarin (the more potent enantiomer) is cleared primarily by CYP2C9; ${pheno}${genoDisplay} slows clearance and prolongs INR response. `
            : ''
        }${
          vkorc1Actionable
            ? `VKORC1 encodes the vitamin K epoxide reductase pharmacodynamic target; ${vkorc1!.phenotype}${vkorc1!.genotype ? ` (${vkorc1!.genotype})` : ''} increases anticoagulant sensitivity to warfarin.`
            : ''
        }`.trim(),
        clinicalImplications: 'Higher bleeding risk and supratherapeutic INR if standard initiation doses are used without genotype-informed adjustment.',
        prescribingGuidance:
          'Per CPIC 2017 Warfarin Guideline (Strong recommendation) and FDA Pharmacogenomics Dosing Table: calculate initiation dose using a validated CYP2C9 + VKORC1 clinical algorithm (e.g., IWPC or Gage) and monitor INR closely.',
        patientQuestion: 'Should my warfarin starting or maintenance dose be guided by my CYP2C9/VKORC1 results and closer INR monitoring?',
        cpicLevel: 'CPIC Level A · Strong Recommendation (Multi-Gene)',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        secondaryGenes: secondary,
        evidenceCategory: 'cpic_guideline',
      });
    }

    return withContext({
      medicationName,
      genericKey,
      gene: 'CYP2C9',
      geneRole: 'metabolic_enzyme',
      drugRole,
      phenotype: pheno,
      genotype: status?.genotype || '',
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: 'CYP2C9 Normal Metabolizer · Standard Dosing',
      headline: 'Standard CYP2C9 warfarin metabolism expected; monitor INR per standard clinical protocol.',
      mechanismSummary: `CYP2C9 ${pheno}${genoDisplay} supports expected S-warfarin clearance.${vkorc1Tested ? ` VKORC1 status is ${vkorc1!.phenotype}.` : ' Note: VKORC1 pharmacodynamic sensitivity was not tested.'}`,
      clinicalImplications: 'No CYP2C9/VKORC1 dose reduction identified within tested genes; INR monitoring and dietary/drug interaction checks remain essential.',
      prescribingGuidance: 'Follow standard FDA label-recommended warfarin initiation and INR monitoring.',
      patientQuestion: 'Are there any co-prescribed interacting medications (such as NSAIDs or antibiotics) that could affect my INR?',
      cpicLevel: 'CPIC Level A · Standard Dosing Control',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      secondaryGenes: secondary,
      evidenceCategory: 'cpic_guideline',
    });
  }

  // =========================================================================
  // MULTI-GENE RULE SET: ROSUVASTATIN + ABCG2 & SLCO1B1 (CPIC 2022)
  // =========================================================================
  if (genericKey === 'rosuvastatin') {
    const slco = geneStatuses['SLCO1B1'];
    const abcg2Tested = Boolean(status && status.isTested && status.phenotype !== 'Not Tested');
    const slcoTested = Boolean(slco && slco.isTested && slco.phenotype !== 'Not Tested');
    const abcg2Poor = abcg2Tested && status!.phenotype === 'Poor Function';
    const slcoPoor = slcoTested && slco!.phenotype === 'Poor Function';
    const secondary: SecondaryGeneFinding[] = slcoTested
      ? [{ gene: 'SLCO1B1', geneRole: 'hepatic_uptake_transporter', phenotype: slco!.phenotype, genotype: slco!.genotype, note: `SLCO1B1 OATP1B1 status: ${slco!.phenotype}.` }]
      : [];

    if (abcg2Poor || slcoPoor) {
      const activeGene = abcg2Poor && slcoPoor ? 'ABCG2 + SLCO1B1' : abcg2Poor ? 'ABCG2' : 'SLCO1B1';
      return withContext({
        medicationName,
        genericKey,
        gene: activeGene,
        geneRole: 'hepatic_uptake_transporter',
        drugRole: 'transporter_substrate',
        phenotype: 'Poor Function',
        genotype: abcg2Poor ? status!.genotype : slco!.genotype,
        isTested: true,
        hasConflict: false,
        isActionable: true,
        isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative',
        pharmacokineticDirection: 'reduced_hepatic_uptake_increased_exposure',
        badgeLabel: `${activeGene} Poor Function · Rosuvastatin Dose Ceiling`,
        headline: `${activeGene} poor transporter function increases systemic rosuvastatin exposure and myopathy concern.`,
        mechanismSummary: `Rosuvastatin disposition depends on both ABCG2 (BCRP) efflux and SLCO1B1 (OATP1B1) hepatic uptake transporters. Poor function elevates systemic plasma exposure.`,
        clinicalImplications: 'Higher rosuvastatin exposure elevates the risk of statin-associated musculoskeletal symptoms, particularly above 20 mg/day.',
        prescribingGuidance:
          'Per CPIC 2022 Statin Guideline: prescribe <= 20 mg/day as a starting dose and adjust based on lipid goals, or consider an alternative statin/combination therapy if higher intensity is needed.',
        patientQuestion: 'Does my ABCG2/SLCO1B1 transporter result affect my rosuvastatin starting or maximum dose?',
        cpicLevel: 'CPIC Level A · Moderate/Strong Recommendation',
        guidelineCitation,
        guidelineVersion,
        guidelineUrl,
        fdaLabelReference,
        secondaryGenes: secondary,
        evidenceCategory: 'cpic_guideline',
      });
    }

    return withContext({
      medicationName,
      genericKey,
      gene: abcg2Tested ? 'ABCG2' : 'SLCO1B1',
      geneRole: 'hepatic_uptake_transporter',
      drugRole: 'transporter_substrate',
      phenotype: abcg2Tested ? status!.phenotype : slco!.phenotype,
      genotype: abcg2Tested ? status!.genotype : slco!.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: 'Transporter Standard Dosing · Rosuvastatin',
      headline: 'No transporter-based rosuvastatin dose ceiling triggered within tested genes.',
      mechanismSummary: 'Tested ABCG2/SLCO1B1 transporter function does not require a CPIC 2022 rosuvastatin dose reduction.',
      clinicalImplications: 'Follow standard disease-specific dosing guidelines and monitor for musculoskeletal symptoms.',
      prescribingGuidance: 'Per CPIC 2022 Statin Guideline: prescribe desired starting dose and adjust based on cardiovascular risk targets.',
      patientQuestion: 'Are there any other drug interactions or clinical factors to review for rosuvastatin?',
      cpicLevel: 'CPIC Level A · Standard Dosing Control',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      secondaryGenes: secondary,
      evidenceCategory: 'cpic_guideline',
    });
  }

  // =========================================================================
  // ATORVASTATIN + SLCO1B1 (CPIC 2022)
  // =========================================================================
  if (genericKey === 'atorvastatin') {
    if (pheno === 'Poor Function' || pheno === 'Decreased Function') {
      return withContext({
        medicationName, genericKey, gene: 'SLCO1B1', geneRole: 'hepatic_uptake_transporter', drugRole: 'transporter_substrate',
        phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: pheno === 'Poor Function' ? 'dose_adjustment_or_alternative' : 'caution_monitor',
        pharmacokineticDirection: 'reduced_hepatic_uptake_increased_exposure',
        badgeLabel: `SLCO1B1 ${pheno} Transporter · Statin Myopathy Caution`,
        headline: `SLCO1B1 ${pheno.toLowerCase()} increases systemic atorvastatin exposure via reduced OATP1B1 hepatic uptake.`,
        mechanismSummary: `SLCO1B1 encodes the hepatic uptake transporter OATP1B1. ${pheno}${genoDisplay} reduces hepatic uptake of atorvastatin, modestly increasing systemic exposure.`,
        clinicalImplications: 'Elevated risk of statin-associated musculoskeletal symptoms, particularly at higher doses (> 40 mg/day).',
        prescribingGuidance:
          pheno === 'Poor Function'
            ? 'Per CPIC 2022 Statin Guideline: prescribe <= 20 mg/day as a starting dose and adjust based on lipid goals, or consider an alternative statin (e.g., rosuvastatin or pravastatin).'
            : 'Per CPIC 2022 Statin Guideline: prescribe <= 40 mg/day as a starting dose or consider a combination/alternative statin if higher intensity is needed.',
        patientQuestion: 'Does my SLCO1B1 transporter result affect my atorvastatin dose ceiling or statin choice?',
        cpicLevel: 'CPIC Level A · Moderate/Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
    return withContext({
      medicationName, genericKey, gene: 'SLCO1B1', geneRole: 'hepatic_uptake_transporter', drugRole: 'transporter_substrate',
      phenotype: pheno, genotype: status.genotype, isTested: true, hasConflict: false, isActionable: false, isAbsoluteContraindication: false,
      clinicalActionTier: 'standard_use', pharmacokineticDirection: 'normal_expected_exposure',
      badgeLabel: `SLCO1B1 ${pheno} · Standard Dosing`,
      headline: 'Normal hepatic OATP1B1 transporter uptake of atorvastatin is expected.',
      mechanismSummary: `SLCO1B1 ${pheno}${genoDisplay} supports expected hepatic uptake of atorvastatin.`,
      clinicalImplications: 'Standard starting dose applies per CPIC 2022.',
      prescribingGuidance: 'Per CPIC 2022 Statin Guideline: prescribe desired starting dose and adjust based on lipid targets.',
      patientQuestion: 'Are there any CYP3A4 inhibitors we should review with my atorvastatin therapy?',
      cpicLevel: 'CPIC Level A · Standard Dosing Control', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      evidenceCategory: 'cpic_guideline',
    });
  }

  // =========================================================================
  // FLUOROPYRIMIDINES (CAPECITABINE / FLUOROURACIL) + DPYD (CPIC 2018/2020)
  // =========================================================================
  if (genericKey === 'capecitabine' || genericKey === 'fluorouracil') {
    if (pheno === 'Poor Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'DPYD', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: true,
        clinicalActionTier: 'contraindicated', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'DPYD Deficiency · Life-Threatening Toxicity Risk',
        headline: 'Complete DPD deficiency carries a severe, potentially fatal fluoropyrimidine toxicity risk.',
        mechanismSummary: `DPYD encodes dihydropyrimidine dehydrogenase, responsible for catabolizing >80% of 5-fluorouracil. Poor Metabolizer status${genoDisplay} causes profound systemic drug accumulation.`,
        clinicalImplications: 'Severe neutropenia, mucositis, neurotoxicity, and potentially fatal toxicity.',
        prescribingGuidance: 'Per CPIC DPYD Guideline (Strong recommendation): avoid fluorouracil and capecitabine; select an alternative oncology agent.',
        patientQuestion: 'Given my DPYD deficiency result, what non-fluoropyrimidine regimen is recommended?',
        cpicLevel: 'CPIC Level A · Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
    if (pheno === 'Intermediate Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'DPYD', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'DPYD Intermediate Metabolizer · 50% Starting Dose Reduction',
        headline: 'Reduced DPD enzyme activity increases fluoropyrimidine exposure and severe toxicity risk.',
        mechanismSummary: `DPYD Intermediate Metabolizer status${genoDisplay} reduces catabolism of 5-fluorouracil, increasing active metabolite accumulation.`,
        clinicalImplications: 'Increased risk of severe neutropenia, mucositis, diarrhea, and hand-foot syndrome at full starting doses.',
        prescribingGuidance: 'Per CPIC 2018/2020 DPYD Guideline (Strong/Moderate recommendation): reduce starting dose by 50%, followed by titration based on toxicity or therapeutic drug monitoring.',
        patientQuestion: 'Should my fluoropyrimidine starting dose be reduced by 50% based on my DPYD intermediate metabolizer status?',
        cpicLevel: 'CPIC Level A · Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
  }

  // =========================================================================
  // MULTI-GENE RULE SET: THIOPURINES (AZATHIOPRINE / MERCAPTOPURINE) + TPMT & NUDT15 (CPIC 2018)
  // =========================================================================
  if (genericKey === 'azathioprine' || genericKey === 'mercaptopurine') {
    const nudt15 = geneStatuses['NUDT15'];
    const tpmtTested = Boolean(status && status.isTested && status.phenotype !== 'Not Tested');
    const nudtTested = Boolean(nudt15 && nudt15.isTested && nudt15.phenotype !== 'Not Tested');
    const tpmtPm = tpmtTested && status!.phenotype === 'Poor Metabolizer';
    const nudtPm = nudtTested && nudt15!.phenotype === 'Poor Metabolizer';
    const tpmtIm = tpmtTested && status!.phenotype === 'Intermediate Metabolizer';
    const nudtIm = nudtTested && nudt15!.phenotype === 'Intermediate Metabolizer';
    const secondary: SecondaryGeneFinding[] = nudtTested
      ? [{ gene: 'NUDT15', geneRole: 'metabolic_enzyme', phenotype: nudt15!.phenotype, genotype: nudt15!.genotype, note: `NUDT15 status: ${nudt15!.phenotype}.` }]
      : [];

    if (tpmtPm || nudtPm) {
      const geneLabel = tpmtPm && nudtPm ? 'TPMT + NUDT15' : tpmtPm ? 'TPMT' : 'NUDT15';
      return withContext({
        medicationName, genericKey, gene: geneLabel, geneRole: 'metabolic_enzyme', drugRole: 'prodrug',
        phenotype: 'Poor Metabolizer', genotype: tpmtPm ? status!.genotype : nudt15!.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative', pharmacokineticDirection: 'increased_active_metabolite_toxicity',
        badgeLabel: `${geneLabel} Poor Metabolizer · Severe Myelosuppression Risk`,
        headline: `${geneLabel} poor metabolism causes profound accumulation of cytotoxic thioguanine nucleotides.`,
        mechanismSummary: `Thiopurines are inactivated by TPMT and NUDT15. Poor Metabolizer status in ${geneLabel} markedly increases active thioguanine nucleotide exposure.`,
        clinicalImplications: 'High risk of severe, potentially life-threatening myelosuppression / pancytopenia at standard doses.',
        prescribingGuidance: 'Per CPIC 2018 Thiopurine Guideline (Strong recommendation): consider alternative non-thiopurine immunosuppressant therapy (for nonmalignant conditions) or drastically reduced starting doses (e.g., 10% of standard dose given 3x/week for TPMT PM, or 10 mg/m2/day for NUDT15 PM) with specialist hematologic monitoring.',
        patientQuestion: `Because my ${geneLabel} poor metabolizer status carries high myelosuppression risk with ${medicationName}, should we use an alternative agent?`,
        cpicLevel: 'CPIC Level A · Strong Recommendation (Multi-Gene)', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        secondaryGenes: secondary, evidenceCategory: 'cpic_guideline',
      });
    }

    if (tpmtIm || nudtIm) {
      const geneLabel = tpmtIm && nudtIm ? 'TPMT + NUDT15' : tpmtIm ? 'TPMT' : 'NUDT15';
      return withContext({
        medicationName, genericKey, gene: geneLabel, geneRole: 'metabolic_enzyme', drugRole: 'prodrug',
        phenotype: 'Intermediate Metabolizer', genotype: tpmtIm ? status!.genotype : nudt15!.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'increased_active_metabolite_toxicity',
        badgeLabel: `${geneLabel} Intermediate Metabolizer · Reduced Starting Dose`,
        headline: `${geneLabel} intermediate metabolism increases thiopurine myelosuppression risk at standard doses.`,
        mechanismSummary: `Reduced ${geneLabel} activity increases accumulation of active thioguanine nucleotides.${tpmtIm && nudtIm ? ' Compound heterozygosity (both TPMT and NUDT15 IM) further increases myelosuppression risk.' : ''}`,
        clinicalImplications: 'Higher risk of leukopenia and myelosuppression; requires reduced starting dose and CBC monitoring.',
        prescribingGuidance: 'Per CPIC 2018 Thiopurine Guideline (Strong recommendation): start with reduced doses (30–80% of normal dose; consider further reduction if both TPMT and NUDT15 are intermediate) and titrate based on myelosuppression and clinical response.',
        patientQuestion: `Should my ${medicationName} starting dose be reduced based on my ${geneLabel} intermediate metabolizer result?`,
        cpicLevel: 'CPIC Level A · Strong Recommendation (Multi-Gene)', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        secondaryGenes: secondary, evidenceCategory: 'cpic_guideline',
      });
    }
  }

  // =========================================================================
  // HLA IMMUNE HYPERSENSITIVITY RULES: ABACAVIR & CARBAMAZEPINE
  // =========================================================================
  if (genericKey === 'abacavir') {
    const isHla5701Positive =
      pheno === 'HLA Positive / Carrier' &&
      (!status.genotype || /57:?01/i.test(status.genotype));
    if (isHla5701Positive) {
      return withContext({
        medicationName, genericKey, gene: 'HLA-B*57:01', geneRole: 'hla_immune_risk', drugRole: 'immune_hypersensitivity',
        phenotype: 'HLA Positive / Carrier', genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: true,
        clinicalActionTier: 'contraindicated', pharmacokineticDirection: 'immune_mediated_hypersensitivity',
        badgeLabel: 'HLA-B*57:01 Positive · Contraindicated (Hypersensitivity)',
        headline: 'HLA-B*57:01 carrier status is an established contraindication to abacavir due to life-threatening hypersensitivity.',
        mechanismSummary: 'Abacavir binds directly to the HLA-B*57:01 antigen-binding cleft, altering self-peptide presentation and triggering CD8+ T-cell-mediated hypersensitivity syndrome (not a CYP metabolism effect).',
        clinicalImplications: 'High risk of severe, potentially fatal multi-organ abacavir hypersensitivity reaction.',
        prescribingGuidance: 'Per CPIC 2014 Abacavir Guideline (Strong recommendation) and FDA Ziagen Boxed Warning / Section 4 Contraindications: DO NOT USE abacavir; select an alternative antiretroviral agent and record abacavir allergy/avoidance permanently.',
        patientQuestion: 'My HLA-B*57:01 result is positive — can we confirm abacavir is documented as contraindicated and select an alternative?',
        cpicLevel: 'CPIC Level A · Strong Recommendation (FDA Boxed Warning & Contraindication)', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
  }

  if (genericKey === 'carbamazepine') {
    const hlaA = geneStatuses['HLA-A'];
    const hlaBPos = status?.isTested && status.phenotype === 'HLA Positive / Carrier' && (!status.genotype || /15:?02/i.test(status.genotype));
    const hlaAPos = hlaA?.isTested && hlaA.phenotype === 'HLA Positive / Carrier' && (!hlaA.genotype || /31:?01/i.test(hlaA.genotype));
    const secondary: SecondaryGeneFinding[] =
      hlaA && hlaA.isTested && hlaA.phenotype !== 'Not Tested'
        ? [{ gene: 'HLA-A', geneRole: 'hla_immune_risk', phenotype: hlaA.phenotype, genotype: hlaA.genotype, note: `HLA-A*31:01 status: ${hlaA.phenotype}.` }]
        : [];
    if (hlaBPos) {
      return withContext({
        medicationName, genericKey, gene: 'HLA-B*15:02', geneRole: 'hla_immune_risk', drugRole: 'immune_hypersensitivity',
        phenotype: 'HLA Positive / Carrier', genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: true,
        clinicalActionTier: 'contraindicated', pharmacokineticDirection: 'immune_mediated_hypersensitivity',
        badgeLabel: 'HLA-B*15:02 Positive · Severe SJS/TEN Contraindication',
        headline: 'HLA-B*15:02 carrier status carries a severe risk of carbamazepine-induced Stevens-Johnson syndrome / TEN.',
        mechanismSummary: 'Carbamazepine interacts with the HLA-B*15:02 immune receptor to provoke cytotoxic T-cell-mediated epidermal necrosis (SJS/TEN).',
        clinicalImplications: 'High risk of life-threatening Stevens-Johnson syndrome (SJS) and toxic epidermal necrolysis (TEN).',
        prescribingGuidance: 'Per CPIC 2017 Carbamazepine Guideline (Strong recommendation) and FDA Tegretol Boxed Warning: DO NOT initiate carbamazepine in carbamazepine-naive HLA-B*15:02 carriers; choose a non-aromatic anticonvulsant alternative (avoid oxcarbazepine/phenytoin as well).',
        patientQuestion: 'Given my positive HLA-B*15:02 test, which non-aromatic alternative medication should we choose instead of carbamazepine?',
        cpicLevel: 'CPIC Level A · Strong Recommendation (FDA Boxed Warning)', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        secondaryGenes: secondary, evidenceCategory: 'cpic_guideline',
      });
    }
    if (hlaAPos) {
      return withContext({
        medicationName, genericKey, gene: 'HLA-A*31:01', geneRole: 'hla_immune_risk', drugRole: 'immune_hypersensitivity',
        phenotype: 'HLA Positive / Carrier', genotype: hlaA!.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative', pharmacokineticDirection: 'immune_mediated_hypersensitivity',
        badgeLabel: 'HLA-A*31:01 Positive · Severe Cutaneous Reaction Risk',
        headline: 'HLA-A*31:01 carrier status elevates risk of carbamazepine-induced DRESS and cutaneous hypersensitivity.',
        mechanismSummary: 'HLA-A*31:01 is an immune risk marker associated with carbamazepine-induced DRESS, maculopapular exanthema, and SJS/TEN.',
        clinicalImplications: 'Increased risk of severe cutaneous adverse reactions (SCAR / DRESS).',
        prescribingGuidance: 'Per CPIC 2017 Carbamazepine Guideline (Strong recommendation): in carbamazepine-naive patients, select an alternative therapy if available.',
        patientQuestion: 'Given my positive HLA-A*31:01 marker, is there a safer alternative to carbamazepine?',
        cpicLevel: 'CPIC Level A · Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        secondaryGenes: secondary, evidenceCategory: 'cpic_guideline',
      });
    }
  }

  // =========================================================================
  // VERIFIED SSRI / SNRI SPECIFIC RULES: SERTRALINE, PAROXETINE, VENLAFAXINE
  // =========================================================================
  if (genericKey === 'sertraline') {
    if (pheno === 'Poor Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'CYP2C19', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'CYP2C19 Poor Metabolizer · Lower Starting Dose / Alternative',
        headline: 'CYP2C19 poor metabolism increases sertraline plasma exposure and dose-related adverse effect risk.',
        mechanismSummary: `Sertraline is cleared substantially by CYP2C19. Poor Metabolizer status${genoDisplay} reduces clearance and raises systemic exposure.`,
        clinicalImplications: 'Higher plasma concentrations may increase gastrointestinal and CNS adverse effects.',
        prescribingGuidance: 'Per CPIC 2023 SSRI Guideline (Moderate recommendation): consider a lower starting dose, slower titration schedule, and 50% reduction of standard maintenance dose, or select an alternative antidepressant not predominantly metabolized by CYP2C19.',
        patientQuestion: 'Should we use a lower starting and maintenance dose of sertraline based on my CYP2C19 poor metabolizer result?',
        cpicLevel: 'CPIC Level A · Moderate Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
    if (pheno === 'Intermediate Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'CYP2C19', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'caution_monitor', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'CYP2C19 Intermediate Metabolizer · Slower Titration',
        headline: 'CYP2C19 intermediate metabolism modestly increases sertraline exposure.',
        mechanismSummary: `CYP2C19 Intermediate Metabolizer status${genoDisplay} modestly reduces sertraline clearance.`,
        clinicalImplications: 'Slightly higher plasma exposure; monitor tolerability during titration.',
        prescribingGuidance: 'Per CPIC 2023 SSRI Guideline (Optional recommendation): initiate therapy with recommended starting dose; consider slower titration and lower maintenance dose than normal metabolizers.',
        patientQuestion: 'Should we titrate sertraline more gradually given my CYP2C19 intermediate metabolizer status?',
        cpicLevel: 'CPIC Level A · Optional Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
  }

  if (genericKey === 'paroxetine') {
    if (pheno === 'Ultrarapid Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'CYP2D6', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'avoid_or_alternative', pharmacokineticDirection: 'lowered_exposure_efficacy_concern',
        badgeLabel: 'CYP2D6 Ultrarapid Metabolizer · Lowered Exposure',
        headline: 'CYP2D6 ultrarapid metabolism lowers paroxetine plasma levels and increases risk of treatment failure.',
        mechanismSummary: `Paroxetine is cleared primarily by CYP2D6. Ultrarapid Metabolizer status${genoDisplay} accelerates clearance and can produce low or undetectable plasma concentrations.`,
        clinicalImplications: 'Increased risk of inadequate antidepressant efficacy.',
        prescribingGuidance: 'Per CPIC 2023 SSRI Guideline (Strong recommendation): select an alternative antidepressant not predominantly metabolized by CYP2D6.',
        patientQuestion: 'Should we consider an alternative antidepressant since CYP2D6 ultrarapid metabolism may reduce paroxetine efficacy?',
        cpicLevel: 'CPIC Level A · Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
    if (pheno === 'Poor Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'CYP2D6', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
        badgeLabel: 'CYP2D6 Poor Metabolizer · 50% Reduction / Alternative',
        headline: 'CYP2D6 poor metabolism substantially elevates paroxetine exposure.',
        mechanismSummary: `Paroxetine is cleared primarily by CYP2D6 (and inhibits CYP2D6). Poor Metabolizer status${genoDisplay} increases systemic exposure.`,
        clinicalImplications: 'Increased risk of dose-dependent adverse effects.',
        prescribingGuidance: 'Per CPIC 2023 SSRI Guideline (Moderate recommendation): consider an alternative antidepressant not predominantly metabolized by CYP2D6, or consider a lower starting dose and 50% reduction of standard maintenance dose.',
        patientQuestion: 'Should we reduce my paroxetine dose or choose a non-CYP2D6 alternative?',
        cpicLevel: 'CPIC Level A · Moderate Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
  }

  if (genericKey === 'venlafaxine') {
    if (pheno === 'Poor Metabolizer') {
      return withContext({
        medicationName, genericKey, gene: 'CYP2D6', geneRole, drugRole: 'active_parent_with_active_metabolite', phenotype: pheno, genotype: status.genotype,
        isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
        clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'altered_parent_metabolite_ratio',
        badgeLabel: 'CYP2D6 Poor Metabolizer · Altered Venlafaxine/ODV Ratio',
        headline: 'CYP2D6 poor metabolism reduces conversion of venlafaxine to O-desmethylvenlafaxine and raises parent-drug exposure.',
        mechanismSummary: `Venlafaxine is an active SNRI metabolized by CYP2D6 to its active metabolite O-desmethylvenlafaxine (ODV). In CYP2D6 Poor Metabolizers${genoDisplay}, parent venlafaxine accumulates while ODV decreases.`,
        clinicalImplications: 'Higher parent venlafaxine concentrations are associated with increased adverse effects and potentially altered efficacy.',
        prescribingGuidance: 'Per CPIC 2023 SNRI Guideline (Optional recommendation): consider a clinically appropriate alternative antidepressant not predominantly metabolized by CYP2D6.',
        patientQuestion: 'Does my CYP2D6 poor metabolizer result make an alternative antidepressant preferable to venlafaxine?',
        cpicLevel: 'CPIC Level A · Optional Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
        evidenceCategory: 'cpic_guideline',
      });
    }
  }

  // =========================================================================
  // EXPLICIT NON-ACTIONABLE / PK-ONLY RULES: FLUOXETINE & BUPROPION
  // (Phase 1 Requirement #3: A pharmacokinetic association is NOT itself an actionable prescribing recommendation)
  // =========================================================================
  // CPIC 2023: CYP2D6 changes the fluoxetine/norfluoxetine ratio but evidence
  // does not establish genotype-based dose guidance for the combined active moieties.
  if (genericKey === 'fluoxetine') {
    return withContext({
      medicationName, genericKey, gene: primaryGene, geneRole, drugRole: 'active_parent_with_active_metabolite',
      phenotype: pheno, genotype: status.genotype, isTested: true, hasConflict: false,
      isActionable: false, isAbsoluteContraindication: false, clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'altered_parent_metabolite_ratio',
      badgeLabel: 'CYP2D6 · No Genotype-Based Dose Recommendation',
      headline: 'Fluoxetine and norfluoxetine are both active; CYP2D6 alone cannot predict total active exposure.',
      mechanismSummary: 'CYP2D6 may change the ratio of fluoxetine to norfluoxetine. A parent-only PBPK model is not applicable to this active-metabolite system. Note: fluoxetine is also a strong CYP2D6 and CYP2C19 inhibitor capable of causing drug-drug phenoconversion with co-prescribed substrates.',
      clinicalImplications: 'CPIC 2023 provides no CYP2D6-based dosing recommendation for fluoxetine (CPIC Level C). This is not evidence of safety; assess clinical history, drug interactions, and symptoms separately.',
      prescribingGuidance: 'Review standard labeling, strong CYP2D6/CYP2C19 inhibitor interactions, and individual clinical factors with the prescriber or pharmacist.',
      patientQuestion: 'Could interacting medications, clinical history, or measured drug levels explain a tolerability concern with fluoxetine?',
      cpicLevel: 'CPIC Level C · No Recommendation',
      guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      evidenceCategory: 'pharmacokinetic_research_only',
    });
  }

  // Bupropion + CYP2B6: PK association only (active metabolite hydroxybupropion), NOT an actionable CPIC recommendation
  if (genericKey === 'bupropion') {
    return withContext({
      medicationName, genericKey, gene: 'CYP2B6', geneRole: 'metabolic_enzyme', drugRole: 'active_parent_with_active_metabolite',
      phenotype: pheno, genotype: status.genotype, isTested: true, hasConflict: false,
      isActionable: false, isAbsoluteContraindication: false, clinicalActionTier: 'informational_pk_only',
      pharmacokineticDirection: 'altered_parent_metabolite_ratio',
      badgeLabel: `CYP2B6 ${pheno} · PK Research Association Only (No CPIC Dosing Guideline)`,
      headline: 'CYP2B6 variants alter bupropion-to-hydroxybupropion ratios, but no CPIC genotype-based prescribing recommendation exists.',
      mechanismSummary: `Bupropion is converted primarily by CYP2B6 to its major active metabolite hydroxybupropion (plus other non-CYP2B6 pathways). Although CYP2B6 ${pheno}${genoDisplay} is associated with altered hydroxybupropion formation in pharmacokinetic studies, both parent drug and active metabolites contribute to pharmacology, and a pharmacokinetic association alone does not establish a genotype-based prescribing recommendation. Independently, bupropion is a strong CYP2D6 inhibitor (FDA Section 7).`,
      clinicalImplications: 'Not an actionable CPIC prescribing recommendation or clinical contraindication. Evaluate seizure risk factors, FDA contraindications (seizure disorder, eating disorders), and CYP2D6 drug-drug interactions separately.',
      prescribingGuidance: 'Follow standard FDA prescribing information for bupropion; do not alter bupropion dosing solely on CYP2B6 genotype without clinical indication. Review co-prescribed CYP2D6 substrates for drug-drug interactions.',
      patientQuestion: 'Since CYP2B6 and bupropion is only a pharmacokinetic research association, should we focus on FDA seizure precautions and CYP2D6 drug interactions instead?',
      cpicLevel: 'PharmGKB PK Association Only · No CPIC Prescribing Recommendation',
      guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
      evidenceCategory: 'pharmacokinetic_research_only',
    });
  }

  // =========================================================================
  // NO GENERIC PGX FALLBACK: Require verified drug-specific & phenotype-specific guidance!
  // Any tested drug-gene combination without an explicit actionable rule above returns
  // non-actionable standard/informational status rather than fabricating CPIC guidance.
  // =========================================================================
  if (status.isActionableVariant) {
    return withContext({
      medicationName,
      genericKey,
      gene: primaryGene,
      geneRole,
      drugRole,
      phenotype: pheno,
      genotype: status.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'informational_pk_only',
      pharmacokineticDirection: 'unknown_or_conflicting',
      badgeLabel: `${primaryGene} ${pheno} · No Verified Drug-Specific Rule Enabled`,
      headline: `No verified drug-specific CPIC/FDA actionable recommendation is enabled for ${medicationName} with ${primaryGene} ${pheno}.`,
      mechanismSummary: `Although ${primaryGene} ${pheno}${genoDisplay} was reported, this screening tool requires a verified drug-specific and phenotype-specific CPIC/FDA guideline rule before issuing an actionable prescribing finding.`,
      clinicalImplications: 'This does not guarantee safety or absence of interaction; consult current CPIC guidelines and FDA prescribing information with a pharmacist or prescriber.',
      prescribingGuidance: `Review current FDA prescribing information and ClinPGx/CPIC guidance for ${medicationName} with your prescriber or clinical pharmacist.`,
      patientQuestion: `Does current CPIC or FDA labeling have specific guidance for ${medicationName} given my ${primaryGene} ${pheno} result?`,
      cpicLevel: 'Informational Only · No Verified Actionable Rule Enabled',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      evidenceCategory: 'pharmacokinetic_research_only',
    });
  }

  return withContext({
    medicationName,
    genericKey,
    gene: primaryGene,
    geneRole,
    drugRole,
    phenotype: pheno,
    genotype: status.genotype,
    isTested: true,
    hasConflict: false,
    isActionable: false,
    isAbsoluteContraindication: false,
    clinicalActionTier: 'standard_use',
    pharmacokineticDirection: 'normal_expected_exposure',
    badgeLabel: `${primaryGene} ${pheno} · Standard Dosing`,
    headline: `Expected ${medicationName} response for ${primaryGene} ${pheno} within screening coverage.`,
    mechanismSummary: `${primaryGene} ${pheno}${genoDisplay} supports expected processing of ${medicationName}.`,
    clinicalImplications: `No pharmacogenomic dose modification indicated from ${primaryGene} alone; this is not a guarantee of safety.`,
    prescribingGuidance: 'Follow standard FDA label-recommended dosing and clinical monitoring.',
    patientQuestion: `My ${primaryGene} result is typical for ${medicationName}; are there any non-genetic interactions we should monitor?`,
    cpicLevel: 'Standard Dosing Control',
    guidelineCitation,
    guidelineVersion,
    guidelineUrl,
    fdaLabelReference,
    evidenceCategory: 'cpic_guideline',
  });
}

// =========================================================================
// SUPPORTED PHENOCONVERSION ADVISORIES (NEVER ALTERS INHERITED GENOTYPE)
// Grounded in FDA Table of Clinical CYP Inhibitors/Inducers & Substrates
// =========================================================================
const STRONG_INHIBITORS_BY_ENZYME: Record<string, { drug: string; display: string; strength: 'strong_inhibition' | 'moderate_inhibition' }[]> = {
  CYP2D6: [
    { drug: 'fluoxetine', display: 'Fluoxetine (Prozac)', strength: 'strong_inhibition' },
    { drug: 'paroxetine', display: 'Paroxetine (Paxil)', strength: 'strong_inhibition' },
    { drug: 'bupropion', display: 'Bupropion (Wellbutrin)', strength: 'strong_inhibition' },
  ],
  CYP2C19: [
    { drug: 'fluoxetine', display: 'Fluoxetine (Prozac)', strength: 'strong_inhibition' },
    { drug: 'omeprazole', display: 'Omeprazole (Prilosec)', strength: 'moderate_inhibition' },
    { drug: 'fluconazole', display: 'Fluconazole (Diflucan)', strength: 'strong_inhibition' },
  ],
  CYP3A4: [
    { drug: 'clarithromycin', display: 'Clarithromycin (Biaxin)', strength: 'strong_inhibition' },
  ],
};

const PHENOCONVERSION_SUBSTRATES_BY_ENZYME: Record<string, { drug: string; display: string; role: 'prodrug' | 'active_parent' }[]> = {
  CYP2D6: [
    { drug: 'codeine', display: 'Codeine', role: 'prodrug' },
    { drug: 'tramadol', display: 'Tramadol', role: 'prodrug' },
    { drug: 'metoprolol', display: 'Metoprolol', role: 'active_parent' },
    { drug: 'venlafaxine', display: 'Venlafaxine', role: 'active_parent' },
    { drug: 'atomoxetine', display: 'Atomoxetine', role: 'active_parent' },
    { drug: 'nortriptyline', display: 'Nortriptyline', role: 'active_parent' },
  ],
  CYP2C19: [
    { drug: 'clopidogrel', display: 'Clopidogrel (Plavix)', role: 'prodrug' },
    { drug: 'escitalopram', display: 'Escitalopram (Lexapro)', role: 'active_parent' },
    { drug: 'citalopram', display: 'Citalopram (Celexa)', role: 'active_parent' },
  ],
  CYP3A4: [
    { drug: 'simvastatin', display: 'Simvastatin (Zocor)', role: 'active_parent' },
    { drug: 'alprazolam', display: 'Alprazolam (Xanax)', role: 'active_parent' },
  ],
};

/**
 * Evaluates supported drug-induced phenoconversion advisories where a co-prescribed
 * strong/moderate CYP inhibitor may temporarily reduce functional enzyme activity below
 * what an inherited Normal or Intermediate genotype alone predicts.
 *
 * CRITICAL SAFEGUARD: Never alters the patient's inherited genotype or ResolvedGeneStatus!
 */
export function evaluatePhenoconversionAdvisories(
  medications: { name: string; genericName?: string }[],
  geneStatuses: Record<string, ResolvedGeneStatus>
): PhenoconversionAdvisory[] {
  const keys = new Set(
    (medications || []).map((m) => normalizeDrugGenericKey(m.name, m.genericName)).filter(Boolean)
  );
  const advisories: PhenoconversionAdvisory[] = [];

  for (const [enzyme, inhibitors] of Object.entries(STRONG_INHIBITORS_BY_ENZYME)) {
    const substrates = PHENOCONVERSION_SUBSTRATES_BY_ENZYME[enzyme] || [];
    const inherited = geneStatuses[enzyme];
    const inheritedPheno: CanonicalPhenotype = inherited?.phenotype || 'Not Tested';
    const inheritedGeno = inherited?.genotype || '';

    // Already inherited Poor Metabolizer has no remaining enzyme activity to phenoconvert downward
    if (inheritedPheno === 'Poor Metabolizer') continue;

    for (const inh of inhibitors) {
      if (!keys.has(inh.drug)) continue;
      for (const sub of substrates) {
        if (sub.drug === inh.drug || !keys.has(sub.drug)) continue;
        const mechanismText =
          sub.role === 'prodrug'
            ? `${inh.display} inhibits ${enzyme}, which can phenoconvert functional ${enzyme} activity downward and reduce bioactivation of the prodrug ${sub.display} (potentially diminishing efficacy).`
            : `${inh.display} inhibits ${enzyme}, which can phenoconvert functional ${enzyme} activity downward and raise systemic exposure of ${sub.display}.`;

        advisories.push({
          id: `phenoconv_${enzyme.toLowerCase()}_${inh.drug}_${sub.drug}`,
          substrateDrug: sub.display,
          perpetratorDrug: inh.display,
          enzyme,
          mechanism: inh.strength,
          inheritedGenotype: inheritedGeno,
          inheritedPhenotype: inheritedPheno,
          advisoryTitle: `${enzyme} Phenoconversion Advisory: ${inh.display} + ${sub.display}`,
          explanation: `${mechanismText} Inherited ${enzyme} status (${inheritedPheno}${inheritedGeno ? `, ${inheritedGeno}` : ''}) is preserved unchanged; phenoconversion describes reversible functional enzyme inhibition during co-administration.`,
          clinicalGuidance: `Review concomitant ${inh.display} and ${sub.display} with a pharmacist or prescriber; consider non-inhibiting or alternative-pathway therapy and clinical monitoring.`,
          evidenceSource: `FDA Table of Clinical CYP Inhibitors, Inducers, and Substrates (${enzyme}); FDA Prescribing Information Section 7 (Drug Interactions).`,
        });
      }
    }
  }

  return advisories;
}
