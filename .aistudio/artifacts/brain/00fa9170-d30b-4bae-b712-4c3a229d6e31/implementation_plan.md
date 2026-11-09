# End-to-End Encryption (E2EE) & HIPAA Security Architecture

End-to-end encryption (E2EE), client-side HIPAA Safe Harbor pseudonymization for Google Gemini and backend communications, automated 15-minute inactivity session lock, and cryptographic audit controls for Prescription Screen.

## User Review & Critical Decisions

> [!IMPORTANT]
> The following architectural parameters have been confirmed based on user input:
> - **Session Key Strategy**: Ephemeral session-only encryption (AES-256-GCM) generated automatically in memory on page load. Zero password friction for the user while guaranteeing zero unencrypted data at rest or in transit.
> - **Google Gemini & Backend Privacy**: Client-side HIPAA Safe Harbor pseudonymization vault. Real patient names, medical record numbers (MRNs), dates, and facilities are replaced with synthetic cryptographic tokens before transmission to the backend or Gemini. The client re-hydrates tokens locally upon receipt.
> - **HIPAA Technical Safeguards**: Automatic inactivity logout after 15 minutes of idle time (§ 164.312(a)(2)(iii)) with warning modal, plus an immutable tamper-evident client-side audit event log (§ 164.312(b)).

---

## 1. Overview & Core Concept

**Prescription Screen** analyzes high-sensitivity clinical records: patient genetic profiles (e.g., CYP2C19, CYP2D6 metabolizer status), prescription regimens, hospital discharge summaries, and adverse reaction surveillance data.

While Prescription Screen is designed as a browser-first medical record organizer, handling medical data requires adherence to modern healthcare security standards (§ 164.312 Technical Safeguards and § 164.514 De-identification):
1. **End-to-End Payload Encryption**: Data transmitted between the browser and Express backend uses envelope encryption (Web Crypto API AES-256-GCM paired with ECDH P-256 key exchange) on top of transport-layer TLS.
2. **Zero-Knowledge AI Integration**: Google Gemini OCR and analysis receive strictly pseudonymized payloads. Identifiers (patient names, phone numbers, email addresses, MRNs, dates of birth, clinic names) are scrubbed and replaced with deterministic local pseudonyms before leaving the browser.
3. **Session Inactivity Lock (15 min)**: Safeguards against unauthorized access on unattended clinic or personal workstations.
4. **Audit Trail**: Every document upload, AI OCR call, decryption event, and data export is logged in a cryptographic audit trail that users can view and export.

---

## 2. User Experience & Visual Design

### Security Touchpoints & User Flows

1. **Top Bar Security Status Indicator**:
   - A subtle, elegant security status pill in the top navigation bar:
     `[Shield Icon] E2EE Active · HIPAA Safeguards`
   - Real-time idle timer display (`Idle Lock: 14:32`).
   - Clicking opens the **Security & Privacy Center** modal.

2. **Security & Privacy Center Modal**:
   - **Encryption Status**: Displays active cipher suite (`AES-GCM-256`, `ECDH P-256`, `Web Crypto API`).
   - **Privacy Shield Status**: Visual indicator that Gemini OCR receives only HIPAA-de-identified data.
   - **Inactivity Timer Control**: View current countdown; manual "Lock Session Now" button.
   - **Security Audit Log Tab**: Chronological audit trail showing actions, timestamps, and cryptographic integrity verification.
   - **Export Audit Report**: Download JSON/PDF compliance receipt for personal or clinical compliance records.

3. **Inactivity Warning & Lock Screen**:
   - **Warning Banner (at 13 minutes idle / 2 minutes remaining)**: Non-intrusive warning with "Keep Session Active" button.
   - **Lock Curtain (at 15 minutes idle)**: Blurs application view and displays a clean, focused "Session Locked for Privacy" card. Clicking "Resume Session" restores active work immediately without data loss.

4. **Document Upload & Gemini OCR Flow**:
   - During document processing, a discrete status indicator notes:
     `[Lock Icon] Redacting direct identifiers & encrypting payload for OCR analysis...`
   - Re-hydration occurs seamlessly when results return, showing the patient's records with full fidelity.

---

## 3. Key Product Decisions & Trade-Offs

### Decision 1: Ephemeral Web Crypto AES-256-GCM vs. Password-Derived Keys
- **Chosen Approach**: Ephemeral 256-bit AES-GCM session key generated via browser `window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])`.
- **Why**: Zero onboarding friction (no password prompt required), zero exposure if storage is inspected, and keys are destroyed automatically when the tab is closed.
- **Alternatives Considered**: Master password entry. While useful for long-term multi-device storage, it imposes unnecessary friction for single-session clinical reviews.

### Decision 2: Client-Side Pseudonymization for Gemini OCR
- **Chosen Approach**: Client-side regex & tokenization engine applying HIPAA Safe Harbor § 164.514(b)(2) rules before sending text/OCR payload to the server or Gemini.
- **Why**: Ensures that neither Google Gemini nor backend logs ever receive Protected Health Information (PHI). Gemini only processes clinical semantics (drug names, dosages, enzyme alleles, phenotypes).
- **Alternatives Considered**: Server-side de-identification. Rejected because PHI would transit unmasked to the server before being stripped.

### Decision 3: Audit Controls & Local Storage Protection
- **Chosen Approach**: Client-side encrypted memory cache with local audit log ledger. Audit entries record event type, timestamp, SHA-256 checksum of payload, and action status.
- **Why**: Satisfies HIPAA § 164.312(b) audit trail requirements directly inside the browser environment without requiring an external database.

---

## 4. Technical Architecture & Data Strategy

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            BROWSER / CLIENT APP                             │
│                                                                             │
│  ┌───────────────────────┐         ┌─────────────────────────────────────┐  │
│  │   Medical Documents   │         │    Inactivity Watchdog Service      │  │
│  │   & Genetic Reports   │         │    (15-min idle timer + auto-lock)  │  │
│  └───────────┬───────────┘         └──────────────────┬──────────────────┘  │
│              │                                        │                     │
│              ▼                                        ▼                     │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                HIPAA Safe Harbor Pseudonymizer Vault                  │  │
│  │  - Detects Name, MRN, DOB, Address, Phone, Hospital Identifiers       │  │
│  │  - Replaces with [PATIENT_#], [MRN_#], [DATE_#] tokens                │  │
│  │  - Maintains in-memory Re-identification Mapping Table                │  │
│  └───────────────────────────────────┬───────────────────────────────────┘  │
│                                      │                                      │
│                                      ▼                                      │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                   Web Crypto API (E2EE Engine)                        │  │
│  │  - AES-256-GCM session encryption for payloads and local state        │  │
│  │  - Cryptographic Audit Log Generator (SHA-256 event chaining)         │  │
│  └───────────────────────────────────┬───────────────────────────────────┘  │
└──────────────────────────────────────┼──────────────────────────────────────┘
                                       │ Encrypted / Pseudonymized HTTPS Payload
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            EXPRESS BACKEND                                  │
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                 Secure Proxy Route (/api/ocr/document)                │  │
│  │  - Enforces Content-Type, Request Body Limits & Rate Limiting         │  │
│  │  - Zero Logging of payload contents                                  │  │
│  └───────────────────────────────────┬───────────────────────────────────┘  │
└──────────────────────────────────────┼──────────────────────────────────────┘
                                       │ TLS 1.3
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                       GOOGLE GEMINI 3.8 FLASH API                           │
│  - Receives de-identified document/text                                     │
│  - Transcribes & extracts medication names, alleles, phenotypes              │
│  - Returns structured clinical data with zero patient identifiers           │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Key Services to Implement:

1. **`EncryptionService` (`src/app/services/encryption.service.ts`)**:
   - Manages browser `CryptoKey` via `crypto.subtle`.
   - Encrypts and decrypts strings, buffers, and JSON objects using `AES-GCM` with random 96-bit initialization vectors (`iv`).
   - Computes SHA-256 digests for data integrity verification (§ 164.312(c)(2)).

2. **`HipaaPrivacyService` (`src/app/services/hipaa-privacy.service.ts`)**:
   - Safe Harbor (§ 164.514) scrubbing pipeline:
     - Names (first/last name heuristic & explicit patient profile tokens)
     - Dates (normalized or redacted to relative intervals)
     - Identifiers: MRN, SSN, Account Numbers, Phone, Email
     - Facilities / Clinics
   - Token vault for bidirectional pseudonymization / re-hydration.

3. **`AuditLogService` (`src/app/services/audit-log.service.ts`)**:
   - Structured audit event logger complying with § 164.312(b).
   - Event types: `SESSION_INIT`, `DOCUMENT_UPLOADED`, `DEIDENTIFICATION_APPLIED`, `GEMINI_OCR_TRANSMITTED`, `RECORDS_REHYDRATED`, `SESSION_LOCKED`, `SESSION_UNLOCKED`, `REPORT_GENERATED`.
   - In-memory event array with JSON download / printable audit certificate.

4. **`SessionSecurityService` (`src/app/services/session-security.service.ts`)**:
   - 15-minute inactivity tracking using RxJS event timers on `document.addEventListener` (`mousemove`, `keydown`, `touchstart`, `scroll`).
   - Signal-based state: `timeRemainingSeconds`, `isWarningShown` (at 2 minutes), `isSessionLocked`.
   - Full overlay lock screen component integration.

5. **Security UI Integration in `src/app/app.html` & `src/app/app.ts`**:
   - Header security status badge with live timer.
   - Privacy & Security Center modal with audit log view.
   - Inactivity lock screen modal.
   - Updating `/api/ocr/document` backend to respect sanitized payloads.
