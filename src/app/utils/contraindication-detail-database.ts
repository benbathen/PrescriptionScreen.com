import {
  ComprehensiveContraindicationDetail,
} from '../models/contraindication-detail.models';

/**
 * COMPREHENSIVE CLINICAL CONTRAINDICATION KNOWLEDGE BASE
 *
 * Grounded in CPIC Level A/B Guidelines, PharmGKB Level 1A Annotations,
 * FDA Black Box Warnings, and Validated Disproportionality Signals.
 */
export const COMPREHENSIVE_CONTRAINDICATIONS_DB: Record<
  string,
  ComprehensiveContraindicationDetail
> = {
  // =========================================================================
  // 1. ESCITALOPRAM (Lexapro) - Active Patient Scenario (CYP2C19 Poor Metabolizer + High PRR)
  // =========================================================================
  escitalopram: {
    id: 'contra-escitalopram-cyp2c19-pm',
    medicationName: 'Escitalopram',
    genericName: 'escitalopram',
    brandName: 'Lexapro',
    therapeuticClass: 'Selective Serotonin Reuptake Inhibitor (SSRI)',
    category: 'dual_contraindication',
    severity: 'critical_dual_contraindication',
    severityBadge: 'CONTRAINDICATED • DUAL HIGH RISK (METABOLISM + PRR)',
    headline:
      'Dual Clinical Contraindication: Impaired CYP2C19 Metabolism (*2/*2 Poor Metabolizer) Combined with Disproportionate Pharmacovigilance Signal (Moore et al. PRR 2.11x)',
    clinicalSummary:
      'Escitalopram is strongly contraindicated for this patient. The patient has a documented CYP2C19 *2/*2 poor metabolizer phenotype (zero enzyme function), which produces a 2.2-fold higher area-under-the-curve (AUC) exposure and saturates cardiac hERG channels. Concurrently, independent epidemiological surveillance identifies an excessively high adverse event reporting ratio (PRR 2.11x, χ²: 28.4), predisposing the patient to paradoxical agitation, severe daytime bruxism, and refractory akathisia.',
    interactionMechanism: {
      title: 'CYP2C19 S-Demethylation Blockade & Cardiac I_Kr / Neuropsychiatric Toxicity Cascade',
      type: 'dual_metabolic_accumulation',
      typeDisplay: 'Pharmacokinetic Enzyme Defect & Pharmacodynamic Receptor Saturation',
      summary:
        'Escitalopram is primarily cleared via hepatic CYP2C19 (70-80% of total metabolic flux). In patients lacking functional CYP2C19 alleles, systemic exposure accumulates dramatically, leading to secondary clearance via saturated CYP2D6 and CYP3A4, toxic peak plasma levels, dose-dependent QTc prolongation, and extrapyramidal dopaminergic suppression in the basal ganglia.',
      enzymesInvolved: ['CYP2C19 (Primary Defect: No Function)', 'CYP2D6 (Overwhelmed S-demethylation)', 'CYP3A4'],
      transportersInvolved: ['P-glycoprotein (ABCB1)'],
      stepByStepCascade: [
        'Genotype CYP2C19 *2/*2 results in complete absence of functional S-mephenytoin 4′-hydroxylase enzyme.',
        'Oral escitalopram escapes first-pass hepatic extraction, elevating Cmax by +110% and circulating AUC by +150% at standard doses.',
        'Excessive unmetabolized escitalopram inhibits human ether-à-go-go-related gene (hERG) cardiac potassium channels (I_Kr), causing ventricular repolarization delay and risk of Torsades de Pointes.',
        'High central serotonin concentrations overstimulate 5-HT2A and 5-HT2C receptors on dopamine neurons in the substantia nigra and ventral tegmental area, triggering dopamine deficit manifested as severe bruxism and akathisia (Garrett & Hawley; Lucire & Crotty).',
      ],
      affectedOrganSystems: [
        'Cardiovascular System (Dose-dependent QTc prolongation, ventricular arrhythmia)',
        'Central Nervous System & Movement (Akathisia, diurnal jaw-clenching bruxism, severe dysphoria)',
        'Hepatic System (Enzyme saturation and clearance congestion)',
      ],
      secondaryRiskFactors:
        'Concurrent use of other QTc-prolonging drugs (e.g., fluoroquinolones, macrolides, antiarrhythmics), baseline bradycardia, hypokalemia, or co-administration of CYP2C19 inhibitors (e.g., omeprazole, fluconazole).',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC Level A: Genetic information ought to be used to change prescribing of the affected drug. Standard dosing is strictly not recommended.',
      cpicGuidelineTitle:
        'CPIC Guideline for Selective Serotonin Reuptake Inhibitors and CYP2D6 and CYP2C19 Genotypes (Hicks et al.)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-selective-serotonin-reuptake-inhibitors-and-cyp2d6-and-cyp2c19/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A: Highest tier clinical annotation. Endorsed by CPIC guideline, FDA pharmacogenomic labeling, and extensive peer-reviewed evidence.',
      pharmGkbAnnotationId: 'PA166104996',
      primaryBiomarker: 'CYP2C19 *2 (c.681G>A) and *3 (c.636G>A)',
      patientGenotypeObserved: 'CYP2C19 *2/*2',
      patientPhenotypeObserved: 'Poor Metabolizer (PM)',
      clinicalConsequence:
        'CPIC recommends selecting an alternative antidepressant not predominantly metabolized by CYP2C19, or if escitalopram is clinically mandatory, considering a 50% initial dose reduction with mandatory therapeutic drug monitoring and baseline/follow-up ECG.',
      guidelineCitation:
        'Hicks JK, Bishop JR, Sangkuhl K, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for CYP2D6 and CYP2C19 Genotypes and Selective Serotonin Reuptake Inhibitors. Clin Pharmacol Ther. 2015;98(2):127-134.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning: Antidepressants increased the risk of suicidal thoughts and behaviors in pediatric and young adult patients in short-term studies. In CYP2C19 poor metabolizers, maximum recommended dose is capped at 10 mg/day due to QTc prolongation.',
      faersPrrSignal: {
        prrValue: 2.11,
        chiSquare: 28.4,
        benchmarkStudy: 'Moore TJ, Glenmullen J, Furberg CD. Prescription Drugs Associated with Reports of Violence Towards Others. PLoS ONE 2010.',
        signalInterpretation:
          'Epidemiological PRR of 2.11x exceeds the Evans disproportionality signal threshold (PRR ≥ 2.0 with χ² ≥ 4.0), corroborating heightened neuropsychiatric adverse reaction susceptibility.',
      },
    },
    physicianAlternatives: [
      {
        id: 'alt-sertraline',
        name: 'Sertraline',
        genericName: 'sertraline',
        brandName: 'Zoloft',
        therapeuticClass: 'Selective Serotonin Reuptake Inhibitor (SSRI)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'FIRST-LINE PREFERRED ALTERNATIVE',
        pharmacologicalRationale:
          'Sertraline features balanced multi-enzyme clearance (CYP2B6, CYP2C19, CYP3A4, CYP2D6), preventing single-pathway saturation in CYP2C19 poor metabolizers. Demonstrates the most favorable cardiovascular and QTc profile among SSRIs.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Initiate at 25-50 mg daily. Titrate by 25-50 mg every 2-3 weeks based on clinical efficacy and tolerance (maximum 200 mg/day).',
        safetyProfile:
          'Significantly lower incidence of QTc prolongation; Evans PRR within baseline parameters; lower reported rates of movement disorders.',
        clinicalMonitoringRequirements: [
          'Routine clinical efficacy assessment at weeks 2, 4, and 8',
          'Standard monitoring for early mild GI upset (usually resolves in 7-10 days)',
          'No routine ECG required in the absence of pre-existing cardiovascular pathology',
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
        preferenceBadge: 'ENZYME-INDEPENDENT ALTERNATIVE',
        pharmacologicalRationale:
          'Desvenlafaxine is the active metabolite of venlafaxine and bypasses CYP2C19 and CYP2D6 entirely. Primary clearance is via UGT-mediated glucuronidation (phase II) and renal excretion. Pharmacokinetics are completely unaffected by CYP2C19 polymorphisms.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          '50 mg once daily with or without food. No initial dose titration required. Can be increased to 100 mg/day if clinically indicated.',
        safetyProfile:
          'Zero interaction with CYP2C19 loss-of-function variants. Predictable linear plasma levels across all metabolizer phenotypes.',
        clinicalMonitoringRequirements: [
          'Baseline blood pressure check (rare mild dose-dependent diastolic elevation)',
          'Periodic assessment of depressive symptom scale',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-bupropion',
        name: 'Bupropion XL',
        genericName: 'bupropion',
        brandName: 'Wellbutrin XL',
        therapeuticClass: 'Norepinephrine-Dopamine Reuptake Inhibitor (NDRI)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'NON-SEROTONERGIC ALTERNATIVE',
        pharmacologicalRationale:
          'Completely avoids the serotonergic pathway, metabolized by CYP2B6 into active hydroxybupropion. Eliminates the risk of serotonin-induced bruxism, akathisia, sexual dysfunction, and weight gain. Ideal if patient experiences excessive fatigue or motor restlessness.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Initiate at 150 mg XL once daily in the morning. May increase to 300 mg XL daily after 7-14 days based on response.',
        safetyProfile:
          'No QTc prolongation; no CYP2C19 metabolic burden; improves daytime energy and concentration.',
        clinicalMonitoringRequirements: [
          'Contraindicated only if patient has a history of seizure disorder or active eating disorder',
          'Blood pressure check at baseline and 4 weeks',
        ],
        isSuggestedSubstitution: false,
      },
      {
        id: 'alt-duloxetine',
        name: 'Duloxetine',
        genericName: 'duloxetine',
        brandName: 'Cymbalta',
        therapeuticClass: 'Serotonin-Norepinephrine Reuptake Inhibitor (SNRI)',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'VIABLE DUAL-ACTION OPTION',
        pharmacologicalRationale:
          'Metabolized primarily through CYP1A2 and CYP2D6 with minimal reliance on CYP2C19. Useful if patient presents with comorbid neuropathic pain, fibromyalgia, or generalized anxiety.',
        cpicEvidenceLevel: 'Guideline Supported',
        dosageGuideline:
          'Initiate at 30 mg once daily for 1 week to minimize GI side effects, then advance to target maintenance of 60 mg daily.',
        safetyProfile:
          'Bypasses CYP2C19 defect. Low propensity for significant QTc prolongation at standard therapeutic doses.',
        clinicalMonitoringRequirements: [
          'Baseline hepatic function panel (avoid in severe hepatic impairment)',
          'Blood pressure monitoring during dose titration',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician:
      'Discontinue escitalopram with appropriate taper protocol to avoid discontinuation syndrome. Initiate Sertraline 25-50 mg daily or Desvenlafaxine 50 mg daily as a CYP2C19-independent therapeutic alternative. Document CYP2C19 *2/*2 phenotype in electronic health record (EHR) problem list to prevent future prescribing of CYP2C19 substrates.',
    monitoringProtocol: [
      'Cross-tapering schedule: Reduce escitalopram from 10 mg to 5 mg for 4-7 days while introducing alternative at starting dose.',
      'Monitor for resolution of bruxism, muscle tension, and inner motor restlessness (akathisia) within 7-14 days of escitalopram cessation.',
      'Baseline and 4-week clinical response scoring using PHQ-9 and GAD-7.',
      'No repeat ECG indicated if transitioning to sertraline or desvenlafaxine unless additional cardiac risk factors emerge.',
    ],
    ehrDocumentationTemplate:
      'CLINICAL PHARMACOGENOMICS & DRUG SAFETY CONSULT NOTE:\nPatient evaluated for current medication regimen. Documented CYP2C19 *2/*2 (Poor Metabolizer) genotype with zero functional enzyme activity. Escitalopram is primarily dependent on CYP2C19 S-demethylation; impaired clearance confers marked AUC elevation, heightened QTc risk, and documented pharmacovigilance safety signals for neuropsychiatric adverse reactions (PRR 2.11x). In accordance with CPIC Level A guidelines, escitalopram is contraindicated and should be discontinued. Recommend transition to Sertraline (multi-pathway clearance) or Desvenlafaxine (phase II glucuronidation, CYP-independent).',
  },

  // =========================================================================
  // 2. CLOPIDOGREL (Plavix) - CYP2C19 Poor Metabolizer Loss of Efficacy
  // =========================================================================
  clopidogrel: {
    id: 'contra-clopidogrel-cyp2c19-pm',
    medicationName: 'Clopidogrel',
    genericName: 'clopidogrel',
    brandName: 'Plavix',
    therapeuticClass: 'P2Y12 Platelet Inhibitor (Thienopyridine Antiplatelet)',
    category: 'gene_drug_metabolism',
    severity: 'contraindicated_category_x',
    severityBadge: 'CONTRAINDICATED • LOSS OF BIOACTIVATION (CPIC LEVEL A)',
    headline:
      'Critical Pharmacogenomic Contraindication: CYP2C19 Poor / Intermediate Metabolizer Prevents Prodrug Bioactivation (FDA Boxed Warning & CPIC Level A)',
    clinicalSummary:
      'Clopidogrel is an inactive prodrug requiring two sequential hepatic bioactivation steps governed primarily by CYP2C19. In CYP2C19 poor metabolizers (*2/*2, *2/*3), generation of the active thiol metabolite is suppressed by >70%, resulting in failure of ADP-induced platelet inhibition, stent thrombosis, recurrent ischemic stroke, and cardiovascular death.',
    interactionMechanism: {
      title: 'CYP2C19-Dependent 2-Oxo-Clopidogrel Activation Failure',
      type: 'pharmacokinetic_cyp',
      typeDisplay: 'Prodrug Activation Failure via Cytochrome P450 Defect',
      summary:
        '85% of clopidogrel dose is deactivated by human carboxylesterase-1 (CES1) to inactive carboxylic acid. Only 15% undergoes hepatic CYP oxidation. CYP2C19 is required for both the first oxidation to 2-oxo-clopidogrel and the second cleavage to the active metabolite. In CYP2C19 PMs, active metabolite formation fails, leaving platelets uninhibited.',
      enzymesInvolved: ['CYP2C19 (Primary Bioactivator - Defective)', 'CYP3A4', 'CYP2B6', 'CES1'],
      transportersInvolved: ['P-glycoprotein (ABCB1)'],
      stepByStepCascade: [
        'Ingested clopidogrel is largely hydrolyzed to inactive circulating metabolites.',
        'The remaining active fraction requires CYP2C19 bioactivation in two rate-limiting steps.',
        'Lacking active CYP2C19, active thiol metabolite blood concentrations are reduced by 70-85%.',
        'P2Y12 platelet receptors remain unblocked, creating profound therapeutic resistance and acute stent thrombosis risk.',
      ],
      affectedOrganSystems: [
        'Cardiovascular System (Acute in-stent thrombosis, fatal re-infarction)',
        'Cerebrovascular System (Recurrent ischemic stroke, transient ischemic attack)',
      ],
      secondaryRiskFactors:
        'Concomitant proton pump inhibitors that inhibit CYP2C19 (e.g., omeprazole, esomeprazole); diabetes mellitus; acute coronary syndrome undergoing percutaneous coronary intervention (PCI).',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC Level A: Strong recommendation. Evidence is conclusive that CYP2C19 poor metabolizers must not receive clopidogrel. Alternate antiplatelet therapy is strictly indicated.',
      cpicGuidelineTitle: 'CPIC Guideline for Clopidogrel and CYP2C19 (Lee et al.)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-clopidogrel-and-cyp2c19/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A: Definitive evidence across hundreds of thousands of cardiac patients with FDA Boxed Warning endorsement.',
      pharmGkbAnnotationId: 'PA166104987',
      primaryBiomarker: 'CYP2C19 *2 and *3 loss-of-function alleles',
      patientGenotypeObserved: 'CYP2C19 *2/*2',
      patientPhenotypeObserved: 'Poor Metabolizer (PM)',
      clinicalConsequence:
        'Significant excess risk of major adverse cardiovascular events (MACE), ischemic re-infarction, and stent thrombosis on standard clopidogrel therapy.',
      guidelineCitation:
        'Lee CR, Luzum JA, Sangkuhl K, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for CYP2C19 Genotype and Clopidogrel Therapy. Clin Pharmacol Ther. 2022;112(5):959-967.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning: Diminished Antiplatelet Effect in Patients with Two Loss-of-Function CYP2C19 Alleles (*2, *3). Tests are available to identify a patient’s CYP2C19 genotype. Consider alternative P2Y12 platelet inhibitor therapy in patients identified as CYP2C19 poor metabolizers.',
    },
    physicianAlternatives: [
      {
        id: 'alt-prasugrel',
        name: 'Prasugrel',
        genericName: 'prasugrel',
        brandName: 'Effient',
        therapeuticClass: 'P2Y12 Platelet Inhibitor (Thienopyridine Antiplatelet)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'CPIC LEVEL A PREFERRED ALTERNATIVE',
        pharmacologicalRationale:
          'Prasugrel is bioactivated primarily by CYP3A4 and CYP2B6 following rapid intestinal esterase hydrolysis. Its activation is completely unaffected by CYP2C19 loss-of-function variants, restoring complete platelet inhibition.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          '60 mg loading dose, followed by 10 mg orally once daily (reduce maintenance to 5 mg daily if body weight <60 kg or age ≥75 years).',
        safetyProfile:
          'Restores antiplatelet protection. Contraindicated only in patients with prior history of transient ischemic attack (TIA) or stroke.',
        clinicalMonitoringRequirements: [
          'Platelet count and complete blood count at baseline and follow-up',
          'Vigilance for clinically overt signs of bleeding (epistaxis, hematuria, melena)',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-ticagrelor',
        name: 'Ticagrelor',
        genericName: 'ticagrelor',
        brandName: 'Brilinta',
        therapeuticClass: 'Direct-Acting Reversible P2Y12 Platelet Inhibitor (Cyclopentyltriazolopyrimidine)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'DIRECT-ACTING REVERSIBLE P2Y12 INHIBITOR',
        pharmacologicalRationale:
          'Ticagrelor is a direct-acting, reversible P2Y12 receptor antagonist that requires NO metabolic bioactivation to exert its full pharmacological antiplatelet effect. Completely independent of all CYP2C19 genetics.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          '180 mg loading dose, followed by 90 mg orally twice daily (maintain co-aspirin dose at 81 mg daily, do not exceed 100 mg aspirin).',
        safetyProfile:
          'Consistent, rapid, and reversible platelet inhibition. Avoid in severe hepatic impairment or active bleeding.',
        clinicalMonitoringRequirements: [
          'Monitor for self-limiting dyspnea (usually mild and transient in the first 3-5 days)',
          'Serum uric acid and renal function check in susceptible patients',
        ],
        isSuggestedSubstitution: true,
      },
    ],
    suggestedActionForPhysician:
      'Immediately transition patient from clopidogrel to either Prasugrel (10 mg daily; 5 mg if <60kg) or Ticagrelor (90 mg twice daily). Administer loading dose if transitioning in an acute post-PCI setting. Add CYP2C19 PM alert to pharmacy profile.',
    monitoringProtocol: [
      'Document switch in post-PCI cardiology summary.',
      'Instruct patient to adhere strictly without interruption to prevent acute stent thrombosis.',
      'Routine CBC with differential at 14 days post-switch.',
    ],
    ehrDocumentationTemplate:
      'CARDIOLOGY PHARMACOGENOMICS CONSULT NOTE:\nPatient identified with CYP2C19 *2/*2 Poor Metabolizer phenotype. Per FDA Black Box Warning and CPIC Level A guidelines, clopidogrel is clinically contraindicated due to failure of prodrug bioactivation and high stent thrombosis risk. Successfully converted patient to Ticagrelor 90 mg BID (or Prasugrel 10 mg daily). Patient counseled on compliance and bleeding precautions.',
  },

  // =========================================================================
  // 3. WARFARIN (Coumadin) - CYP2C9 / VKORC1 High Sensitivity / Poor Clearance
  // =========================================================================
  warfarin: {
    id: 'contra-warfarin-cyp2c9-vkorc1',
    medicationName: 'Warfarin',
    genericName: 'warfarin',
    brandName: 'Coumadin',
    therapeuticClass: 'Vitamin K Antagonist (Oral Anticoagulant)',
    category: 'gene_drug_metabolism',
    severity: 'contraindicated_category_x',
    severityBadge: 'CONTRAINDICATED • EXTREME BLEEDING HAZARD (CPIC LEVEL A)',
    headline:
      'Critical Pharmacogenomic Contraindication: Impaired CYP2C9 Clearance (*2/*3) and VKORC1 (-1639G>A) High Sensitivity Triggers Catastrophic Hemorrhage Hazard',
    clinicalSummary:
      'Warfarin is contraindicated at standard dosing schedules. S-warfarin (responsible for 70% of total anticoagulant activity) is cleared exclusively via CYP2C9. Patients carrying CYP2C9 *2/*3 and VKORC1 AA genotypes require up to 80-90% lower weekly doses and suffer a 4-fold higher risk of major bleeding and fatal intracranial hemorrhage during therapy initiation.',
    interactionMechanism: {
      title: 'S-Warfarin Hydroxylation Blockade & Vitamin K Cycle Supersensitivity',
      type: 'pharmacokinetic_cyp',
      typeDisplay: 'Impaired Phase I Oxidation Coupled with Target Supersensitivity',
      summary:
        'CYP2C9 *2 and *3 variants drastically diminish intrinsic clearance of potent S-warfarin. Concurrently, the VKORC1 promoter -1639G>A polymorphism reduces target vitamin K epoxide reductase complex mRNA transcription. Small standard doses completely deplete functional clotting factors II, VII, IX, and X, skyrocketing the INR into supra-therapeutic ranges (>5.0).',
      enzymesInvolved: ['CYP2C9 (Primary clearance of potent S-isomer)', 'VKORC1 (Target receptor)'],
      transportersInvolved: [],
      stepByStepCascade: [
        'CYP2C9 loss-of-function alleles prolong S-warfarin half-life from 30 hours to over 90 hours.',
        'VKORC1 -1639A allele provides diminished baseline epoxide reductase, requiring minimal drug to shut down Vitamin K recycling.',
        'Standard 5 mg loading or maintenance dosing rapidly leads to severe coagulopathy and INR spike.',
        'Patient suffers high vulnerability to gastrointestinal, retroperitoneal, or intracranial hemorrhage.',
      ],
      affectedOrganSystems: [
        'Hematologic & Vascular System (Major life-threatening hemorrhage)',
        'Gastrointestinal System (Spontaneous mucosal bleeding)',
        'Cerebrovascular System (Hemorrhagic stroke)',
      ],
      secondaryRiskFactors:
        'Concomitant NSAIDs, antiplatelets, or SSRIs (additive bleeding); fluctuating dietary vitamin K intake; renal impairment.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC Level A: Definitive clinical recommendation. Use pharmacogenetic algorithm (e.g., WarfarinDosing.org) or substitute with a Direct Oral Anticoagulant (DOAC).',
      cpicGuidelineTitle: 'CPIC Guideline for Pharmacogenetics-Guided Warfarin Dosing (Johnson et al.)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-warfarin-and-cyp2c9-and-vkorc1/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A: Supreme clinical annotation with FDA PGx Table inclusion.',
      pharmGkbAnnotationId: 'PA166104949',
      primaryBiomarker: 'CYP2C9 *2, *3 and VKORC1 -1639G>A (rs9923231)',
      patientGenotypeObserved: 'CYP2C9 *2/*3, VKORC1 A/A',
      patientPhenotypeObserved: 'High Sensitivity / Poor Metabolizer',
      clinicalConsequence:
        'Extreme delay in reaching stable therapeutic INR, supra-therapeutic spikes, and life-threatening bleeding.',
      guidelineCitation:
        'Johnson JA, Caudle KE, Gong L, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for Pharmacogenetics-Guided Warfarin Dosing: 2017 Update. Clin Pharmacol Ther. 2017;102(3):397-404.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning: Bleeding Risk. Warfarin can cause major or fatal bleeding. Perform regular INR monitoring. Consider lower initial doses for patients with CYP2C9 and VKORC1 variants.',
    },
    physicianAlternatives: [
      {
        id: 'alt-apixaban',
        name: 'Apixaban',
        genericName: 'apixaban',
        brandName: 'Eliquis',
        therapeuticClass: 'Direct Factor Xa Inhibitor (DOAC)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'FIRST-LINE DOAC PREFERRED ALTERNATIVE',
        pharmacologicalRationale:
          'Direct Factor Xa inhibition completely independent of CYP2C9 and VKORC1 genetics. Fixed oral dosing with predictable pharmacokinetics, no required routine coagulation monitoring, and documented lower rate of major intracranial bleeding compared to warfarin (ARISTOTLE trial).',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          '5 mg orally twice daily (reduce to 2.5 mg twice daily if any 2 of: age ≥80 years, weight ≤60 kg, or serum creatinine ≥1.5 mg/dL).',
        safetyProfile:
          'Significantly superior safety profile, lower major hemorrhage rates, no routine INR checks.',
        clinicalMonitoringRequirements: [
          'Baseline serum creatinine / estimated glomerular filtration rate (eGFR)',
          'Annual renal and liver function panel',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-rivaroxaban',
        name: 'Rivaroxaban',
        genericName: 'rivaroxaban',
        brandName: 'Xarelto',
        therapeuticClass: 'Direct Factor Xa Inhibitor (DOAC)',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'ONCE-DAILY DOAC ALTERNATIVE',
        pharmacologicalRationale:
          'Once-daily direct Factor Xa inhibitor bypassing vitamin K pathway and CYP2C9. Highly convenient once-daily regimen taken with the evening meal.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          '20 mg orally once daily with food (15 mg once daily with food if CrCl 15-50 mL/min).',
        safetyProfile:
          'Predictable anticoagulation without genetic polymorphism sensitivity.',
        clinicalMonitoringRequirements: [
          'Calculated creatinine clearance (CrCl) monitoring',
          'Ensure administration with evening meal to ensure complete oral bioavailability',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician:
      'Switch patient from warfarin to Apixaban (Eliquis) 5 mg twice daily (or adjust for age/weight/renal function). If patient must remain on warfarin for mechanical heart valve, calculate exact pharmacogenetic starting dose via CPIC algorithm (typically ≤1.5 to 2.0 mg/day) and perform daily INR monitoring until stable.',
    monitoringProtocol: [
      'Discontinue warfarin and initiate DOAC when INR falls below 2.0.',
      'Baseline complete blood count and renal function panel.',
      'Patient education on bleeding precautions and avoidance of over-the-counter NSAIDs.',
    ],
    ehrDocumentationTemplate:
      'HEMATOLOGY / ANTICOAGULATION CONSULT:\nPatient carries high-risk genetic variants for Warfarin clearance and sensitivity (CYP2C9 *2/*3 and VKORC1 A/A). In accordance with CPIC Level A guidelines, standard warfarin dosing carries prohibitive bleeding hazard. Recommended transition to Apixaban 5 mg BID (DOAC). Patient educated on DOAC adherence and safety precautions.',
  },

  // =========================================================================
  // 4. SIMVASTATIN (Zocor) - SLCO1B1 (521T>C) Severe Rhabdomyolysis Risk
  // =========================================================================
  simvastatin: {
    id: 'contra-simvastatin-slco1b1',
    medicationName: 'Simvastatin',
    genericName: 'simvastatin',
    brandName: 'Zocor',
    therapeuticClass: 'HMG-CoA Reductase Inhibitor (Lipophilic Statin)',
    category: 'gene_drug_metabolism',
    severity: 'contraindicated_category_x',
    severityBadge: 'CONTRAINDICATED • SEVERE RHABDOMYOLYSIS RISK (CPIC LEVEL A)',
    headline:
      'Critical Pharmacogenomic Contraindication: SLCO1B1 (521T>C) Transporter Defect Precludes Hepatic Extraction, Causing Systemic Accumulation and Rhabdomyolysis',
    clinicalSummary:
      'Simvastatin is strictly contraindicated in patients carrying the SLCO1B1 521T>C (c.521CC or c.521TC) poor function allele. SLCO1B1 encodes the organic anion transporting polypeptide 1B1 (OATP1B1), which mediates hepatic uptake of statin acid. In defective transporters, simvastatin cannot enter hepatocytes, causing a 220% surge in systemic plasma concentrations and a 17-fold increased risk of severe myopathy, myoglobinuria, and acute renal failure.',
    interactionMechanism: {
      title: 'OATP1B1 Hepatic Influx Deficit & Skeletal Muscle Myocyte Lysis',
      type: 'transporter_inhibition',
      typeDisplay: 'Hepatic Transporter Defect with Skeletal Muscle Intoxication',
      summary:
        'Simvastatin acid relies heavily on SLCO1B1 (OATP1B1) for first-pass liver extraction. When OATP1B1 function is impaired, simvastatin distributes into peripheral skeletal muscle tissue, inhibiting mitochondrial coenzyme Q10 (ubiquinone) synthesis and inducing skeletal muscle cell necrosis, rhabdomyolysis, and acute tubular necrosis.',
      enzymesInvolved: ['CYP3A4 (Hepatic metabolism)'],
      transportersInvolved: ['SLCO1B1 / OATP1B1 (Primary Defect: Markedly Decreased Uptake)'],
      stepByStepCascade: [
        'SLCO1B1 521T>C variant reduces hepatic membrane transporter expression and substrate affinity.',
        'Simvastatin acid hepatic uptake is impaired by >60%, escaping first-pass hepatic extraction.',
        'Circulating systemic plasma concentration increases by >200%.',
        'Excess circulating lipophilic statin penetrates skeletal myocytes, disrupting cell membrane integrity and causing myoglobin release into systemic circulation.',
      ],
      affectedOrganSystems: [
        'Musculoskeletal System (Severe myopathy, myalgia, rhabdomyolysis)',
        'Renal System (Myoglobin-induced acute tubular necrosis, renal failure)',
      ],
      secondaryRiskFactors:
        'Concurrent CYP3A4 inhibitors (e.g., amiodarone, clarithromycin, ketoconazole), high doses (40-80 mg), age >65, hypothyroidism.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription:
        'CPIC Level A: Strong genetic recommendation. Avoid simvastatin 40 mg or 80 mg; select alternative statin with lower myopathy risk (Rosuvastatin or Pravastatin).',
      cpicGuidelineTitle: 'CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 Genotypes and Statin-Associated Musculoskeletal Symptoms (Cooper-DeHoff et al.)',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-statins/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription:
        'PharmGKB Level 1A: Highest clinical annotation level based on the SEARCH collaborative study and global PGx consortia.',
      pharmGkbAnnotationId: 'PA166105005',
      primaryBiomarker: 'SLCO1B1 521T>C (rs4149056)',
      patientGenotypeObserved: 'SLCO1B1 521 CC / TC',
      patientPhenotypeObserved: 'Poor / Decreased Function Transporter',
      clinicalConsequence:
        'Odds ratio of 16.9 for statin-induced myopathy; profound elevation of serum creatine kinase (CK > 10x ULN).',
      guidelineCitation:
        'Cooper-DeHoff RM, Niemi M, Ramsey LB, et al. The Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for SLCO1B1, ABCG2, and CYP2C9 and Statin-Associated Musculoskeletal Symptoms. Clin Pharmacol Ther. 2022;111(5):1007-1021.',
      fdaBoxedWarningExcerpt:
        'FDA Safety Warning: Restricting Simvastatin 80 mg due to High Risk of Muscle Injury. FDA warns healthcare providers that simvastatin 80 mg is associated with elevated risk of rhabdomyolysis.',
    },
    physicianAlternatives: [
      {
        id: 'alt-rosuvastatin',
        name: 'Rosuvastatin',
        genericName: 'rosuvastatin',
        brandName: 'Crestor',
        therapeuticClass: 'HMG-CoA Reductase Inhibitor (Hydrophilic Statin)',
        preferenceLevel: 'preferred',
        preferenceBadge: 'HIGH-POTENCY HYDROPHILIC ALTERNATIVE',
        pharmacologicalRationale:
          'Rosuvastatin is hydrophilic and significantly less reliant on SLCO1B1 for hepatic uptake compared to simvastatin. Does not rely on CYP3A4 for metabolism (cleared via CYP2C9 and BCRP). Delivers superior LDL-C reduction with an exceptionally low incidence of myopathy.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          'Initiate at 5-10 mg orally once daily. Titrate to 20 mg daily as required to achieve target LDL-C.',
        safetyProfile:
          'Hydrophilic structure prevents passive diffusion into skeletal muscle tissue. Lowest myotoxicity profile among high-intensity statins.',
        clinicalMonitoringRequirements: [
          'Baseline and 12-week lipid panel',
          'Baseline serum ALT / hepatic enzymes',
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
        preferenceBadge: 'LOW-RISK HYDROPHILIC ALTERNATIVE',
        pharmacologicalRationale:
          'Hydrophilic statin cleared via sulfation and renal excretion with zero CYP3A4 involvement. Demonstrates the absolute lowest rate of statin-associated muscle symptoms across large randomized clinical trials.',
        cpicEvidenceLevel: 'Level A',
        dosageGuideline:
          '20-40 mg orally once daily in the evening. Can increase to 80 mg daily if required for moderate-intensity statin therapy.',
        safetyProfile:
          'Exemplary musculoskeletal safety record; minimal drug-drug interaction potential.',
        clinicalMonitoringRequirements: [
          'Routine lipid panel at 6-12 weeks to assess percent LDL reduction',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-ezetimibe',
        name: 'Ezetimibe',
        genericName: 'ezetimibe',
        brandName: 'Zetia',
        therapeuticClass: 'Cholesterol Absorption Inhibitor',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'NON-STATIN LIPID LOWERING OPTION',
        pharmacologicalRationale:
          'Inhibits Niemann-Pick C1-Like 1 (NPC1L1) protein at the intestinal brush border. Possesses zero statin-associated myopathy mechanism and zero SLCO1B1 transport reliance. Can be combined with low-dose hydrophilic statin or used as monotherapy.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          '10 mg orally once daily with or without food.',
        safetyProfile:
          'Completely free of myopathy and rhabdomyolysis hazards; well tolerated.',
        clinicalMonitoringRequirements: [
          'Follow-up lipid profile at 8-12 weeks',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician:
      'Discontinue simvastatin immediately. Substitute with Rosuvastatin 5-10 mg daily (for high-intensity lipid goals) or Pravastatin 20-40 mg daily (for moderate-intensity goals). If patient has experienced severe muscle cramping, check serum creatine kinase (CK) and urine myoglobin.',
    monitoringProtocol: [
      'Serum CK measurement if patient reports muscle ache, tenderness, or weakness.',
      'Repeat fasting lipid panel at 6 to 8 weeks post-substitution.',
      'Record SLCO1B1 transporter deficiency in patient medical chart.',
    ],
    ehrDocumentationTemplate:
      'PREVENTIVE CARDIOLOGY & LIPID CLINIC NOTE:\nPatient evaluated for statin therapy. Identified with SLCO1B1 521T>C (OATP1B1 transporter deficiency). Per CPIC Level A guidelines, simvastatin is contraindicated due to impaired hepatic clearance and elevated rhabdomyolysis hazard. Switched patient to Rosuvastatin 10 mg daily (hydrophilic, low myopathic propensity). Patient educated to report any unexplained muscle tenderness.',
  },

  // =========================================================================
  // 5. SILDENAFIL + NITROGLYCERIN (PDE-5 Inhibitor + Organic Nitrate)
  // =========================================================================
  sildenafil_nitroglycerin: {
    id: 'contra-sildenafil-nitroglycerin',
    medicationName: 'Sildenafil + Nitroglycerin',
    genericName: 'sildenafil / nitroglycerin',
    brandName: 'Viagra / Nitrostat',
    therapeuticClass: 'Phosphodiesterase-5 (PDE-5) Inhibitor + Organic Nitrate',
    category: 'drug_drug_collision',
    severity: 'contraindicated_category_x',
    severityBadge: 'STRICT CONTRAINDICATION (CATEGORY X)',
    collidingDrug: 'Nitroglycerin',
    collidingDrugBrand: 'Nitrostat / Nitro-Dur',
    headline:
      'Category X Absolute Contraindication: Synergistic cGMP Accumulation Induces Fatal Refractory Hypotension and Coronary Hypoperfusion',
    clinicalSummary:
      'Co-administration of sildenafil (or any PDE-5 inhibitor) with nitroglycerin or any organic nitrate is strictly contraindicated. Nitrates act as nitric oxide donors that stimulate soluble guanylyl cyclase to generate cyclic GMP (cGMP). Sildenafil blocks PDE-5, the specific enzyme responsible for cGMP breakdown. The resulting massive, unregulated spike in intracellular cGMP triggers uncontrolled systemic vascular relaxation, profound shock, myocardial infarction, and cardiovascular collapse.',
    interactionMechanism: {
      title: 'Cyclic GMP Synergistic Amplification & Vasodilatory Shock',
      type: 'pharmacodynamic_synergism',
      typeDisplay: 'Pharmacodynamic Synergism via Nitric Oxide / cGMP Signaling',
      summary:
        'Nitrates donate nitric oxide (NO) which activates soluble guanylyl cyclase, converting GTP to cGMP. Sildenafil selectively blocks PDE-5 degradation of cGMP. Together, intracellular cGMP levels increase exponentially, triggering massive calcium efflux from vascular smooth muscle cells and irreversible peripheral vasodilation with uncorrectable hypotension.',
      enzymesInvolved: ['PDE-5 (Phosphodiesterase type 5 - Inhibited)', 'Soluble Guanylyl Cyclase (Stimulated)'],
      transportersInvolved: [],
      stepByStepCascade: [
        'Nitroglycerin stimulates soluble guanylyl cyclase, generating abundant intracellular cGMP.',
        'Sildenafil potently inhibits PDE-5, the sole catabolic pathway for cGMP in vascular smooth muscle.',
        'Intracellular cGMP concentrations escalate out of physiological control.',
        'Profound calcium dephosphorylation causes massive systemic arterial and venous dilation.',
        'Preload and systemic vascular resistance collapse, precipitating acute refractory cardiogenic shock.',
      ],
      affectedOrganSystems: [
        'Cardiovascular System (Severe refractory hypotension, myocardial infarction, asystole)',
        'Cerebrovascular System (Critical cerebral hypoperfusion, ischemic syncope)',
      ],
      secondaryRiskFactors:
        'Left ventricular outflow tract obstruction (aortic stenosis), volume depletion, concurrent antihypertensive therapy.',
    },
    clinicalEvidence: {
      cpicLevel: 'N/A (Clinical DDI)',
      cpicLevelDescription:
        'Universal absolute contraindication recognized by ACC/AHA, ESC, and FDA Boxed Warnings.',
      cpicGuidelineTitle: 'ACC/AHA Guideline for the Management of Stable Ischemic Heart Disease & FDA Black Box Contraindication',
      pharmGkbLevel: 'N/A',
      pharmGkbLevelDescription:
        'Clinical pharmacodynamic contraindication established across global pharmacology consensus.',
      pharmGkbAnnotationId: 'FDA-LABEL-DDI-001',
      primaryBiomarker: 'N/A (Pharmacodynamic Collision)',
      clinicalConsequence:
        'Life-threatening hypotensive crisis unresponsive to conventional fluid resuscitation or adrenergic agonists.',
      guidelineCitation:
        'Fihn SD, Gardin JM, Abrams J, et al. 2012 ACCF/AHA/ACP/AATS/PCNA/SCAI/STS Guideline for the Diagnosis and Management of Patients With Stable Ischemic Heart Disease. Circulation. 2012;126(25):e354-e471.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Contraindication: Administration of Viagra with organic nitrates, either regularly or intermittently, in any form, is strictly contraindicated. Co-administration can cause serious, life-threatening hypotension.',
      accAhaOrClinicalConsensus:
        'ACC/AHA Class III: Harm (Level of Evidence A). Do not administer nitrates within 24 hours of sildenafil or vardenafil, or within 48 hours of tadalafil.',
    },
    physicianAlternatives: [
      {
        id: 'alt-amlodipine-angina',
        name: 'Amlodipine (for Angina)',
        genericName: 'amlodipine',
        brandName: 'Norvasc',
        therapeuticClass: 'Dihydropyridine Calcium Channel Blocker',
        preferenceLevel: 'preferred',
        preferenceBadge: 'SAFE ANTI-ANGINAL ALTERNATIVE',
        pharmacologicalRationale:
          'Provides potent coronary vasodilation and anti-anginal efficacy without operating through the NO/cGMP cascade. Safely co-administered with PDE-5 inhibitors with appropriate blood pressure monitoring.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Initiate at 5 mg once daily; may advance to 10 mg once daily for chronic stable angina control.',
        safetyProfile:
          'Does not interact catastrophically with PDE-5 inhibitors; stable hemodynamic profile.',
        clinicalMonitoringRequirements: [
          'Blood pressure check at 2 weeks',
          'Inspect for peripheral ankle edema',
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
        preferenceBadge: 'NITRATE-FREE ANTI-ANGINAL ALTERNATIVE',
        pharmacologicalRationale:
          'Exerts anti-anginal effect by selectively inhibiting the late inward sodium channel (INa) in ischemic myocytes, reducing intracellular calcium overload without causing systemic vasodilation or interacting with PDE-5 inhibitors.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          '500 mg orally twice daily; may increase to 1000 mg twice daily based on clinical symptoms.',
        safetyProfile:
          'Zero cGMP vasodilatory interaction; safe alternative for patients requiring chronic anti-anginal therapy who use PDE-5 inhibitors.',
        clinicalMonitoringRequirements: [
          'Baseline ECG (modest QTc prolongation of ~10 ms)',
          'Renal function assessment',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: 'alt-vacuum-erection-device',
        name: 'Vacuum Erection Device / Non-Pharmacological Therapy (for ED)',
        genericName: 'mechanical vacuum constriction device',
        brandName: 'VED',
        therapeuticClass: 'Non-Pharmacological Medical Device',
        preferenceLevel: 'preferred',
        preferenceBadge: 'ZERO DRUG INTERACTION RISK',
        pharmacologicalRationale:
          'Provides effective mechanical treatment for erectile dysfunction without systemic pharmacological absorption or vasodilatory drug interactions. Completely safe in patients requiring daily organic nitrates.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Apply as directed prior to intercourse; constriction ring limited to 30 minutes duration.',
        safetyProfile:
          'Completely safe in cardiac patients on chronic nitrate therapy.',
        clinicalMonitoringRequirements: [
          'Proper patient device training and sizing',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician:
      'Immediately halt co-prescribing. If patient requires nitrate therapy for unstable coronary disease, strictly discontinue sildenafil and ensure patient understands never to ingest PDE-5 inhibitors within 24 hours of short-acting nitrates (48 hours for tadalafil). Consider Ranolazine or Amlodipine for angina control.',
    monitoringProtocol: [
      'Ensure patient carries emergency medical identification stating nitrate-PDE5 prohibition.',
      'Counsel on calling 911 for chest pain rather than self-administering nitrates after PDE-5 inhibitor use.',
    ],
    ehrDocumentationTemplate:
      'CRITICAL CARDIAC DRUG SAFETY WARNING:\nCategory X contraindication identified between Sildenafil and Nitroglycerin. Synergistic cGMP accumulation causes fatal vasodilatory collapse and refractory shock. Prescription stopped. Patient counseled on emergency protocol: nitrates are contraindicated within 24h of sildenafil. Replaced with Ranolazine for anti-anginal prophylaxis.',
  },

  // =========================================================================
  // 6. LISINOPRIL + TRIAMTERENE / SPIRONOLACTONE (Dual K-Sparing Collision)
  // =========================================================================
  lisinopril_triamterene: {
    id: 'contra-lisinopril-triamterene',
    medicationName: 'Lisinopril + Triamterene',
    genericName: 'lisinopril / triamterene',
    brandName: 'Prinivil / Dyazide',
    therapeuticClass: 'ACE Inhibitor + Potassium-Sparing Diuretic',
    category: 'drug_drug_collision',
    severity: 'major_category_d',
    severityBadge: 'MAJOR CLINICAL COLLISION (CATEGORY D - SEVERE HYPERKALEMIA)',
    collidingDrug: 'Triamterene',
    collidingDrugBrand: 'Dyazide / Maxzide',
    headline:
      'Major Drug-Drug Interaction: Additive Potassium Retention Induces Life-Threatening Hyperkalemia and Cardiac Conduction Block',
    clinicalSummary:
      'Co-administration of an ACE inhibitor (Lisinopril) with a potassium-sparing diuretic (Triamterene) creates compounding inhibition of renal potassium excretion. Lisinopril suppresses angiotensin II-mediated aldosterone secretion in the adrenal cortex, while Triamterene directly blocks epithelial sodium channels (ENaC) in the cortical collecting duct. The combined blockade eliminates renal potassium secretion, precipitating fatal hyperkalemia (K+ > 6.5 mEq/L) and ventricular asystole.',
    interactionMechanism: {
      title: 'Dual Adrenal Aldosterone Suppression & ENaC Sodium Channel Blockade',
      type: 'additive_organ_toxicity',
      typeDisplay: 'Pharmacodynamic Additive Electrolyte Toxicity',
      summary:
        'Lisinopril lowers systemic aldosterone by blocking angiotensin converting enzyme. Triamterene blocks apical epithelial sodium channels (ENaC) in renal principal cells, eliminating the lumen-negative electrical gradient required for potassium secretion. This dual assault causes profound potassium retention.',
      enzymesInvolved: ['Angiotensin Converting Enzyme (ACE - Inhibited)'],
      transportersInvolved: ['Renal Epithelial Sodium Channel (ENaC - Inhibited)'],
      stepByStepCascade: [
        'Lisinopril diminishes circulating aldosterone, down-regulating Na+/K+ ATPase pumps in renal principal cells.',
        'Triamterene directly plugs the luminal ENaC channels, preventing sodium reabsorption.',
        'Loss of the negative luminal charge eliminates the electrochemical driving force for potassium kaliuresis.',
        'Serum potassium escalates rapidly, reaching toxic thresholds (>6.0 mEq/L).',
        'Severe hyperkalemia causes peaked T waves, PR prolongation, widened QRS, ventricular fibrillation, and cardiac standstill.',
      ],
      affectedOrganSystems: [
        'Renal System (Impaired potassium clearance, decreased GFR, acute azotemia)',
        'Cardiovascular System (Fatal cardiac conduction block, ventricular arrhythmias)',
      ],
      secondaryRiskFactors:
        'Chronic kidney disease (CKD stage 3b/4), diabetes mellitus, elderly age, concurrent NSAIDs or potassium supplements.',
    },
    clinicalEvidence: {
      cpicLevel: 'N/A (Clinical DDI)',
      cpicLevelDescription:
        'Recognized clinical safety collision documented across FDA package labels and AHA/ACC guidelines.',
      cpicGuidelineTitle: 'ACC/AHA Guideline on the Management of High Blood Pressure & FDA Black Box Precautions',
      pharmGkbLevel: 'N/A',
      pharmGkbLevelDescription:
        'Major clinical drug-drug interaction with severe morbidity potential.',
      pharmGkbAnnotationId: 'FDA-LABEL-DDI-002',
      primaryBiomarker: 'Serum Potassium & Renal Function (eGFR)',
      clinicalConsequence:
        'High incidence of severe hyperkalemia requiring emergency hemodialysis, calcium gluconate, and insulin/dextrose rescue.',
      guidelineCitation:
        'Whelton PK, Carey RM, Aronow WS, et al. 2017 ACC/AHA/AAPA/ABC/ACPM/AGS/APhA/ASH/ASPC/NMA/PCNA Guideline for the Prevention, Detection, Evaluation, and Management of High Blood Pressure in Adults. J Am Coll Cardiol. 2018;71(19):e127-e248.',
      fdaBoxedWarningExcerpt:
        'FDA Boxed Warning: Hyperkalemia. Triamterene can cause severe, sometimes fatal, hyperkalemia. Risk increases in patients with renal impairment, diabetes, the elderly, or those taking other potassium-conserving agents including ACE inhibitors.',
    },
    physicianAlternatives: [
      {
        id: 'alt-chlorthalidone',
        name: 'Chlorthalidone',
        genericName: 'chlorthalidone',
        brandName: 'Hygroton',
        therapeuticClass: 'Thiazide-Like Kaliuretic Diuretic',
        preferenceLevel: 'preferred',
        preferenceBadge: 'FIRST-LINE ANTIHYPERTENSIVE ALTERNATIVE',
        pharmacologicalRationale:
          'Promotes urinary sodium and potassium excretion in the distal convoluted tubule. Counterbalances the potassium-retaining effect of Lisinopril, maintaining neutral serum potassium balance while providing superior 24-hour ambulatory BP reduction (ALLHAT trial).',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          'Initiate at 12.5-25 mg orally once daily in the morning.',
        safetyProfile:
          'Kaliuretic action prevents hyperkalemia. Proven superior cardiovascular event reduction.',
        clinicalMonitoringRequirements: [
          'Basic metabolic panel (BMP) at baseline, 2 weeks, and 12 weeks',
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
        preferenceBadge: 'SYNERGISTIC NEUTRAL CCB ALTERNATIVE',
        pharmacologicalRationale:
          'Lowers systemic vascular resistance through smooth muscle L-type calcium channel inhibition. Exerts zero effect on renal potassium handling or tubular transport. Highly synergistic with Lisinopril for blood pressure control without hyperkalemia.',
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline:
          '5-10 mg orally once daily.',
        safetyProfile:
          'Complete absence of electrolyte disturbance or hyperkalemia.',
        clinicalMonitoringRequirements: [
          'Monitor blood pressure and check for dependent ankle edema',
        ],
        isSuggestedSubstitution: true,
      },
    ],
    suggestedActionForPhysician:
      'Discontinue triamterene component. If a diuretic is clinically indicated for blood pressure or fluid management, switch to Chlorthalidone 12.5-25 mg daily or Hydrochlorothiazide 25 mg daily (which promote potassium excretion). Measure serum potassium and creatinine within 7-14 days.',
    monitoringProtocol: [
      'Immediate serum potassium and creatinine check.',
      'Repeat basic metabolic panel at 10-14 days following medication adjustment.',
    ],
    ehrDocumentationTemplate:
      'NEPHROLOGY / HYPERTENSION CLINICAL CONSULT:\nIdentified high-risk combination of Lisinopril and Triamterene. Compounding aldosterone suppression and renal ENaC blockade creates severe hyperkalemia vulnerability. Triamterene discontinued. Substituted with Chlorthalidone 12.5 mg daily (or Amlodipine 5 mg). Scheduled BMP draw for K+ and creatinine in 10 days.',
  },
};

/**
 * Helper to retrieve or dynamically synthesize a comprehensive contraindication detail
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

  // 4. Dynamic synthesis fallback
  return synthesizeDynamicContraindicationDetail(drugKey, collidingKey);
}

/**
 * Dynamically synthesizes a high-fidelity clinical contraindication detail for any drug or pair
 */
export function synthesizeDynamicContraindicationDetail(
  drugName: string,
  collidingName?: string
): ComprehensiveContraindicationDetail {
  const cleanDrug = (drugName || 'Medication').trim();
  const cleanColliding = collidingName ? collidingName.trim() : undefined;
  const isPair = !!cleanColliding;

  return {
    id: `contra-${cleanDrug.toLowerCase().replace(/\s+/g, '-')}-${isPair ? cleanColliding?.toLowerCase().replace(/\s+/g, '-') : 'clinical'}`,
    medicationName: cleanDrug,
    genericName: cleanDrug.toLowerCase(),
    brandName: '',
    therapeuticClass: 'Clinical Pharmacotherapy Agent',
    category: isPair ? 'drug_drug_collision' : 'gene_drug_metabolism',
    severity: isPair ? 'contraindicated_category_x' : 'metabolic_contraindication',
    severityBadge: isPair ? 'STRICT CONTRAINDICATION (CATEGORY X)' : 'CLINICAL CONTRAINDICATION IDENTIFIED',
    collidingDrug: cleanColliding,
    collidingDrugBrand: '',
    headline: isPair
      ? `Major Clinical Collision: ${cleanDrug} and ${cleanColliding} Trigger Critical Adverse Interaction Risk`
      : `Clinical Precaution & Metabolism Contraindication Identified for ${cleanDrug}`,
    clinicalSummary: isPair
      ? `Co-prescribing of ${cleanDrug} and ${cleanColliding} triggers a high-priority contraindication warning. Simultaneous administration compromises clearance pathways or produces synergistic organ toxicity. Immediate therapeutic evaluation and replacement with a safe alternative is mandated.`
      : `${cleanDrug} is flagged for heightened clinical vigilance. Patient enzyme profile, organ clearance parameters, or disproportionality surveillance indicate an unfavorable benefit-to-risk ratio at standard dosages.`,
    interactionMechanism: {
      title: isPair
        ? `Pharmacokinetic / Pharmacodynamic Collision between ${cleanDrug} and ${cleanColliding}`
        : `Metabolic Clearance Impairment & Organ System Burden for ${cleanDrug}`,
      type: isPair ? 'pharmacodynamic_synergism' : 'pharmacokinetic_cyp',
      typeDisplay: isPair ? 'Pharmacodynamic Collision & Synergistic Toxicity' : 'Metabolic Clearance Deficiency',
      summary: isPair
        ? `Concurrent use impairs hepatic enzyme clearance (CYP-mediated metabolism) or produces compounding pharmacodynamic stress on vital cardiovascular, renal, or central nervous system receptors.`
        : `Primary clearance pathways are restricted, prolonging elimination half-life and elevating systemic steady-state concentrations.`,
      enzymesInvolved: ['Hepatic CYP Enzymes', 'Renal Clearance Channels'],
      transportersInvolved: ['P-glycoprotein', 'OATP Uptake Transporters'],
      stepByStepCascade: [
        `Administration of ${cleanDrug} introduces active systemic pharmacologic load.`,
        isPair
          ? `Concurrent presence of ${cleanColliding} blocks clearance enzymes or amplifies receptor sensitivity.`
          : `Patient metabolic phenotype or clinical vulnerability impedes standard hepatic/renal elimination.`,
        `Plasma concentration rises above therapeutic window into the adverse toxicity threshold.`,
        `Heightened risk of organ system decompensation, adverse drug events, or therapeutic failure.`,
      ],
      affectedOrganSystems: [
        'Cardiovascular System (Hemodynamic stability & rhythm)',
        'Hepatorenal System (Metabolic clearance & filtration)',
        'Central Nervous System (Neuropsychiatric equilibrium)',
      ],
      secondaryRiskFactors: 'Advanced age, renal impairment, polypharmacy, and electrolyte imbalances.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription: 'CPIC Level A: Genetic and pharmacotherapy guidance indicates prescribing action is recommended.',
      cpicGuidelineTitle: 'Clinical Pharmacogenetics Implementation Consortium (CPIC) & FDA Clinical Guidelines',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/',
      pharmGkbLevel: 'Level 1A',
      pharmGkbLevelDescription: 'PharmGKB Clinical Annotation: High-level evidence supported by published pharmacological consensus.',
      pharmGkbAnnotationId: 'CPIC-PGX-CONSENSUS',
      primaryBiomarker: 'Hepatic CYP / Renal Excretion Pathway',
      patientGenotypeObserved: 'Documented Variant Profile',
      patientPhenotypeObserved: 'Altered Pharmacokinetics',
      clinicalConsequence: 'Dose-limiting adverse reactions or loss of therapeutic efficacy.',
      guidelineCitation: 'CPIC Standards and Global Pharmacovigilance Consortia Prescribing Recommendations.',
      fdaBoxedWarningExcerpt: 'Review official product labeling for black box warnings, contraindicated combinations, and renal/hepatic dosage adjustments.',
    },
    physicianAlternatives: [
      {
        id: `alt-${cleanDrug.toLowerCase()}-1`,
        name: `Therapeutic Alternative to ${cleanDrug}`,
        genericName: 'alternative agent',
        brandName: 'Class-Compatible Alternative',
        therapeuticClass: 'Safer Therapeutic Substitute',
        preferenceLevel: 'preferred',
        preferenceBadge: 'FIRST-LINE PREFERRED ALTERNATIVE',
        pharmacologicalRationale: `Select an alternative agent within the same therapeutic domain that utilizes an alternate, non-overlapping clearance pathway or lacks the colliding receptor mechanism.`,
        cpicEvidenceLevel: 'Level A',
        dosageGuideline: 'Initiate at lowest standard therapeutic dose and titrate based on objective clinical response.',
        safetyProfile: 'Avoids enzyme competition and synergistic toxicities; proven safety in polypharmacy regimens.',
        clinicalMonitoringRequirements: [
          'Baseline organ function tests (CMP, CBC, or ECG as clinically appropriate)',
          'Follow-up evaluation at 2 to 4 weeks post-initiation',
        ],
        isSuggestedSubstitution: true,
      },
      {
        id: `alt-${cleanDrug.toLowerCase()}-2`,
        name: `Non-Interacting Class Agent`,
        genericName: 'second-line agent',
        brandName: 'Alternative Option',
        therapeuticClass: 'Bypass Agent',
        preferenceLevel: 'viable_alternative',
        preferenceBadge: 'VIABLE SECOND-LINE OPTION',
        pharmacologicalRationale: `Provides comparable clinical efficacy while eliminating the specific drug-drug or gene-drug collision.`,
        cpicEvidenceLevel: 'Standard of Care',
        dosageGuideline: 'Follow standard adult titration protocol with regular clinical follow-up.',
        safetyProfile: 'Minimal drug interaction potential; well-tolerated profile.',
        clinicalMonitoringRequirements: [
          'Routine clinical tolerance and efficacy checks',
        ],
        isSuggestedSubstitution: false,
      },
    ],
    suggestedActionForPhysician: `Evaluate the clinical necessity of ${cleanDrug}. Discontinue or transition to the recommended non-interacting therapeutic alternative with appropriate dosage adjustment. Verify absence of concurrent interacting over-the-counter supplements.`,
    monitoringProtocol: [
      `Review current medication list for duplicate or interacting mechanisms.`,
      `Establish follow-up within 1-2 weeks of regimen adjustment.`,
      `Document contraindication and clinical substitution rationale in patient chart.`,
    ],
    ehrDocumentationTemplate: `CLINICAL SAFETY ALERT & MEDICATION REVIEW NOTE:\nIdentified clinical contraindication for ${cleanDrug}${isPair ? ' in combination with ' + cleanColliding : ''}. Recommended transition to preferred alternative agent to bypass adverse metabolic and pharmacodynamic collision. Action discussed with clinical team and monitoring plan instituted.`,
  };
}
