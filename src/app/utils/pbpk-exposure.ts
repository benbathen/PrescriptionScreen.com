/**
 * Reduced-order physiological oral PK model (research only).
 *
 * Well-stirred liver, intestinal availability and parallel renal clearance.
 * All clearance and blood flow terms are L/h, dose mg, interval h.
 * Intrinsic clearances are whole-liver UNBOUND intrinsic clearances; the
 * unbound fraction is in blood, not plasma. No implicit blood/plasma conversion.
 *
 * This is the integrated steady-state solution (AUC over one dosing interval),
 * not a whole-body concentration-time simulation. It assumes linear,
 * time-invariant kinetics of a single active parent drug. It cannot simulate
 * saturation, active metabolites, tissue concentrations or pharmacodynamics.
 * Never use it to calculate a patient's dose or adverse-event probability.
 */

export interface OralPbpkInputs {
  hepaticBloodFlowLPerHour: number;
  unboundBloodFraction: number;
  fractionAbsorbed: number;
  fractionEscapingGutMetabolism: number;
  renalBloodClearanceLPerHour: number;
  pathways: readonly {
    enzyme: string;
    intrinsicClearanceLPerHour: number;
    /** Relative enzyme activity for this scenario; 1 is reference, 0 absent. */
    relativeActivity: number;
  }[];
  oralDoseMg: number;
  doseIntervalHours: number;
}

export interface OralPbpkExposure {
  hepaticClearanceLPerHour: number;
  systemicClearanceLPerHour: number;
  fractionEscapingLiver: number;
  oralBioavailability: number;
  aucBloodMgHourPerL: number;
  averageBloodConcentrationMgPerL: number;
}

function finiteInRange(n: number, low: number, high = Infinity): boolean {
  return Number.isFinite(n) && n >= low && n <= high;
}

/** Fail closed; missing/invalid inputs are not filled with population defaults. */
export function calculateOralPbpkExposure(p: OralPbpkInputs): OralPbpkExposure | null {
  if (!p || !finiteInRange(p.hepaticBloodFlowLPerHour, 0) || p.hepaticBloodFlowLPerHour === 0 ||
      !finiteInRange(p.unboundBloodFraction, 0, 1) || p.unboundBloodFraction === 0 ||
      !finiteInRange(p.fractionAbsorbed, 0, 1) || p.fractionAbsorbed === 0 ||
      !finiteInRange(p.fractionEscapingGutMetabolism, 0, 1) || p.fractionEscapingGutMetabolism === 0 ||
      !finiteInRange(p.renalBloodClearanceLPerHour, 0) ||
      !finiteInRange(p.oralDoseMg, 0) || p.oralDoseMg === 0 ||
      !finiteInRange(p.doseIntervalHours, 0) || p.doseIntervalHours === 0 ||
      !Array.isArray(p.pathways) || p.pathways.length === 0) return null;

  const enzymes = new Set<string>();
  let clInt = 0;
  for (const path of p.pathways) {
    const enzyme = path?.enzyme?.trim().toUpperCase();
    if (!enzyme || enzymes.has(enzyme) ||
        !finiteInRange(path.intrinsicClearanceLPerHour, 0) ||
        !finiteInRange(path.relativeActivity, 0)) return null;
    enzymes.add(enzyme);
    clInt += path.intrinsicClearanceLPerHour * path.relativeActivity;
  }
  const q = p.hepaticBloodFlowLPerHour;
  const unboundClInt = p.unboundBloodFraction * clInt;
  const denominator = q + unboundClInt;
  if (!Number.isFinite(denominator)) return null;

  // Well-stirred liver: hepatic extraction and first-pass survival.
  const fractionEscapingLiver = q / denominator;
  const hepaticClearanceLPerHour = q * (unboundClInt / denominator);
  const systemicClearanceLPerHour = hepaticClearanceLPerHour + p.renalBloodClearanceLPerHour;
  const oralBioavailability = p.fractionAbsorbed * p.fractionEscapingGutMetabolism * fractionEscapingLiver;
  if (!(systemicClearanceLPerHour > 0) || !(oralBioavailability > 0)) return null;
  const aucBloodMgHourPerL = p.oralDoseMg * oralBioavailability / systemicClearanceLPerHour;
  const averageBloodConcentrationMgPerL = aucBloodMgHourPerL / p.doseIntervalHours;
  if (!Number.isFinite(aucBloodMgHourPerL) || !Number.isFinite(averageBloodConcentrationMgPerL) ||
      !Number.isFinite(systemicClearanceLPerHour)) return null;
  return {
    hepaticClearanceLPerHour, systemicClearanceLPerHour, fractionEscapingLiver,
    oralBioavailability, aucBloodMgHourPerL, averageBloodConcentrationMgPerL,
  };
}

/**
 * Published escitalopram PBPK evidence, not an individual simulation.
 * Jang et al. Clin Pharmacol Ther. 2025;117:826–835.
 * https://doi.org/10.1002/cpt.3537 (PMID 39717930).
 *
 * Do not preload guessed drug-specific CLint, tissue partition or inhibitor
 * parameters into calculateOralPbpkExposure. The published geriatric model is
 * not reproduced or clinically validated here; only its reported result is used.
 * This benchmark is NOT a multiplier for the risk score or FAERS.
 */
export const ESCITALOPRAM_PBPK_EVIDENCE = {
  poorMetabolizerSimulatedExposureRatio: 2.1,
  poorMetabolizerObservedDoseNormalizedTroughRatio: 1.6,
  observedSampleSize: 88,
  citation: 'Jang et al., 2025, doi:10.1002/cpt.3537',
} as const;

export function escitalopramPbpkEvidenceSummary(phenotype: string): string {
  if (phenotype !== 'Poor Metabolizer') return '';
  const e = ESCITALOPRAM_PBPK_EVIDENCE;
  return `Published PBPK research in older adults estimated ${e.poorMetabolizerSimulatedExposureRatio}-fold higher exposure in CYP2C19 poor versus extensive metabolizers; the observed dose-normalized trough concentration was ${e.poorMetabolizerObservedDoseNormalizedTroughRatio}-fold higher in a clinical sample of ${e.observedSampleSize} older adults (${e.citation}). These are different population-level measures, not an individual concentration estimate, adverse-event probability or dose recommendation.`;
}
