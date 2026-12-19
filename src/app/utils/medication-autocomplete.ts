import { PAN_PHARMACOPEIA_DRUGS } from './drug-interaction-database';

export interface AutocompleteDrugRecord {
  id: string;
  name: string;
  displayName: string;
  genericName: string;
  brandName: string;
  brandNames: string[];
  therapeuticClass: string;
  classDisplayName: string;
  cypEnzymesInvolved: string[];
  commonIndications: string[];
  source: 'catalog' | 'openfda';
}

interface CuratedDrugSeed {
  genericName: string;
  brandNames: string[];
  classDisplayName: string;
  therapeuticClass?: string;
  cypEnzymesInvolved?: string[];
  commonIndications?: string[];
}

/**
 * Broad curated catalog of widely prescribed and OTC medications (brand + generic)
 * supplementing PAN_PHARMACOPEIA_DRUGS so autocomplete works immediately even for
 * high-volume medications outside the core 42-drug DDI catalog.
 */
const SUPPLEMENTAL_COMMON_DRUGS: CuratedDrugSeed[] = [
  { genericName: 'Venlafaxine', brandNames: ['Effexor', 'Effexor XR'], classDisplayName: 'SNRI Antidepressant', cypEnzymesInvolved: ['CYP2D6', 'CYP3A4'] },
  { genericName: 'Desvenlafaxine', brandNames: ['Pristiq'], classDisplayName: 'SNRI Antidepressant', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Duloxetine', brandNames: ['Cymbalta'], classDisplayName: 'SNRI Antidepressant', cypEnzymesInvolved: ['CYP1A2', 'CYP2D6'] },
  { genericName: 'Sertraline', brandNames: ['Zoloft'], classDisplayName: 'SSRI Antidepressant', cypEnzymesInvolved: ['CYP2C19', 'CYP2B6'] },
  { genericName: 'Paroxetine', brandNames: ['Paxil', 'Brisdelle'], classDisplayName: 'SSRI Antidepressant', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Fluvoxamine', brandNames: ['Luvox'], classDisplayName: 'SSRI Antidepressant', cypEnzymesInvolved: ['CYP1A2', 'CYP2D6'] },
  { genericName: 'Mirtazapine', brandNames: ['Remeron'], classDisplayName: 'Atypical Antidepressant', cypEnzymesInvolved: ['CYP2D6', 'CYP3A4', 'CYP1A2'] },
  { genericName: 'Trazodone', brandNames: ['Desyrel', 'Oleptro'], classDisplayName: 'Serotonin Modulator / Sleep Aid', cypEnzymesInvolved: ['CYP3A4', 'CYP2D6'] },
  { genericName: 'Amitriptyline', brandNames: ['Elavil'], classDisplayName: 'Tricyclic Antidepressant', cypEnzymesInvolved: ['CYP2C19', 'CYP2D6'] },
  { genericName: 'Nortriptyline', brandNames: ['Pamelor'], classDisplayName: 'Tricyclic Antidepressant', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Vortioxetine', brandNames: ['Trintellix'], classDisplayName: 'Serotonin Modulator', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Vilazodone', brandNames: ['Viibryd'], classDisplayName: 'Serotonin Modulator', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Varenicline', brandNames: ['Chantix'], classDisplayName: 'Smoking Cessation Aid' },
  { genericName: 'Zolpidem', brandNames: ['Ambien', 'Ambien CR'], classDisplayName: 'Sedative-Hypnotic', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Eszopiclone', brandNames: ['Lunesta'], classDisplayName: 'Sedative-Hypnotic', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Lorazepam', brandNames: ['Ativan'], classDisplayName: 'Benzodiazepine' },
  { genericName: 'Clonazepam', brandNames: ['Klonopin'], classDisplayName: 'Benzodiazepine', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Diazepam', brandNames: ['Valium'], classDisplayName: 'Benzodiazepine', cypEnzymesInvolved: ['CYP2C19', 'CYP3A4'] },
  { genericName: 'Triazolam', brandNames: ['Halcion'], classDisplayName: 'Benzodiazepine', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Buspirone', brandNames: ['BuSpar'], classDisplayName: 'Anxiolytic', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Hydroxyzine', brandNames: ['Vistaril', 'Atarax'], classDisplayName: 'Antihistamine / Anxiolytic' },
  { genericName: 'Amphetamine / Dextroamphetamine', brandNames: ['Adderall', 'Adderall XR'], classDisplayName: 'CNS Stimulant (ADHD)', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Lisdexamfetamine', brandNames: ['Vyvanse'], classDisplayName: 'CNS Stimulant (ADHD)' },
  { genericName: 'Methylphenidate', brandNames: ['Ritalin', 'Concerta', 'Focalin'], classDisplayName: 'CNS Stimulant (ADHD)' },
  { genericName: 'Atomoxetine', brandNames: ['Strattera'], classDisplayName: 'Non-Stimulant ADHD Medication', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Aripiprazole', brandNames: ['Abilify'], classDisplayName: 'Atypical Antipsychotic', cypEnzymesInvolved: ['CYP2D6', 'CYP3A4'] },
  { genericName: 'Quetiapine', brandNames: ['Seroquel'], classDisplayName: 'Atypical Antipsychotic', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Risperidone', brandNames: ['Risperdal'], classDisplayName: 'Atypical Antipsychotic', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Olanzapine', brandNames: ['Zyprexa'], classDisplayName: 'Atypical Antipsychotic', cypEnzymesInvolved: ['CYP1A2'] },
  { genericName: 'Ziprasidone', brandNames: ['Geodon'], classDisplayName: 'Atypical Antipsychotic' },
  { genericName: 'Lamotrigine', brandNames: ['Lamictal'], classDisplayName: 'Mood Stabilizer / Anticonvulsant' },
  { genericName: 'Valproic Acid', brandNames: ['Depakote', 'Depakene'], classDisplayName: 'Mood Stabilizer / Anticonvulsant' },
  { genericName: 'Levetiracetam', brandNames: ['Keppra'], classDisplayName: 'Anticonvulsant' },
  { genericName: 'Topiramate', brandNames: ['Topamax'], classDisplayName: 'Anticonvulsant / Migraine Prevention' },
  { genericName: 'Pregabalin', brandNames: ['Lyrica'], classDisplayName: 'Neuropathic Pain / Anticonvulsant' },
  { genericName: 'Oxcarbazepine', brandNames: ['Trileptal'], classDisplayName: 'Anticonvulsant' },
  { genericName: 'Phenytoin', brandNames: ['Dilantin'], classDisplayName: 'Anticonvulsant', cypEnzymesInvolved: ['CYP2C9', 'CYP2C19'] },
  { genericName: 'Montelukast', brandNames: ['Singulair'], classDisplayName: 'Leukotriene Receptor Antagonist (Asthma / Allergy)' },
  { genericName: 'Albuterol', brandNames: ['ProAir', 'Ventolin', 'Proventil'], classDisplayName: 'Bronchodilator Inhaler' },
  { genericName: 'Fluticasone', brandNames: ['Flonase', 'Flovent'], classDisplayName: 'Corticosteroid Nasal / Inhaler' },
  { genericName: 'Cetirizine', brandNames: ['Zyrtec'], classDisplayName: 'Antihistamine (OTC)' },
  { genericName: 'Loratadine', brandNames: ['Claritin'], classDisplayName: 'Antihistamine (OTC)' },
  { genericName: 'Fexofenadine', brandNames: ['Allegra'], classDisplayName: 'Antihistamine (OTC)' },
  { genericName: 'Diphenhydramine', brandNames: ['Benadryl'], classDisplayName: 'First-Generation Antihistamine (OTC)' },
  { genericName: 'Acetaminophen', brandNames: ['Tylenol'], classDisplayName: 'Analgesic / Antipyretic (OTC)' },
  { genericName: 'Naproxen', brandNames: ['Aleve', 'Naprosyn'], classDisplayName: 'NSAID Pain Reliever' },
  { genericName: 'Meloxicam', brandNames: ['Mobic'], classDisplayName: 'NSAID Anti-Inflammatory', cypEnzymesInvolved: ['CYP2C9'] },
  { genericName: 'Celecoxib', brandNames: ['Celebrex'], classDisplayName: 'COX-2 Inhibitor NSAID', cypEnzymesInvolved: ['CYP2C9'] },
  { genericName: 'Oxycodone', brandNames: ['OxyContin', 'Roxicodone', 'Percocet'], classDisplayName: 'Opioid Analgesic', cypEnzymesInvolved: ['CYP3A4', 'CYP2D6'] },
  { genericName: 'Hydrocodone', brandNames: ['Vicodin', 'Norco', 'Lortab'], classDisplayName: 'Opioid Analgesic', cypEnzymesInvolved: ['CYP2D6', 'CYP3A4'] },
  { genericName: 'Codeine', brandNames: ['Tylenol #3'], classDisplayName: 'Opioid Analgesic', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Cyclobenzaprine', brandNames: ['Flexeril', 'Amrix'], classDisplayName: 'Muscle Relaxant' },
  { genericName: 'Pantoprazole', brandNames: ['Protonix'], classDisplayName: 'Proton Pump Inhibitor (GERD)', cypEnzymesInvolved: ['CYP2C19'] },
  { genericName: 'Esomeprazole', brandNames: ['Nexium'], classDisplayName: 'Proton Pump Inhibitor (GERD)', cypEnzymesInvolved: ['CYP2C19'] },
  { genericName: 'Lansoprazole', brandNames: ['Prevacid'], classDisplayName: 'Proton Pump Inhibitor (GERD)', cypEnzymesInvolved: ['CYP2C19'] },
  { genericName: 'Famotidine', brandNames: ['Pepcid'], classDisplayName: 'H2 Blocker (Acid Reducer)' },
  { genericName: 'Rosuvastatin', brandNames: ['Crestor'], classDisplayName: 'Statin (Cholesterol)' },
  { genericName: 'Pravastatin', brandNames: ['Pravachol'], classDisplayName: 'Statin (Cholesterol)' },
  { genericName: 'Ezetimibe', brandNames: ['Zetia'], classDisplayName: 'Cholesterol Absorption Inhibitor' },
  { genericName: 'Propranolol', brandNames: ['Inderal'], classDisplayName: 'Beta-Blocker', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Carvedilol', brandNames: ['Coreg'], classDisplayName: 'Beta-Blocker', cypEnzymesInvolved: ['CYP2D6'] },
  { genericName: 'Atenolol', brandNames: ['Tenormin'], classDisplayName: 'Beta-Blocker' },
  { genericName: 'Valsartan', brandNames: ['Diovan'], classDisplayName: 'Angiotensin II Receptor Blocker (ARB)' },
  { genericName: 'Diltiazem', brandNames: ['Cardizem'], classDisplayName: 'Calcium Channel Blocker', cypEnzymesInvolved: ['CYP3A4'] },
  { genericName: 'Tirzepatide', brandNames: ['Mounjaro', 'Zepbound'], classDisplayName: 'GIP / GLP-1 Receptor Agonist' },
  { genericName: 'Empagliflozin', brandNames: ['Jardiance'], classDisplayName: 'SGLT2 Inhibitor (Diabetes / Heart Failure)' },
  { genericName: 'Insulin Glargine', brandNames: ['Lantus', 'Basaglar', 'Toujeo'], classDisplayName: 'Long-Acting Insulin' },
  { genericName: 'Azithromycin', brandNames: ['Z-Pak', 'Zithromax'], classDisplayName: 'Macrolide Antibiotic' },
  { genericName: 'Doxycycline', brandNames: ['Vibramycin', 'Doryx'], classDisplayName: 'Tetracycline Antibiotic' },
  { genericName: 'Cephalexin', brandNames: ['Keflex'], classDisplayName: 'Cephalosporin Antibiotic' },
  { genericName: 'Sulfamethoxazole / Trimethoprim', brandNames: ['Bactrim', 'Septra'], classDisplayName: 'Antibiotic Combination' },
  { genericName: 'Allopurinol', brandNames: ['Zyloprim'], classDisplayName: 'Gout Prevention Medication' },
  { genericName: 'Tamsulosin', brandNames: ['Flomax'], classDisplayName: 'Alpha-Blocker (BPH)', cypEnzymesInvolved: ['CYP3A4', 'CYP2D6'] },
  { genericName: 'Finasteride', brandNames: ['Proscar', 'Propecia'], classDisplayName: '5-Alpha Reductase Inhibitor' },
  { genericName: 'Sumatriptan', brandNames: ['Imitrex'], classDisplayName: 'Triptan (Migraine Relief)' },
  { genericName: 'Isotretinoin', brandNames: ['Accutane', 'Absorica'], classDisplayName: 'Oral Retinoid (Acne)' },
  { genericName: 'Pramipexole', brandNames: ['Mirapex'], classDisplayName: 'Dopamine Agonist' },
  { genericName: 'Ropinirole', brandNames: ['Requip'], classDisplayName: 'Dopamine Agonist', cypEnzymesInvolved: ['CYP1A2'] },
  { genericName: 'Tacrolimus', brandNames: ['Prograf'], classDisplayName: 'Immunosuppressant', cypEnzymesInvolved: ['CYP3A5', 'CYP3A4'] },
  { genericName: 'Azathioprine', brandNames: ['Imuran'], classDisplayName: 'Immunosuppressant' },
  { genericName: 'Capecitabine', brandNames: ['Xeloda'], classDisplayName: 'Oncology (Fluoropyrimidine)' },
];

let cachedLocalIndex: AutocompleteDrugRecord[] | null = null;

function cleanPrimaryName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

export function buildLocalAutocompleteIndex(): AutocompleteDrugRecord[] {
  if (cachedLocalIndex) return cachedLocalIndex;

  const byGenericKey = new Map<string, AutocompleteDrugRecord>();

  // 1. Core PAN_PHARMACOPEIA_DRUGS (full clinical DDI + PGx rule set)
  for (const drug of Object.values(PAN_PHARMACOPEIA_DRUGS)) {
    const key = drug.genericName.toLowerCase().trim();
    const primaryBrand = drug.brandNames[0] || '';
    const baseName = cleanPrimaryName(drug.name) || drug.genericName;
    const displayName = primaryBrand && primaryBrand.toLowerCase() !== baseName.toLowerCase()
      ? `${baseName} (${primaryBrand})`
      : baseName;

    byGenericKey.set(key, {
      id: drug.id,
      name: drug.name,
      displayName,
      genericName: drug.genericName,
      brandName: primaryBrand,
      brandNames: [...drug.brandNames],
      therapeuticClass: drug.therapeuticClass,
      classDisplayName: drug.classDisplayName,
      cypEnzymesInvolved: [...drug.cypEnzymesInvolved],
      commonIndications: [...drug.commonIndications],
      source: 'catalog',
    });
  }

  // 2. Supplemental high-volume curated medications (Effexor, Zoloft, Paxil, Tylenol, etc.)
  for (const seed of SUPPLEMENTAL_COMMON_DRUGS) {
    const key = seed.genericName.toLowerCase().trim();
    const existing = byGenericKey.get(key);
    if (existing) {
      for (const b of seed.brandNames) {
        if (!existing.brandNames.some((eb) => eb.toLowerCase() === b.toLowerCase())) {
          existing.brandNames.push(b);
        }
      }
      if (!existing.brandName && existing.brandNames[0]) {
        existing.brandName = existing.brandNames[0];
      }
      continue;
    }

    const primaryBrand = seed.brandNames[0] || '';
    const displayName = primaryBrand
      ? `${seed.genericName} (${primaryBrand})`
      : seed.genericName;

    byGenericKey.set(key, {
      id: key.replace(/[^a-z0-9]+/g, '-'),
      name: seed.genericName,
      displayName,
      genericName: seed.genericName.toLowerCase(),
      brandName: primaryBrand,
      brandNames: [...seed.brandNames],
      therapeuticClass: seed.therapeuticClass || 'general',
      classDisplayName: seed.classDisplayName,
      cypEnzymesInvolved: seed.cypEnzymesInvolved || [],
      commonIndications: seed.commonIndications || [],
      source: 'catalog',
    });
  }

  cachedLocalIndex = Array.from(byGenericKey.values());
  return cachedLocalIndex;
}

/**
 * Sanitizes a user search term so it is safe to send to openFDA Lucene queries.
 */
export function sanitizeDrugSearchQuery(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * Ranks and filters local curated medications (exact/prefix matches first,
 * matching both generic names and brand names like "Effexor" -> "Venlafaxine (Effexor)").
 */
export function searchLocalMedicationAutocomplete(rawQuery: string, limit = 8): AutocompleteDrugRecord[] {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const index = buildLocalAutocompleteIndex();
  const scored: Array<{ record: AutocompleteDrugRecord; score: number }> = [];

  for (const drug of index) {
    const nameLower = drug.name.toLowerCase();
    const genericLower = drug.genericName.toLowerCase();
    const brandsLower = drug.brandNames.map((b) => b.toLowerCase());

    let score = 0;

    if (genericLower === q || nameLower === q || brandsLower.some((b) => b === q)) {
      score = 100;
    } else if (brandsLower.some((b) => b.startsWith(q))) {
      score = 90;
    } else if (genericLower.startsWith(q) || nameLower.startsWith(q)) {
      score = 85;
    } else if (brandsLower.some((b) => b.includes(q))) {
      score = 70;
    } else if (genericLower.includes(q) || nameLower.includes(q)) {
      score = 65;
    }

    if (score > 0) {
      // If user typed a matching brand name (e.g. "effexor"), make sure that matched brand appears prominently
      const matchedBrand = drug.brandNames.find((b) => b.toLowerCase().startsWith(q))
        || drug.brandNames.find((b) => b.toLowerCase().includes(q))
        || drug.brandName;
      const baseName = cleanPrimaryName(drug.name) || drug.genericName;
      const displayName = matchedBrand && matchedBrand.toLowerCase() !== baseName.toLowerCase()
        ? `${baseName} (${matchedBrand})`
        : baseName;

      scored.push({
        score,
        record: {
          ...drug,
          displayName,
          brandName: matchedBrand || drug.brandName,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.record.displayName.localeCompare(b.record.displayName));
  return scored.slice(0, limit).map((s) => s.record);
}

/**
 * Formats an uppercase openFDA drug name string into readable Title Case.
 */
export function formatDrugTitleCase(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/(^|[\s/(-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}
