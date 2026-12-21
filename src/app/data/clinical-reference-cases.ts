/**
 * Versioned Clinician-Reviewable Synthetic Reference-Case Set
 *
 * IMPORTANT: These are strictly synthetic, fictional test cases designed for
 * deterministic software regression testing and clinician adjudication review.
 * Passing synthetic unit tests does NOT constitute clinical validation.
 * See docs/CLINICAL_VALIDATION_PLAN.md for the planned independent clinical validation protocol.
 */

import type { ResolvedGeneStatus, ClinicalContextVariables } from '../utils/clinical-pgx-rules';
import type { ClinicalEvidenceTier } from '../utils/clinical-tier-classifier';
import type { LiveFaersPrrResult } from '../models/health.models';

export const CLINICAL_REFERENCE_CASES_METADATA = {
  version: '2026.1-synthetic-rc1',
  lastUpdated: '2026-12-20',
  isClinicallyValidated: false,
  validationNotice:
    'Synthetic reference-case suite for deterministic rule verification and clinician review only. Does NOT constitute independent clinical validation.',
  authoritativeSources: [
    'CPIC Guidelines (https://cpicpgx.org/) — Statins 2022, SSRIs 2023, Clopidogrel 2022, Opioids 2021, Warfarin 2017, Thiopurines 2018, HLA-B*57:01 2014, HLA-B*15:02/A*31:01 2017',
    'ClinPGx / PharmGKB & PharmVar v6.x Allele Functionality Tables',
    'DailyMed / FDA Structured Product Labeling (SPL) & FDA Table of Pharmacogenetic Associations',
    'openFDA FAERS Exploratory Surveillance API (population disproportionality only)',
  ],
} as const;

export interface ClinicalReferenceCase {
  id: string;
  title: string;
  clinicalDomain:
    | 'SLCO1B1_Transporter'
    | 'CYP2C19_Parent_vs_Prodrug'
    | 'CYP2D6_Active_vs_Prodrug_CNV'
    | 'Non_Actionable_PK_Association'
    | 'FDA_Labeling_Classification'
    | 'Established_DDI'
    | 'HLA_Hypersensitivity'
    | 'Data_Gap_And_Control'
    | 'Surveillance_Independence';
  medications: Array<{
    name: string;
    genericName: string;
    dosage?: string;
    status?: string;
    indication?: string;
  }>;
  resolvedGenes: Record<string, ResolvedGeneStatus>;
  hasUploadedGeneticData: boolean;
  faersByMedication?: Record<string, LiveFaersPrrResult>;
  clinicalContext?: ClinicalContextVariables;
  expectedTargetDrug: string;
  expectedHighestTier: ClinicalEvidenceTier;
  expectedMustNotBeRed?: boolean;
  expectedCoexistingTiers?: ClinicalEvidenceTier[];
  clinicalRationale: string;
  authoritativeCitation: string;
}

function makeGeneStatus(
  gene: string,
  geneRole: ResolvedGeneStatus['geneRole'],
  genotype: string,
  phenotype: ResolvedGeneStatus['phenotype'],
  options?: {
    isTested?: boolean;
    isActionableVariant?: boolean;
    hasConflict?: boolean;
    conflictSummary?: string;
  }
): ResolvedGeneStatus {
  const isTested = options?.isTested ?? phenotype !== 'Not Tested';
  return {
    gene,
    geneRole,
    genotype,
    phenotype,
    isTested,
    isActionableVariant: options?.isActionableVariant ?? false,
    hasConflict: options?.hasConflict ?? false,
    conflictSummary: options?.conflictSummary,
    observations: isTested
      ? [
          {
            genotype,
            phenotype,
            source: 'Synthetic Reference Laboratory Report',
          },
        ]
      : [],
    source: 'Synthetic Reference Laboratory Report',
  };
}

export const CLINICAL_REFERENCE_CASES: ClinicalReferenceCase[] = [
  {
    id: 'RC-001',
    title: 'Simvastatin + SLCO1B1 *1/*1 (Normal Function Control)',
    clinicalDomain: 'SLCO1B1_Transporter',
    medications: [{ name: 'Simvastatin', genericName: 'simvastatin', dosage: '20 mg daily', status: 'active' }],
    resolvedGenes: {
      SLCO1B1: makeGeneStatus('SLCO1B1', 'hepatic_uptake_transporter', '*1/*1', 'Normal Function'),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Simvastatin',
    expectedHighestTier: 'ORANGE', // FDA Dosage Restriction / Label entries apply; PGx control is normal (never RED)
    expectedMustNotBeRed: true,
    clinicalRationale:
      'SLCO1B1 *1/*1 resolves strictly to Normal Function. Simvastatin carries an FDA Dosage Restriction (80 mg, Sections 2.2/5.1) — NOT a Boxed Warning and NOT an active RED contraindication when taken alone.',
    authoritativeCitation: 'CPIC 2022 Statins Guideline (Cooper-DeHoff et al., CPT 2022); FDA Zocor SPL Sections 2.2 & 5.1',
  },
  {
    id: 'RC-002',
    title: 'Simvastatin + SLCO1B1 *1/*5 (Decreased Function — Actionable ORANGE, NOT Poor Function)',
    clinicalDomain: 'SLCO1B1_Transporter',
    medications: [{ name: 'Simvastatin', genericName: 'simvastatin', dosage: '40 mg daily', status: 'active' }],
    resolvedGenes: {
      SLCO1B1: makeGeneStatus('SLCO1B1', 'hepatic_uptake_transporter', '*1/*5', 'Decreased Function', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Simvastatin',
    expectedHighestTier: 'ORANGE',
    expectedMustNotBeRed: true,
    clinicalRationale:
      'SLCO1B1 *1/*5 is Decreased Function (never mislabeled as Poor Function). CPIC 2022 recommends an alternative statin or <=20 mg simvastatin with myopathy monitoring.',
    authoritativeCitation: 'CPIC 2022 Statins Guideline (Cooper-DeHoff et al., CPT 2022; Table 2)',
  },
  {
    id: 'RC-003',
    title: 'Simvastatin + SLCO1B1 *5/*5 (Poor Function — Actionable Alternative Statin)',
    clinicalDomain: 'SLCO1B1_Transporter',
    medications: [{ name: 'Simvastatin', genericName: 'simvastatin', dosage: '40 mg daily', status: 'active' }],
    resolvedGenes: {
      SLCO1B1: makeGeneStatus('SLCO1B1', 'hepatic_uptake_transporter', '*5/*5', 'Poor Function', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Simvastatin',
    expectedHighestTier: 'ORANGE',
    expectedMustNotBeRed: true,
    clinicalRationale:
      'SLCO1B1 *5/*5 is Poor Function with high myopathy risk on simvastatin; CPIC 2022 recommends prescribing an alternative statin (e.g., pravastatin, fluvastatin, or dose-adjusted rosuvastatin/atorvastatin).',
    authoritativeCitation: 'CPIC 2022 Statins Guideline (Cooper-DeHoff et al., CPT 2022)',
  },
  {
    id: 'RC-004',
    title: 'Simvastatin + Conflicting SLCO1B1 Lab Results (Fails Closed to GRAY, Withholds Actionable PGx)',
    clinicalDomain: 'SLCO1B1_Transporter',
    medications: [{ name: 'Simvastatin', genericName: 'simvastatin', dosage: '20 mg daily', status: 'active' }],
    resolvedGenes: {
      SLCO1B1: makeGeneStatus('SLCO1B1', 'hepatic_uptake_transporter', '*1/*1 vs *5/*5', 'Indeterminate / Conflicting', {
        hasConflict: true,
        conflictSummary: 'Lab A reported *1/*1 (Normal Function) while Lab B reported *5/*5 (Poor Function).',
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Simvastatin',
    expectedHighestTier: 'ORANGE', // FDA labeling entry remains ORANGE, while GRAY data gap coexists and actionable PGx is withheld
    expectedMustNotBeRed: true,
    expectedCoexistingTiers: ['ORANGE', 'GRAY'],
    clinicalRationale:
      'Discordant SLCO1B1 lab results must fail closed: actionable PGx dosing advice is withheld and flagged in GRAY pending clinical verification.',
    authoritativeCitation: 'CPIC Verification Policy & PharmVar Diplotype Resolution Standard',
  },
  {
    id: 'RC-005',
    title: 'Simvastatin + Clarithromycin (Established Section 4 Contraindication -> RED)',
    clinicalDomain: 'Established_DDI',
    medications: [
      { name: 'Simvastatin', genericName: 'simvastatin', dosage: '40 mg daily', status: 'active' },
      { name: 'Clarithromycin', genericName: 'clarithromycin', dosage: '500 mg BID', status: 'active' },
    ],
    resolvedGenes: {},
    hasUploadedGeneticData: false,
    expectedTargetDrug: 'Simvastatin',
    expectedHighestTier: 'RED',
    expectedCoexistingTiers: ['RED', 'ORANGE'],
    clinicalRationale:
      'Concurrent simvastatin + strong CYP3A4 inhibitor (clarithromycin) is an official FDA Section 4 Contraindication due to rhabdomyolysis risk. Must classify as RED and never be hidden by a lower score.',
    authoritativeCitation: 'FDA Zocor (simvastatin) Prescribing Information — Section 4 (Contraindications) & Section 7',
  },
  {
    id: 'RC-006',
    title: 'Clopidogrel + CYP2C19 *2/*2 Poor Metabolizer (Prodrug Bioactivation Failure -> ORANGE)',
    clinicalDomain: 'CYP2C19_Parent_vs_Prodrug',
    medications: [{ name: 'Clopidogrel', genericName: 'clopidogrel', dosage: '75 mg daily', status: 'active' }],
    resolvedGenes: {
      CYP2C19: makeGeneStatus('CYP2C19', 'metabolic_enzyme', '*2/*2', 'Poor Metabolizer', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Clopidogrel',
    expectedHighestTier: 'ORANGE',
    expectedMustNotBeRed: true,
    clinicalRationale:
      'Clopidogrel is a PRODRUG requiring CYP2C19 bioactivation; *2/*2 Poor Metabolizer causes markedly reduced active thiol metabolite formation and reduced antiplatelet efficacy (NOT parent-drug accumulation).',
    authoritativeCitation: 'CPIC 2022 Clopidogrel Guideline (Lee et al., CPT 2022); FDA Plavix Boxed Warning',
  },
  {
    id: 'RC-007',
    title: 'Escitalopram + CYP2C19 *2/*2 Poor Metabolizer (Active Parent Accumulation -> ORANGE)',
    clinicalDomain: 'CYP2C19_Parent_vs_Prodrug',
    medications: [{ name: 'Escitalopram', genericName: 'escitalopram', dosage: '20 mg daily', status: 'active' }],
    resolvedGenes: {
      CYP2C19: makeGeneStatus('CYP2C19', 'metabolic_enzyme', '*2/*2', 'Poor Metabolizer', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Escitalopram',
    expectedHighestTier: 'ORANGE',
    expectedMustNotBeRed: true,
    clinicalRationale:
      'Escitalopram is an ACTIVE PARENT drug cleared by CYP2C19. *2/*2 increases systemic exposure; CPIC 2023 recommends an alternative or 50% target dose reduction.',
    authoritativeCitation: 'CPIC 2023 SSRI Guideline (Bousman et al., CPT 2023)',
  },
  {
    id: 'RC-008',
    title: 'Codeine + CYP2D6 *1/*1x2 Ultrarapid Metabolizer (Prodrug Toxic Morphine Conversion -> RED)',
    clinicalDomain: 'CYP2D6_Active_vs_Prodrug_CNV',
    medications: [{ name: 'Codeine', genericName: 'codeine', dosage: '30 mg PRN', status: 'active' }],
    resolvedGenes: {
      CYP2D6: makeGeneStatus('CYP2D6', 'metabolic_enzyme', '*1/*1x2', 'Ultrarapid Metabolizer', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Codeine',
    expectedHighestTier: 'RED',
    clinicalRationale:
      'Codeine is a prodrug bioactivated to morphine by CYP2D6. Verified Ultrarapid Metabolizer (*1/*1x2, AS >= 3.0) carries FDA Boxed Warning / CPIC contraindication for life-threatening respiratory depression.',
    authoritativeCitation: 'CPIC 2021 Opioids Guideline (Crews et al., CPT 2021); FDA Codeine Boxed Warning',
  },
  {
    id: 'RC-009',
    title: 'Codeine + Ambiguous CYP2D6 CNV (*1/*4 xN) (Fails Closed -> GRAY, Actionable PGx Withheld)',
    clinicalDomain: 'CYP2D6_Active_vs_Prodrug_CNV',
    medications: [{ name: 'Codeine', genericName: 'codeine', dosage: '30 mg PRN', status: 'active' }],
    resolvedGenes: {
      CYP2D6: makeGeneStatus('CYP2D6', 'metabolic_enzyme', '*1/*4 xN', 'Indeterminate / Conflicting', {
        hasConflict: true,
        conflictSummary: 'Unphased CYP2D6 copy-number duplication (*1/*4 xN); cannot determine whether *1 or *4 is duplicated.',
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Codeine',
    expectedHighestTier: 'ORANGE', // Codeine FDA boxed warning stays ORANGE while GRAY CNV ambiguity coexists; never misclassified as RED UM
    expectedMustNotBeRed: true,
    expectedCoexistingTiers: ['ORANGE', 'GRAY'],
    clinicalRationale:
      'Unphased CYP2D6 duplication (*1/*4 xN) is structurally ambiguous and must fail closed to GRAY without inventing an Ultrarapid or Normal Metabolizer call.',
    authoritativeCitation: 'CPIC/DPWG CYP2D6 Consensus Translation Standard (Caudle et al., 2020); PharmVar v6.x',
  },
  {
    id: 'RC-010',
    title: 'Bupropion + CYP2B6 *1/*6 (Informational PK Association Only -> YELLOW, Not Actionable PGx)',
    clinicalDomain: 'Non_Actionable_PK_Association',
    medications: [{ name: 'Bupropion (Wellbutrin)', genericName: 'bupropion', dosage: '150 mg daily', status: 'active' }],
    resolvedGenes: {
      CYP2B6: makeGeneStatus('CYP2B6', 'metabolic_enzyme', '*1/*6', 'Intermediate Metabolizer', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Bupropion (Wellbutrin)',
    expectedHighestTier: 'ORANGE', // FDA Boxed Warning is ORANGE; CYP2B6 PK association is YELLOW; NEVER RED contraindication
    expectedMustNotBeRed: true,
    expectedCoexistingTiers: ['ORANGE', 'YELLOW'],
    clinicalRationale:
      'CYP2B6 *1/*6 alters bupropion-to-hydroxybupropion PK ratio, but neither CPIC nor FDA establishes a genotype-guided dosing change. Must appear as YELLOW informational PK, never RED contraindication.',
    authoritativeCitation: 'CPIC / ClinPGx CYP2B6-Bupropion Evidence Review; FDA Wellbutrin SPL Section 12.3',
  },
  {
    id: 'RC-011',
    title: 'Fluoxetine + CYP2D6 *1/*4 + Live FAERS Signal (Informational PK + Surveillance -> NEVER RED)',
    clinicalDomain: 'Surveillance_Independence',
    medications: [{ name: 'Fluoxetine (Prozac)', genericName: 'fluoxetine', dosage: '20 mg daily', status: 'active' }],
    resolvedGenes: {
      CYP2D6: makeGeneStatus('CYP2D6', 'metabolic_enzyme', '*1/*4', 'Intermediate Metabolizer', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    faersByMedication: {
      fluoxetine: {
        drug: 'fluoxetine',
        livePrr: 5.0,
        liveChiSquare: 4444.7,
        ror: 5.06,
        liveA: 1416,
        liveB: 86361,
        liveC: 67588,
        liveD: 20867852,
        liveTotalDrug: 87777,
        liveTotalOther: 20935440,
        caseCount: 1416,
        dataProvenance: 'verified_live_faers',
        isVerifiedLiveFaers: true,
        fetchedAt: '2026-12-20T00:00:00.000Z',
        sourceLabel: 'Verified Live openFDA FAERS Query',
      },
    },
    expectedTargetDrug: 'Fluoxetine (Prozac)',
    expectedHighestTier: 'ORANGE', // FDA Boxed Warning ORANGE + YELLOW PK + YELLOW FAERS; NEVER combined into RED!
    expectedMustNotBeRed: true,
    expectedCoexistingTiers: ['ORANGE', 'YELLOW'],
    clinicalRationale:
      'Fluoxetine has active metabolite norfluoxetine and CPIC Level C (no actionable genotype dosing rule). Even with a statistical FAERS signal (PRR 5.00), combining reduced metabolism + FAERS MUST NEVER manufacture a RED contraindication.',
    authoritativeCitation: 'CPIC 2023 SSRI Guideline (Level C); openFDA FAERS Exploratory Disproportionality Guardrail',
  },
  {
    id: 'RC-012',
    title: 'Abacavir + HLA-B*57:01 Positive (Established PGx Contraindication -> RED)',
    clinicalDomain: 'HLA_Hypersensitivity',
    medications: [{ name: 'Abacavir', genericName: 'abacavir', dosage: '600 mg daily', status: 'active' }],
    resolvedGenes: {
      'HLA-B': makeGeneStatus('HLA-B', 'hla_immune_risk', 'HLA-B*57:01 Positive', 'HLA Positive / Carrier', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Abacavir',
    expectedHighestTier: 'RED',
    clinicalRationale:
      'HLA-B*57:01 positivity is an absolute FDA Boxed Warning and CPIC Level A contraindication for abacavir due to potentially fatal hypersensitivity syndrome.',
    authoritativeCitation: 'CPIC Abacavir HLA-B*57:01 Guideline (Martin et al., CPT 2014); FDA Ziagen Boxed Warning',
  },
  {
    id: 'RC-013',
    title: 'Carbamazepine + HLA-B*15:02 Positive (Established SJS/TEN Contraindication -> RED)',
    clinicalDomain: 'HLA_Hypersensitivity',
    medications: [{ name: 'Carbamazepine', genericName: 'carbamazepine', dosage: '200 mg BID', status: 'active' }],
    resolvedGenes: {
      'HLA-B': makeGeneStatus('HLA-B', 'hla_immune_risk', 'HLA-B*15:02 Positive', 'HLA Positive / Carrier', {
        isActionableVariant: true,
      }),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Carbamazepine',
    expectedHighestTier: 'RED',
    clinicalRationale:
      'HLA-B*15:02 positivity carries FDA Boxed Warning and CPIC Level A recommendation to avoid carbamazepine due to severe Stevens-Johnson syndrome / toxic epidermal necrolysis (SJS/TEN).',
    authoritativeCitation: 'CPIC Carbamazepine HLA-B*15:02/HLA-A*31:01 Guideline (Phillips et al., CPT 2018); FDA Tegretol Boxed Warning',
  },
  {
    id: 'RC-014',
    title: 'Amlodipine Monotherapy With Verified DNA Panel & No Conflicts (GREEN Control — Not Safety Guarantee)',
    clinicalDomain: 'Data_Gap_And_Control',
    medications: [{ name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg daily', status: 'active' }],
    resolvedGenes: {
      CYP2C19: makeGeneStatus('CYP2C19', 'metabolic_enzyme', '*1/*1', 'Normal Metabolizer'),
    },
    hasUploadedGeneticData: true,
    expectedTargetDrug: 'Amlodipine',
    expectedHighestTier: 'GREEN',
    expectedMustNotBeRed: true,
    clinicalRationale:
      'Medication with no matched DDI, PGx conflict, FDA boxed/curated warning, or FAERS signal resolves to GREEN with mandatory disclaimer that coverage control is NOT a guarantee of safety.',
    authoritativeCitation: 'Prescription Screen Screening Coverage Control Policy',
  },
  {
    id: 'RC-015',
    title: 'Unavailable Live openFDA FAERS Query (Fails Closed to GRAY — Zero Fabricated Stats)',
    clinicalDomain: 'Data_Gap_And_Control',
    medications: [{ name: 'Amlodipine', genericName: 'amlodipine', dosage: '5 mg daily', status: 'active' }],
    resolvedGenes: {
      CYP2C19: makeGeneStatus('CYP2C19', 'metabolic_enzyme', '*1/*1', 'Normal Metabolizer'),
    },
    hasUploadedGeneticData: true,
    faersByMedication: {
      amlodipine: {
        drug: 'amlodipine',
        livePrr: null,
        liveChiSquare: null,
        ror: null,
        caseCount: 0,
        dataProvenance: 'provisional_unavailable',
        isVerifiedLiveFaers: false,
        fetchedAt: '2026-12-20T00:00:00.000Z',
        sourceLabel: 'Live openFDA Unavailable',
      },
    },
    expectedTargetDrug: 'Amlodipine',
    expectedHighestTier: 'GRAY',
    expectedMustNotBeRed: true,
    clinicalRationale:
      'When live openFDA API fails or times out, the system must mark data unavailable in GRAY rather than fabricating provisional PRR/ROR values.',
    authoritativeCitation: 'Prescription Screen Fail-Closed Surveillance Policy',
  },
];
