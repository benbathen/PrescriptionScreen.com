export interface PatientDrugAllergy {
  id: string;
  allergen: string;
  category: string;
  reaction: string;
  severity: string;
  onsetDate: string;
  confirmedByDoctor: boolean;
  notes?: string;
  [key: string]: any;
}

export interface AllergyConflictWarning {
  id: string;
  medicationName: string;
  matchedAllergen: string;
  matchedCategory: string;
  conflictType: string;
  severity: string;
  crossReactivityRisk: string;
  clinicalMechanism: string;
  recommendation: string;
  requiresImmediateInterception: boolean;
  alternativeSuggestions: string[];
  matchedAllergy?: any;
  [key: string]: any;
}

export interface PatientProfile {
  id?: string;
  name: string;
  mrn?: string;
  dob?: string;
  dateOfBirth?: string;
  age?: number;
  sex?: string;
  gender?: string;
  weightKg?: number;
  heightCm?: number;
  ethnicity?: string;
  primaryCondition?: string;
  knownAllergies?: PatientDrugAllergy[];
  clinicalNotes?: string;
  notes?: string;
  trackedAllergies?: PatientDrugAllergy[];
  medicalHistory?: string;
  isEncrypted?: boolean;
  [key: string]: any;
}

export interface GeneVariant {
  id?: string;
  gene: string;
  diplotype?: string;
  phenotype?: string;
  activityScore?: number;
  clinicalSignificance?: string;
  testedLab?: string;
  rsid?: string;
  starAllele?: string;
  genotype?: string;
  chromosome?: string;
  position?: number | string;
  refAllele?: string;
  exactSupportingText?: string;
  [key: string]: any;
}

export interface GenomicVariant extends GeneVariant {
  gene: string;
  allele?: string;
  altAllele?: string;
  impact?: string;
  attribution?: string;
  cpicEvidenceLevel?: string;
  affectedDrugs?: string[];
  chromosome?: string;
  position?: number | string;
  refAllele?: string;
  exactSupportingText?: string;
  [key: string]: any;
}

export interface UserConfirmedMedication {
  id: string;
  name: string;
  genericName?: string;
  category?: string;
  dosage?: string;
  dose?: string;
  frequency?: string;
  route?: string;
  indication?: string;
  startDate?: string;
  status?: string;
  notes?: string;
  rxNormId?: string;
  allergyOverride?: {
    overrideAcknowledged: boolean;
    overrideReason: string;
    clinicianName: string;
    timestamp: string;
  };
  [key: string]: any;
}

export interface Medication extends UserConfirmedMedication {}

export interface PriorTreatment {
  id: string;
  treatment: string;
  medicationName?: string;
  year?: string;
  outcome?: string;
  adverseEffect?: string;
  severity?: string;
  notes?: string;
  [key: string]: any;
}

export type AdverseReactionSeverity = 'serious' | 'moderate' | 'mild';

export interface ConfirmedAdverseReactionRecord {
  id: string;
  drugName: string;
  genericName: string;
  drugClass?: string;
  reaction: string;
  severity: AdverseReactionSeverity;
  confirmed: boolean;
  sourceDocumentName?: string;
  exactSupportingText?: string;
  dateDocumented?: string;
  notes?: string;
}

export interface LaboratoryReportedFinding {
  id?: string;
  testName?: string;
  finding?: string;
  result?: string;
  referenceRange?: string;
  lab?: string;
  date?: string;
  gene: string;
  reportedPhenotype?: string;
  reportedGenotype?: string;
  [key: string]: any;
}

export interface PatientGenomicFinding {
  gene: string;
  variant?: string;
  starAllele?: string;
  phenotype: string;
  clinicalImpact?: string;
  significance?: string;
  [key: string]: any;
}

export interface PatientDrugInteraction {
  id: string;
  drugA: string;
  drugB: string;
  severity: 'minor' | 'moderate' | 'major' | 'severe' | string;
  mechanism: string;
  management: string;
  [key: string]: any;
}

export type ClinicalDocumentType = 'genomic_panel' | 'clinical_notes' | 'discharge_summary' | 'medication_reconciliation' | string;

export interface LoadedDocumentRecord {
  id: string;
  name: string;
  fileName?: string;
  type?: ClinicalDocumentType;
  uploadedAt?: string;
  extractedText?: string;
  fileSize?: string;
  format?: string;
  sizeBytes?: number;
  patientName?: string;
  patientAge?: number;
  patientGender?: string;
  summary?: string;
  extractedMedications?: string[];
  extractedVariants?: string[];
  status?: string;
  source?: string;
  [key: string]: any;
}

export interface ParsedPatientDocumentResult {
  patient?: Partial<PatientProfile>;
  patientProfile: PatientProfile;
  medicalHistory?: string;
  allergies?: string;
  priorTreatments?: PriorTreatment[];
  adverseReactionHistory?: ConfirmedAdverseReactionRecord[];
  medications?: UserConfirmedMedication[];
  currentMedications?: UserConfirmedMedication[];
  genomicFindings?: GenomicVariant[];
  detectedVariants?: GenomicVariant[];
  laboratoryFindings?: LaboratoryReportedFinding[];
  extractedDocumentSummary?: any;
  [key: string]: any;
}

export interface OpenFdaReport {
  safetyAlerts?: string[];
  boxedWarnings?: string[];
  totalReports?: number;
  reactions?: any[];
  [key: string]: any;
}

export interface OpenFdaLabel {
  brandName?: string;
  indicationsAndUsage?: string[];
  contraindications?: string[];
  warnings?: string[];
  boxedWarning?: string;
  [key: string]: any;
}

export interface PharmGkbAnnotation {
  gene?: string;
  drug?: string;
  guidelineSummary?: string;
  evidenceLevel?: string;
  [key: string]: any;
}

export interface PharmGkbResponse {
  annotations: PharmGkbAnnotation[];
  [key: string]: any;
}

export interface DatabaseLiveStatus {
  sourceName?: string;
  isOnline?: boolean;
  fdaConnected?: boolean;
  lastChecked?: string;
  [key: string]: any;
}

export interface MedicationReferenceInfo {
  rxNormId?: string;
  genericName?: string;
  brandNames?: string[];
  atcClass?: string;
  [key: string]: any;
}

export interface EvidenceSummaryPacket {
  patientId?: string;
  patientProfile?: PatientProfile | null;
  timestamp?: string;
  generatedDate?: string;
  title?: string;
  summary?: string;
  findings?: any[];
  confirmedMedications: any[];
  laboratoryFindings: any[];
  unresolvedDiscrepancies?: any[];
  missingInformation?: string[];
  generalDiscussionQuestions?: string[];
  sourcesConsulted?: any[];
  pharmacovigilanceSurveillanceRows?: any[];
  trackedAllergies?: PatientDrugAllergy[];
  allergyConflicts?: AllergyConflictWarning[];
  confirmedAdverseReactions?: ConfirmedAdverseReactionRecord[];
  [key: string]: any;
}

export type FactualStatus = 'verified' | 'suspected' | 'unconfirmed' | string;

export interface MedicationPrrSummary {
  medicationName?: string;
  genericName?: string;
  drugName?: string;
  prrValue?: number;
  signalDetected?: boolean;
  adverseReaction?: string;
  publishedBenchmark?: PublishedBenchmark | null;
  livePrrResult?: LiveFaersPrrResult | null;
  isRedFlagged?: boolean | any;
  topReactions?: any;
  notes?: string;
  [key: string]: any;
}

export type FaersDataProvenance =
  | 'verified_live_faers'
  | 'published_literature_benchmark'
  | 'provisional_unavailable';

export interface FaersStatisticalDisclosure {
  dataProvenance: FaersDataProvenance;
  isVerifiedLiveFaers: boolean;
  adverseEventDefinition: string;
  dataPeriod: string;
  comparatorDefinition: string;
  suspectDrugCriteria: string;
  contingencyTable: {
    a: number;
    b: number;
    c: number;
    d: number;
    targetTotal: number;
    comparatorTotal: number;
    totalEvaluated: number;
  } | null;
  calculationMethod: string;
  interpretationGuardrail: string;
}

export interface LiveFaersPrrResult {
  prr?: number | null;
  livePrr?: number | null;
  prrLowerCi?: number | null;
  prrUpperCi?: number | null;
  ror?: number | null;
  rorLowerCi?: number | null;
  rorUpperCi?: number | null;
  signalDetected?: boolean;
  caseCount?: number;
  case_count_a?: number;
  isRedFlag?: boolean;
  livePrrDisplay?: string;
  liveChiSquare?: number | null;
  liveA?: number;
  liveB?: number;
  liveC?: number;
  liveD?: number;
  liveTotalDrug?: number;
  liveTotalOther?: number;
  signalCriteriaMet?: any;
  dataProvenance?: FaersDataProvenance;
  isVerifiedLiveFaers?: boolean;
  statisticalDisclosure?: FaersStatisticalDisclosure;
  [key: string]: any;
}

export interface ClinicalAnalysisResult {
  safetyScore?: number;
  criticalAlerts?: number;
  summary?: any;
  guidelines?: any[];
  [key: string]: any;
}

export type ClinPgxStatus = 'Actionable' | 'Informational' | 'Contraindicated' | 'Typical' | string;

export interface ClinPgxGuideline {
  id?: string;
  name?: string;
  gene?: string;
  drug?: string;
  status?: ClinPgxStatus;
  recommendation?: string;
  summaryMarkdown?: string;
  [key: string]: any;
}

export interface MedicationContraindicationStatus {
  isContraindicated: boolean;
  hasMetabolizerDefect: boolean;
  hasHighPrr: boolean;
  hasBoxedWarning: boolean;
  primaryReason: string;
  badgeLabel: string;
  fullExplanation: string;
  reasons: string[];
  gene?: string;
  phenotype?: string;
  prrValue?: number;
  chiSquare?: number;
  boxedWarningSummary?: any;
  riskScore?: number;
  riskTier?: string;
  riskSummary?: string;
  riskTone?: 'emerald' | 'sky' | 'amber' | 'red' | 'crimson';
  riskFactors?: { category: string; label: string; points: number; detail: string }[];
  isWarningOnly?: boolean;
  [key: string]: any;
}

export interface PrrCalculationResult {
  drugName?: string;
  adverseEventCategory?: string;
  contingency?: any;
  case_count_a?: number;
  ror?: number | null;
  ror_lower_ci?: number | null;
  ror_upper_ci?: number | null;
  prr?: number | null;
  prr_lower_ci?: number | null;
  prr_upper_ci?: number | null;
  chi_square?: number | null;
  is_high_risk_signal?: boolean;
  composite_score?: number | null;
  pgx_multiplier?: number;
  prrDisplay?: string;
  prrLowerCi?: number | null;
  prrUpperCi?: number | null;
  chiSquare?: number | null;
  reportingOddsRatio?: number | null;
  isEstimable?: boolean;
  isRedFlag?: boolean;
  provenance?: any;
  hasSignal?: boolean;
  [key: string]: any;
}

export interface PublishedBenchmark {
  studyName?: string;
  drug: string;
  generic: string;
  adverseEvent?: string;
  benchmarkPrr?: number;
  publishedPrr: number;
  publishedChiSquare?: number;
  isRedFlag?: boolean;
  sourceCitation?: string;
  [key: string]: any;
}

export interface PatientPharmacovigilanceRow {
  patientId?: string;
  drug?: string;
  medicationName?: string;
  reaction?: string;
  outcome?: string;
  [key: string]: any;
}

export interface EncryptedPayload {
  iv: string;
  ciphertext: string;
  tag?: string;
  checksumSha256?: string;
  algo?: string;
  tagLength?: number;
  timestamp?: string;
  [key: string]: any;
}

export interface EncryptedHealthRecord {
  recordId?: string;
  data?: EncryptedPayload;
  ciphertext: string;
  salt: string;
  iv: string;
  algorithm?: string;
  timestamp?: string;
  version?: string;
  [key: string]: any;
}

export type AuditActionType = 
  | 'SESSION_INITIALIZED' 
  | 'INTEGRITY_VERIFIED' 
  | 'SESSION_LOCKED' 
  | 'SESSION_UNLOCKED' 
  | 'EXPORT_GENERATED' 
  | 'DOCUMENT_UPLOADED' 
  | 'DEIDENTIFICATION_APPLIED' 
  | 'GEMINI_OCR_TRANSMITTED' 
  | 'RECORDS_REHYDRATED' 
  | 'REPORT_GENERATED' 
  | 'READ' 
  | 'WRITE' 
  | 'OVERRIDE' 
  | 'EXPORT' 
  | 'DELETE' 
  | string;

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditActionType;
  actor: string;
  description: string;
  details?: string;
  severity?: 'info' | 'notice' | 'security_event';
  checksumSha256?: string;
}

export interface HipaaPseudonymMapping {
  originalMrn?: string;
  pseudonymId?: string;
  salt?: string;
  realValue: string;
  pseudonym: string;
  category: any;
  [key: string]: any;
}

export interface PdfPageExtraction {
  pageNumber: number;
  text?: string;
  rawText?: string;
  characterCount?: number;
  wordCount?: number;
  hasText?: boolean;
  isSuspiciousLowText?: boolean;
  isScannedOrBlank?: boolean;
  userConfirmedBlank?: boolean;
  lines?: string[];
  ocrApplied?: boolean;
  [key: string]: any;
}

export interface PdfExtractionResult {
  fileName?: string;
  fileSizeBytes?: number;
  totalPages?: any;
  pages?: PdfPageExtraction[];
  extractedPages?: PdfPageExtraction[];
  combinedText?: string;
  fullText?: string;
  status?: string;
  reviewReasons?: string[];
  unreadablePageNumbers?: number[];
  errorMessage?: string;
  extractedAt?: string;
  jobId?: string;
  ocrApplied?: boolean;
  ocrEngine?: string;
  [key: string]: any;
}

export interface PGxInteractionAlert {
  id: string;
  medicationName: string;
  gene: string;
  phenotype: string;
  riskTier: string;
  cpicLevel: string;
  evidenceSource: string;
  clinicalSummary: string;
  prescribingGuidance: string;
  potentialConsequences: string[];
  recommendedAlternatives: string[];
  [key: string]: any;
}

export interface PatientSwitchNotification {
  previousPatientName?: string;
  newPatientName?: string;
  timestamp?: string;
  [key: string]: any;
}

export interface PatientFriendlyDnaFinding {
  id: string;
  medicineName: string;
  genericName?: string;
  badgeLabel: string;
  simpleHeadline: string;
  questionType: string;
  questionPrompt: string;
  drawerTitle: string;
  gene: string;
  phenotype: string;
  plainPhenotypeDescription: string;
  whatItMeans: string;
  clinicalGuidance: string;
  cpicClassification: string;
  [key: string]: any;
}

export interface PatientFriendlyInteractionFinding {
  id: string;
  medicineA: string;
  medicineB: string;
  medicineNames: string;
  badgeLabel: string;
  simpleHeadline: string;
  questionType: string;
  questionPrompt: string;
  drawerTitle: string;
  severity: string;
  plainExplanation: string;
  warningSigns: string;
  suggestedAction: string;
  [key: string]: any;
}

export type MedicationFormType =
  | 'pill'
  | 'capsule'
  | 'syrup'
  | 'inhaler'
  | 'injection'
  | 'cream'
  | 'patch'
  | 'drops';

export interface MedicationTypeVisualInfo {
  type: MedicationFormType;
  label: string;
  icon: string;
  colorClass: string;
  badgeBgClass: string;
  badgeTextClass: string;
  badgeBorderClass: string;
}

export function getMedicationVisualInfo(med: UserConfirmedMedication | string): MedicationTypeVisualInfo {
  const text = typeof med === 'string' ? med.toLowerCase() : ((med.name || '') + ' ' + (med.route || '') + ' ' + (med.form || '')).toLowerCase();
  if (text.includes('inhal') || text.includes('puff')) {
    return {
      type: 'inhaler',
      label: 'Inhaler',
      icon: 'air',
      colorClass: 'bg-teal-50 text-teal-700 border-teal-200',
      badgeBgClass: 'bg-teal-50',
      badgeTextClass: 'text-teal-700',
      badgeBorderClass: 'border-teal-200',
    };
  }
  if (text.includes('inject') || text.includes('pen') || text.includes('subcut')) {
    return {
      type: 'injection',
      label: 'Injection',
      icon: 'vaccines',
      colorClass: 'bg-rose-50 text-rose-700 border-rose-200',
      badgeBgClass: 'bg-rose-50',
      badgeTextClass: 'text-rose-700',
      badgeBorderClass: 'border-rose-200',
    };
  }
  if (text.includes('cream') || text.includes('oint') || text.includes('gel') || text.includes('topic')) {
    return {
      type: 'cream',
      label: 'Topical / Cream',
      icon: 'sanitizer',
      colorClass: 'bg-amber-50 text-amber-700 border-amber-200',
      badgeBgClass: 'bg-amber-50',
      badgeTextClass: 'text-amber-700',
      badgeBorderClass: 'border-amber-200',
    };
  }
  if (text.includes('patch') || text.includes('transdermal')) {
    return {
      type: 'patch',
      label: 'Patch',
      icon: 'healing',
      colorClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      badgeBgClass: 'bg-indigo-50',
      badgeTextClass: 'text-indigo-700',
      badgeBorderClass: 'border-indigo-200',
    };
  }
  if (text.includes('drop') || text.includes('ophthalm') || text.includes('otic')) {
    return {
      type: 'drops',
      label: 'Drops',
      icon: 'opacity',
      colorClass: 'bg-blue-50 text-blue-700 border-blue-200',
      badgeBgClass: 'bg-blue-50',
      badgeTextClass: 'text-blue-700',
      badgeBorderClass: 'border-blue-200',
    };
  }
  if (text.includes('liquid') || text.includes('syrup') || text.includes('susp')) {
    return {
      type: 'syrup',
      label: 'Syrup / Liquid',
      icon: 'water_drop',
      colorClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      badgeBgClass: 'bg-cyan-50',
      badgeTextClass: 'text-cyan-700',
      badgeBorderClass: 'border-cyan-200',
    };
  }
  if (text.includes('caps') || text.includes('gelcap')) {
    return {
      type: 'capsule',
      label: 'Capsule',
      icon: 'radio_button_checked',
      colorClass: 'bg-purple-50 text-purple-700 border-purple-200',
      badgeBgClass: 'bg-purple-50',
      badgeTextClass: 'text-purple-700',
      badgeBorderClass: 'border-purple-200',
    };
  }
  return {
    type: 'pill',
    label: 'Pill / Tablet',
    icon: 'medication',
    colorClass: 'bg-slate-50 text-slate-700 border-slate-200',
    badgeBgClass: 'bg-slate-50',
    badgeTextClass: 'text-slate-700',
    badgeBorderClass: 'border-slate-200',
  };
}

export interface FdaMedicationSuggestion {
  id: string;
  name: string;
  genericName?: string;
  brandNames?: string[];
  therapeuticClass?: string;
  classDisplayName?: string;
  cypEnzymesInvolved?: string[];
  commonIndications?: string[];
  source?: string;
  [key: string]: any;
}

