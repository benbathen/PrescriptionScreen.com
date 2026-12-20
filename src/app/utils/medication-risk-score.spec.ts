import { describe, it, expect } from 'vitest';
import {
  calculateMedicationRiskScore,
  getFlagSeverityVisual,
  isWarningOnlyFlag,
} from './medication-risk-score';

describe('calculateMedicationRiskScore (1–10 scale)', () => {
  it('returns 1/10 (Low Risk) for a standard medication with no elevated signals or conflicts', () => {
    const result = calculateMedicationRiskScore({
      medicationName: 'Amlodipine',
      prrValue: 0.9,
      hasHighPrr: false,
      hasBoxedWarning: false,
      hasMetabolizerDefect: false,
      hasGeneticData: false,
    });

    expect(result.score).toBe(1);
    expect(result.tier).toBe('Low Risk');
    expect(result.tone).toBe('emerald');
    expect(result.factors).toHaveLength(0);
  });

  it('caps statistical FAERS reporting signals so they NEVER alone create High/Critical Risk or contraindications', () => {
    const bupropion = calculateMedicationRiskScore({
      medicationName: 'Bupropion',
      prrValue: 3.9,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasGeneticData: false,
    });
    expect(bupropion.score).toBe(4);
    expect(bupropion.tier).toBe('Moderate Risk');
    expect(bupropion.tone).toBe('amber');
    expect(bupropion.isStatisticalSignalOnly).toBe(false);

    // Even a very high FAERS PRR (28.35x) without established clinical contraindication stays Moderate Risk (amber)
    const effexorStatisticalOnly = calculateMedicationRiskScore({
      medicationName: 'Effexor',
      prrValue: 28.35,
      hasHighPrr: true,
      hasBoxedWarning: false,
      hasGeneticData: false,
    });
    expect(effexorStatisticalOnly.score).toBe(3);
    expect(effexorStatisticalOnly.score).toBeLessThanOrEqual(4);
    expect(effexorStatisticalOnly.tier).toBe('Moderate Risk');
    expect(effexorStatisticalOnly.tone).toBe('amber');
    expect(effexorStatisticalOnly.isStatisticalSignalOnly).toBe(true);
    expect(effexorStatisticalOnly.factors.every((f) => f.category !== 'genetic_metabolism')).toBe(true);
  });

  it('never adds genetic points when hasGeneticData is false even if hasMetabolizerDefect is passed', () => {
    const result = calculateMedicationRiskScore({
      medicationName: 'Escitalopram',
      prrValue: 5.0,
      hasHighPrr: true,
      hasMetabolizerDefect: true,
      hasGeneticData: false,
      gene: 'CYP2C19',
      phenotype: 'Poor Metabolizer',
    });

    expect(result.score).toBe(3);
    expect(result.isStatisticalSignalOnly).toBe(true);
    expect(result.factors.some((f) => f.category === 'genetic_metabolism')).toBe(false);
  });

  it('compounds genetic poor-metabolizer defects, boxed warning, and FAERS signal into Critical Risk (9/10) when genetic data IS present', () => {
    const result = calculateMedicationRiskScore({
      medicationName: 'Effexor',
      prrValue: 28.35,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasMetabolizerDefect: true,
      hasGeneticData: true,
      gene: 'CYP2D6',
      phenotype: 'Poor Metabolizer',
    });

    expect(result.score).toBe(9);
    expect(result.tier).toBe('Critical Risk');
    expect(result.isStatisticalSignalOnly).toBe(false);
    expect(result.factors.some((f) => f.category === 'genetic_metabolism')).toBe(true);
  });

  it('incorporates drug-drug interaction severity and clamps maximum score to 10', () => {
    const moderateDdi = calculateMedicationRiskScore({
      medicationName: 'Ibuprofen',
      interactionSeverities: ['moderate'],
      hasGeneticData: false,
    });
    expect(moderateDdi.score).toBe(3);
    expect(moderateDdi.tier).toBe('Moderate Risk');
    expect(moderateDdi.tone).toBe('amber');

    const severeCombo = calculateMedicationRiskScore({
      medicationName: 'Sertraline',
      prrValue: 6.7,
      hasHighPrr: true,
      hasBoxedWarning: true,
      interactionSeverities: ['contraindicated', 'major'],
      hasGeneticData: false,
    });
    expect(severeCombo.score).toBe(10);
    expect(severeCombo.tier).toBe('Critical Risk');
  });

  it('downgrades flagged Moderate/Elevated Risk medications (score < 7) with no blocked metabolic pathways to amber warning instead of red', () => {
    // Example 1: Gabapentin PRR 3.3x, no boxed warning, no DNA uploaded -> score 3/10 (Moderate Risk)
    const gabapentin = calculateMedicationRiskScore({
      medicationName: 'Gabapentin',
      prrValue: 3.3,
      hasHighPrr: true,
      hasBoxedWarning: false,
      hasMetabolizerDefect: false,
      hasGeneticData: false,
    });
    expect(gabapentin.score).toBe(3);
    expect(gabapentin.tier).toBe('Moderate Risk');
    expect(gabapentin.tone).toBe('amber');
    expect(gabapentin.isStatisticalSignalOnly).toBe(true);
    expect(isWarningOnlyFlag(gabapentin.score, false)).toBe(true);
    expect(getFlagSeverityVisual(true, gabapentin.score, false)).toBe('warning_amber');

    // Example 2: Warfarin PRR 3.88x + boxed warning, no DNA uploaded -> score 4/10 (Moderate Risk)
    const warfarin = calculateMedicationRiskScore({
      medicationName: 'Warfarin',
      prrValue: 3.88,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasMetabolizerDefect: false,
      hasGeneticData: false,
    });
    expect(warfarin.score).toBe(4);
    expect(warfarin.tier).toBe('Moderate Risk');
    expect(warfarin.tone).toBe('amber');
    expect(isWarningOnlyFlag(warfarin.score, false)).toBe(true);
    expect(getFlagSeverityVisual(true, warfarin.score, false)).toBe('warning_amber');

    // Any score < 7 (Moderate or Elevated Risk) uses orangish-yellow amber warning, never red
    expect(isWarningOnlyFlag(5, true)).toBe(true);
    expect(getFlagSeverityVisual(true, 5, true)).toBe('warning_amber');
    expect(isWarningOnlyFlag(6, false)).toBe(true);
    expect(getFlagSeverityVisual(true, 6, false)).toBe('warning_amber');

    // Score >= 7 (High/Critical Risk) uses high-risk red
    expect(isWarningOnlyFlag(7, false)).toBe(false);
    expect(getFlagSeverityVisual(true, 7, false)).toBe('high_red');
    expect(isWarningOnlyFlag(8, true)).toBe(false);
    expect(getFlagSeverityVisual(true, 8, true)).toBe('high_red');

    // Unflagged medication always returns 'none'
    expect(getFlagSeverityVisual(false, 5, false)).toBe('none');
  });

  it('marks medications with BOTH blocked/reduced metabolic pathways AND disproportionately high ADR rates (PRR >= 2.0) as red Contraindicated (e.g., Fluoxetine, Escitalopram, Wellbutrin)', () => {
    const fluoxetine = calculateMedicationRiskScore({
      medicationName: 'Fluoxetine (Prozac)',
      prrValue: 5.0,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasMetabolizerDefect: true,
      hasGeneticData: true,
      gene: 'CYP2D6',
      phenotype: 'Intermediate Metabolizer',
      pgxActionTier: 'caution_monitor',
    });
    expect(fluoxetine.isDualMetabolicAdrContraindicated).toBe(true);
    expect(fluoxetine.score).toBeGreaterThanOrEqual(7);
    expect(fluoxetine.tone).toBe('red');
    expect(isWarningOnlyFlag(fluoxetine.score, true, fluoxetine.isDualMetabolicAdrContraindicated)).toBe(false);
    expect(getFlagSeverityVisual(true, fluoxetine.score, true, fluoxetine.isDualMetabolicAdrContraindicated)).toBe('high_red');

    const escitalopram = calculateMedicationRiskScore({
      medicationName: 'Escitalopram (Lexapro)',
      prrValue: 3.31,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasMetabolizerDefect: true,
      hasGeneticData: true,
      gene: 'CYP2C19',
      phenotype: 'Intermediate Metabolizer',
      pgxActionTier: 'caution_monitor',
    });
    expect(escitalopram.isDualMetabolicAdrContraindicated).toBe(true);
    expect(escitalopram.score).toBeGreaterThanOrEqual(7);
    expect(escitalopram.tone).toBe('red');

    const wellbutrin = calculateMedicationRiskScore({
      medicationName: 'Bupropion (Wellbutrin)',
      prrValue: 2.37,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasMetabolizerDefect: true,
      hasGeneticData: true,
      gene: 'CYP2B6',
      phenotype: 'Intermediate Metabolizer',
      pgxActionTier: 'caution_monitor',
    });
    expect(wellbutrin.isDualMetabolicAdrContraindicated).toBe(true);
    expect(wellbutrin.score).toBeGreaterThanOrEqual(7);
    expect(wellbutrin.tone).toBe('red');

    // Negative control 1: Ultrarapid Metabolizer (faster clearance, NOT blocked/reduced) is NOT dual-blocked contraindicated
    const escUm = calculateMedicationRiskScore({
      medicationName: 'Escitalopram',
      prrValue: 3.31,
      hasHighPrr: true,
      hasBoxedWarning: false,
      hasMetabolizerDefect: true,
      hasGeneticData: true,
      gene: 'CYP2C19',
      phenotype: 'Ultrarapid Metabolizer',
      pgxActionTier: 'avoid_or_alternative',
    });
    expect(escUm.isDualMetabolicAdrContraindicated).toBe(false);

    // Negative control 2: Normal Metabolizer + high PRR stays amber/warning-only, NOT contraindicated
    const warfarinNormal = calculateMedicationRiskScore({
      medicationName: 'Warfarin',
      prrValue: 3.9,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasMetabolizerDefect: false,
      hasGeneticData: true,
      gene: 'CYP2C9',
      phenotype: 'Normal Metabolizer',
    });
    expect(warfarinNormal.isDualMetabolicAdrContraindicated).toBe(false);
    expect(warfarinNormal.tone).toBe('amber');
    expect(warfarinNormal.score).toBe(4);
  });
});
