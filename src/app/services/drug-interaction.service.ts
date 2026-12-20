import { Injectable, signal, computed, inject } from '@angular/core';
import {
  InteractionSeverity,
  DrugInteractionRule,
  DetectedPairwiseInteraction,
  CumulativeOrganSystemBurden,
  MultiDrugScreeningReport,
  PanPharmacopeiaDrugSummary,
} from '../models/drug-interaction.models';
import {
  PAN_PHARMACOPEIA_DRUGS,
  CLINICAL_DRUG_INTERACTION_RULES,
  QT_PROLONGING_DRUGS,
  CNS_DEPRESSANT_DRUGS,
  HYPERKALEMIA_DRUGS,
  BLEEDING_RISK_DRUGS,
  SEROTONERGIC_DRUGS,
} from '../utils/drug-interaction-database';
import { PharmacogenomicsAdvisor } from './pharmacogenomics.service';
import { normalizeDrugGenericKey } from '../utils/clinical-pgx-rules';

@Injectable({
  providedIn: 'root',
})
export class DrugInteractionService {
  private readonly pgx = inject(PharmacogenomicsAdvisor);

  // Active list of medications in the screener
  readonly activeScreeningMedications = signal<string[]>([]);

  // Catalog of pan-pharmacopeia drugs
  readonly drugCatalog = signal<Record<string, PanPharmacopeiaDrugSummary>>(PAN_PHARMACOPEIA_DRUGS);

  // Search filter for drug catalog
  readonly catalogSearchTerm = signal<string>('');
  readonly catalogClassFilter = signal<string>('all');

  // Filtered catalog list
  readonly filteredCatalogDrugs = computed(() => {
    const term = this.catalogSearchTerm().trim().toLowerCase();
    const classFilter = this.catalogClassFilter();
    const all = Object.values(this.drugCatalog());

    return all.filter((drug) => {
      const matchesClass = classFilter === 'all' || drug.therapeuticClass === classFilter;
      const matchesTerm =
        !term ||
        drug.name.toLowerCase().includes(term) ||
        drug.genericName.toLowerCase().includes(term) ||
        drug.brandNames.some((b) => b.toLowerCase().includes(term)) ||
        drug.classDisplayName.toLowerCase().includes(term);
      return matchesClass && matchesTerm;
    });
  });

  // Comprehensive Pairwise & Multi-Drug Screening Report
  readonly screeningReport = computed<MultiDrugScreeningReport>(() => {
    const rawMeds = this.activeScreeningMedications();
    // Normalize and decompose combination products
    const normalizedList: { original: string; normalized: string; displayName: string; therapeuticClass: string }[] = [];

    for (const raw of rawMeds) {
      const key = raw.toLowerCase().trim();
      const canonicalKey = normalizeDrugGenericKey(raw);
      if (key === 'triamterene_hydrochlorothiazide' || key === 'dyazide' || key === 'maxzide') {
        normalizedList.push({
          original: raw,
          normalized: 'triamterene',
          displayName: 'Triamterene',
          therapeuticClass: 'cardiovascular',
        });
        normalizedList.push({
          original: raw,
          normalized: 'hydrochlorothiazide',
          displayName: 'Hydrochlorothiazide',
          therapeuticClass: 'cardiovascular',
        });
      } else {
        const drugInfo = this.findDrugInfo(canonicalKey) || this.findDrugInfo(key);
        normalizedList.push({
          original: raw,
          normalized: drugInfo ? drugInfo.genericName : canonicalKey || key,
          displayName: drugInfo ? drugInfo.name : raw,
          therapeuticClass: drugInfo ? drugInfo.therapeuticClass : 'general',
        });
      }
    }

    // Pairwise Evaluation
    const detectedInteractions: DetectedPairwiseInteraction[] = [];
    let totalPairsEvaluated = 0;

    for (let i = 0; i < normalizedList.length; i++) {
      for (let j = i + 1; j < normalizedList.length; j++) {
        totalPairsEvaluated++;
        const drugA = normalizedList[i].normalized;
        const drugB = normalizedList[j].normalized;

        const matchedRule = this.findInteractionRule(drugA, drugB);
        if (matchedRule) {
          const ruleWithClassification: DrugInteractionRule = {
            ...matchedRule,
            clinicalClassification:
              matchedRule.clinicalClassification ??
              (matchedRule.severity === 'contraindicated'
                ? 'contraindication'
                : matchedRule.severity === 'major'
                  ? 'warning_precaution'
                  : 'monitoring_advised'),
          };
          detectedInteractions.push({
            drugA,
            drugB,
            drugADisplay: normalizedList[i].displayName,
            drugBDisplay: normalizedList[j].displayName,
            rule: ruleWithClassification,
            timestamp: new Date().toISOString(),
          });
        }
      }
    }

    // Sort interactions by severity: contraindicated -> major -> moderate -> minor
    const severityOrder: Record<InteractionSeverity, number> = {
      contraindicated: 0,
      major: 1,
      moderate: 2,
      minor: 3,
    };
    detectedInteractions.sort((a, b) => severityOrder[a.rule.severity] - severityOrder[b.rule.severity]);

    const contraindicatedPairsCount = detectedInteractions.filter((d) => d.rule.severity === 'contraindicated').length;
    const majorPairsCount = detectedInteractions.filter((d) => d.rule.severity === 'major').length;
    const moderatePairsCount = detectedInteractions.filter((d) => d.rule.severity === 'moderate').length;

    // Cumulative Organ System Burden Analysis
    const activeGenericNames = normalizedList.map((m) => m.normalized);
    const cumulativeBurdens: CumulativeOrganSystemBurden[] = [];

    // 1. Cumulative QTc Prolongation Burden
    const qtActive = activeGenericNames.filter((g) => QT_PROLONGING_DRUGS.includes(g));
    if (qtActive.length >= 2) {
      cumulativeBurdens.push({
        organSystem: 'Cardiovascular & Electrophysiology',
        riskName: 'Cumulative QTc Prolongation & Torsades de Pointes Hazard',
        severity: qtActive.length >= 3 ? 'critical' : 'high',
        contributingDrugs: qtActive.map((g) => this.capitalize(g)),
        description: `Patient regimen includes ${qtActive.length} concurrent QTc-prolonging agents (${qtActive.join(', ')}). Multiple hERG-blocking agents synergistically amplify ventricular repolarization delay and risk of polymorphic ventricular tachycardia.`,
        recommendation:
          'Perform baseline 12-lead ECG to measure QTc interval. Maintain serum potassium >4.0 mEq/L and magnesium >2.0 mg/dL. Reevaluate necessity of multiple QTc-prolonging medications.',
      });
    }

    // 2. Cumulative CNS & Respiratory Depression
    const cnsActive = activeGenericNames.filter((g) => CNS_DEPRESSANT_DRUGS.includes(g));
    if (cnsActive.length >= 2) {
      cumulativeBurdens.push({
        organSystem: 'Neurologic & Respiratory',
        riskName: 'Cumulative CNS Depression & Respiratory Failure Hazard',
        severity: cnsActive.includes('tramadol') && cnsActive.includes('alprazolam') ? 'critical' : 'high',
        contributingDrugs: cnsActive.map((g) => this.capitalize(g)),
        description: `Regimen contains ${cnsActive.length} central nervous system depressants (${cnsActive.join(', ')}). Additive sedation blunts hypercapnic respiratory drive and increases overdose susceptibility.`,
        recommendation:
          'FDA Boxed Warning: Co-prescribing opioids, benzodiazepines, or gabapentinoids requires close monitoring. Ensure naloxone co-prescription if opioids are present.',
      });
    }

    // 3. Cumulative Hyperkalemia Burden
    const kActive = activeGenericNames.filter((g) => HYPERKALEMIA_DRUGS.includes(g));
    if (kActive.length >= 2) {
      cumulativeBurdens.push({
        organSystem: 'Renal & Electrolytes',
        riskName: 'Cumulative Hyperkalemia Hazard (>5.5 mEq/L)',
        severity: kActive.includes('spironolactone') && kActive.includes('triamterene') ? 'critical' : 'high',
        contributingDrugs: kActive.map((g) => this.capitalize(g)),
        description: `Regimen includes ${kActive.length} potassium-sparing or aldosterone-inhibiting agents (${kActive.join(', ')}). Distal tubular potassium excretion is impaired.`,
        recommendation:
          'Monitor serum potassium and creatinine within 1-2 weeks of initiation. Instruct patient to avoid salt substitutes containing potassium chloride.',
      });
    }

    // 4. Cumulative Bleeding Diathesis
    const bleedActive = activeGenericNames.filter((g) => BLEEDING_RISK_DRUGS.includes(g));
    if (bleedActive.length >= 2) {
      cumulativeBurdens.push({
        organSystem: 'Hematologic & Gastrointestinal',
        riskName: 'Cumulative Coagulopathy & Gastrointestinal Bleeding Risk',
        severity: (bleedActive.includes('warfarin') || bleedActive.includes('apixaban')) && (bleedActive.includes('ibuprofen') || bleedActive.includes('aspirin')) ? 'critical' : 'high',
        contributingDrugs: bleedActive.map((g) => this.capitalize(g)),
        description: `Regimen combines ${bleedActive.length} agents that impair secondary coagulation, platelet aggregation, or mucosal defense (${bleedActive.join(', ')}).`,
        recommendation:
          'Assess necessity of concurrent antiplatelets/NSAIDs with anticoagulants. Consider co-prescribing gastroprotection (PPI). Counsel patient on melena, hematochezia, and bruising signs.',
      });
    }

    // 5. Triple Whammy Acute Kidney Injury
    const hasDiuretic = activeGenericNames.some((g) => g.includes('thiazide') || g.includes('furosemide') || g.includes('triamterene') || g.includes('spironolactone'));
    const hasRaas = activeGenericNames.some((g) => g.includes('lisinopril') || g.includes('losartan') || g.includes('enalapril'));
    const hasNsaid = activeGenericNames.some((g) => g.includes('ibuprofen') || g.includes('naproxen') || g.includes('celecoxib'));

    if (hasDiuretic && hasRaas && hasNsaid) {
      cumulativeBurdens.push({
        organSystem: 'Renal Hemodynamics',
        riskName: 'Nephrotoxic "Triple Whammy" Hemodynamic Collapse',
        severity: 'critical',
        contributingDrugs: ['Diuretic', 'ACEi/ARB', 'NSAID'],
        description:
          'Classic nephrology collision: volume depletion from diuretic + afferent arteriolar constriction from NSAID + efferent arteriolar dilation from ACEi/ARB severely compromises glomerular capillary hydrostatic pressure.',
        recommendation:
          'Discontinue NSAID immediately. Substitute acetaminophen or non-systemic topical therapy. Check serum creatinine and electrolytes.',
      });
    }

    // 6. Cumulative Serotonergic Burden
    const seroActive = activeGenericNames.filter((g) => SEROTONERGIC_DRUGS.includes(g));
    if (seroActive.length >= 2) {
      cumulativeBurdens.push({
        organSystem: 'Central Nervous System (5-HT)',
        riskName: 'Cumulative Serotonergic Burden & Serotonin Toxicity Hazard',
        severity: seroActive.includes('tramadol') || seroActive.length >= 3 ? 'critical' : 'high',
        contributingDrugs: seroActive.map((g) => this.capitalize(g)),
        description: `Regimen includes ${seroActive.length} concurrent serotonergic agents (${seroActive.join(', ')}). Multiple mechanisms elevating intrasynaptic 5-HT levels precipitate neuromuscular hyperactivity and autonomic instability.`,
        recommendation:
          'Monitor for Hunter Criteria signs: clonus, tremor, hyperreflexia, diaphoresis, and pyrexia. Reevaluate dual serotonergic prescribing.',
      });
    }

    // Overall Regimen Status: reserve CRITICAL_CONTRAINDICATION_DETECTED strictly for true contraindicated pairs
    let overallRegimenSafetyStatus: MultiDrugScreeningReport['overallRegimenSafetyStatus'] = 'FAVORABLE_COMPATIBILITY';
    if (contraindicatedPairsCount > 0) {
      overallRegimenSafetyStatus = 'CRITICAL_CONTRAINDICATION_DETECTED';
    } else if (majorPairsCount > 0 || cumulativeBurdens.some((b) => b.severity === 'critical' || b.severity === 'high')) {
      overallRegimenSafetyStatus = 'MAJOR_INTERACTIONS_REQUIRE_ATTENTION';
    } else if (moderatePairsCount > 0) {
      overallRegimenSafetyStatus = 'MODERATE_INTERACTIONS_MONITOR';
    }

    return {
      evaluatedMedications: normalizedList.map((m) => ({
        name: m.original,
        genericName: m.normalized,
        therapeuticClass: m.therapeuticClass,
      })),
      totalPairsEvaluated,
      contraindicatedPairsCount,
      majorPairsCount,
      moderatePairsCount,
      overallRegimenSafetyStatus,
      detectedInteractions,
      cumulativeBurdens,
      generatedAt: new Date().toISOString(),
      clinicalGovernanceNotice:
        'This extensive drug-drug contraindication screen evaluates pharmacokinetic enzyme/transporter collisions, pharmacodynamic toxicities, and FDA Boxed Warnings. All flagged collisions should be discussed with the prescribing physician or pharmacist before adjusting any medication regimen.',
    };
  });

  constructor() {
    this.syncFromPatientMedications();
  }

  syncFromPatientMedications() {
    const patientMeds = this.pgx.currentMedications();
    if (patientMeds && patientMeds.length > 0) {
      const mapped: string[] = patientMeds.map((m: { name?: string; genericName?: string }) => {
        const name = (m.name || '').toLowerCase().trim();
        const gen = (m.genericName || '').toLowerCase().trim();
        if (name.includes('dyazide') || name.includes('triamterene') || gen.includes('triamterene')) {
          return 'triamterene_hydrochlorothiazide';
        }
        return normalizeDrugGenericKey(m.name || '', m.genericName) || gen || name;
      });
      const unique: string[] = Array.from(new Set(mapped)).filter((s): s is string => Boolean(s));
      this.activeScreeningMedications.set(unique);
    }
  }

  addMedicationToScreen(drugIdOrName: string) {
    const key = drugIdOrName.toLowerCase().trim();
    const current = this.activeScreeningMedications();
    if (!current.includes(key)) {
      this.activeScreeningMedications.set([...current, key]);
    }
  }

  removeMedicationFromScreen(drugIdOrName: string) {
    const key = drugIdOrName.toLowerCase().trim();
    this.activeScreeningMedications.set(this.activeScreeningMedications().filter((m) => m !== key));
  }

  clearAllMedications() {
    this.activeScreeningMedications.set([]);
  }

  loadSampleHighRiskRegimen() {
    // Demonstrates Category X Nitrates + Sildenafil and Warfarin + NSAID collision
    this.activeScreeningMedications.set([
      'nitroglycerin',
      'sildenafil',
      'warfarin',
      'ibuprofen',
      'lisinopril',
      'spironolactone',
    ]);
  }

  loadCardiovascularRegimen() {
    this.activeScreeningMedications.set([
      'lisinopril',
      'metoprolol',
      'atorvastatin',
      'aspirin',
      'clopidogrel',
      'omeprazole',
    ]);
  }

  findDrugInfo(term: string): PanPharmacopeiaDrugSummary | undefined {
    const lower = term.toLowerCase().trim();
    const canonical = normalizeDrugGenericKey(term);
    if (PAN_PHARMACOPEIA_DRUGS[canonical]) return PAN_PHARMACOPEIA_DRUGS[canonical];
    if (PAN_PHARMACOPEIA_DRUGS[lower]) return PAN_PHARMACOPEIA_DRUGS[lower];
    return Object.values(PAN_PHARMACOPEIA_DRUGS).find(
      (d) =>
        d.name.toLowerCase() === lower ||
        d.genericName.toLowerCase() === lower ||
        d.genericName.toLowerCase() === canonical ||
        d.brandNames.some((b) => b.toLowerCase() === lower)
    );
  }

  findInteractionRule(drugA: string, drugB: string): DrugInteractionRule | undefined {
    const a = normalizeDrugGenericKey(drugA) || drugA.toLowerCase().trim();
    const b = normalizeDrugGenericKey(drugB) || drugB.toLowerCase().trim();
    const isNsaid = (d: string) =>
      d.includes('ibuprofen') ||
      d.includes('naproxen') ||
      d.includes('meloxicam') ||
      d.includes('ketorolac') ||
      d.includes('celecoxib') ||
      d.includes('diclofenac') ||
      d.includes('indomethacin');

    return CLINICAL_DRUG_INTERACTION_RULES.find((rule) => {
      const matchExact =
        (rule.drug1 === a && rule.drug2 === b) ||
        (rule.drug1 === b && rule.drug2 === a);
      if (matchExact) return true;

      // Group / Class Matches
      const matchNitratePde5 =
        (a.includes('nitroglycerin') || a.includes('isosorbide') || a.includes('nitrate')) &&
        (b.includes('sildenafil') || b.includes('tadalafil') || b.includes('vardenafil'));
      const matchPde5Nitrate =
        (b.includes('nitroglycerin') || b.includes('isosorbide') || b.includes('nitrate')) &&
        (a.includes('sildenafil') || a.includes('tadalafil') || a.includes('vardenafil'));
      if (rule.id.includes('nitrate_pde5') && (matchNitratePde5 || matchPde5Nitrate)) return true;

      const matchWarfarinNsaid =
        (a.includes('warfarin') && isNsaid(b)) ||
        (b.includes('warfarin') && isNsaid(a));
      if (rule.id === 'ddi_warfarin_nsaid_ibuprofen' && matchWarfarinNsaid) return true;

      const matchClopidogrelWarfarin =
        (a.includes('clopidogrel') && b.includes('warfarin')) ||
        (b.includes('clopidogrel') && a.includes('warfarin'));
      if (rule.id === 'ddi_clopidogrel_warfarin' && matchClopidogrelWarfarin) return true;

      const matchClopidogrelNsaid =
        (a.includes('clopidogrel') && isNsaid(b)) ||
        (b.includes('clopidogrel') && isNsaid(a));
      if (rule.id === 'ddi_clopidogrel_nsaid' && matchClopidogrelNsaid) return true;

      const matchClopidogrelPpi =
        (a.includes('clopidogrel') && (b.includes('omeprazole') || b.includes('esomeprazole'))) ||
        (b.includes('clopidogrel') && (a.includes('omeprazole') || a.includes('esomeprazole')));
      if (rule.id === 'ddi_clopidogrel_omeprazole' && matchClopidogrelPpi) return true;

      const matchSimvastatinClarithro =
        ((a.includes('simvastatin') || a.includes('lovastatin')) && (b.includes('clarithromycin') || b.includes('erythromycin') || b.includes('ketoconazole'))) ||
        ((b.includes('simvastatin') || b.includes('lovastatin')) && (a.includes('clarithromycin') || a.includes('erythromycin') || a.includes('ketoconazole')));
      if (rule.id === 'ddi_simvastatin_clarithromycin' && matchSimvastatinClarithro) return true;

      const matchMethotrexateNsaid =
        (a.includes('methotrexate') && (isNsaid(b) || b.includes('aspirin'))) ||
        (b.includes('methotrexate') && (isNsaid(a) || a.includes('aspirin')));
      if (rule.id === 'ddi_methotrexate_nsaid_ibuprofen' && matchMethotrexateNsaid) return true;

      const matchDigoxinAmiodarone =
        (a.includes('digoxin') && (b.includes('amiodarone') || b.includes('verapamil') || b.includes('clarithromycin'))) ||
        (b.includes('digoxin') && (a.includes('amiodarone') || a.includes('verapamil') || a.includes('clarithromycin')));
      if (rule.id === 'ddi_digoxin_amiodarone' && matchDigoxinAmiodarone) return true;

      const matchLithiumNsaid =
        (a.includes('lithium') && isNsaid(b)) ||
        (b.includes('lithium') && isNsaid(a));
      if (rule.id === 'ddi_lithium_nsaid_ibuprofen' && matchLithiumNsaid) return true;

      const matchLithiumDiuretic =
        (a.includes('lithium') && (b.includes('hydrochlorothiazide') || b.includes('chlorthalidone') || b.includes('indapamide'))) ||
        (b.includes('lithium') && (a.includes('hydrochlorothiazide') || a.includes('chlorthalidone') || a.includes('indapamide')));
      if (rule.id === 'ddi_lithium_hctz' && matchLithiumDiuretic) return true;

      const matchOpioidBenzo =
        ((a.includes('tramadol') || a.includes('codeine') || a.includes('oxycodone') || a.includes('hydrocodone') || a.includes('morphine')) &&
          (b.includes('alprazolam') || b.includes('clonazepam') || b.includes('diazepam') || b.includes('lorazepam'))) ||
        ((b.includes('tramadol') || b.includes('codeine') || b.includes('oxycodone') || b.includes('hydrocodone') || b.includes('morphine')) &&
          (a.includes('alprazolam') || a.includes('clonazepam') || a.includes('diazepam') || a.includes('lorazepam')));
      if (rule.id === 'ddi_opioid_benzodiazepine' && matchOpioidBenzo) return true;

      return false;
    });
  }

  syncWithPatientMedications(medications: string[]) {
    if (!medications || medications.length === 0) {
      this.activeScreeningMedications.set([]);
      return;
    }
    const cleanList = Array.from(
      new Set(
        medications
          .map((m) => normalizeDrugGenericKey(m) || m.toLowerCase().trim())
          .filter((m) => m.length > 0)
      )
    );
    this.activeScreeningMedications.set(cleanList);
  }

  evaluateMedicationList(medications: string[]): MultiDrugScreeningReport {
    this.syncWithPatientMedications(medications);
    return this.screeningReport();
  }

  private capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
