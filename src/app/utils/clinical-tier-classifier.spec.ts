import { describe, it, expect } from 'vitest';
import {
  buildClinicalEvidenceSummary,
  type ClinicalEvidenceMedicationInput,
} from './clinical-evidence-summary';
import {
  buildClinicalTierClassification,
  TIER_PRIORITY_ORDER,
} from './clinical-tier-classifier';
import { CLINICAL_DRUG_INTERACTION_RULES } from './drug-interaction-database';
import type { DetectedPairwiseInteraction } from '../models/drug-interaction.models';
import {
  CLINICAL_REFERENCE_CASES,
  CLINICAL_REFERENCE_CASES_METADATA,
} from '../data/clinical-reference-cases';
import {
  resolveCanonicalGenePhenotype,
  evaluateDrugSpecificPgx,
  normalizeDrugGenericKey,
} from './clinical-pgx-rules';
import { PdfExportService } from '../services/pdf-export.service';

function detectInteractions(medNames: string[]): DetectedPairwiseInteraction[] {
  const keys = medNames.map((n) => ({ raw: n, key: normalizeDrugGenericKey(n) || n.toLowerCase().trim() }));
  const detected: DetectedPairwiseInteraction[] = [];
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = keys[i].key;
      const b = keys[j].key;
      const rule = CLINICAL_DRUG_INTERACTION_RULES.find(
        (r) =>
          (r.drug1 === a && r.drug2 === b) ||
          (r.drug1 === b && r.drug2 === a)
      );
      if (rule) {
        detected.push({
          drugA: a,
          drugB: b,
          drugADisplay: keys[i].raw,
          drugBDisplay: keys[j].raw,
          rule,
          timestamp: '2026-12-20T00:00:00.000Z',
        });
      }
    }
  }
  return detected;
}

describe('Phase 4 & 5 — Deterministic 5-Tier Clinical Evidence Classifier & Synthetic Reference Cases', () => {
  it('declares synthetic reference-case set metadata accurately as non-clinically-validated', () => {
    expect(CLINICAL_REFERENCE_CASES_METADATA.version).toBeTruthy();
    expect(CLINICAL_REFERENCE_CASES_METADATA.isClinicallyValidated).toBe(false);
    expect(CLINICAL_REFERENCE_CASES_METADATA.validationNotice).toMatch(/NOT constitute independent clinical validation/i);
    expect(CLINICAL_REFERENCE_CASES.length).toBeGreaterThanOrEqual(15);
  });

  for (const rc of CLINICAL_REFERENCE_CASES) {
    it(`${rc.id}: ${rc.title}`, () => {
      const detectedInteractions = detectInteractions(
        rc.medications.map((m) => m.genericName || m.name)
      );

      const evidenceSummary = buildClinicalEvidenceSummary({
        medications: rc.medications,
        resolvedGenes: rc.resolvedGenes,
        hasUploadedGeneticData: rc.hasUploadedGeneticData,
        detectedInteractions,
        faersByMedication: rc.faersByMedication,
      });

      const report = buildClinicalTierClassification({
        medications: rc.medications,
        evidenceSummary,
        resolvedGenes: rc.resolvedGenes,
        hasUploadedGeneticData: rc.hasUploadedGeneticData,
        clinicalContext: rc.clinicalContext,
      });

      const target = report.medications.find(
        (m) => m.drugName.toLowerCase() === rc.expectedTargetDrug.toLowerCase()
      );
      expect(target, `Expected target medication ${rc.expectedTargetDrug} in ${rc.id}`).toBeDefined();
      expect(target!.highestTier).toBe(rc.expectedHighestTier);

      if (rc.expectedMustNotBeRed) {
        expect(target!.highestTier).not.toBe('RED');
        expect(target!.isContraindicated).toBe(false);
      }

      if (rc.expectedCoexistingTiers) {
        for (const expectedTier of rc.expectedCoexistingTiers) {
          expect(
            target!.coexistingTierCounts[expectedTier],
            `${rc.id} should have coexisting ${expectedTier} finding`
          ).toBeGreaterThan(0);
        }
      }

      // Every single finding must populate all Requirement #13 explainability fields
      for (const finding of target!.findings) {
        expect(finding.drugName.length).toBeGreaterThan(0);
        expect(finding.activeIngredient.length).toBeGreaterThan(0);
        expect(finding.relevantPatientInputs.length).toBeGreaterThan(0);
        expect(finding.exactFinding.length).toBeGreaterThan(10);
        expect(finding.evidenceType.length).toBeGreaterThan(0);
        expect(finding.mechanism.length).toBeGreaterThan(10);
        expect(finding.sourceAndVersion.length).toBeGreaterThan(5);
        expect(finding.limitations.length).toBeGreaterThan(10);
        expect(finding.clinicianQuestions.length).toBeGreaterThan(0);
      }
    });
  }

  it('never classifies simvastatin 80 mg restriction as an FDA Boxed Warning', () => {
    const meds: ClinicalEvidenceMedicationInput[] = [
      { name: 'Simvastatin', genericName: 'simvastatin', dosage: '80 mg daily', status: 'active' },
    ];
    const ev = buildClinicalEvidenceSummary({
      medications: meds,
      resolvedGenes: {},
      hasUploadedGeneticData: false,
      detectedInteractions: [],
    });

    const simvaWarnings = ev.fdaLabelingWarnings.filter((w) => w.genericKey === 'simvastatin');
    expect(simvaWarnings.some((w) => w.warningType === 'FDA Dosage Restriction')).toBe(true);
    expect(simvaWarnings.some((w) => w.warningType === 'FDA Boxed Warning')).toBe(false);
  });

  it('resolves SLCO1B1 diplotypes accurately and fails closed on raw single-SNP calls', () => {
    expect(resolveCanonicalGenePhenotype('SLCO1B1', undefined, '*1/*1').phenotype).toBe('Normal Function');
    expect(resolveCanonicalGenePhenotype('SLCO1B1', undefined, '*1/*5').phenotype).toBe('Decreased Function');
    expect(resolveCanonicalGenePhenotype('SLCO1B1', undefined, '*5/*5').phenotype).toBe('Poor Function');

    const rawSnp = resolveCanonicalGenePhenotype('SLCO1B1', undefined, 'rs4149056 T/C');
    expect(rawSnp.phenotype).not.toBe('Poor Function');
    expect(['Indeterminate / Conflicting', 'Not Tested']).toContain(rawSnp.phenotype);
  });

  it('distinguishes active parent drug (escitalopram) from prodrug (clopidogrel) pharmacologically', () => {
    const cyp2c19Pm = {
      CYP2C19: {
        gene: 'CYP2C19',
        geneRole: 'metabolic_enzyme' as const,
        genotype: '*2/*2',
        phenotype: 'Poor Metabolizer' as const,
        isTested: true,
        isActionableVariant: true,
        hasConflict: false,
        observations: [],
        source: 'Synthetic Lab',
      },
    };
    const escEval = evaluateDrugSpecificPgx('Escitalopram', 'escitalopram', cyp2c19Pm);
    const clopEval = evaluateDrugSpecificPgx('Clopidogrel', 'clopidogrel', cyp2c19Pm);

    expect(escEval?.drugRole).toBe('active_parent_drug');
    expect(escEval?.pharmacokineticDirection).toBe('increased_exposure_adverse_effect_concern');

    expect(clopEval?.drugRole).toBe('prodrug');
    expect(clopEval?.pharmacokineticDirection).toBe('reduced_prodrug_bioactivation');
  });

  it('never hides a RED contraindication behind lower coexisting findings and sorts RED first', () => {
    const meds: ClinicalEvidenceMedicationInput[] = [
      { name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg', status: 'active' },
      { name: 'Simvastatin', genericName: 'simvastatin', dosage: '40 mg', status: 'active' },
      { name: 'Clarithromycin', genericName: 'clarithromycin', dosage: '500 mg', status: 'active' },
    ];
    const detectedInteractions = detectInteractions(
      meds.map((m) => m.genericName!)
    );

    const ev = buildClinicalEvidenceSummary({
      medications: meds,
      resolvedGenes: {},
      hasUploadedGeneticData: false,
      detectedInteractions,
    });
    const report = buildClinicalTierClassification({
      medications: meds,
      evidenceSummary: ev,
      resolvedGenes: {},
      hasUploadedGeneticData: false,
    });

    // RED medications must be sorted ahead of GREEN/GRAY medications
    expect(TIER_PRIORITY_ORDER[report.medications[0].highestTier]).toBe(TIER_PRIORITY_ORDER.RED);
    const simva = report.medications.find((m) => m.activeIngredient === 'simvastatin')!;
    expect(simva.highestTier).toBe('RED');
    expect(simva.findings[0].tier).toBe('RED');
  });

  it('explicitly labels GREEN coverage controls as NOT a guarantee of safety', () => {
    const meds: ClinicalEvidenceMedicationInput[] = [
      { name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg', status: 'active' },
    ];
    const ev = buildClinicalEvidenceSummary({
      medications: meds,
      resolvedGenes: {
        CYP2C19: {
          gene: 'CYP2C19',
          geneRole: 'metabolic_enzyme',
          genotype: '*1/*1',
          phenotype: 'Normal Metabolizer',
          isTested: true,
          isActionableVariant: false,
          hasConflict: false,
          observations: [],
          source: 'Lab',
        },
      },
      hasUploadedGeneticData: true,
      detectedInteractions: [],
    });
    const report = buildClinicalTierClassification({
      medications: meds,
      evidenceSummary: ev,
      hasUploadedGeneticData: true,
    });

    expect(report.medications[0].highestTier).toBe('GREEN');
    expect(report.medications[0].notAGuaranteeOfSafetyNotice).toMatch(/NOT a guarantee of safety/i);
    expect(report.medications[0].findings[0].exactFinding).toMatch(/NOT a guarantee of safety/i);
  });

  it('maintains dashboard and PDF clinical parity on 5-tier classification and urgent-symptom guidance', async () => {
    const meds = [
      { id: 'm1', name: 'Simvastatin', genericName: 'simvastatin', dose: '40 mg', route: 'Oral', frequency: 'Daily', status: 'active' as const },
      { id: 'm2', name: 'Clarithromycin', genericName: 'clarithromycin', dose: '500 mg', route: 'Oral', frequency: 'BID', status: 'active' as const },
    ];
    const detectedInteractions = detectInteractions(['simvastatin', 'clarithromycin']);
    const ev = buildClinicalEvidenceSummary({
      medications: meds.map((m) => ({ name: m.name, genericName: m.genericName, dosage: m.dose, status: m.status })),
      resolvedGenes: {},
      hasUploadedGeneticData: false,
      detectedInteractions,
    });
    const tierReport = buildClinicalTierClassification({
      medications: meds.map((m) => ({ name: m.name, genericName: m.genericName, dosage: m.dose, status: m.status })),
      evidenceSummary: ev,
      hasUploadedGeneticData: false,
    });

    const pdfService = new PdfExportService();
    const doc = await pdfService.buildDiscussionPacketDocument({
      packet: {
        generatedDate: '2026-12-20',
        patientProfile: { name: 'Synthetic Parity Patient' },
        confirmedMedications: [],
        laboratoryFindings: [],
        drugDrugInteractions: [],
        generalDiscussionQuestions: ['Should simvastatin be paused while taking clarithromycin?'],
      },
      medications: meds,
      dnaFindings: [],
      interactions: [],
      questions: ['Should simvastatin be paused while taking clarithromycin?'],
      medicalHistory: 'Hyperlipidemia',
      patient: { name: 'Synthetic Parity Patient' },
      hasGeneticData: false,
      clinicalEvidenceSummary: ev,
      clinicalTierReport: tierReport,
    });

    const pages: string[] = [];
    for (const p of (doc as any).internal.pages) {
      if (Array.isArray(p)) pages.push(p.join('\n'));
    }
    const pdfText = pages.join('\n').replace(/\\\(/g, '(').replace(/\\\)/g, ')');

    expect(pdfText).toContain('5-TIER EVIDENCE CLASSIFICATION');
    expect(pdfText).toContain('RED');
    expect(pdfText).toContain('Urgent Symptoms:');
    expect(pdfText).toContain('Record Verification:');
    expect(pdfText).toContain('does not claim HIPAA certification');
    expect(pdfText).not.toContain('Official Doctor Safety Report');
  });
});
