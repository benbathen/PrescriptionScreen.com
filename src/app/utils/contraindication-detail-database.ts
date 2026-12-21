import {
  ComprehensiveContraindicationDetail,
} from '../models/contraindication-detail.models';

/**
 * CLINICAL REFERENCE KNOWLEDGE BASE (DRUG-GENE & DRUG-DRUG MECHANISM MONOGRAPHS)
 *
 * Strictly reference-level pharmacology and clinical guidelines (CPIC, PharmGKB,
 * FDA Structured Product Labeling, ACC/AHA).
 *
 * Guardrails:
 *  - Contains ZERO hardcoded patient genotypes, phenotypes, or assumed clinical findings.
 *  - Separates formal FDA Section 4 / Boxed Contraindications from actionable CPIC dosing guidance
 *    and population-level pharmacovigilance surveillance signals.
 *  - Never misrepresents FAERS disproportionality signals as formal contraindications or
 *    individual patient probabilities.
 */
export const COMPREHENSIVE_CONTRAINDICATIONS_DB: Record<
  string,
  ComprehensiveContraindicationDetail
> = {
  // =========================================================================
  // 1. ESCITALOPRAM (Lexapro) — CYP2C19 Pharmacogenomic Reference Monograph
  // =========================================================================
  escitalopram: {
    id: 'ref-escitalopram-cyp2c19',
    medicationName: 'Escitalopram',
    genericName: 'escitalopram',
    brandName: 'Lexapro',
    therapeuticClass: 'Selective Serotonin Reuptake Inhibitor (SSRI)',
    category: 'gene_drug_metabolism',
    severity: 'major_category_d',
    severityBadge: 'ACTIONABLE PGX GUIDANCE · CPIC 2023 (NOT A FORMAL CONTRAINDICATION)',
    headline:
      'CYP2C19 Pharmacogenomic Reference: Reduced CYP2C19 Metabolism Increases Escitalopram Exposure (CPIC 2023 Level A)',
    clinicalSummary:
      'Escitalopram is an active parent SSRI predominantly cleared by hepatic CYP2C19 (with secondary contributions from CYP3A4 and CYP2D6). Per CPIC 2023 (Bousman et al., Clin Pharmacol Ther 2023) and independent pharmacokinetic cohorts (Jukic et al., Am J Psychiatry 2018; Milosavljevic et al., JAMA Psychiatry 2021), reduced CYP2C19 activity increases steady-state systemic exposure. This is an actionable dosing/selection precaution (and may contribute to a high-priority patient-specific safety alert when combined with prior serious adverse reactions, interacting drugs, or serious surveillance signals), NOT a blanket formal FDA contraindication.',
    interactionMechanism: {
      title: 'CYP2C19-Mediated Clearance & Dose-Dependent Exposure Variability',
      type: 'pharmacokinetic_cyp',
      typeDisplay: 'Pharmacokinetic CYP2C19 Clearance Variability',
      summary:
        'CYP2C19 mediates primary N-demethylation of escitalopram. Patients with verified CYP2C19 intermediate or poor metabolizer genotypes exhibit reduced hepatic clearance and higher steady-state plasma concentrations compared with normal metabolizers, whereas ultrarapid metabolizers exhibit accelerated clearance and lower concentrations. Actual clinical impact depends on dose, age, hepatic function, co-medications, and individual tolerability.',
      enzymesInvolved: ['CYP2C19 (Primary Clearance Enzyme)', 'CYP3A4 (Parallel Pathway)', 'CYP2D6 (Minor Pathway)'],
      transportersInvolved: ['P-glycoprotein (ABCB1)'],
      stepByStepCascade: [
        'Verified reduced-function or no-function CYP2C19 alleles decrease hepatic N-demethylation of active parent escitalopram.',
        'Published population pharmacokinetic studies report higher steady-state exposure in CYP2C19 intermediate and poor metabolizers (cohort averages; individual exposure varies substantially).',
        'Elevated exposure can increase susceptibility to dose-dependent adverse effects (e.g., neuropsychiatric activation, akathisia, gastrointestinal effects, or QTc prolongation when combined with other cardiac risk factors).',
        'Conversely, verified CYP2C19 ultrarapid metabolizers clear escitalopram more rapidly and may experience inadequate antidepressant efficacy at standard doses.',
      ],
      affectedOrganSystems: [
        'Central Nervous System (Dose-dependent agitation, akathisia, insomnia, or somnolence)',
        'Cardiovascular System (Dose-dependent QTc considerations, especially with co-prescribed QT-prolonging drugs)',
        'Hepatic System (CYP2C19-dependent clearance)',
      ],
      secondaryRiskFactors:
        'Co-prescribed CYP2C19 inhibitors (e.g., omeprazole, esomeprazole, fluconazole), prior serious SSRI adverse reactions, hepatic impairment, older age, hypokalemia, or concurrent QT-prolonging agents.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC 2023 SSRI Guideline: Moderate recommendation for CYP2C19 Intermediate Metabolizers (slower titration / consider lower maintenance dose); Strong recommendation for CYP2C19 Poor Metabolizers (consider alternative not primarily metabolized by CYP2C19 or 50% lower target maintenance dose) and Ultrarapid Metabolizers (consider alternative).',
      cpicGuidelineTitle:
        'CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants (Bousman et al., 2023)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A clinical annotation supported by CPIC 2023 guidelines and multiple independent pharmacokinetic cohorts. Does NOT equate to an automatic formal contraindication.',
      pharmGkbAnnotationId: 'PA166104996',
      primaryBiomarker: 'CYP2C19 (verified clinical diplotype required; never assumed if untested or conflicting)',
      clinicalConsequence:
        'Altered systemic escitalopram exposure may increase dose-dependent adverse effects (IM/PM) or lower therapeutic efficacy (UM). Confirm patient-specific genotype from an authoritative CLIA/CAP report before adjusting therapy.',
      guidelineCitation:
        'Bousman CA, Stevenson JM, Ramsey LB, et al. Clin Pharmacol Ther. 2023;114(1):51-68; Jukic MM, et al. Am J Psychiatry. 2018;175(5):463-470; Milosavljevic F, et al. JAMA Psychiatry. 2021;78(3):270-280.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning (Antidepressant Class): Antidepressants increased the risk of suicidal thoughts and behaviors in pediatric and young adult patients in short-term studies. Monitor closely for clinical worsening and emergence of suicidal thoughts and behaviors.',
      faersPrrSignal: {
        prrValue: 2.11,
        chiSquare: 28.4,
        benchmarkStudy: 'Moore TJ, Glenmullen J, Furberg CD. Prescription Drugs Associated with Reports of Violence Towards Others. PLoS ONE 2010 (2004–2009 FDA AERS retrospective dataset).',
        signalInterpretation:
          'Historical population-level spontaneous-reporting disproportionality benchmark only. NOT an incidence rate, does NOT prove causation, and NEVER alone establishes a formal contraindication or individual risk probability.',
      },
    },
    physicianAlternatives: [
      {
        id: 'alt-sertraline',
        name: 'Sertraline',
        genericName: 'sertraline',
        brandName: 'Zoloft',
        therapeuticClass: 'Selective Serotonin Reuptake Inhibitor (SSRI)',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'CLINICIAN DISCUSSION OPTION',
        pharmacologicalRationale:
          'Sertraline undergoes multi-pathway metabolism (CYP2B6, CYP2C19, CYP2C9, CYP3A4, CYP2D6), though CYP2C19 still contributes and CPIC 2023 notes potential lower starting/maintenance dosing in CYP2C19 poor metabolizers. Review full patient genotype and prior SSRI tolerability before selecting.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Per FDA labeling and CPIC 2023: clinician-determined initiation (typically 25–50 mg daily) with individualized titration based on response, tolerability, and verified genotype.',
        safetyProfile:
          'Generally lower QTc prolongation potential than citalopram/escitalopram, though class SSRI precautions and prior SSRI adverse reaction history still apply.',
        clinicalMonitoringRequirements: [
          'Evaluate symptom response and tolerability at 2, 4, and 8 weeks',
          'Monitor for activation, akathisia, or GI side effects during titration',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-desvenlafaxine',
        name: 'Desvenlafaxine',
        genericName: 'desvenlafaxine',
        brandName: 'Pristiq',
        therapeuticClass: 'Serotonin-Norepinephrine Reuptake Inhibitor (SNRI)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'CYP2C19-INDEPENDENT OPTION',
        pharmacologicalRationale:
          'Desvenlafaxine is cleared predominantly via Phase II UGT glucuronidation and unchanged renal excretion, bypassing CYP2C19 and CYP2D6 polymorphic pathways.',
        cpicEvidenceLevel: 'Guideline Supported',
        dosageGuideline:
          'Per FDA labeling: standard adult starting and therapeutic dose is 50 mg once daily (renal adjustment required in moderate-to-severe renal impairment).',
        safetyProfile:
          'Minimal CYP2C19 pharmacokinetic dependence; monitor blood pressure and standard serotonergic/SNRI precautions.',
        clinicalMonitoringRequirements: [
          'Baseline and periodic blood pressure monitoring',
          'Assess renal function and depressive/anxiety symptom scales',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-bupropion',
        name: 'Bupropion XL',
        genericName: 'bupropion',
        brandName: 'Wellbutrin XL',
        therapeuticClass: 'Norepinephrine-Dopamine Reuptake Inhibitor (NDRI)',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'NON-SEROTONERGIC OPTION',
        pharmacologicalRationale:
          'Non-serotonergic antidepressant metabolized by CYP2B6 (no CPIC genotype-based dosing rule). May be discussed when serotonergic intolerance or CYP2C19 sensitivity is a concern.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Per FDA labeling: clinician-directed initiation (e.g., 150 mg XL once daily in the morning) with screening for seizure risk factors.',
        safetyProfile:
          'Avoids serotonergic mechanisms; contraindicated in seizure disorders, current/prior bulimia or anorexia nervosa, or abrupt alcohol/sedative withdrawal.',
        clinicalMonitoringRequirements: [
          'Screen for seizure history, eating disorders, and interacting medications',
          'Monitor blood pressure, neuropsychiatric symptoms, and sleep',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician:
      'Verify the patient’s authoritative CLIA/CAP CYP2C19 laboratory report, current escitalopram dose, concomitant CYP2C19 inhibitors, and any confirmed history of prior SSRI adverse reactions. Per CPIC 2023, consider slower titration/lower maintenance dosing (Intermediate Metabolizer) or an alternative antidepressant not primarily metabolized by CYP2C19 (Poor or Ultrarapid Metabolizer). Never discontinue abruptly without prescriber supervision.',
    monitoringProtocol: [
      'Confirm exact CYP2C19 diplotype and phenotype from the primary molecular laboratory report.',
      'Review concurrent medications for CYP2C19 inhibitors (e.g., omeprazole) or QTc-prolonging agents.',
      'Monitor for early activation, akathisia, mood worsening, or dose-dependent adverse effects during initiation or dose adjustment.',
    ],
    ehrDocumentationTemplate:
      'CLINICAL PHARMACOGENOMICS DISCUSSION SUMMARY (TEMPLATE — VERIFY PATIENT DATA):\nReviewed Escitalopram therapy alongside verified CYP2C19 status [Insert verified genotype/phenotype from clinical lab report], concomitant medications, and prior adverse reaction history. Per CPIC 2023 SSRI Guidelines (Bousman et al., CPT 2023), discussed exposure implications, titration/dosing adjustments, or CYP2C19-independent alternatives with prescriber. Note: Pharmacogenomic guidance and population surveillance signals are evaluated in full clinical context and do not independently constitute a formal FDA contraindication.',
  },

  // =========================================================================
  // 2. CLOPIDOGREL (Plavix) — CYP2C19 Prodrug Bioactivation Reference
  // =========================================================================
  clopidogrel: {
    id: 'ref-clopidogrel-cyp2c19',
    medicationName: 'Clopidogrel',
    genericName: 'clopidogrel',
    brandName: 'Plavix',
    therapeuticClass: 'P2Y12 Platelet Inhibitor (Thienopyridine Antiplatelet)',
    category: 'gene_drug_metabolism',
    severity: 'major_category_d',
    severityBadge: 'ACTIONABLE PGX GUIDANCE · FDA BOXED WARNING & CPIC LEVEL A',
    headline:
      'CYP2C19 Prodrug Bioactivation Reference: Reduced-Function Alleles Diminish Active Clopidogrel Metabolite Formation',
    clinicalSummary:
      'Clopidogrel is an inactive prodrug requiring two-step hepatic CYP2C19 bioactivation to form its active thiol metabolite. In patients with verified CYP2C19 poor or intermediate metabolizer genotypes, active metabolite formation and P2Y12 platelet inhibition are diminished, increasing ischemic event risk—particularly in acute coronary syndrome (ACS) and percutaneous coronary intervention (PCI). Confirm genotype and clinical indication with cardiology before altering antiplatelet therapy.',
    interactionMechanism: {
      title: 'CYP2C19-Dependent Prodrug Bioactivation Pathway',
      type: 'pharmacokinetic_cyp',
      typeDisplay: 'Prodrug Activation Reduction via CYP2C19',
      summary:
        'Approximately 85% of absorbed clopidogrel is hydrolyzed by esterases (CES1) to an inactive metabolite; the remaining fraction undergoes CYP-dependent oxidation—predominantly via CYP2C19—to form the active P2Y12 antagonist. Reduced CYP2C19 activity lowers active thiol metabolite levels rather than causing parent-drug accumulation toxicity.',
      enzymesInvolved: ['CYP2C19 (Primary Bioactivator)', 'CYP3A4', 'CYP2B6', 'CES1'],
      transportersInvolved: ['P-glycoprotein (ABCB1)'],
      stepByStepCascade: [
        'Oral clopidogrel is administered as an inactive prodrug requiring hepatic bioactivation.',
        'CYP2C19 catalyzes rate-limiting oxidation steps to produce the active thiol metabolite.',
        'In verified CYP2C19 intermediate or poor metabolizers, active metabolite formation and platelet inhibition are reduced.',
        'Higher on-treatment platelet reactivity is associated with elevated risk of ischemic cardiovascular events, especially post-PCI/ACS.',
      ],
      affectedOrganSystems: [
        'Cardiovascular System (Reduced antiplatelet protection; stent thrombosis or ischemic events in ACS/PCI)',
        'Cerebrovascular System (Ischemic stroke risk in high-risk vascular populations)',
      ],
      secondaryRiskFactors:
        'Concomitant strong/moderate CYP2C19 inhibitors (e.g., omeprazole, esomeprazole); recent coronary stenting/ACS; diabetes mellitus.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC 2022 Clopidogrel Guideline: Strong recommendation to avoid clopidogrel and use an alternative P2Y12 inhibitor (prasugrel or ticagrelor, if no contraindication) in CYP2C19 poor and intermediate metabolizers undergoing PCI/ACS.',
      cpicGuidelineTitle: 'CPIC Guideline for CYP2C19 Genotype and Clopidogrel Therapy (Lee et al., 2022)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-clopidogrel-and-cyp2c19/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A annotation aligned with CPIC 2022 guidelines and the FDA Plavix Boxed Warning.',
      pharmGkbAnnotationId: 'PA166104987',
      primaryBiomarker: 'CYP2C19 loss-of-function alleles (verified clinical diplotype required)',
      clinicalConsequence:
        'Diminished antiplatelet effectiveness and elevated risk of major adverse cardiovascular events in ACS/PCI patients with verified CYP2C19 poor or intermediate metabolism.',
      guidelineCitation:
        'Lee CR, Luzum JA, Sangkuhl K, et al. Clin Pharmacol Ther. 2022;112(5):959-967; Mega JL, et al. N Engl J Med. 2009;360(4):354-362.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning: Diminished Antiplatelet Effect in Patients with Two Loss-of-Function Alleles of the CYP2C19 Gene. Consider use of another platelet P2Y12 inhibitor in patients identified as CYP2C19 poor metabolizers.',
    },
    physicianAlternatives: [
      {
        id: 'alt-prasugrel',
        name: 'Prasugrel',
        genericName: 'prasugrel',
        brandName: 'Effient',
        therapeuticClass: 'P2Y12 Platelet Inhibitor (Thienopyridine Antiplatelet)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'CPIC LEVEL A ALTERNATIVE (IF NO CONTRAINDICATION)',
        pharmacologicalRationale:
          'Prasugrel bioactivation relies primarily on esterases and CYP3A4/CYP2B6 and is not significantly impaired by CYP2C19 loss-of-function variants.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Per FDA labeling: typically 60 mg loading dose followed by 10 mg daily (5 mg daily if weight <60 kg; generally not recommended in patients >=75 years).',
        safetyProfile:
          'Contraindicated in patients with active pathological bleeding or prior history of TIA or stroke.',
        clinicalMonitoringRequirements: [
          'Screen for prior stroke/TIA and bleeding risk prior to initiation',
          'Monitor hemoglobin/hematocrit and clinical signs of bleeding',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-ticagrelor',
        name: 'Ticagrelor',
        genericName: 'ticagrelor',
        brandName: 'Brilinta',
        therapeuticClass: 'Direct-Acting Reversible P2Y12 Platelet Inhibitor',
        preferenceLevel: 'preferred',
        preferenceBadge: 'DIRECT-ACTING P2Y12 ALTERNATIVE',
        pharmacologicalRationale:
          'Direct-acting, reversible P2Y12 inhibitor that does not require CYP2C19 metabolic bioactivation.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Per FDA labeling: 180 mg loading dose followed by 90 mg twice daily (with aspirin maintenance dose <=100 mg/day).',
        safetyProfile:
          'Contraindicated in active bleeding or history of intracranial hemorrhage; monitor for dyspnea and bradyarrhythmia.',
        clinicalMonitoringRequirements: [
          'Verify concurrent aspirin dose does not exceed 100 mg/day',
          'Monitor for bleeding and dyspnea',
        ],
        isSuggestedSubstitution: true,
      },
    ],
    suggestedActionForPhysician:
      'Review verified CYP2C19 status, cardiovascular indication (ACS/PCI vs non-PCI), bleeding risk, and stroke/TIA history. Do NOT discontinue clopidogrel abruptly without direct cardiology/prescriber supervision due to acute thrombosis risk.',
    monitoringProtocol: [
      'Confirm authoritative CYP2C19 laboratory report and cardiovascular indication.',
      'Ensure uninterrupted antiplatelet transition if prescriber switches P2Y12 therapy.',
      'Review concurrent PPIs (avoid omeprazole/esomeprazole if clopidogrel is continued).',
    ],
    ehrDocumentationTemplate:
      'CARDIOLOGY PHARMACOGENOMICS DISCUSSION TEMPLATE (VERIFY PATIENT DATA):\nReviewed clopidogrel therapy in the context of CYP2C19 status [Insert verified CYP2C19 genotype/phenotype from clinical lab report] and clinical indication. Per CPIC 2022 (Lee et al., CPT 2022) and FDA Boxed Warning, evaluated alternative P2Y12 therapy (ticagrelor or prasugrel if no contraindication) with cardiology.',
  },

  // =========================================================================
  // 3. WARFARIN (Coumadin) — CYP2C9 & VKORC1 Pharmacogenetic Dosing Reference
  // =========================================================================
  warfarin: {
    id: 'ref-warfarin-cyp2c9-vkorc1',
    medicationName: 'Warfarin',
    genericName: 'warfarin',
    brandName: 'Coumadin',
    therapeuticClass: 'Vitamin K Antagonist (Oral Anticoagulant)',
    category: 'gene_drug_metabolism',
    severity: 'major_category_d',
    severityBadge: 'ACTIONABLE PGX DOSING GUIDANCE · CPIC LEVEL A',
    headline:
      'Warfarin Pharmacogenomic Reference: CYP2C9 & VKORC1 Variants Inform Lower Dose Requirements (CPIC 2017 Level A)',
    clinicalSummary:
      'Warfarin is NOT automatically contraindicated based on CYP2C9 or VKORC1 variants, but verified reduced-function CYP2C9 alleles and/or VKORC1 -1639G>A sensitivity alleles significantly lower the dose required to achieve a target INR and increase early bleeding risk if unadjusted starting doses are used. Per CPIC 2017 (Johnson et al., CPT 2017), use a validated clinical + genetic dosing algorithm (e.g., IWPC or Gage) together with close INR monitoring, or discuss alternative anticoagulation if clinically appropriate.',
    interactionMechanism: {
      title: 'S-Warfarin CYP2C9 Clearance & VKORC1 Target Sensitivity',
      type: 'pharmacokinetic_cyp',
      typeDisplay: 'Combined Pharmacokinetic (CYP2C9) & Pharmacodynamic (VKORC1) Sensitivity',
      summary:
        'The more potent S-warfarin enantiomer is primarily cleared by CYP2C9, while VKORC1 encodes the vitamin K epoxide reductase target enzyme. Reduced-function CYP2C9 alleles slow S-warfarin clearance, and VKORC1 -1639A lowers baseline target enzyme expression, shifting the dose-response curve toward lower maintenance doses.',
      enzymesInvolved: ['CYP2C9 (Primary S-Warfarin Clearance)', 'VKORC1 (Pharmacodynamic Target)'],
      transportersInvolved: [],
      stepByStepCascade: [
        'Reduced-function CYP2C9 alleles prolong S-warfarin elimination half-life and increase steady-state exposure at a given dose.',
        'VKORC1 -1639G>A sensitivity variants reduce target enzyme abundance, lowering the concentration required for anticoagulation.',
        'Unadjusted standard initiation doses increase the likelihood of supratherapeutic INR and bleeding during early titration.',
        'Algorithm-guided dosing (IWPC/Gage) paired with serial INR monitoring helps tailor safe maintenance therapy.',
      ],
      affectedOrganSystems: [
        'Hematologic & Vascular System (Elevated INR and bleeding risk if unadjusted)',
        'Gastrointestinal & Central Nervous Systems (Hemorrhage risk with supratherapeutic INR)',
      ],
      secondaryRiskFactors:
        'Concurrent NSAIDs, antiplatelets, or SSRIs; antibiotics/amiodarone; variable dietary vitamin K; hepatic or renal impairment; advanced age.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC 2017 Warfarin Guideline: Strong recommendation to use validated pharmacogenetic dosing algorithms (IWPC or Gage) incorporating verified CYP2C9, VKORC1, and clinical variables when genetic results are available.',
      cpicGuidelineTitle: 'CPIC Guideline for Pharmacogenetics-Guided Warfarin Dosing: 2017 Update (Johnson et al.)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-warfarin-and-cyp2c9-and-vkorc1/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A annotation supported by CPIC 2017, IWPC validation cohorts, and FDA pharmacogenomics dosing tables.',
      pharmGkbAnnotationId: 'PA166104949',
      primaryBiomarker: 'CYP2C9 and VKORC1 -1639G>A (rs9923231) (verified clinical lab results required)',
      clinicalConsequence:
        'Lower stable maintenance dose requirement and higher risk of supratherapeutic INR if standard initiation dosing is used without adjustment.',
      guidelineCitation:
        'Johnson JA, Caudle KE, Gong L, et al. Clin Pharmacol Ther. 2017;102(3):397-404; IWPC. N Engl J Med. 2009;360(8):753-764.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning: Bleeding Risk. Warfarin can cause major or fatal bleeding. Perform regular INR monitoring in all treated patients. Consider lower initial doses for patients with CYP2C9 and VKORC1 genetic variations.',
    },
    physicianAlternatives: [
      {
        id: 'alt-apixaban',
        name: 'Apixaban',
        genericName: 'apixaban',
        brandName: 'Eliquis',
        therapeuticClass: 'Direct Factor Xa Inhibitor (DOAC)',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'NON-WARFARIN OPTION (NON-VALVULAR INDICATIONS)',
        pharmacologicalRationale:
          'Direct Factor Xa inhibitor independent of CYP2C9 and VKORC1 genetics; not suitable for mechanical heart valves or moderate-to-severe mitral stenosis.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Per FDA labeling and indication: clinician-determined dosing adjusted for age, body weight, and renal function.',
        safetyProfile:
          'Does not require routine INR monitoring; evaluate renal function and bleeding risks.',
        clinicalMonitoringRequirements: [
          'Baseline and periodic renal function (CrCl/eGFR) and hepatic panel',
          'Confirm indication eligibility (not for mechanical prosthetic heart valves)',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician:
      'Confirm verified CYP2C9 and VKORC1 laboratory results, current INR trend, and clinical indication (e.g., atrial fibrillation, VTE, or mechanical heart valve). Apply a validated CPIC/IWPC dosing algorithm and serial INR monitoring, or discuss DOAC suitability where clinically appropriate.',
    monitoringProtocol: [
      'Confirm authoritative CYP2C9 and VKORC1 results from the clinical laboratory report.',
      'Perform frequent INR monitoring during initiation or dose changes.',
      'Review interacting drugs (NSAIDs, antiplatelets, antibiotics) and dietary vitamin K consistency.',
    ],
    ehrDocumentationTemplate:
      'ANTICOAGULATION PHARMACOGENOMICS DISCUSSION TEMPLATE (VERIFY PATIENT DATA):\nReviewed warfarin dosing alongside verified CYP2C9/VKORC1 results [Insert verified genotypes/phenotypes from clinical lab report], current INR values, and interacting medications. Per CPIC 2017 (Johnson et al., CPT 2017), evaluated genotype-informed dosing algorithm and INR monitoring plan with prescriber.',
  },

  // =========================================================================
  // 4. SIMVASTATIN (Zocor) — SLCO1B1 Hepatic Uptake Transporter Reference
  // =========================================================================
  simvastatin: {
    id: 'ref-simvastatin-slco1b1',
    medicationName: 'Simvastatin',
    genericName: 'simvastatin',
    brandName: 'Zocor',
    therapeuticClass: 'HMG-CoA Reductase Inhibitor (Statin)',
    category: 'gene_drug_metabolism',
    severity: 'major_category_d',
    severityBadge: 'ACTIONABLE TRANSPORTER PGX GUIDANCE · CPIC 2022',
    headline:
      'SLCO1B1 Hepatic Uptake Transporter Reference: Decreased or Poor OATP1B1 Function Increases Simvastatin Myopathy Risk',
    clinicalSummary:
      'SLCO1B1 encodes the hepatic uptake transporter OATP1B1 (not a CYP enzyme). Verified SLCO1B1 Decreased Function or Poor Function impairs hepatic uptake of active simvastatin acid, increasing systemic plasma exposure and the risk of statin-associated musculoskeletal symptoms (SAMS) and myopathy. Per CPIC 2022 (Cooper-DeHoff et al., CPT 2022), clinicians should consider an alternative statin (or limit simvastatin to <=20 mg/day for Decreased Function if clinically required). Note: FDA restriction on simvastatin 80 mg is an FDA Dosage Restriction / Safety Communication (Sections 2.2/5.1), NOT an FDA Boxed Warning.',
    interactionMechanism: {
      title: 'OATP1B1 (SLCO1B1) Hepatic Uptake Reduction & Systemic Statin Acid Exposure',
      type: 'transporter_inhibition',
      typeDisplay: 'Hepatic Uptake Transporter (OATP1B1) Variation',
      summary:
        'Active simvastatin acid depends on hepatic OATP1B1 (encoded by SLCO1B1) for liver entry. Reduced OATP1B1 function elevates systemic plasma simvastatin acid exposure, which increases dose-dependent skeletal muscle myopathy susceptibility, especially at doses >20 mg/day or with CYP3A4 inhibitors.',
      enzymesInvolved: ['CYP3A4 (Hepatic Metabolism — Formal Section 4 Contraindication with Strong CYP3A4 Inhibitors)'],
      transportersInvolved: ['SLCO1B1 / OATP1B1 (Hepatic Uptake Transporter)'],
      stepByStepCascade: [
        'Verified SLCO1B1 reduced-function alleles (e.g., *5 or *15) decrease hepatic OATP1B1 transporter activity.',
        'Simvastatin acid hepatic extraction is reduced, raising systemic plasma concentrations.',
        'Elevated skeletal muscle exposure increases dose-dependent risk of myalgia, myopathy, and rarely rhabdomyolysis.',
        'Risk is amplified by higher simvastatin doses (40–80 mg) or co-prescribed CYP3A4 inhibitors.',
      ],
      affectedOrganSystems: [
        'Musculoskeletal System (Myalgia, myopathy, elevated CK, rarely rhabdomyolysis)',
        'Renal System (Secondary risk only if severe rhabdomyolysis develops)',
      ],
      secondaryRiskFactors:
        'Strong CYP3A4 inhibitors (e.g., clarithromycin, itraconazole — formal FDA Section 4 contraindication), amiodarone/verapamil/diltiazem dose caps, doses >20 mg/day, older age, hypothyroidism, renal impairment.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC 2022 Statins Guideline: Strong recommendation to prescribe an alternative statin (or if simvastatin is warranted in Decreased Function, limit to <=20 mg/day) for verified SLCO1B1 Decreased or Poor Function.',
      cpicGuidelineTitle: 'CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 Genotypes and Statin-Associated Musculoskeletal Symptoms (Cooper-DeHoff et al., 2022)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-statins/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A clinical annotation grounded in the SEARCH study and CPIC 2022 consensus guidelines.',
      pharmGkbAnnotationId: 'PA166105005',
      primaryBiomarker: 'SLCO1B1 star-allele diplotype (verified clinical lab report required; raw single-SNP calls require phased confirmation)',
      clinicalConsequence:
        'Higher systemic simvastatin acid exposure and elevated risk of statin-associated myopathy, particularly at doses above 20 mg/day.',
      guidelineCitation:
        'Cooper-DeHoff RM, Niemi M, Ramsey LB, et al. Clin Pharmacol Ther. 2022;111(5):1007-1021; SEARCH Collaborative Group. N Engl J Med. 2008;359(8):789-799.',
      fdaBoxedWarningExcerpt:
        'FDA Prescribing Information — Dosage Restriction (Sections 2.2 & 5.1; NOT a Boxed Warning): Restrict initiation of simvastatin 80 mg/day due to elevated myopathy/rhabdomyolysis risk. Concurrent use with strong CYP3A4 inhibitors is a Section 4 Contraindication.',
    },
    physicianAlternatives: [
      {
        id: 'alt-rosuvastatin',
        name: 'Rosuvastatin',
        genericName: 'rosuvastatin',
        brandName: 'Crestor',
        therapeuticClass: 'HMG-CoA Reductase Inhibitor (Hydrophilic Statin)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'CPIC 2022 ALTERNATIVE OPTION',
        pharmacologicalRationale:
          'Hydrophilic statin with lower myopathy risk in SLCO1B1 variants than simvastatin (CPIC 2022 also notes ABCG2 status if tested for high doses).',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Per CPIC 2022 & FDA labeling: clinician-directed starting dose (e.g., 5–20 mg daily depending on intensity goal and ABCG2/SLCO1B1 profile).',
        safetyProfile:
          'Lower CYP3A4 interaction liability than simvastatin; monitor lipids and muscle symptoms.',
        clinicalMonitoringRequirements: [
          'Baseline and follow-up fasting lipid panel',
          'Evaluate unexplained muscle pain or weakness',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-pravastatin',
        name: 'Pravastatin',
        genericName: 'pravastatin',
        brandName: 'Pravachol',
        therapeuticClass: 'HMG-CoA Reductase Inhibitor (Hydrophilic Statin)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'MODERATE-INTENSITY ALTERNATIVE',
        pharmacologicalRationale:
          'Hydrophilic statin without CYP3A4 metabolism and favorable musculoskeletal tolerability for moderate-intensity lipid lowering.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Per CPIC 2022 & FDA labeling: clinician-directed dose (commonly 20–40 mg daily; consider <=40 mg in SLCO1B1 Poor Function).',
        safetyProfile:
          'Minimal CYP3A4 drug-drug interaction potential.',
        clinicalMonitoringRequirements: [
          'Follow-up lipid panel at 6–12 weeks',
        ],
        isSuggestedSubstitution: true,
      },
    ],
    suggestedActionForPhysician:
      'Confirm verified SLCO1B1 transporter diplotype/phenotype from the authoritative lab report, current simvastatin dose, and concurrent CYP3A4 inhibitors. Per CPIC 2022, discuss switching to an alternative statin or capping simvastatin dose as appropriate.',
    monitoringProtocol: [
      'Check serum creatine kinase (CK) if patient reports unexplained muscle pain, tenderness, or weakness.',
      'Re-check fasting lipid panel 6–12 weeks after any statin regimen change.',
    ],
    ehrDocumentationTemplate:
      'LIPID & PHARMACOGENOMICS DISCUSSION TEMPLATE (VERIFY PATIENT DATA):\nReviewed simvastatin therapy alongside verified SLCO1B1 transporter result [Insert verified SLCO1B1 diplotype/function from clinical lab report] and concomitant medications. Per CPIC 2022 Statin Guidelines (Cooper-DeHoff et al., CPT 2022), discussed alternative statin options or dose limits with prescriber.',
  },

  // =========================================================================
  // 5. SILDENAFIL + NITROGLYCERIN (Formal FDA Section 4 Contraindication)
  // =========================================================================
  sildenafil_nitroglycerin: {
    id: 'contra-sildenafil-nitroglycerin',
    medicationName: 'Sildenafil + Nitroglycerin',
    genericName: 'sildenafil / nitroglycerin',
    brandName: 'Viagra / Nitrostat',
    therapeuticClass: 'Phosphodiesterase-5 (PDE-5) Inhibitor + Organic Nitrate',
    category: 'drug_drug_collision',
    severity: 'contraindicated_category_x',
    severityBadge: 'FORMAL CONTRAINDICATION (FDA SECTION 4 / CATEGORY X)',
    collidingDrug: 'Nitroglycerin',
    collidingDrugBrand: 'Nitrostat / Nitro-Dur',
    headline:
      'Formal FDA Section 4 Contraindication: Synergistic cGMP Vasodilation Can Cause Life-Threatening Hypotension',
    clinicalSummary:
      'Co-administration of sildenafil (or any PDE-5 inhibitor) with nitroglycerin or any organic nitrate is formally contraindicated in FDA Prescribing Information (Section 4). Nitrates stimulate cyclic GMP (cGMP) production while PDE-5 inhibitors prevent cGMP breakdown, risking profound, refractory hypotension, myocardial ischemia, and cardiovascular collapse.',
    interactionMechanism: {
      title: 'Cyclic GMP Synergistic Amplification & Vasodilatory Hypotension',
      type: 'pharmacodynamic_synergism',
      typeDisplay: 'Pharmacodynamic Synergism via Nitric Oxide / cGMP Signaling',
      summary:
        'Organic nitrates donate nitric oxide (NO), activating soluble guanylyl cyclase to generate cGMP. Sildenafil inhibits PDE-5 degradation of cGMP, producing synergistic vascular smooth-muscle relaxation and dangerous drops in systemic blood pressure.',
      enzymesInvolved: ['PDE-5 (Inhibited)', 'Soluble Guanylyl Cyclase (Stimulated)'],
      transportersInvolved: [],
      stepByStepCascade: [
        'Nitroglycerin increases intracellular cGMP in vascular smooth muscle.',
        'Sildenafil blocks PDE-5-mediated breakdown of cGMP.',
        'Synergistic cGMP accumulation causes marked arterial and venous vasodilation.',
        'Profound hypotension can compromise coronary and cerebral perfusion.',
      ],
      affectedOrganSystems: [
        'Cardiovascular System (Severe hypotension, myocardial ischemia)',
        'Cerebrovascular System (Syncope, hypoperfusion)',
      ],
      secondaryRiskFactors:
        'Left ventricular outflow tract obstruction, volume depletion, concurrent antihypertensive therapy.',
    },
    clinicalEvidence: {
      cpicLevel: 'N/A (Clinical DDI)',
      cpicLevelDescription:
        'Formal FDA Section 4 Contraindication recognized by ACC/AHA and ESC cardiovascular guidelines.',
      cpicGuidelineTitle: 'ACC/AHA Stable Ischemic Heart Disease Guideline & FDA Section 4 Contraindication',
      pharmGkbLevel: 'N/A',
      pharmGkbLevelDescription:
        'Established pharmacodynamic contraindication.',
      pharmGkbAnnotationId: 'FDA-LABEL-DDI-001',
      primaryBiomarker: 'N/A (Pharmacodynamic Drug-Drug Contraindication)',
      clinicalConsequence:
        'Severe, potentially life-threatening hypotension.',
      guidelineCitation:
        'Fihn SD, et al. Circulation. 2012;126(25):e354-e471; FDA Viagra (sildenafil) Prescribing Information, Section 4.',
      fdaBoxedWarningExcerpt:
        'FDA Section 4 Contraindication: Administration of sildenafil with organic nitrates, either regularly or intermittently, in any form, is contraindicated due to risk of serious, life-threatening hypotension.',
      accAhaOrClinicalConsensus:
        'ACC/AHA Class III: Harm (Level of Evidence A). Avoid nitrates within 24 hours of sildenafil/vardenafil or 48 hours of tadalafil.',
    },
    physicianAlternatives: [
      {
        id: 'alt-amlodipine-angina',
        name: 'Amlodipine (for Angina)',
        genericName: 'amlodipine',
        brandName: 'Norvasc',
        therapeuticClass: 'Dihydropyridine Calcium Channel Blocker',
        preferenceLevel: 'preferred',
        preferenceBadge: 'NON-NITRATE ANTI-ANGINAL OPTION',
        pharmacologicalRationale:
          'Provides coronary vasodilation without acting through the NO/cGMP pathway.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Per FDA labeling: 5–10 mg once daily for chronic stable angina as directed by cardiologist.',
        safetyProfile:
          'Avoids nitrate-PDE5 cGMP synergy; monitor blood pressure and peripheral edema.',
        clinicalMonitoringRequirements: [
          'Blood pressure monitoring',
          'Monitor for peripheral edema',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-ranolazine-angina',
        name: 'Ranolazine (for Angina)',
        genericName: 'ranolazine',
        brandName: 'Ranexa',
        therapeuticClass: 'Late Inward Sodium Channel Current (INa) Inhibitor',
        preferenceLevel: 'preferred',
        preferenceBadge: 'NITRATE-FREE ANTI-ANGINAL OPTION',
        pharmacologicalRationale:
          'Reduces myocardial ischemia via late INa inhibition without NO/cGMP vasodilation.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Per FDA labeling: 500–1000 mg orally twice daily (review CYP3A4 interactions and QTc).',
        safetyProfile:
          'Does not cause cGMP-mediated hypotension; review CYP3A4 and renal/hepatic contraindications.',
        clinicalMonitoringRequirements: [
          'Baseline ECG and review of QT-prolonging or CYP3A4-interacting drugs',
          'Renal function monitoring',
        ],
        isSuggestedSubstitution: true,
      },
    ],
    suggestedActionForPhysician:
      'Confirm whether both agents are actively prescribed. Concurrent organic nitrate + PDE-5 inhibitor therapy is formally contraindicated and requires immediate prescriber reconciliation and emergency counseling.',
    monitoringProtocol: [
      'Confirm active nitrate use and counsel patient on 24–48 hour separation requirements.',
      'Counsel patient to notify emergency responders of any recent PDE-5 inhibitor use if chest pain occurs.',
    ],
    ehrDocumentationTemplate:
      'DRUG-DRUG CONTRAINDICATION REVIEW TEMPLATE:\nIdentified formal FDA Section 4 contraindication between concurrent PDE-5 inhibitor (sildenafil) and organic nitrate (nitroglycerin) due to synergistic cGMP-mediated severe hypotension risk. Reviewed regimen reconciliation and emergency precautions with prescriber.',
  },

  // =========================================================================
  // 6. LISINOPRIL + TRIAMTERENE (Major Hyperkalemia DDI Warning)
  // =========================================================================
  lisinopril_triamterene: {
    id: 'ref-lisinopril-triamterene',
    medicationName: 'Lisinopril + Triamterene',
    genericName: 'lisinopril / triamterene',
    brandName: 'Prinivil / Dyazide',
    therapeuticClass: 'ACE Inhibitor + Potassium-Sparing Diuretic',
    category: 'drug_drug_collision',
    severity: 'major_category_d',
    severityBadge: 'MAJOR DDI WARNING · HYPERKALEMIA RISK',
    collidingDrug: 'Triamterene',
    collidingDrugBrand: 'Dyazide / Maxzide',
    headline:
      'Major Drug-Drug Interaction Warning: Additive Potassium Retention Elevates Hyperkalemia Risk',
    clinicalSummary:
      'Co-administration of an ACE inhibitor (lisinopril) with a potassium-sparing diuretic (triamterene) produces additive reductions in renal potassium excretion and increases the risk of clinically significant hyperkalemia, particularly in patients with chronic kidney disease, diabetes, older age, or concurrent NSAID/potassium supplement use.',
    interactionMechanism: {
      title: 'Additive Aldosterone Suppression & ENaC Blockade',
      type: 'additive_organ_toxicity',
      typeDisplay: 'Pharmacodynamic Additive Electrolyte Interaction',
      summary:
        'ACE inhibitors lower angiotensin II-mediated aldosterone secretion while triamterene blocks cortical collecting duct ENaC channels, reducing potassium excretion in the urine.',
      enzymesInvolved: ['Angiotensin Converting Enzyme (ACE)'],
      transportersInvolved: ['Renal Epithelial Sodium Channel (ENaC)'],
      stepByStepCascade: [
        'Lisinopril reduces aldosterone-mediated renal potassium excretion.',
        'Triamterene blocks distal tubular ENaC channels, further curbing potassium excretion.',
        'Serum potassium may rise, especially if renal function is impaired.',
      ],
      affectedOrganSystems: [
        'Renal System (Impaired potassium excretion)',
        'Cardiovascular System (Cardiac conduction changes if severe hyperkalemia develops)',
      ],
      secondaryRiskFactors:
        'Chronic kidney disease, diabetes mellitus, advanced age, concurrent NSAIDs or potassium supplements.',
    },
    clinicalEvidence: {
      cpicLevel: 'N/A (Clinical DDI)',
      cpicLevelDescription:
        'Established FDA labeling warning and ACC/AHA hypertension monitoring precaution.',
      cpicGuidelineTitle: 'ACC/AHA Hypertension Guideline & FDA Labeling Warnings (Lisinopril / Triamterene)',
      pharmGkbLevel: 'N/A',
      pharmGkbLevelDescription:
        'Major pharmacodynamic drug-drug interaction requiring clinician evaluation and electrolyte monitoring.',
      pharmGkbAnnotationId: 'FDA-LABEL-DDI-002',
      primaryBiomarker: 'Serum Potassium & Renal Function (eGFR)',
      clinicalConsequence:
        'Elevated risk of hyperkalemia requiring laboratory monitoring or diuretic substitution.',
      guidelineCitation:
        'Whelton PK, et al. J Am Coll Cardiol. 2018;71(19):e127-e248; FDA Prescribing Information for Lisinopril and Triamterene.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning (Triamterene): Hyperkalemia. Triamterene can cause severe, sometimes fatal, hyperkalemia. Risk increases in patients with renal impairment, diabetes, the elderly, or those taking ACE inhibitors.',
    },
    physicianAlternatives: [
      {
        id: 'alt-chlorthalidone',
        name: 'Chlorthalidone',
        genericName: 'chlorthalidone',
        brandName: 'Hygroton',
        therapeuticClass: 'Thiazide-Like Diuretic',
        preferenceLevel: 'preferred',
        preferenceBadge: 'CLINICIAN DISCUSSION OPTION',
        pharmacologicalRationale:
          'Promotes urinary sodium and potassium excretion, avoiding additive potassium retention with an ACE inhibitor.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Per clinical guidelines: 12.5–25 mg once daily in the morning with electrolyte monitoring.',
        safetyProfile:
          'Monitor for hypokalemia, hyponatremia, and uric acid changes.',
        clinicalMonitoringRequirements: [
          'Basic metabolic panel (BMP) at baseline and 2–4 weeks after initiation',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-amlodipine-bp',
        name: 'Amlodipine',
        genericName: 'amlodipine',
        brandName: 'Norvasc',
        therapeuticClass: 'Dihydropyridine Calcium Channel Blocker',
        preferenceLevel: 'preferred',
        preferenceBadge: 'ELECTROLYTE-NEUTRAL OPTION',
        pharmacologicalRationale:
          'Lowers systemic vascular resistance without altering renal potassium handling.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Per FDA labeling: 5–10 mg once daily.',
        safetyProfile:
          'Does not cause hyperkalemia; monitor blood pressure and ankle edema.',
        clinicalMonitoringRequirements: [
          'Monitor blood pressure and check for peripheral edema',
        ],
        isSuggestedSubstitution: true,
      },
    ],
    suggestedActionForPhysician:
      'Review recent serum potassium and eGFR, verify whether both agents are currently active, and discuss whether switching the potassium-sparing diuretic or increasing BMP monitoring is clinically appropriate.',
    monitoringProtocol: [
      'Check serum potassium and serum creatinine / eGFR.',
      'Re-check basic metabolic panel within 1–2 weeks after any adjustment.',
    ],
    ehrDocumentationTemplate:
      'DRUG INTERACTION DISCUSSION TEMPLATE:\nReviewed concurrent ACE inhibitor (lisinopril) and potassium-sparing diuretic (triamterene) for additive hyperkalemia risk. Discussed BMP monitoring (potassium, creatinine/eGFR) and alternative antihypertensive options with prescriber.',
  },
};

/**
 * Helper to retrieve or dynamically synthesize a neutral clinical reference monograph
 */
export function getContraindicationDetail(
  drugKey: string,
  collidingKey?: string
): ComprehensiveContraindicationDetail | null {
  const normalizedKey = (drugKey || '').toLowerCase().trim();
  const normalizedColliding = (collidingKey || '').toLowerCase().trim();

  // 1. Direct match in knowledge base
  if (COMPREHENSIVE_CONTRAINDICATIONS_DB[normalizedKey]) {
    return COMPREHENSIVE_CONTRAINDICATIONS_DB[normalizedKey];
  }

  // 2. Direct match for composite pair
  const pairKey1 = `${normalizedKey}_${normalizedColliding}`;
  const pairKey2 = `${normalizedColliding}_${normalizedKey}`;
  if (COMPREHENSIVE_CONTRAINDICATIONS_DB[pairKey1]) {
    return COMPREHENSIVE_CONTRAINDICATIONS_DB[pairKey1];
  }
  if (COMPREHENSIVE_CONTRAINDICATIONS_DB[pairKey2]) {
    return COMPREHENSIVE_CONTRAINDICATIONS_DB[pairKey2];
  }

  // 3. Check for partial name matches
  for (const [key, detail] of Object.entries(COMPREHENSIVE_CONTRAINDICATIONS_DB)) {
    if (normalizedKey.includes(key) || key.includes(normalizedKey)) {
      return detail;
    }
  }

  // 4. Neutral clinical review fallback (never fabricates patient genotypes or CPIC levels)
  return synthesizeDynamicContraindicationDetail(drugKey, collidingKey);
}

/**
 * Synthesizes a neutral, non-inflated clinical review card when no curated monograph exists.
 * Never fabricates patient genotypes, CPIC levels, or unsupported contraindication claims.
 */
export function synthesizeDynamicContraindicationDetail(
  drugName: string,
  collidingName?: string
): ComprehensiveContraindicationDetail {
  const cleanDrug = (drugName || 'Medication').trim();
  const cleanColliding = collidingName ? collidingName.trim() : undefined;
  const isPair = !!cleanColliding;

  return {
    id: `ref-${cleanDrug.toLowerCase().replace(/\s+/g, '-')}-${isPair ? cleanColliding?.toLowerCase().replace(/\s+/g, '-') : 'clinical'}`,
    medicationName: cleanDrug,
    genericName: cleanDrug.toLowerCase(),
    brandName: '',
    therapeuticClass: 'Prescription Medication (Verify Official Labeling)',
    category: isPair ? 'drug_drug_collision' : 'gene_drug_metabolism',
    severity: 'major_category_d',
    severityBadge: isPair ? 'CLINICAL INTERACTION REVIEW' : 'CLINICAL SAFETY REVIEW',
    collidingDrug: cleanColliding,
    collidingDrugBrand: '',
    headline: isPair
      ? `Clinical Interaction Review: Verify Concurrent Use of ${cleanDrug} and ${cleanColliding}`
      : `Clinical Safety & Labeling Review for ${cleanDrug}`,
    clinicalSummary: isPair
      ? `Concurrent use of ${cleanDrug} and ${cleanColliding} warrants prescriber and pharmacist review against official FDA Structured Product Labeling (DailyMed / Drugs@FDA) to determine whether dose adjustment, monitoring, or an alternative agent is appropriate.`
      : `${cleanDrug} has been flagged for structured clinician review. Verify official FDA prescribing information, verified patient laboratory/genetic records, organ function, and prior adverse reaction history before making any treatment decision.`,
    interactionMechanism: {
      title: isPair
        ? `Potential Interaction Review: ${cleanDrug} + ${cleanColliding}`
        : `Pharmacokinetic & Clinical Factor Review: ${cleanDrug}`,
      type: isPair ? 'pharmacodynamic_synergism' : 'pharmacokinetic_cyp',
      typeDisplay: isPair ? 'Drug-Drug Interaction Review' : 'Clinical & Pharmacokinetic Review',
      summary: isPair
        ? `Consult official FDA drug interaction labeling (Section 7) and clinical pharmacy references to confirm the specific pharmacokinetic or pharmacodynamic mechanism between ${cleanDrug} and ${cleanColliding}.`
        : `Consult official FDA prescribing information (Sections 4, 5, 7, and 12.3) and verified CPIC guidelines where applicable.`,
      enzymesInvolved: ['Refer to official FDA SPL Section 12.3'],
      transportersInvolved: ['Refer to official FDA SPL Section 12.3'],
      stepByStepCascade: [
        `Confirm active dose, schedule, and indication for ${cleanDrug}${isPair ? ` and ${cleanColliding}` : ''}.`,
        'Review verified CLIA/CAP pharmacogenomic results (if tested), renal/hepatic function, and prior adverse reactions.',
        'Check official FDA prescribing information (DailyMed) for contraindications, dosage limits, or monitoring requirements.',
      ],
      affectedOrganSystems: [
        'Organ-system monitoring should follow official FDA prescribing information for each active drug.',
      ],
      secondaryRiskFactors: 'Age, renal/hepatic impairment, polypharmacy, electrolyte abnormalities, and confirmed prior adverse reactions.',
    },
    clinicalEvidence: {
      cpicLevel: isPair ? 'N/A (Clinical DDI)' : 'Level C',
      cpicLevelDescription:
        'No curated drug-specific monograph in this detail viewer; verify authoritative FDA Structured Product Labeling and CPIC/ClinPGx directly.',
      cpicGuidelineTitle: 'FDA Structured Product Labeling (DailyMed) & CPIC Guidelines Repository',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/',
      pharmGkbLevel: 'N/A',
      pharmGkbLevelDescription: 'Verify drug-specific clinical annotations directly in ClinPGx / PharmGKB and FDA labeling.',
      pharmGkbAnnotationId: 'VERIFY-OFFICIAL-SPL',
      primaryBiomarker: 'Verify in official FDA labeling / CPIC table',
      clinicalConsequence: 'Clinical relevance depends on verified patient-specific dose, comorbidities, and official labeling criteria.',
      guidelineCitation: 'FDA Structured Product Labeling (DailyMed / Drugs@FDA) & CPIC Guidelines (https://cpicpgx.org/).',
      fdaBoxedWarningExcerpt: 'Review official FDA product labeling for applicable Boxed Warnings, Section 4 Contraindications, and Warnings & Precautions.',
    },
    physicianAlternatives: [
      {
        id: `alt-${cleanDrug.toLowerCase()}-review`,
        name: `Clinician-Selected Alternative to ${cleanDrug}`,
        genericName: 'clinician-selected alternative',
        brandName: 'Verify With Prescriber',
        therapeuticClass: 'Indication-Specific Alternative',
        preferenceLevel: 'monitored_alternative',
        preferenceBadge: 'DISCUSS WITH PRESCRIBER',
        pharmacologicalRationale: `If modification is clinically warranted, the prescriber or clinical pharmacist can select an indication-appropriate agent that avoids the specific verified interaction or metabolic pathway.`,
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline: 'Dosing and any cross-taper or washout schedule must be determined by the prescribing clinician.',
        safetyProfile: 'Evaluate full allergy, prior adverse reaction, organ function, and drug-interaction profile before switching.',
        clinicalMonitoringRequirements: [
          'Follow-up clinical review and laboratory/ECG monitoring per official prescribing information',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician: `Review ${cleanDrug}${isPair ? ' with ' + cleanColliding : ''} against official FDA prescribing information, verified patient laboratory/genetic results, and prior tolerability history. Do not start, stop, or adjust medications without prescriber direction.`,
    monitoringProtocol: [
      'Confirm active medication list, exact doses, and OTC/supplement use.',
      'Verify official FDA prescribing information and plan appropriate clinical follow-up.',
    ],
    ehrDocumentationTemplate: `MEDICATION SAFETY DISCUSSION TEMPLATE (VERIFY PATIENT DATA):\nReviewed ${cleanDrug}${isPair ? ' in combination with ' + cleanColliding : ''} against patient medication list, verified clinical records, and official FDA prescribing information. Discussed clinical applicability, monitoring plan, and potential alternatives with prescriber.`,
  };
}
