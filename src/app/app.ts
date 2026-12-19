import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  computed,
  OnInit,
  PLATFORM_ID,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd, RouterOutlet, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { CryptoVault } from './services/crypto.service';
import { PharmacogenomicsAdvisor, isDifferentPatient, normalizeEnzymePhenotype } from './services/pharmacogenomics.service';
import { GoogleFormsIntake } from './services/google-forms.service';
import { PdfExportService } from './services/pdf-export.service';
import { GeneDrugMatrix } from './components/gene-drug-matrix';
import { DocumentManager } from './components/document-manager';
import { FaersPrrRorGraph } from './components/faers-prr-ror-graph';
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
} from './models/health.models';
import { generatePatientPharmacovigilanceRows } from './utils/pharmacovigilance-dataset';
import {
  calculateMedicationRiskScore,
  isWarningOnlyFlag,
  MedicationRiskAssessment,
} from './utils/medication-risk-score';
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
import { AnalyticsService } from './services/analytics.service';
import { PRICING_CONFIG } from './config/pricing.config';
import {
  LandingPage,
  type LandingMedicationEntry,
  type DemoScenarioId,
} from './components/landing-page';

const GUIDE_ROUTE_PREFIXES = [
  '/resources',
  '/medication-interaction-checker',
  '/pharmacogenomic-testing',
  '/how-to-read-a-pharmacogenomic-report',
  '/cyp450-medication-metabolism',
  '/cyp2c19-and-lexapro',
  '/cyp2d6-medication-metabolism',
  '/medication-review-checklist',
  '/how-to-check-prescription-side-effects',
  '/understanding-fda-adverse-event-reports',
  '/medication-review-for-caregivers',
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-root',
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    ReactiveFormsModule,
    MatIconModule,
    GeneDrugMatrix,
    DocumentManager,
    FaersPrrRorGraph,
    MultiSourceDashboard,
    DrugInteractionScreener,
    LandingPage,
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
  readonly analytics = inject(AnalyticsService);
  readonly pricing = PRICING_CONFIG;
  readonly crypto = inject(CryptoVault);
  readonly pgx = inject(PharmacogenomicsAdvisor);
  readonly formsIntake = inject(GoogleFormsIntake);
  readonly prrService = inject(PrrCalculatorService);
  readonly pdfExtractor = inject(PdfExtractorService);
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
  readonly doctorReportViewMode = signal<'full_dossier' | 'patient_summary'>('full_dossier');
  readonly reportCopySuccess = signal<boolean>(false);
  readonly isGeneratingPdf = signal<boolean>(false);
  readonly pdfDownloadSuccess = signal<boolean>(false);
  readonly isUploadingAndAppending = signal<boolean>(false);
  readonly uploadStatusMessage = signal<string | null>(null);

  // Quick medicine addition fields for patient flow (Step 1)
  readonly quickMedName = signal<string>('');
  readonly quickMedDose = signal<string>('20 mg');
  readonly quickMedFreq = signal<string>('Once daily');
  readonly quickMedForm = signal<MedicationFormType>('pill');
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
    const drug = this.calcDrugName().toLowerCase();
    const enzymeMeta = this.patientEnzymeMetabolism();
    let gene = 'CYP2C19';
    let phenotype = 'Normal Metabolizer';

    if (
      drug.includes('paroxetine') ||
      drug.includes('paxil') ||
      drug.includes('fluoxetine') ||
      drug.includes('prozac') ||
      drug.includes('codeine') ||
      drug.includes('tramadol') ||
      drug.includes('venlafaxine')
    ) {
      gene = 'CYP2D6';
      phenotype = enzymeMeta['CYP2D6']?.phenotype || 'Normal Metabolizer';
    } else if (
      drug.includes('lexapro') ||
      drug.includes('escitalopram') ||
      drug.includes('celexa') ||
      drug.includes('citalopram') ||
      drug.includes('sertraline') ||
      drug.includes('zoloft')
    ) {
      gene = 'CYP2C19';
      phenotype = enzymeMeta['CYP2C19']?.phenotype || 'Normal Metabolizer';
    } else if (drug.includes('warfarin') || drug.includes('coumadin') || drug.includes('celecoxib')) {
      gene = 'CYP2C9';
      phenotype = enzymeMeta['CYP2C9']?.phenotype || 'Normal Metabolizer';
    } else if (drug.includes('simvastatin') || drug.includes('zocor') || drug.includes('atorvastatin')) {
      gene = 'SLCO1B1';
      phenotype = enzymeMeta['SLCO1B1']?.phenotype || 'Normal Metabolizer';
    } else if (drug.includes('capecitabine') || drug.includes('xeloda') || drug.includes('5-fu')) {
      gene = 'DPYD';
      phenotype = enzymeMeta['DPYD']?.phenotype || 'Normal Metabolizer';
    }

    return this.prrService.calculatePrrFromTotals(
      {
        targetEventCount: this.calcA(),
        targetTotalReports: this.calcTotalDrug(),
        comparatorEventCount: this.calcC(),
        comparatorTotalReports: this.calcTotalOther(),
      },
      this.calcDrugName(),
      'Violence Towards Others',
      { gene, phenotype }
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

  // Multi-PDF upload & parsing states
  readonly stagedFiles = signal<
    { file?: File; name: string; size: number; type: string; textContent?: string; pdfExtraction?: PdfExtractionResult }[]
  >([]);
  readonly isDraggingOver = signal<boolean>(false);
  readonly isParsingDocuments = signal<boolean>(false);
  readonly extractionProgress = signal<{ page: number; total: number; stage: string } | null>(null);
  readonly pdfExtractionReviewNeeded = signal<{ fileName: string; unreadablePages: number[]; reasons: string[] }[]>([]);
  private currentExtractionToken: ExtractionCancellationToken | null = null;
  readonly parseError = signal<string | null>(null);
  readonly parsedResult = signal<ParsedPatientDocumentResult | null>(null);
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
    return Boolean(raw && raw.source !== 'Standard Functional Clearance');
  }

  getEnzymeMetabolism(gene: string) {
    const raw = this.patientEnzymeMetabolism()[gene];
    if (raw) {
      const norm = normalizeEnzymePhenotype(raw.phenotype, raw.genotype, gene);
      return {
        ...raw,
        phenotype: norm.phenotype,
        genotype: norm.genotype || (norm.isDefective ? '*2/*2' : '*1/*1'),
        isDefective: norm.isDefective,
      };
    }
    return {
      gene,
      phenotype: 'Normal Metabolizer' as const,
      genotype: '*1/*1',
      isDefective: false,
      source: 'Standard Functional Clearance',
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

  readonly patientDnaFindings = computed<PatientFriendlyDnaFinding[]>(() => {
    if (!this.hasGeneticProfile()) return [];

    const meds = this.currentMedications();
    const contras = this.contraindicatedMedications();
    const enzymes = this.patientEnzymeMetabolism();
    const findings: PatientFriendlyDnaFinding[] = [];

    // 1. First process any medications flagged with an actual pharmacogenomic / metabolizer defect
    for (const c of contras) {
      const cs = c.contraindicationStatus || this.getContraindicationStatus(c);
      if (!cs?.hasMetabolizerDefect) continue;

      const medName = c.medication.name;
      const generic = c.medication.genericName || medName;
      const id = `dna-${medName.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      if (findings.some((f) => f.id === id)) continue;

      const gene = cs.gene || 'CYP2D6';
      const phenotype = cs.phenotype || this.getEnzymeMetabolism(gene).phenotype;

      let plainDesc = '';
      const phenoLower = (phenotype || '').toLowerCase();
      if (phenoLower.includes('poor') || phenoLower.includes('decreased') || phenoLower.includes('defic')) {
        plainDesc = `Your liver enzyme (${gene}) breaks down this medicine much slower than usual. Standard doses may stay in your system longer and build up higher than intended.`;
      } else if (phenoLower.includes('ultrarapid') || phenoLower.includes('rapid')) {
        plainDesc = `Your liver enzyme (${gene}) processes this medicine very rapidly. The medicine may not stay at effective levels, or may produce sharp peaks.`;
      } else {
        plainDesc = `Your liver enzyme (${gene}) processes this medicine at an altered breakdown speed (${phenotype}).`;
      }

      findings.push({
        id,
        medicineName: medName,
        genericName: generic,
        badgeLabel: 'DNA finding · Clinical review',
        simpleHeadline: 'Your DNA result may affect how your body handles this medicine.',
        questionType: 'Ask your doctor',
        questionPrompt: 'Does this result change my dose or choice of medicine?',
        drawerTitle: 'View DNA result and supporting guidance',
        gene,
        phenotype,
        plainPhenotypeDescription: plainDesc,
        whatItMeans: 'Because of your genetic makeup, standard doses can produce different blood levels than intended. Your doctor may choose to adjust the dose or select an alternative medicine.',
        clinicalGuidance: c.contraindicationReason || cs?.fullExplanation || 'International CPIC clinical guidelines advise reviewing the dose or selecting an alternative medication.',
        cpicClassification: 'Level A / Strong Recommendation',
      });
    }

    // 2. Cross-check remaining current medications against altered enzyme pathways
    for (const m of meds) {
      const mLow = m.name.toLowerCase() + ' ' + (m.genericName || '').toLowerCase();
      let matchedGene: string | null = null;

      if (mLow.includes('escitalopram') || mLow.includes('lexapro') || mLow.includes('citalopram') || mLow.includes('celexa') || mLow.includes('sertraline') || mLow.includes('zoloft') || mLow.includes('clopidogrel') || mLow.includes('plavix')) {
        matchedGene = 'CYP2C19';
      } else if (mLow.includes('bupropion') || mLow.includes('wellbutrin') || mLow.includes('zyban') || mLow.includes('efavirenz') || mLow.includes('methadone')) {
        matchedGene = 'CYP2B6';
      } else if (mLow.includes('paroxetine') || mLow.includes('paxil') || mLow.includes('fluoxetine') || mLow.includes('prozac') || mLow.includes('venlafaxine') || mLow.includes('effexor') || mLow.includes('tramadol') || mLow.includes('codeine')) {
        matchedGene = 'CYP2D6';
      } else if (mLow.includes('warfarin') || mLow.includes('coumadin') || mLow.includes('celecoxib') || mLow.includes('celebrex')) {
        matchedGene = 'CYP2C9';
      } else if (mLow.includes('simvastatin') || mLow.includes('zocor') || mLow.includes('atorvastatin') || mLow.includes('lipitor')) {
        matchedGene = 'SLCO1B1';
      }

      if (matchedGene) {
        const enz = enzymes[matchedGene];
        if (enz && enz.isDefective) {
          const id = `dna-${m.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
          if (!findings.some((f) => f.id === id)) {
            const phenoLower = (enz.phenotype || '').toLowerCase();
            let plainDesc = '';
            if (phenoLower.includes('poor') || phenoLower.includes('decreased')) {
              plainDesc = `Your liver enzyme (${matchedGene}) breaks down this medicine much slower than normal. Standard doses can build up over time.`;
            } else if (phenoLower.includes('ultrarapid') || phenoLower.includes('rapid')) {
              plainDesc = `Your liver enzyme (${matchedGene}) breaks down this medicine much faster than average.`;
            } else {
              plainDesc = `Your liver enzyme (${matchedGene}) processes this medicine at an altered clearance speed (${enz.phenotype}).`;
            }

            findings.push({
              id,
              medicineName: m.name,
              genericName: m.genericName || m.name,
              badgeLabel: 'DNA finding · Clinical review',
              simpleHeadline: 'Your DNA result may affect how your body handles this medicine.',
              questionType: 'Ask your doctor',
              questionPrompt: 'Does this result change my dose or choice of medicine?',
              drawerTitle: 'View DNA result and supporting guidance',
              gene: matchedGene,
              phenotype: enz.phenotype,
              plainPhenotypeDescription: plainDesc,
              whatItMeans: 'Your body may process this medicine at a different speed than standard prescribing assumptions. Doctors often consider a customized dose.',
              clinicalGuidance: `CPIC clinical guideline indicates tailored dosing or an alternative treatment for ${enz.phenotype} status.`,
              cpicClassification: 'Level A / Clinical Recommendation',
            });
          }
        }
      }
    }

    return findings;
  });

  readonly patientInteractionFindings = computed<PatientFriendlyInteractionFinding[]>(() => {
    const report = this.dis.screeningReport();
    const interactions = report.detectedInteractions || [];
    const findings: PatientFriendlyInteractionFinding[] = [];

    for (const inter of interactions) {
      if (inter.rule.severity === 'contraindicated' || inter.rule.severity === 'major' || inter.rule.severity === 'moderate') {
        const id = `ddi-${inter.rule.id || (inter.drugA + '-' + inter.drugB)}`;
        if (findings.some((f) => f.id === id)) continue;

        let plainExpl = inter.rule.mechanismDescription;
        if (inter.rule.severity === 'contraindicated') {
          plainExpl = `These two medicines can strongly conflict when taken together. One can block how the liver clears the other, or they can double the risk of serious side effects.`;
        } else if (inter.rule.title.includes('QT')) {
          plainExpl = `Both medicines can affect the heart's electrical rhythm when combined. Taking them together warrants extra caution and monitoring.`;
        } else if (inter.rule.title.includes('Bleed') || inter.rule.clinicalConsequences.includes('bleed')) {
          plainExpl = `Both medicines thin the blood or irritate the stomach lining. Taking them together increases the chance of bruising or stomach upset.`;
        } else if (inter.rule.title.includes('Serotonin') || inter.rule.clinicalConsequences.includes('serotonin')) {
          plainExpl = `Both medicines raise serotonin levels in the body. Taking them at the same time can cause restlessness, sweating, tremors, or confusion.`;
        }

        findings.push({
          id,
          medicineA: inter.drugADisplay,
          medicineB: inter.drugBDisplay,
          medicineNames: `${inter.drugADisplay} + ${inter.drugBDisplay}`,
          badgeLabel: 'Medicine interaction · Clinical review',
          simpleHeadline: 'These medicines may interact when taken together.',
          questionType: 'Ask your pharmacist',
          questionPrompt: 'Does this combination need extra monitoring?',
          drawerTitle: 'View interaction details and sources',
          severity: inter.rule.severityLabel || 'Clinical review',
          plainExplanation: plainExpl,
          warningSigns: inter.rule.clinicalConsequences || 'Restlessness, unusual dizziness, heart fluttering, or changes in how you feel.',
          suggestedAction: inter.rule.recommendedAction || 'Speak with your doctor or pharmacist about whether you should take these at different times or explore a substitute.',
        });
      }
    }

    return findings;
  });

  readonly patientPrrOnlyFindings = computed(() => {
    const dnaMeds = new Set(this.patientDnaFindings().map((d) => d.medicineName.toLowerCase()));
    const contras = this.contraindicatedMedications();
    const items: {
      id: string;
      medicineName: string;
      genericName: string;
      badgeLabel: string;
      prrValue: number;
      chiSquare?: number;
      explanation: string;
      contextNote: string;
      prrDetails: string;
      rorDetails?: string;
      isWarningOnly: boolean;
    }[] = [];

    for (const m of this.currentMedications()) {
      const mLow = m.name.toLowerCase();
      const gLow = (m.genericName || '').toLowerCase();
      if (dnaMeds.has(mLow) || (gLow && dnaMeds.has(gLow))) continue;

      const bench = this.prrService.findBenchmark(gLow || mLow);
      const prrSummary = this.pgx.medicationPrrSummaries().find(
        (s) => s.medicationName?.toLowerCase() === mLow || (gLow && s.genericName?.toLowerCase() === gLow)
      );
      const contraMatch = contras.find(
        (c) =>
          c.medication.id === m.id ||
          c.medication.name.toLowerCase() === mLow ||
          (gLow && (c.medication.genericName || '').toLowerCase() === gLow)
      );
      const cs = contraMatch?.contraindicationStatus;
      const live = prrSummary?.livePrrResult;
      const prrVal = live?.livePrr ?? bench?.publishedPrr ?? prrSummary?.prrResult?.prr ?? cs?.prrValue;
      const rorVal = live?.ror;

      if ((typeof prrVal === 'number' && prrVal >= 2.0) || cs?.hasHighPrr) {
        const displayPrr = typeof prrVal === 'number' ? prrVal : (typeof rorVal === 'number' ? rorVal : 2.0);
        const chiVal = live?.liveChiSquare ?? bench?.publishedChiSquare ?? cs?.chiSquare ?? undefined;
        const warnOnly = this.isMedicationWarningOnly(m, cs);
        items.push({
          id: `prr-${m.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          medicineName: m.name,
          genericName: m.genericName || m.name,
          badgeLabel: warnOnly ? 'Safety Warning' : 'Elevated Adverse Side-Effect Rate',
          prrValue: displayPrr,
          chiSquare: chiVal ?? undefined,
          explanation: warnOnly
            ? `${m.name} carries a safety warning because FDA adverse event records show serious side effects are reported roughly ${displayPrr.toFixed(1)}x more often for this medication than the baseline average across all other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal).`
            : `${m.name} was red flagged because FDA adverse event records show serious side effects are reported roughly ${displayPrr.toFixed(1)}x more often for this medication than the baseline average across all other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal).`,
          contextNote: `Even after adjusting for how widely a medication is prescribed, this drug accounts for a disproportionately high share of serious side-effect reports—a pattern also documented in peer-reviewed U.S. FDA and European pharmacovigilance studies. This is a statistical safety signal to review with your doctor, not proof that you will experience these side effects.`,
          prrDetails: `PRR: ${displayPrr.toFixed(2)}x (1.0x = baseline average; ≥ 2.0x = elevated signal)${chiVal != null ? ' • χ²: ' + chiVal : ''}`,
          rorDetails: typeof rorVal === 'number' && rorVal >= 2.0 ? `ROR: ${rorVal.toFixed(2)}x` : undefined,
          isWarningOnly: warnOnly,
        });
      }
    }
    return items;
  });

  readonly totalAttentionCount = computed(() => {
    return this.patientDnaFindings().length + this.patientInteractionFindings().length + this.patientPrrOnlyFindings().length;
  });

  getDnaFindingRedFlag(finding: PatientFriendlyDnaFinding): {
    isRedFlag: boolean;
    categoryBadge: string;
    explanation: string;
    hasHighPrrRor: boolean;
    prrDetails?: string;
    rorDetails?: string;
  } {
    const medName = finding.medicineName.toLowerCase();
    const genName = (finding.genericName || '').toLowerCase();
    const bench = this.prrService.findBenchmark(genName || medName);
    const prrSummary = this.pgx.medicationPrrSummaries().find(
      (s) => s.medicationName?.toLowerCase() === medName || (genName && s.genericName?.toLowerCase() === genName)
    );
    const live = prrSummary?.livePrrResult;

    const prrVal = live?.livePrr ?? bench?.publishedPrr ?? prrSummary?.prrResult?.prr;
    const rorVal = live?.ror;
    const hasHighPrrRor = (typeof prrVal === 'number' && prrVal >= 2.0) || (typeof rorVal === 'number' && rorVal >= 2.0) || (bench?.isRedFlag ?? false) || (live?.isRedFlag ?? false);

    let explanation = '';
    let categoryBadge = 'DNA Metabolic Defect';

    if (medName.includes('escitalopram') || genName.includes('escitalopram') || medName.includes('lexapro')) {
      const meta = this.patientEnzymeMetabolism();
      const impairedList = (['CYP2C19', 'CYP2D6', 'CYP3A4'] as const)
        .filter((g) => meta[g]?.isDefective)
        .map((g) => `${g} ${meta[g].phenotype}${meta[g].genotype ? ' (' + meta[g].genotype + ')' : ''}`);
      const pathwaySummary = impairedList.length > 0 ? impairedList.join(', ') : `${finding.gene} ${finding.phenotype}`;
      categoryBadge = `${finding.gene || 'CYP2C19'} Impaired Clearance • Elevated Side-Effect Rate`;
      explanation = `Your genetic profile shows impaired clearance along Escitalopram's metabolic pathways (${pathwaySummary}), reducing breakdown and increasing systemic drug concentrations. Elevated levels heighten the risk of akathisia, agitation, serotonin toxicity, and QT prolongation. In addition, FDA adverse event records show serious side effects are reported roughly ${typeof prrVal === 'number' ? prrVal.toFixed(1) : '5.0'}x more often for this medication than the baseline average across other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal).`;
    } else if (medName.includes('bupropion') || genName.includes('bupropion') || medName.includes('wellbutrin')) {
      const meta = this.patientEnzymeMetabolism();
      const cyp2b6 = meta['CYP2B6'];
      const cyp2d6 = meta['CYP2D6'];
      const geneticParts: string[] = [];
      if (cyp2b6?.isDefective) geneticParts.push(`CYP2B6 ${cyp2b6.phenotype} (${cyp2b6.genotype || '*1/*6'})`);
      if (cyp2d6?.isDefective) geneticParts.push(`CYP2D6 ${cyp2d6.phenotype} (${cyp2d6.genotype || ''})`);
      categoryBadge = `${cyp2b6?.isDefective ? 'CYP2B6 Impaired' : 'CYP2D6 Inhibition'} • Elevated Side-Effect Rate`;
      explanation = `Bupropion relies on CYP2B6 for clearance and acts as a potent inhibitor of CYP2D6${geneticParts.length > 0 ? ` — compounding your documented ${geneticParts.join(' and ')} variants` : ''}. This creates metabolic competition and exposure spikes associated with blood pressure elevations, agitation, akathisia, and seizure vulnerability. In addition, FDA adverse event records show serious side effects are reported roughly ${typeof prrVal === 'number' ? prrVal.toFixed(1) : '3.9'}x more often for this medication than the baseline average across other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal).`;
    } else {
      const pheno = finding.phenotype || 'Altered Clearance';
      const phenoLow = pheno.toLowerCase();
      if (phenoLow.includes('poor') || phenoLow.includes('decreased') || phenoLow.includes('deficient')) {
        categoryBadge = `${finding.gene} Poor Metabolizer`;
        explanation = `Your ${finding.gene} test indicates ${pheno} status. Your liver clears ${finding.medicineName} significantly slower than normal, causing standard dosages to accumulate over time and elevating the risk of concentration-dependent toxicity.`;
      } else if (phenoLow.includes('rapid') || phenoLow.includes('ultrarapid')) {
        categoryBadge = `${finding.gene} Rapid Metabolizer`;
        explanation = `Your ${finding.gene} test indicates ${pheno} status. Your liver processes ${finding.medicineName} at an accelerated rate, which can lead to therapeutic failure or sudden metabolite surges.`;
      } else {
        categoryBadge = `${finding.gene} Altered Pathway`;
        explanation = `Your genetic test shows altered ${finding.gene} enzyme function (${pheno}), changing how your body metabolizes ${finding.medicineName}. Clinical guidelines advise a dosage re-evaluation or alternative therapy.`;
      }

      if (hasHighPrrRor && typeof prrVal === 'number') {
        categoryBadge += ' • Elevated Side-Effect Rate';
        explanation += ` In addition, FDA adverse event records show serious side effects are reported roughly ${prrVal.toFixed(1)}x more often for ${finding.medicineName} than the baseline average across other prescription drugs (where 1.0x is average and 2.0x or higher flags an elevated safety signal).`;
      }
    }

    let prrDetails: string | undefined;
    if (typeof prrVal === 'number' && prrVal >= 2.0) {
      prrDetails = `PRR: ${prrVal.toFixed(2)}x (1.0x = baseline average; ≥ 2.0x = elevated signal)`;
      if (live?.liveChiSquare || bench?.publishedChiSquare) {
        prrDetails += ` • χ²: ${live?.liveChiSquare ?? bench?.publishedChiSquare}`;
      }
    }

    let rorDetails: string | undefined;
    if (typeof rorVal === 'number' && rorVal >= 2.0) {
      rorDetails = `ROR: ${rorVal.toFixed(2)}x`;
    }

    return {
      isRedFlag: true,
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
    const bench = this.prrService.findBenchmark(genName || medName);
    if (bench && (bench.isRedFlag || bench.publishedPrr >= 2.0)) {
      return true;
    }
    const prrSummary = this.pgx.medicationPrrSummaries().find(
      (s) => s.medicationName?.toLowerCase() === medName || (genName && s.genericName?.toLowerCase() === genName)
    );
    if (prrSummary && prrSummary.isRedFlagged) {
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

    return calculateMedicationRiskScore({
      medicationName: medName,
      prrValue,
      hasHighPrr: cs.hasHighPrr || Boolean(prrSummary?.isRedFlagged),
      hasBoxedWarning: cs.hasBoxedWarning,
      hasMetabolizerDefect: this.hasGeneticProfile() && cs.hasMetabolizerDefect,
      hasGeneticData: this.hasGeneticProfile(),
      gene: cs.gene,
      phenotype: cs.phenotype,
      interactionSeverities: matchingInterSeverities,
      allergySeverities: matchingAllergySevs,
    });
  }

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
    return isWarningOnlyFlag(risk.score, hasBlockedMetabolicPathway);
  }

  readonly hasAnyHighRiskRedContraindication = computed(() => {
    return this.contraindicatedMedications().some(
      (cm) => !this.isMedicationWarningOnly(cm.medication, cm.contraindicationStatus)
    );
  });

  readonly hasAnyHighRiskFinding = computed(() => {
    const highDna = this.patientDnaFindings().some(
      (f) => this.getRiskScoreByName(f.medicineName, f.genericName).score >= 7
    );
    if (highDna) return true;
    const highInter = this.patientInteractionFindings().some(
      (i) => this.getInteractionRiskScore(i).score >= 7
    );
    if (highInter) return true;
    return this.patientPrrOnlyFindings().some(
      (p) => this.getRiskScoreByName(p.medicineName, p.genericName).score >= 7
    );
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
    return {
      ...base,
      score: combinedScore,
      tier,
      tone,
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
    const meta = {
      hasGeneticData: this.hasGeneticProfile(),
      medicationCountBucket: this.analytics.bucketMedicationCount(medCount),
    };
    this.analytics.track('screening_completed', meta, `screen_${medCount}_${meta.hasGeneticData}`);
    this.analytics.track('free_results_viewed', meta, `results_${medCount}_${meta.hasGeneticData}`);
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  getMedVisualInfo(med: UserConfirmedMedication | string): MedicationTypeVisualInfo {
    return getMedicationVisualInfo(med);
  }

  selectQuickMed(name: string, dose: string, form: MedicationFormType = 'pill') {
    this.quickMedName.set(name);
    this.quickMedDose.set(dose);
    this.quickMedForm.set(form);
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

  quickAddMedicine() {
    const name = this.quickMedName().trim();
    if (!name) return;
    const formType = this.quickMedForm();
    const newMed: UserConfirmedMedication = {
      id: 'med-' + Date.now(),
      name: name,
      genericName: name,
      dose: this.quickMedDose().trim() || 'Standard dose',
      frequency: this.quickMedFreq().trim() || 'Once daily',
      route: formType === 'inhaler' ? 'Inhalation' : formType === 'cream' ? 'Topical' : formType === 'injection' ? 'Subcutaneous' : 'Oral',
      indication: 'Patient entered',
      form: formType,
      status: 'confirmed',
      notes: 'Added via simplified patient check'
    };
    this.pgx.addMedication(newMed);
    this.quickMedName.set('');
    this.syncPatientToAllServices();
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
      this.pgx.queryLiveDatabasesForPatientProfile(true);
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

  ngOnInit() {
    this.passphraseInput.set(this.crypto.currentPassphrase());
    this.isGuideRoute.set(this.matchesGuidePath(this.router.url));

    const navSub = this.router.events.subscribe((ev) => {
      if (ev instanceof NavigationEnd) {
        this.isGuideRoute.set(this.matchesGuidePath(ev.urlAfterRedirects || ev.url));
      }
    });
    this.destroyRef.onDestroy(() => navSub.unsubscribe());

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
   * Initiates Stripe Checkout ($20.00 USD) using strictly anonymous metadata (ZERO PHI).
   */
  proceedToStripeCheckout() {
    // Persist screening data locally before redirecting to Stripe Checkout
    this.pgx.persistClinicalSessionSnapshotNow();
    const anonymousReportHash = this.computeAnonymousReportHash();
    void this.payment.proceedToCheckout(anonymousReportHash);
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

  openStripePurchaseModal() {
    this.payment.openPurchaseModal();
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

  async processAndAppendUploadedFiles(files: File[]) {
    if (!files || files.length === 0) return;

    this.isUploadingAndAppending.set(true);
    this.parseError.set(null);
    this.uploadStatusMessage.set(`Reading ${files.length} document${files.length > 1 ? 's' : ''}...`);

    try {
      const processedFiles: { name: string; type: string; textContent: string; size: number }[] = [];

      const extractionWarnings: string[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        this.uploadStatusMessage.set(`Extracting [${file.name}] (${i + 1}/${files.length})...`);
        let text = '';

        if (file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
          const pdfRes = await this.pdfExtractor.extractPdf(file);
          text = pdfRes.combinedText || '';
          if (pdfRes.status === 'failed' || pdfRes.status === 'corrupt' || pdfRes.status === 'password_protected') {
            extractionWarnings.push(`${file.name}: ${pdfRes.errorMessage || 'PDF extraction failed'}`);
          }
        } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|tiff?)$/i.test(file.name)) {
          const ocrRes = await this.pdfExtractor.runOcrOnDocument(file, file.type || 'image/jpeg');
          text = ocrRes?.fullText || '';
        } else {
          text = await this.readFileAsText(file);
        }

        processedFiles.push({
          name: file.name,
          type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain'),
          textContent: text,
          size: file.size,
        });
      }

      if (extractionWarnings.length > 0) {
        this.parseError.set(`Document extraction notice: ${extractionWarnings.join(' | ')}`);
      }

      this.uploadStatusMessage.set('Analyzing clinical records & DNA variants...');
      const parsedResult = await this.pgx.parsePatientDocuments(processedFiles);

      const previous = this.patient();
      const isDiff = isDifferentPatient(previous, parsedResult.patientProfile.name, parsedResult.patientProfile.dateOfBirth);

      // Apply & append: If same or similar patient, pharmacogenomics service preserves all previous records and merges new ones
      this.pgx.applyParsedPatientRecord(
        parsedResult,
        processedFiles.map((f) => ({ name: f.name, size: f.size, type: f.type }))
      );

      this.syncPatientToAllServices();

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

      // Keep success message visible for 8 seconds
      setTimeout(() => {
        if (this.uploadStatusMessage() === msg) {
          this.uploadStatusMessage.set(null);
        }
      }, 8000);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.parseError.set(`Upload error: ${errMsg}`);
    } finally {
      this.isUploadingAndAppending.set(false);
    }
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

    const newItems: { file?: File; name: string; size: number; type: string; textContent?: string; pdfExtraction?: PdfExtractionResult }[] = [];

    const filesArray = Array.from(fileList);
    for (const file of filesArray) {
      // Store file reference directly for local browser-side extraction; do not retain base64 copies
      newItems.push({
        file,
        name: file.name,
        size: file.size,
        type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'text/plain'),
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
  }

  cancelExtraction() {
    if (this.currentExtractionToken) {
      this.currentExtractionToken.cancel();
      this.currentExtractionToken = null;
    }
    this.isParsingDocuments.set(false);
    this.extractionProgress.set(null);
  }

  confirmPagesGenuinelyBlank(fileName: string) {
    this.pdfExtractionReviewNeeded.update((list) =>
      list.filter((item) => item.fileName !== fileName)
    );
  }

  async forceOcrOnDocument(fileName: string) {
    const item = this.stagedFiles().find((f) => f.name === fileName);
    if (!item || !item.file) return;

    this.isParsingDocuments.set(true);
    this.parseError.set(null);
    this.extractionProgress.set({
      page: 1,
      total: 1,
      stage: `Running Gemini 4 Flash Multimodal OCR on ${item.name}...`,
    });

    try {
      const ocrRes = await this.pdfExtractor.runOcrOnDocument(
        item.file,
        item.file.type || 'application/pdf',
        (p, t, stage) => {
          this.extractionProgress.set({ page: p, total: t, stage });
        }
      );

      if (ocrRes && ocrRes.fullText) {
        item.textContent = ocrRes.fullText;
        if (item.pdfExtraction) {
          item.pdfExtraction.combinedText = ocrRes.fullText;
          item.pdfExtraction.ocrApplied = true;
          item.pdfExtraction.ocrEngine = ocrRes.ocrEngine;
          item.pdfExtraction.unreadablePageNumbers = [];
        }
        this.pdfExtractionReviewNeeded.update((list) =>
          list.filter((i) => i.fileName !== fileName)
        );
        // Re-execute parsing now that OCR text is ready
        await this.executeParseDocuments();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.parseError.set(`OCR failed for ${fileName}: ${msg}`);
    } finally {
      this.isParsingDocuments.set(false);
      this.extractionProgress.set(null);
    }
  }

  async executeParseDocuments() {
    const files = this.stagedFiles();
    if (files.length === 0) {
      this.parseError.set('Please stage at least one clinical PDF or sequencing file to parse.');
      return;
    }

    this.isParsingDocuments.set(true);
    this.parseError.set(null);
    this.pdfExtractionReviewNeeded.set([]);
    this.currentExtractionToken = createCancellationToken();

    try {
      const processedFiles: { name: string; type: string; textContent: string; size: number }[] = [];

      for (const item of files) {
        if (this.currentExtractionToken.isCancelled) {
          throw new Error('Extraction was cancelled by user.');
        }

        let text = item.textContent || '';

        // If file is PDF, execute client-side PDF.js text extraction with automated OCR for scanned pages
        if (item.file && (item.file.name.toLowerCase().endsWith('.pdf') || item.file.type === 'application/pdf')) {
          this.extractionProgress.set({
            page: 1,
            total: 1,
            stage: `Processing ${item.name} with Multimodal OCR & layout analysis...`,
          });

          const pdfRes = await this.pdfExtractor.extractPdf(
            item.file,
            this.currentExtractionToken,
            (page, total, stage) => {
              this.extractionProgress.set({ page, total, stage });
            }
          );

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

          const unreadablePages = pdfRes.unreadablePageNumbers ?? [];
          if (unreadablePages.length > 0) {
            this.pdfExtractionReviewNeeded.update((curr) => [
              ...curr,
              {
                fileName: item.name,
                unreadablePages: unreadablePages,
                reasons: pdfRes.reviewReasons ?? [],
              },
            ]);
          }

          text = pdfRes.combinedText || '';
          item.textContent = text;
          item.pdfExtraction = pdfRes;
        } else if (item.file && (item.file.type.startsWith('image/') || /\.(png|jpe?g|webp|tiff?)$/i.test(item.name))) {
          // If file is an image scan, run Multimodal AI OCR directly
          this.extractionProgress.set({
            page: 1,
            total: 1,
            stage: `Running Optical Character Recognition (OCR) on image ${item.name}...`,
          });
          const ocrRes = await this.pdfExtractor.runOcrOnDocument(
            item.file,
            item.file.type || 'image/jpeg',
            (page, total, stage) => {
              this.extractionProgress.set({ page, total, stage });
            }
          );
          if (ocrRes && ocrRes.fullText) {
            text = ocrRes.fullText;
            item.textContent = text;
          }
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

      // Parse records locally with clinical entity extraction
      const result = await this.pgx.parsePatientDocuments(processedFiles);
      this.parsedResult.set(result);

      // NOTE: We DO NOT overwrite or apply to the active patient profile here!
      // The user must inspect and review the extracted findings before explicit confirmation.
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.parseError.set(msg || 'Document extraction encountered an issue.');
    } finally {
      this.isParsingDocuments.set(false);
      this.extractionProgress.set(null);
    }
  }

  isDifferentFromCurrent(candidateName?: string, candidateDob?: string): boolean {
    return isDifferentPatient(this.patient(), candidateName, candidateDob);
  }

  /**
   * Explicit User Confirmation: Applies parsed findings to the active patient profile.
   * Clears previous records if identity differs, binds findings to source documents,
   * updates active medications/variants/labs, and navigates to the adjustments tab.
   */
  confirmAndApplyPatientRecord() {
    const result = this.parsedResult();
    if (!result) return;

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
    this.setTab('adjustments');

    this.uploadSuccessMsg.set(
      outcome.message ||
      `Patient record confirmed and active for ${appliedPt?.name || 'patient'}. Medications and findings organized.`
    );
    this.syncPatientToAllServices();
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
      this.pgx.applyParsedPatientRecord(parsed);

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
        text += `1. DISPROPORTIONATE ADVERSE SIDE-EFFECT SIGNALS (FDA FAERS):\n`;
        text += `   - Proportional Reporting Ratios (PRR) compare a drug's share of serious adverse event reports against the baseline average across all other prescription drugs (1.0x = average).\n`;
        text += `   - Values >= 2.0x with chi-square >= 4.0 flag disproportionately high adverse event reporting even after adjusting for prescription volume.\n\n`;

        text += `2. DRUG-DRUG INTERACTIONS & POLYPHARMACY BURDEN:\n`;
        text += `   - Co-prescribed medications can interact pharmacokinetically or pharmacodynamically, amplifying serotonergic, CNS, or cardiovascular adverse effects.\n\n`;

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
        text += `[!] RISK SCORE ${risk.score}/10 (${risk.tier.toUpperCase()}): ${cm.medication.name.toUpperCase()} (${cm.medication.genericName || cm.medication.name})\n`;
        text += `    • Current Regimen: ${cm.medication.dose} | ${cm.medication.frequency} | ${cm.medication.route}\n`;
        text += `    • Risk Score Breakdown: ${risk.factors.length > 0 ? risk.factors.map((f) => `${f.label} (+${f.points})`).join('; ') : 'Baseline risk'}\n`;
        text += `    • Primary Clinical Rationale: ${cs?.primaryReason || cm.contraindicationReason}\n`;
        if (useGeneticDefect) {
          text += `    • Genetic Pathway Trigger: ${cs?.gene || 'CYP'} (${cs?.phenotype || 'Altered Metabolizer'})\n`;
          text += `    • Pharmacokinetic Impact: Impaired hepatic clearance leading to elevated AUC and parent drug accumulation.\n`;
        }
        if (typeof cs?.prrValue === 'number') {
          text += `    • FDA Safety Signal: PRR ${cs.prrValue.toFixed(2)}x${typeof cs.chiSquare === 'number' ? ` (Yates Chi-square: ${cs.chiSquare.toFixed(1)})` : ''} — Serious side effects reported roughly ${cs.prrValue.toFixed(1)}x more often than the baseline average across other prescription drugs.\n`;
        }
        if (cs?.boxedWarningSummary) {
          text += `    • FDA Prescribing Information Boxed Warning: ${cs.boxedWarningSummary}\n`;
        }
        text += useGeneticDefect
          ? `    • Prescriber Recommendation: Evaluate supervised gradual taper; consider dose adjustment or an alternative using an unimpaired pathway.\n\n`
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
      text += `• ${m.name} (${m.genericName || m.name}) — Risk Score: ${risk.score}/10 (${risk.tier}) | Dose: ${m.dose} | Route: ${m.route || 'Oral'} | Regimen: ${m.frequency || 'Daily'}\n`;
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
