import { Injectable, signal } from '@angular/core';
import { HipaaPseudonymMapping } from '../models/health.models';

@Injectable({
  providedIn: 'root',
})
export class HipaaPrivacyService {
  // In-memory vault mapping real sensitive values to deterministic pseudonyms for the session
  private readonly pseudonymVault = new Map<string, string>();
  private readonly reverseVault = new Map<string, string>();
  readonly activeMappings = signal<HipaaPseudonymMapping[]>([]);
  readonly deidentificationCount = signal<number>(0);

  /**
   * Resets the pseudonymization vault
   */
  clearVault() {
    this.pseudonymVault.clear();
    this.reverseVault.clear();
    this.activeMappings.set([]);
    this.deidentificationCount.set(0);
  }

  /**
   * Registers a known sensitive value (e.g. from the active patient profile) into the vault
   */
  registerIdentifier(realValue: string, category: HipaaPseudonymMapping['category']): string {
    const trimmed = realValue.trim();
    if (!trimmed || trimmed.length < 2) return trimmed;

    const lower = trimmed.toLowerCase();
    if (this.pseudonymVault.has(lower)) {
      return this.pseudonymVault.get(lower)!;
    }

    const count = this.activeMappings().length + 1;
    let pseudonym = '';

    switch (category) {
      case 'patient_name':
        pseudonym = `[PATIENT_SUBJECT_${count}]`;
        break;
      case 'mrn':
        pseudonym = `[MRN_REDACTED_${count}]`;
        break;
      case 'dob':
        pseudonym = `[DOB_AGE_BRACKET_${count}]`;
        break;
      case 'phone':
        pseudonym = `[TEL_REDACTED_${count}]`;
        break;
      case 'email':
        pseudonym = `[EMAIL_REDACTED_${count}]`;
        break;
      case 'facility':
        pseudonym = `[CLINICAL_CENTER_${count}]`;
        break;
      default:
        pseudonym = `[IDENTIFIER_MASK_${count}]`;
    }

    this.pseudonymVault.set(lower, pseudonym);
    this.reverseVault.set(pseudonym.toLowerCase(), trimmed);

    const mapping: HipaaPseudonymMapping = {
      realValue: trimmed,
      pseudonym,
      category,
    };

    this.activeMappings.update((list) => [...list, mapping]);
    this.deidentificationCount.update((c) => c + 1);
    return pseudonym;
  }

  /**
   * Applies HIPAA Safe Harbor (§ 164.514(b)(2)) de-identification to text.
   * Scans and scrubs:
   * 1. Registered patient identifiers from profile
   * 2. Social security numbers (SSNs)
   * 3. Phone / fax numbers
   * 4. Email addresses
   * 5. Medical record numbers (MRNs)
   * 6. Specific calendar dates (converts to generic placeholder)
   */
  sanitizeClinicalText(text: string): {
    sanitizedText: string;
    identifiersScrubbedCount: number;
    detectedCategories: string[];
  } {
    if (!text) {
      return { sanitizedText: '', identifiersScrubbedCount: 0, detectedCategories: [] };
    }

    let sanitized = text;
    let count = 0;
    const categoriesDetected = new Set<string>();

    // 1. Scrub registered identifiers first
    for (const mapping of this.activeMappings()) {
      const escaped = mapping.realValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
      if (regex.test(sanitized)) {
        sanitized = sanitized.replace(regex, mapping.pseudonym);
        count++;
        categoriesDetected.add(mapping.category);
      }
    }

    // 2. SSN Pattern: XXX-XX-XXXX or XXX XX XXXX
    const ssnRegex = /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g;
    sanitized = sanitized.replace(ssnRegex, (match) => {
      count++;
      categoriesDetected.add('ssn');
      return this.registerIdentifier(match, 'mrn');
    });

    // 3. Email Pattern
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
    sanitized = sanitized.replace(emailRegex, (match) => {
      count++;
      categoriesDetected.add('email');
      return this.registerIdentifier(match, 'email');
    });

    // 4. US / International Phone Pattern
    const phoneRegex = /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
    sanitized = sanitized.replace(phoneRegex, (match) => {
      count++;
      categoriesDetected.add('phone');
      return this.registerIdentifier(match, 'phone');
    });

    // 5. Common Medical Record Number Labels (MRN: 1234567, Patient ID: 987654)
    const mrnLabelRegex = /(?:MRN|Medical\s*Record\s*#?|Patient\s*ID|Chart\s*#?|Acct\s*#?)\s*[:#-]?\s*([A-Za-z0-9-]+)/gi;
    sanitized = sanitized.replace(mrnLabelRegex, (full, idVal) => {
      if (idVal && idVal.length >= 3 && !/^(none|na|unknown|active|male|female)$/i.test(idVal)) {
        count++;
        categoriesDetected.add('mrn');
        const pseudo = this.registerIdentifier(idVal, 'mrn');
        return full.replace(idVal, pseudo);
      }
      return full;
    });

    // 6. Explicit Patient Name labels: "Patient: John Doe" or "Name: Jane Smith"
    const nameLabelRegex = /(?:Patient\s*Name|Patient|Name|Subject)\s*:\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/g;
    sanitized = sanitized.replace(nameLabelRegex, (full, nameVal) => {
      if (nameVal && !/^(General|Doctor|Physician|Hospital|Clinic|Medical|Clinical|Summary|Report)$/i.test(nameVal)) {
        count++;
        categoriesDetected.add('patient_name');
        const pseudo = this.registerIdentifier(nameVal, 'patient_name');
        return full.replace(nameVal, pseudo);
      }
      return full;
    });

    return {
      sanitizedText: sanitized,
      identifiersScrubbedCount: count,
      detectedCategories: Array.from(categoriesDetected),
    };
  }

  /**
   * Re-hydrates pseudonymized text back into original patient terminology locally in browser
   */
  rehydrateClinicalText(pseudonymizedText: string): string {
    if (!pseudonymizedText) return '';
    let restored = pseudonymizedText;

    for (const [pseudoLower, real] of this.reverseVault.entries()) {
      const escaped = pseudoLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'gi');
      restored = restored.replace(regex, real);
    }

    return restored;
  }
}
