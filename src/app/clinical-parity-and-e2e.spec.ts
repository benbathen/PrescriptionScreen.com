import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { PharmacogenomicsAdvisor } from './services/pharmacogenomics.service';
import { DrugInteractionService } from './services/drug-interaction.service';
import { PdfExportService } from './services/pdf-export.service';
import { buildClinicalEvidenceSummary } from './utils/clinical-evidence-summary';
import { resolvePatientGeneStatuses } from './utils/clinical-pgx-rules';
import type { EvidenceSummaryPacket, LiveFaersPrrResult, Medication } from './models/health.models';

function extractPdfRenderedText(doc: any): string {
  const pages: string[] = [];
  if (Array.isArray(doc?.internal?.pages)) {
    for (const p of doc.internal.pages) {
      if (Array.isArray(p)) {
        pages.push(p.join('\n'));
      } else if (typeof p === 'string') {
        pages.push(p);
      }
    }
  }
  return pages.join('\n').replace(/\\\(/g, '(').replace(/\\\)/g, ')');
}

describe('Clinical Evidence Separation, FAERS Guardrails, Dashboard-to-PDF Parity & Synthetic E2E Pipeline', () => {
  let pgx: PharmacogenomicsAdvisor;
  let dis: DrugInteractionService;
  let pdfExport: PdfExportService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient()],
    });
    pgx = TestBed.inject(PharmacogenomicsAdvisor);
    dis = TestBed.inject(DrugInteractionService);
    pdfExport = TestBed.inject(PdfExportService);
    pgx.clearAllMedicalInformation();
  });

  describe('FAERS Statistical Guardrails & Unavailable Live Data Handling', () => {
    it('never allows a FAERS statistical signal alone to establish a clinical contraindication', () => {
      pgx.currentMedications.set([
        {
          id: 'med-esc-1',
          name: 'Escitalopram',
          genericName: 'Escitalopram',
          dosage: '10 mg',
          frequency: 'Daily',
          route: 'Oral',
          status: 'active',
        },
      ]);

      const verifiedLiveFaers: LiveFaersPrrResult = {
        prr: 4.5,
        livePrr: 4.5,
        prrLowerCi: 4.1,
        prrUpperCi: 4.9,
        ror: 4.6,
        rorLowerCi: 4.2,
        rorUpperCi: 5.0,
        liveChiSquare: 1840.2,
        liveA: 612,
        liveB: 48200,
        liveC: 8400,
        liveD: 19500000,
        liveTotalDrug: 48812,
        liveTotalOther: 19508400,
        signalDetected: true,
        isRedFlag: true,
        dataProvenance: 'verified_live_faers',
        isVerifiedLiveFaers: true,
        statisticalDisclosure: {
          dataProvenance: 'verified_live_faers',
          isVerifiedLiveFaers: true,
          adverseEventDefinition: 'MedDRA PTs: AGGRESSION, AKATHISIA, HOMICIDAL IDEATION',
          dataPeriod: '2004-01-01 through 2026-12-01 (openFDA FAERS cumulative)',
          comparatorDefinition: 'All other primary-suspect drug reports in openFDA FAERS',
          suspectDrugCriteria: 'Primary suspect drug reports only (drugcharacterization:1)',
          contingencyTable: {
            a: 612,
            b: 48200,
            c: 8400,
            d: 19500000,
            targetTotal: 48812,
            comparatorTotal: 19508400,
            totalEvaluated: 19557212,
          },
          calculationMethod: '2x2 PRR/ROR with 95% CI and Yates chi-square',
          interpretationGuardrail:
            'Statistical pharmacovigilance signal only. NOT an incidence rate; does NOT adjust for prescription exposure; NEVER alone establishes a clinical contraindication.',
        },
      };

      // Check PGx service contraindication check without any DNA defect
      const status = pgx.checkMedicationContraindication(pgx.currentMedications()[0]);
      expect(status.isContraindicated).toBe(false);

      // Check 5-category summary
      const summary = buildClinicalEvidenceSummary({
        medications: [{ name: 'Escitalopram', genericName: 'escitalopram' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        faersByMedication: { escitalopram: verifiedLiveFaers },
      });

      expect(summary.statisticalPharmacovigilanceSignals).toHaveLength(1);
      const sig = summary.statisticalPharmacovigilanceSignals[0];
      expect(sig.establishesContraindication).toBe(false);
      expect(sig.isVerifiedLiveFaers).toBe(true);
      expect(sig.disclosure.contingencyTable?.a).toBe(612);
      expect(sig.disclosure.contingencyTable?.b).toBe(48200);
      expect(sig.disclosure.contingencyTable?.c).toBe(8400);
      expect(sig.disclosure.contingencyTable?.d).toBe(19500000);
      expect(sig.disclosure.suspectDrugCriteria).toMatch(/Primary suspect/i);
      expect(sig.disclosure.interpretationGuardrail).not.toMatch(/adjusting for prescription volume/i);
    });

    it('routes provisional/unavailable live FAERS responses to Category 5 (Unknown/Insufficient) instead of showing placeholder numbers as live FDA results', () => {
      const unavailableFaers: LiveFaersPrrResult = {
        prr: null,
        livePrr: null,
        signalDetected: false,
        isRedFlag: false,
        dataProvenance: 'provisional_unavailable',
        isVerifiedLiveFaers: false,
      };

      const summary = buildClinicalEvidenceSummary({
        medications: [{ name: 'Atorvastatin', genericName: 'atorvastatin' }],
        resolvedGenes: {},
        hasUploadedGeneticData: false,
        detectedInteractions: [],
        faersByMedication: { atorvastatin: unavailableFaers },
      });

      expect(summary.statisticalPharmacovigilanceSignals).toHaveLength(0);
      expect(
        summary.unknownOrInsufficientInformation.some(
          (u) => u.reasonType === 'unavailable_faers_data' && u.medicationName === 'Atorvastatin'
        )
      ).toBe(true);
    });
  });

  describe('Free Dashboard vs. Paid PDF Exact Evidence Parity (All 5 Categories)', () => {
    it('renders identical findings and authoritative CPIC/FDA citations across all 5 categories in both the dashboard summary and the paid PDF', async () => {
      const resolvedGenes = resolvePatientGeneStatuses([
        { gene: 'CYP2C19', reportedPhenotype: 'Poor Metabolizer', reportedGenotype: '*2/*2', source: 'OneOme' },
        { gene: 'SLCO1B1', reportedPhenotype: 'Poor Function', reportedGenotype: '*5/*5', source: 'OneOme' },
        { gene: 'CYP2D6', reportedPhenotype: 'Normal Metabolizer', reportedGenotype: '*1/*1', source: 'OneOme' },
      ]);

      const meds: Medication[] = [
        { id: 'm1', name: 'Escitalopram', genericName: 'escitalopram', dose: '10 mg', frequency: 'Daily', route: 'Oral', status: 'active' },
        { id: 'm2', name: 'Clopidogrel', genericName: 'clopidogrel', dose: '75 mg', frequency: 'Daily', route: 'Oral', status: 'active' },
        { id: 'm3', name: 'Warfarin', genericName: 'warfarin', dose: '5 mg', frequency: 'Daily', route: 'Oral', status: 'active' },
        { id: 'm4', name: 'Ibuprofen', genericName: 'ibuprofen', dose: '400 mg', frequency: 'PRN', route: 'Oral', status: 'active' },
        { id: 'm5', name: 'Simvastatin', genericName: 'simvastatin', dose: '40 mg', frequency: 'Daily', route: 'Oral', status: 'active' },
        { id: 'm6', name: 'Codeine', genericName: 'codeine', dose: '30 mg', frequency: 'PRN', route: 'Oral', status: 'active' },
      ];

      const ddiReport = dis.evaluateMedicationList(meds.map((m) => m.name));
      const liveFaers: LiveFaersPrrResult = {
        prr: 3.45,
        livePrr: 3.45,
        prrLowerCi: 3.1,
        prrUpperCi: 3.85,
        ror: 3.52,
        rorLowerCi: 3.15,
        rorUpperCi: 3.92,
        liveChiSquare: 412.5,
        liveA: 245,
        liveB: 31000,
        liveC: 7900,
        liveD: 18900000,
        liveTotalDrug: 31245,
        liveTotalOther: 18907900,
        signalDetected: true,
        isRedFlag: true,
        dataProvenance: 'verified_live_faers',
        isVerifiedLiveFaers: true,
        statisticalDisclosure: {
          dataProvenance: 'verified_live_faers',
          isVerifiedLiveFaers: true,
          adverseEventDefinition: 'MedDRA Preferred Terms: AGGRESSION, AKATHISIA, HOMICIDE',
          dataPeriod: '2004-01-01 through 2026-12-01 (openFDA FAERS cumulative)',
          comparatorDefinition: 'All other primary-suspect drug reports in openFDA FAERS',
          suspectDrugCriteria: 'Primary suspect drug reports only (drugcharacterization:1)',
          contingencyTable: {
            a: 245,
            b: 31000,
            c: 7900,
            d: 18900000,
            targetTotal: 31245,
            comparatorTotal: 18907900,
            totalEvaluated: 18939145,
          },
          calculationMethod: '2x2 PRR/ROR with 95% Woolf CI and Yates chi-square',
          interpretationGuardrail:
            'Statistical reporting signal only; NOT an incidence rate and does NOT establish a clinical contraindication.',
        },
      };

      const dashboardSummary = buildClinicalEvidenceSummary({
        medications: meds.map((m) => ({ name: m.name, genericName: m.genericName })),
        resolvedGenes,
        hasUploadedGeneticData: true,
        detectedInteractions: ddiReport.detectedInteractions,
        faersByMedication: { escitalopram: liveFaers },
        fdaLabelWarningsByMedication: {
          clopidogrel: 'FDA Boxed Warning: Diminished antiplatelet effect in CYP2C19 poor metabolizers.',
        },
      });

      const packet: EvidenceSummaryPacket = {
        generatedDate: '2026-12-19',
        patientProfile: { name: 'Parity Audit Patient', dateOfBirth: '1970-04-10' },
        confirmedMedications: [],
        laboratoryFindings: [
          { id: 'l1', gene: 'CYP2C19', reportedGenotype: '*2/*2', reportedPhenotype: 'Poor Metabolizer', labName: 'OneOme' },
          { id: 'l2', gene: 'SLCO1B1', reportedGenotype: '*5/*5', reportedPhenotype: 'Poor Function', labName: 'OneOme' },
          { id: 'l3', gene: 'CYP2D6', reportedGenotype: '*1/*1', reportedPhenotype: 'Normal Metabolizer', labName: 'OneOme' },
        ],
      };

      const doc = await pdfExport.buildDiscussionPacketDocument({
        packet,
        medications: meds,
        dnaFindings: [],
        interactions: dashboardSummary.establishedDrugInteractions.map((i) => ({
          id: i.id,
          medicineNames: `${i.drugA} + ${i.drugB}`,
          severity: i.severity,
          classification: i.classification,
          plainExplanation: i.mechanism,
          suggestedAction: i.recommendedAction,
          evidenceCitation: i.evidenceCitation,
        })),
        questions: ['Review all five clinical evidence categories with prescribing physician.'],
        medicalHistory: 'Atrial fibrillation, hyperlipidemia, depression',
        patient: { name: 'Parity Audit Patient', dateOfBirth: '1970-04-10' },
        hasGeneticData: true,
        clinicalEvidenceSummary: dashboardSummary,
      });

      const pdfText = extractPdfRenderedText(doc);

      // Section 3B header present
      expect(pdfText).toContain('SEPARATED CLINICAL EVIDENCE SUMMARY (5 EVIDENCE CATEGORIES)');

      // Category 1 Parity: Warfarin+Ibuprofen, Clopidogrel+Warfarin, Clopidogrel+Ibuprofen
      expect(dashboardSummary.establishedDrugInteractions.length).toBeGreaterThanOrEqual(3);
      for (const ddi of dashboardSummary.establishedDrugInteractions) {
        expect(pdfText).toContain(ddi.drugA);
        expect(pdfText).toContain(ddi.drugB);
        expect(pdfText).toContain(ddi.classificationLabel.toUpperCase());
      }

      // Category 2 Parity: Actionable PGx + Normal Control + Transporter Terminology + CPIC Citations
      expect(dashboardSummary.actionablePharmacogenomicGuidance.length).toBeGreaterThanOrEqual(3);
      for (const pgxItem of dashboardSummary.actionablePharmacogenomicGuidance) {
        expect(pdfText).toContain(pgxItem.medicationName);
        expect(pdfText).toContain(pgxItem.gene);
        expect(pdfText).toContain(pgxItem.guidelineVersion);
      }
      expect(pdfText).toContain('Hepatic Uptake Transporter');
      expect(pdfText).toContain('NORMAL PHARMACOGENOMIC CONTROLS');
      expect(pdfText).toContain('Codeine');

      // Category 3 Parity: FDA Labeling Warning
      expect(dashboardSummary.fdaLabelingWarnings.length).toBeGreaterThanOrEqual(1);
      expect(pdfText).toContain('CATEGORY 3: FDA LABELING WARNINGS');
      expect(pdfText).toContain('FDA Boxed Warning');

      // Category 4 Parity: FAERS 2x2 disclosure & guardrail
      expect(dashboardSummary.statisticalPharmacovigilanceSignals).toHaveLength(1);
      expect(pdfText).toContain('CATEGORY 4: STATISTICAL PHARMACOVIGILANCE SIGNALS');
      expect(pdfText).toContain('a=245, b=31000, c=7900, d=18900000');
      expect(pdfText).toContain('PRR=3.45x');
      expect(pdfText).not.toMatch(/adjusting for prescription volume/i);

      // Category 5 Parity: Untested CYP2C9 for Warfarin appears in both dashboard & PDF
      expect(
        dashboardSummary.unknownOrInsufficientInformation.some(
          (u) => u.reasonType === 'untested_gene' && u.gene === 'CYP2C9'
        )
      ).toBe(true);
      expect(pdfText).toContain('CATEGORY 5: UNKNOWN OR INSUFFICIENT INFORMATION');
      expect(pdfText).toContain('CYP2C9');
    });
  });

  describe('End-to-End Synthetic Medical Record + DNA File Upload, Merging, Deduplication & Result Generation', () => {
    it('parses a synthetic medical record with duplicates & brand names, merges a same-patient partial DNA report, detects DDIs/PGx/untested genes, and generates matching PDF output', async () => {
      const syntheticMedicalRecord = [
        'CLINICAL MEDICATION RECONCILIATION RECORD',
        'Patient Name: Jordan Hayes',
        'DOB: 1968-09-22',
        'MRN: MRN-88412',
        'Active Medications:',
        '1. Lexapro 10 mg oral tablet daily (Depression)',
        '2. Escitalopram 10 mg PO daily (duplicate pharmacy fill entry)',
        '3. Plavix 75 mg oral daily (CAD / stent)',
        '4. Warfarin 5 mg oral daily (Atrial Fibrillation)',
        '5. Ibuprofen 400 mg oral PRN (Knee pain)',
        '6. Zocor 40 mg oral nightly (Hyperlipidemia)',
        '7. Codeine 30 mg oral PRN (Acute pain)',
      ].join('\n');

      const syntheticDnaReport = [
        'OneOme RightMed Comprehensive Pharmacogenomic Report',
        'Patient Name: Hayes, Jordan',
        'Date of Birth: 1968-09-22',
        'Genetic Results Table:',
        'CYP2C19 | *2/*2 | Poor Metabolizer',
        'SLCO1B1 | *5/*5 | Poor Function',
        // CYP2D6 and CYP2C9 intentionally omitted to simulate an incomplete DNA panel
      ].join('\n');

      // Step 1: Upload and apply medical record
      const medParsed = await pgx.parsePatientDocuments([
        { name: 'jordan_hayes_med_rec.txt', type: 'text/plain', textContent: syntheticMedicalRecord },
      ]);
      const medApply = pgx.applyParsedPatientRecord(medParsed, [
        { name: 'jordan_hayes_med_rec.txt', type: 'text/plain' },
      ]);

      expect(medApply.isDifferentPatient).toBe(false);
      const medsAfterFirst = pgx.currentMedications();
      // Duplicate Escitalopram / Lexapro must be deduplicated into a single medication entry
      const escMatches = medsAfterFirst.filter(
        (m) =>
          m.name.toLowerCase().includes('escitalopram') ||
          (m.genericName || '').toLowerCase().includes('escitalopram')
      );
      expect(escMatches).toHaveLength(1);
      expect(medsAfterFirst.some((m) => (m.genericName || m.name).toLowerCase().includes('clopidogrel'))).toBe(true);
      expect(medsAfterFirst.some((m) => (m.genericName || m.name).toLowerCase().includes('warfarin'))).toBe(true);
      expect(medsAfterFirst.some((m) => (m.genericName || m.name).toLowerCase().includes('ibuprofen'))).toBe(true);
      expect(medsAfterFirst.some((m) => (m.genericName || m.name).toLowerCase().includes('simvastatin'))).toBe(true);
      expect(medsAfterFirst.some((m) => (m.genericName || m.name).toLowerCase().includes('codeine'))).toBe(true);

      // Step 2: Upload and merge same-patient partial DNA report ("Hayes, Jordan" === "Jordan Hayes")
      const dnaParsed = await pgx.parsePatientDocuments([
        { name: 'jordan_hayes_oneome_pgx.txt', type: 'text/plain', textContent: syntheticDnaReport },
      ]);
      const dnaApply = pgx.applyParsedPatientRecord(dnaParsed, [
        { name: 'jordan_hayes_oneome_pgx.txt', type: 'text/plain' },
      ]);

      // Must recognize same patient and preserve all medications while merging PGx results
      expect(dnaApply.isDifferentPatient).toBe(false);
      expect(dnaApply.clearedPreviousData).toBe(false);
      expect(pgx.currentMedications().length).toBe(medsAfterFirst.length);

      // Step 3: Verify extracted phenotypes (including SLCO1B1 transporter Poor Function)
      const resolvedGenes = pgx.resolvedPharmacogenes();
      expect(resolvedGenes['CYP2C19']?.phenotype).toBe('Poor Metabolizer');
      expect(resolvedGenes['SLCO1B1']?.phenotype).toBe('Poor Function');
      expect(resolvedGenes['SLCO1B1']?.geneRole).toBe('hepatic_uptake_transporter');
      expect(resolvedGenes['CYP2D6']?.isTested).toBe(false);

      // Step 4: Evaluate DDIs and 5-category clinical summary
      const currentMeds = pgx.currentMedications();
      const ddiReport = dis.evaluateMedicationList(currentMeds.map((m) => m.genericName || m.name));
      expect(ddiReport.detectedInteractions.some((i) => i.rule.id === 'ddi_warfarin_nsaid_ibuprofen')).toBe(true);
      expect(ddiReport.detectedInteractions.some((i) => i.rule.id === 'ddi_clopidogrel_warfarin')).toBe(true);
      expect(ddiReport.detectedInteractions.some((i) => i.rule.id === 'ddi_clopidogrel_nsaid')).toBe(true);

      const summary = buildClinicalEvidenceSummary({
        medications: currentMeds.map((m) => ({ name: m.name, genericName: m.genericName })),
        resolvedGenes,
        hasUploadedGeneticData: true,
        detectedInteractions: ddiReport.detectedInteractions,
      });

      // Category 2: Escitalopram (PM), Clopidogrel (PM), Simvastatin (SLCO1B1 Poor Function)
      const actionableDrugs = summary.actionablePharmacogenomicGuidance.map((g) => g.genericKey);
      expect(actionableDrugs).toContain('escitalopram');
      expect(actionableDrugs).toContain('clopidogrel');
      expect(actionableDrugs).toContain('simvastatin');

      // Category 5: Codeine (CYP2D6 untested) and Warfarin (CYP2C9 untested)
      expect(
        summary.unknownOrInsufficientInformation.some(
          (u) => u.reasonType === 'untested_gene' && u.gene === 'CYP2D6'
        )
      ).toBe(true);
      expect(
        summary.unknownOrInsufficientInformation.some(
          (u) => u.reasonType === 'untested_gene' && u.gene === 'CYP2C9'
        )
      ).toBe(true);

      // Step 5: Generate paid PDF from merged E2E state and verify exact parity
      const pdfDoc = await pdfExport.buildDiscussionPacketDocument({
        packet: {
          generatedDate: '2026-12-19',
          patientProfile: pgx.patientProfile(),
          confirmedMedications: [],
          laboratoryFindings: pgx.laboratoryFindings(),
        },
        medications: currentMeds,
        dnaFindings: [],
        interactions: summary.establishedDrugInteractions.map((i) => ({
          id: i.id,
          medicineNames: `${i.drugA} + ${i.drugB}`,
          severity: i.severity,
          classification: i.classification,
          plainExplanation: i.mechanism,
          suggestedAction: i.recommendedAction,
          evidenceCitation: i.evidenceCitation,
        })),
        questions: ['Confirm CYP2C19 and SLCO1B1 actionable adjustments and anticoagulant/NSAID bleeding precautions.'],
        medicalHistory: pgx.medicalHistory(),
        patient: pgx.patientProfile(),
        hasGeneticData: true,
        clinicalEvidenceSummary: summary,
      });

      const pdfText = extractPdfRenderedText(pdfDoc);
      expect(pdfText).toContain('Jordan Hayes');
      expect(pdfText).toContain('CYP2C19');
      expect(pdfText).toContain('SLCO1B1');
      expect(pdfText).toContain('Hepatic Uptake Transporter');
      expect(pdfText).toContain('WARNING & PRECAUTION');
      expect(pdfText).toContain('CATEGORY 5: UNKNOWN OR INSUFFICIENT INFORMATION');
    });
  });
});
