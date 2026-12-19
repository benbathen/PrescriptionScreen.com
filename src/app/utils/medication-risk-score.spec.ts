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

  it('scores elevated FDA adverse-event rates smoothly across the 1–10 scale without DNA data', () => {
    const bupropion = calculateMedicationRiskScore({
      medicationName: 'Bupropion',
      prrValue: 3.9,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasGeneticData: false,
    });
    expect(bupropion.score).toBe(5);
    expect(bupropion.tier).toBe('Elevated Risk');

    const effexorLive = calculateMedicationRiskScore({
      medicationName: 'Effexor',
      prrValue: 28.35,
      hasHighPrr: true,
      hasBoxedWarning: true,
      hasGeneticData: false,
    });
    expect(effexorLive.score).toBe(8);
    expect(effexorLive.tier).toBe('High Risk');
    expect(effexorLive.factors.every((f) => f.category !== 'genetic_metabolism')).toBe(true);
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

    expect(result.score).toBe(5);
    expect(result.factors.some((f) => f.category === 'genetic_metabolism')).toBe(false);
  });

  it('compounds genetic poor-metabolizer defects and high PRR into Critical Risk (9–10/10) when genetic data IS present', () => {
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

    expect(result.score).toBe(10);
    expect(result.tier).toBe('Critical Risk');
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

  it('downgrades flagged medications with score < 5 and no blocked metabolic pathways to amber warning instead of red', () => {
    // Example: Gabapentin PRR 3.3x, no boxed warning, no DNA uploaded -> score 4/10
    const gabapentin = calculateMedicationRiskScore({
      medicationName: 'Gabapentin',
      prrValue: 3.3,
      hasHighPrr: true,
      hasBoxedWarning: false,
      hasMetabolizerDefect: false,
      hasGeneticData: false,
    });
    expect(gabapentin.score).toBe(4);
    expect(gabapentin.tone).toBe('amber');
    expect(isWarningOnlyFlag(gabapentin.score, false)).toBe(true);
    expect(getFlagSeverityVisual(true, gabapentin.score, false)).toBe('warning_amber');

    // Score < 5 WITH a blocked metabolic pathway stays high-risk red
    expect(isWarningOnlyFlag(4, true)).toBe(false);
    expect(getFlagSeverityVisual(true, 4, true)).toBe('high_red');

    // Score >= 5 WITHOUT a blocked metabolic pathway stays high-risk red
    expect(isWarningOnlyFlag(5, false)).toBe(false);
    expect(getFlagSeverityVisual(true, 5, false)).toBe('high_red');

    // Unflagged medication always returns 'none'
    expect(getFlagSeverityVisual(false, 4, false)).toBe('none');
  });
});
