# PrescriptionScreen.com — Independent Clinical Validation Plan

**Document Version:** 1.0 (Pre-Validation Draft)  
**Date:** 2026-12-20  
**Validation Status:** **NOT YET CLINICALLY VALIDATED**

> **CRITICAL NOTICE:** Automated unit tests, integration tests, PBPK mathematical checks, and synthetic reference cases (such as `src/app/data/clinical-reference-cases.ts`) verify software determinism and rule execution only. **They do NOT constitute clinical validation, regulatory clearance, or proof of clinical efficacy or safety.** PrescriptionScreen.com must not claim independent clinical validation until the prospective/retrospective protocol below is completed, audited, and published by qualified independent clinical reviewers.

---

## 1. Intended Scope Under Evaluation

PrescriptionScreen.com organizes documented medication-safety evidence and structured clinician discussion questions across five independent evidence tiers (`RED`, `ORANGE`, `YELLOW`, `GRAY`, `GREEN`), integrating:
- Established drug-drug interactions (FDA labeling & clinical pharmacology references),
- Drug-specific pharmacogenomic guidelines (CPIC, ClinPGx/PharmGKB, PharmVar v6.x, FDA Table of Pharmacogenetic Associations),
- Official FDA prescribing information warnings (strictly separated into Boxed Warnings, Contraindications, Dosage Restrictions, Warnings & Precautions, Drug Interactions, and Safety Communications),
- Population-level statistical pharmacovigilance signals (exploratory openFDA FAERS, Canada Vigilance, PMDA JADER — explicitly separated from clinical contraindications), and
- Explicit data-gap / conflict disclosures (`GRAY`).

---

## 2. Independent Clinical Review Governance

Before any claim of clinical validation:
1. **Independent Adjudication Panel:** At least two board-certified clinical pharmacists (PharmD, BCPS or pharmacogenomics specialty) and one licensed physician (MD/DO) unaffiliated with software engineering development must independently review all encoded rules, reference cases, and patient-facing copy.
2. **Version Freezing:** Every validation run must pin exact versions of:
   - Application commit hash,
   - CPIC / ClinPGx / PharmVar allele functionality table release dates,
   - DailyMed / FDA SPL revision dates,
   - Surveillance dataset extraction periods.
3. **Discrepancy Resolution:** Any discordance between automated output and adjudication gold standard requires documented root-cause analysis and a regression test before re-testing.

---

## 3. Validation Workstreams & Quantitative Metrics

### Workstream A — Analytical & Guideline Agreement (Retrospective De-Identified / Adjudicated Cohort)
- **Dataset:** Minimum 200 clinician-adjudicated real-world de-identified polypharmacy + pharmacogenomic cases (covering cardiology, psychiatry, pain/opioids, anticoagulation, oncology/thiopurines, HLA hypersensitivity, normal metabolizer controls, untested genes, and discordant lab reports).
- **Primary Metrics:**
  - **Sensitivity (Recall)** for established `RED` contraindications (target: >= 98% within stated drug/gene coverage; zero missed absolute contraindications).
  - **Specificity** against false `RED` contraindications (target: >= 99%; zero false contraindications manufactured from statistical FAERS signals or non-actionable PK associations).
  - **False-Positive Rate (FPR) & False-Negative Rate (FNR)** stratified by tier (`RED`, `ORANGE`, `YELLOW`, `GRAY`, `GREEN`).
  - **Guideline Concordance (Cohen's Kappa / Exact Tier Agreement)** against current CPIC Level A/B recommendations and DailyMed FDA SPL sections.
  - **Fail-Closed Accuracy:** 100% withholding of affected actionable PGx recommendations on missing, unsupported, unphased/CNV-ambiguous, or discordant genotypes.

### Workstream B — Document & Record Extraction Accuracy
- **Dataset:** Diverse sample of real-world formatted medication lists, pharmacy printouts, and clinical PGx PDF reports (OneOme, GeneSight, Genomind, Tempus, Invitae, Quest, Labcorp, consumer SNP exports) tested **locally in-browser only** (zero cloud PHI transmission).
- **Metrics:**
  - Precision, Recall, and F1 for active ingredient, dose, route, and status (`active` vs `discontinued`).
  - Precision, Recall, and exact star-allele / diplotype fidelity (including preservation of lab-reported phenotype independently from resolved phenotype; zero invented diplotypes).
  - Detection rate for scanned/unreadable PDFs falling back cleanly to manual review without silent data loss.

### Workstream C — Statistical Pharmacovigilance Verification
- **Dataset:** Independent statistical re-calculation against FDA quarterly FAERS/AEMS ASCII/XML releases (once a validated quarterly ingestion pipeline is constructed) and published benchmark 2x2 tables.
- **Metrics:**
  - Exact numeric concordance (within 1e-4) for PRR, ROR, 95% Woolf log-normal CIs, and Yates-corrected chi-square on unrounded inputs.
  - Verification of case-version follow-up deduplication and strict primary-suspect (`PS`) vs concomitant (`C`) cohort separation.

### Workstream D — Clinician & Patient Usability / Comprehension Testing
- **Participants:** Licensed prescribers/pharmacists (n >= 15) and adult patients/caregivers (n >= 25) across literacy levels, desktop and mobile viewports.
- **Endpoints:**
  - Comprehension of the 5-tier model — specifically that `YELLOW` (FAERS signal / PK association) is **not** a contraindication and `GREEN` is **not** a guarantee of safety.
  - Comprehension of non-autonomous safety guidance (zero intent to stop/adjust prescribed drugs without clinician consultation; appropriate escalation for urgent symptoms).
  - Actionability and time-to-interpret for clinicians reviewing the printed Physician Discussion Packet PDF.

---

## 4. Privacy, Security & Regulatory Release Gates (Non-Software Prerequisites)

Before any production clinical or healthcare-covered deployment:
- Independent privacy & regulatory counsel review (FDA Clinical Decision Support / SaMD applicability, FTC health-privacy / breach-notification rules, HIPAA Business Associate applicability if clinical partnerships are added).
- Independent web application penetration test and dependency/SBOM audit.
- Verification that external cloud OCR remains disabled in production unless a signed BAA/DPA, zero-retention provider contract, informed pre-upload consent flow, and legal sign-off are completed.

---

## 5. Rollback & Incident Response Protocol

- Any newly discovered clinical rule inaccuracy must be disabled immediately (defaulting affected outputs to `GRAY` / informational-only) rather than leaving an unverified actionable recommendation live.
- All clinical rule modules (`clinical-pgx-rules.ts`, `drug-interaction-database.ts`, `clinical-evidence-summary.ts`, `clinical-tier-classifier.ts`) are version-controlled in Git with atomic phase commits for immediate rollback.
