import { describe, it, expect } from 'vitest';
import {
  totalsToCells,
  calculatePrrDeterministic,
  validateContingencyCells,
  isNonNegativeSafeInteger,
} from './prr-math';

describe('PRR Math Module (prr-math.ts)', () => {
  describe('Input validation', () => {
    it('validates non-negative safe integers correctly', () => {
      expect(isNonNegativeSafeInteger(0)).toBe(true);
      expect(isNonNegativeSafeInteger(42)).toBe(true);
      expect(isNonNegativeSafeInteger(-1)).toBe(false);
      expect(isNonNegativeSafeInteger(1.5)).toBe(false);
      expect(isNonNegativeSafeInteger(NaN)).toBe(false);
      expect(isNonNegativeSafeInteger(Infinity)).toBe(false);
      expect(isNonNegativeSafeInteger('42')).toBe(false);
      expect(isNonNegativeSafeInteger(null)).toBe(false);
      expect(isNonNegativeSafeInteger(undefined)).toBe(false);
    });

    it('rejects invalid inputs in totalsToCells adapter', () => {
      // event count exceeding total
      const res1 = totalsToCells({
        targetEventCount: 50,
        targetTotalReports: 40,
        comparatorEventCount: 10,
        comparatorTotalReports: 100,
      });
      expect(res1.valid).toBe(false);

      // negative value
      const res2 = totalsToCells({
        targetEventCount: -1,
        targetTotalReports: 40,
        comparatorEventCount: 10,
        comparatorTotalReports: 100,
      });
      expect(res2.valid).toBe(false);

      // float value
      const res3 = totalsToCells({
        targetEventCount: 5.5,
        targetTotalReports: 40,
        comparatorEventCount: 10,
        comparatorTotalReports: 100,
      });
      expect(res3.valid).toBe(false);
    });

    it('correctly adapts valid cohort totals to cells', () => {
      const res = totalsToCells({
        targetEventCount: 35,
        targetTotalReports: 3689,
        comparatorEventCount: 1902,
        comparatorTotalReports: 776480,
      });
      expect(res.valid).toBe(true);
      if (res.valid) {
        expect(res.cells.a).toBe(35);
        expect(res.cells.b).toBe(3654);
        expect(res.cells.c).toBe(1902);
        expect(res.cells.d).toBe(774578);
      }
    });

    it('rejects invalid cells in validateContingencyCells', () => {
      expect(validateContingencyCells(null).valid).toBe(false);
      expect(validateContingencyCells({ a: 1, b: 2, c: 3 }).valid).toBe(false);
      expect(validateContingencyCells({ a: -1, b: 2, c: 3, d: 4 }).valid).toBe(false);
      expect(validateContingencyCells({ a: 1.2, b: 2, c: 3, d: 4 }).valid).toBe(false);
    });
  });

  describe('Published Moore et al. 2010 Verification Examples', () => {
    it('matches the published Bupropion benchmark: 35/3,689 vs 1,902/776,480 -> PRR ~3.9, chi2 ~70.6', () => {
      const adapted = totalsToCells({
        targetEventCount: 35,
        targetTotalReports: 3689,
        comparatorEventCount: 1902,
        comparatorTotalReports: 776480,
      });
      expect(adapted.valid).toBe(true);
      if (!adapted.valid) return;

      const result = calculatePrrDeterministic(adapted.cells);
      expect(result.isEstimable).toBe(true);
      expect(result.prr).toBe(3.87);
      expect(result.prrFormatted).toBe('3.87');
      // Rounds to 3.9 as reported in table
      expect(Math.round(result.prr! * 10) / 10).toBe(3.9);
      // Chi-square approximately 70.6
      expect(result.chiSquare).toBeCloseTo(70.64, 1);
      // Confidence intervals exist
      expect(result.prrLowerCi).toBeGreaterThan(2.0);
      expect(result.prrUpperCi).toBeGreaterThan(result.prrLowerCi!);
      // Satisfies Moore 2010 criteria (a=35 >= 5, PRR >= 2, chi2 >= 4)
      expect(result.moore2010Signal).toBe(true);
      expect(result.evansSignal).toBe(true);
      expect(result.signalStatus).toBe('moore_signal');
    });

    it('matches the published Varenicline benchmark: 408/11,393 vs 1,529/768,776 -> PRR ~18.0, chi2 ~5,172', () => {
      const adapted = totalsToCells({
        targetEventCount: 408,
        targetTotalReports: 11393,
        comparatorEventCount: 1937 - 408, // 1529
        comparatorTotalReports: 780169 - 11393, // 768776
      });
      expect(adapted.valid).toBe(true);
      if (!adapted.valid) return;

      const result = calculatePrrDeterministic(adapted.cells);
      expect(result.isEstimable).toBe(true);
      expect(Math.round(result.prr! * 10) / 10).toBe(18.0);
      expect(Math.round(result.chiSquare!)).toBe(5172);
      expect(result.moore2010Signal).toBe(true);
    });

    it('matches the published Escitalopram benchmark: 31/2,529 vs 1,906/777,640 -> PRR ~5.0, chi2 ~94.0', () => {
      const adapted = totalsToCells({
        targetEventCount: 31,
        targetTotalReports: 2529,
        comparatorEventCount: 1937 - 31,
        comparatorTotalReports: 780169 - 2529,
      });
      expect(adapted.valid).toBe(true);
      if (!adapted.valid) return;

      const result = calculatePrrDeterministic(adapted.cells);
      expect(result.isEstimable).toBe(true);
      expect(Math.round(result.prr! * 10) / 10).toBe(5.0);
      expect(Math.round(result.chiSquare! * 10) / 10).toBe(94.0);
      expect(result.moore2010Signal).toBe(true);
    });

    it('matches the published Sertraline benchmark: 64/3,938 vs 1,873/776,231 -> PRR ~6.7, chi2 ~297.4', () => {
      const adapted = totalsToCells({
        targetEventCount: 64,
        targetTotalReports: 3938,
        comparatorEventCount: 1937 - 64,
        comparatorTotalReports: 780169 - 3938,
      });
      expect(adapted.valid).toBe(true);
      if (!adapted.valid) return;

      const result = calculatePrrDeterministic(adapted.cells);
      expect(result.isEstimable).toBe(true);
      expect(Math.round(result.prr! * 10) / 10).toBe(6.7);
      expect(Math.round(result.chiSquare! * 10) / 10).toBe(297.4);
      expect(result.moore2010Signal).toBe(true);
    });

    it('matches the published Duloxetine benchmark: 45/6,539 vs 1,892/773,630 -> PRR ~2.8, chi2 ~49.7', () => {
      const adapted = totalsToCells({
        targetEventCount: 45,
        targetTotalReports: 6539,
        comparatorEventCount: 1937 - 45,
        comparatorTotalReports: 780169 - 6539,
      });
      expect(adapted.valid).toBe(true);
      if (!adapted.valid) return;

      const result = calculatePrrDeterministic(adapted.cells);
      expect(result.isEstimable).toBe(true);
      expect(Math.round(result.prr! * 10) / 10).toBe(2.8);
      expect(result.chiSquare).toBeCloseTo(49.7, 0);
      expect(result.moore2010Signal).toBe(true);
    });
  });

  describe('Edge cases and thresholds', () => {
    it('handles empty cohorts: returns isEstimable = false and prr = null', () => {
      const result = calculatePrrDeterministic({ a: 0, b: 0, c: 10, d: 90 });
      expect(result.isEstimable).toBe(false);
      expect(result.prr).toBeNull();
      expect(result.signalStatus).toBe('not_estimable');
    });

    it('handles zero comparator event count (c = 0): returns isEstimable = false', () => {
      const result = calculatePrrDeterministic({ a: 10, b: 90, c: 0, d: 100 });
      expect(result.isEstimable).toBe(false);
      expect(result.prr).toBeNull();
      expect(result.signalStatus).toBe('not_estimable');
    });

    it('handles zero target event count (a = 0): returns PRR = 0 and unavailable CI', () => {
      const result = calculatePrrDeterministic({ a: 0, b: 100, c: 10, d: 90 });
      expect(result.isEstimable).toBe(true);
      expect(result.prr).toBe(0);
      expect(result.prrLowerCi).toBeNull();
      expect(result.prrUpperCi).toBeNull();
      expect(result.signalStatus).toBe('zero_events');
    });

    it('distinguishes Evans (3 cases) from Moore 2010 (5 cases) threshold', () => {
      // Create a scenario where a = 3, PRR >= 2, chi2 >= 4
      // Target: 3 events out of 50 reports (rate = 0.06)
      // Comparator: 10 events out of 1000 reports (rate = 0.01)
      // PRR = 0.06 / 0.01 = 6.0
      const cells = {
        a: 3,
        b: 47,
        c: 10,
        d: 990,
      };
      const result = calculatePrrDeterministic(cells);
      expect(result.isEstimable).toBe(true);
      expect(result.prr).toBeGreaterThan(2.0);
      expect(result.chiSquare).toBeGreaterThan(4.0);
      // a = 3 meets Evans (>= 3) but does NOT meet Moore (>= 5)
      expect(result.evansSignal).toBe(true);
      expect(result.moore2010Signal).toBe(false);
      expect(result.signalStatus).toBe('evans_signal');
    });
  });

  describe('Dual-Signal Screening Logic (ROR + PRR with Log-Space 95% CIs and PGx Multipliers)', () => {
    it('calculates both ROR and PRR with log-space 95% CIs and includes required output fields', () => {
      // 2x2 Contingency Table: a=35, b=3654, c=1902, d=774578
      const cells = {
        a: 35,
        b: 3654,
        c: 1902,
        d: 774578,
      };
      const result = calculatePrrDeterministic(cells);

      // 1. Output Data Structure Verification
      expect(result).toHaveProperty('ror');
      expect(result).toHaveProperty('ror_lower_ci');
      expect(result).toHaveProperty('ror_upper_ci');
      expect(result).toHaveProperty('prr');
      expect(result).toHaveProperty('prr_lower_ci');
      expect(result).toHaveProperty('prr_upper_ci');
      expect(result).toHaveProperty('case_count_a');

      expect(result.case_count_a).toBe(35);
      expect(result.prr).toBe(3.87);
      expect(result.ror).toBe(3.9);

      // Verify log-space CIs
      expect(result.prr_lower_ci).toBeGreaterThan(2.0);
      expect(result.prr_upper_ci).toBeGreaterThan(result.prr_lower_ci!);
      expect(result.ror_lower_ci).toBeGreaterThan(2.0);
      expect(result.ror_upper_ci).toBeGreaterThan(result.ror_lower_ci!);

      // Both conditions met: ROR >= 2.0 (lower CI > 1.0) AND PRR >= 2.0 (chi2 >= 4.0, a >= 3)
      expect(result.is_high_risk_signal).toBe(true);
      expect(result.dual_signal_criteria_met.high_risk_signal).toBe(true);
      expect(result.dual_signal_criteria_met.ror_threshold_met).toBe(true);
      expect(result.dual_signal_criteria_met.ror_ci_threshold_met).toBe(true);
      expect(result.dual_signal_criteria_met.prr_threshold_met).toBe(true);
      expect(result.dual_signal_criteria_met.chi_square_threshold_met).toBe(true);
      expect(result.dual_signal_criteria_met.case_count_threshold_met).toBe(true);
      expect(result.signalStatus).toBe('moore_signal');
    });

    it('does NOT mark High-Risk Signal if ROR Lower 95% CI does not exceed 1.0 (even if PRR >= 2.0)', () => {
      // Low counts where confidence interval is wide and spans 1.0
      // e.g., a=3, b=100, c=5, d=500
      // PRR = (3/103) / (5/505) = 0.0291 / 0.0099 = 2.94
      // ROR = (3*500) / (100*5) = 1500 / 500 = 3.0
      // But SE(ln ROR) = sqrt(1/3 + 1/100 + 1/5 + 1/500) = sqrt(0.333 + 0.01 + 0.2 + 0.002) = 0.738
      // Lower CI = exp(ln(3) - 1.96 * 0.738) = exp(1.098 - 1.446) = exp(-0.348) = 0.71 <= 1.0!
      const cells = {
        a: 3,
        b: 100,
        c: 5,
        d: 500,
      };
      const result = calculatePrrDeterministic(cells);
      expect(result.ror).toBe(3.0);
      expect(result.ror_lower_ci).toBeLessThan(1.0);
      // Fails condition a (lower CI not > 1.0) -> must NOT be a High-Risk Signal
      expect(result.is_high_risk_signal).toBe(false);
      expect(result.dual_signal_criteria_met.high_risk_signal).toBe(false);
    });

    it('does NOT mark High-Risk Signal if case count a < 3', () => {
      // a = 2 (fails condition b's case count requirement a >= 3)
      const cells = {
        a: 2,
        b: 10,
        c: 10,
        d: 1000,
      };
      const result = calculatePrrDeterministic(cells);
      expect(result.case_count_a).toBe(2);
      expect(result.dual_signal_criteria_met.case_count_threshold_met).toBe(false);
      expect(result.is_high_risk_signal).toBe(false);
    });

    it('integrates CYP450 DNA profile risk multiplier into composite score', () => {
      const cells = {
        a: 35,
        b: 3654,
        c: 1902,
        d: 774578,
      };
      // Normal Metabolizer (baseline multiplier = 1.0)
      const normalResult = calculatePrrDeterministic(cells, {
        gene: 'CYP2C19',
        phenotype: 'Normal Metabolizer',
      });
      expect(normalResult.pgx_multiplier).toBe(1.0);
      const expectedBase = (normalResult.ror! + normalResult.prr!) / 2;
      expect(normalResult.composite_score).toBeCloseTo(expectedBase * 1.0, 1);

      // Poor Metabolizer (multiplier = 2.5)
      const poorResult = calculatePrrDeterministic(cells, {
        gene: 'CYP2C19',
        phenotype: 'Poor Metabolizer',
      });
      expect(poorResult.pgx_multiplier).toBe(2.5);
      expect(poorResult.composite_score).toBeCloseTo(expectedBase * 2.5, 1);
      expect(poorResult.composite_score!).toBeGreaterThan(normalResult.composite_score!);

      // Intermediate Metabolizer (multiplier = 1.5)
      const interResult = calculatePrrDeterministic(cells, {
        gene: 'CYP2D6',
        phenotype: 'Intermediate Metabolizer',
      });
      expect(interResult.pgx_multiplier).toBe(1.5);
      expect(interResult.composite_score).toBeCloseTo(expectedBase * 1.5, 1);
    });
  });
});
