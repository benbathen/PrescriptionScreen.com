import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
  computed,
  OnInit,
  PLATFORM_ID,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd, RouterOutlet } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { CryptoVault } from './services/crypto.service';
import { PharmacogenomicsAdvisor, isDifferentPatient, normalizeEnzymePhenotype } from './services/pharmacogenomics.service';
import { GoogleFormsIntake } from './services/google-forms.service';
import { PdfExportService } from './services/pdf-export.service';
import { GeneDrugMatrix } from './components/gene-drug-matrix';
import { DocumentManager } from './components/document-manager';
import { FaersPrrRorGraph } from './components/faers-prr-ror-graph';
import { MultipleRisksBadge } from './components/multiple-risks-badge';
import { getApiUrl } from './utils/api.utils';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import {
  Medication,
  UserConfirmedMedication,
  MedicationReferenceInfo,
  PriorTreatment,
  OpenFdaReport,
  OpenFdaLabel,
  PharmGkbResponse,
  ParsedPatientDocumentResult,
  PdfExtractionResult,
  LiveFaersPrrResult,
  ClinPgxGuideline,
  PatientFriendlyDnaFinding,
  PatientFriendlyInteractionFinding,
  MedicationFormType,
  MedicationTypeVisualInfo,
  getMedicationVisualInfo,
  FdaMedicationSuggestion,
  ConfirmedAdverseReactionRecord,
} from './models/health.models';
import { generatePatientPharmacovigilanceRows } from './utils/pharmacovigilance-dataset';
import {
  calculateMedicationRiskScore,
  hasAlteredCyp450Phenotype,
  isWarningOnlyFlag,
  MedicationRiskAssessment,
} from './utils/medication-risk-score';
import {
  evaluateDrugSpecificPgx,
  getGeneFunctionalRoleLabel,
  normalizeDrugGenericKey,
} from './utils/clinical-pgx-rules';
import {
  buildClinicalEvidenceSummary,
  type ClinicalEvidenceSummary,
} from './utils/clinical-evidence-summary';
import {
  buildClinicalTierClassification,
  buildUnifiedDetailedSafetyFindings,
  type ClinicalEvidenceTier,
  type ClinicalTierClassificationReport,
  type MedicationTierSummary,
  type UnifiedDetailedSafetyFindingsView,
  TIER_METADATA,
} from './utils/clinical-tier-classifier';
import { searchLocalMedicationAutocomplete } from './utils/medication-autocomplete';
import {
  PrrCalculatorService,
  PUBLISHED_BENCHMARKS,
  PublishedBenchmark,
} from './services/prr-calculator.service';
import {
  PdfExtractorService,
  createCancellationToken,
  type ExtractionCancellationToken,
} from './services/pdf-extractor.service';
import {
  LocalOcrService,
  isSupportedLocalOcrImageFile,
  resolveSupportedOcrMimeType,
  LOCAL_OCR_ENGINE_LABEL,
} from './services/local-ocr.service';

export interface PendingOcrSourceFileSummary {
  name: string;
  size: number;
  type: string;
  usedLocalOcr: boolean;
  ocrEngine?: string;
  averageConfidence?: number;
  totalPagesProcessed?: number;
  warnings: string[];
  textContent: string;
}

export interface PendingOcrVerificationState {
  sourceFiles: PendingOcrSourceFileSummary[];
  editableText: string;
  parsedResult: ParsedPatientDocumentResult;
  medications: UserConfirmedMedication[];
  selectedMedIndices: boolean[];
  selectedVariantIndices: boolean[];
  adverseReactions: ConfirmedAdverseReactionRecord[];
  selectedAdrIndices: boolean[];
  warnings: string[];
  averageConfidence: number;
  totalPagesProcessed: number;
  ocrEngine: string;
}

export type TabView =
  | 'adjustments'
  | 'drug_interactions'
  | 'prr_safety'
  | 'intake'
  | 'ade_explorer'
  | 'report';

import { MultiSourceDashboard } from './components/multi-source-dashboard';
import { DrugInteractionScreener } from './components/drug-interaction-screener';
import { DrugInteractionService } from './services/drug-interaction.service';
import { PharmacovigilanceService } from './services/pharmacovigilance.service';
import { EncryptionService } from './services/encryption.service';
import { HipaaPrivacyService } from './services/hipaa-privacy.service';
import { AuditLogService } from './services/audit-log.service';
import { SessionSecurityService } from './services/session-security.service';
import { PaymentService } from './services/payment.service';
import { AnalyticsService, type CheckoutCtaLocation } from './services/analytics.service';
import { SeoService } from './services/seo.service';
import { ScreeningHandoffService } from './services/screening-handoff.service';
import { SEO_GUIDES } from './data/seo-guides.data';
import { TRUST_PAGES } from './data/public-routes';
import { PRICING_CONFIG } from './config/pricing.config';
import {
  LandingPage,
  type LandingMedicationEntry,
  type DemoScenarioId,
} from './components/landing-page';

const GUIDE_ROUTE_PREFIXES = [
  '/resources',
  ...SEO_GUIDES.map((g) => g.path),
  ...TRUST_PAGES.map((p) => p.path),
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-clinical-workspace',
  imports: [
    CommonModule,
    RouterOutlet,
    ReactiveFormsModule,
    MatIconModule,
    GeneDrugMatrix,
    DocumentManager,
    FaersPrrRorGraph,
    MultiSourceDashboard,
    DrugInteractionScreener,
    LandingPage,
    MultipleRisksBadge,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seo = inject(SeoService);
  private readonly handoff = inject(ScreeningHandoffService);
  readonly analytics = inject(AnalyticsService);
  readonly pricing = PRICING_CONFIG;
  readonly crypto = inject(CryptoVault);
  readonly pgx = inject(PharmacogenomicsAdvisor);
  readonly formsIntake = inject(GoogleFormsIntake);
  readonly prrService = inject(PrrCalculatorService);
  readonly pdfExtractor = inject(PdfExtractorService);
  readonly localOcr = inject(LocalOcrService);
  readonly dis = inject(DrugInteractionService);
  readonly pv = inject(PharmacovigilanceService);
  readonly pdfExport = inject(PdfExportService);
  readonly encryption = inject(EncryptionService);
  readonly hipaa = inject(HipaaPrivacyService);
  readonly auditLog = inject(AuditLogService);
  readonly sessionSecurity = inject(SessionSecurityService);
  readonly payment = inject(PaymentService);

  readonly isSessionLocked = computed(() => this.sessionSecurity.isSessionLocked());
  readonly isSecurityModalOpen = computed(() => this.sessionSecurity.isSecurityModalOpen());
  readonly timeRemainingSeconds = computed(() => this.sessionSecurity.timeRemainingSeconds());
  readonly formattedTimeRemaining = computed(() => this.sessionSecurity.formattedTimeRemaining());
  readonly isWarningShown = computed(() => this.sessionSecurity.isWarningShown());
  readonly keyFingerprint = computed(() => this.encryption.keyFingerprint());
  readonly auditLogs = computed(() => this.auditLog.logs());
  readonly totalAuditEventsCount = computed(() => this.auditLog.totalEventsCount());
  readonly hipaaDeidentifiedCount = computed(() => this.hipaa.deidentificationCount());

  // Detect server-rendered educational SEO guide routes vs main application
  readonly isGuideRoute = signal<boolean>(this.matchesGuidePath(this.router.url));

  // Landing page initial view toggle
  readonly showLandingPage = signal<boolean>(
    !(
      typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).has('session_id') ||
        new URLSearchParams(window.location.search).has('payment_status') ||
        window.location.pathname === '/screen')
    )
  );

  // Sample report preview modal inside the screening app (distinct from paid dossier)
  readonly showAppSamplePreviewModal = signal<boolean>(false);

  private matchesGuidePath(url: string): boolean {
    const clean = (url || '/').split('?')[0].split('#')[0];
    return GUIDE_ROUTE_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
  }

  /** Medications with known published CPIC / PharmGKB pharmacogenomic guidance */
  readonly medicationsWithGeneticGuidanceCount = computed<number>(() => {
    const meds = this.currentMedications();
    const pgxDrugKeywords = [
      'escitalopram', 'lexapro', 'citalopram', 'celexa', 'sertraline', 'zoloft',
      'paroxetine', 'paxil', 'fluoxetine', 'prozac', 'fluvoxamine', 'venlafaxine',
      'amitriptyline', 'nortriptyline', 'clopidogrel', 'plavix', 'warfarin', 'coumadin',
      'simvastatin', 'zocor', 'atorvastatin', 'lipitor', 'rosuvastatin', 'pitavastatin',
      'codeine', 'tramadol', 'tamoxifen', 'metoprolol', 'omeprazole', 'prilosec',
      'pantoprazole', 'lansoprazole', 'bupropion', 'wellbutrin', 'celecoxib', 'phenytoin',
      'capecitabine', 'fluorouracil', 'tacrolimus', 'voriconazole', 'efavirenz', 'ondansetron',
      'amlodipine', 'clomipramine', 'doxepin', 'imipramine',
    ];
    return meds.filter((m) => {
      const hay = `${m.name} ${m.genericName || ''}`.toLowerCase();
      return pgxDrugKeywords.some((k) => hay.includes(k));
    }).length;
  });

  /** Number of entered medications with live openFDA adverse event reports retrieved */
  readonly reportedAdverseEventsMedsCount = computed<number>(() => {
    const reports = this.pgx.openFdaReports();
    const meds = this.currentMedications();
    let count = 0;
    for (const m of meds) {
      const keys = [m.name.toLowerCase(), (m.genericName || '').toLowerCase()].filter(Boolean);
      const found = keys.map((k) => reports[k]).find((r) => r && ((r.totalReports ?? 0) > 0 || (r.reactions?.length ?? 0) > 0));
      if (found) count++;
    }
    return count;
  });

  /** Dynamic list of sections included in the $20 Personalized Report based strictly on user inputs */
  readonly premiumReportPreviewSections = computed(() => {
    const medCount = this.currentMedications().length;
    const hasDna = this.hasGeneticProfile();
    const pgxGuidanceCount = this.medicationsWithGeneticGuidanceCount();
    const interactionCount = this.patientInteractionFindings().length;

    return [
      {
        title: 'Organized Medication & Dosage Summary',
        included: medCount > 0,
        detail:
          medCount > 0
            ? `Covers all ${medCount} medication${medCount === 1 ? '' : 's'} you entered, formatted cleanly for a clinic chart.`
            : 'Add at least one medication to populate this section.',
      },
      {
        title: 'Drug-Drug Interaction & Safety Mechanism Breakdown',
        included: medCount > 0,
        detail:
          interactionCount > 0
            ? `Detailed explanation of ${interactionCount} flagged interaction${interactionCount === 1 ? '' : 's'}, underlying pathways, and monitoring topics.`
            : 'Documents pairwise screening coverage across your current medication list and cumulative organ-system considerations.',
      },
      {
        title: 'Pharmacogenomic (CYP450) Analysis',
        included: hasDna,
        detail: hasDna
          ? 'Includes your uploaded genetic findings paired with relevant CPIC Level A drug-gene guideline summaries.'
          : pgxGuidanceCount > 0
            ? `Genetic testing marked Not Tested (no DNA report uploaded). Notes ${pgxGuidanceCount} medication${pgxGuidanceCount === 1 ? '' : 's'} with published CPIC guidelines you can ask your clinician about testing.`
            : 'Genetic testing marked Not Tested (no DNA report uploaded). Upload a supported CYP450/PGx report in Step 2 to include personalized gene-drug analysis.',
      },
      {
        title: 'Statistical FDA Adverse Event (FAERS) & Reference Tables',
        included: medCount > 0,
        detail:
          'Organizes openFDA FAERS reporting patterns, disproportionality (PRR) metrics with causation caveats, and authoritative source citations.',
      },
      {
        title: 'Personalized Questions for Your Doctor or Pharmacist',
        included: medCount > 0,
        detail:
          'Printable, plain-English consultation questions tailored to your entered medications so you can make the most of your appointment.',
      },
    ];
  });

  // Active view tab (retained for advanced tools navigation)
  readonly activeTab = signal<TabView>('adjustments');

  // Main 3-Tab Patient-Centric Architecture (Matching Mockup)
  readonly activeMainTab = signal<'results' | 'info' | 'advanced'>('info');
  readonly wizardStep = signal<1 | 2 | 3 | 4>(1);
  readonly expandedFindings = signal<Record<string, boolean>>({});
  readonly showSideEffectPatterns = signal<boolean>(false);
  readonly showDoctorReportModal = signal<boolean>(false);
  readonly showSampleReportModal = signal<boolean>(false);
  readonly doctorReportViewMode = signal<'full_dossier' | 'patient_summary'>('full_dossier');
  readonly reportCopySuccess = signal<boolean>(false);
  readonly isGeneratingPdf = signal<boolean>(false);
  readonly pdfDownloadSuccess = signal<boolean>(false);
  readonly isUploadingAndAppending = signal<boolean>(false);
  readonly uploadStatusMessage = signal<string | null>(null);

  // Quick medicine addition fields for patient flow (Step 1)
  readonly quickMedName = signal<string>('');
  readonly quickMedDose = signal<string>('');
  readonly quickMedFreq = signal<string>('Once daily');
  readonly quickMedForm = signal<MedicationFormType>('pill');
  readonly showOptionalMedDetails = signal<boolean>(false);
  readonly availableMedForms: { type: MedicationFormType; label: string; icon: string }[] = [
    { type: 'pill', label: 'Pill', icon: 'medication' },
    { type: 'capsule', label: 'Capsule', icon: 'radio_button_checked' },
    { type: 'syrup', label: 'Syrup / Liquid', icon: 'water_drop' },
    { type: 'inhaler', label: 'Inhaler', icon: 'air' },
    { type: 'injection', label: 'Injection', icon: 'vaccines' },
    { type: 'cream', label: 'Topical / Cream', icon: 'sanitizer' },
    { type: 'patch', label: 'Patch', icon: 'healing' },
    { type: 'drops', label: 'Drops', icon: 'opacity' },
  ];

  // PRR Pharmacovigilance Sub-Tab
  readonly prrSubTab = signal<'multi_source' | 'patient_redflags' | 'calculator' | 'benchmarks' | 'scientific_papers'>('multi_source');
  readonly benchmarkSearchTerm = signal<string>('');
  readonly benchmarkClassFilter = signal<string>('all');
  readonly selectedBenchmark = signal<PublishedBenchmark | null>(null);

  // Interactive Evans PRR Calculator state
  readonly calcDrugName = signal<string>('Paroxetine');
  readonly calcA = signal<number>(177);
  readonly calcTotalDrug = signal<number>(7508);
  readonly calcC = signal<number>(1760);
  readonly calcTotalOther = signal<number>(772661);
  readonly calcPrrResult = computed(() => {
    return this.prrService.calculatePrrFromTotals(
      {
        targetEventCount: this.calcA(),
        targetTotalReports: this.calcTotalDrug(),
        comparatorEventCount: this.calcC(),
        comparatorTotalReports: this.calcTotalOther(),
      },
      this.calcDrugName(),
      'Reported Aggression / Violence (MedDRA PT Set)'
    );
  });

  readonly allBenchmarks = signal<PublishedBenchmark[]>(Object.values(PUBLISHED_BENCHMARKS));
  readonly filteredBenchmarks = computed(() => {
    const term = this.benchmarkSearchTerm().toLowerCase().trim();
    const cls = this.benchmarkClassFilter().toLowerCase();
    return this.allBenchmarks().filter((b) => {
      const matchTerm =
        !term ||
        b.generic.toLowerCase().includes(term) ||
        b.drug.toLowerCase().includes(term) ||
        b.class.toLowerCase().includes(term) ||
        (b.mechanism || '').toLowerCase().includes(term);
      const matchCls =
        cls === 'all' ||
        (cls === 'antidepressant' && b.class.toLowerCase().includes('antidepressant')) ||
        (cls === 'redflag' && b.isRedFlag) ||
        (cls === 'control' && !b.isRedFlag) ||
        (cls === 'sedative' && (b.class.toLowerCase().includes('hypnotic') || b.class.toLowerCase().includes('benzodiazepine')));
      return matchTerm && matchCls;
    });
  });

  // Live FDA FAERS / AEMS Benchmark and Calculator State
  readonly liveFaersBenchmarks = signal<LiveFaersPrrResult[]>([]);
  readonly isLoadingLiveBenchmarks = signal<boolean>(false);
  readonly liveBenchmarksError = signal<string | null>(null);
  readonly benchmarkDataSource = signal<'live_faers' | 'historical_2010'>('live_faers');
  readonly liveDbStats = signal<{
    totalReports: number;
    totalViolenceReports: number;
    lastUpdated: string;
    liveFaersApiKeyActive: boolean;
  } | null>(null);
  readonly isFetchingLiveCalc = signal<boolean>(false);
  readonly calcLiveStatusMsg = signal<string | null>(null);
  readonly activeLivePrrDetail = signal<LiveFaersPrrResult | null>(null);

  readonly filteredLiveBenchmarks = computed(() => {
    const term = this.benchmarkSearchTerm().toLowerCase().trim();
    const cls = this.benchmarkClassFilter().toLowerCase();
    return this.liveFaersBenchmarks().filter((b) => {
      const hist = b.historicalBenchmark;
      const matchTerm =
        !term ||
        b.generic.toLowerCase().includes(term) ||
        b.drug.toLowerCase().includes(term) ||
        (hist?.class || '').toLowerCase().includes(term) ||
        (hist?.mechanism || '').toLowerCase().includes(term);
      const matchCls =
        cls === 'all' ||
        (cls === 'antidepressant' && (hist?.class || '').toLowerCase().includes('antidepressant')) ||
        (cls === 'redflag' && b.isRedFlag) ||
        (cls === 'control' && !b.isRedFlag) ||
        (cls === 'sedative' &&
          ((hist?.class || '').toLowerCase().includes('hypnotic') ||
            (hist?.class || '').toLowerCase().includes('benzodiazepine')));
      return matchTerm && matchCls;
    });
  });

  readonly redFlaggedMedications = computed(() =>
    this.pgx.medicationPrrSummaries().filter((m) => m.isRedFlagged)
  );

  // Explorer sub-tab
  readonly explorerSubTab = signal<'profile_matrix' | 'prr_ror_graphs' | 'fda' | 'pharmgkb'>('profile_matrix');

  // Modal Dialog states
  readonly showPassphraseModal = signal<boolean>(false);
  readonly showAddMedModal = signal<boolean>(false);
  readonly showAddTreatmentModal = signal<boolean>(false);
  readonly showWorkspaceConfirmModal = signal<boolean>(false);
  readonly showCustomDnaModal = signal<boolean>(false);
  readonly showLoadRecordsModal = signal<boolean>(false);

  // Multi-PDF & Local Browser OCR upload & parsing states
  readonly stagedFiles = signal<
    {
      file?: File;
      name: string;
      size: number;
      type: string;
      textContent?: string;
      pdfExtraction?: PdfExtractionResult;
      usedLocalOcr?: boolean;
      ocrConfidence?: number;
      ocrWarnings?: string[];
    }[]
  >([]);
  readonly isDraggingOver = signal<boolean>(false);
  readonly isParsingDocuments = signal<boolean>(false);
  readonly extractionProgress = signal<{ page: number; total: number; stage: string; percent?: number } | null>(null);
  readonly pdfExtractionReviewNeeded = signal<{ fileName: string; unreadablePages: number[]; reasons: string[] }[]>([]);
  private currentExtractionToken: ExtractionCancellationToken | null = null;
  readonly parseError = signal<string | null>(null);
  readonly parsedResult = signal<ParsedPatientDocumentResult | null>(null);

  // Mandatory Clinical Verification gate for Local Browser OCR results
  readonly pendingOcrVerification = signal<PendingOcrVerificationState | null>(null);
  readonly ocrVerificationConfirmed = signal<boolean>(false);
  readonly modalOcrVerificationConfirmed = signal<boolean>(false);
  readonly showOcrRawTextEditor = signal<boolean>(false);
  readonly isReparsingOcrText = signal<boolean>(false);
  readonly stagedHasOcrDocuments = computed(() =>
    this.stagedFiles().some((f) => Boolean(f.usedLocalOcr || f.pdfExtraction?.ocrApplied))
  );
  readonly stagedOcrWarnings = computed(() =>
    this.stagedFiles().flatMap((f) =>
      (f.ocrWarnings ?? []).map((w) => `${f.name}: ${w}`)
    )
  );
  readonly pendingOcrSelectedMedCount = computed(() => {
    const state = this.pendingOcrVerification();
    if (!state) return 0;
    return state.selectedMedIndices.filter(Boolean).length;
  });
  readonly pendingOcrSelectedVariantCount = computed(() => {
    const state = this.pendingOcrVerification();
    if (!state) return 0;
    return state.selectedVariantIndices.filter(Boolean).length;
  });
  readonly pendingOcrSelectedAdrCount = computed(() => {
    const state = this.pendingOcrVerification();
    if (!state) return 0;
    return state.selectedAdrIndices.filter(Boolean).length;
  });
  readonly patientAdverseReactions = computed(() => this.pgx.confirmedAdverseReactions());
  readonly confirmedAdverseReactionsCount = computed(
    () => this.patientAdverseReactions().filter((r) => r.confirmed).length
  );
  readonly adrEntryForm: FormGroup = this.fb.group({
    suspectedDrug: ['', Validators.required],
    reactionSummary: ['', Validators.required],
    severity: ['serious', Validators.required],
  });
  readonly activeSampleBundle = signal<'multi_pathway' | 'cardio' | 'oncology' | 'pain' | 'ssri' | null>(null);
  readonly lastAppliedOutcome = signal<{
    isDifferentPatient: boolean;
    clearedPrevious: boolean;
    message: string;
    patientName: string;
    patientDob?: string;
    patientAge?: number;
    patientGender?: string;
    mrn?: string;
  } | null>(null);

  // openFDA Explorer search
  readonly fdaSearchQuery = signal<string>('Warfarin');
  readonly fdaSearchResults = signal<OpenFdaReport | null>(null);
  readonly fdaSearchLabel = signal<OpenFdaLabel | null>(null);
  readonly isSearchingFda = signal<boolean>(false);
  readonly fdaSearchError = signal<string | null>(null);

  // PharmGKB Explorer search
  readonly pharmGkbSearchGene = signal<string>('CYP2C19');
  readonly pharmGkbSearchDrug = signal<string>('clopidogrel');
  readonly pharmGkbSearchResults = signal<PharmGkbResponse | null>(null);
  readonly isSearchingPharmGkb = signal<boolean>(false);
  readonly pharmGkbSearchError = signal<string | null>(null);

  // ClinPGx REST API (https://api.clinpgx.org/swagger/) Live Explorer State
  readonly clinPgxSearchDrug = signal<string>('clopidogrel');
  readonly clinPgxSearchGene = signal<string>('CYP2C19');
  readonly clinPgxResults = signal<ClinPgxGuideline[]>([]);
  readonly isSearchingClinPgx = signal<boolean>(false);
  readonly clinPgxSearchError = signal<string | null>(null);
  readonly cpicCatalogSearch = signal<string>('');
  readonly selectedClinPgxGuideline = signal<ClinPgxGuideline | null>(null);

  // Section 2 "Add records": Visual Auto-Complete FDA Medication Search State
  readonly recordMedSearchQuery = signal<string>('');
  readonly recordMedSuggestions = signal<FdaMedicationSuggestion[]>([]);
  readonly showRecordMedSuggestions = signal<boolean>(false);
  readonly isSearchingFdaMeds = signal<boolean>(false);
  readonly recordMedSearchStatus = signal<string | null>(null);
  readonly selectedSuggestionIndex = signal<number>(-1);
  private recordMedSearchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  // Reactive Forms
  readonly medForm: FormGroup = this.fb.group({
    name: ['', Validators.required],
    genericName: ['', Validators.required],
    dose: ['', Validators.required],
    frequency: ['Once daily', Validators.required],
    route: ['Oral', Validators.required],
    indication: ['', Validators.required],
  });

  readonly treatmentForm: FormGroup = this.fb.group({
    treatment: ['', Validators.required],
    year: [new Date().getFullYear().toString(), Validators.required],
    adverseEffect: ['', Validators.required],
    severity: ['Moderate', Validators.required],
    notes: [''],
  });

  readonly passphraseInput = signal<string>('');
  readonly rawDnaInput = signal<string>('');
  readonly uploadSuccessMsg = signal<string | null>(null);

  // Computed state
  readonly isEncrypted = computed(() => this.crypto.isEncrypted());
  readonly patient = computed(() => this.pgx.patientProfile());
  readonly variants = computed(() => this.pgx.detectedVariants());
  readonly medications = computed(() => this.pgx.currentMedications());
  readonly currentMedications = computed<UserConfirmedMedication[]>(() => this.pgx.currentMedications());
  readonly priorTreatments = computed(() => this.pgx.priorTreatments());
  readonly analysis = computed(() => this.pgx.analysisResult());
  readonly isAnalyzing = computed(() => this.pgx.isAnalyzing());

  readonly summaryPacket = computed(() => this.pgx.summaryPacket());
  readonly sourceAvailableCount = computed(() => {
    return this.summaryPacket().confirmedMedications.filter(
      (m) => m.factualStatus === 'source_available'
    ).length;
  });

  // Contraindicated / Red-flagged medications state
  readonly contraindicatedMedications = computed(() => this.pgx.contraindicatedMedications());
  readonly contraindicatedMedicationsCount = computed(() => this.pgx.contraindicatedMedicationsCount());
  readonly highRiskCount = computed(() => this.contraindicatedMedicationsCount());
  readonly contraindicatedMedicationNames = computed(() => this.pgx.contraindicatedMedicationNames());

  // Patient enzyme metabolism profile (CYP2C19, CYP2D6, CYP2C9, CYP2B6, CYP3A4, CYP3A5, CYP1A2, SLCO1B1, DPYD, TPMT)
  readonly patientEnzymeMetabolism = computed(() => this.pgx.patientEnzymeMetabolism());
  readonly enzymeGenes = ['CYP2C19', 'CYP2D6', 'CYP2C9', 'SLCO1B1', 'DPYD', 'TPMT'] as const;
  readonly step3SummaryGenes = computed<string[]>(() => {
    const base = ['CYP2C19', 'CYP2D6', 'CYP2C9'];
    const meta = this.patientEnzymeMetabolism();
    const extras = Object.values(meta)
      .filter((e) => e.isDefective && !base.includes(e.gene))
      .map((e) => e.gene);
    return [...base, ...extras];
  });

  readonly hasGeneticProfile = computed<boolean>(() => {
    return (
      this.pgx.laboratoryFindings().length > 0 ||
      this.variants().length > 0 ||
      Object.keys(this.pgx.customEnzymeMetabolism()).length > 0
    );
  });

  readonly doctorReportCypTiles = computed<
    { gene: string; genotype: string; phenotype: string; isDefective: boolean; detail: string }[]
  >(() => {
    if (!this.hasGeneticProfile()) return [];
    const tiles: { gene: string; genotype: string; phenotype: string; isDefective: boolean; detail: string }[] = [];
    const seen = new Set<string>();

    for (const lf of this.pgx.laboratoryFindings()) {
      const gene = (lf.gene || '').trim().toUpperCase();
      if (!gene || seen.has(gene)) continue;
      seen.add(gene);
      const norm = normalizeEnzymePhenotype(lf.reportedPhenotype, lf.reportedGenotype, gene);
      tiles.push({
        gene,
        genotype: lf.reportedGenotype || norm.genotype || '',
        phenotype: lf.reportedPhenotype || norm.phenotype,
        isDefective: norm.isDefective,
        detail: lf.labName ? `Reported by ${lf.labName}` : 'Laboratory-reported result',
      });
    }

    if (tiles.length === 0) {
      for (const entry of Object.values(this.patientEnzymeMetabolism())) {
        if (!entry.isDefective && entry.source === 'Standard Functional Clearance') continue;
        const gene = entry.gene.toUpperCase();
        if (seen.has(gene)) continue;
        seen.add(gene);
        tiles.push({
          gene,
          genotype: entry.genotype || '',
          phenotype: entry.phenotype,
          isDefective: entry.isDefective,
          detail: entry.source || 'Documented pharmacogenomic profile',
        });
      }
    }

    return tiles.slice(0, 6);
  });

  isEnzymeTested(gene: string): boolean {
    const raw = this.patientEnzymeMetabolism()[gene];
    return Boolean(
      raw &&
        raw.source !== 'Not Tested' &&
        raw.source !== 'Standard Functional Clearance' &&
        raw.phenotype !== 'Not Tested'
    );
  }

  getEnzymeMetabolism(gene: string) {
    const raw = this.patientEnzymeMetabolism()[gene];
    const roleLabel = getGeneFunctionalRoleLabel(gene);
    if (raw) {
      if (raw.phenotype === 'Not Tested') {
        return {
          ...raw,
          gene,
          phenotype: 'Not Tested',
          genotype: 'Not Tested',
          isDefective: false,
          geneRoleLabel: roleLabel,
        };
      }
      const norm = normalizeEnzymePhenotype(raw.phenotype, raw.genotype, gene);
      return {
        ...raw,
        phenotype: norm.phenotype,
        genotype: norm.genotype || '',
        isDefective: norm.isDefective,
        geneRoleLabel: roleLabel,
      };
    }
    return {
      gene,
      phenotype: 'Not Tested',
      genotype: 'Not Tested',
      isDefective: false,
      source: 'Not Tested',
      geneRoleLabel: roleLabel,
    };
  }

  onMetabolismChange(gene: string, phenotype: string) {
    const norm = normalizeEnzymePhenotype(phenotype, undefined, gene);
    this.pgx.setPatientEnzymeMetabolism(gene, norm.phenotype, norm.genotype);
  }

  // --- Plain-Language Patient Guide Dynamic Computeds ---
  readonly patientDefectiveEnzymes = computed(() => {
    return Object.values(this.patientEnzymeMetabolism()).filter((e) => e.isDefective);
  });

  readonly patientDefectiveEnzymesSummary = computed(() => {
    if (!this.hasGeneticProfile()) {
      return 'Not Tested (No DNA / CYP450 Report Uploaded)';
    }
    const altered = this.patientDefectiveEnzymes();
    if (altered.length === 0) return 'Standard metabolic clearance (Normal Metabolizer)';
    return altered.map((e) => `${e.gene} (${e.phenotype})`).join(' and ');
  });

  readonly patientPlainLanguageTakeaway1 = computed(() => {
    const hasDna = this.hasGeneticProfile();
    const altered = this.patientDefectiveEnzymes();
    const meds = this.currentMedications();
    const contraMeds = this.contraindicatedMedications();
    const targetMeds = contraMeds.length > 0 ? contraMeds.map((m) => m.medication.name) : meds.map((m) => m.name);

    if (!hasDna) {
      if (targetMeds.length > 0) {
        return `No CYP450 or pharmacogenomic DNA report has been uploaded yet, so your individual liver-enzyme clearance speeds are currently untested. Your medications (${targetMeds.join(', ')}) have still been screened for FDA FAERS adverse-event signals and drug-drug interactions. Consider asking your doctor about ordering a clinical CYP450 pharmacogenomic panel (such as OneOme or GeneSight) before making dosing changes.`;
      }
      return 'No DNA report or active medications recorded yet. Upload a DNA test or clinic summary in Step 1, or skip straight to Step 2 to enter your prescriptions and screen for FDA safety signals and drug interactions.';
    }

    if (altered.length > 0 && targetMeds.length > 0) {
      return `Your DNA report shows you have inherited genetic variations in your liver enzymes (specifically ${altered.map((e) => `${e.gene} [${e.phenotype}]`).join(', ')}). Because these enzymes work at altered clearance speed, your body clears ${targetMeds.join(' and ')} differently than average. A standard dose can remain in your bloodstream longer and accumulate to levels typically seen with higher dosages.`;
    } else if (altered.length > 0) {
      return `Your DNA report shows you have inherited genetic variations in your liver enzymes (specifically ${altered.map((e) => `${e.gene} [${e.phenotype}]`).join(', ')}). While no active prescription medications are recorded currently, any future prescriptions cleared by these specific enzyme pathways should be carefully evaluated by your doctor or pharmacist prior to initiation.`;
    } else if (targetMeds.length > 0) {
      return `Your DNA report indicates normal or standard baseline metabolic clearance across tested liver enzymes for your active medications (${targetMeds.join(', ')}). Continue to take as directed by your physician and discuss any unusual symptoms during your appointments.`;
    }
    return 'No active medications or DNA variants recorded yet. Upload your DNA profile or records in Step 1 to screen for precision dosing and safety guidance.';
  });

  readonly patientPlainLanguageTakeaway2 = computed(() => {
    const meds = this.currentMedications();
    if (meds.length >= 2) {
      return `Your active medications (${meds.map((m) => m.name).join(', ')}) rely on liver enzyme pathways for clearance. When multiple medicines are taken concurrently, they can compete for the same metabolic pathways, further slowing clearance and increasing the chance of drug accumulation and adverse reactions.`;
    } else if (meds.length === 1) {
      return `Your medication (${meds[0].name}) relies on hepatic enzymes for breakdown. Informing all members of your healthcare team of any new prescriptions, over-the-counter drugs, or nutritional supplements ensures no competing interactions occur.`;
    }
    return 'When multiple medications are prescribed, they can compete for shared enzyme pathways in the liver. Keeping an organized, up-to-date medication list helps your doctor and pharmacist prevent competitive metabolic slowdowns.';
  });

  readonly patientPlainLanguageTakeaway3 = computed(() => {
    const meds = this.currentMedications();
    if (meds.length > 0) {
      return `Do not stop taking ${meds.map((m) => m.name).join(' or ')} on your own. Abruptly stopping psychiatric, blood pressure, or cardiovascular medications can cause serious withdrawal symptoms or rebound physiological effects. Any dosage modifications must be done gradually with a doctor-guided tapering schedule.`;
    }
    return 'Important: Never start or stop prescription medications without consulting your healthcare provider. Any medication change should be guided by a doctor-designed tapering plan.';
  });

  readonly visualStep1Meds = computed(() => {
    const meds = this.currentMedications();
    if (meds.length === 0) return 'No active medications recorded';
    return meds.map((m) => `${m.name}${m.dose ? ' ' + m.dose : ''}`).join(', ');
  });

  readonly visualStep2Enzymes = computed(() => {
    if (!this.hasGeneticProfile()) return 'Not Tested (No DNA / CYP450 report uploaded yet)';
    const altered = this.patientDefectiveEnzymes();
    if (altered.length === 0) return 'All tested CYP enzymes running at standard clearance speed (Normal Metabolizer)';
    return altered.map((e) => `${e.gene} running at altered speed (${e.phenotype})`).join(' • ');
  });

  readonly visualStep3Outcome = computed(() => {
    const hasDna = this.hasGeneticProfile();
    const altered = this.patientDefectiveEnzymes();
    const meds = this.currentMedications();
    if (meds.length === 0 && !hasDna) {
      return 'Enter active medications and laboratory documents to screen for metabolic conflicts';
    }
    if (!hasDna && meds.length > 0) {
      return 'Screened via FDA FAERS safety signals & drug-drug interactions (DNA metabolism not yet tested)';
    }
    if (meds.length === 0) {
      return altered.length > 0
        ? 'DNA profile establishes baseline for precision prescribing of future medications'
        : 'Standard baseline genetic profile recorded for future reference';
    }
    if (altered.length > 0) {
      return 'Altered clearance rate → potential drug accumulation → heightened side effect surveillance warranted';
    }
    return 'Standard metabolic breakdown rate → regular therapeutic dosing and surveillance';
  });

  readonly patientDiscussionQuestionsList = computed(() => {
    const hasDna = this.hasGeneticProfile();
    const altered = this.patientDefectiveEnzymes();
    const meds = this.currentMedications();
    const questions: string[] = [];

    // Q1
    if (!hasDna) {
      if (meds.length > 0) {
        questions.push(
          `Doctor, I have not had a CYP450 pharmacogenomic DNA test yet. Because I am taking ${meds.map((m) => m.name).join(' and ')}, would ordering a clinical CYP450 pharmacogenomic panel (such as OneOme, GeneSight, or a hospital lab panel) help verify whether my body metabolizes these medications safely?`
        );
      } else {
        questions.push(
          'Doctor, I have not had a CYP450 pharmacogenomic DNA test yet. Would ordering a clinical pharmacogenomic panel help guide safe selection and dosing of future prescriptions?'
        );
      }
    } else if (meds.length > 0 && altered.length > 0) {
      questions.push(
        `Doctor, my pharmacogenomic test shows I have altered metabolism for ${altered.map((e) => e.gene).join(', ')}. Does this mean I am breaking down ${meds.map((m) => m.name).join(' and ')} slower than normal?`
      );
    } else if (altered.length > 0) {
      questions.push(
        `Doctor, my pharmacogenomic test shows I have altered metabolism for ${altered.map((e) => e.gene).join(', ')}. How should these findings guide our selection and initial dosing of any future therapies?`
      );
    } else if (meds.length > 0) {
      questions.push(
        `Doctor, my test shows standard metabolic clearance for ${meds.map((m) => m.name).join(' and ')}. Does my current dosage remain optimal for my treatment goals?`
      );
    } else {
      questions.push(
        'Doctor, my pharmacogenomic report indicates standard baseline metabolic clearance. What clinical scenarios would warrant specific gene-drug reviews in the future?'
      );
    }

    // Q2
    if (meds.length >= 2) {
      questions.push(
        `Since I take multiple medications (${meds.map((m) => m.name).join(', ')}), could taking them together cause them to compete for the same enzyme pathways and build up to higher levels?`
      );
    } else if (!hasDna) {
      questions.push(
        'Are there specific high-risk medication classes, OTC drugs, or supplements I should avoid or monitor closely alongside my current regimen?'
      );
    } else {
      questions.push(
        'Are there specific high-risk medication classes, OTC drugs, or supplements I should avoid given my genetic metabolic profile?'
      );
    }

    // Q3
    if (!hasDna) {
      questions.push(
        'Based on the FDA FAERS adverse-event signals and drug interaction screening in this packet, would a different dose or an alternative medication be worth discussing?'
      );
    } else {
      questions.push(
        'Would a lower dose or an alternative medication that uses a different clearance pathway be safer for my genetic profile?'
      );
    }

    // Q4
    questions.push(
      'If we ever decide to adjust or stop my medications, can we design a slow, gradual tapering schedule to protect me from withdrawal symptoms?'
    );

    return questions;
  });

  /**
   * Doctor-facing questions tailored strictly to uploaded data.
   * When no CYP450 / pharmacogenomic data is present, omits all genetic/DNA questions.
   */
  readonly doctorReportQuestionsList = computed<string[]>(() => {
    if (this.hasGeneticProfile()) {
      return this.patientDiscussionQuestionsList();
    }

    const meds = this.currentMedications();
    const flaggedMeds = this.contraindicatedMedications().map((c) => c.medication.name);
    const questions: string[] = [];

    if (flaggedMeds.length > 0) {
      questions.push(
        `FDA adverse event records show a disproportionately higher rate of serious side-effect reports for ${flaggedMeds.join(' and ')} compared to the baseline average across other prescription drugs. Are there specific warning signs or symptoms I should watch for closely?`
      );
    } else if (meds.length > 0) {
      questions.push(
        `Are my current dosages and schedules for ${meds.map((m) => m.name).join(' and ')} still the safest and most effective fit for my treatment goals?`
      );
    } else {
      questions.push(
        'Are there specific medication safety warnings or side-effect patterns I should review before starting any new prescriptions?'
      );
    }

    if (meds.length >= 2) {
      questions.push(
        `Since I take multiple medications (${meds.map((m) => m.name).join(', ')}), could any of them interact with each other or add to overlapping side effects?`
      );
    } else {
      questions.push(
        'Are there specific prescription drugs, over-the-counter medicines, or supplements I should avoid taking alongside my current regimen?'
      );
    }

    questions.push(
      'Based on the FDA safety signals and drug-interaction screening in this report, would a dose adjustment or an alternative medication be worth discussing?'
    );

    questions.push(
      'If we ever decide to adjust or stop any of my medications, can we design a slow, gradual tapering schedule to protect me from withdrawal symptoms?'
    );

    return questions;
  });

  // --- Patient-Centric Visual Dashboard Computeds & Methods (Mockup Alignment) ---
  readonly loadedDnaReportsCount = computed(() => {
    return this.loadedDocuments().filter(
      (d) =>
        d.type === 'pharmacogenomics_report' ||
        /gene|dna|pgx|cyp|variant|panel|oneome|rightmed|genesight|invitae|23andme|ancestry|eikelenboom/i.test(d.name)
    ).length;
  });

  readonly loadedMedicalRecordsCount = computed(() => {
    return this.loadedDocuments().filter(
      (d) =>
        d.type === 'medical_record' ||
        !/gene|dna|pgx|cyp|variant|panel|oneome|rightmed|genesight|invitae|23andme|ancestry|eikelenboom/i.test(d.name)
    ).length;
  });

  readonly displayDnaReportsCount = computed(() => {
    const fromDocs = this.loadedDnaReportsCount();
    if (fromDocs > 0) return fromDocs;
    return this.variants().length > 0 ? 1 : 0;
  });

  readonly displayMedicalRecordsCount = computed(() => {
    const fromDocs = this.loadedMedicalRecordsCount();
    if (fromDocs > 0) return fromDocs;
    return (this.patient() || this.priorTreatments().length > 0) ? 1 : 0;
  });

  readonly displayCurrentMedsCount = computed(() => this.currentMedications().length);

  /**
   * Shared 5-category clinical evidence summary consumed identically by the free
   * screening dashboard and the paid Physician Discussion Packet PDF.
   */
  readonly clinicalEvidenceSummary = computed<ClinicalEvidenceSummary>(() => {
    const meds = this.currentMedications();
    const resolvedGenes = this.pgx.resolvedPharmacogenes();
    const hasUploadedGeneticData = this.hasGeneticProfile();
    const detectedInteractions = this.dis.screeningReport().detectedInteractions || [];
    const prrSummaries = this.pgx.medicationPrrSummaries();
    const packetMeds = this.summaryPacket().confirmedMedications || [];

    const faersByMedication: Record<string, LiveFaersPrrResult | null> = {};
    const publishedBenchmarksByMedication: Record<string, PublishedBenchmark | null> = {};
    const fdaLabelWarningsByMedication: Record<string, string | null> = {};

    for (const m of meds) {
      const medLow = (m.name || '').trim().toLowerCase();
      const genLow = (m.genericName || '').trim().toLowerCase();
      const canonicalKey = normalizeDrugGenericKey(m.genericName || m.name);

      const prrSummary = prrSummaries.find(
        (s) =>
          s.medicationName?.toLowerCase() === medLow ||
          (genLow && s.genericName?.toLowerCase() === genLow) ||
          normalizeDrugGenericKey(s.genericName || s.medicationName || '') === canonicalKey
      );
      if (prrSummary?.livePrrResult) {
        faersByMedication[canonicalKey] = prrSummary.livePrrResult;
        faersByMedication[medLow] = prrSummary.livePrrResult;
      }

      const bench = this.prrService.findBenchmark(genLow || medLow);
      if (bench) {
        publishedBenchmarksByMedication[canonicalKey] = bench;
        publishedBenchmarksByMedication[medLow] = bench;
      }

      const matchedPacketMed = packetMeds.find(
        (pm) =>
          pm.medication?.id === m.id ||
          pm.medication?.name?.toLowerCase() === medLow ||
          normalizeDrugGenericKey(pm.medication?.genericName || pm.medication?.name || '') === canonicalKey
      );
      const boxed =
        matchedPacketMed?.contraindicationStatus?.boxedWarningSummary ||
        matchedPacketMed?.fdaLabel?.boxedWarning ||
        null;
      if (boxed) {
        fdaLabelWarningsByMedication[canonicalKey] = String(boxed);
        fdaLabelWarningsByMedication[medLow] = String(boxed);
      }
    }

    return buildClinicalEvidenceSummary({
      medications: meds.map((m) => ({
        name: m.name,
        genericName: m.genericName,
        dosage: m.dose,
        status: (m as any).status,
        indication: m.indication,
      })),
      resolvedGenes,
      hasUploadedGeneticData,
      detectedInteractions,
      confirmedAdverseReactions: this.pgx.confirmedAdverseReactions(),
      faersByMedication,
      publishedBenchmarksByMedication,
      fdaLabelWarningsByMedication,
    });
  });

  readonly clinicalTierReport = computed<ClinicalTierClassificationReport>(() => {
    const meds = this.currentMedications();
    const resolvedGenes = this.pgx.resolvedPharmacogenes();
    const hasUploadedGeneticData = this.hasGeneticProfile();
    const evidenceSummary = this.clinicalEvidenceSummary();
    return buildClinicalTierClassification({
      medications: meds.map((m) => ({
        name: m.name,
        genericName: m.genericName,
        dosage: m.dose,
        status: (m as any).status,
        indication: m.indication,
      })),
      evidenceSummary,
      resolvedGenes,
      hasUploadedGeneticData,
      confirmedAdverseReactions: this.pgx.confirmedAdverseReactions(),
    });
  });

  readonly unifiedDetailedFindings = computed<UnifiedDetailedSafetyFindingsView>(() => {
    return buildUnifiedDetailedSafetyFindings(this.clinicalTierReport());
  });

  readonly extractedRecordsConfirmed = signal<boolean>(false);
  readonly expandedTierMedKey = signal<string | null>(null);
  readonly showSeriousRisksPaywallModal = signal<boolean>(false);
  readonly dismissedSeriousRisksModalSignature = signal<string | null>(null);

  toggleTierMedDetails(drugKey: string): void {
    if (!this.payment.canAccessFullReport()) {
      this.openSeriousRisksPaywallModal();
      return;
    }
    this.expandedTierMedKey.update((cur) => (cur === drugKey ? null : drugKey));
  }

  openSeriousRisksPaywallModal(): void {
    this.showSeriousRisksPaywallModal.set(true);
  }

  dismissSeriousRisksPaywallModal(): void {
    const sig = this.seriousRisksPaywallSummary().signature;
    this.dismissedSeriousRisksModalSignature.set(sig);
    this.showSeriousRisksPaywallModal.set(false);
  }

  proceedToCheckoutFromSeriousRisksModal(): void {
    this.dismissSeriousRisksPaywallModal();
    this.proceedToStripeCheckout('serious_risks_modal');
  }

  confirmExtractedRecords(): void {
    this.extractedRecordsConfirmed.set(true);
  }

  toggleAdverseReactionConfirmation(id: string, event: Event): void {
    const checked = Boolean((event.target as HTMLInputElement).checked);
    this.pgx.confirmAdverseReaction(id, checked);
  }

  removeAdverseReactionRecord(id: string): void {
    this.pgx.removeConfirmedAdverseReaction(id);
  }

  submitManualAdverseReaction(): void {
    if (this.adrEntryForm.invalid) return;
    const raw = this.adrEntryForm.value;
    const drug = String(raw.suspectedDrug || '').trim();
    const reaction = String(raw.reactionSummary || '').trim();
    const severity = raw.severity === 'moderate' ? 'moderate' : raw.severity === 'mild' ? 'mild' : 'serious';
    if (!drug || !reaction) return;
    this.pgx.addConfirmedAdverseReaction({
      id: `adr-manual-${Date.now().toString(36)}`,
      drugName: drug,
      genericName: normalizeDrugGenericKey(drug) || drug.toLowerCase(),
      reaction,
      severity,
      confirmed: true,
      sourceDocumentName: 'Patient-Confirmed Clinical History',
    });
    this.adrEntryForm.reset({ suspectedDrug: '', reactionSummary: '', severity: 'serious' });
  }

  getMedicationTierSummary(med: Medication): MedicationTierSummary | null {
    const norm = normalizeDrugGenericKey(med.genericName || med.name);
    const nameLow = med.name.toLowerCase().trim();
    return (
      this.clinicalTierReport().medications.find(
        (m) =>
          (norm && m.activeIngredient.toLowerCase() === norm.toLowerCase()) ||
          m.drugName.toLowerCase().trim() === nameLow
      ) ?? null
    );
  }

  getTierBadgeClasses(tier: ClinicalEvidenceTier): {
    badge: string;
    border: string;
    bg: string;
    text: string;
    dot: string;
  } {
    switch (tier) {
      case 'RED':
        return {
          badge: 'bg-rose-900 text-white border-rose-950',
          border: 'border-rose-400',
          bg: 'bg-rose-50/80',
          text: 'text-rose-950',
          dot: 'bg-rose-800',
        };
      case 'HIGH_PRIORITY_ALERT':
        return {
          badge: 'bg-red-600 text-white border-red-700',
          border: 'border-red-400',
          bg: 'bg-red-50/85',
          text: 'text-red-900',
          dot: 'bg-red-600',
        };
      case 'ORANGE':
        return {
          badge: 'bg-orange-600 text-white border-orange-700',
          border: 'border-orange-300',
          bg: 'bg-orange-50/70',
          text: 'text-orange-900',
          dot: 'bg-orange-500',
        };
      case 'YELLOW':
        return {
          badge: 'bg-amber-500 text-slate-950 border-amber-600',
          border: 'border-amber-300',
          bg: 'bg-amber-50/70',
          text: 'text-amber-900',
          dot: 'bg-amber-500',
        };
      case 'GRAY':
        return {
          badge: 'bg-slate-600 text-white border-slate-700',
          border: 'border-slate-300',
          bg: 'bg-slate-50',
          text: 'text-slate-700',
          dot: 'bg-slate-500',
        };
      case 'GREEN':
      default:
        return {
          badge: 'bg-emerald-700 text-white border-emerald-800',
          border: 'border-emerald-300',
          bg: 'bg-emerald-50/60',
          text: 'text-emerald-900',
          dot: 'bg-emerald-600',
        };
    }
  }

  getTierMeta(tier: ClinicalEvidenceTier) {
    return TIER_METADATA[tier];
  }

  readonly patientDnaFindings = computed<PatientFriendlyDnaFinding[]>(() => {
    if (!this.hasGeneticProfile()) return [];

    const summary = this.clinicalEvidenceSummary();
    return summary.actionablePharmacogenomicGuidance.map((item) => {
      const id = `dna-${item.medicationName.toLowerCase().replace(/[^a-z0-9]/g, '')}-${item.gene.toLowerCase()}`;
      return {
        id,
        medicineName: item.medicationName,
        genericName: item.genericKey,
        badgeLabel: item.actionBadgeLabel,
        simpleHeadline: `${item.gene} (${item.phenotype}${item.genotype && item.genotype !== 'Not Tested' ? ', ' + item.genotype : ''}) — ${item.clinicalImplications}`,
        questionType: 'Ask your prescriber or pharmacist',
        questionPrompt:
          item.clinicalActionTier === 'contraindicated' || item.clinicalActionTier === 'avoid_or_alternative'
            ? `Should we select an alternative therapy based on my ${item.gene} ${item.phenotype} result?`
            : `Does my ${item.gene} ${item.phenotype} result warrant a dose adjustment or alternative choice?`,
        drawerTitle: 'View drug-specific CPIC/FDA pharmacogenomic guidance',
        gene: item.gene,
        geneRoleLabel: item.geneRoleLabel,
        phenotype: item.phenotype,
        genotype: item.genotype,
        clinicalActionTier: item.clinicalActionTier,
        isAbsoluteContraindication: item.isAbsoluteContraindication,
        plainPhenotypeDescription: item.mechanismSummary,
        whatItMeans: item.clinicalImplications,
        clinicalGuidance: item.prescribingGuidance,
        cpicClassification: `${item.guidelineCitation} (${item.guidelineVersion}) · ${item.fdaLabelReference}`,
      };
    });
  });

  readonly patientInteractionFindings = computed<PatientFriendlyInteractionFinding[]>(() => {
    const summary = this.clinicalEvidenceSummary();
    return summary.establishedDrugInteractions.map((inter) => {
      const isContra = inter.classification === 'contraindication';
      return {
        id: `ddi-${inter.id}`,
        medicineA: inter.drugA,
        medicineB: inter.drugB,
        medicineNames: `${inter.drugA} + ${inter.drugB}`,
        badgeLabel: isContra
          ? 'Absolute Contraindication · Established DDI'
          : `${inter.classificationLabel} · Established DDI`,
        simpleHeadline: inter.title,
        questionType: 'Ask your prescriber or pharmacist',
        questionPrompt: isContra
          ? 'This combination is listed as contraindicated — should one of these medicines be replaced?'
          : 'This combination carries an FDA prescribing warning/precaution — what monitoring or alternative is safest for me?',
        drawerTitle: 'View interaction mechanism & FDA prescribing citation',
        severity: isContra
          ? 'Contraindicated (Avoid Combination)'
          : `${inter.classificationLabel} (${inter.severity.toUpperCase()})`,
        classification: inter.classification,
        classificationLabel: inter.classificationLabel,
        plainExplanation: inter.mechanism,
        warningSigns: inter.clinicalConsequences,
        suggestedAction: inter.recommendedAction,
        evidenceCitation: inter.evidenceCitation,
      };
    });
  });

  readonly patientPrrOnlyFindings = computed(() => {
    const dnaMeds = new Set(this.patientDnaFindings().map((d) => d.medicineName.toLowerCase()));
    const signals = this.clinicalEvidenceSummary().statisticalPharmacovigilanceSignals;

    return signals
      .filter((sig) => !dnaMeds.has(sig.medicationName.toLowerCase()))
      .map((sig) => {
        const d = sig.disclosure;
        const ct = d.contingencyTable;
        const prrCiStr =
          sig.prrLowerCi !== null && sig.prrUpperCi !== null
            ? ` (95% CI: ${sig.prrLowerCi.toFixed(2)}–${sig.prrUpperCi.toFixed(2)})`
            : '';
        const rorStr =
          sig.ror !== null
            ? `ROR: ${sig.ror.toFixed(2)}x${
                sig.rorLowerCi !== null && sig.rorUpperCi !== null
                  ? ` (95% CI: ${sig.rorLowerCi.toFixed(2)}–${sig.rorUpperCi.toFixed(2)})`
                  : ''
              }`
            : undefined;
        return {
          id: `prr-${sig.medicationName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          medicineName: sig.medicationName,
          genericName: sig.genericKey,
          badgeLabel: `Statistical Pharmacovigilance Signal · ${sig.provenanceLabel}`,
          prrValue: sig.prr,
          chiSquare: sig.chiSquare ?? undefined,
          explanation: `${sig.medicationName} shows a spontaneous reporting disproportionality signal in ${sig.provenanceLabel} (PRR ${sig.prr.toFixed(2)}x${prrCiStr}${sig.chiSquare != null ? `, Yates χ² = ${sig.chiSquare.toFixed(1)}` : ''}, n = ${sig.caseCountA} suspect reports). This reflects higher reporting frequency among submitted reports relative to the comparator cohort, NOT an incidence rate or individual clinical risk.`,
          contextNote: d.interpretationGuardrail,
          prrDetails: `PRR: ${sig.prr.toFixed(2)}x${prrCiStr}${sig.chiSquare != null ? ` • Yates χ²: ${sig.chiSquare.toFixed(1)}` : ''} • Cases (a): ${sig.caseCountA}`,
          rorDetails: rorStr,
          isWarningOnly: true,
          provenanceLabel: sig.provenanceLabel,
          isVerifiedLiveFaers: sig.isVerifiedLiveFaers,
          adverseEventDefinition: d.adverseEventDefinition,
          dataPeriod: d.dataPeriod,
          comparatorDefinition: d.comparatorDefinition,
          suspectDrugCriteria: d.suspectDrugCriteria,
          calculationMethod: d.calculationMethod,
          contingencySummary: ct
            ? `2×2 Contingency Table: a = ${ct.a.toLocaleString()}, b = ${ct.b.toLocaleString()}, c = ${ct.c.toLocaleString()}, d = ${ct.d.toLocaleString()} (Target N = ${ct.targetTotal.toLocaleString()}; Comparator N = ${ct.comparatorTotal.toLocaleString()})`
            : '2×2 contingency table unavailable.',
        };
      });
  });

  readonly totalAttentionCount = computed(() => {
    return this.unifiedDetailedFindings().totalFlaggedFindings;
  });

  getDnaFindingRedFlag(finding: PatientFriendlyDnaFinding): {
    isRedFlag: boolean;
    isContraindicated: boolean;
    isHighPrioritySafetyAlert: boolean;
    isDualMetabolicAdrContraindicated: boolean;
    categoryBadge: string;
    explanation: string;
    hasHighPrrRor: boolean;
    prrDetails?: string;
    rorDetails?: string;
  } {
    const medName = finding.medicineName.toLowerCase();
    const genName = (finding.genericName || '').toLowerCase();
    const canonicalKey = normalizeDrugGenericKey(finding.genericName || finding.medicineName);
    const pgxEval = evaluateDrugSpecificPgx(
      finding.medicineName,
      finding.genericName,
      this.pgx.resolvedPharmacogenes()
    );
    const tierMed = this.clinicalTierReport().medications.find(
      (m) =>
        (canonicalKey && m.activeIngredient.toLowerCase() === canonicalKey.toLowerCase()) ||
        m.drugName.toLowerCase().trim() === medName
    );
    const sig = this.clinicalEvidenceSummary().statisticalPharmacovigilanceSignals.find(
      (s) =>
        s.genericKey === canonicalKey ||
        s.medicationName.toLowerCase() === medName ||
        (genName && s.genericKey === genName)
    );

    const hasHighPrrRor = Boolean(sig);
    const isContraindicated = Boolean(
      tierMed?.isContraindicated || pgxEval?.clinicalActionTier === 'contraindicated'
    );
    const isHighPrioritySafetyAlert = Boolean(
      !isContraindicated && tierMed?.isHighPrioritySafetyAlert
    );
    const isDualMetabolicAdrContraindicated = false;

    const baseBadge = pgxEval
      ? `${pgxEval.gene} ${pgxEval.phenotype} · ${finding.badgeLabel}`
      : `${finding.gene} ${finding.phenotype}`;
    const categoryBadge = isContraindicated
      ? `FORMAL CONTRAINDICATION · ${baseBadge}`
      : isHighPrioritySafetyAlert
        ? `HIGH-PRIORITY SAFETY ALERT · ${baseBadge}`
        : baseBadge;
    const explanation = pgxEval
      ? `${pgxEval.mechanismSummary} ${pgxEval.clinicalImplications} ${pgxEval.prescribingGuidance}`
      : `${finding.plainPhenotypeDescription} ${finding.whatItMeans} ${finding.clinicalGuidance}`;

    const prrDetails = sig
      ? `Statistical FAERS Signal (${sig.provenanceLabel}): PRR ${sig.prr.toFixed(2)}x${sig.chiSquare != null ? ` • Yates χ²: ${sig.chiSquare.toFixed(1)}` : ''} • a = ${sig.caseCountA} (spontaneous reporting metric only; not a contraindication or incidence rate)`
      : undefined;
    const rorDetails =
      sig && sig.ror !== null ? `ROR: ${sig.ror.toFixed(2)}x` : undefined;

    return {
      isRedFlag: true,
      isContraindicated,
      isHighPrioritySafetyAlert,
      isDualMetabolicAdrContraindicated,
      categoryBadge,
      explanation,
      hasHighPrrRor,
      prrDetails,
      rorDetails,
    };
  }

  isMedicationRedFlagged(med: UserConfirmedMedication): boolean {
    const medName = med.name.toLowerCase();
    const genName = (med.genericName || '').toLowerCase();
    if (this.patientDnaFindings().some((f) => {
      const fn = f.medicineName.toLowerCase();
      const fg = (f.genericName || '').toLowerCase();
      return fn === medName || fn.includes(medName) || medName.includes(fn) || (genName && (fg === genName || fg.includes(genName) || genName.includes(fg)));
    })) {
      return true;
    }
    if (this.contraindicatedMedications().some((c) => c.medication.id === med.id || c.medication.name.toLowerCase() === medName)) {
      return true;
    }
    const canonicalKey = normalizeDrugGenericKey(med.genericName || med.name);
    if (
      this.clinicalEvidenceSummary().statisticalPharmacovigilanceSignals.some(
        (s) => s.genericKey === canonicalKey || s.medicationName.toLowerCase() === medName
      )
    ) {
      return true;
    }
    return false;
  }

  getMedicationRedFlagBrief(med: UserConfirmedMedication): string {
    const cs = this.pgx.checkMedicationContraindication(med);
    if (cs.isContraindicated) {
      const parts: string[] = [];
      if (cs.hasMetabolizerDefect && cs.gene) {
        parts.push(`${cs.gene} Impaired`);
      }
      if (cs.hasHighPrr && typeof cs.prrValue === 'number') {
        parts.push(`PRR ${cs.prrValue.toFixed(2)}x`);
      }
      if (parts.length > 0) {
        return parts.join(' & ');
      }
    }
    const medName = med.name.toLowerCase();
    const genName = (med.genericName || '').toLowerCase();
    const dnaFinding = this.patientDnaFindings().find((f) => f.medicineName.toLowerCase() === medName || (genName && f.genericName?.toLowerCase() === genName));
    if (dnaFinding) {
      return `${dnaFinding.gene} ${dnaFinding.phenotype}`;
    }
    const bench = this.prrService.findBenchmark(genName || medName);
    if (bench && bench.publishedPrr >= 2.0) {
      return `High Surveillance PRR ${bench.publishedPrr.toFixed(2)}x`;
    }
    return 'Clinical Review Advised';
  }

  readonly riskSegments = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

  getMedicationRiskAssessment(
    med: UserConfirmedMedication | { id?: string; name: string; genericName?: string }
  ): MedicationRiskAssessment {
    const medName = (med.name || '').trim();
    const medLow = medName.toLowerCase();
    const genLow = (med.genericName || '').trim().toLowerCase();
    const cs = this.pgx.checkMedicationContraindication(med as UserConfirmedMedication);

    // Resolve best available PRR (live FAERS -> benchmark -> contraindicationStatus)
    const prrSummary = this.pgx.medicationPrrSummaries().find(
      (s) => s.medicationName?.toLowerCase() === medLow || (genLow && s.genericName?.toLowerCase() === genLow)
    );
    const bench = this.prrService.findBenchmark(genLow || medLow);
    const prrValue =
      prrSummary?.livePrrResult?.livePrr ??
      cs.prrValue ??
      bench?.publishedPrr ??
      prrSummary?.prrResult?.prr ??
      null;

    // Collect active drug-drug interactions involving this medication
    const detectedInters = this.dis.screeningReport().detectedInteractions || [];
    const matchingInterSeverities: string[] = [];
    for (const inter of detectedInters) {
      const a = (inter.drugADisplay || inter.drugA || '').toLowerCase();
      const b = (inter.drugBDisplay || inter.drugB || '').toLowerCase();
      const matchesMed =
        (medLow && (a.includes(medLow) || medLow.includes(a) || b.includes(medLow) || medLow.includes(b))) ||
        (genLow && (a.includes(genLow) || genLow.includes(a) || b.includes(genLow) || genLow.includes(b)));
      if (matchesMed) {
        matchingInterSeverities.push(inter.rule?.severity || inter.rule?.severityLabel || 'moderate');
      }
    }

    // Collect any allergy conflicts matching this medication
    const allergyConflicts = this.summaryPacket().allergyConflicts || [];
    const matchingAllergySevs = allergyConflicts
      .filter((ac) => {
        const acName = (ac.medicationName || '').toLowerCase();
        return (medLow && acName.includes(medLow)) || (genLow && acName.includes(genLow));
      })
      .map((ac) => ac.severity || 'moderate');

    const pgxEval = this.hasGeneticProfile()
      ? evaluateDrugSpecificPgx(medName, med.genericName, this.pgx.resolvedPharmacogenes())
      : null;

    return calculateMedicationRiskScore({
      medicationName: medName,
      prrValue,
      hasHighPrr: cs.hasHighPrr || Boolean(prrSummary?.isRedFlagged),
      hasBoxedWarning: cs.hasBoxedWarning,
      hasMetabolizerDefect: this.hasGeneticProfile() && cs.hasMetabolizerDefect,
      hasGeneticData: this.hasGeneticProfile(),
      hasCyp450GeneticVariation: this.hasAnyCyp450GeneticVariation(),
      gene: cs.gene,
      phenotype: cs.phenotype,
      pgxActionTier: pgxEval?.clinicalActionTier,
      interactionSeverities: matchingInterSeverities,
      allergySeverities: matchingAllergySevs,
    });
  }

  /**
   * True when the patient's uploaded CYP450 DNA analysis shows any altered (non-normal)
   * CYP450 metabolizer variation (e.g., Poor, Intermediate, Rapid, Ultrarapid).
   */
  readonly hasAnyCyp450GeneticVariation = computed(() => {
    if (!this.hasGeneticProfile()) return false;
    const resolved = Object.values(this.pgx.resolvedPharmacogenes());
    return resolved.some(
      (g) => g.isTested && !g.hasConflict && hasAlteredCyp450Phenotype(g.gene, g.phenotype)
    );
  });

  /**
   * Returns true when a flagged medication should use amber/orange caution styling
   * instead of a high-risk red marker: risk score < 7 (Moderate or Elevated Risk) AND
   * no blocked metabolic pathway (either no DNA report uploaded or no metabolizer defect for this drug).
   */
  isMedicationWarningOnly(
    med: UserConfirmedMedication | { id?: string; name: string; genericName?: string },
    cs?: { hasMetabolizerDefect?: boolean } | null
  ): boolean {
    const risk = this.getMedicationRiskAssessment(med);
    const resolvedCs = cs ?? this.pgx.checkMedicationContraindication(med as UserConfirmedMedication);
    const hasBlockedMetabolicPathway = this.hasGeneticProfile() && Boolean(resolvedCs?.hasMetabolizerDefect);
    return isWarningOnlyFlag(
      risk.score,
      hasBlockedMetabolicPathway,
      risk.isDualMetabolicAdrContraindicated
    );
  }

  readonly hasAnyHighRiskRedContraindication = computed(() => {
    return this.contraindicatedMedications().some(
      (cm) => !this.isMedicationWarningOnly(cm.medication, cm.contraindicationStatus)
    );
  });

  readonly hasAnyHighRiskFinding = computed(() => {
    return this.unifiedDetailedFindings().hasRedOrHighPriority;
  });

  readonly step3SafetySummary = computed(() => {
    const unified = this.unifiedDetailedFindings();
    const totalAlerts = unified.totalFlaggedFindings;
    const redCount = unified.tierCounts.RED;
    const highPriorityCount = unified.tierCounts.HIGH_PRIORITY_ALERT;
    const orangeCount = unified.tierCounts.ORANGE;
    const yellowCount = unified.tierCounts.YELLOW;
    const grayCount = unified.tierCounts.GRAY;
    const greenCount = unified.tierCounts.GREEN;

    const highRiskCount = redCount + highPriorityCount;
    const cautionCount = orangeCount + yellowCount + grayCount;
    // Detailed safety findings remain collapsed and obfuscated until the $20 full report is unlocked.
    const unlockedSlot: 'unified' | null = null;
    const lockedFindingsCount = unified.cards.length;

    return {
      totalAlerts,
      highRiskCount,
      cautionCount,
      redCount,
      highPriorityCount,
      orangeCount,
      yellowCount,
      grayCount,
      greenCount,
      unlockedSlot,
      lockedFindingsCount,
    };
  });

  readonly seriousRisksPaywallSummary = computed(() => {
    const unified = this.unifiedDetailedFindings();
    const report = this.clinicalTierReport();
    const scorecards = this.medicationRiskScorecards();

    const formalContraindications = unified.tierCounts.RED;
    const highPriorityAlerts = unified.tierCounts.HIGH_PRIORITY_ALERT;
    const actionableWarnings = unified.tierCounts.ORANGE;
    const surveillanceSignals = unified.tierCounts.YELLOW;
    const missingOrConflicting = unified.tierCounts.GRAY;
    const totalFlaggedFindings = unified.totalFlaggedFindings;

    const seriousRisksCount = formalContraindications + highPriorityAlerts;
    const multipleSeriousRisksMedCount = scorecards.filter(
      (sc) => sc.assessment.hasMultipleSeriousRisks
    ).length;
    const affectedMedicationCount = report.medications.filter(
      (m) => m.highestTier !== 'GREEN'
    ).length;

    const headlineRiskCount =
      seriousRisksCount > 0
        ? seriousRisksCount
        : actionableWarnings > 0
          ? actionableWarnings
          : totalFlaggedFindings;

    const headlineRiskLabel =
      seriousRisksCount > 0
        ? seriousRisksCount === 1
          ? 'Serious Safety Risk'
          : 'Serious Safety Risks'
        : actionableWarnings > 0
          ? actionableWarnings === 1
            ? 'Actionable Safety Warning'
            : 'Actionable Safety Warnings'
          : totalFlaggedFindings === 1
            ? 'Flagged Safety Finding'
            : 'Flagged Safety Findings';

    const previewLockedTiers = unified.medicationGroups.slice(0, 3).map((group) => ({
      id: group.id,
      tier: group.highestTier,
      tierShortLabel: group.tierShortLabel,
    }));

    const signature = [
      report.medications.length,
      formalContraindications,
      highPriorityAlerts,
      actionableWarnings,
      surveillanceSignals,
      missingOrConflicting,
      multipleSeriousRisksMedCount,
    ].join(':');

    return {
      formalContraindications,
      highPriorityAlerts,
      actionableWarnings,
      surveillanceSignals,
      missingOrConflicting,
      totalFlaggedFindings,
      seriousRisksCount,
      multipleSeriousRisksMedCount,
      affectedMedicationCount,
      headlineRiskCount,
      headlineRiskLabel,
      previewLockedTiers,
      signature,
    };
  });

  getRiskScoreByName(name: string, genericName?: string): MedicationRiskAssessment {
    const lower = (name || '').toLowerCase();
    const matched = this.currentMedications().find(
      (m) => m.name.toLowerCase() === lower || (genericName && (m.genericName || '').toLowerCase() === genericName.toLowerCase())
    );
    return this.getMedicationRiskAssessment(matched || { name, genericName });
  }

  getInteractionRiskScore(inter: PatientFriendlyInteractionFinding): MedicationRiskAssessment {
    const scoreA = this.getRiskScoreByName(inter.medicineA);
    const scoreB = this.getRiskScoreByName(inter.medicineB);
    const sevLow = (inter.severity || '').toLowerCase();
    const minBySev = sevLow.includes('contraindicated') ? 9 : sevLow.includes('major') || sevLow.includes('high') ? 7 : 5;
    const combinedScore = Math.min(10, Math.max(scoreA.score, scoreB.score, minBySev));
    const base = calculateMedicationRiskScore({
      medicationName: inter.medicineNames,
      interactionSeverities: [inter.severity],
      hasGeneticData: false,
    });
    const tone: MedicationRiskAssessment['tone'] =
      combinedScore >= 9 ? 'crimson' : combinedScore >= 7 ? 'red' : combinedScore >= 3 ? 'amber' : 'emerald';
    const tier: MedicationRiskAssessment['tier'] =
      combinedScore >= 9 ? 'Critical Risk' : combinedScore >= 7 ? 'High Risk' : combinedScore >= 5 ? 'Elevated Risk' : combinedScore >= 3 ? 'Moderate Risk' : 'Low Risk';
    const hasMultipleSeriousRisks =
      base.hasMultipleSeriousRisks ||
      scoreA.hasMultipleSeriousRisks ||
      scoreB.hasMultipleSeriousRisks ||
      scoreA.riskFactorCount >= 2 ||
      scoreB.riskFactorCount >= 2;
    return {
      ...base,
      score: combinedScore,
      tier,
      tone,
      hasMultipleSeriousRisks,
      riskFactorCount: Math.max(base.riskFactorCount, scoreA.riskFactorCount, scoreB.riskFactorCount),
      multipleSeriousRisksLabel: hasMultipleSeriousRisks ? 'Multiple Serious Risks' : null,
    };
  }

  readonly medicationRiskScorecards = computed(() => {
    return this.currentMedications()
      .map((med) => ({
        medication: med,
        assessment: this.getMedicationRiskAssessment(med),
        visual: getMedicationVisualInfo(med),
      }))
      .sort((a, b) => b.assessment.score - a.assessment.score);
  });

  readonly highestMedicationRiskScore = computed<MedicationRiskAssessment | null>(() => {
    const cards = this.medicationRiskScorecards();
    return cards.length > 0 ? cards[0].assessment : null;
  });

  getRiskToneClasses(tone: MedicationRiskAssessment['tone']): {
    scoreText: string;
    tierText: string;
    barFill: string;
    surfaceBg: string;
    border: string;
    chipBg: string;
  } {
    switch (tone) {
      case 'crimson':
        return {
          scoreText: 'text-red-800',
          tierText: 'text-red-800',
          barFill: 'bg-red-700',
          surfaceBg: 'bg-red-50/70',
          border: 'border-red-300',
          chipBg: 'bg-red-700 text-white',
        };
      case 'red':
        return {
          scoreText: 'text-red-700',
          tierText: 'text-red-700',
          barFill: 'bg-red-600',
          surfaceBg: 'bg-red-50/50',
          border: 'border-red-200',
          chipBg: 'bg-red-600 text-white',
        };
      case 'amber':
        return {
          scoreText: 'text-amber-800',
          tierText: 'text-amber-800',
          barFill: 'bg-amber-500',
          surfaceBg: 'bg-amber-50/50',
          border: 'border-amber-200',
          chipBg: 'bg-amber-600 text-white',
        };
      case 'sky':
        return {
          scoreText: 'text-sky-800',
          tierText: 'text-sky-800',
          barFill: 'bg-sky-500',
          surfaceBg: 'bg-sky-50/50',
          border: 'border-sky-200',
          chipBg: 'bg-sky-700 text-white',
        };
      default:
        return {
          scoreText: 'text-emerald-800',
          tierText: 'text-emerald-800',
          barFill: 'bg-emerald-600',
          surfaceBg: 'bg-emerald-50/40',
          border: 'border-emerald-200',
          chipBg: 'bg-emerald-700 text-white',
        };
    }
  }

  readonly patientSideEffectPatterns = computed(() => {
    return generatePatientPharmacovigilanceRows(this.currentMedications());
  });

  toggleFinding(id: string) {
    this.expandedFindings.update((curr) => ({
      ...curr,
      [id]: !curr[id],
    }));
  }

  isFindingExpanded(id: string): boolean {
    return !!this.expandedFindings()[id];
  }

  toggleSideEffects() {
    this.showSideEffectPatterns.update((v) => !v);
  }

  setMainTab(tab: 'results' | 'info' | 'advanced') {
    this.activeMainTab.set(tab);
    if (tab === 'results') {
      if (this.wizardStep() < 3) {
        this.wizardStep.set(3);
      }
      this.trackResultsViewed();
    } else if (tab === 'info') {
      if (this.wizardStep() >= 3) {
        this.wizardStep.set(1);
      }
    }
  }

  setWizardStep(step: 1 | 2 | 3 | 4) {
    this.wizardStep.set(step);
    if (step === 3 || step === 4) {
      this.activeMainTab.set('results');
      this.trackResultsViewed();
      if (step === 4 && isPlatformBrowser(this.platformId)) {
        setTimeout(() => {
          document.getElementById('premium-report-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
    } else {
      this.activeMainTab.set('info');
    }
  }

  goToInformationTab(step: 1 | 2 | 3 | 4 = 1) {
    this.activeMainTab.set('info');
    this.wizardStep.set(step);
  }

  goToMedicinesStep() {
    this.activeMainTab.set('info');
    this.wizardStep.set(1);
  }

  skipOptionalUploadToFreeResults() {
    this.analytics.track('medication_entry_completed', {
      hasGeneticData: this.hasGeneticProfile(),
      medicationCountBucket: this.analytics.bucketMedicationCount(this.currentMedications().length),
    });
    this.setWizardStep(3);
  }

  private trackResultsViewed(): void {
    const medCount = this.currentMedications().length;
    if (medCount === 0) return;
    const alertCount = this.totalAttentionCount();
    const meta = {
      hasGeneticData: this.hasGeneticProfile(),
      medicationCountBucket: this.analytics.bucketMedicationCount(medCount),
    };
    this.analytics.track('screening_completed', meta, `screen_${medCount}_${meta.hasGeneticData}`);
    this.analytics.track(
      'free_results_viewed',
      { ...meta, alertCount },
      `results_${medCount}_${meta.hasGeneticData}_${alertCount}`
    );
    if (!this.payment.isReportUnlocked() && !this.pgx.isDemoMode()) {
      this.analytics.track('premium_preview_viewed', meta, `preview_${medCount}`);
    }
  }

  /**
   * Handoff from homepage hero medication checker -> immediate Free Results without re-entry.
   */
  onStartFreeScreeningFromLanding(entries: LandingMedicationEntry[]) {
    this.pgx.clearPatientProfileAndMedicalRecords();
    this.payment.setDemoReportAccess(false);

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const newMed: UserConfirmedMedication = {
        id: `med-home-${Date.now()}-${i}`,
        name: entry.name.trim(),
        genericName: (entry.genericName || entry.name).trim(),
        dose: entry.dosage.trim() || 'Not specified',
        frequency: 'As prescribed',
        route: 'Oral',
        indication: 'Entered via free medication checker',
        form: 'pill',
        status: 'confirmed',
        notes: 'Added from homepage medication checker',
      };
      this.pgx.addMedication(newMed);
    }

    this.showLandingPage.set(false);
    this.syncPatientToAllServices();
    this.pgx.persistClinicalSessionSnapshotNow();

    if (entries.length > 0) {
      this.analytics.trackMedAdded(this.currentMedications().length, 'landing');
    }

    this.analytics.track('medication_entry_completed', {
      hasGeneticData: false,
      medicationCountBucket: this.analytics.bucketMedicationCount(entries.length),
    });

    if (entries.length > 0) {
      this.activeMainTab.set('results');
      this.wizardStep.set(3);
      this.trackResultsViewed();
    } else {
      this.activeMainTab.set('info');
      this.wizardStep.set(1);
    }
  }

  onStartEmptyScreeningFromLanding() {
    if (this.pgx.isDemoMode()) {
      this.pgx.clearPatientProfileAndMedicalRecords();
      this.payment.setDemoReportAccess(false);
    }
    this.showLandingPage.set(false);
    this.activeMainTab.set('info');
    this.wizardStep.set(1);
  }

  /**
   * Launches one of the 3 clearly labeled fictional demonstration scenarios.
   * Grants isolated demo report preview/PDF access without unlocking real patient reports.
   */
  onStartDemoScenarioFromLanding(scenario: DemoScenarioId) {
    this.pgx.clearPatientProfileAndMedicalRecords();
    const demoRecord = this.pgx.loadFictionalDemoScenario(scenario);
    this.pgx.applyParsedPatientRecord(demoRecord);
    this.pgx.isDemoMode.set(true);
    this.pgx.activeDemoScenario.set(scenario);
    this.payment.setDemoReportAccess(true);

    this.showLandingPage.set(false);
    this.syncPatientToAllServices();
    this.activeMainTab.set('results');
    this.wizardStep.set(3);
  }

  /**
   * Clears all fictional demonstration data & demo report access and opens a clean real screening.
   */
  startOwnMedicationsFromDemo() {
    this.pgx.clearPatientProfileAndMedicalRecords();
    this.payment.setDemoReportAccess(false);
    this.showLandingPage.set(false);
    this.activeMainTab.set('info');
    this.wizardStep.set(1);
    this.analytics.track('free_screening_started', { medicationCountBucket: '0' });
    if (isPlatformBrowser(this.platformId)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  returnToLandingHome() {
    this.showLandingPage.set(true);
    if (isPlatformBrowser(this.platformId)) {
      if (this.router.url.startsWith('/screen')) {
        void this.router.navigateByUrl('/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  getMedVisualInfo(med: UserConfirmedMedication | string): MedicationTypeVisualInfo {
    return getMedicationVisualInfo(med);
  }

  toggleOptionalMedDetails() {
    this.showOptionalMedDetails.update((v) => !v);
  }

  openSampleReportModal() {
    this.showSampleReportModal.set(true);
    this.analytics.trackSampleReportPreviewOpened();
  }

  closeSampleReportModal() {
    this.showSampleReportModal.set(false);
  }

  selectQuickMed(name: string, dose: string, form: MedicationFormType = 'pill') {
    this.quickMedName.set(name);
    this.quickMedDose.set(dose);
    this.quickMedForm.set(form);
    this.quickAddMedicine('quick_suggestion');
  }

  keepSessionActive() {
    this.sessionSecurity.keepSessionActive();
  }

  lockSessionNow() {
    this.sessionSecurity.lockSession(false);
  }

  unlockSessionNow() {
    this.sessionSecurity.unlockSession();
  }

  openSecurityModal() {
    this.sessionSecurity.openSecurityModal();
  }

  closeSecurityModal() {
    this.sessionSecurity.closeSecurityModal();
  }

  downloadAuditLog() {
    this.auditLog.downloadAuditLog();
  }

  clearAuditLog() {
    this.auditLog.clearLogs();
  }

  /**
   * Deletes all local patient records, medications, genetic profiles, staged files,
   * browser session storage snapshots, and resets the session audit log.
   */
  deleteAllLocalSessionData() {
    this.pgx.clearPatientProfileAndMedicalRecords();
    this.pgx.clearClinicalSessionSnapshot();
    this.payment.setDemoReportAccess(false);
    this.clearStagedFiles();
    this.syncPatientToAllServices();
    this.auditLog.clearLogs();
    if (isPlatformBrowser(this.platformId)) {
      try {
        sessionStorage.clear();
      } catch {
        // Ignore storage errors in restricted browser environments
      }
    }
    this.sessionSecurity.closeSecurityModal();
    this.uploadSuccessMsg.set(
      'All local session data (medications, uploaded files, and genetic results) has been deleted from this browser.'
    );
  }

  quickAddMedicine(entryMethod: 'manual' | 'quick_suggestion' = 'manual') {
    const name = this.quickMedName().trim();
    if (!name) return;
    const formType = this.quickMedForm() || 'pill';
    const newMed: UserConfirmedMedication = {
      id: 'med-' + Date.now(),
      name: name,
      genericName: name,
      dose: this.quickMedDose().trim() || 'Unspecified',
      frequency: this.quickMedFreq().trim() || 'Once daily',
      route: formType === 'inhaler' ? 'Inhalation' : formType === 'cream' ? 'Topical' : formType === 'injection' ? 'Subcutaneous' : 'Oral',
      indication: 'Patient entered',
      form: formType,
      status: 'confirmed',
      notes: 'Added via simplified patient check'
    };
    this.pgx.addMedication(newMed);
    this.quickMedName.set('');
    this.quickMedDose.set('');
    this.quickMedForm.set('pill');
    this.syncPatientToAllServices();
    this.analytics.trackMedAdded(this.currentMedications().length, entryMethod);
    this.auditLog.recordEvent(
      'RECORD_MUTATED',
      `Medication "${newMed.name}" added to patient records.`,
      'info'
    );
  }

  removeMedication(id: string) {
    const med = this.currentMedications().find((m) => m.id === id);
    this.removeMed(id);
    this.syncPatientToAllServices();
    if (med) {
      this.auditLog.recordEvent(
        'RECORD_MUTATED',
        `Medication "${med.name}" removed from patient records.`,
        'info'
      );
    }
  }

  onRecordMedSearchInput(event: Event) {
    const query = (event.target as HTMLInputElement).value || '';
    this.recordMedSearchQuery.set(query);
    this.selectedSuggestionIndex.set(-1);

    const q = query.trim().toLowerCase();
    if (!q) {
      this.recordMedSuggestions.set([]);
      this.showRecordMedSuggestions.set(false);
      return;
    }

    this.showRecordMedSuggestions.set(true);

    // 1. Instant local pharmacopeia + curated catalog matching
    const localMatches: FdaMedicationSuggestion[] = searchLocalMedicationAutocomplete(q, 10).map((d) => ({
      id: d.id,
      name: d.name,
      genericName: d.genericName,
      brandNames: d.brandNames,
      therapeuticClass: d.therapeuticClass,
      classDisplayName: d.classDisplayName,
      cypEnzymesInvolved: d.cypEnzymesInvolved,
      commonIndications: d.commonIndications,
      source: 'FDA / Clinical Pan-Pharmacopeia',
    }));

    this.recordMedSuggestions.set(localMatches);

    // 2. Debounced query to backend for broader live openFDA database results
    if (this.recordMedSearchDebounceTimer) {
      clearTimeout(this.recordMedSearchDebounceTimer);
    }

    if (q.length >= 2) {
      this.recordMedSearchDebounceTimer = setTimeout(async () => {
        this.isSearchingFdaMeds.set(true);
        try {
          const resp = await fetch(`/api/openfda/search-drugs?q=${encodeURIComponent(q)}`);
          if (resp.ok) {
            const data = await resp.json();
            const results: FdaMedicationSuggestion[] = data.results || [];
            const merged = [...localMatches];
            for (const r of results) {
              const rName = (r.name || '').toLowerCase();
              const rGen = (r.genericName || '').toLowerCase();
              if (
                !merged.some(
                  (m) =>
                    m.name.toLowerCase() === rName ||
                    (rGen && m.genericName && m.genericName.toLowerCase() === rGen)
                )
              ) {
                merged.push(r);
              }
            }
            this.recordMedSuggestions.set(merged.slice(0, 15));
          }
        } catch {
          // Keep localMatches intact
        } finally {
          this.isSearchingFdaMeds.set(false);
        }
      }, 550);
    } else {
      this.isSearchingFdaMeds.set(false);
    }
  }

  onRecordMedSearchFocus() {
    if (this.recordMedSearchQuery().trim().length > 0) {
      this.showRecordMedSuggestions.set(true);
    }
  }

  onRecordMedSearchBlur() {
    setTimeout(() => {
      this.showRecordMedSuggestions.set(false);
    }, 250);
  }

  onRecordMedSearchKeydown(event: KeyboardEvent) {
    const list = this.recordMedSuggestions();
    if (!this.showRecordMedSuggestions() || list.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (this.selectedSuggestionIndex() + 1) % list.length;
      this.selectedSuggestionIndex.set(next);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = this.selectedSuggestionIndex() <= 0 ? list.length - 1 : this.selectedSuggestionIndex() - 1;
      this.selectedSuggestionIndex.set(prev);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = this.selectedSuggestionIndex();
      if (idx >= 0 && idx < list.length) {
        this.addFdaMedicationToRecords(list[idx]);
      } else if (list.length > 0) {
        this.addFdaMedicationToRecords(list[0]);
      }
    } else if (event.key === 'Escape') {
      this.showRecordMedSuggestions.set(false);
    }
  }

  addFdaMedicationToRecords(drug: FdaMedicationSuggestion) {
    const existing = this.currentMedications().find(
      (m) =>
        m.name.toLowerCase() === drug.name.toLowerCase() ||
        (drug.genericName && m.genericName?.toLowerCase() === drug.genericName.toLowerCase())
    );
    if (existing) {
      this.recordMedSearchStatus.set(`"${drug.name}" is already in your active medication records.`);
      setTimeout(() => this.recordMedSearchStatus.set(null), 3000);
      this.showRecordMedSuggestions.set(false);
      return;
    }

    const newMed: UserConfirmedMedication = {
      id: 'med-' + Date.now(),
      name: drug.name,
      genericName: drug.genericName || drug.name,
      dose: 'Standard clinical dose',
      frequency: 'Once daily',
      route: 'Oral',
      indication: drug.commonIndications?.[0] || drug.classDisplayName || 'Prescribed medication',
      form: 'pill',
      status: 'confirmed',
      notes: `Added via FDA Medication Search (${drug.classDisplayName || 'FDA Approved'})`,
    };

    this.pgx.addMedication(newMed);
    this.syncPatientToAllServices();
    this.analytics.trackMedAdded(this.currentMedications().length, 'fda_search');
    this.auditLog.recordEvent(
      'RECORD_MUTATED',
      `FDA-approved drug "${drug.name}" added to active records.`,
      'info',
      `Class: ${drug.classDisplayName || 'FDA Approved'}, Indications: ${(drug.commonIndications || []).join(', ')}`
    );
    this.recordMedSearchQuery.set('');
    this.recordMedSuggestions.set([]);
    this.showRecordMedSuggestions.set(false);
    this.recordMedSearchStatus.set(`Added ${drug.name} (${drug.classDisplayName || 'FDA Approved'}) to your records.`);
    setTimeout(() => this.recordMedSearchStatus.set(null), 4000);
  }

  isMedicationInRecords(drug: FdaMedicationSuggestion): boolean {
    const drugName = drug.name.toLowerCase();
    const genName = (drug.genericName || '').toLowerCase();
    return this.currentMedications().some((m) => {
      const mName = m.name.toLowerCase();
      const mGen = (m.genericName || '').toLowerCase();
      return mName === drugName || (genName && (mName === genName || mGen === genName || mGen === drugName));
    });
  }

  clearRecordMedSearch() {
    this.recordMedSearchQuery.set('');
    this.recordMedSuggestions.set([]);
    this.showRecordMedSuggestions.set(false);
    this.selectedSuggestionIndex.set(-1);
  }

  updateMedicationForm(id: string, form: MedicationFormType) {
    this.pgx.currentMedications.update((meds) =>
      meds.map((m) => {
        if (m.id === id) {
          const route =
            form === 'inhaler'
              ? 'Inhalation'
              : form === 'cream'
              ? 'Topical'
              : form === 'injection'
              ? 'Subcutaneous'
              : form === 'drops'
              ? 'Ophthalmic / Otic'
              : 'Oral';
          return { ...m, form, route };
        }
        return m;
      })
    );
    this.syncPatientToAllServices();
  }

  openDoctorReportModal(mode: 'full_dossier' | 'patient_summary' = 'full_dossier') {
    this.doctorReportViewMode.set(mode);
    this.showDoctorReportModal.set(true);
  }

  closeDoctorReportModal() {
    this.showDoctorReportModal.set(false);
  }

  syncPatientToAllServices() {
    const meds = this.pgx.currentMedications().map((m) => m.name);
    this.dis.syncWithPatientMedications(meds);
    this.pv.syncWithPatientMedications(meds);
    if (isPlatformBrowser(this.platformId)) {
      this.pgx.runClinicalAnalysis();
    }
  }

  isMedicationContraindicated(nameOrItem: string | UserConfirmedMedication | MedicationReferenceInfo): boolean {
    return this.pgx.isMedicationContraindicated(nameOrItem);
  }

  getContraindicationStatus(medNameOrItem: string | UserConfirmedMedication | MedicationReferenceInfo) {
    return this.pgx.checkMedicationContraindication(medNameOrItem);
  }

  highlightContraindicatedMeds(text: string): SafeHtml {
    if (!text) return '';
    const names = this.contraindicatedMedicationNames();
    if (names.size === 0) return text;

    const sorted = Array.from(names).sort((a, b) => b.length - a.length);
    const escaped = sorted.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');

    const replaced = text.replace(regex, (matched) => {
      return `<span class="inline-flex items-center gap-1 font-black text-red-950 bg-red-100 border-2 border-red-600 rounded px-1.5 py-0.5 shadow-2xs text-[11px] align-baseline"><span class="w-1.5 h-1.5 rounded-full bg-red-600 inline-block animate-pulse"></span><span>${matched}</span><span class="text-[9px] uppercase tracking-wider text-white font-extrabold bg-red-600 px-1 py-0.2 rounded">Contraindicated</span></span>`;
    });

    return this.sanitizer.bypassSecurityTrustHtml(replaced);
  }

  readonly loadedDocuments = computed(() => this.pgx.loadedDocuments());

  constructor() {
    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;

      const unlocked = this.payment.canAccessFullReport();
      const onResultsView =
        !this.showLandingPage() &&
        !this.isGuideRoute() &&
        this.activeMainTab() === 'results';
      const summary = this.seriousRisksPaywallSummary();
      const anyBlockingModalOpen =
        this.payment.showPurchaseModal() ||
        this.showSampleReportModal() ||
        this.showLoadRecordsModal() ||
        this.showCustomDnaModal() ||
        Boolean(this.pendingOcrVerification());

      if (unlocked || !onResultsView || summary.totalFlaggedFindings === 0) {
        if (this.showSeriousRisksPaywallModal()) {
          this.showSeriousRisksPaywallModal.set(false);
        }
        return;
      }

      if (
        !anyBlockingModalOpen &&
        this.dismissedSeriousRisksModalSignature() !== summary.signature &&
        !this.showSeriousRisksPaywallModal()
      ) {
        this.showSeriousRisksPaywallModal.set(true);
      }
    });
  }

  ngOnInit() {
    this.passphraseInput.set(this.crypto.currentPassphrase());
    this.isGuideRoute.set(this.matchesGuidePath(this.router.url));

    if (this.router.url.startsWith('/screen')) {
      this.showLandingPage.set(false);
      this.seo.applyRouteSeo({
        title: 'Medication Screening Workspace | Prescription Screen',
        description:
          'Interactive medication interaction, FDA FAERS, and optional CYP450 pharmacogenomic screening workspace.',
        path: '/screen',
        robots: 'noindex, nofollow',
        jsonLd: null,
      });
    }

    const navSub = this.router.events.subscribe((ev) => {
      if (ev instanceof NavigationEnd) {
        this.isGuideRoute.set(this.matchesGuidePath(ev.urlAfterRedirects || ev.url));
      }
    });
    this.destroyRef.onDestroy(() => navSub.unsubscribe());

    const pendingHandoff = this.handoff.consumePending();
    if (pendingHandoff) {
      if (pendingHandoff.kind === 'free_screening') {
        this.onStartFreeScreeningFromLanding(pendingHandoff.entries);
      } else if (pendingHandoff.kind === 'demo_scenario') {
        this.onStartDemoScenarioFromLanding(pendingHandoff.scenario);
      } else {
        this.onStartEmptyScreeningFromLanding();
      }
    }

    if (isPlatformBrowser(this.platformId)) {
      this.initLiveFaersData();
      this.initClinPgxData();
      if (this.medications().length > 0) {
        this.syncPatientToAllServices();
      }
      this.initStripePaymentFlow();
    }
  }

  /**
   * Initializes Stripe Checkout state and handles return redirect (session_id / payment_status)
   */
  async initStripePaymentFlow() {
    const result = await this.payment.initPaymentState();
    if (result.autoDownload) {
      this.showLandingPage.set(false);
      if (this.currentMedications().length > 0) {
        this.syncPatientToAllServices();
      }
      // Returned from verified Stripe Checkout: open Download Report step
      this.activeMainTab.set('results');
      this.wizardStep.set(4);

      const hasClinicalData =
        this.currentMedications().length > 0 ||
        this.pgx.laboratoryFindings().length > 0 ||
        this.variants().length > 0;

      if (hasClinicalData) {
        setTimeout(() => {
          this.downloadDiscussionPacketPdf();
        }, 700);
      }
    }
  }

  /**
   * Handles user click on Download as PDF.
   * Permits download for server-verified paid users OR isolated fictional demos.
   */
  handleDownloadPdfClick() {
    if (this.payment.canAccessFullReport()) {
      this.downloadDiscussionPacketPdf();
    } else {
      this.payment.openPurchaseModal();
    }
  }

  /**
   * Handles user click on View Doctor Report.
   * Permits viewing for server-verified paid users OR isolated fictional demos.
   */
  handleDoctorReportClick() {
    if (this.payment.canAccessFullReport()) {
      this.openDoctorReportModal();
    } else {
      this.payment.openPurchaseModal();
    }
  }

  /**
   * Computes a non-reversible anonymous hex fingerprint for checkout duplicate protection.
   * Contains ZERO patient names, medication names, or genetic identifiers.
   */
  private computeAnonymousReportHash(): string {
    const medCount = this.currentMedications().length;
    const hasDna = this.hasGeneticProfile() ? 1 : 0;
    const seed = `ps_v1_${medCount}_${hasDna}_${this.patientInteractionFindings().length}`;
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < seed.length; i++) {
      h1 ^= seed.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= seed.charCodeAt(i) + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  }

  /**
   * Initiates Stripe Checkout using strictly anonymous metadata (ZERO PHI).
   */
  proceedToStripeCheckout(ctaLocation: CheckoutCtaLocation = 'unknown') {
    // Persist screening data locally before redirecting to Stripe Checkout
    this.pgx.persistClinicalSessionSnapshotNow();
    const anonymousReportHash = this.computeAnonymousReportHash();
    void this.payment.proceedToCheckout(anonymousReportHash, ctaLocation);
  }

  /**
   * Verifies a pending Stripe Checkout session opened in a new browser tab or after redirect.
   */
  async verifyPendingStripePayment() {
    const paid = await this.payment.verifyPendingSession(false);
    if (paid) {
      this.activeMainTab.set('results');
      this.wizardStep.set(4);
      setTimeout(() => {
        this.downloadDiscussionPacketPdf();
      }, 400);
    }
  }

  openStripePurchaseModal(ctaLocation: CheckoutCtaLocation = 'unknown') {
    this.payment.openPurchaseModal(ctaLocation);
  }

  closeStripePurchaseModal() {
    this.payment.closePurchaseModal();
  }

  async initClinPgxData() {
    await this.pgx.fetchClinPgxStatus();
    await this.pgx.fetchAllCpicGuidelines();
    // Default search for CYP2C19 / clopidogrel
    this.searchClinPgx();
  }

  async searchClinPgx() {
    const drug = this.clinPgxSearchDrug().trim();
    const gene = this.clinPgxSearchGene().trim();
    if (!drug && !gene) return;
    this.isSearchingClinPgx.set(true);
    this.clinPgxSearchError.set(null);
    try {
      const results = await this.pgx.fetchClinPgxForDrugOrGene(drug, gene);
      this.clinPgxResults.set(results);
      if (results.length > 0) {
        this.selectedClinPgxGuideline.set(results[0]);
      }
    } catch (e: unknown) {
      this.clinPgxSearchError.set(e instanceof Error ? e.message : 'ClinPGx query failed');
    } finally {
      this.isSearchingClinPgx.set(false);
    }
  }

  selectClinPgxGuideline(g: ClinPgxGuideline) {
    this.selectedClinPgxGuideline.set(g);
  }

  applySampleBundleDirectly(type: 'multi_pathway' | 'cardio' | 'oncology' | 'pain' | 'ssri', navigateToAdjustments = false) {
    this.activeSampleBundle.set(type);
    const sample = this.pgx.loadSampleDocumentBundle(type);
    this.pgx.applyParsedPatientRecord(sample);
    this.syncPatientToAllServices();
    if (navigateToAdjustments) {
      this.setTab('adjustments');
    }
  }

  scrollToHeatmap() {
    this.setTab('adjustments');
    setTimeout(() => {
      const el = document.getElementById('safety-heatmap-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  }

  scrollToMitigation() {
    this.setTab('adjustments');
    setTimeout(() => {
      const el = document.getElementById('mitigation-strategies-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  }

  /**
   * Action handler for "Run Pharmacogenomic Assessment" button.
   * Ensures patient profile exists, navigates to Medication Evidence Reference tab,
   * queries live openFDA & PharmGKB databases, updates CPIC guideline references,
   * and displays user feedback toast.
   */
  async runAssessment() {
    console.log('[runAssessment] Execution started at:', new Date().toISOString());
    console.log('[runAssessment] Initial patient profile state:', this.patient());
    console.log('[runAssessment] Current medications count:', this.medications().length);
    console.log('[runAssessment] Current variants count:', this.variants().length);

    // 1. If no patient or medications are currently active, prompt user to add data
    if (!this.patient() && this.medications().length === 0) {
      this.uploadSuccessMsg.set('Please upload your DNA profile / records or add medications to run an assessment.');
      setTimeout(() => this.uploadSuccessMsg.set(null), 5000);
      return;
    }
    
    // Direct user to the Medication Evidence Reference tab
    this.setTab('adjustments');

    // 2. Execute live pharmacogenomic reference queries and evidence synthesis
    console.log('[runAssessment] Invoking pgx.runClinicalAnalysis()...');
    try {
      await this.pgx.runClinicalAnalysis();
      console.log('[runAssessment] pgx.runClinicalAnalysis() resolved successfully.');
      console.log('[runAssessment] Service analysisResult state:', this.pgx.analysisResult());
      console.log('[runAssessment] Service isAnalyzing state:', this.pgx.isAnalyzing());
      console.log('[runAssessment] Service analysisError state:', this.pgx.analysisError());
    } catch (err) {
      console.error('[runAssessment] Exception caught during pgx.runClinicalAnalysis():', err);
    }

    // 3. Render confirmation feedback toast
    const pt = this.patient();
    const packet = this.summaryPacket();
    console.log('[runAssessment] Outcome summary packet state:', {
      patient: pt?.name,
      medicationsCount: packet.confirmedMedications.length,
      laboratoryFindingsCount: packet.laboratoryFindings.length,
      sourcesConsultedCount: packet.sourcesConsulted?.length || 0,
      confirmedMedications: packet.confirmedMedications,
    });

    const msg = `Pharmacogenomic assessment completed for ${pt?.name || 'patient'}: ${packet.confirmedMedications.length} medication(s) organized and verified with CPIC guidelines & openFDA product labeling.`;
    this.uploadSuccessMsg.set(msg);
    console.log('[runAssessment] Upload success message toast set:', msg);
    console.log('[runAssessment] Execution finished successfully.');

    setTimeout(() => {
      this.uploadSuccessMsg.set(null);
    }, 6000);
  }

  setTab(tab: TabView) {
    this.activeTab.set(tab);
  }

  setExplorerSubTab(tab: 'profile_matrix' | 'prr_ror_graphs' | 'fda' | 'pharmgkb') {
    this.explorerSubTab.set(tab);
  }

  async refreshProfileDatabases() {
    if (!this.patient() || this.medications().length === 0) {
      this.uploadSuccessMsg.set('Please enter medications or load patient records before refreshing live databases.');
      setTimeout(() => this.uploadSuccessMsg.set(null), 4000);
      return;
    }
    await this.pgx.queryLiveDatabasesForPatientProfile(true);
    await this.pgx.runClinicalAnalysis();
    const pt = this.patient();
    const medCount = this.medications().length;
    const msg = `Live openFDA FAERS, Product Labels & PharmGKB synchronized for ${pt?.name || 'patient'} (${medCount} active medication${medCount === 1 ? '' : 's'}).`;
    this.uploadSuccessMsg.set(msg);
    setTimeout(() => {
      this.uploadSuccessMsg.set(null);
    }, 5000);
  }

  // --- Multi-PDF Patient Record Loading Methods ---
  openLoadRecordsModal() {
    this.parseError.set(null);
    this.showLoadRecordsModal.set(true);
  }

  closeLoadRecordsModal() {
    this.showLoadRecordsModal.set(false);
  }

  async cancelActiveUploadAndOcr() {
    if (this.currentExtractionToken) {
      this.currentExtractionToken.cancel();
      this.currentExtractionToken = null;
    }
    await this.localOcr.cancelActiveJob();
    this.isUploadingAndAppending.set(false);
    this.isParsingDocuments.set(false);
    this.extractionProgress.set(null);
    this.uploadStatusMessage.set(
      'Local document extraction & OCR cancelled. No files were transmitted externally.'
    );
  }

  async processAndAppendUploadedFiles(files: File[]) {
    if (!files || files.length === 0) return;

    this.isUploadingAndAppending.set(true);
    this.parseError.set(null);
    this.uploadStatusMessage.set(`Reading ${files.length} document${files.length > 1 ? 's' : ''} locally in your browser...`);
    const token = createCancellationToken();
    this.currentExtractionToken = token;

    try {
      const processedFiles: PendingOcrSourceFileSummary[] = [];
      const extractionWarnings: string[] = [];
      let batchUsedLocalOcr = false;
      const ocrConfidences: number[] = [];
      let totalOcrPages = 0;

      for (let i = 0; i < files.length; i++) {
        if (token.isCancelled) {
          this.uploadStatusMessage.set('Local extraction & OCR cancelled by user. No data was transmitted.');
          return;
        }

        const file = files[i];
        this.uploadStatusMessage.set(`Reading [${file.name}] (${i + 1}/${files.length}) locally...`);
        let text = '';
        let fileUsedOcr = false;
        let fileOcrConfidence: number | undefined;
        let fileOcrPages = 0;
        const fileWarnings: string[] = [];

        const resolvedMime = resolveSupportedOcrMimeType(file);
        const isPdf = resolvedMime === 'application/pdf';
        const isSupportedImage = isSupportedLocalOcrImageFile(file);

        if (isPdf) {
          const pdfRes = await this.pdfExtractor.extractPdf(file, token, (page, total, stage) => {
            this.uploadStatusMessage.set(`${file.name}: ${stage}`);
            this.extractionProgress.set({
              page,
              total,
              stage: `${file.name}: ${stage}`,
              percent: total > 0 ? Math.round((page / total) * 100) : 25,
            });
          });

          if (token.isCancelled || pdfRes.status === 'cancelled') {
            this.uploadStatusMessage.set('Local extraction & OCR cancelled by user. No data was transmitted.');
            return;
          }

          text = pdfRes.combinedText || '';
          const unreadablePages = pdfRes.unreadablePageNumbers ?? [];

          if (
            pdfRes.status === 'password_protected' ||
            pdfRes.status === 'corrupt' ||
            pdfRes.status === 'empty' ||
            pdfRes.status === 'failed'
          ) {
            const msg = `${file.name}: ${
              pdfRes.errorMessage ||
              'Local browser PDF extraction failed; please unlock/verify the file or enter records manually.'
            }`;
            extractionWarnings.push(msg);
            fileWarnings.push(msg);
          } else if (unreadablePages.length > 0) {
            // Automatically run self-hosted local Tesseract.js OCR on scanned / image-only PDF pages
            this.uploadStatusMessage.set(
              `Scanned PDF detected (${unreadablePages.length} page${unreadablePages.length === 1 ? '' : 's'}). Running local browser OCR on ${file.name}...`
            );
            const ocrRes = await this.localOcr.recognizeScannedPdf(file, {
              pageNumbers: unreadablePages,
              cancellationToken: token,
              onProgress: (prog) => {
                this.uploadStatusMessage.set(`${prog.fileName}: ${prog.message}`);
                this.extractionProgress.set({
                  page: prog.currentPage,
                  total: prog.totalPages,
                  stage: prog.message,
                  percent: prog.overallPercent,
                });
              },
            });

            if (ocrRes.status === 'cancelled' || token.isCancelled) {
              this.uploadStatusMessage.set('Local OCR cancelled by user. No files left your browser.');
              return;
            }

            fileUsedOcr = true;
            batchUsedLocalOcr = true;
            fileOcrConfidence = ocrRes.averageConfidence;
            fileOcrPages = ocrRes.totalPagesProcessed;
            totalOcrPages += ocrRes.totalPagesProcessed;
            if (ocrRes.totalPagesProcessed > 0) {
              ocrConfidences.push(ocrRes.averageConfidence);
            }

            if (ocrRes.status === 'failed') {
              const errMsg = ocrRes.errorMessage || `Local OCR failed for ${file.name}.`;
              extractionWarnings.push(errMsg);
              fileWarnings.push(errMsg);
            } else {
              if (ocrRes.combinedText) {
                text = text ? `${text}\n\n${ocrRes.combinedText}` : ocrRes.combinedText;
              }
              for (const w of ocrRes.warnings) {
                extractionWarnings.push(`${file.name}: ${w}`);
                fileWarnings.push(w);
              }
            }
          }
        } else if (isSupportedImage) {
          // Run self-hosted local Tesseract.js OCR on PNG, JPEG, or WebP images completely in-browser
          this.uploadStatusMessage.set(`Running local browser OCR on image [${file.name}]...`);
          const ocrRes = await this.localOcr.recognizeImageFile(file, {
            cancellationToken: token,
            onProgress: (prog) => {
              this.uploadStatusMessage.set(`${prog.fileName}: ${prog.message}`);
              this.extractionProgress.set({
                page: prog.currentPage,
                total: prog.totalPages,
                stage: prog.message,
                percent: prog.overallPercent,
              });
            },
          });

          if (ocrRes.status === 'cancelled' || token.isCancelled) {
            this.uploadStatusMessage.set('Local OCR cancelled by user. No files left your browser.');
            return;
          }

          fileUsedOcr = true;
          batchUsedLocalOcr = true;
          fileOcrConfidence = ocrRes.averageConfidence;
          fileOcrPages = ocrRes.totalPagesProcessed;
          totalOcrPages += ocrRes.totalPagesProcessed;
          if (ocrRes.totalPagesProcessed > 0) {
            ocrConfidences.push(ocrRes.averageConfidence);
          }

          if (ocrRes.status === 'failed') {
            const errMsg = ocrRes.errorMessage || `Local OCR failed for ${file.name}.`;
            extractionWarnings.push(errMsg);
            fileWarnings.push(errMsg);
          } else {
            text = ocrRes.combinedText || '';
            for (const w of ocrRes.warnings) {
              extractionWarnings.push(`${file.name}: ${w}`);
              fileWarnings.push(w);
            }
          }
        } else if (file.type.startsWith('image/') || /\.(tiff?|bmp|heic|gif)$/i.test(file.name)) {
          const unsupportedMsg = `${file.name}: Unsupported image format for local OCR. Supported formats: Scanned PDF, PNG, JPEG, and WebP.`;
          extractionWarnings.push(unsupportedMsg);
          fileWarnings.push(unsupportedMsg);
          text = '';
        } else {
          text = await this.readFileAsText(file);
        }

        processedFiles.push({
          name: file.name,
          type: resolvedMime || file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain'),
          textContent: text,
          size: file.size,
          usedLocalOcr: fileUsedOcr,
          ocrEngine: fileUsedOcr ? LOCAL_OCR_ENGINE_LABEL : undefined,
          averageConfidence: fileOcrConfidence,
          totalPagesProcessed: fileOcrPages,
          warnings: fileWarnings,
        });
      }

      if (token.isCancelled) {
        this.uploadStatusMessage.set('Local extraction & OCR cancelled by user.');
        return;
      }

      if (extractionWarnings.length > 0 && !batchUsedLocalOcr) {
        this.parseError.set(`Document extraction notice: ${extractionWarnings.join(' | ')}`);
      }

      this.uploadStatusMessage.set('Analyzing clinical records & DNA variants locally...');
      const parsedResult = await this.pgx.parsePatientDocuments(
        processedFiles.map((f) => ({
          name: f.name,
          type: f.type,
          textContent: f.textContent,
          size: f.size,
        }))
      );

      // MANDATORY CLINICAL VERIFICATION GATE:
      // Any batch that used local OCR MUST be explicitly verified by the user before applying to clinical screening.
      if (batchUsedLocalOcr) {
        const extractedMeds: UserConfirmedMedication[] = (
          parsedResult.currentMedications ?? parsedResult.medications ?? []
        ).map((m) => ({ ...m }));
        const extractedVariants = parsedResult.detectedVariants ?? parsedResult.genomicFindings ?? [];
        const extractedAdrs = (parsedResult.adverseReactionHistory ?? []).map((a) => ({ ...a }));
        const avgConfidence =
          ocrConfidences.length > 0
            ? Math.round(ocrConfidences.reduce((sum, v) => sum + v, 0) / ocrConfidences.length)
            : 0;
        const combinedEditableText = processedFiles
          .map((f) => `=== ${f.name} ===\n${f.textContent || ''}`)
          .join('\n\n')
          .trim();

        this.ocrVerificationConfirmed.set(false);
        this.showOcrRawTextEditor.set(extractedMeds.length === 0 && extractedVariants.length === 0 && extractedAdrs.length === 0);
        this.pendingOcrVerification.set({
          sourceFiles: processedFiles,
          editableText: combinedEditableText,
          parsedResult,
          medications: extractedMeds,
          selectedMedIndices: extractedMeds.map(() => true),
          selectedVariantIndices: extractedVariants.map(() => true),
          adverseReactions: extractedAdrs,
          selectedAdrIndices: extractedAdrs.map(() => true),
          warnings: extractionWarnings,
          averageConfidence: avgConfidence,
          totalPagesProcessed: totalOcrPages,
          ocrEngine: LOCAL_OCR_ENGINE_LABEL,
        });
        this.uploadStatusMessage.set(
          'Local browser OCR completed. Please verify the extracted medications, genetic findings, and prior adverse reactions before applying.'
        );
        return;
      }

      const previous = this.patient();
      const isDiff = isDifferentPatient(previous, parsedResult.patientProfile.name, parsedResult.patientProfile.dateOfBirth);

      // Real patient documents must never inherit demo-unlocked report state
      this.pgx.isDemoMode.set(false);
      this.payment.setDemoReportAccess(false);

      // Apply & append for non-OCR digital selectable-text documents
      this.pgx.applyParsedPatientRecord(
        parsedResult,
        processedFiles.map((f) => ({ name: f.name, size: f.size, type: f.type }))
      );

      this.syncPatientToAllServices();
      this.analytics.trackDnaUploaded(files[0]?.name || files[0]?.type || 'unknown');

      const activePt = this.patient();
      const totalDocs = this.loadedDocuments().length;
      const totalMeds = this.currentMedications().length;
      const totalFindings = this.patientDnaFindings().length + this.patientInteractionFindings().length;

      let msg = '';
      if (isDiff && previous) {
        msg = `New patient record loaded for ${activePt?.name || 'patient'}. Previous records (${previous.name}) cleared. Total documents: ${totalDocs}.`;
      } else {
        msg = `Appended ${files.length} record${files.length > 1 ? 's' : ''} to ${activePt?.name || 'patient'}! All previous records preserved (${totalDocs} total documents, ${totalMeds} active medicines, ${totalFindings} findings to discuss).`;
      }

      this.uploadStatusMessage.set(msg);
      this.uploadSuccessMsg.set(msg);

      setTimeout(() => {
        if (this.uploadStatusMessage() === msg) {
          this.uploadStatusMessage.set(null);
        }
      }, 8000);
    } catch (err: unknown) {
      if (token.isCancelled) {
        this.uploadStatusMessage.set('Local extraction & OCR cancelled by user.');
        return;
      }
      const errMsg = err instanceof Error ? err.message : String(err);
      this.parseError.set(`Upload error: ${errMsg}`);
    } finally {
      if (this.currentExtractionToken === token) {
        this.currentExtractionToken = null;
      }
      this.extractionProgress.set(null);
      this.isUploadingAndAppending.set(false);
    }
  }

  toggleOcrVerificationConfirmed(event: Event) {
    const input = event.target as HTMLInputElement;
    this.ocrVerificationConfirmed.set(Boolean(input.checked));
  }

  toggleModalOcrVerificationConfirmed(event: Event) {
    const input = event.target as HTMLInputElement;
    this.modalOcrVerificationConfirmed.set(Boolean(input.checked));
  }

  toggleOcrMedicationSelection(index: number) {
    this.pendingOcrVerification.update((state) => {
      if (!state) return null;
      const next = [...state.selectedMedIndices];
      next[index] = !next[index];
      return { ...state, selectedMedIndices: next };
    });
  }

  toggleOcrVariantSelection(index: number) {
    this.pendingOcrVerification.update((state) => {
      if (!state) return null;
      const next = [...state.selectedVariantIndices];
      next[index] = !next[index];
      return { ...state, selectedVariantIndices: next };
    });
  }

  toggleOcrAdrSelection(index: number) {
    this.pendingOcrVerification.update((state) => {
      if (!state) return null;
      const next = [...state.selectedAdrIndices];
      next[index] = !next[index];
      return { ...state, selectedAdrIndices: next };
    });
  }

  updatePendingOcrMedicationField(
    index: number,
    field: 'name' | 'dose' | 'frequency',
    event: Event
  ) {
    const value = (event.target as HTMLInputElement).value;
    this.pendingOcrVerification.update((state) => {
      if (!state) return null;
      const meds = state.medications.map((m, i) =>
        i === index
          ? {
              ...m,
              [field]: value,
              ...(field === 'name' ? { genericName: value } : {}),
            }
          : m
      );
      return { ...state, medications: meds };
    });
  }

  updatePendingOcrEditableText(event: Event) {
    const value = (event.target as HTMLTextAreaElement).value;
    this.pendingOcrVerification.update((state) =>
      state ? { ...state, editableText: value } : null
    );
  }

  async reparsePendingOcrText() {
    const state = this.pendingOcrVerification();
    if (!state) return;
    this.isReparsingOcrText.set(true);
    try {
      const reparsed = await this.pgx.parsePatientDocuments([
        {
          name: state.sourceFiles[0]?.name || 'Verified_OCR_Document.txt',
          type: state.sourceFiles[0]?.type || 'text/plain',
          textContent: state.editableText,
          size: state.editableText.length,
        },
      ]);
      const extractedMeds: UserConfirmedMedication[] = (
        reparsed.currentMedications ?? reparsed.medications ?? []
      ).map((m) => ({ ...m }));
      const extractedVariants = reparsed.detectedVariants ?? reparsed.genomicFindings ?? [];
      const extractedAdrs = (reparsed.adverseReactionHistory ?? []).map((a) => ({ ...a }));

      this.ocrVerificationConfirmed.set(false);
      this.pendingOcrVerification.set({
        ...state,
        parsedResult: reparsed,
        medications: extractedMeds,
        selectedMedIndices: extractedMeds.map(() => true),
        selectedVariantIndices: extractedVariants.map(() => true),
        adverseReactions: extractedAdrs,
        selectedAdrIndices: extractedAdrs.map(() => true),
      });
    } finally {
      this.isReparsingOcrText.set(false);
    }
  }

  confirmAndApplyOcrVerification() {
    const state = this.pendingOcrVerification();
    if (!state || !this.ocrVerificationConfirmed()) return;

    const verifiedMeds = state.medications
      .filter((_, idx) => state.selectedMedIndices[idx])
      .filter((m) => (m.name || '').trim().length > 0);
    const allVariants =
      state.parsedResult.detectedVariants ?? state.parsedResult.genomicFindings ?? [];
    const verifiedVariants = allVariants.filter((_, idx) => state.selectedVariantIndices[idx]);
    const verifiedAdrs = state.adverseReactions
      .filter((_, idx) => state.selectedAdrIndices[idx])
      .map((a) => ({ ...a, confirmed: true }));

    const verifiedParsed: ParsedPatientDocumentResult = {
      ...state.parsedResult,
      currentMedications: verifiedMeds,
      medications: verifiedMeds,
      detectedVariants: verifiedVariants,
      genomicFindings: verifiedVariants,
      adverseReactionHistory: verifiedAdrs,
    };

    const previous = this.patient();
    const isDiff = isDifferentPatient(
      previous,
      verifiedParsed.patientProfile.name,
      verifiedParsed.patientProfile.dateOfBirth
    );

    // Real verified OCR documents must never inherit demo-unlocked report state
    this.pgx.isDemoMode.set(false);
    this.payment.setDemoReportAccess(false);

    this.pgx.applyParsedPatientRecord(
      verifiedParsed,
      state.sourceFiles.map((f) => ({ name: f.name, size: f.size, type: f.type }))
    );

    this.syncPatientToAllServices();
    const firstFile = state.sourceFiles[0];
    this.analytics.trackDnaUploaded(firstFile?.name || firstFile?.type || 'local_ocr');

    this.pendingOcrVerification.set(null);
    this.ocrVerificationConfirmed.set(false);
    this.showOcrRawTextEditor.set(false);

    const activePt = this.patient();
    const msg =
      isDiff && previous
        ? `Verified OCR records applied for ${activePt?.name || 'patient'} (${verifiedMeds.length} medication(s), ${verifiedVariants.length} genetic variant(s)).`
        : `Verified local OCR records applied (${verifiedMeds.length} medication(s), ${verifiedVariants.length} genetic variant(s)). All processing stayed locally in your browser.`;
    this.uploadStatusMessage.set(msg);
    this.uploadSuccessMsg.set(msg);
  }

  discardPendingOcrVerification() {
    this.pendingOcrVerification.set(null);
    this.ocrVerificationConfirmed.set(false);
    this.showOcrRawTextEditor.set(false);
    this.uploadStatusMessage.set(
      'Unverified OCR draft discarded. You can retry with a clearer scan or enter medications manually.'
    );
  }

  async onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const filesArray = Array.from(input.files);
      input.value = '';
      await this.processAndAppendUploadedFiles(filesArray);
    }
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOver.set(true);
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOver.set(false);
  }

  async onDropFiles(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      const filesArray = Array.from(event.dataTransfer.files);
      await this.processAndAppendUploadedFiles(filesArray);
    }
  }

  private async handleIncomingFiles(fileList: FileList | File[]) {
    this.parseError.set(null);
    this.activeSampleBundle.set(null);
    this.parsedResult.set(null);
    this.lastAppliedOutcome.set(null);
    this.pdfExtractionReviewNeeded.set([]);
    this.modalOcrVerificationConfirmed.set(false);

    const newItems: {
      file?: File;
      name: string;
      size: number;
      type: string;
      textContent?: string;
      pdfExtraction?: PdfExtractionResult;
      usedLocalOcr?: boolean;
      ocrConfidence?: number;
      ocrWarnings?: string[];
    }[] = [];

    const filesArray = Array.from(fileList);
    for (const file of filesArray) {
      const resolvedMime = resolveSupportedOcrMimeType(file);
      newItems.push({
        file,
        name: file.name,
        size: file.size,
        type: resolvedMime || file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain'),
      });
    }

    this.stagedFiles.update((current) => [...current, ...newItems]);
  }

  private readFileAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsText(file);
    });
  }

  removeStagedFile(index: number) {
    this.stagedFiles.update((current) => current.filter((_, i) => i !== index));
    if (this.stagedFiles().length === 0) {
      this.parsedResult.set(null);
      this.pdfExtractionReviewNeeded.set([]);
      this.modalOcrVerificationConfirmed.set(false);
    }
  }

  clearStagedFiles() {
    this.cancelExtraction();
    this.stagedFiles.set([]);
    this.parsedResult.set(null);
    this.parseError.set(null);
    this.activeSampleBundle.set(null);
    this.lastAppliedOutcome.set(null);
    this.pdfExtractionReviewNeeded.set([]);
    this.modalOcrVerificationConfirmed.set(false);
  }

  cancelExtraction() {
    if (this.currentExtractionToken) {
      this.currentExtractionToken.cancel();
      this.currentExtractionToken = null;
    }
    void this.localOcr.cancelActiveJob();
    this.isParsingDocuments.set(false);
    this.extractionProgress.set(null);
  }

  confirmPagesGenuinelyBlank(fileName: string) {
    this.pdfExtractionReviewNeeded.update((list) =>
      list.filter((item) => item.fileName !== fileName)
    );
  }

  async forceOcrOnDocument(fileName: string) {
    const stagedList = this.stagedFiles();
    const targetIdx = stagedList.findIndex((f) => f.name === fileName);
    const targetItem = targetIdx >= 0 ? stagedList[targetIdx] : null;

    if (!targetItem || !targetItem.file) {
      this.parseError.set(
        `Cannot run local OCR on "${fileName}": original file handle is unavailable. Please re-select the PDF or image file.`
      );
      return;
    }

    const token = createCancellationToken();
    this.currentExtractionToken = token;
    this.isParsingDocuments.set(true);
    this.parseError.set(null);
    this.modalOcrVerificationConfirmed.set(false);

    try {
      const ocrRes = await this.localOcr.recognizeFile(targetItem.file, {
        cancellationToken: token,
        onProgress: (prog) => {
          this.extractionProgress.set({
            page: prog.currentPage,
            total: prog.totalPages,
            stage: `${prog.fileName}: ${prog.message}`,
            percent: prog.overallPercent,
          });
        },
      });

      if (ocrRes.status === 'cancelled' || token.isCancelled) {
        this.parseError.set('Local browser OCR was cancelled. No document was transmitted externally.');
        return;
      }

      if (ocrRes.status === 'failed') {
        this.parseError.set(
          ocrRes.errorMessage || `Local browser OCR failed for "${fileName}".`
        );
        return;
      }

      this.stagedFiles.update((list) =>
        list.map((item, idx) =>
          idx === targetIdx
            ? {
                ...item,
                textContent: ocrRes.combinedText,
                usedLocalOcr: true,
                ocrConfidence: ocrRes.averageConfidence,
                ocrWarnings: ocrRes.warnings,
                pdfExtraction: item.pdfExtraction
                  ? { ...item.pdfExtraction, ocrApplied: true, combinedText: ocrRes.combinedText }
                  : undefined,
              }
            : item
        )
      );

      this.pdfExtractionReviewNeeded.update((list) =>
        list.filter((item) => item.fileName !== fileName)
      );

      const processedFiles = this.stagedFiles().map((item) => ({
        name: item.name,
        type: item.type,
        textContent: item.textContent || '',
        size: item.size,
      }));
      const result = await this.pgx.parsePatientDocuments(processedFiles);
      this.parsedResult.set(result);
    } catch (err: unknown) {
      if (!token.isCancelled) {
        const msg = err instanceof Error ? err.message : String(err);
        this.parseError.set(`Local OCR error for "${fileName}": ${msg}`);
      }
    } finally {
      if (this.currentExtractionToken === token) {
        this.currentExtractionToken = null;
      }
      this.isParsingDocuments.set(false);
      this.extractionProgress.set(null);
    }
  }

  async executeParseDocuments() {
    const files = this.stagedFiles();
    if (files.length === 0) {
      this.parseError.set('Please stage at least one clinical PDF, image (PNG/JPEG/WebP), or sequencing file to parse.');
      return;
    }

    this.isParsingDocuments.set(true);
    this.parseError.set(null);
    this.pdfExtractionReviewNeeded.set([]);
    this.modalOcrVerificationConfirmed.set(false);
    const token = createCancellationToken();
    this.currentExtractionToken = token;

    try {
      const processedFiles: { name: string; type: string; textContent: string; size: number }[] = [];
      const updatedStaged = files.map((f) => ({ ...f }));

      for (let i = 0; i < updatedStaged.length; i++) {
        const item = updatedStaged[i];
        if (token.isCancelled) {
          throw new Error('Extraction was cancelled by user.');
        }

        let text = item.textContent || '';
        const resolvedMime = item.file ? resolveSupportedOcrMimeType(item.file) : null;

        // If file is PDF, execute strictly local client-side PDF.js text extraction, falling back to self-hosted Tesseract.js OCR for scanned pages
        if (item.file && (resolvedMime === 'application/pdf' || item.file.name.toLowerCase().endsWith('.pdf'))) {
          this.extractionProgress.set({
            page: 1,
            total: 1,
            stage: `Extracting selectable text locally from ${item.name}...`,
            percent: 15,
          });

          const pdfRes = await this.pdfExtractor.extractPdf(
            item.file,
            token,
            (page, total, stage) => {
              this.extractionProgress.set({
                page,
                total,
                stage,
                percent: total > 0 ? Math.round((page / total) * 100) : 25,
              });
            }
          );

          if (token.isCancelled || pdfRes.status === 'cancelled') {
            throw new Error('Extraction was cancelled by user.');
          }
          if (pdfRes.status === 'password_protected') {
            throw new Error(`Document "${item.name}" is password protected. Decrypt or unlock the PDF before parsing.`);
          }
          if (pdfRes.status === 'corrupt') {
            throw new Error(`Document "${item.name}" could not be read. File buffer may be corrupt.`);
          }
          if (pdfRes.status === 'empty') {
            throw new Error(`Document "${item.name}" is empty (0 pages or 0 bytes).`);
          }
          if (pdfRes.status === 'failed') {
            throw new Error(`Extraction failed for "${item.name}": ${pdfRes.errorMessage || 'Unable to parse document.'}`);
          }

          text = pdfRes.combinedText || '';
          const unreadablePages = pdfRes.unreadablePageNumbers ?? [];

          if (unreadablePages.length > 0) {
            const ocrRes = await this.localOcr.recognizeScannedPdf(item.file, {
              pageNumbers: unreadablePages,
              cancellationToken: token,
              onProgress: (prog) => {
                this.extractionProgress.set({
                  page: prog.currentPage,
                  total: prog.totalPages,
                  stage: `${prog.fileName}: ${prog.message}`,
                  percent: prog.overallPercent,
                });
              },
            });

            if (ocrRes.status === 'cancelled' || token.isCancelled) {
              throw new Error('Local browser OCR was cancelled by user.');
            }
            if (ocrRes.status === 'failed') {
              this.pdfExtractionReviewNeeded.update((curr) => [
                ...curr,
                {
                  fileName: item.name,
                  unreadablePages,
                  reasons: [ocrRes.errorMessage || 'Local browser OCR failed for scanned pages.'],
                },
              ]);
            } else {
              if (ocrRes.combinedText) {
                text = text ? `${text}\n\n${ocrRes.combinedText}` : ocrRes.combinedText;
              }
              item.usedLocalOcr = true;
              item.ocrConfidence = ocrRes.averageConfidence;
              item.ocrWarnings = ocrRes.warnings;
              pdfRes.ocrApplied = true;
              pdfRes.combinedText = text;
            }
          }

          item.textContent = text;
          item.pdfExtraction = pdfRes;
        } else if (item.file && isSupportedLocalOcrImageFile(item.file)) {
          // Run self-hosted local Tesseract.js OCR on PNG / JPEG / WebP image files
          const ocrRes = await this.localOcr.recognizeImageFile(item.file, {
            cancellationToken: token,
            onProgress: (prog) => {
              this.extractionProgress.set({
                page: prog.currentPage,
                total: prog.totalPages,
                stage: `${prog.fileName}: ${prog.message}`,
                percent: prog.overallPercent,
              });
            },
          });

          if (ocrRes.status === 'cancelled' || token.isCancelled) {
            throw new Error('Local browser OCR was cancelled by user.');
          }
          if (ocrRes.status === 'failed') {
            throw new Error(ocrRes.errorMessage || `Local browser OCR failed for "${item.name}".`);
          }

          text = ocrRes.combinedText || '';
          item.textContent = text;
          item.usedLocalOcr = true;
          item.ocrConfidence = ocrRes.averageConfidence;
          item.ocrWarnings = ocrRes.warnings;
        } else if (item.file && (item.file.type.startsWith('image/') || /\.(tiff?|bmp|heic|gif)$/i.test(item.name))) {
          throw new Error(
            `"${item.name}" is an unsupported image format. Local browser OCR supports Scanned PDF, PNG, JPEG, and WebP.`
          );
        } else if (item.file && !text) {
          text = await this.readFileAsText(item.file);
          item.textContent = text;
        }

        processedFiles.push({
          name: item.name,
          type: item.type,
          textContent: text,
          size: item.size,
        });
      }

      this.stagedFiles.set(updatedStaged);

      // Parse records locally with clinical entity extraction
      const result = await this.pgx.parsePatientDocuments(processedFiles);
      this.parsedResult.set(result);

      // NOTE: We DO NOT overwrite or apply to the active patient profile here!
      // The user must inspect and explicitly verify the extracted findings before confirmation.
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.parseError.set(msg || 'Document extraction encountered an issue.');
    } finally {
      if (this.currentExtractionToken === token) {
        this.currentExtractionToken = null;
      }
      this.isParsingDocuments.set(false);
      this.extractionProgress.set(null);
    }
  }

  isDifferentFromCurrent(candidateName?: string, candidateDob?: string): boolean {
    return isDifferentPatient(this.patient(), candidateName, candidateDob);
  }

  /**
   * Explicit User Confirmation: Applies parsed findings to the active patient profile.
   * Requires mandatory clinical verification checkbox when any staged document used local OCR.
   */
  confirmAndApplyPatientRecord() {
    const result = this.parsedResult();
    if (!result) return;
    if (this.stagedHasOcrDocuments() && !this.modalOcrVerificationConfirmed()) {
      this.parseError.set(
        'Mandatory verification required: please review the local OCR-extracted medications and genetic results and check the verification box before applying.'
      );
      return;
    }

    // Real confirmed records must never inherit demo-unlocked report state
    this.pgx.isDemoMode.set(false);
    this.payment.setDemoReportAccess(false);

    const primaryUploadedFile = this.stagedFiles()[0];
    const outcome = this.pgx.applyParsedPatientRecord(
      result,
      this.stagedFiles().map((f) => ({ name: f.name, size: f.size, type: f.type }))
    );
    const appliedPt = this.patient();
    this.lastAppliedOutcome.set({
      isDifferentPatient: outcome.isDifferentPatient,
      clearedPrevious: outcome.clearedPreviousData,
      message: outcome.message,
      patientName: appliedPt?.name || result.patientProfile.name,
      patientDob: appliedPt?.dateOfBirth || result.patientProfile.dateOfBirth,
      patientAge: appliedPt?.age || result.patientProfile.age,
      patientGender: appliedPt?.gender || result.patientProfile.gender,
      mrn: appliedPt?.mrn || result.patientProfile.mrn,
    });

    this.showLoadRecordsModal.set(false);
    this.stagedFiles.set([]);
    this.parsedResult.set(null);
    this.pdfExtractionReviewNeeded.set([]);
    this.modalOcrVerificationConfirmed.set(false);
    this.setTab('adjustments');

    this.uploadSuccessMsg.set(
      outcome.message ||
      `Patient record confirmed and active for ${appliedPt?.name || 'patient'}. Medications and findings organized.`
    );
    this.syncPatientToAllServices();
    this.analytics.trackDnaUploaded(primaryUploadedFile?.name || primaryUploadedFile?.type || 'unknown');
  }

  handleDeleteDocument(docId: string) {
    const res = this.pgx.deleteDocument(docId);
    this.uploadSuccessMsg.set(res.message);
    this.syncPatientToAllServices();
  }

  handleClearAllDocuments() {
    this.clearActivePatient();
    this.uploadSuccessMsg.set('All active documents and patient records have been removed.');
  }

  async handleUploadDocuments(files: File[]) {
    await this.processAndAppendUploadedFiles(files);
  }

  clearActivePatient() {
    this.pgx.clearPatientProfileAndMedicalRecords();
    this.uploadSuccessMsg.set(null);
    this.parsedResult.set(null);
    this.stagedFiles.set([]);
    this.lastAppliedOutcome.set(null);
    this.dis.syncWithPatientMedications([]);
    this.pv.syncWithPatientMedications([]);
  }

  updatePatientDemographics(name: string, dob: string, age: number, gender: string, mrn: string) {
    this.pgx.patientProfile.update((p) =>
      p
        ? {
            ...p,
            name: name.trim() || p.name,
            dateOfBirth: dob.trim() || p.dateOfBirth,
            age: Number(age) || p.age,
            gender: gender.trim() || p.gender,
            mrn: mrn.trim() || p.mrn,
          }
        : null
    );
  }

  dismissSwitchBanner() {
    this.pgx.dismissPatientSwitchAlert();
  }

  async quickUploadFromHeader(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      await this.handleIncomingFiles(input.files);
      input.value = '';
      this.showLoadRecordsModal.set(true);
      await this.executeParseDocuments();
    }
  }

  loadSampleBundle(type: 'multi_pathway' | 'cardio' | 'oncology' | 'pain' | 'ssri') {
    this.activeSampleBundle.set(type);
    const sample = this.pgx.loadSampleDocumentBundle(type);
    this.parsedResult.set(sample);
    this.stagedFiles.set(
      sample.extractedDocumentSummary.documentTypesIdentified.map((docName: string) => ({
        name: docName,
        size: 245 * 1024,
        type: 'application/pdf',
      }))
    );
  }

  setPrrSubTab(tab: 'multi_source' | 'patient_redflags' | 'calculator' | 'benchmarks' | 'scientific_papers') {
    this.prrSubTab.set(tab);
  }

  async initLiveFaersData() {
    try {
      const stats = await this.prrService.fetchDatabaseStats();
      this.liveDbStats.set(stats);
    } catch (e) {
      console.warn('Failed to fetch FAERS stats:', e);
    }
    await this.loadLiveBenchmarks();
  }

  async loadLiveBenchmarks(forceRefresh = false) {
    this.isLoadingLiveBenchmarks.set(true);
    this.liveBenchmarksError.set(null);
    try {
      const data = await this.prrService.fetchLiveBenchmarks(forceRefresh);
      this.liveFaersBenchmarks.set(data);
    } catch (err: unknown) {
      this.liveBenchmarksError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.isLoadingLiveBenchmarks.set(false);
    }
  }

  async fetchLivePrrForCalculator(drugName?: string) {
    const target = (drugName || this.calcDrugName()).trim();
    if (!target) return;

    this.isFetchingLiveCalc.set(true);
    this.calcLiveStatusMsg.set(null);
    try {
      const res = await this.prrService.fetchLiveFaersPrr(target);
      this.calcDrugName.set(res.generic || res.drug);
      this.calcA.set(res.liveA ?? 0);
      this.calcTotalDrug.set(res.liveTotalDrug ?? 0);
      this.calcC.set(res.liveC ?? 0);
      this.calcTotalOther.set(res.liveTotalOther ?? 0);
      this.activeLivePrrDetail.set(res);
      this.calcLiveStatusMsg.set(
        `Live FDA FAERS / AEMS statistics loaded for ${res.generic || res.drug}: ` +
          `${(res.liveA ?? 0).toLocaleString()} violence cases out of ${(res.liveTotalDrug ?? 0).toLocaleString()} total reports. ` +
          `Calculated PRR: ${res.livePrrDisplay} (${res.isRedFlag ? 'Disproportionate Signal / Red Flag' : 'No Disproportionality Signal'}).`
      );
    } catch (err: unknown) {
      this.calcLiveStatusMsg.set(
        `Error loading live statistics: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      this.isFetchingLiveCalc.set(false);
    }
  }

  loadLiveBenchmarkIntoCalculator(liveItem: LiveFaersPrrResult) {
    this.calcDrugName.set(liveItem.generic || liveItem.drug);
    this.calcA.set(liveItem.liveA ?? 0);
    this.calcTotalDrug.set(liveItem.liveTotalDrug ?? 0);
    this.calcC.set(liveItem.liveC ?? 0);
    this.calcTotalOther.set(liveItem.liveTotalOther ?? 0);
    this.activeLivePrrDetail.set(liveItem);
    this.calcLiveStatusMsg.set(
      `Loaded live statistics for ${liveItem.generic || liveItem.drug}: ` +
        `${(liveItem.liveA ?? 0).toLocaleString()} cases / ${(liveItem.liveTotalDrug ?? 0).toLocaleString()} reports (PRR ${liveItem.livePrrDisplay}).`
    );
  }

  loadPresetIntoCalculator(drugKey: string) {
    const b = PUBLISHED_BENCHMARKS[drugKey.toLowerCase()];
    if (!b) return;
    this.calcDrugName.set(b.generic);
    this.calcA.set(b.violenceCases);
    this.calcTotalDrug.set(b.allCauseCases);
    this.calcC.set(1937 - b.violenceCases);
    this.calcTotalOther.set(780169 - b.allCauseCases);
    this.activeLivePrrDetail.set(null);
    this.calcLiveStatusMsg.set(
      `Loaded historical benchmark for ${b.generic} (${b.drug}) from Moore et al. 2010: ${b.violenceCases} cases / ${b.allCauseCases} reports (Published PRR ${b.publishedPrr}x).`
    );
  }

  selectBenchmark(b: PublishedBenchmark) {
    this.selectedBenchmark.set(b);
  }


  // --- Encryption Methods ---
  openPassphraseModal() {
    this.passphraseInput.set(this.crypto.currentPassphrase());
    this.showPassphraseModal.set(true);
  }

  closePassphraseModal() {
    this.showPassphraseModal.set(false);
  }

  savePassphrase() {
    if (this.passphraseInput().trim()) {
      this.crypto.setPassphrase(this.passphraseInput());
      this.crypto.encryptData({
        patient: this.patient(),
        variants: this.variants(),
        medications: this.medications(),
      });
      this.showPassphraseModal.set(false);
    }
  }

  generateNewPassphrase() {
    const generated = this.crypto.generateSecurePassphrase();
    this.passphraseInput.set(generated);
  }

  // --- openFDA Explorer ---
  async searchOpenFda(query = this.fdaSearchQuery()) {
    const drug = query.trim();
    if (!drug) return;

    this.isSearchingFda.set(true);
    this.fdaSearchError.set(null);

    try {
      const [reactionsRes, labelRes] = await Promise.all([
        fetch(getApiUrl(`/api/openfda/reactions?drug=${encodeURIComponent(drug)}`)),
        fetch(getApiUrl(`/api/openfda/label?drug=${encodeURIComponent(drug)}`)),
      ]);

      if (reactionsRes.ok) {
        this.fdaSearchResults.set(await reactionsRes.json());
      }
      if (labelRes.ok) {
        this.fdaSearchLabel.set(await labelRes.json());
      }
    } catch (err: unknown) {
      this.fdaSearchError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.isSearchingFda.set(false);
    }
  }

  // --- PharmGKB Explorer ---
  async searchPharmGkb(gene = this.pharmGkbSearchGene(), drug = this.pharmGkbSearchDrug()) {
    this.isSearchingPharmGkb.set(true);
    this.pharmGkbSearchError.set(null);

    try {
      const res = await this.pgx.queryPharmGkbDirect(gene, drug);
      this.pharmGkbSearchResults.set(res);
    } catch (err: unknown) {
      this.pharmGkbSearchError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.isSearchingPharmGkb.set(false);
    }
  }


  // --- Medication Management ---
  openAddMedModal() {
    this.medForm.reset({
      name: '',
      genericName: '',
      dose: '',
      frequency: 'Once daily',
      route: 'Oral',
      indication: '',
    });
    this.showAddMedModal.set(true);
  }

  closeAddMedModal() {
    this.showAddMedModal.set(false);
  }

  submitAddMed() {
    if (this.medForm.invalid) return;
    const val = this.medForm.value;
    const newMed: Medication = {
      id: 'med-' + Date.now(),
      name: val.name,
      genericName: val.genericName || val.name,
      dose: val.dose,
      frequency: val.frequency,
      route: val.route,
      indication: val.indication,
      status: 'confirmed',
    };
    this.pgx.addMedication(newMed);
    this.showAddMedModal.set(false);
    this.pgx.runClinicalAnalysis();
    this.analytics.trackMedAdded(this.currentMedications().length, 'manual');
  }

  removeMed(id: string) {
    this.pgx.removeMedication(id);
    this.pgx.runClinicalAnalysis();
  }

  // --- Prior Treatment Management ---
  openAddTreatmentModal() {
    this.treatmentForm.reset({
      treatment: '',
      year: new Date().getFullYear().toString(),
      adverseEffect: '',
      severity: 'Moderate',
      notes: '',
    });
    this.showAddTreatmentModal.set(true);
  }

  closeAddTreatmentModal() {
    this.showAddTreatmentModal.set(false);
  }

  submitAddTreatment() {
    if (this.treatmentForm.invalid) return;
    const val = this.treatmentForm.value;
    const newTreatment: PriorTreatment = {
      id: 'pt-' + Date.now(),
      treatment: val.treatment,
      year: val.year,
      adverseEffect: val.adverseEffect,
      severity: val.severity,
      notes: val.notes,
    };
    this.pgx.addPriorTreatment(newTreatment);
    this.showAddTreatmentModal.set(false);
    this.pgx.runClinicalAnalysis();
  }

  removeTreatment(id: string) {
    this.pgx.removePriorTreatment(id);
    this.pgx.runClinicalAnalysis();
  }

  // --- Clinical & Laboratory File Upload & Organization ---
  async onFileUpload(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    input.value = '';

    await this.handleIncomingFiles([file]);
    this.showLoadRecordsModal.set(true);
    await this.executeParseDocuments();
  }

  openCustomDnaModal() {
    this.showCustomDnaModal.set(true);
  }

  closeCustomDnaModal() {
    this.showCustomDnaModal.set(false);
  }

  async applyCustomDnaText() {
    const text = this.rawDnaInput().trim();
    if (text) {
      const nowFormatted =
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
        ', ' +
        new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

      this.pgx.addLoadedDocument({
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: `Pasted_Laboratory_Notes_${new Date().toISOString().slice(0, 10)}.txt`,
        type: 'lab_panel',
        format: 'TXT',
        sizeBytes: text.length,
        uploadedAt: nowFormatted,
        patientName: this.patient()?.name || 'Active Patient',
        summary: `User-entered laboratory or clinical notes. Labeled: Reported by the laboratory; not independently interpreted by this application.`,
        status: 'Active & Parsed',
        source: 'User Upload',
      });

      // Parse custom lab notes so enzymes and star alleles are extracted into active profile
      const parsed = await this.pgx.parsePatientDocuments([
        {
          name: `Pasted_Laboratory_Notes_${new Date().toISOString().slice(0, 10)}.txt`,
          type: 'text/plain',
          textContent: text,
          size: text.length,
        },
      ]);
      // User-pasted lab notes represent real patient data, never demo-unlocked state
      this.pgx.isDemoMode.set(false);
      this.payment.setDemoReportAccess(false);

      this.pgx.applyParsedPatientRecord(parsed);
      this.analytics.trackDnaUploaded('pasted_text');

      this.uploadSuccessMsg.set(
        `Laboratory report notes saved to active documents and parsed. Patient enzyme profile and variants updated.`
      );
      this.showCustomDnaModal.set(false);
      this.pgx.runClinicalAnalysis();
    }
  }

  // --- Google Workspace Forms Integration ---
  async handleGoogleSignIn() {
    await this.formsIntake.signInWithGoogle();
  }

  async handleGoogleSignOut() {
    await this.formsIntake.signOutGoogle();
  }

  promptCreateWorkspaceForm() {
    this.showWorkspaceConfirmModal.set(true);
  }

  cancelWorkspaceConfirm() {
    this.showWorkspaceConfirmModal.set(false);
  }

  async confirmCreateWorkspaceForm() {
    this.showWorkspaceConfirmModal.set(false);
    await this.formsIntake.createIntakeForm();
  }

  async syncGoogleFormSubmissions() {
    const submissions = await this.formsIntake.syncFormResponses();
    if (submissions.length > 0) {
      const latest = submissions[submissions.length - 1];
      // Automatically incorporate latest patient notes into active intake
      const answersText = latest.answers.map((a: { question: string; response: string }) => `${a.question}: ${a.response}`).join('\n');
      this.pgx.medicalHistory.update((prev) => `${prev}\n[Google Forms Intake Sync]: ${answersText}`);
      this.pgx.runClinicalAnalysis();
    }
  }

  viewFullPhysicianPacket() {
    this.showDoctorReportModal.set(false);
    this.activeMainTab.set('advanced');
    this.activeTab.set('report');
  }

  copyDoctorReportText() {
    const p = this.patient();
    const hasDna = this.hasGeneticProfile();
    const meds = this.currentMedications();
    const dna = hasDna ? this.patientDnaFindings() : [];
    const inters = this.patientInteractionFindings();
    const questions = this.doctorReportQuestionsList();
    const packet = this.summaryPacket();

    let text = `===============================================================================\n`;
    text += hasDna
      ? `HEALTHCARE PROFESSIONAL DISCUSSION PACKET & GENOMIC RED FLAG DOSSIER\n`
      : `HEALTHCARE PROFESSIONAL DISCUSSION PACKET & MEDICATION SAFETY BRIEFING\n`;
    text += `Prepared for Prescribing Physician, Clinical Pharmacist & Healthcare Team\n`;
    text += `===============================================================================\n\n`;

    text += `PATIENT DEMOGRAPHICS & RECORD IDENTIFIERS:\n`;
    text += `• Patient Name: ${p?.name || 'N/A'}\n`;
    text += `• MRN / Record ID: ${p?.mrn || 'N/A'}\n`;
    if (p?.dateOfBirth) text += `• Date of Birth: ${p.dateOfBirth}\n`;
    if (p?.age) text += `• Age / Gender: ${p.age} years | ${p.gender || 'Not specified'}\n`;
    text += `• Clinical Indication / History: ${this.pgx.medicalHistory() || 'None documented'}\n`;
    text += `• Evaluation Date: ${new Date().toLocaleDateString()}\n\n`;

    if (meds.length > 0) {
      text += `===============================================================================\n`;
      text += `CLINICAL BRIEFING: EVALUATING POTENTIAL MEDICATION ADVERSE EFFECTS\n`;
      text += `Why Emerging Symptoms May Represent Drug Adverse Effects, NOT Underlying Progression\n`;
      text += `===============================================================================\n\n`;
      if (hasDna) {
        text += `1. PHARMACOKINETIC ACCUMULATION (AUC & CLEARANCE COLLAPSE):\n`;
        text += `   - Hepatic clearance is determined by inherited CYP enzyme phenotypes.\n`;
        text += `   - In patients with loss-of-function alleles, steady-state plasma concentrations (Css) and Area Under the Curve (AUC) accumulate to supratherapeutic levels.\n`;
        text += `   - Standard therapeutic doses can act as severe overexposures in compromised metabolic phenotypes.\n\n`;

        text += `2. PHENOCONVERSION & COMPETITIVE ENZYME GRIDLOCK:\n`;
        text += `   - Co-prescribed enzyme inhibitors can phenoconvert normal or intermediate metabolizers into functional poor metabolizers.\n`;
        text += `   - Trapped parent drugs escalate neurotoxicity and adverse systemic reactions.\n\n`;

        text += `3. CRITICAL DIAGNOSTIC DISTINCTION: AKATHISIA VS. REFRACTORY ANXIETY:\n`;
        text += `   - Severe inner motor restlessness, pacing, rocking, insomnia, intense agitation, and bruxism are cardinal signs of DRUG-INDUCED AKATHISIA.\n`;
        text += `   - Akathisia is a pharmacokinetic Adverse Drug Event, NOT a psychiatric relapse.\n\n`;

        text += `4. CPIC LEVEL A & REGULATORY SURVEILLANCE CONCORDANCE:\n`;
        text += `   - CPIC Level A clinical guidelines recommend dosage adjustments or switching to alternative drugs when metabolic bottlenecks occur.\n`;
        text += `   - Multi-national pharmacovigilance databases provide disproportionality signals (PRR/ROR) to inform clinical vigilance.\n\n`;
      } else {
        text += `1. SPONTANEOUS REPORTING SIGNALS (FDA FAERS PRR / ROR):\n`;
        text += `   - Proportional Reporting Ratios (PRR) and Reporting Odds Ratios (ROR) measure disproportionality within submitted FDA FAERS reports (1.0x = comparator baseline).\n`;
        text += `   - They are NOT incidence rates, do NOT adjust for prescription exposure without validated exposure data, and NEVER alone establish a clinical contraindication.\n\n`;

        text += `2. ESTABLISHED DRUG-DRUG INTERACTIONS (CONTRAINDICATIONS VS. WARNINGS):\n`;
        text += `   - Co-prescribed medications are stratified into FDA Absolute Contraindications versus Warnings & Precautions (e.g., additive anticoagulant/NSAID bleeding risk).\n\n`;

        text += `3. CRITICAL DIAGNOSTIC DISTINCTION: AKATHISIA VS. REFRACTORY ANXIETY:\n`;
        text += `   - Severe inner motor restlessness, pacing, rocking, insomnia, intense agitation, and bruxism can represent DRUG-INDUCED AKATHISIA rather than psychiatric progression.\n\n`;

        text += `4. MULTI-NATIONAL SURVEILLANCE & FDA BOXED WARNINGS:\n`;
        text += `   - Independent regulatory databases (openFDA FAERS, Health Canada Vigilance, PMDA Japan) and official FDA labeling inform clinical vigilance.\n\n`;
      }
    }

    text += `===============================================================================\n`;
    text += `FLAGGED MEDICATIONS (PRESCRIBING RISK SCORE 1-10 & SAFETY EVIDENCE):\n`;
    text += `Scale: 1 = Lowest Risk, 10 = Highest Risk\n`;
    text += `===============================================================================\n\n`;

    const contraList = packet.confirmedMedications.filter((m) => m.isContraindicated);
    if (contraList.length === 0) {
      text += `No medications currently flagged with elevated safety signals.\n\n`;
    } else {
      for (const cm of contraList) {
        const cs = cm.contraindicationStatus;
        const risk = this.getMedicationRiskAssessment(cm.medication);
        const useGeneticDefect = Boolean(hasDna && cs?.hasMetabolizerDefect);
        const pgxEval = useGeneticDefect
          ? evaluateDrugSpecificPgx(cm.medication.name, cm.medication.genericName, this.pgx.resolvedPharmacogenes())
          : null;
        const isContraStatus =
          risk.isDualMetabolicAdrContraindicated || pgxEval?.clinicalActionTier === 'contraindicated';
        const statusTag = isContraStatus ? `CONTRAINDICATED · ${risk.tier.toUpperCase()}` : risk.tier.toUpperCase();
        text += `[!] RISK SCORE ${risk.score}/10 (${statusTag}): ${cm.medication.name.toUpperCase()} (${cm.medication.genericName || cm.medication.name})\n`;
        text += `    • Current Regimen: ${cm.medication.dose} | ${cm.medication.frequency} | ${cm.medication.route}\n`;
        text += `    • Risk Score Breakdown: ${risk.factors.length > 0 ? risk.factors.map((f) => `${f.label} (+${f.points})`).join('; ') : 'Baseline risk'}\n`;
        text += `    • Primary Clinical Rationale: ${cs?.primaryReason || cm.contraindicationReason}\n`;
        if (useGeneticDefect) {
          text += `    • Genetic Pathway Trigger: ${cs?.gene || 'PGx'} (${cs?.phenotype || 'Altered Function'})\n`;
          text += `    • Pharmacokinetic Impact: ${pgxEval?.mechanismSummary || 'Altered drug-specific pharmacogenomic processing documented in genetic report.'}\n`;
        }
        if (typeof cs?.prrValue === 'number') {
          text += `    • Statistical FDA FAERS Signal: PRR ${cs.prrValue.toFixed(2)}x${typeof cs.chiSquare === 'number' ? ` (Yates Chi-square: ${cs.chiSquare.toFixed(1)})` : ''} — Spontaneous reporting disproportionality metric only (not an incidence rate; does not adjust for prescription exposure).\n`;
        }
        if (cs?.boxedWarningSummary) {
          text += `    • FDA Prescribing Information Boxed Warning: ${cs.boxedWarningSummary}\n`;
        }
        text += pgxEval?.prescribingGuidance
          ? `    • Prescriber Recommendation: ${pgxEval.prescribingGuidance} (${pgxEval.guidelineVersion})\n\n`
          : useGeneticDefect
            ? `    • Prescriber Recommendation: Review drug-specific CPIC/FDA guidance with prescribing physician or pharmacist; do not discontinue abruptly.\n\n`
            : `    • Prescriber Recommendation: Monitor closely for adverse reactions and review risk-benefit profile and alternatives with prescribing physician; do not discontinue abruptly.\n\n`;
      }
    }

    if (hasDna && packet.laboratoryFindings.length > 0) {
      text += `===============================================================================\n`;
      text += `LABORATORY-REPORTED GENETIC & BIOMARKER FINDINGS:\n`;
      text += `===============================================================================\n`;
      for (const lab of packet.laboratoryFindings) {
        text += `• Gene: ${lab.gene}\n`;
        text += `  - Genotype: ${lab.reportedGenotype} | Phenotype: ${lab.reportedPhenotype}\n`;
        text += `  - Laboratory: ${lab.labName} (Report Date: ${lab.reportDate})\n`;
        text += `  - Source Text: "${lab.exactSupportingText}"\n\n`;
      }
    }

    text += `===============================================================================\n`;
    text += `CURRENT MEDICATIONS EVALUATED (${meds.length}) — PRESCRIBING RISK SCORES (1-10):\n`;
    text += `===============================================================================\n`;
    for (const m of meds) {
      const risk = this.getMedicationRiskAssessment(m);
      const tierDisplay = risk.isDualMetabolicAdrContraindicated ? 'Contraindicated' : risk.tier;
      text += `• ${m.name} (${m.genericName || m.name}) — Risk Score: ${risk.score}/10 (${tierDisplay}) | Dose: ${m.dose} | Route: ${m.route || 'Oral'} | Regimen: ${m.frequency || 'Daily'}\n`;
    }
    text += `\n`;

    if (hasDna && dna.length > 0) {
      text += `===============================================================================\n`;
      text += `PATIENT-SPECIFIC GENE-DRUG CLEARANCE FINDINGS (${dna.length}):\n`;
      text += `===============================================================================\n`;
      for (const d of dna) {
        text += `• ${d.medicineName} (${d.genericName}) [Pathway: ${d.gene} - ${d.phenotype}]\n`;
        text += `  - Mechanism: ${d.plainPhenotypeDescription}\n`;
        text += `  - Guidance: ${d.clinicalGuidance}\n\n`;
      }
    }

    if (inters.length > 0) {
      text += `===============================================================================\n`;
      text += hasDna
        ? `DOCUMENTED DRUG-DRUG-GENE INTERACTIONS (${inters.length}):\n`
        : `DOCUMENTED DRUG-DRUG INTERACTIONS (${inters.length}):\n`;
      text += `===============================================================================\n`;
      for (const i of inters) {
        text += `• Combination: ${i.medicineNames} [Severity: ${i.severity}]\n`;
        text += `  - Mechanism: ${i.plainExplanation}\n`;
        text += `  - Surveillance: ${i.warningSigns}\n`;
        text += `  - Suggested Prescriber Action: ${i.suggestedAction}\n\n`;
      }
    }

    text += `===============================================================================\n`;
    text += `SAFE SUPERVISED DEPRESCRIBING PROTOCOL:\n`;
    text += `===============================================================================\n`;
    text += `WARNING: DO NOT DISCONTINUE RED-FLAGGED MEDICATIONS ABRUPTLY.\n`;
    text += `• Abrupt cessation precipitates severe discontinuation symptoms, acute autonomic instability, and rebound effects.\n`;
    text += `• Recommended: Formulate a slow, hyperbolic physician-supervised taper schedule (10% to 25% dose reduction every 2 to 4 weeks).\n`;
    text += hasDna
      ? `• For alternative pharmacotherapy, select agents that bypass impaired CYP pathways or consider evidence-based non-pharmacological modalities.\n\n`
      : `• For alternative pharmacotherapy, evaluate agents with a more favorable adverse-event profile or evidence-based non-pharmacological modalities.\n\n`;

    text += `===============================================================================\n`;
    text += `TOPICS & QUESTIONS FOR PRESCRIBING PHYSICIAN / CLINICAL TEAM:\n`;
    text += `===============================================================================\n`;
    for (let i = 0; i < questions.length; i++) {
      text += `${i + 1}. ${questions[i]}\n`;
    }
    text += `\n===============================================================================\n`;
    text += `CONFIDENTIAL HEALTHCARE PROFESSIONAL CLINICAL BRIEFING - PRESCRIPTION SCREEN\n`;

    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        this.reportCopySuccess.set(true);
        setTimeout(() => this.reportCopySuccess.set(false), 3500);
      }).catch(() => {
        this.fallbackCopyText(text);
      });
    } else {
      this.fallbackCopyText(text);
    }
  }

  private fallbackCopyText(text: string) {
    if (typeof document === 'undefined') return;
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      this.reportCopySuccess.set(true);
      setTimeout(() => this.reportCopySuccess.set(false), 3500);
    } catch {
      // ignore
    }
  }

  async downloadDiscussionPacketPdf() {
    this.isGeneratingPdf.set(true);
    try {
      const hasDna = this.hasGeneticProfile();
      const packet = this.summaryPacket();
      const meds = this.currentMedications();
      const dna = hasDna ? this.patientDnaFindings() : [];
      const inters = this.patientInteractionFindings();
      const prrFindings = this.patientPrrOnlyFindings();
      const enzymeMetabolism = hasDna ? this.patientEnzymeMetabolism() : undefined;
      const questions = this.doctorReportQuestionsList();
      const medHistory = this.pgx.medicalHistory();
      const patient = this.patient();

      const clinicalEvidenceSummary = this.clinicalEvidenceSummary();
      const clinicalTierReport = this.clinicalTierReport();

      await this.pdfExport.exportDiscussionPacketPdf({
        packet,
        medications: meds,
        dnaFindings: dna,
        interactions: inters,
        prrFindings,
        enzymeMetabolism,
        questions,
        medicalHistory: medHistory,
        patient,
        hasGeneticData: hasDna,
        hasCyp450GeneticVariation: this.hasAnyCyp450GeneticVariation(),
        confirmedAdverseReactions: this.pgx.confirmedAdverseReactions(),
        clinicalEvidenceSummary,
        clinicalTierReport,
      });

      this.pdfDownloadSuccess.set(true);
      if (this.payment.isReportUnlocked() && !this.pgx.isDemoMode()) {
        this.analytics.track(
          'report_downloaded',
          {
            hasGeneticData: hasDna,
            medicationCountBucket: this.analytics.bucketMedicationCount(meds.length),
          },
          `dl_${this.payment.activeSessionId() || 'paid'}`
        );
      }
      setTimeout(() => this.pdfDownloadSuccess.set(false), 4500);
    } catch (err) {
      console.error('Failed to generate discussion packet PDF:', err);
    } finally {
      this.isGeneratingPdf.set(false);
    }
  }

  printReport() {
    if (typeof window !== 'undefined') {
      try {
        window.print();
      } catch (err) {
        console.warn('window.print was restricted by browser environment:', err);
        this.copyDoctorReportText();
      }
    }
  }
}
