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
  | 'pharmacodynamic_target';

export type DrugPharmacologyRole =
  | 'active_parent_drug'
  | 'prodrug'
  | 'active_parent_with_active_metabolite'
  | 'transporter_substrate';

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
  | 'Not Tested'
  | 'Indeterminate / Conflicting';

export type ClinicalActionTier =
  | 'contraindicated'
  | 'avoid_or_alternative'
  | 'dose_adjustment_or_alternative'
  | 'caution_monitor'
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
  isTested: boolean;
  isActionableVariant: boolean;
  hasConflict: boolean;
  conflictSummary?: string;
  observations: { phenotype: CanonicalPhenotype; genotype: string; source: string }[];
  source: string;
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
  /** True ONLY when FDA labeling / CPIC explicitly designates a contraindication (e.g., codeine + CYP2D6 UM, fluorouracil + DPYD PM). */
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
}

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
  tegretol: 'carbamazepine',
  haldol: 'haloperidol',
  keppra: 'levetiracetam',
  dilantin: 'phenytoin',
  imuran: 'azathioprine',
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
  'VKORC1',
  'DPYD',
  'TPMT',
  'NUDT15',
];

export function getGeneFunctionalRole(gene: string): GeneFunctionalRole {
  const g = (gene || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (g.includes('SLCO1B1') || g.includes('OATP1B1') || g.includes('ABCG2')) {
    return 'hepatic_uptake_transporter';
  }
  if (g.includes('VKORC1')) {
    return 'pharmacodynamic_target';
  }
  return 'metabolic_enzyme';
}

export function getGeneFunctionalRoleLabel(gene: string): string {
  const role = getGeneFunctionalRole(gene);
  if (role === 'hepatic_uptake_transporter') {
    return 'Hepatic Uptake Transporter (OATP1B1)';
  }
  if (role === 'pharmacodynamic_target') {
    return 'Pharmacodynamic Target';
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
  ];

  for (const gen of knownGenerics) {
    if (combined.includes(gen)) return gen;
  }
  for (const [brand, gen] of Object.entries(BRAND_TO_GENERIC_MAP)) {
    if (combined.includes(brand)) return gen;
  }

  return cleanGen || cleanName;
}

export function resolveCanonicalGenePhenotype(
  gene: string,
  rawPhenotype?: string | null,
  rawGenotype?: string | null
): {
  phenotype: CanonicalPhenotype;
  genotype: string;
  isTested: boolean;
  isActionableVariant: boolean;
  geneRole: GeneFunctionalRole;
} {
  const cleanGene = (gene || '').toUpperCase().replace(/\s+/g, '');
  const geneRole = getGeneFunctionalRole(cleanGene);
  const p = (rawPhenotype || '').toLowerCase().trim();
  const g = (rawGenotype || '').toLowerCase().replace(/\s+/g, '');

  const isBlankOrUntested =
    (!p || p === 'not tested' || p === 'untested' || p === 'unknown' || p === 'n/a') &&
    (!g || g === 'nottested' || g === 'untested' || g === 'unknown' || g === 'n/a');

  if (isBlankOrUntested) {
    return {
      phenotype: 'Not Tested',
      genotype: '',
      isTested: false,
      isActionableVariant: false,
      geneRole,
    };
  }

  // CYP2C19: exact supported diplotypes only; no substring inference, invented
  // genotypes or automatic Normal Metabolizer for an unknown allele.
  if (cleanGene === 'CYP2C19') {
    const phenotypes: Record<string, CanonicalPhenotype> = {
      'normal metabolizer': 'Normal Metabolizer', normal: 'Normal Metabolizer',
      'extensive metabolizer': 'Normal Metabolizer', extensive: 'Normal Metabolizer',
      nm: 'Normal Metabolizer', em: 'Normal Metabolizer',
      'intermediate metabolizer': 'Intermediate Metabolizer', intermediate: 'Intermediate Metabolizer', im: 'Intermediate Metabolizer',
      'poor metabolizer': 'Poor Metabolizer', poor: 'Poor Metabolizer', pm: 'Poor Metabolizer',
      'rapid metabolizer': 'Rapid Metabolizer', rapid: 'Rapid Metabolizer', rm: 'Rapid Metabolizer',
      'ultrarapid metabolizer': 'Ultrarapid Metabolizer', ultrarapid: 'Ultrarapid Metabolizer', um: 'Ultrarapid Metabolizer',
      'ultra-rapid metabolizer': 'Ultrarapid Metabolizer',
    };
    const reported = Object.prototype.hasOwnProperty.call(phenotypes, p) ? phenotypes[p] : undefined;
    const genotypeMissing = !g || /^(unknown|n\/a|untested|nottested|unspecified|unspecifiedgenotype|notevaluated)$/.test(g);
    const phenotypeMissing = !p || /^(unknown|n\/a|not tested|untested|unspecified)$/.test(p);
    const alleles = g.split('/');
    const noFunction = new Set(['*2', '*3', '*4', '*5', '*6', '*7', '*8']);
    let inferred: CanonicalPhenotype | undefined;
    if (alleles.length === 2 && alleles.every(a => a === '*1' || a === '*17' || noFunction.has(a))) {
      const loss = alleles.filter(a => noFunction.has(a)).length;
      const increased = alleles.filter(a => a === '*17').length;
      inferred = loss === 2 ? 'Poor Metabolizer' : loss === 1 ? 'Intermediate Metabolizer'
        : increased === 2 ? 'Ultrarapid Metabolizer' : increased === 1 ? 'Rapid Metabolizer' : 'Normal Metabolizer';
    }
    const phenotype: CanonicalPhenotype =
      (!genotypeMissing && !inferred) || (!phenotypeMissing && !reported) ||
      (reported && inferred && reported !== inferred)
      ? 'Indeterminate / Conflicting'
      : inferred || reported || 'Indeterminate / Conflicting';
    return {
      phenotype, genotype: genotypeMissing ? '' : (rawGenotype || '').trim(),
      isTested: true, isActionableVariant: phenotype !== 'Normal Metabolizer' && phenotype !== 'Indeterminate / Conflicting',
      geneRole,
    };
  }

  // ---- 1. SLCO1B1 (Hepatic Uptake Transporter OATP1B1) ----
  if (geneRole === 'hepatic_uptake_transporter') {
    let phenotype: CanonicalPhenotype = 'Normal Function';
    let isActionableVariant = false;

    const isPoorGeno =
      g.includes('*5/*5') ||
      g.includes('*5/*15') ||
      g.includes('*15/*5') ||
      g.includes('*15/*15') ||
      g.includes('*5/*17') ||
      g.includes('*17/*5') ||
      g.includes('*15/*17') ||
      g.includes('*17/*15') ||
      g.includes('*17/*17') ||
      g === 'c/c' ||
      g.includes('521c/c') ||
      g.includes('c.521c/c');

    const isDecreasedGeno =
      !isPoorGeno &&
      (g.includes('*1/*5') ||
        g.includes('*5/*1') ||
        g.includes('*1/*15') ||
        g.includes('*15/*1') ||
        g.includes('*1/*17') ||
        g.includes('*17/*1') ||
        g.includes('*1a/*5') ||
        g.includes('*1b/*5') ||
        g === 't/c' ||
        g === 'c/t' ||
        g.includes('521t>c') ||
        g.includes('521t/c'));

    const isIncreasedGeno = g.includes('*14/*14') || g.includes('*1/*14') || g.includes('*14/*1');
    const isNormalGeno =
      g.includes('*1/*1') || g.includes('*1a/*1a') || g.includes('*1b/*1b') || g === 't/t';

    if (p.includes('poor') || p.includes('low function') || p.includes('no function') || p.includes('deficient')) {
      phenotype = 'Poor Function';
      isActionableVariant = true;
    } else if (p.includes('decreased') || p.includes('reduced') || p.includes('intermediate')) {
      phenotype = 'Decreased Function';
      isActionableVariant = true;
    } else if (p.includes('increased')) {
      phenotype = 'Increased Function';
      isActionableVariant = false;
    } else if (p.includes('normal') || p.includes('extensive') || p.includes('wild')) {
      phenotype = 'Normal Function';
      isActionableVariant = false;
    } else if (isPoorGeno) {
      phenotype = 'Poor Function';
      isActionableVariant = true;
    } else if (isDecreasedGeno) {
      phenotype = 'Decreased Function';
      isActionableVariant = true;
    } else if (isIncreasedGeno) {
      phenotype = 'Increased Function';
      isActionableVariant = false;
    } else if (isNormalGeno) {
      phenotype = 'Normal Function';
      isActionableVariant = false;
    }

    const cleanGeno =
      rawGenotype && rawGenotype.trim().length >= 2 && !/unspecified|unknown/i.test(rawGenotype)
        ? rawGenotype.trim()
        : phenotype === 'Poor Function'
          ? '*5/*5'
          : phenotype === 'Decreased Function'
            ? '*1/*5'
            : '*1/*1';

    return {
      phenotype,
      genotype: cleanGeno,
      isTested: true,
      isActionableVariant,
      geneRole,
    };
  }

  // ---- 2. VKORC1 (Pharmacodynamic Target) ----
  if (geneRole === 'pharmacodynamic_target') {
    let phenotype: CanonicalPhenotype = 'Normal Sensitivity';
    let isActionableVariant = false;
    if (p.includes('high') || g.includes('a/a') || g === 'aa') {
      phenotype = 'High Sensitivity';
      isActionableVariant = true;
    } else if (p.includes('intermediate') || p.includes('moderate') || g.includes('g/a') || g.includes('a/g')) {
      phenotype = 'Intermediate Sensitivity';
      isActionableVariant = true;
    } else {
      phenotype = 'Normal Sensitivity';
      isActionableVariant = false;
    }
    return {
      phenotype,
      genotype:
        (rawGenotype || '').trim() ||
        (phenotype === 'High Sensitivity' ? 'A/A' : phenotype === 'Intermediate Sensitivity' ? 'G/A' : 'G/G'),
      isTested: true,
      isActionableVariant,
      geneRole,
    };
  }

  // ---- 3. Metabolic Enzymes ----
  let phenotype: CanonicalPhenotype = 'Normal Metabolizer';
  let isActionableVariant = false;

  if (p.includes('ultrarapid') || p.includes('ultra-rapid') || p.includes('ultra rapid') || p === 'um') {
    phenotype = 'Ultrarapid Metabolizer';
    isActionableVariant = true;
  } else if (
    p.includes('poor') ||
    p.includes('deficient') ||
    p.includes('deficiency') ||
    p.includes('non-functional') ||
    p.includes('no-function') ||
    p.includes('no function') ||
    p.includes('loss of function') ||
    p === 'pm'
  ) {
    phenotype = 'Poor Metabolizer';
    isActionableVariant = true;
  } else if (p.includes('intermediate') || p.includes('reduced') || p.includes('decreased') || p === 'im') {
    phenotype = 'Intermediate Metabolizer';
    isActionableVariant = true;
  } else if (p.includes('rapid') || p === 'rm' || p.includes('increased')) {
    phenotype = 'Rapid Metabolizer';
    isActionableVariant = true;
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
    isActionableVariant = false;
  } else {
    if (cleanGene.includes('CYP2D6')) {
      if (
        /\*[12]x[n2-9]/i.test(g) ||
        /\*1\/\*1x/i.test(g) ||
        /\*1\/\*2x/i.test(g) ||
        /\*2\/\*2x/i.test(g) ||
        g.includes('duplication') ||
        g.includes('x2') ||
        g.includes('x3') ||
        g.includes('xn')
      ) {
        phenotype = 'Ultrarapid Metabolizer';
        isActionableVariant = true;
      } else if (
        g.includes('*4/*4') ||
        g.includes('*3/*4') ||
        g.includes('*4/*3') ||
        g.includes('*4/*5') ||
        g.includes('*5/*4') ||
        g.includes('*5/*5') ||
        g.includes('*4/*6') ||
        g.includes('*6/*4') ||
        g.includes('*3/*3') ||
        g.includes('*6/*6')
      ) {
        phenotype = 'Poor Metabolizer';
        isActionableVariant = true;
      } else if (
        g.includes('*1/*4') ||
        g.includes('*4/*1') ||
        g.includes('*1/*5') ||
        g.includes('*2/*4') ||
        g.includes('*1/*3') ||
        g.includes('*1/*6') ||
        g.includes('*4/*41') ||
        g.includes('*1/*41') ||
        g.includes('*4/*10') ||
        g.includes('*10/*10') ||
        g.includes('*41/*41') ||
        g.includes('*4+*68')
      ) {
        phenotype = 'Intermediate Metabolizer';
        isActionableVariant = true;
      } else {
        phenotype = 'Normal Metabolizer';
        isActionableVariant = false;
      }
    } else if (cleanGene.includes('CYP2C9')) {
      if (g.includes('*3/*3') || g.includes('*2/*3') || g.includes('*3/*2') || g.includes('*2/*2')) {
        phenotype = 'Poor Metabolizer';
        isActionableVariant = true;
      } else if (g.includes('*1/*2') || g.includes('*2/*1') || g.includes('*1/*3') || g.includes('*3/*1')) {
        phenotype = 'Intermediate Metabolizer';
        isActionableVariant = true;
      } else {
        phenotype = 'Normal Metabolizer';
        isActionableVariant = false;
      }
    } else if (cleanGene.includes('CYP2B6')) {
      if (g.includes('*6/*6') || g.includes('*6/*18') || g.includes('*18/*18')) {
        phenotype = 'Poor Metabolizer';
        isActionableVariant = true;
      } else if (g.includes('*1/*6') || g.includes('*6/*1') || g.includes('*1/*18')) {
        phenotype = 'Intermediate Metabolizer';
        isActionableVariant = true;
      } else if (g.includes('*4/*4')) {
        phenotype = 'Ultrarapid Metabolizer';
        isActionableVariant = true;
      } else if (g.includes('*1/*4')) {
        phenotype = 'Rapid Metabolizer';
        isActionableVariant = true;
      } else {
        phenotype = 'Normal Metabolizer';
        isActionableVariant = false;
      }
    } else {
      if (
        g.includes('*2/*2') ||
        g.includes('*3/*3') ||
        g.includes('*4/*4') ||
        g.includes('*2a') ||
        g.includes('c.1905+1g>a')
      ) {
        phenotype = 'Poor Metabolizer';
        isActionableVariant = true;
      } else if (g.includes('*1/*2') || g.includes('*1/*3') || g.includes('*1/*22') || g.includes('*1/*3a')) {
        phenotype = 'Intermediate Metabolizer';
        isActionableVariant = true;
      } else if (g.includes('*1f/*1f')) {
        phenotype = 'Rapid Metabolizer';
        isActionableVariant = true;
      } else {
        phenotype = 'Normal Metabolizer';
        isActionableVariant = false;
      }
    }
  }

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
          : cleanGene.includes('DPYD')
            ? '*2A/*2A'
            : cleanGene.includes('CYP2B6')
              ? '*6/*6'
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

  return {
    phenotype,
    genotype: cleanGenotype,
    isTested: true,
    isActionableVariant,
    geneRole,
  };
}

export function resolveGeneStatusWithConflictDetection(
  gene: string,
  observations: GenePhenotypeObservation[]
): ResolvedGeneStatus {
  const cleanGene = (gene || '').toUpperCase().replace(/\s+/g, '');
  const geneRole = getGeneFunctionalRole(cleanGene);

  const validObs: { phenotype: CanonicalPhenotype; genotype: string; source: string; isActionable: boolean }[] = [];
  for (const obs of observations) {
    const resolved = resolveCanonicalGenePhenotype(cleanGene, obs.reportedPhenotype, obs.reportedGenotype);
    if (!resolved.isTested) continue;
    validObs.push({
      phenotype: resolved.phenotype,
      genotype: resolved.genotype,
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
  if (distinctPhenotypes.size > 1 || distinctPhenotypes.has('Indeterminate / Conflicting')) {
    const summaryParts = validObs.map(
      (o) => `${o.source}: ${o.phenotype}${o.genotype ? ` (${o.genotype})` : ''}`
    );
    return {
      gene: cleanGene,
      geneRole,
      phenotype: 'Indeterminate / Conflicting',
      genotype: validObs.map((o) => o.genotype).filter(Boolean).join(' vs. '),
      isTested: true,
      isActionableVariant: false,
      hasConflict: true,
      conflictSummary: `Unresolved or conflicting ${cleanGene} results detected (${summaryParts.join(' vs. ')}). Clinical laboratory verification is required before acting on ${cleanGene} dosing guidance.`,
      observations: validObs.map(({ phenotype, genotype, source }) => ({ phenotype, genotype, source })),
      source: 'Conflicting Laboratory Reports',
    };
  }

  const primary = validObs[0];
  return {
    gene: cleanGene,
    geneRole,
    phenotype: primary.phenotype,
    genotype: primary.genotype,
    isTested: true,
    isActionableVariant: primary.isActionable,
    hasConflict: false,
    observations: validObs.map(({ phenotype, genotype, source }) => ({ phenotype, genotype, source })),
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
    case 'warfarin':
      return {
        genericKey,
        primaryGene: 'CYP2C9',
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
          'CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Antidepressant / Psychiatric Therapy (Bousman et al., 2023; Brown et al., 2019)',
        guidelineVersion: 'CPIC 2023 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
        fdaLabelReference: 'FDA Prescribing Information & FDA Table of Pharmacogenetic Associations',
      };
    case 'bupropion':
      return {
        genericKey,
        primaryGene: 'CYP2B6',
        drugRole: 'active_parent_with_active_metabolite',
        guidelineCitation:
          'PharmGKB Clinical Annotation for CYP2B6 and Bupropion (PA448687); FDA Prescribing Information (CYP2B6 metabolism & potent CYP2D6 inhibition)',
        guidelineVersion: 'PharmGKB / FDA Labeling',
        guidelineUrl: 'https://www.pharmgkb.org/chemical/PA448687',
        fdaLabelReference:
          'FDA Wellbutrin (bupropion) Prescribing Information — Clinical Pharmacology & Section 7 Drug Interactions (CYP2D6 Inhibition)',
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
        drugRole: 'prodrug',
        guidelineCitation:
          'CPIC Guideline for Thiopurines and TPMT and NUDT15 (Relling et al., Clin Pharmacol Ther. 2019;105(5):1095-1105)',
        guidelineVersion: 'CPIC 2018 Update',
        guidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-thiopurines-and-tpmt/',
        fdaLabelReference:
          'FDA Imuran (azathioprine) / Purinethol (mercaptopurine) Prescribing Information — Warnings and Precautions',
      };
    default:
      return null;
  }
}

export function evaluateDrugSpecificPgx(
  medicationName: string,
  genericName: string | undefined,
  geneStatuses: Record<string, ResolvedGeneStatus>
): ClinicalPgxEvaluation | null {
  const target = getPharmacogeneForMedication(medicationName, genericName);
  if (!target) return null;

  const { genericKey, primaryGene, drugRole, guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference } =
    target;
  const geneRole = getGeneFunctionalRole(primaryGene);
  const status = geneStatuses[primaryGene];

  // 1. Untested gene / missing DNA data
  if (!status || !status.isTested || status.phenotype === 'Not Tested') {
    return {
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
          ? `${medicationName} relies on the ${primaryGene} (OATP1B1) hepatic uptake transporter, which is not yet tested in the uploaded records.`
          : genericKey === 'fluoxetine'
            ? 'CYP2D6 status is not documented. CPIC 2023 does not recommend genotype-based fluoxetine dosing.'
            : `${medicationName} has established CPIC pharmacogenomic guidance for ${primaryGene}, which is not yet tested in the uploaded records.`,
      clinicalImplications:
        'Without a verified genetic test result for this gene, pharmacogenomic dose adjustments cannot be determined. Standard prescribing information applies unless clinical testing is ordered.',
      prescribingGuidance: `Consider discussing whether clinical ${primaryGene} genotyping is appropriate with your prescriber or pharmacist.`,
      patientQuestion: `Would a clinical ${primaryGene} pharmacogenomic test help inform my ${medicationName} therapy?`,
      cpicLevel: genericKey === 'fluoxetine' ? 'CPIC Level C · No Recommendation' : 'CPIC Level A (Gene Not Tested)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
    };
  }

  // 2. Conflicting lab results for this gene
  if (status.hasConflict || status.phenotype === 'Indeterminate / Conflicting') {
    return {
      medicationName,
      genericKey,
      gene: primaryGene,
      geneRole,
      drugRole,
      phenotype: 'Indeterminate / Conflicting',
      genotype: status.genotype,
      isTested: true,
      hasConflict: true,
      isActionable: false,
      isAbsoluteContraindication: false,
      clinicalActionTier: 'conflicting_results',
      pharmacokineticDirection: 'unknown_or_conflicting',
      badgeLabel: `Conflicting ${primaryGene} Results`,
      headline: `Conflicting ${primaryGene} laboratory results prevent automated pharmacogenomic dosing guidance for ${medicationName}.`,
      mechanismSummary:
        status.conflictSummary ||
        `Multiple uploaded records report inconsistent ${primaryGene} phenotypes (${status.genotype}).`,
      clinicalImplications:
        'Because different records report conflicting phenotypes for the same gene, automated dosing or avoidance recommendations are withheld until the authoritative CLIA/CAP laboratory report is confirmed.',
      prescribingGuidance:
        'Verify the original clinical pharmacogenomics lab report with your physician or pharmacist before making any medication or dose changes.',
      patientQuestion: `My uploaded records list conflicting ${primaryGene} results — which clinical lab result should guide my ${medicationName} prescription?`,
      cpicLevel: 'Verification Required (Conflicting Data)',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
      conflictDetails: status.conflictSummary,
    };
  }

  const pheno = status.phenotype;
  const genoDisplay = status.genotype ? ` (${status.genotype})` : '';

  // =========================================================================
  // RULE SET 1: ESCITALOPRAM + CYP2C19 (Active Parent Drug)
  // =========================================================================
  if (genericKey === 'escitalopram') {
    if (pheno === 'Ultrarapid Metabolizer') {
      return {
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
      };
    }

    if (pheno === 'Rapid Metabolizer') {
      return {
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
      };
    }

    if (pheno === 'Poor Metabolizer') {
      return {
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
      };
    }

    if (pheno === 'Intermediate Metabolizer') {
      return {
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
        mechanismSummary: `Escitalopram is an active parent drug primarily metabolized by CYP2C19. CYP2C19 Intermediate Metabolizer status${genoDisplay} modestly decreases clearance, leading to slightly higher plasma concentrations.`,
        clinicalImplications:
          'Slightly increased exposure may raise sensitivity to dose-dependent adverse effects during dose escalation.',
        prescribingGuidance:
          'Per CPIC 2023 SSRI Guideline (Moderate recommendation): initiate therapy with the recommended starting dose; consider a slower titration schedule and lower maintenance dose than normal metabolizers.',
        patientQuestion:
          'Should we use a slower titration or lower maintenance dose of escitalopram based on my CYP2C19 intermediate metabolizer status?',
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
    };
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

  if (genericKey === 'warfarin' && (pheno === 'Poor Metabolizer' || pheno === 'Intermediate Metabolizer')) {
    return {
      medicationName, genericKey, gene: 'CYP2C9', geneRole, drugRole, phenotype: pheno, genotype: status.genotype,
      isTested: true, hasConflict: false, isActionable: true, isAbsoluteContraindication: false,
      clinicalActionTier: 'dose_adjustment_or_alternative', pharmacokineticDirection: 'increased_exposure_adverse_effect_concern',
      badgeLabel: `CYP2C9 ${pheno} · Lower Dose Requirement`,
      headline: `CYP2C9 ${pheno.toLowerCase()} reduces S-warfarin clearance, increasing bleeding risk if given standard doses.`,
      mechanismSummary: `S-warfarin (the more potent enantiomer) is cleared primarily by CYP2C9. ${pheno} status${genoDisplay} slows clearance and prolongs INR response.`,
      clinicalImplications: 'Higher bleeding risk and supratherapeutic INR at standard initiation doses.',
      prescribingGuidance: 'Per CPIC 2017 Warfarin Guideline and FDA Pharmacogenomics Dosing Table: initiate at a reduced warfarin dose calculated using CYP2C9/VKORC1 dosing algorithms and monitor INR closely.',
      patientQuestion: 'Should my warfarin starting or maintenance dose be guided by my CYP2C9 result and frequent INR monitoring?',
      cpicLevel: 'CPIC Level A · Strong Recommendation', guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
    };
  }

  if (genericKey === 'atorvastatin' && (pheno === 'Poor Function' || pheno === 'Decreased Function')) {
    return {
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
    };
  }

  if (genericKey === 'capecitabine' || genericKey === 'fluorouracil') {
    if (pheno === 'Poor Metabolizer') {
      return {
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
      };
    }
  }

  // CPIC 2023: CYP2D6 changes the fluoxetine/norfluoxetine ratio but evidence
  // does not establish genotype-based dose guidance for the combined active moieties.
  if (genericKey === 'fluoxetine') {
    return {
      medicationName, genericKey, gene: primaryGene, geneRole, drugRole,
      phenotype: pheno, genotype: status.genotype, isTested: true, hasConflict: false,
      isActionable: false, isAbsoluteContraindication: false, clinicalActionTier: 'standard_use',
      pharmacokineticDirection: 'altered_parent_metabolite_ratio',
      badgeLabel: 'CYP2D6 · No Genotype-Based Dose Recommendation',
      headline: 'Fluoxetine and norfluoxetine are both active; CYP2D6 alone cannot predict total active exposure.',
      mechanismSummary: 'CYP2D6 may change the ratio of fluoxetine to norfluoxetine. A parent-only PBPK model is not applicable to this active-metabolite system.',
      clinicalImplications: 'CPIC 2023 provides no CYP2D6-based dosing recommendation for fluoxetine. This is not evidence of safety; assess clinical history, drug interactions and symptoms separately.',
      prescribingGuidance: 'Review standard labeling and individual clinical factors with the prescriber or pharmacist.',
      patientQuestion: 'Could interacting medications or measured drug levels explain a tolerability concern?',
      cpicLevel: 'CPIC Level C · No Recommendation',
      guidelineCitation, guidelineVersion, guidelineUrl, fdaLabelReference,
    };
  }

  // Generic safe fallback for other cataloged PGx medications (sertraline, paroxetine, fluoxetine, venlafaxine, bupropion, TPMT)
  if (status.isActionableVariant) {
    const isUltraOrRapid = pheno === 'Ultrarapid Metabolizer' || pheno === 'Rapid Metabolizer';
    return {
      medicationName,
      genericKey,
      gene: primaryGene,
      geneRole,
      drugRole,
      phenotype: pheno,
      genotype: status.genotype,
      isTested: true,
      hasConflict: false,
      isActionable: true,
      isAbsoluteContraindication: false,
      clinicalActionTier:
        pheno === 'Poor Metabolizer' || pheno === 'Ultrarapid Metabolizer'
          ? 'dose_adjustment_or_alternative'
          : 'caution_monitor',
      pharmacokineticDirection: isUltraOrRapid
        ? 'lowered_exposure_efficacy_concern'
        : 'increased_exposure_adverse_effect_concern',
      badgeLabel: `${primaryGene} ${pheno} · Actionable PGx Guidance`,
      headline: `${primaryGene} ${pheno.toLowerCase()} may alter systemic exposure to ${medicationName}.`,
      mechanismSummary: isUltraOrRapid
        ? `${primaryGene} ${pheno}${genoDisplay} increases enzymatic clearance of ${medicationName}, potentially lowering plasma concentrations and therapeutic effect.`
        : `${primaryGene} ${pheno}${genoDisplay} reduces enzymatic clearance of ${medicationName}, potentially increasing systemic exposure and dose-dependent side effects.`,
      clinicalImplications: isUltraOrRapid
        ? 'Potential reduced therapeutic efficacy at standard dosing; evaluate clinical response.'
        : 'Potential increased sensitivity to dose-dependent adverse effects; review dosing or alternatives.',
      prescribingGuidance: `Review ${guidelineVersion} and FDA prescribing information for ${medicationName} with your prescriber or clinical pharmacist regarding dose adjustment or alternative selection.`,
      patientQuestion: `How does my ${primaryGene} ${pheno} result affect my ${medicationName} dosing or medication choice?`,
      cpicLevel: 'CPIC / FDA Actionable Guidance',
      guidelineCitation,
      guidelineVersion,
      guidelineUrl,
      fdaLabelReference,
    };
  }

  return {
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
    headline: `Expected ${medicationName} response for ${primaryGene} ${pheno}.`,
    mechanismSummary: `${primaryGene} ${pheno}${genoDisplay} supports expected processing of ${medicationName}.`,
    clinicalImplications: `No pharmacogenomic dose modification indicated from ${primaryGene} alone.`,
    prescribingGuidance: 'Follow standard FDA label-recommended dosing and clinical monitoring.',
    patientQuestion: `My ${primaryGene} result is typical for ${medicationName}; are there any non-genetic interactions we should monitor?`,
    cpicLevel: 'Standard Dosing Control',
    guidelineCitation,
    guidelineVersion,
    guidelineUrl,
    fdaLabelReference,
  };
}
