import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subscription, retry, throwError, timer } from 'rxjs';
import {
  PharmacovigilanceSourceId,
  PharmacovigilanceSourceRegistryItem,
  SourceQueryResult,
  MultiSourceComparisonRow,
  ClinicalLiteratureEvidence,
  BulkImportUploadResponse,
} from '../models/pharmacovigilance-sources.models';
import {
  PHARMACOVIGILANCE_SOURCES_REGISTRY,
  CLINICAL_LITERATURE_EVIDENCE_ITEMS,
} from '../utils/pharmacovigilance-sources-registry';
import { getApiUrl } from '../utils/api.utils';

interface ComparisonReportPayload {
  drug: string;
  brandNames: string[];
  comparisonRows: MultiSourceComparisonRow[];
  interpretationNote: string;
}

@Injectable({
  providedIn: 'root',
})
export class PharmacovigilanceService {
  private readonly http = inject(HttpClient);

  // In-memory response caches to avoid redundant API calls on repeated medication syncs
  private readonly canadaVigilanceCache = new Map<string, SourceQueryResult>();
  private readonly pmdaJaderCache = new Map<string, SourceQueryResult>();
  private readonly comparisonCache = new Map<string, ComparisonReportPayload>();

  // Active subscriptions so superseded queries are cleanly cancelled
  private canadaVigilanceSub: Subscription | null = null;
  private pmdaJaderSub: Subscription | null = null;
  private comparisonSub: Subscription | null = null;

  // Active Selected Pharmacovigilance Source
  readonly selectedSourceId = signal<PharmacovigilanceSourceId>('fda_faers');

  // Source Registry
  readonly sourcesRegistry = signal<PharmacovigilanceSourceRegistryItem[]>(
    Object.values(PHARMACOVIGILANCE_SOURCES_REGISTRY)
  );

  // Active Source Details
  readonly activeSource = computed(() => {
    const id = this.selectedSourceId();
    return (
      this.sourcesRegistry().find((s) => s.id === id) ||
      this.sourcesRegistry()[0]
    );
  });

  // Query States
  readonly isLoading = signal<boolean>(false);
  readonly queryError = signal<string | null>(null);

  // Results Cache / State
  readonly canadaVigilanceResult = signal<SourceQueryResult | null>(null);
  readonly pmdaJaderResult = signal<SourceQueryResult | null>(null);
  readonly comparisonReport = signal<ComparisonReportPayload | null>(null);

  // Clinical Literature Evidence Items
  readonly literatureEvidence = signal<ClinicalLiteratureEvidence[]>(
    CLINICAL_LITERATURE_EVIDENCE_ITEMS
  );

  // Bulk Import States
  readonly isImporting = signal<boolean>(false);
  readonly lastImportResult = signal<BulkImportUploadResponse | null>(null);
  readonly importError = signal<string | null>(null);

  // Active Drug Filter
  readonly selectedDrugFilter = signal<string>('');
  readonly reactionSearchTerm = signal<string>('');
  readonly selectedRoleFilter = signal<'all' | 'suspect' | 'concomitant'>('all');

  // UMC Credential Configuration Modal State
  readonly isWhoCredentialsModalOpen = signal<boolean>(false);
  readonly whoApiKey = signal<string>('');
  readonly whoOrgId = signal<string>('');

  constructor() {
    this.refreshSources();
  }

  private retryOnTransientRateLimit<T>() {
    return retry<T>({
      count: 1,
      delay: (err: unknown) => {
        if (err instanceof HttpErrorResponse && (err.status === 429 || err.status === 503)) {
          return timer(1200);
        }
        return throwError(() => err);
      },
    });
  }

  setSource(sourceId: PharmacovigilanceSourceId) {
    this.selectedSourceId.set(sourceId);
  }

  setDrugFilter(drug: string) {
    const normalized = (drug || '').toLowerCase().trim();
    this.selectedDrugFilter.set(normalized);
    if (normalized) {
      this.queryCanadaVigilance(normalized);
      this.queryPmdaJader(normalized);
      this.queryCrossSourceComparison(normalized);
    } else {
      this.canadaVigilanceSub?.unsubscribe();
      this.pmdaJaderSub?.unsubscribe();
      this.comparisonSub?.unsubscribe();
      this.canadaVigilanceResult.set(null);
      this.pmdaJaderResult.set(null);
      this.comparisonReport.set(null);
      this.isLoading.set(false);
      this.queryError.set(null);
    }
  }

  syncWithPatientMedications(medications: string[]) {
    if (medications && medications.length > 0) {
      const first = medications[0].toLowerCase().trim();
      if (
        first === this.selectedDrugFilter() &&
        this.canadaVigilanceResult() &&
        this.pmdaJaderResult() &&
        this.comparisonReport()
      ) {
        return;
      }
      this.setDrugFilter(first);
    } else {
      this.setDrugFilter('');
    }
  }

  setReactionSearch(term: string) {
    this.reactionSearchTerm.set(term);
  }

  setRoleFilter(role: 'all' | 'suspect' | 'concomitant') {
    this.selectedRoleFilter.set(role);
    this.queryCanadaVigilance(this.selectedDrugFilter());
  }

  refreshSources() {
    this.http
      .get<{ sources: PharmacovigilanceSourceRegistryItem[] }>(
        getApiUrl('/api/pharmacovigilance/sources')
      )
      .pipe(this.retryOnTransientRateLimit())
      .subscribe({
        next: (res) => {
          if (res?.sources?.length) {
            this.sourcesRegistry.set(res.sources);
          }
        },
        error: (err) => {
          console.warn('[PharmacovigilanceService] Using local sources registry:', err);
        },
      });
  }

  queryCanadaVigilance(drug: string, forceRefresh = false) {
    const normalizedDrug = (drug || '').toLowerCase().trim();
    if (!normalizedDrug) {
      this.canadaVigilanceResult.set(null);
      this.isLoading.set(false);
      return;
    }

    const role = this.selectedRoleFilter();
    const reaction = this.reactionSearchTerm().trim().toLowerCase();
    const cacheKey = `${normalizedDrug}|${role}|${reaction}`;

    if (!forceRefresh && this.canadaVigilanceCache.has(cacheKey)) {
      this.canadaVigilanceResult.set(this.canadaVigilanceCache.get(cacheKey)!);
      this.queryError.set(null);
      this.isLoading.set(false);
      return;
    }

    this.canadaVigilanceSub?.unsubscribe();
    this.isLoading.set(true);
    this.queryError.set(null);

    const params: Record<string, string> = { drug: normalizedDrug, role };
    if (reaction) params['reaction'] = reaction;

    this.canadaVigilanceSub = this.http
      .get<SourceQueryResult>(getApiUrl('/api/pharmacovigilance/canada-vigilance'), { params })
      .pipe(this.retryOnTransientRateLimit())
      .subscribe({
        next: (data) => {
          this.canadaVigilanceCache.set(cacheKey, data);
          this.canadaVigilanceResult.set(data);
          this.isLoading.set(false);
        },
        error: (err) => {
          console.warn('[Canada Vigilance Query Note]:', err?.message || err);
          this.queryError.set(
            err?.status === 429
              ? 'Canada Vigilance lookup is briefly rate-limited. Please retry in a few seconds.'
              : err?.error?.error || 'Failed to retrieve Canada Vigilance statistics.'
          );
          this.isLoading.set(false);
        },
      });
  }

  queryPmdaJader(drug: string, forceRefresh = false) {
    const normalizedDrug = (drug || '').toLowerCase().trim();
    if (!normalizedDrug) {
      this.pmdaJaderResult.set(null);
      return;
    }

    const reaction = this.reactionSearchTerm().trim().toLowerCase();
    const cacheKey = `${normalizedDrug}|${reaction}`;

    if (!forceRefresh && this.pmdaJaderCache.has(cacheKey)) {
      this.pmdaJaderResult.set(this.pmdaJaderCache.get(cacheKey)!);
      return;
    }

    this.pmdaJaderSub?.unsubscribe();
    const params: Record<string, string> = { drug: normalizedDrug };
    if (reaction) params['reaction'] = reaction;

    this.pmdaJaderSub = this.http
      .get<SourceQueryResult>(getApiUrl('/api/pharmacovigilance/pmda-jader'), { params })
      .pipe(this.retryOnTransientRateLimit())
      .subscribe({
        next: (data) => {
          this.pmdaJaderCache.set(cacheKey, data);
          this.pmdaJaderResult.set(data);
        },
        error: (err) => {
          console.warn('[PMDA JADER Query Note]:', err?.message || err);
        },
      });
  }

  queryCrossSourceComparison(drug: string, forceRefresh = false) {
    const normalizedDrug = (drug || '').toLowerCase().trim();
    if (!normalizedDrug) {
      this.comparisonReport.set(null);
      return;
    }

    if (!forceRefresh && this.comparisonCache.has(normalizedDrug)) {
      this.comparisonReport.set(this.comparisonCache.get(normalizedDrug)!);
      return;
    }

    this.comparisonSub?.unsubscribe();
    this.comparisonSub = this.http
      .get<ComparisonReportPayload>(getApiUrl('/api/pharmacovigilance/compare'), {
        params: { drug: normalizedDrug },
      })
      .pipe(this.retryOnTransientRateLimit())
      .subscribe({
        next: (data) => {
          this.comparisonCache.set(normalizedDrug, data);
          this.comparisonReport.set(data);
        },
        error: (err) => {
          console.warn('[Comparison Query Note]:', err?.message || err);
        },
      });
  }

  importCanadaVigilanceCsv(csvContent: string, fileName: string) {
    this.isImporting.set(true);
    this.importError.set(null);
    this.lastImportResult.set(null);

    this.http
      .post<BulkImportUploadResponse>(
        getApiUrl('/api/pharmacovigilance/canada-vigilance/import'),
        { csvContent, fileName }
      )
      .subscribe({
        next: (res) => {
          this.lastImportResult.set(res);
          this.isImporting.set(false);
          this.canadaVigilanceCache.clear();
          this.comparisonCache.clear();
          this.queryCanadaVigilance(this.selectedDrugFilter(), true);
        },
        error: (err) => {
          this.importError.set(
            err?.error?.error || 'Failed to parse and import Health Canada Vigilance extract file.'
          );
          this.isImporting.set(false);
        },
      });
  }

  openWhoModal() {
    this.isWhoCredentialsModalOpen.set(true);
  }

  closeWhoModal() {
    this.isWhoCredentialsModalOpen.set(false);
  }

  saveWhoCredentials(apiKey: string, orgId: string) {
    this.whoApiKey.set(apiKey);
    this.whoOrgId.set(orgId);
    this.closeWhoModal();
  }
}
