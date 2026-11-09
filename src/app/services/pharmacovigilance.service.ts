import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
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

@Injectable({
  providedIn: 'root',
})
export class PharmacovigilanceService {
  private readonly http = inject(HttpClient);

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
  readonly comparisonReport = signal<{
    drug: string;
    brandNames: string[];
    comparisonRows: MultiSourceComparisonRow[];
    interpretationNote: string;
  } | null>(null);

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

  setSource(sourceId: PharmacovigilanceSourceId) {
    this.selectedSourceId.set(sourceId);
  }

  setDrugFilter(drug: string) {
    this.selectedDrugFilter.set(drug);
    if (drug) {
      this.queryCanadaVigilance(drug);
      this.queryPmdaJader(drug);
      this.queryCrossSourceComparison(drug);
    } else {
      this.canadaVigilanceResult.set(null);
      this.pmdaJaderResult.set(null);
      this.comparisonReport.set(null);
    }
  }

  syncWithPatientMedications(medications: string[]) {
    if (medications && medications.length > 0) {
      const first = medications[0].toLowerCase().trim();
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

  queryCanadaVigilance(drug: string) {
    this.isLoading.set(true);
    this.queryError.set(null);
    const role = this.selectedRoleFilter();
    const reaction = this.reactionSearchTerm().trim();

    const params: Record<string, string> = { drug, role };
    if (reaction) params['reaction'] = reaction;

    this.http
      .get<SourceQueryResult>(getApiUrl('/api/pharmacovigilance/canada-vigilance'), { params })
      .subscribe({
        next: (data) => {
          this.canadaVigilanceResult.set(data);
          this.isLoading.set(false);
        },
        error: (err) => {
          console.error('[Canada Vigilance Query Error]:', err);
          this.queryError.set(err?.error?.error || 'Failed to retrieve Canada Vigilance statistics.');
          this.isLoading.set(false);
        },
      });
  }

  queryPmdaJader(drug: string) {
    const reaction = this.reactionSearchTerm().trim();
    const params: Record<string, string> = { drug };
    if (reaction) params['reaction'] = reaction;

    this.http
      .get<SourceQueryResult>(getApiUrl('/api/pharmacovigilance/pmda-jader'), { params })
      .subscribe({
        next: (data) => {
          this.pmdaJaderResult.set(data);
        },
        error: (err) => {
          console.error('[PMDA JADER Query Error]:', err);
        },
      });
  }

  queryCrossSourceComparison(drug: string) {
    this.http
      .get<{
        drug: string;
        brandNames: string[];
        comparisonRows: MultiSourceComparisonRow[];
        interpretationNote: string;
      }>(getApiUrl('/api/pharmacovigilance/compare'), { params: { drug } })
      .subscribe({
        next: (data) => {
          this.comparisonReport.set(data);
        },
        error: (err) => {
          console.error('[Comparison Query Error]:', err);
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
          this.queryCanadaVigilance(this.selectedDrugFilter());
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
