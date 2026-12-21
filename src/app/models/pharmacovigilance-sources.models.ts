/**
 * Multi-Source Pharmacovigilance Data Models & Source Registry Interfaces
 *
 * Grounded in regulatory science standards:
 * - FDA FAERS / AEMS (United States)
 * - Health Canada - Canada Vigilance Adverse Reaction Online Database
 * - WHO-UMC VigiBase / VigiAccess (Uppsala Monitoring Centre)
 * - EMA EudraVigilance (European Medicines Agency)
 * - ANSM National Pharmacovigilance Database (France)
 * - MHRA Yellow Card / iDAP (United Kingdom)
 * - TGA DAEN (Therapeutic Goods Administration, Australia)
 * - PMDA JADER (Pharmaceuticals and Medical Devices Agency, Japan)
 *
 * STRICT EPIDEMIOLOGICAL GOVERNANCE:
 * Adverse reaction reporting systems capture SUSPECTED adverse reaction reports.
 * Report counts, Proportional Reporting Ratios (PRR), and Reporting Odds Ratios (ROR)
 * represent surveillance disproportionality signals within a defined reporting universe.
 * THEY DO NOT ESTABLISH INDIVIDUAL PATIENT PROBABILITIES, PROOF OF CAUSATION,
 * INCIDENCE RATES, OR TREATMENT RECOMMENDATIONS.
 */

export type PharmacovigilanceSourceId =
  | 'fda_faers'
  | 'canada_vigilance'
  | 'who_umc'
  | 'ema_eudravigilance'
  | 'ansm_france'
  | 'mhra_yellowcard'
  | 'tga_daen'
  | 'pmda_japan';

export type AccessMode =
  | 'api_live'
  | 'bulk_download'
  | 'authorized_import'
  | 'reference_link'
  | 'disabled_awaiting_agreement';

export type ConnectionStatus =
  | 'connected_live'
  | 'import_ready'
  | 'access_not_configured'
  | 'awaiting_credentials'
  | 'reference_link_only';

export type CompletenessStatus =
  | 'full_production'
  | 'high_coverage'
  | 'authorized_dataset_seeded'
  | 'contract_pending'
  | 'external_portal';

export interface SupportedFilterDefinition {
  id: string;
  label: string;
  description: string;
  options?: { value: string; label: string }[];
}

export interface PharmacovigilanceSourceRegistryItem {
  id: PharmacovigilanceSourceId;
  displayName: string;
  shortName: string;
  countryOrRegion: string;
  jurisdictionFlag: string;
  officialDocUrl: string;
  dataPortalUrl: string;
  accessMode: AccessMode;
  authenticationRequirements: string;
  permittedUses: string;
  attributionRequirements: string;
  supportedStatistics: ('PRR' | 'ROR' | 'chi_square' | '95_ci' | 'ic_ebgm' | 'case_counts')[];
  supportedFilters: SupportedFilterDefinition[];
  datasetCoverage: string;
  reportingUniverseDescription: string;
  updateDate: string;
  lastSuccessfulRetrieval: string | null;
  connectionStatus: ConnectionStatus;
  completenessStatus: CompletenessStatus;
  statusBadgeText: string;
  isAutomated: boolean;
  requiresAuthorizedFile: boolean;
  notes?: string;
}

/**
 * Normalized Drug Identifier ensuring strict active ingredient distinction.
 * e.g., Escitalopram and Citalopram are strictly partitioned.
 */
export interface NormalizedDrugIngredient {
  activeIngredientId: string; // e.g. 'escitalopram'
  activeIngredientName: string; // 'Escitalopram'
  saltOrForm?: string; // 'Oxalate'
  atcCode: string; // 'N06AB10'
  rxNormCui: string; // '321988'
  canadaActiveIngredientId?: string; // Health Canada identifier
  pmdaJanCode?: string; // Japanese Accepted Name code
  brandNames: string[]; // ['Lexapro', 'Cipralex']
  combinationProduct: boolean;
  constituentIngredients?: string[];
  mappingProvenance: string;
}

/**
 * Mutually Exclusive 2x2 Contingency Table for Disproportionality Calculations
 *
 * a = distinct cases with target drug AND target event
 * b = distinct cases with target drug WITHOUT target event
 * c = distinct cases without target drug WITH target event
 * d = distinct cases without target drug WITHOUT target event
 */
export interface ContingencyTable2x2 {
  a: number;
  b: number;
  c: number;
  d: number;
  targetDrugTotal: number; // a + b
  comparatorCohortTotal: number; // c + d
  reportingUniverseTotal: number; // a + b + c + d
}

export interface ReactionReportingStats {
  reactionPreferredTerm: string; // MedDRA PT
  meddraSocName?: string; // System Organ Class
  meddraVersion?: string;
  distinctCaseCount: number; // cell a
  targetDrugTotalCases: number; // a + b
  comparatorCasesWithEvent: number; // c
  comparatorCohortTotal: number; // c + d
  prr: number | null;
  prrLowerCi: number | null;
  prrUpperCi: number | null;
  ror: number | null;
  rorLowerCi: number | null;
  rorUpperCi: number | null;
  chiSquare: number | null;
  isSignalSignificant: boolean; // PRR >= 2.0, chi2 >= 4.0, a >= 3
  suspectCaseCount: number | null;
  concomitantCaseCount: number | null;
  fatalOrSeriousCaseCount?: number;
  reactionTermJapanese?: string;
}

export interface SourceQueryResult {
  sourceId: PharmacovigilanceSourceId;
  sourceName: string;
  jurisdiction: string;
  queryDrugNormalized: string;
  queryDrugBrandProvided?: string;
  atcCode?: string;
  activeIngredientId?: string;
  pmdaJanCode?: string;
  queryTimestamp: string;
  datasetReportingPeriod: string;
  totalDatabaseCases: number;
  targetDrugTotalCases: number;
  reactions: ReactionReportingStats[];
  disclaimer: string;
  attribution: string;
  provenance: {
    dataSource: string;
    endpointOrMethod: string;
    deduplicationMethod: string;
    dataVersionDate: string;
  };
  warnings?: string[];
}

export interface MultiSourceComparisonRow {
  reactionTerm: string;
  meddraSoc: string;
  fdaStats?: {
    cases: number;
    prr: number | null;
    ror: number | null;
    chiSquare: number | null;
    isSignal: boolean;
  };
  canadaStats?: {
    cases: number;
    prr: number | null;
    ror: number | null;
    chiSquare: number | null;
    isSignal: boolean;
  };
  pmdaStats?: {
    cases: number;
    prr: number | null;
    ror: number | null;
    chiSquare: number | null;
    isSignal: boolean;
  };
  publishedBenchmarkStats?: {
    cases: number;
    publishedPrr: number | null;
    citation: string;
  };
}

export interface ClinicalLiteratureEvidence {
  id: string;
  title: string;
  authors: string;
  journal: string;
  year: number;
  doiOrUrl: string;
  keyMedications: string[];
  drug?: string;
  gene?: string;
  adverseReactionsAddressed: string[];
  pharmacogenomicLinks: string[];
  clinicalSummary: string;
  biologicalMechanism: string;
  clinicalActionability: string;
  localPdfAssetPath?: string;
  provenanceTag: string;
}

export interface BulkImportUploadResponse {
  success: boolean;
  sourceId: PharmacovigilanceSourceId;
  fileName: string;
  fileSizeBytes: number;
  rowsParsed: number;
  distinctCasesExtracted: number;
  distinctDrugsMapped: number;
  distinctReactionsMapped: number;
  dateRangeEncountered: string;
  validationWarnings: string[];
  message: string;
}
