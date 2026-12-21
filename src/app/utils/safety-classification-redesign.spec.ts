import { describe, it, expect } from 'vitest';
import {
  evaluateDrugSpecificPgx,
  getIndependentClinicalResearchCitations,
  isPlaceholderOrDeferredLabValue,
  resolveCanonicalGenePhenotype,
  resolveGeneStatusWithConflictDetection,
} from './clinical-pgx-rules';
import { buildClinicalEvidenceSummary } from './clinical-evidence-summary';
import {
  buildClinicalTierClassification,
  buildUnifiedDetailedSafetyFindings,
  TIER_PRIORITY_ORDER,
} from './clinical-tier-classifier';
import {
  COMPREHENSIVE_CONTRAINDICATIONS_DB,
  getContraindicationDetail,
  synthesizeDynamicContraindicationDetail,
} from './contraindication-detail-database';
import { calculateMedicationRiskScore } from './medication-risk-score';
import { CLINICAL_DRUG_INTERACTION_RULES } from './drug-interaction-database';
import {
  extractAdverseReactionHistoryFromText,
  PharmacogenomicsAdvisor,
} from '../services/pharmacogenomics.service';
import { PdfExportService } from '../services/pdf-export.service';
import type {
  ConfirmedAdverseReactionRecord,
  LiveFaersPrrResult,
} from '../models/health.models';
import type { DetectedPairwiseInteraction } from '../models/drug-interaction.models';

function makeLiveFaers(drug: string, prr: number, caseCountA: number): LiveFaersPrrResult {
  return {
    drug,
    livePrr: prr,
    liveChiSquare: 82.4,
    ror: Number((prr * 1.03).toFixed(2)),
    liveA: caseCountA,
    liveB: 12000,
    liveC: 50000,
    liveD: 20000000,
    liveTotalDrug: 12000 + caseCountA,
    liveTotalOther: 20050000,
    caseCount: caseCountA,
    dataProvenance: 'verified_live_faers',
    isVerifiedLiveFaers: true,
    fetchedAt: '2026-12-21T00:00:00.000Z',
    sourceLabel: 'Verified Live openFDA FAERS Query',
  };
}

describe('Medication Safety Classification Redesign — Regression Suite', () => {
  // ---------------------------------------------------------------------------
  // 1. CYP2C19 *1/*3 from OneOme & Quest reports + "See Below" placeholder handling
  // ---------------------------------------------------------------------------
  describe('OneOme & Quest CYP2C19 *1/*3 parsing and "See Below" placeholder resilience', () => {
    it('recognizes deferred lab placeholders without treating genuine alleles as placeholders', () => {
      expect(isPlaceholderOrDeferredLabValue('See Below')).toBe(true);
      expect(isPlaceholderOrDeferredLabValue('See Report')).toBe(true);
      expect(isPlaceholderOrDeferredLabValue('Refer to Comment')).toBe(true);
      expect(isPlaceholderOrDeferredLabValue('See Interpretation')).toBe(true);
      expect(isPlaceholderOrDeferredLabValue('Not Reported')).toBe(true);
      expect(isPlaceholderOrDeferredLabValue('*1/*3')).toBe(false);
      expect(isPlaceholderOrDeferredLabValue('Intermediate Metabolizer')).toBe(false);
    });

    it('resolves CYP2C19 *1/*3 alongside a "See Below" summary row into an actionable escitalopram PGx finding', () => {
      const resolved = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: 'See Below', reportedPhenotype: 'See Below', source: 'Quest Diagnostics Summary Table' },
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'Quest Diagnostics Detail' },
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'See Report', source: 'OneOme RightMed Report' },
      ]);

      expect(resolved.hasConflict).toBe(false);
      expect(resolved.isTested).toBe(true);
      expect(resolved.genotype).toBe('*1/*3');
      expect(resolved.phenotype).toBe('Intermediate Metabolizer');
      expect(resolved.isActionableVariant).toBe(true);

      const evaluation = evaluateDrugSpecificPgx('Escitalopram (Lexapro)', 'escitalopram', {
        CYP2C19: resolved,
      });

      expect(evaluation).not.toBeNull();
      expect(evaluation!.isActionable).toBe(true);
      expect(evaluation!.clinicalActionTier).toBe('caution_monitor');
      expect(evaluation!.isAbsoluteContraindication).toBe(false);
      expect(evaluation!.phenotype).toBe('Intermediate Metabolizer');
      expect(evaluation!.independentResearchCitations?.length).toBeGreaterThanOrEqual(2);
      expect(evaluation!.limitations).toBeTruthy();
    });

    it('extracts CYP2C19 *1/*3 from realistic OneOme and Quest Diagnostics reports containing "See Below"', async () => {
      const advisor = Object.create(PharmacogenomicsAdvisor.prototype) as PharmacogenomicsAdvisor;
      (advisor as unknown as Record<string, unknown>)['patientProfile'] = () => null;

      const questReport = `
        QUEST DIAGNOSTICS PHARMACOGENOMICS PANEL
        Patient Name: Jordan Avery
        Medication: Escitalopram 10 mg daily
        Summary Table:
        CYP2C19   See Below   See Below
        Detailed Molecular Interpretation:
        CYP2C19
        Genotype: *1/*3
        Phenotype: Intermediate Metabolizer
      `;

      const oneOmeReport = `
        ONEOME RIGHTMED COMPREHENSIVE REPORT
        Patient Name: Jordan Avery
        CYP2C19: See Below
        Gene Results Detail:
        CYP2C19 | *1/*3 | Intermediate Metabolizer
      `;

      const parsed = await advisor.parsePatientDocuments([
        { name: 'Quest_PGx_Report.pdf', type: 'application/pdf', textContent: questReport, size: 1200 },
        { name: 'OneOme_RightMed_Report.pdf', type: 'application/pdf', textContent: oneOmeReport, size: 1100 },
      ]);

      const cyp2c19Findings = (parsed.laboratoryFindings ?? []).filter(
        (lf) => lf.gene.toUpperCase() === 'CYP2C19'
      );
      expect(cyp2c19Findings.length).toBeGreaterThanOrEqual(1);
      expect(
        cyp2c19Findings.every((lf) => !/see below/i.test(lf.reportedGenotype || lf.genotype || ''))
      ).toBe(true);
      expect(
        cyp2c19Findings.every((lf) => !/see below/i.test(lf.reportedPhenotype || lf.phenotype || ''))
      ).toBe(true);

      const resolved = resolveGeneStatusWithConflictDetection(
        'CYP2C19',
        cyp2c19Findings.map((lf) => ({
          gene: 'CYP2C19',
          reportedGenotype: lf.reportedGenotype || lf.genotype,
          reportedPhenotype: lf.reportedPhenotype || lf.phenotype,
          source: lf.sourceDocumentName || lf.sourceLab || 'Uploaded PGx Report',
        }))
      );
      expect(resolved.hasConflict).toBe(false);
      expect(resolved.genotype).toBe('*1/*3');
      expect(resolved.phenotype).toBe('Intermediate Metabolizer');

      const evalEsc = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', { CYP2C19: resolved });
      expect(evalEsc?.isActionable).toBe(true);
      expect(evalEsc?.clinicalActionTier).toBe('caution_monitor');
    });

    it('still fails closed on genuine conflicting lab results without overriding conflicts', () => {
      // Conflict 1: Two labs disagree (*1/*3 IM vs *1/*17 RM)
      const crossLabConflict = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'OneOme' },
        { gene: 'CYP2C19', reportedGenotype: '*1/*17', reportedPhenotype: 'Rapid Metabolizer', source: 'Quest Diagnostics' },
      ]);
      expect(crossLabConflict.hasConflict).toBe(true);
      expect(crossLabConflict.phenotype).toBe('Indeterminate / Conflicting');
      expect(crossLabConflict.isActionableVariant).toBe(false);

      // Conflict 2: Internal genotype vs phenotype contradiction (*1/*3 reported as Normal Metabolizer)
      const internalConflict = resolveCanonicalGenePhenotype('CYP2C19', 'Normal Metabolizer', '*1/*3');
      expect(internalConflict.phenotype).toBe('Indeterminate / Conflicting');

      // Conflict 3: Unsupported star allele (*1/*99)
      const unsupported = resolveCanonicalGenePhenotype('CYP2C19', undefined, '*1/*99');
      expect(unsupported.phenotype).toBe('Indeterminate / Conflicting');

      // Conflicting gene must withhold actionable PGx -> GRAY gap, NEVER HIGH_PRIORITY_ALERT or RED
      const ev = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        resolvedGenes: { CYP2C19: crossLabConflict },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
        faersByMedication: { escitalopram: makeLiveFaers('escitalopram', 4.5, 420) },
      });
      expect(ev.actionablePharmacogenomicGuidance.length).toBe(0);
      expect(ev.unknownOrInsufficientInformation.some((u) => u.reasonType === 'conflicting_genetic_result')).toBe(true);

      const report = buildClinicalTierClassification({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        evidenceSummary: ev,
        resolvedGenes: { CYP2C19: crossLabConflict },
        hasUploadedGeneticData: true,
      });
      const esc = report.medications[0];
      expect(esc.isContraindicated).toBe(false);
      expect(esc.isHighPrioritySafetyAlert).toBe(false);
      expect(esc.coexistingTierCounts.GRAY).toBeGreaterThan(0);
    });

    it('handles missing genetic data safely by routing to GRAY without inventing genotypes', () => {
      const ev = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
      });
      expect(ev.actionablePharmacogenomicGuidance.length).toBe(0);
      expect(ev.unknownOrInsufficientInformation.some((u) => u.reasonType === 'untested_gene')).toBe(true);

      const report = buildClinicalTierClassification({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        evidenceSummary: ev,
        resolvedGenes: {},
        hasUploadedGeneticData: false,
      });
      expect(report.medications[0].isContraindicated).toBe(false);
      expect(report.medications[0].isHighPrioritySafetyAlert).toBe(false);
      expect(report.medications[0].coexistingTierCounts.GRAY).toBeGreaterThan(0);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Confirmed Adverse Reaction History Extraction & Deterministic Screening
  // ---------------------------------------------------------------------------
  describe('Confirmed adverse reaction history from uploaded medical records', () => {
    it('extracts documented prior serious reactions, ignores negated statements, and defaults to unconfirmed until verified', () => {
      const clinicalNote = `
        ASSESSMENT & PLAN:
        Patient experienced severe akathisia and acute agitation on sertraline in 2024 requiring emergency department visit; medication was discontinued.
        Patient denies any adverse reaction to amlodipine.
        No history of allergy or intolerance to metformin.
      `;

      const extracted = extractAdverseReactionHistoryFromText(clinicalNote, 'Psychiatry_Progress_Note.pdf');
      expect(extracted.length).toBe(1);
      expect(extracted[0].genericName.toLowerCase()).toBe('sertraline');
      expect(extracted[0].severity).toBe('serious');
      expect(extracted[0].confirmed).toBe(false);
      expect(extracted[0].sourceDocumentName).toBe('Psychiatry_Progress_Note.pdf');
    });

    it('excludes unconfirmed ADR records from screening until explicitly confirmed', () => {
      const unconfirmedAdr: ConfirmedAdverseReactionRecord = {
        id: 'adr-unconfirmed',
        drugName: 'Escitalopram',
        genericName: 'escitalopram',
        drugClass: 'SSRI',
        reaction: 'Severe akathisia and suicidal ideation',
        severity: 'serious',
        confirmed: false,
        sourceDocumentName: 'Clinic_Note.pdf',
      };

      const evUnconfirmed = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        confirmedAdverseReactions: [unconfirmedAdr],
      });
      expect(evUnconfirmed.confirmedAdverseReactions.length).toBe(0);

      const reportUnconfirmed = buildClinicalTierClassification({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        evidenceSummary: evUnconfirmed,
        confirmedAdverseReactions: [unconfirmedAdr],
      });
      expect(reportUnconfirmed.medications[0].isHighPrioritySafetyAlert).toBe(false);
      expect(reportUnconfirmed.medications[0].isContraindicated).toBe(false);

      // Once confirmed, direct serious re-exposure triggers HIGH-PRIORITY SAFETY ALERT (NOT Formal Contraindication)
      const confirmedAdr: ConfirmedAdverseReactionRecord = { ...unconfirmedAdr, confirmed: true };
      const evConfirmed = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        confirmedAdverseReactions: [confirmedAdr],
      });
      expect(evConfirmed.confirmedAdverseReactions.length).toBe(1);

      const reportConfirmed = buildClinicalTierClassification({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' }],
        evidenceSummary: evConfirmed,
        confirmedAdverseReactions: [confirmedAdr],
      });
      const esc = reportConfirmed.medications[0];
      expect(esc.highestTier).toBe('HIGH_PRIORITY_ALERT');
      expect(esc.safetyClassification).toBe('HIGH_PRIORITY_SAFETY_ALERT');
      expect(esc.isHighPrioritySafetyAlert).toBe(true);
      expect(esc.isContraindicated).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Strict Separation: Formal Contraindication (RED) vs HIGH-PRIORITY SAFETY ALERT
  // ---------------------------------------------------------------------------
  describe('Separation of Formal Contraindications vs Red HIGH-PRIORITY SAFETY ALERTS', () => {
    it('classifies converging verified CYP2C19 *1/*3 PGx + serious FAERS signal as HIGH-PRIORITY SAFETY ALERT (never Formal Contraindication)', () => {
      const cyp2c19Im = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'OneOme' },
      ]);
      const ev = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram (Lexapro)', genericName: 'escitalopram', dosage: '10 mg' }],
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
        faersByMedication: { escitalopram: makeLiveFaers('escitalopram', 3.4, 310) },
      });

      const report = buildClinicalTierClassification({
        medications: [{ name: 'Escitalopram (Lexapro)', genericName: 'escitalopram', dosage: '10 mg' }],
        evidenceSummary: ev,
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
      });

      const esc = report.medications[0];
      expect(esc.highestTier).toBe('HIGH_PRIORITY_ALERT');
      expect(esc.safetyClassification).toBe('HIGH_PRIORITY_SAFETY_ALERT');
      expect(esc.isHighPrioritySafetyAlert).toBe(true);
      expect(esc.isContraindicated).toBe(false);
      expect(esc.contributingAlertFactors.length).toBeGreaterThanOrEqual(2);
      expect(esc.findings[0].tier).toBe('HIGH_PRIORITY_ALERT');
      expect(esc.findings[0].limitations).toMatch(/NOT a formal FDA Section 4 contraindication/i);
      expect(esc.findings[0].limitations).toMatch(/does NOT calculate an individual risk probability/i);
      expect(esc.independentResearchCitations.length).toBeGreaterThanOrEqual(2);
    });

    it('NEVER triggers RED or HIGH_PRIORITY_ALERT from FAERS signal alone or Level C PK + FAERS', () => {
      // Case A: FAERS signal alone (no DNA, no DDI, no confirmed ADR)
      const evFaersOnly = buildClinicalEvidenceSummary({
        medications: [{ name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        faersByMedication: { amlodipine: makeLiveFaers('amlodipine', 4.8, 500) },
      });
      const reportFaersOnly = buildClinicalTierClassification({
        medications: [{ name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg' }],
        evidenceSummary: evFaersOnly,
      });
      expect(reportFaersOnly.medications[0].highestTier).toBe('YELLOW');
      expect(reportFaersOnly.medications[0].isContraindicated).toBe(false);
      expect(reportFaersOnly.medications[0].isHighPrioritySafetyAlert).toBe(false);

      // Case B: Fluoxetine + CYP2D6 *1/*4 (CPIC Level C informational_pk_only) + Live FAERS PRR 5.0
      const cyp2d6Im = resolveGeneStatusWithConflictDetection('CYP2D6', [
        { gene: 'CYP2D6', reportedGenotype: '*1/*4', reportedPhenotype: 'Intermediate Metabolizer', source: 'OneOme' },
      ]);
      const evFluox = buildClinicalEvidenceSummary({
        medications: [{ name: 'Fluoxetine', genericName: 'fluoxetine', dosage: '20 mg' }],
        resolvedGenes: { CYP2D6: cyp2d6Im },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
        faersByMedication: { fluoxetine: makeLiveFaers('fluoxetine', 5.0, 1400) },
      });
      const reportFluox = buildClinicalTierClassification({
        medications: [{ name: 'Fluoxetine', genericName: 'fluoxetine', dosage: '20 mg' }],
        evidenceSummary: evFluox,
        resolvedGenes: { CYP2D6: cyp2d6Im },
        hasUploadedGeneticData: true,
      });
      expect(reportFluox.medications[0].highestTier).toBe('ORANGE');
      expect(reportFluox.medications[0].isContraindicated).toBe(false);
      expect(reportFluox.medications[0].isHighPrioritySafetyAlert).toBe(false);
    });

    it('sorts Formal Contraindications (RED) strictly ahead of HIGH-PRIORITY SAFETY ALERTS', () => {
      expect(TIER_PRIORITY_ORDER.RED).toBeGreaterThan(TIER_PRIORITY_ORDER.HIGH_PRIORITY_ALERT);
      expect(TIER_PRIORITY_ORDER.HIGH_PRIORITY_ALERT).toBeGreaterThan(TIER_PRIORITY_ORDER.ORANGE);

      const cyp2c19Im = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'Quest' },
      ]);
      const rule = CLINICAL_DRUG_INTERACTION_RULES.find(
        (r) =>
          (r.drug1 === 'simvastatin' && r.drug2 === 'clarithromycin') ||
          (r.drug1 === 'clarithromycin' && r.drug2 === 'simvastatin')
      )!;
      const ddi: DetectedPairwiseInteraction[] = [
        {
          drugA: 'simvastatin',
          drugB: 'clarithromycin',
          drugADisplay: 'Simvastatin',
          drugBDisplay: 'Clarithromycin',
          rule,
          timestamp: '2026-12-21T00:00:00.000Z',
        },
      ];
      const meds = [
        { name: 'Escitalopram', genericName: 'escitalopram', dosage: '10 mg' },
        { name: 'Simvastatin', genericName: 'simvastatin', dosage: '40 mg' },
        { name: 'Clarithromycin', genericName: 'clarithromycin', dosage: '500 mg' },
      ];
      const ev = buildClinicalEvidenceSummary({
        medications: meds,
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
        detectedInteractions: ddi,
        faersByMedication: { escitalopram: makeLiveFaers('escitalopram', 3.4, 310) },
      });
      const report = buildClinicalTierClassification({
        medications: meds,
        evidenceSummary: ev,
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
      });

      expect(report.medications[0].highestTier).toBe('RED');
      expect(report.medications[0].isContraindicated).toBe(true);
      const esc = report.medications.find((m) => m.activeIngredient === 'escitalopram')!;
      expect(esc.highestTier).toBe('HIGH_PRIORITY_ALERT');
      expect(esc.isContraindicated).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Multiple Serious Risks Caution Flag Without Altering Score Math
  // ---------------------------------------------------------------------------
  describe('Multiple Serious Risks caution indicator (non-score-altering)', () => {
    it('flags Multiple Serious Risks for CYP450 variation + high ADE rate without changing numeric score math', () => {
      const baseline = calculateMedicationRiskScore({
        medicationName: 'Bupropion',
        prrValue: 4.2,
        hasHighPrr: true,
        hasBoxedWarning: false,
        hasMetabolizerDefect: false,
        hasGeneticData: true,
        hasCyp450GeneticVariation: false,
      });

      const withCypVariation = calculateMedicationRiskScore({
        medicationName: 'Bupropion',
        prrValue: 4.2,
        hasHighPrr: true,
        hasBoxedWarning: false,
        hasMetabolizerDefect: false,
        hasGeneticData: true,
        hasCyp450GeneticVariation: true,
      });

      // Exact same numeric score math!
      expect(withCypVariation.score).toBe(baseline.score);
      expect(baseline.hasMultipleSeriousRisks).toBe(false);
      expect(withCypVariation.hasMultipleSeriousRisks).toBe(true);
      expect(withCypVariation.multipleSeriousRisksLabel).toBe('Multiple Serious Risks');
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Legacy Contraindication Detail Database Cleanliness
  // ---------------------------------------------------------------------------
  describe('Legacy contraindication-detail-database.ts integrity', () => {
    it('contains zero hardcoded patient genotypes or inflated clinical claims', () => {
      for (const [key, entry] of Object.entries(COMPREHENSIVE_CONTRAINDICATIONS_DB)) {
        const serialized = JSON.stringify(entry);
        expect(serialized, `${key} must not contain patientGenotypeObserved`).not.toContain(
          'patientGenotypeObserved'
        );
        expect(serialized, `${key} must not contain patientPhenotypeObserved`).not.toContain(
          'patientPhenotypeObserved'
        );
        expect(entry.clinicalSummary, `${key} must not claim individual probability`).not.toMatch(
          /\d+% chance of/i
        );
      }

      // Escitalopram monograph must cite CPIC 2023 accurately and NOT fabricate a 10 mg/day FDA cap or blanket contraindication
      const escDetail = getContraindicationDetail('Escitalopram (Lexapro)');
      expect(escDetail).not.toBeNull();
      expect(escDetail!.clinicalSummary).not.toMatch(/FDA-mandated ceiling of 10 mg\/day/i);
      expect(escDetail!.severityBadge).toMatch(/NOT A FORMAL CONTRAINDICATION/i);

      // Simvastatin monograph must NOT mislabel the 80 mg dosage restriction as an FDA Boxed Warning
      const simvaDetail = getContraindicationDetail('Simvastatin');
      expect(simvaDetail).not.toBeNull();
      expect(simvaDetail!.clinicalEvidence.fdaBoxedWarningExcerpt || '').not.toMatch(/FDA Boxed Warning/i);
      expect(simvaDetail!.clinicalEvidence.primaryBiomarker).toMatch(/SLCO1B1/i);

      // Dynamic fallback must NOT assert hardcoded patient genotypes
      const fallback = synthesizeDynamicContraindicationDetail('UnknownDrugXYZ');
      expect(JSON.stringify(fallback)).not.toContain('patientGenotypeObserved');
      expect(fallback.severityBadge).not.toMatch(/FORMAL CONTRAINDICATION/i);
    });

    it('provides peer-reviewed independent clinical & pharmacokinetic citations with limitations', () => {
      const escCitations = getIndependentClinicalResearchCitations('escitalopram');
      expect(escCitations.length).toBeGreaterThanOrEqual(2);
      for (const c of escCitations) {
        expect(c.citation.length).toBeGreaterThan(10);
        expect(c.keyFinding.length).toBeGreaterThan(15);
        expect(c.limitations.length).toBeGreaterThan(15);
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Dashboard-to-Physician-PDF Exact Parity
  // ---------------------------------------------------------------------------
  describe('Dashboard and Physician PDF parity', () => {
    it('renders identical HIGH-PRIORITY SAFETY ALERT, Multiple Serious Risks, confirmed ADR history, and research citations in PDF', async () => {
      const cyp2c19Im = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'OneOme RightMed' },
      ]);
      const confirmedAdrs: ConfirmedAdverseReactionRecord[] = [
        {
          id: 'adr-ssri-1',
          drugName: 'Sertraline',
          genericName: 'sertraline',
          drugClass: 'SSRI',
          reaction: 'Severe akathisia and acute agitation',
          severity: 'serious',
          confirmed: true,
          sourceDocumentName: 'Psychiatry_Chart_Note.pdf',
        },
      ];
      const meds = [
        {
          id: 'm1',
          name: 'Escitalopram (Lexapro)',
          genericName: 'escitalopram',
          dose: '10 mg',
          route: 'Oral',
          frequency: 'Daily',
          status: 'active' as const,
        },
      ];

      const ev = buildClinicalEvidenceSummary({
        medications: meds.map((m) => ({
          name: m.name,
          genericName: m.genericName,
          dosage: m.dose,
          status: m.status,
        })),
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
        confirmedAdverseReactions: confirmedAdrs,
        faersByMedication: { escitalopram: makeLiveFaers('escitalopram', 3.4, 310) },
      });

      const tierReport = buildClinicalTierClassification({
        medications: meds.map((m) => ({
          name: m.name,
          genericName: m.genericName,
          dosage: m.dose,
          status: m.status,
        })),
        evidenceSummary: ev,
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
        confirmedAdverseReactions: confirmedAdrs,
      });

      expect(tierReport.medications[0].highestTier).toBe('HIGH_PRIORITY_ALERT');
      expect(tierReport.medications[0].isContraindicated).toBe(false);

      const pdfService = new PdfExportService();
      const doc = await pdfService.buildDiscussionPacketDocument({
        packet: {
          generatedDate: '2026-12-21',
          patientProfile: { name: 'Parity Verification Patient' },
          confirmedMedications: [],
          laboratoryFindings: [
            {
              gene: 'CYP2C19',
              genotype: '*1/*3',
              phenotype: 'Intermediate Metabolizer',
              sourceLab: 'OneOme RightMed',
            },
          ],
          confirmedAdverseReactions: confirmedAdrs,
          generalDiscussionQuestions: ['Should we consider an alternative to escitalopram?'],
        },
        medications: meds,
        dnaFindings: [],
        interactions: [],
        questions: ['Should we consider an alternative to escitalopram?'],
        medicalHistory: 'Generalized anxiety disorder',
        patient: { name: 'Parity Verification Patient' },
        hasGeneticData: true,
        hasCyp450GeneticVariation: true,
        confirmedAdverseReactions: confirmedAdrs,
        clinicalEvidenceSummary: ev,
        clinicalTierReport: tierReport,
      });

      const pages: string[] = [];
      for (const p of (doc as any).internal.pages) {
        if (Array.isArray(p)) pages.push(p.join('\n'));
      }
      const pdfText = pages.join('\n').replace(/\\\(/g, '(').replace(/\\\)/g, ')');

      expect(pdfText).toContain('HIGH-PRIORITY SAFETY ALERT');
      expect(pdfText).toContain('Multiple Serious Risks');
      expect(pdfText).toContain('CONFIRMED PRIOR ADVERSE REACTION HISTORY');
      expect(pdfText).toContain('Severe akathisia and acute agitation');
      expect(pdfText).toContain('Independent Research:');
      expect(pdfText).toContain('Jukic');
      expect(pdfText).toContain('NOT a formal FDA Section 4 contraindication');
    });

    it('keeps Detailed Safety Findings counts, tier badges, and cards strictly synchronized with Evidence-Based Medication Safety Classification', () => {
      const cyp2c19Im = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'OneOme' },
      ]);
      const cyp2d6Conflict = resolveGeneStatusWithConflictDetection('CYP2D6', [
        { gene: 'CYP2D6', reportedGenotype: '*4/*4', reportedPhenotype: 'Poor Metabolizer', source: 'OneOme' },
        { gene: 'CYP2D6', reportedGenotype: '*1/*1', reportedPhenotype: 'Normal Metabolizer', source: 'Quest' },
      ]);
      const confirmedAdrs: ConfirmedAdverseReactionRecord[] = [
        {
          id: 'adr-sync-1',
          drugName: 'Escitalopram',
          genericName: 'escitalopram',
          drugClass: 'SSRI',
          reaction: 'Severe akathisia',
          severity: 'serious',
          confirmed: true,
          sourceDocumentName: 'Discharge Summary',
        },
      ];

      const medications = [
        { name: 'Escitalopram (Lexapro)', genericName: 'escitalopram', dosage: '10 mg' },
        { name: 'Codeine', genericName: 'codeine', dosage: '30 mg' },
        { name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg' },
      ];

      const ev = buildClinicalEvidenceSummary({
        medications,
        resolvedGenes: { CYP2C19: cyp2c19Im, CYP2D6: cyp2d6Conflict },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
        confirmedAdverseReactions: confirmedAdrs,
        faersByMedication: { escitalopram: makeLiveFaers('escitalopram', 3.4, 280) },
      });

      const tierReport = buildClinicalTierClassification({
        medications,
        evidenceSummary: ev,
        resolvedGenes: { CYP2C19: cyp2c19Im, CYP2D6: cyp2d6Conflict },
        hasUploadedGeneticData: true,
        confirmedAdverseReactions: confirmedAdrs,
      });

      const detailed = buildUnifiedDetailedSafetyFindings(tierReport);

      // Exact count parity across all 6 tiers
      expect(detailed.tierCounts).toEqual(tierReport.tierCounts);
      expect(detailed.medicationTierCounts).toEqual(tierReport.medicationTierCounts);
      expect(detailed.totalFlaggedFindings).toBe(
        tierReport.tierCounts.RED +
          tierReport.tierCounts.HIGH_PRIORITY_ALERT +
          tierReport.tierCounts.ORANGE +
          tierReport.tierCounts.YELLOW +
          tierReport.tierCounts.GRAY
      );
      expect(detailed.cards.length).toBe(detailed.totalFlaggedFindings);
      expect(detailed.greenControlCount).toBe(tierReport.tierCounts.GREEN);
      expect(detailed.greenControlMedications.map((m) => m.drugName)).toEqual(
        tierReport.medications.filter((m) => m.highestTier === 'GREEN').map((m) => m.drugName)
      );

      // Also verify a clean GREEN-only medication profile matches exactly
      const greenEv = buildClinicalEvidenceSummary({
        medications: [{ name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg' }],
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
      });
      const greenTier = buildClinicalTierClassification({
        medications: [{ name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg' }],
        evidenceSummary: greenEv,
        resolvedGenes: { CYP2C19: cyp2c19Im },
        hasUploadedGeneticData: true,
      });
      const greenDetailed = buildUnifiedDetailedSafetyFindings(greenTier);
      expect(greenDetailed.cards.length).toBe(0);
      expect(greenDetailed.greenControlCount).toBe(1);
      expect(greenDetailed.greenControlMedications.map((m) => m.drugName)).toEqual(['Amlodipine']);

      // High-Priority Safety Alert appears first and carries converging factors (never mislabeled as Formal Contraindication)
      expect(detailed.cards[0].tier).toBe('HIGH_PRIORITY_ALERT');
      expect(detailed.cards[0].drugName).toBe('Escitalopram (Lexapro)');
      expect(detailed.cards[0].isHighPrioritySafetyAlert).toBe(true);
      expect(detailed.cards[0].isContraindicated).toBe(false);
      expect(detailed.cards[0].contributingAlertFactors.length).toBeGreaterThanOrEqual(2);

      // GRAY conflict for Codeine (CYP2D6 conflict) is represented in Detailed Safety Findings too
      expect(
        detailed.cards.some((c) => c.tier === 'GRAY' && c.drugName === 'Codeine')
      ).toBe(true);

      // Cards are strictly ordered by TIER_PRIORITY_ORDER descending
      for (let i = 1; i < detailed.cards.length; i++) {
        expect(TIER_PRIORITY_ORDER[detailed.cards[i - 1].tier]).toBeGreaterThanOrEqual(
          TIER_PRIORITY_ORDER[detailed.cards[i].tier]
        );
      }
    });

    it('never emits duplicate FDA Boxed Warning or duplicate confirmed ADR cards for Fluoxetine or Bupropion', () => {
      const medications = [
        { name: 'Fluoxetine (Prozac)', genericName: 'fluoxetine', dosage: '20 mg' },
        { name: 'Bupropion (Wellbutrin)', genericName: 'bupropion', dosage: '150 mg' },
      ];
      const duplicateAdrs: ConfirmedAdverseReactionRecord[] = [
        {
          id: 'adr-dup-1',
          drugName: 'Fluoxetine (Prozac)',
          genericName: 'fluoxetine',
          drugClass: 'SSRI',
          reaction: 'Severe agitation / activation',
          severity: 'serious',
          confirmed: true,
          sourceDocumentName: 'Record_A.pdf',
        },
        {
          id: 'adr-dup-2',
          drugName: 'Fluoxetine',
          genericName: 'fluoxetine',
          drugClass: 'SSRI',
          reaction: 'Severe agitation / activation',
          severity: 'serious',
          confirmed: true,
          sourceDocumentName: 'Record_B.pdf',
        },
      ];

      const ev = buildClinicalEvidenceSummary({
        medications,
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        confirmedAdverseReactions: duplicateAdrs,
        // Simulate live openFDA SPL boxed warning text arriving alongside catalog structured boxed_warning
        fdaLabelWarningsByMedication: {
          fluoxetine: 'WARNING: SUICIDAL THOUGHTS AND BEHAVIORS Antidepressants increased the risk of suicidal thoughts...',
          bupropion: 'WARNING: SUICIDAL THOUGHTS AND BEHAVIORS Antidepressants increased the risk of suicidal thoughts...',
        },
      });

      // Strictly 1 FDA Boxed Warning per drug in evidenceSummary
      expect(
        ev.fdaLabelingWarnings.filter(
          (w) => w.genericKey === 'fluoxetine' && w.warningType === 'FDA Boxed Warning'
        ).length
      ).toBe(1);
      expect(
        ev.fdaLabelingWarnings.filter(
          (w) => w.genericKey === 'bupropion' && w.warningType === 'FDA Boxed Warning'
        ).length
      ).toBe(1);
      // Duplicate confirmed ADRs collapsed to 1
      expect(ev.confirmedAdverseReactions.length).toBe(1);

      const tierReport = buildClinicalTierClassification({
        medications,
        evidenceSummary: ev,
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        confirmedAdverseReactions: duplicateAdrs,
      });

      const detailed = buildUnifiedDetailedSafetyFindings(tierReport);

      // Strictly 1 FDA Boxed Warning card per drug in Detailed Safety Findings
      expect(
        detailed.cards.filter(
          (c) => c.activeIngredient === 'fluoxetine' && c.evidenceType === 'FDA Labeling (Boxed Warning)'
        ).length
      ).toBe(1);
      expect(
        detailed.cards.filter(
          (c) => c.activeIngredient === 'bupropion' && c.evidenceType === 'FDA Labeling (Boxed Warning)'
        ).length
      ).toBe(1);
      // Strictly 1 confirmed ADR card for Fluoxetine
      expect(
        detailed.cards.filter(
          (c) => c.activeIngredient === 'fluoxetine' && c.evidenceType === 'Confirmed Prior Adverse Reaction History'
        ).length
      ).toBe(1);

      // Exact count parity still holds across Evidence Classification and Detailed Safety Findings
      expect(detailed.tierCounts).toEqual(tierReport.tierCounts);
      expect(detailed.cards.length).toBe(detailed.totalFlaggedFindings);

      // Detailed Safety Findings groups strictly ONE top-level card per flagged medication (zero repeated drugs)
      expect(detailed.medicationGroups.length).toBe(2);
      expect(new Set(detailed.medicationGroups.map((g) => g.activeIngredient)).size).toBe(
        detailed.medicationGroups.length
      );
      expect(
        detailed.medicationGroups.reduce((sum, g) => sum + g.findings.length, 0)
      ).toBe(detailed.totalFlaggedFindings);
    });

    it('strips duplicated Highlights boxed warning suffix from live openFDA SPL text (e.g., Escitalopram / Warfarin)', () => {
      const rawDuplicatedWarfarin =
        'WARNING: BLEEDING RISK Warfarin sodium can cause major or fatal bleeding (see Warnings and Precautions [ 5.1 ]). Perform regular monitoring of INR in all treated patients. WARNING: BLEEDING RISK See full prescribing information for complete boxed warning. Warfarin sodium can cause major or fatal bleeding ( 5.1 ) Perform regular monitoring of INR.';

      const ev = buildClinicalEvidenceSummary({
        medications: [{ name: 'Warfarin (Coumadin)', genericName: 'warfarin', dosage: '5 mg' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        fdaLabelWarningsByMedication: {
          warfarin: rawDuplicatedWarfarin,
        },
      });

      const boxed = ev.fdaLabelingWarnings.filter((w) => w.warningType === 'FDA Boxed Warning');
      expect(boxed.length).toBe(1);
      expect(boxed[0].summary).toContain('Warfarin sodium can cause major or fatal bleeding');
      expect(boxed[0].summary).not.toContain('See full prescribing information for complete boxed warning');
    });
  });

  // ---------------------------------------------------------------------------
  // 8. Multi-Gene PGx Table Parsing, OneOme/Quest Label Normalization & Anti-False-Conflict Guard
  // ---------------------------------------------------------------------------
  describe('Multi-gene OneOme & Quest PGx parsing without false GRAY conflicts', () => {
    it('parses stacked multi-gene PGx tables (Gene -> Phenotype) across all 6 pharmacogenes without off-by-one phenotype shifts', async () => {
      const advisor = Object.create(PharmacogenomicsAdvisor.prototype) as PharmacogenomicsAdvisor;
      (advisor as unknown as Record<string, unknown>)['patientProfile'] = () => null;

      // Realistic stacked PDF text extraction from OneOme RightMed / Quest (including intervening non-monitored gene CYP4F2)
      const oneOmeStackedReport = `
        ONEOME RIGHTMED COMPREHENSIVE TEST REPORT
        Patient Name: Jordan Avery
        Medication: Escitalopram 10 mg daily
        Gene Summary
        CYP2B6 *1/*6
        Reduced activity
        CYP2C19 *1/*3
        Intermediate metabolizer
        CYP2D6 *4+*68/*41
        Poor to intermediate metabolizer
        CYP4F2 *1/*3
        Reduced activity
        DPYD *1/*1
        Normal activity
        SLCO1B1 *1B/*1B
        Normal activity
        VKORC1 -1639G>A G/A
        Low activity
      `;

      // Accompanying non-molecular clinical progress note with educational prose mentioning CYP2C19/CYP2D6
      const clinicProgressNote = `
        PSYCHIATRY PROGRESS NOTE
        Patient Name: Jordan Avery
        Assessment: In patients with CYP2C19 poor metabolizer status or CYP2D6 poor activity, SSRI exposure can be increased.
        Continue monitoring Escitalopram 10 mg daily.
      `;

      const parsed = await advisor.parsePatientDocuments([
        { name: 'OneOme_RightMed_Report.pdf', type: 'application/pdf', textContent: oneOmeStackedReport, size: 2200 },
        { name: 'Clinic_Progress_Note.pdf', type: 'application/pdf', textContent: clinicProgressNote, size: 950 },
      ]);

      const byGene = (gene: string) =>
        resolveGeneStatusWithConflictDetection(
          gene,
          (parsed.laboratoryFindings ?? [])
            .filter((lf) => lf.gene.toUpperCase() === gene)
            .map((lf) => ({
              gene,
              reportedGenotype: lf.reportedGenotype,
              reportedPhenotype: lf.reportedPhenotype,
              source: lf.sourceDocumentName || 'Uploaded Report',
            }))
        );

      const cyp2b6 = byGene('CYP2B6');
      const cyp2c19 = byGene('CYP2C19');
      const cyp2d6 = byGene('CYP2D6');
      const dpyd = byGene('DPYD');
      const slco1b1 = byGene('SLCO1B1');
      const vkorc1 = byGene('VKORC1');

      expect(cyp2b6.hasConflict).toBe(false);
      expect(cyp2b6.phenotype).toBe('Intermediate Metabolizer');
      expect(cyp2b6.genotype).toBe('*1/*6');

      expect(cyp2c19.hasConflict).toBe(false);
      expect(cyp2c19.phenotype).toBe('Intermediate Metabolizer');
      expect(cyp2c19.genotype).toBe('*1/*3');

      expect(cyp2d6.hasConflict).toBe(false);
      expect(cyp2d6.phenotype).toBe('Intermediate Metabolizer');
      expect(cyp2d6.genotype).toBe('*4+*68/*41');

      expect(dpyd.hasConflict).toBe(false);
      expect(dpyd.phenotype).toBe('Normal Metabolizer');
      expect(dpyd.genotype).toBe('*1/*1');

      expect(slco1b1.hasConflict).toBe(false);
      expect(slco1b1.phenotype).toBe('Normal Function');
      expect(slco1b1.genotype).toBe('*1B/*1B');

      expect(vkorc1.hasConflict).toBe(false);
      expect(vkorc1.phenotype).toBe('Intermediate Sensitivity');

      // Escitalopram must resolve to an actionable CYP2C19 *1/*3 finding, NOT GRAY conflicting!
      const evalEsc = evaluateDrugSpecificPgx('Escitalopram (Lexapro)', 'escitalopram', { CYP2C19: cyp2c19 });
      expect(evalEsc?.clinicalActionTier).toBe('caution_monitor');
      expect(evalEsc?.isActionable).toBe(true);
      expect(evalEsc?.hasConflict).toBe(false);
    });

    it('supports OneOme card layout (Phenotype above Gene), range labels (Intermediate to Normal), and ignores synthetic default strings', async () => {
      const advisor = Object.create(PharmacogenomicsAdvisor.prototype) as PharmacogenomicsAdvisor;
      (advisor as unknown as Record<string, unknown>)['patientProfile'] = () => null;

      const oneOmeCardReport = `
        ONEOME RIGHTMED REPORT
        Intermediate to normal metabolizer
        CYP2D6 *1/*41
        Intermediate metabolizer
        CYP2C19 *1/*3
        Normal function
        SLCO1B1 *1B/*1B
      `;

      const parsed = await advisor.parsePatientDocuments([
        { name: 'OneOme_Cards.pdf', type: 'application/pdf', textContent: oneOmeCardReport, size: 1000 },
      ]);

      const cyp2d6Lab = (parsed.laboratoryFindings ?? []).find((l) => l.gene === 'CYP2D6');
      const cyp2c19Lab = (parsed.laboratoryFindings ?? []).find((l) => l.gene === 'CYP2C19');
      const slco1b1Lab = (parsed.laboratoryFindings ?? []).find((l) => l.gene === 'SLCO1B1');

      expect(cyp2d6Lab?.reportedGenotype).toBe('*1/*41');
      expect(cyp2d6Lab?.reportedPhenotype).toBe('Normal Metabolizer');
      expect(cyp2c19Lab?.reportedGenotype).toBe('*1/*3');
      expect(cyp2c19Lab?.reportedPhenotype).toBe('Intermediate Metabolizer');
      expect(slco1b1Lab?.reportedGenotype).toBe('*1B/*1B');
      expect(slco1b1Lab?.reportedPhenotype).toBe('Normal Function');

      // Synthetic app-default tokens ("Reported by laboratory" or bare gene name as genotype) must NOT cause false conflicts
      const syntheticGuard = resolveGeneStatusWithConflictDetection('CYP2C19', [
        { gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', source: 'OneOme' },
        { gene: 'CYP2C19', reportedGenotype: 'CYP2C19', reportedPhenotype: 'Reported by laboratory', source: 'Detected Variant' },
      ]);
      expect(syntheticGuard.hasConflict).toBe(false);
      expect(syntheticGuard.phenotype).toBe('Intermediate Metabolizer');
      expect(syntheticGuard.genotype).toBe('*1/*3');
    });

    it('still fails closed on genuine two-lab molecular conflicts and surfaces explicit conflict details in the summary', async () => {
      const advisor = Object.create(PharmacogenomicsAdvisor.prototype) as PharmacogenomicsAdvisor;
      (advisor as unknown as Record<string, unknown>)['patientProfile'] = () => null;

      const reportA = `
        ONEOME RIGHTMED REPORT
        CYP2C19 *1/*3 Intermediate Metabolizer
      `;
      const reportB = `
        QUEST DIAGNOSTICS PHARMACOGENOMICS REPORT
        CYP2C19 *1/*17 Rapid Metabolizer
      `;

      const parsed = await advisor.parsePatientDocuments([
        { name: 'OneOme_Report.pdf', type: 'application/pdf', textContent: reportA, size: 500 },
        { name: 'Quest_Report.pdf', type: 'application/pdf', textContent: reportB, size: 500 },
      ]);

      const cyp2c19Obs = (parsed.laboratoryFindings ?? [])
        .filter((l) => l.gene.toUpperCase() === 'CYP2C19')
        .map((l) => ({
          gene: 'CYP2C19',
          reportedGenotype: l.reportedGenotype,
          reportedPhenotype: l.reportedPhenotype,
          source: l.sourceDocumentName || 'Uploaded Report',
        }));

      expect(cyp2c19Obs.length).toBe(2);
      const resolved = resolveGeneStatusWithConflictDetection('CYP2C19', cyp2c19Obs);
      expect(resolved.hasConflict).toBe(true);
      expect(resolved.phenotype).toBe('Indeterminate / Conflicting');

      const ev = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram (Lexapro)', genericName: 'escitalopram', dosage: '10 mg' }],
        resolvedGenes: { CYP2C19: resolved },
        hasUploadedGeneticData: true,
        detectedInteractions: [],
      });

      const conflictGap = ev.unknownOrInsufficientInformation.find(
        (u) => u.reasonType === 'conflicting_genetic_result' && u.gene === 'CYP2C19'
      );
      expect(conflictGap).toBeDefined();
      expect(conflictGap!.detail).toMatch(/OneOme_Report\.pdf.*Quest_Report\.pdf|\*1\/\*3.*\*1\/\*17/i);
    });
  });
});

