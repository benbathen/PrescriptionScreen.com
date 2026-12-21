import { describe, it, expect } from 'vitest';
import {
  evaluateDrugSpecificPgx,
  evaluatePhenoconversionAdvisories,
  getGeneFunctionalRoleLabel,
  normalizeDrugGenericKey,
  resolveCanonicalGenePhenotype,
  resolvePatientGeneStatuses,
  type GenePhenotypeObservation,
  type ResolvedGeneStatus,
} from './clinical-pgx-rules';
import { PAN_PHARMACOPEIA_DRUGS } from './drug-interaction-database';
import { buildClinicalEvidenceSummary } from './clinical-evidence-summary';

function makeGeneStatus(
  gene: string,
  phenotype?: string,
  genotype?: string
): Record<string, ResolvedGeneStatus> {
  const obs: GenePhenotypeObservation[] = [
    {
      gene,
      reportedPhenotype: phenotype,
      reportedGenotype: genotype,
      source: 'Synthetic Lab Report',
    },
  ];
  return resolvePatientGeneStatuses(obs);
}

describe('Drug-Specific CPIC & FDA Pharmacogenomic Rules', () => {
  // 1. Escitalopram + CYP2C19 *17/*17 (Ultrarapid Metabolizer)
  it('Escitalopram + CYP2C19 *17/*17 (UM): describes lower plasma exposure & reduced efficacy, NOT impaired clearance or drug accumulation', () => {
    const genes = makeGeneStatus('CYP2C19', 'Ultrarapid Metabolizer', '*17/*17');
    const result = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', genes);

    expect(result).not.toBeNull();
    expect(result!.drugRole).toBe('active_parent_drug');
    expect(result!.gene).toBe('CYP2C19');
    expect(result!.phenotype).toBe('Ultrarapid Metabolizer');
    expect(result!.pharmacokineticDirection).toBe('lowered_exposure_efficacy_concern');
    expect(result!.isActionable).toBe(true);
    expect(result!.isAbsoluteContraindication).toBe(false);
    expect(result!.clinicalActionTier).toBe('avoid_or_alternative');

    const fullText = `${result!.mechanismSummary} ${result!.clinicalImplications} ${result!.prescribingGuidance}`;
    expect(fullText).toMatch(/lower|decreased|reduced.*exposure|faster/i);
    expect(fullText).toMatch(/treatment failure|reduced efficacy|alternative/i);
    // Regression guard against the live production bug:
    expect(fullText).not.toMatch(/impaired clearance/i);
    expect(fullText).not.toMatch(/accumulation/i);
    expect(result!.guidelineCitation).toMatch(/CPIC/i);
    expect(result!.guidelineVersion).toMatch(/2023/);
  });

  // 2. Escitalopram + CYP2C19 *2/*2 (Poor Metabolizer)
  it('Escitalopram + CYP2C19 *2/*2 (PM): describes increased systemic exposure and CPIC dosing guidance without declaring an automatic absolute contraindication', () => {
    const genes = makeGeneStatus('CYP2C19', 'Poor Metabolizer', '*2/*2');
    const result = evaluateDrugSpecificPgx('Lexapro', 'escitalopram', genes);

    expect(result).not.toBeNull();
    expect(result!.drugRole).toBe('active_parent_drug');
    expect(result!.phenotype).toBe('Poor Metabolizer');
    expect(result!.pharmacokineticDirection).toBe('increased_exposure_adverse_effect_concern');
    expect(result!.isActionable).toBe(true);
    expect(result!.isAbsoluteContraindication).toBe(false);
    expect(result!.clinicalActionTier).toBe('dose_adjustment_or_alternative');

    const fullText = `${result!.mechanismSummary} ${result!.clinicalImplications} ${result!.prescribingGuidance}`;
    expect(fullText).toMatch(/increased.*exposure|elevated.*exposure/i);
    expect(fullText).toMatch(/50%|10 mg/i);
    expect(fullText).toMatch(/(?:not|rather than) an automatic absolute contraindication/i);
    expect(result!.guidelineCitation).toMatch(/CPIC/i);
  });

  // 3. Clopidogrel + CYP2C19 *2/*2 (Poor Metabolizer)
  it('Clopidogrel + CYP2C19 *2/*2 (PM): identifies prodrug bioactivation failure, reduced active thiol metabolite, and potentially reduced antiplatelet effect', () => {
    const genes = makeGeneStatus('CYP2C19', 'Poor Metabolizer', '*2/*2');
    const result = evaluateDrugSpecificPgx('Plavix', 'clopidogrel', genes);

    expect(result).not.toBeNull();
    expect(result!.drugRole).toBe('prodrug');
    expect(result!.phenotype).toBe('Poor Metabolizer');
    expect(result!.pharmacokineticDirection).toBe('reduced_prodrug_bioactivation');
    expect(result!.isActionable).toBe(true);
    expect(result!.clinicalActionTier).toBe('avoid_or_alternative');

    const fullText = `${result!.mechanismSummary} ${result!.clinicalImplications} ${result!.prescribingGuidance}`;
    expect(fullText).toMatch(/prodrug/i);
    expect(fullText).toMatch(/formation of the active metabolite is.*reduced|reduced.*active.*metabolite|reduced formation/i);
    expect(fullText).toMatch(/antiplatelet/i);
    expect(fullText).toMatch(/prasugrel|ticagrelor/i);
    expect(result!.guidelineCitation).toMatch(/CPIC/i);
    expect(result!.fdaLabelReference).toMatch(/Boxed Warning/i);
  });

  // 4. Codeine + CYP2D6 *4/*4 (Poor Metabolizer)
  it('Codeine + CYP2D6 *4/*4 (PM): identifies prodrug bioactivation deficit, reduced morphine formation, and potentially inadequate analgesia', () => {
    const genes = makeGeneStatus('CYP2D6', 'Poor Metabolizer', '*4/*4');
    const result = evaluateDrugSpecificPgx('Codeine', 'codeine', genes);

    expect(result).not.toBeNull();
    expect(result!.drugRole).toBe('prodrug');
    expect(result!.phenotype).toBe('Poor Metabolizer');
    expect(result!.pharmacokineticDirection).toBe('reduced_prodrug_bioactivation');
    expect(result!.isActionable).toBe(true);
    expect(result!.clinicalActionTier).toBe('avoid_or_alternative');

    const fullText = `${result!.mechanismSummary} ${result!.clinicalImplications} ${result!.prescribingGuidance}`;
    expect(fullText).toMatch(/prodrug/i);
    expect(fullText).toMatch(/morphine/i);
    expect(fullText).toMatch(/inadequate(?:\s+or\s+absent)?\s+analgesia|lack of analgesia|reduced.*pain relief/i);
    expect(result!.guidelineCitation).toMatch(/CPIC/i);
  });

  // 5. Codeine + CYP2D6 Ultrarapid Metabolizer
  it('Codeine + CYP2D6 Ultrarapid Metabolizer (*1/*1xN): identifies increased morphine formation and life-threatening opioid toxicity / respiratory depression contraindication', () => {
    const genes = makeGeneStatus('CYP2D6', 'Ultrarapid Metabolizer', '*1/*1xN');
    const result = evaluateDrugSpecificPgx('Codeine', 'codeine', genes);

    expect(result).not.toBeNull();
    expect(result!.drugRole).toBe('prodrug');
    expect(result!.phenotype).toBe('Ultrarapid Metabolizer');
    expect(result!.pharmacokineticDirection).toBe('increased_active_metabolite_toxicity');
    expect(result!.isActionable).toBe(true);
    expect(result!.isAbsoluteContraindication).toBe(true);
    expect(result!.clinicalActionTier).toBe('contraindicated');

    const fullText = `${result!.mechanismSummary} ${result!.clinicalImplications} ${result!.prescribingGuidance}`;
    expect(fullText).toMatch(/increased.*morphine|rapid.*morphine/i);
    expect(fullText).toMatch(/toxicity|respiratory depression/i);
    expect(result!.fdaLabelReference).toMatch(/Boxed Warning/i);
  });

  // 6. Simvastatin + SLCO1B1 Poor Function (*5/*5)
  it('Simvastatin + SLCO1B1 Poor Function (*5/*5): uses hepatic uptake transporter (OATP1B1) terminology and identifies increased systemic exposure & myopathy concern', () => {
    const genes = makeGeneStatus('SLCO1B1', 'Poor Function', '*5/*5');
    const result = evaluateDrugSpecificPgx('Zocor', 'simvastatin', genes);

    expect(result).not.toBeNull();
    expect(result!.drugRole).toBe('transporter_substrate');
    expect(result!.gene).toBe('SLCO1B1');
    expect(result!.geneRole).toBe('hepatic_uptake_transporter');
    expect(getGeneFunctionalRoleLabel('SLCO1B1')).toMatch(/Transporter|OATP1B1/i);
    expect(getGeneFunctionalRoleLabel('SLCO1B1')).not.toMatch(/Metabolic Enzyme/i);
    expect(result!.phenotype).toBe('Poor Function');
    expect(result!.pharmacokineticDirection).toBe('reduced_hepatic_uptake_increased_exposure');
    expect(result!.isActionable).toBe(true);
    expect(result!.clinicalActionTier).toBe('avoid_or_alternative');

    const fullText = `${result!.mechanismSummary} ${result!.clinicalImplications} ${result!.prescribingGuidance}`;
    expect(fullText).toMatch(/transporter|OATP1B1|hepatic uptake/i);
    expect(fullText).toMatch(/increased systemic.*exposure|elevated systemic/i);
    expect(fullText).toMatch(/myopathy|rhabdomyolysis/i);
    expect(result!.guidelineCitation).toMatch(/CPIC/i);
  });

  // Normal-metabolizer / normal-function controls
  describe('Normal Metabolizer & Normal Transporter Function Controls', () => {
    it('returns standard_use (non-actionable) for Escitalopram with CYP2C19 *1/*1 Normal Metabolizer', () => {
      const genes = makeGeneStatus('CYP2C19', 'Normal Metabolizer', '*1/*1');
      const res = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', genes);
      expect(res).not.toBeNull();
      expect(res!.clinicalActionTier).toBe('standard_use');
      expect(res!.isActionable).toBe(false);
      expect(res!.isAbsoluteContraindication).toBe(false);
    });

    it('returns standard_use for Clopidogrel with CYP2C19 *1/*1 Normal Metabolizer', () => {
      const genes = makeGeneStatus('CYP2C19', 'Normal Metabolizer', '*1/*1');
      const res = evaluateDrugSpecificPgx('Clopidogrel', 'clopidogrel', genes);
      expect(res).not.toBeNull();
      expect(res!.clinicalActionTier).toBe('standard_use');
      expect(res!.isActionable).toBe(false);
    });

    it('returns standard_use for Codeine with CYP2D6 *1/*1 Normal Metabolizer', () => {
      const genes = makeGeneStatus('CYP2D6', 'Normal Metabolizer', '*1/*1');
      const res = evaluateDrugSpecificPgx('Codeine', 'codeine', genes);
      expect(res).not.toBeNull();
      expect(res!.clinicalActionTier).toBe('standard_use');
      expect(res!.isActionable).toBe(false);
    });

    it('returns standard_use with Normal Function terminology for Simvastatin with SLCO1B1 *1/*1', () => {
      const genes = makeGeneStatus('SLCO1B1', 'Normal Function', '*1/*1');
      const res = evaluateDrugSpecificPgx('Simvastatin', 'simvastatin', genes);
      expect(res).not.toBeNull();
      expect(res!.phenotype).toBe('Normal Function');
      expect(res!.geneRole).toBe('hepatic_uptake_transporter');
      expect(res!.clinicalActionTier).toBe('standard_use');
      expect(res!.isActionable).toBe(false);
    });
  });

  // Edge cases: untested genes, incomplete DNA profiles, conflicting results, normalization
  describe('Untested Genes, Incomplete DNA Profiles, and Conflicting Lab Results', () => {
    it('returns untested tier when the relevant pharmacogene has not been tested', () => {
      const res = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', {});
      expect(res).not.toBeNull();
      expect(res!.clinicalActionTier).toBe('untested');
      expect(res!.isActionable).toBe(false);
      expect(res!.phenotype).toBe('Not Tested');
    });

    it('handles incomplete DNA profiles by evaluating tested genes and flagging untested genes cleanly', () => {
      // Patient only has CYP2C19 tested (*2/*2); CYP2D6 and SLCO1B1 are missing
      const partialProfile = resolvePatientGeneStatuses([
        { gene: 'CYP2C19', reportedPhenotype: 'Poor Metabolizer', reportedGenotype: '*2/*2', source: 'Partial Panel' },
      ]);

      const escEval = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', partialProfile);
      const codEval = evaluateDrugSpecificPgx('Codeine', 'codeine', partialProfile);
      const simEval = evaluateDrugSpecificPgx('Simvastatin', 'simvastatin', partialProfile);

      expect(escEval!.clinicalActionTier).toBe('dose_adjustment_or_alternative');
      expect(codEval!.clinicalActionTier).toBe('untested');
      expect(simEval!.clinicalActionTier).toBe('untested');
    });

    it('flags conflicting lab results for the same gene rather than silently picking one phenotype', () => {
      const conflicted = resolvePatientGeneStatuses([
        { gene: 'CYP2C19', reportedPhenotype: 'Poor Metabolizer', reportedGenotype: '*2/*2', source: 'Lab A' },
        { gene: 'CYP2C19', reportedPhenotype: 'Ultrarapid Metabolizer', reportedGenotype: '*17/*17', source: 'Lab B' },
      ]);

      expect(conflicted['CYP2C19'].hasConflict).toBe(true);
      expect(conflicted['CYP2C19'].phenotype).toBe('Indeterminate / Conflicting');
      expect(conflicted['CYP2C19'].observations.length).toBe(2);

      const escEval = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', conflicted);
      expect(escEval!.clinicalActionTier).toBe('conflicting_results');
      expect(escEval!.isActionable).toBe(false);
      expect(escEval!.prescribingGuidance).toMatch(/verify|reconcile|confirm|conflicting|discordant/i);
    });

    it('resolves SLCO1B1 poor function from *5/*5 even if raw text incorrectly says "Poor Metabolizer"', () => {
      const canonical = resolveCanonicalGenePhenotype('SLCO1B1', 'Poor Metabolizer', '*5/*5');
      expect(canonical.geneRole).toBe('hepatic_uptake_transporter');
      expect(canonical.phenotype).toBe('Poor Function');
      expect(canonical.isActionableVariant).toBe(true);
    });

    it('normalizes brand names and dosage strings cleanly to canonical generic keys', () => {
      expect(normalizeDrugGenericKey('Lexapro 10 mg daily')).toBe('escitalopram');
      expect(normalizeDrugGenericKey('Plavix 75mg')).toBe('clopidogrel');
      expect(normalizeDrugGenericKey('Zocor 40 mg')).toBe('simvastatin');
      expect(normalizeDrugGenericKey('Coumadin 5mg')).toBe('warfarin');
      expect(normalizeDrugGenericKey('Advil 400 mg')).toBe('ibuprofen');
      expect(normalizeDrugGenericKey('Aleve 220mg')).toBe('naproxen');
    });
  });

  describe('Phase 1 Clinical Accuracy Upgrade Safeguards', () => {
    it('resolves SLCO1B1 diplotypes strictly per CPIC 2022 (*1/*1 Normal, *1/*5 Decreased, *5/*5 Poor) and fails closed on raw SNPs or discordance', () => {
      const normal = resolveCanonicalGenePhenotype('SLCO1B1', undefined, '*1/*1');
      expect(normal.phenotype).toBe('Normal Function');
      expect(normal.isActionableVariant).toBe(false);

      const decreased = resolveCanonicalGenePhenotype('SLCO1B1', undefined, '*1/*5');
      expect(decreased.phenotype).toBe('Decreased Function');
      expect(decreased.isActionableVariant).toBe(true);

      const poor = resolveCanonicalGenePhenotype('SLCO1B1', undefined, '*5/*5');
      expect(poor.phenotype).toBe('Poor Function');
      expect(poor.isActionableVariant).toBe(true);

      // Raw single-SNP genotype without verified star alleles must fail closed
      const rawSnp = resolveCanonicalGenePhenotype('SLCO1B1', undefined, 'T/C');
      expect(rawSnp.phenotype).toBe('Indeterminate / Conflicting');
      expect(rawSnp.isActionableVariant).toBe(false);

      // Discordance between lab-reported phenotype and diplotype must fail closed
      const discordant = resolveCanonicalGenePhenotype('SLCO1B1', 'Poor Function', '*1/*5');
      expect(discordant.phenotype).toBe('Indeterminate / Conflicting');
      expect(discordant.reportedGenotype).toBe('*1/*5');
      expect(discordant.reportedPhenotype).toBe('Poor Function');
    });

    it('never invents diplotypes when only phenotype text is supplied across any pharmacogene', () => {
      for (const [gene, pheno] of [
        ['SLCO1B1', 'Decreased Function'],
        ['CYP2D6', 'Poor Metabolizer'],
        ['CYP2C19', 'Poor Metabolizer'],
        ['CYP2C9', 'Intermediate Metabolizer'],
        ['CYP2B6', 'Intermediate Metabolizer'],
        ['DPYD', 'Intermediate Metabolizer'],
        ['TPMT', 'Poor Metabolizer'],
      ] as const) {
        const res = resolveCanonicalGenePhenotype(gene, pheno, undefined);
        expect(res.genotype).toBe('');
      }
    });

    it('handles CYP2D6 copy-number variation: unambiguous duplication succeeds, ambiguous unphased CNV fails closed and withholds actionable guidance', () => {
      const unambiguousUm = resolveCanonicalGenePhenotype('CYP2D6', undefined, '*1/*1x2');
      expect(unambiguousUm.phenotype).toBe('Ultrarapid Metabolizer');
      expect(unambiguousUm.isActionableVariant).toBe(true);

      const unambiguousPm = resolveCanonicalGenePhenotype('CYP2D6', undefined, '*4/*4x2');
      expect(unambiguousPm.phenotype).toBe('Poor Metabolizer');

      const ambiguousCnv1 = resolveCanonicalGenePhenotype('CYP2D6', undefined, '*1/*4 xN');
      expect(ambiguousCnv1.phenotype).toBe('Indeterminate / Conflicting');
      expect(ambiguousCnv1.isActionableVariant).toBe(false);

      const ambiguousCnv2 = resolveCanonicalGenePhenotype('CYP2D6', undefined, '*1/*4 duplication');
      expect(ambiguousCnv2.phenotype).toBe('Indeterminate / Conflicting');

      const genes = resolvePatientGeneStatuses([
        { gene: 'CYP2D6', reportedGenotype: '*1/*4 xN', source: 'Lab A' },
      ]);
      const codeineEval = evaluateDrugSpecificPgx('Codeine', 'codeine', genes);
      expect(codeineEval!.clinicalActionTier).toBe('conflicting_results');
      expect(codeineEval!.isActionable).toBe(false);
    });

    it('treats bupropion/CYP2B6 and fluoxetine/CYP2D6 as non-actionable PK-only associations (no generic PGx fallback)', () => {
      const bupGenes = makeGeneStatus('CYP2B6', 'Intermediate Metabolizer', '*1/*6');
      const bupEval = evaluateDrugSpecificPgx('Bupropion (Wellbutrin)', 'bupropion', bupGenes);
      expect(bupEval).not.toBeNull();
      expect(bupEval!.isActionable).toBe(false);
      expect(bupEval!.isAbsoluteContraindication).toBe(false);
      expect(bupEval!.clinicalActionTier).toBe('informational_pk_only');
      expect(bupEval!.mechanismSummary).toMatch(/hydroxybupropion/i);

      const flxGenes = makeGeneStatus('CYP2D6', 'Intermediate Metabolizer', '*1/*4');
      const flxEval = evaluateDrugSpecificPgx('Fluoxetine (Prozac)', 'fluoxetine', flxGenes);
      expect(flxEval).not.toBeNull();
      expect(flxEval!.isActionable).toBe(false);
      expect(flxEval!.isAbsoluteContraindication).toBe(false);
      expect(flxEval!.mechanismSummary).toMatch(/norfluoxetine/i);
    });

    it('supports multi-gene and HLA rules (warfarin CYP2C9+VKORC1, azathioprine TPMT+NUDT15, abacavir HLA-B*57:01, carbamazepine HLA-B*15:02)', () => {
      const warfGenes = resolvePatientGeneStatuses([
        { gene: 'CYP2C9', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'Lab' },
        { gene: 'VKORC1', reportedGenotype: 'A/A', reportedPhenotype: 'High Sensitivity', source: 'Lab' },
      ]);
      const warfEval = evaluateDrugSpecificPgx('Warfarin', 'warfarin', warfGenes);
      expect(warfEval!.isActionable).toBe(true);
      expect(warfEval!.gene).toContain('CYP2C9');
      expect(warfEval!.gene).toContain('VKORC1');

      const azaGenes = resolvePatientGeneStatuses([
        { gene: 'TPMT', reportedGenotype: '*1/*1', reportedPhenotype: 'Normal Metabolizer', source: 'Lab' },
        { gene: 'NUDT15', reportedGenotype: '*3/*3', reportedPhenotype: 'Poor Metabolizer', source: 'Lab' },
      ]);
      const azaEval = evaluateDrugSpecificPgx('Azathioprine', 'azathioprine', azaGenes);
      expect(azaEval!.isActionable).toBe(true);
      expect(azaEval!.gene).toContain('NUDT15');

      const abacavirGenes = makeGeneStatus('HLA-B', 'HLA-B*57:01 Positive', 'HLA-B*57:01 Positive');
      const abacavirEval = evaluateDrugSpecificPgx('Abacavir', 'abacavir', abacavirGenes);
      expect(abacavirEval!.isActionable).toBe(true);
      expect(abacavirEval!.isAbsoluteContraindication).toBe(true);
      expect(abacavirEval!.clinicalActionTier).toBe('contraindicated');
    });

    it('classifies simvastatin high-dose myopathy restriction as an FDA Dosage Restriction (NOT a Boxed Warning)', () => {
      const simva = PAN_PHARMACOPEIA_DRUGS['simvastatin'];
      expect(simva).toBeDefined();
      expect(simva.boxedWarningSummary).toBeUndefined();
      expect(simva.fdaLabelWarnings?.some((w) => w.category === 'dosage_restriction')).toBe(true);

      const summary = buildClinicalEvidenceSummary({
        medications: [{ name: 'Simvastatin', genericName: 'simvastatin', dosage: '80 mg' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
      });
      expect(summary.fdaLabelingWarnings.some((w) => w.warningType === 'FDA Boxed Warning')).toBe(false);
      expect(summary.fdaLabelingWarnings.some((w) => w.warningType === 'FDA Dosage Restriction')).toBe(true);
    });

    it('detects supported phenoconversion advisories without mutating inherited genotype', () => {
      const genes = makeGeneStatus('CYP2D6', 'Normal Metabolizer', '*1/*1');
      const advisories = evaluatePhenoconversionAdvisories(
        [{ name: 'Fluoxetine' }, { name: 'Codeine' }],
        genes
      );
      expect(advisories.length).toBeGreaterThan(0);
      expect(advisories[0].perpetratorDrug).toContain('Fluoxetine');
      expect(advisories[0].substrateDrug).toContain('Codeine');
      expect(advisories[0].enzyme).toBe('CYP2D6');
      // Inherited genotype must remain strictly unchanged
      expect(genes['CYP2D6'].phenotype).toBe('Normal Metabolizer');
      expect(genes['CYP2D6'].genotype).toBe('*1/*1');
    });
  });
});
