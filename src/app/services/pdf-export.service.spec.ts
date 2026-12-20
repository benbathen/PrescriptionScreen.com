import { describe, it, expect } from 'vitest';
import { PdfExportService, DiscussionPacketExportData } from './pdf-export.service';
import { EvidenceSummaryPacket, Medication } from '../models/health.models';

function buildBaseMedication(): Medication {
  return {
    id: 'med-effexor',
    name: 'Effexor',
    genericName: 'Venlafaxine',
    dose: '75mg',
    frequency: 'Daily',
    route: 'Oral',
    status: 'active',
    indication: 'Depression / Anxiety',
  };
}

function buildBasePacket(withGeneticData: boolean): EvidenceSummaryPacket {
  const med = buildBaseMedication();
  return {
    generatedDate: '2026-12-16',
    patientProfile: {
      name: 'Test Patient',
      dateOfBirth: '1980-01-01',
      medicalHistory: 'Anxiety',
    },
    confirmedMedications: [
      {
        medication: med,
        isContraindicated: true,
        contraindicationReason: withGeneticData
          ? 'CYP2D6 Poor Metabolizer + Elevated FDA FAERS Adverse Event Rate'
          : 'Disproportionately High Adverse Side-Effect Rate (28.4x baseline average)',
        contraindicationStatus: {
          isContraindicated: true,
          severity: 'high',
          badgeLabel: withGeneticData ? 'DNA + High Side-Effect Rate' : 'Elevated Adverse Side-Effect Rate',
          primaryReason: withGeneticData
            ? 'Altered CYP2D6 clearance with elevated adverse event reporting.'
            : 'Disproportionately high rate of serious adverse side-effect reports compared to the baseline average.',
          fullExplanation: withGeneticData
            ? 'Your CYP2D6 genetic test indicates poor metabolism of venlafaxine.'
            : 'Effexor shows a disproportionately high rate of serious adverse side-effect reports in FDA pharmacovigilance records compared to the baseline average of all other prescription drugs.',
          hasMetabolizerDefect: withGeneticData,
          hasHighPrr: true,
          prrValue: 28.35,
          chiSquare: 24842.4,
          gene: withGeneticData ? 'CYP2D6' : undefined,
          phenotype: withGeneticData ? 'Poor Metabolizer' : undefined,
          reasons: withGeneticData
            ? ['CYP2D6 Poor Metabolizer genotype (*4/*4)', 'Elevated FDA FAERS signal (28.4x baseline average)']
            : ['Elevated FDA FAERS signal (28.4x baseline average)'],
        },
        referenceInfo: {
          medicationName: 'Effexor',
          genericName: 'Venlafaxine',
          fdaLabelUrl: 'https://dailymed.nlm.nih.gov/dailymed/',
          boxedWarningSummary: 'Suicidal thoughts and behaviors warning in young adults.',
          pharmacovigilanceDisproportionality: {
            prrValue: 28.35,
            chiSquare: 24842.4,
            reportCount: 4283,
            summary: 'Elevated disproportionality signal in FDA FAERS.',
          },
          cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/',
          cpicGuidelineSummary: 'CPIC guideline for SSRIs and SNRIs.',
        },
      },
    ],
    laboratoryFindings: withGeneticData
      ? [
        {
          id: 'lab-1',
          gene: 'CYP2D6',
          reportedGenotype: '*4/*4',
          reportedPhenotype: 'Poor Metabolizer',
          labName: 'OneOme RightMed',
          clinicalInterpretation: 'Reduced enzymatic conversion of venlafaxine to O-desmethylvenlafaxine.',
        },
      ]
      : [],
    drugDrugInteractions: [],
    generalDiscussionQuestions: [
      'Are there alternative medications with lower reported adverse side-effect rates?',
      'If a change is appropriate, what gradual tapering schedule should be used?',
    ],
    sourcesConsulted: ['FDA Adverse Event Reporting System (FAERS)', 'DailyMed Official Prescribing Labels'],
  };
}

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

describe('PdfExportService — Genetic Data Gating', () => {
  const service = new PdfExportService();

  it('omits all genetic, DNA, CYP450, and pharmacogenomics content when no DNA report is uploaded', async () => {
    const data: DiscussionPacketExportData = {
      packet: buildBasePacket(false),
      medications: [buildBaseMedication()],
      dnaFindings: [],
      interactions: [],
      questions: [
        'Are there alternative medications with lower reported adverse side-effect rates?',
        'If a change is appropriate, what gradual tapering schedule should be used?',
      ],
      medicalHistory: 'Anxiety',
      patient: { name: 'No DNA Patient', dateOfBirth: '1980-01-01' },
      prrFindings: [],
      enzymeMetabolism: undefined,
      hasGeneticData: false,
    };

    const doc = await service.buildDiscussionPacketDocument(data);
    const pdfText = extractPdfRenderedText(doc);

    expect(pdfText).toContain('Effexor');
    expect(pdfText).toContain('MEDICATION SAFETY');
    expect(pdfText).toContain('RISK SCORE');
    expect(pdfText).toContain('3/10');

    const forbiddenPatterns = [
      /PHARMACOGENOMIC/i,
      /GENOMIC/i,
      /DNA GENOTYPING/i,
      /HEPATIC CYP METABOLISM/i,
      /LABORATORY-REPORTED GENETIC/i,
      /\bCYP2D6\b/i,
      /\bCYP2C19\b/i,
      /\bCYP3A4\b/i,
      /\bCYP2B6\b/i,
      /\bCYP450\b/i,
      /\bCPIC\b/i,
      /PharmGKB/i,
      /\bDPWG\b/i,
      /DRUG-DRUG-GENE/i,
      /Poor Metabolizer/i,
      /Intermediate Metabolizer/i,
      /phenoconversion/i,
    ];

    for (const pattern of forbiddenPatterns) {
      expect(pdfText, `PDF without genetic data should not match ${pattern}`).not.toMatch(pattern);
    }
  });

  it('omits genetic content even when hasGeneticData is omitted and uploaded file yielded zero PGx data', async () => {
    const data: DiscussionPacketExportData = {
      packet: buildBasePacket(false),
      medications: [buildBaseMedication()],
      dnaFindings: [],
      interactions: [],
      questions: ['What safety monitoring is recommended for my current prescriptions?'],
      medicalHistory: 'Anxiety',
      patient: { name: 'Empty Upload Patient' },
      prrFindings: [],
    };

    const doc = await service.buildDiscussionPacketDocument(data);
    const pdfText = extractPdfRenderedText(doc);

    expect(pdfText).toContain('3/10');
    expect(pdfText).not.toMatch(/PHARMACOGENOMIC|DNA GENOTYPING|CYP2D6|CYP2C19|CYP450|CPIC|PharmGKB|DPWG|DRUG-DRUG-GENE/i);
  });

  it('includes genetic profile, laboratory findings, and CPIC references when CYP450 data IS present', async () => {
    const data: DiscussionPacketExportData = {
      packet: buildBasePacket(true),
      medications: [buildBaseMedication()],
      dnaFindings: [],
      interactions: [],
      questions: ['Does my CYP2D6 Poor Metabolizer result change my Effexor dose?'],
      medicalHistory: 'Anxiety',
      patient: { name: 'PGx Patient', dateOfBirth: '1980-01-01' },
      prrFindings: [],
      hasGeneticData: true,
    };

    const doc = await service.buildDiscussionPacketDocument(data);
    const pdfText = extractPdfRenderedText(doc);

    expect(pdfText).toContain('7/10');
    expect(pdfText).not.toContain('CONTRAINDICATED');
    expect(pdfText).toContain('Primary Safety Finding:');
    expect(pdfText).toMatch(/Pharmacogenomic/i);
    expect(pdfText).toContain('CYP2D6');
    expect(pdfText).toContain('Poor Metabolizer');
    expect(pdfText).toContain('LABORATORY-REPORTED GENETIC FINDINGS');
    expect(pdfText).toContain('CPIC');
  });

  it('wraps long medication names, custom titles, and risk scores cleanly within page width', async () => {
    const packet = buildBasePacket(false);
    packet.title =
      'COMPREHENSIVE MULTI-MEDICATION PHYSICIAN DISCUSSION PACKET & SAFETY SURVEILLANCE EVALUATION REPORT';
    const longMed: Medication = {
      id: 'med-long',
      name: 'Venlafaxine Hydrochloride Extended-Release Capsules (Effexor XR)',
      genericName: 'Venlafaxine Hydrochloride Extended-Release',
      dose: '150mg extended-release oral capsule',
      frequency: 'Once daily in the morning with food',
      route: 'Oral',
      status: 'active',
      indication: 'Generalized Anxiety Disorder and Major Depressive Disorder',
    };
    packet.confirmedMedications[0].medication = longMed;

    const doc = await service.buildDiscussionPacketDocument({
      packet,
      medications: [longMed],
      dnaFindings: [],
      interactions: [],
      questions: ['Should we discuss tapering or switching to a lower-risk alternative?'],
      medicalHistory: 'Generalized Anxiety Disorder',
      patient: { name: 'Long Name Verification Patient', dateOfBirth: '1985-05-15' },
      prrFindings: [],
      hasGeneticData: false,
    });

    const pdfText = extractPdfRenderedText(doc);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(pdfText).toContain('Venlafaxine');
    expect(pdfText).toContain('3/10');
  });

  it('sanitizes χ² and non-Latin-1 Unicode symbols so jsPDF never emits wide-spaced UTF-16BE text or Ç² garbling', async () => {
    const packet = buildBasePacket(false);
    packet.confirmedMedications[0].medication = {
      id: 'med-atorva',
      name: 'Bupropion (Wellbutrin)',
      genericName: 'Bupropion',
      dose: '150mg',
      frequency: 'Daily',
      route: 'Oral',
      status: 'active',
      indication: 'Depression',
    };
    packet.confirmedMedications[0].contraindicationStatus!.primaryReason =
      'Disproportionately High Adverse Side-Effect Rate (5.6x baseline average; PRR 5.6x, χ²: 2828.57)';
    packet.confirmedMedications[0].contraindicationStatus!.fullExplanation =
      'Serious side effects are reported ≥ 5.6x more often (χ²: 2828.57) → review with clinician.';
    packet.confirmedMedications[0].contraindicationStatus!.reasons = [
      'Live FDA FAERS/AEMS Signal: PRR 5.60 (χ²: 2828.57, cases: 822) across 20.6M+ records.',
    ];

    const doc = await service.buildDiscussionPacketDocument({
      packet,
      medications: [packet.confirmedMedications[0].medication],
      dnaFindings: [],
      interactions: [],
      questions: ['Should we review lower-risk alternatives?'],
      medicalHistory: 'None documented',
      patient: { name: 'Unicode Test Patient' },
      prrFindings: [],
      hasGeneticData: false,
    });

    const pdfText = extractPdfRenderedText(doc);
    // Must replace χ² with clean Chi-sq and never produce garbled UTF-16BE null bytes or Ç
    expect(pdfText).toContain('Chi-sq: 2828.57');
    expect(pdfText).not.toContain('χ');
    expect(pdfText).not.toContain('Ç');
    expect(pdfText).not.toMatch(/\\000|FEFF/);
    // Must not duplicate generic name "(Bupropion)" after "BUPROPION (WELLBUTRIN)"
    expect(pdfText).not.toContain('BUPROPION (WELLBUTRIN) (Bupropion)');
  });

  it('uses amber WARNING badge and warning summary when a flagged medication has risk score < 5 and no blocked metabolic pathway', async () => {
    const med: Medication = {
      id: 'med-gaba',
      name: 'Gabapentin',
      genericName: 'Gabapentin',
      dose: '300mg',
      frequency: 'Daily',
      route: 'Oral',
      status: 'active',
      indication: 'Nerve pain',
    };
    const packet = buildBasePacket(false);
    packet.confirmedMedications = [
      {
        medication: med,
        isContraindicated: true,
        contraindicationReason: 'Safety Warning: Above-Average Adverse Side-Effect Rate (3.3x baseline average)',
        contraindicationStatus: {
          isContraindicated: true,
          isWarningOnly: true,
          badgeLabel: 'SAFETY WARNING • MODERATE SIDE-EFFECT SIGNAL',
          primaryReason: 'Safety Warning: Above-Average Adverse Side-Effect Rate (3.3x baseline average; PRR 3.3x)',
          fullExplanation:
            'Gabapentin carries a safety warning because FDA adverse event records show serious side effects are reported roughly 3.3x more often than the baseline average.',
          hasMetabolizerDefect: false,
          hasHighPrr: true,
          hasBoxedWarning: false,
          prrValue: 3.3,
          chiSquare: 53.8,
          reasons: ['Elevated FDA FAERS signal (3.3x baseline average)'],
        },
        referenceInfo: {
          medicationName: 'Gabapentin',
          genericName: 'Gabapentin',
          fdaLabelUrl: 'https://dailymed.nlm.nih.gov/dailymed/',
        },
      },
    ];

    const doc = await service.buildDiscussionPacketDocument({
      packet,
      medications: [med],
      dnaFindings: [],
      interactions: [],
      questions: ['Should we monitor for side effects with Gabapentin?'],
      medicalHistory: 'Neuropathy',
      patient: { name: 'Warning Tier Patient' },
      prrFindings: [],
      hasGeneticData: false,
    });

    const pdfText = extractPdfRenderedText(doc);
    expect(pdfText).toContain('WARNING');
    expect(pdfText).toContain('RISK 3/10');
    expect(pdfText).toContain('1 medication (1 warning)');
    expect(pdfText).toContain('Safety Warning:');
  });

  it('does not manufacture a contraindication from reduced metabolism plus reporting signals in the PDF', async () => {
    const meds: Medication[] = [
      { id: 'm1', name: 'Bupropion (Wellbutrin)', genericName: 'Bupropion', dose: 'As documented', route: 'Oral', frequency: 'Daily', status: 'active' },
      { id: 'm2', name: 'Escitalopram (Lexapro)', genericName: 'Escitalopram', dose: 'As documented', route: 'Oral', frequency: 'Daily', status: 'active' },
      { id: 'm3', name: 'Fluoxetine (Prozac)', genericName: 'Fluoxetine', dose: 'As documented', route: 'Oral', frequency: 'Daily', status: 'active' },
    ];
    const packet: EvidenceSummaryPacket = {
      generatedDate: '2026-12-19',
      patientProfile: { name: 'Dual Risk Verification Patient', dateOfBirth: '1977-11-30' },
      laboratoryFindings: [
        { id: 'l1', gene: 'CYP2B6', reportedGenotype: '*1/*6', reportedPhenotype: 'Intermediate Metabolizer', labName: 'Molecular PGx Lab' },
        { id: 'l2', gene: 'CYP2C19', reportedGenotype: '*1/*3', reportedPhenotype: 'Intermediate Metabolizer', labName: 'Molecular PGx Lab' },
        { id: 'l3', gene: 'CYP2D6', reportedGenotype: '*1/*4', reportedPhenotype: 'Intermediate Metabolizer', labName: 'Molecular PGx Lab' },
      ],
      confirmedMedications: [
        {
          medication: meds[0],
          isContraindicated: true,
          contraindicationReason: 'CYP2B6 Intermediate Metabolizer + High ADR signal',
          contraindicationStatus: {
            isContraindicated: true,
            badgeLabel: 'CYP2B6 IM + HIGH PRR',
            primaryReason: 'CYP2B6 intermediate metabolizer may alter systemic exposure to Bupropion (Wellbutrin).',
            fullExplanation: 'CYP2B6 *1/*6 reduces enzymatic clearance of Bupropion.',
            hasMetabolizerDefect: true,
            hasHighPrr: true,
            hasBoxedWarning: true,
            gene: 'CYP2B6',
            phenotype: 'Intermediate Metabolizer',
            prrValue: 2.37,
            chiSquare: 488.5,
            reasons: ['FAERS Statistical Reporting Signal: PRR 2.37'],
          },
          referenceInfo: { medicationName: 'Bupropion', genericName: 'Bupropion', fdaLabelUrl: 'https://dailymed.nlm.nih.gov/' },
        },
        {
          medication: meds[1],
          isContraindicated: true,
          contraindicationReason: 'CYP2C19 Intermediate Metabolizer + High ADR signal',
          contraindicationStatus: {
            isContraindicated: true,
            badgeLabel: 'CYP2C19 IM + HIGH PRR',
            primaryReason: 'CYP2C19 intermediate metabolism modestly increases escitalopram exposure.',
            fullExplanation: 'CYP2C19 *1/*3 modestly decreases clearance.',
            hasMetabolizerDefect: true,
            hasHighPrr: true,
            hasBoxedWarning: true,
            gene: 'CYP2C19',
            phenotype: 'Intermediate Metabolizer',
            prrValue: 3.31,
            chiSquare: 1350.4,
            reasons: ['FAERS Statistical Reporting Signal: PRR 3.31'],
          },
          referenceInfo: { medicationName: 'Escitalopram', genericName: 'Escitalopram', fdaLabelUrl: 'https://dailymed.nlm.nih.gov/' },
        },
        {
          medication: meds[2],
          isContraindicated: true,
          contraindicationReason: 'CYP2D6 Intermediate Metabolizer + High ADR signal',
          contraindicationStatus: {
            isContraindicated: true,
            badgeLabel: 'CYP2D6 IM + HIGH PRR',
            primaryReason: 'CYP2D6 intermediate metabolizer may alter systemic exposure to Fluoxetine (Prozac).',
            fullExplanation: 'CYP2D6 *1/*4 reduces enzymatic clearance of Fluoxetine.',
            hasMetabolizerDefect: true,
            hasHighPrr: true,
            hasBoxedWarning: true,
            gene: 'CYP2D6',
            phenotype: 'Intermediate Metabolizer',
            prrValue: 5.0,
            chiSquare: 4444.7,
            reasons: ['FAERS Statistical Reporting Signal: PRR 5.00'],
          },
          referenceInfo: { medicationName: 'Fluoxetine', genericName: 'Fluoxetine', fdaLabelUrl: 'https://dailymed.nlm.nih.gov/' },
        },
      ],
    };

    const doc = await service.buildDiscussionPacketDocument({
      packet,
      medications: meds,
      dnaFindings: [
        { medicineName: 'Bupropion (Wellbutrin)', genericName: 'Bupropion', gene: 'CYP2B6', phenotype: 'Intermediate Metabolizer' },
        { medicineName: 'Escitalopram (Lexapro)', genericName: 'Escitalopram', gene: 'CYP2C19', phenotype: 'Intermediate Metabolizer' },
        { medicineName: 'Fluoxetine (Prozac)', genericName: 'Fluoxetine', gene: 'CYP2D6', phenotype: 'Intermediate Metabolizer' },
      ],
      interactions: [],
      questions: ['Should we consider alternative antidepressants with unimpaired metabolic pathways?'],
      medicalHistory: 'Depressive disorder',
      patient: { name: 'Dual Risk Verification Patient', dateOfBirth: '1977-11-30' },
      hasGeneticData: true,
    });

    const pdfText = extractPdfRenderedText(doc);
    expect(pdfText).not.toContain('3 meds (3 contraindicated)');
    expect(pdfText).not.toContain('CONTRAINDICATED');
    expect(pdfText).not.toContain('7/10 (Contraindicated)');
    expect(pdfText).not.toContain('[CONTRAINDICATED] Bupropion (Wellbutrin)');
    expect(pdfText).toContain('Bupropion (Wellbutrin)');
    expect(pdfText).not.toContain('[CONTRAINDICATED] Escitalopram (Lexapro)');
    expect(pdfText).toContain('Escitalopram (Lexapro)');
    expect(pdfText).not.toContain('[CONTRAINDICATED] Fluoxetine (Prozac)');
    expect(pdfText).toContain('Fluoxetine (Prozac)');
  });
});


