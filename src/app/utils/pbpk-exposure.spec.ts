import { describe, expect, it } from 'vitest';
import { calculateOralPbpkExposure, escitalopramPbpkEvidenceSummary, type OralPbpkInputs } from './pbpk-exposure';
import { evaluateDrugSpecificPgx, resolveCanonicalGenePhenotype, resolveGeneStatusWithConflictDetection } from './clinical-pgx-rules';
import { calculateMedicationRiskScore } from './medication-risk-score';
import { CLINICAL_DRUG_INTERACTION_RULES } from './drug-interaction-database';

// Synthetic model parameters for mathematical verification only, not a real drug.
const reference: OralPbpkInputs = {
  hepaticBloodFlowLPerHour: 90, unboundBloodFraction: 0.5,
  fractionAbsorbed: 0.9, fractionEscapingGutMetabolism: 0.8,
  renalBloodClearanceLPerHour: 5, oralDoseMg: 10, doseIntervalHours: 24,
  pathways: [
    { enzyme: 'CYP2C19', intrinsicClearanceLPerHour: 60, relativeActivity: 1 },
    { enzyme: 'OTHER', intrinsicClearanceLPerHour: 40, relativeActivity: 1 },
  ],
};

describe('Reduced oral PBPK research model', () => {
  it('matches the analytic well-stirred liver and dose/clearance solution', () => {
    const r = calculateOralPbpkExposure(reference)!;
    expect(r.hepaticClearanceLPerHour).toBeCloseTo(90 * 50 / 140, 10);
    expect(r.fractionEscapingLiver).toBeCloseTo(90 / 140, 10);
    expect(r.aucBloodMgHourPerL).toBeCloseTo(10 * 0.9 * 0.8 * (90 / 140) / (90 * 50 / 140 + 5), 10);
    expect(r.averageBloodConcentrationMgPerL).toBeCloseTo(r.aucBloodMgHourPerL / 24, 10);
  });
  it('loss of one pathway raises exposure but retains other routes', () => {
    const r = calculateOralPbpkExposure(reference)!;
    const pm = calculateOralPbpkExposure({ ...reference, pathways: [
      { ...reference.pathways[0], relativeActivity: 0 }, reference.pathways[1],
    ] })!;
    expect(pm.aucBloodMgHourPerL).toBeGreaterThan(r.aucBloodMgHourPerL);
    expect(pm.hepaticClearanceLPerHour).toBeGreaterThan(0);
    expect(pm.systemicClearanceLPerHour).toBeGreaterThan(reference.renalBloodClearanceLPerHour);
  });
  it('responds to increased enzyme activity and lower renal clearance', () => {
    const r = calculateOralPbpkExposure(reference)!;
    const rapid = calculateOralPbpkExposure({ ...reference, pathways: [
      { ...reference.pathways[0], relativeActivity: 2 }, reference.pathways[1],
    ] })!;
    expect(rapid.aucBloodMgHourPerL).toBeLessThan(r.aucBloodMgHourPerL);
    expect(calculateOralPbpkExposure({ ...reference, renalBloodClearanceLPerHour: 1 })!.aucBloodMgHourPerL)
      .toBeGreaterThan(r.aucBloodMgHourPerL);
  });
  it('fails closed with invalid or zero elimination and duplicate enzyme names', () => {
    expect(calculateOralPbpkExposure({ ...reference, hepaticBloodFlowLPerHour: NaN })).toBeNull();
    expect(calculateOralPbpkExposure({ ...reference, fractionAbsorbed: 1.1 })).toBeNull();
    expect(calculateOralPbpkExposure({ ...reference, renalBloodClearanceLPerHour: 0, pathways: [
      { ...reference.pathways[0], relativeActivity: 0 },
    ] })).toBeNull();
    expect(calculateOralPbpkExposure({ ...reference, pathways: [reference.pathways[0], reference.pathways[0]] })).toBeNull();
  });
  it('does not turn population research into individual exposure or risk', () => {
    expect(escitalopramPbpkEvidenceSummary('Poor Metabolizer')).toContain('2.1-fold');
    expect(escitalopramPbpkEvidenceSummary('Poor Metabolizer')).toContain('not an individual concentration');
    expect(escitalopramPbpkEvidenceSummary('Unknown')).toBe('');
    expect(escitalopramPbpkEvidenceSummary('Normal Metabolizer')).toBe('');
  });
});

describe('Screening integration', () => {
  it('classifies supported alleles symmetrically and refuses unsupported alleles', () => {
    for (const genotype of ['*3/*17', '*17/*3']) {
      expect(resolveCanonicalGenePhenotype('CYP2C19', undefined, genotype).phenotype).toBe('Intermediate Metabolizer');
    }
    expect(resolveCanonicalGenePhenotype('CYP2C19', undefined, '*4/*4').phenotype).toBe('Poor Metabolizer');
    expect(resolveCanonicalGenePhenotype('CYP2C19', undefined, '*1/*99').phenotype).toBe('Indeterminate / Conflicting');
    expect(resolveCanonicalGenePhenotype('CYP2C19', 'Normal Metabolizer', '*2/*2').phenotype).toBe('Indeterminate / Conflicting');
    expect(resolveCanonicalGenePhenotype('CYP2C19', 'Poor Metabolizer').genotype).toBe('');
  });
  it('uses PBPK evidence with Lexapro PM and withholds it on conflicting status', () => {
    const pm = resolveGeneStatusWithConflictDetection('CYP2C19', [
      { gene: 'CYP2C19', reportedGenotype: '*2/*2' },
    ]);
    const result = evaluateDrugSpecificPgx('Lexapro', undefined, { CYP2C19: pm })!;
    expect(result.mechanismSummary).toContain('2.1-fold');
    expect(result.isAbsoluteContraindication).toBe(false);
    expect(result.clinicalActionTier).toBe('dose_adjustment_or_alternative');
    const unknown = resolveGeneStatusWithConflictDetection('CYP2C19', [{ gene: 'CYP2C19', reportedGenotype: '*1/*99' }]);
    const withheld = evaluateDrugSpecificPgx('Lexapro', undefined, { CYP2C19: unknown })!;
    expect(withheld.clinicalActionTier).toBe('conflicting_results');
    expect(withheld.mechanismSummary).not.toContain('2.1-fold');
  });
  it('does not extrapolate a parent-only model to fluoxetine or invent genotype guidance', () => {
    const status = resolveGeneStatusWithConflictDetection('CYP2D6', [
      { gene: 'CYP2D6', reportedGenotype: '*4/*4', reportedPhenotype: 'Poor Metabolizer' },
    ]);
    const result = evaluateDrugSpecificPgx('Prozac', undefined, { CYP2D6: status })!;
    expect(result.drugRole).toBe('active_parent_with_active_metabolite');
    expect(result.isActionable).toBe(false);
    expect(result.mechanismSummary).toContain('not applicable');
    expect(result.mechanismSummary).not.toContain('2.1-fold');
  });
  it('adds observed and PBPK-checked omeprazole interaction, but no automatic contraindication', () => {
    const ddi = CLINICAL_DRUG_INTERACTION_RULES.find(r => r.id === 'ddi_escitalopram_omeprazole')!;
    expect(ddi.drug1).toBe('escitalopram');
    expect(ddi.drug2).toBe('omeprazole');
    expect(ddi.severity).toBe('moderate');
    expect(ddi.mechanismDescription).toContain('1.51-fold');
    expect(ddi.mechanismDescription).toContain('1.52-fold');
    const score = calculateMedicationRiskScore({ medicationName: 'Lexapro', hasGeneticData: true,
      hasMetabolizerDefect: true, gene: 'CYP2C19', phenotype: 'Intermediate Metabolizer',
      pgxActionTier: 'caution_monitor', prrValue: 3, hasBoxedWarning: true });
    expect(score.isDualMetabolicAdrContraindicated).toBe(false);
    expect(score.score).toBe(6);
  });
});
