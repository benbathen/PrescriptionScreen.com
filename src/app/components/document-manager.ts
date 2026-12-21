import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  computed,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { LoadedDocumentRecord, ClinicalDocumentType } from '../models/health.models';
import { PharmacogenomicsAdvisor } from '../services/pharmacogenomics.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-document-manager',
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      <!-- Section Header -->
      <div class="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div class="flex items-center space-x-2.5">
            <div class="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800">
              <mat-icon class="text-xl">source</mat-icon>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <h3 class="text-base font-bold text-slate-900">
                  Active Clinical Documents & Pharmacogenomic Reports
                </h3>
                <span
                  [class.bg-teal-100]="documents().length > 0"
                  [class.text-teal-800]="documents().length > 0"
                  [class.bg-slate-100]="documents().length === 0"
                  [class.text-slate-500]="documents().length === 0"
                  class="px-2.5 py-0.5 rounded-full text-xs font-bold font-mono">
                  {{ documents().length }} {{ documents().length === 1 ? 'file' : 'files' }} loaded
                </span>
              </div>
              <p class="text-xs text-slate-500 mt-0.5">
                Clinical records, EHR summaries, and DNA sequencing files currently providing patient data to the clinical evaluation engine.
              </p>
            </div>
          </div>
        </div>

        <!-- Upload & Filter Controls -->
        <div class="flex flex-wrap items-center gap-2">
          <label class="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 cursor-pointer transition-colors shadow-2xs">
            <mat-icon class="text-sm">upload_file</mat-icon>
            <span>Upload Document / Report</span>
            <input
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.tsv,.csv,.vcf,.json"
              (change)="onFileInputChange($event)"
              class="hidden" />
          </label>

          @if (documents().length > 0) {
            <button
              type="button"
              (click)="clearAll.emit()"
              class="px-3 py-2 border border-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-slate-600 rounded-lg text-xs font-medium flex items-center space-x-1 transition-colors cursor-pointer">
              <mat-icon class="text-sm">clear_all</mat-icon>
              <span>Clear All</span>
            </button>
          }
        </div>
      </div>

      <!-- Filter bar when documents are loaded -->
      @if (documents().length > 0) {
        <div class="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <!-- Filter Buttons -->
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              (click)="filterType.set('all')"
              [class.bg-teal-700]="filterType() === 'all'"
              [class.text-white]="filterType() === 'all'"
              [class.bg-white]="filterType() !== 'all'"
              [class.text-slate-700]="filterType() !== 'all'"
              class="px-2.5 py-1 rounded-md border border-slate-200 font-medium transition-colors cursor-pointer">
              All Records ({{ documents().length }})
            </button>
            <button
              type="button"
              (click)="filterType.set('pgx')"
              [class.bg-teal-700]="filterType() === 'pgx'"
              [class.text-white]="filterType() === 'pgx'"
              [class.bg-white]="filterType() !== 'pgx'"
              [class.text-slate-700]="filterType() !== 'pgx'"
              class="px-2.5 py-1 rounded-md border border-slate-200 font-medium transition-colors cursor-pointer flex items-center space-x-1">
              <mat-icon class="text-xs">biotech</mat-icon>
              <span>PGx Reports ({{ pgxCount() }})</span>
            </button>
            <button
              type="button"
              (click)="filterType.set('medical')"
              [class.bg-teal-700]="filterType() === 'medical'"
              [class.text-white]="filterType() === 'medical'"
              [class.bg-white]="filterType() !== 'medical'"
              [class.text-slate-700]="filterType() !== 'medical'"
              class="px-2.5 py-1 rounded-md border border-slate-200 font-medium transition-colors cursor-pointer flex items-center space-x-1">
              <mat-icon class="text-xs">medical_services</mat-icon>
              <span>Medical & Clinic Notes ({{ medicalCount() }})</span>
            </button>
          </div>

          <!-- Search Input -->
          <div class="relative w-full sm:w-64">
            <mat-icon class="text-slate-400 text-sm absolute left-2.5 top-2 pointer-events-none">search</mat-icon>
            <input
              type="text"
              [value]="searchQuery()"
              (input)="onSearchInput($event)"
              placeholder="Filter loaded documents..."
              class="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-1 focus:ring-teal-600 focus:outline-hidden bg-white" />
          </div>
        </div>
      }

      <!-- Delete Confirmation Banner -->
      @if (pendingDeleteDoc(); as pendingDoc) {
        <div class="m-4 p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-3 text-xs text-rose-900 shadow-2xs">
          <div class="flex items-center space-x-2.5">
            <mat-icon class="text-rose-600">warning</mat-icon>
            <div>
              <span class="font-bold">Delete document "{{ pendingDoc.name }}"?</span>
              <p class="text-[11px] text-rose-700 mt-0.5">
                This will remove this record from the active assessment and refresh the clinical calculations.
              </p>
            </div>
          </div>
          <div class="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              (click)="cancelDelete()"
              class="px-3 py-1 bg-white border border-rose-300 text-rose-800 rounded-lg font-medium hover:bg-rose-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              (click)="confirmDelete(pendingDoc.id)"
              class="px-3 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold flex items-center space-x-1 cursor-pointer">
              <mat-icon class="text-xs">delete</mat-icon>
              <span>Yes, Delete</span>
            </button>
          </div>
        </div>
      }

      <!-- Document Cards List -->
      <div class="divide-y divide-slate-100">
        @if (filteredDocuments().length === 0 && documents().length > 0) {
          <div class="p-8 text-center text-xs text-slate-500">
            <mat-icon class="text-2xl text-slate-400 mx-auto mb-1">search_off</mat-icon>
            <p class="font-semibold text-slate-700">No documents match "{{ searchQuery() }}"</p>
            <button
              type="button"
              (click)="clearFilters()"
              class="mt-2 text-teal-700 hover:underline cursor-pointer">
              Clear search filter
            </button>
          </div>
        } @else if (documents().length === 0) {
          <!-- Empty State -->
          <div class="p-10 text-center">
            <div class="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto mb-3 shadow-2xs">
              <mat-icon class="text-3xl">folder_off</mat-icon>
            </div>
            <h4 class="text-sm font-bold text-slate-800">No Documents Currently Loaded</h4>
            <p class="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">
              Upload a pharmacogenomics report (GeneSight, Invitae, 23andMe), scanned clinical PDF, or image (.png, .jpg, .webp, .txt, .vcf). Local browser OCR runs privately on your device.
            </p>
            <label class="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold inline-flex items-center space-x-2 cursor-pointer shadow-sm transition-all">
              <mat-icon class="text-base">upload_file</mat-icon>
              <span>Upload Patient Record (.pdf / .png / .jpg / .webp / .vcf)</span>
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.tsv,.csv,.vcf,.json"
                (change)="onFileInputChange($event)"
                class="hidden" />
            </label>
          </div>
        } @else {
          <!-- Document Cards -->
          @for (doc of filteredDocuments(); track doc.id) {
            <div class="p-4 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4">
              <!-- Left side: Icon, Title, Badges & Highlights -->
              <div class="flex items-start space-x-3.5 min-w-0 flex-1">
                <!-- Document Category Icon -->
                <div
                  [class.bg-purple-50]="doc.type === 'pharmacogenomics_report' || doc.type === 'dna_sequencing'"
                  [class.border-purple-200]="doc.type === 'pharmacogenomics_report' || doc.type === 'dna_sequencing'"
                  [class.text-purple-700]="doc.type === 'pharmacogenomics_report' || doc.type === 'dna_sequencing'"
                  [class.bg-teal-50]="doc.type === 'medical_record' || doc.type === 'clinical_consult'"
                  [class.border-teal-200]="doc.type === 'medical_record' || doc.type === 'clinical_consult'"
                  [class.text-teal-700]="doc.type === 'medical_record' || doc.type === 'clinical_consult'"
                  [class.bg-sky-50]="doc.type === 'discharge_summary'"
                  [class.border-sky-200]="doc.type === 'discharge_summary'"
                  [class.text-sky-700]="doc.type === 'discharge_summary'"
                  class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                  <mat-icon class="text-xl">
                    @switch (doc.type) {
                      @case ('pharmacogenomics_report') { biotech }
                      @case ('dna_sequencing') { fingerprint }
                      @case ('discharge_summary') { local_hospital }
                      @case ('clinical_consult') { clinical_notes }
                      @default { description }
                    }
                  </mat-icon>
                </div>

                <!-- Document Details -->
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-bold text-slate-900 text-sm truncate" [title]="doc.name">
                      {{ doc.name }}
                    </span>

                    <!-- Format Badge -->
                    <span class="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-slate-100 text-slate-700 border border-slate-200">
                      {{ doc.format }}
                    </span>

                    <!-- Category Badge -->
                    <span
                      [class.bg-purple-100]="doc.type === 'pharmacogenomics_report' || doc.type === 'dna_sequencing'"
                      [class.text-purple-800]="doc.type === 'pharmacogenomics_report' || doc.type === 'dna_sequencing'"
                      [class.bg-teal-100]="doc.type === 'medical_record' || doc.type === 'clinical_consult'"
                      [class.text-teal-800]="doc.type === 'medical_record' || doc.type === 'clinical_consult'"
                      [class.bg-sky-100]="doc.type === 'discharge_summary'"
                      [class.text-sky-800]="doc.type === 'discharge_summary'"
                      class="px-2 py-0.5 rounded text-[11px] font-medium">
                      {{ getCategoryLabel(doc.type) }}
                    </span>

                    <!-- Active in Assessment Status -->
                    <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-semibold border border-emerald-200">
                      <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span>{{ doc.status }}</span>
                    </span>
                  </div>

                  <!-- Metadata subtitle: Size, Date, Source -->
                  <div class="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                    @if (doc.sizeBytes) {
                      <span class="font-mono">{{ formatFileSize(doc.sizeBytes) }}</span>
                      <span>&bull;</span>
                    }
                    <span>Loaded: {{ doc.uploadedAt }}</span>
                    <span>&bull;</span>
                    <span>Source: <strong class="text-slate-700">{{ doc.source }}</strong></span>
                  </div>

                  <!-- Extracted Entities Tags -->
                  <div class="flex flex-wrap items-center gap-1.5 mt-2">
                    @if (doc.extractedVariants && doc.extractedVariants.length > 0) {
                      <span class="inline-flex items-center space-x-1 px-2 py-0.5 bg-purple-50 text-purple-800 rounded border border-purple-200 text-[10px] font-medium font-mono">
                        <mat-icon class="text-[11px]">biotech</mat-icon>
                        <span>{{ doc.extractedVariants.length }} Gene Variants ({{ doc.extractedVariants.slice(0, 3).join(', ') }}{{ doc.extractedVariants.length > 3 ? '...' : '' }})</span>
                      </span>
                    }

                    @if (doc.extractedMedications && doc.extractedMedications.length > 0) {
                      <div class="inline-flex flex-wrap items-center gap-1">
                        @for (medName of doc.extractedMedications; track medName) {
                          @let flagState = getMedicationFlagState(medName);
                          @if (flagState === 'warning') {
                            <span class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 text-amber-950 rounded border-2 border-amber-500 text-[10px] font-black shadow-2xs">
                              <mat-icon class="text-[10px] text-amber-600">warning</mat-icon>
                              <span>{{ medName }}</span>
                              <span class="text-[8px] uppercase font-bold text-white bg-amber-600 px-1 rounded">Warning</span>
                            </span>
                          } @else if (flagState === 'high_red') {
                            <span class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-red-100 text-red-950 rounded border-2 border-red-600 text-[10px] font-black shadow-2xs">
                              <mat-icon class="text-[10px] text-red-600">flag</mat-icon>
                              <span>{{ medName }}</span>
                              <span class="text-[8px] uppercase font-bold text-white bg-red-600 px-1 rounded">Contraindicated</span>
                            </span>
                          } @else {
                            <span class="inline-flex items-center space-x-0.5 px-1.5 py-0.5 bg-teal-50 text-teal-800 rounded border border-teal-200 text-[10px] font-medium">
                              <mat-icon class="text-[10px]">medication</mat-icon>
                              <span>{{ medName }}</span>
                            </span>
                          }
                        }
                      </div>
                    }

                    @if (doc.summary) {
                      <span class="text-[11px] text-slate-500 line-clamp-1 italic max-w-md">
                        {{ doc.summary }}
                      </span>
                    }
                  </div>
                </div>
              </div>

              <!-- Right side: Inspect & Trash Can Delete Action Button -->
              <div class="flex items-center space-x-1.5 shrink-0 self-end md:self-center">
                <button
                  type="button"
                  (click)="openDocDetails(doc)"
                  class="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-medium flex items-center space-x-1 transition-colors cursor-pointer"
                  title="Inspect extracted clinical content">
                  <mat-icon class="text-sm">visibility</mat-icon>
                  <span>Inspect</span>
                </button>

                <!-- THE TRASH CAN ICON: Request deletion of the document -->
                <button
                  type="button"
                  (click)="requestDelete(doc)"
                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                  aria-label="Delete document"
                  [title]="'Delete ' + doc.name">
                  <mat-icon class="text-lg">delete</mat-icon>
                </button>
              </div>
            </div>
          }
        }
      </div>

      <!-- Footer Info Strip -->
      @if (documents().length > 0) {
        <div class="p-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div class="flex items-center space-x-2">
            <mat-icon class="text-xs text-teal-700">lock</mat-icon>
            <span>Records parsed client-side & AES-256 encrypted in crypto vault. Delete at any time using the trash can.</span>
          </div>
          <span class="font-medium text-slate-600">
            Total active document footprint: {{ totalStorageFormatted() }}
          </span>
        </div>
      }
    </div>

    <!-- Document Detail & Extracted Preview Modal -->
    @if (selectedDoc(); as doc) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
        <div class="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[85vh] flex flex-col">
          <!-- Modal Header -->
          <div class="flex items-center justify-between pb-3 border-b border-slate-200 shrink-0">
            <div class="flex items-center space-x-2.5">
              <div class="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800">
                <mat-icon>description</mat-icon>
              </div>
              <div>
                <h3 class="text-base font-bold text-slate-900 truncate max-w-md">{{ doc.name }}</h3>
                <span class="text-xs text-slate-500">{{ getCategoryLabel(doc.type) }} &bull; {{ doc.format }}</span>
              </div>
            </div>
            <button
              type="button"
              (click)="selectedDoc.set(null)"
              class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <!-- Modal Body -->
          <div class="py-4 space-y-4 overflow-y-auto flex-1 text-xs">
            <!-- Metadata Grid -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-600">
              <div>
                <span class="text-[10px] text-slate-400 uppercase font-bold block">Format</span>
                <span class="font-mono font-bold text-slate-800">{{ doc.format }}</span>
              </div>
              <div>
                <span class="text-[10px] text-slate-400 uppercase font-bold block">Size</span>
                <span class="font-mono font-bold text-slate-800">{{ formatFileSize(doc.sizeBytes || 0) }}</span>
              </div>
              <div>
                <span class="text-[10px] text-slate-400 uppercase font-bold block">Uploaded</span>
                <span class="font-medium text-slate-800 truncate block">{{ doc.uploadedAt }}</span>
              </div>
              <div>
                <span class="text-[10px] text-slate-400 uppercase font-bold block">Patient</span>
                <span class="font-bold text-slate-900">{{ doc.patientName || 'Active Patient' }}</span>
              </div>
            </div>

            <!-- Summary -->
            @if (doc.summary) {
              <div>
                <h4 class="font-bold text-slate-800 mb-1">Extraction Summary</h4>
                <p class="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-700 leading-relaxed">
                  {{ doc.summary }}
                </p>
              </div>
            }

            <!-- Extracted Medications -->
            @if (doc.extractedMedications && doc.extractedMedications.length > 0) {
              <div>
                <h4 class="font-bold text-slate-800 mb-1.5 flex items-center space-x-1.5">
                  <mat-icon class="text-teal-700 text-sm">medication</mat-icon>
                  <span>Active Prescriptions Extracted ({{ doc.extractedMedications.length }})</span>
                </h4>
                <div class="flex flex-wrap gap-1.5">
                  @for (med of doc.extractedMedications; track med) {
                    <span class="px-2.5 py-1 bg-teal-50 text-teal-900 rounded-lg border border-teal-200 font-semibold text-xs">
                      {{ med }}
                    </span>
                  }
                </div>
              </div>
            }

            <!-- Extracted Genomic Variants -->
            @if (doc.extractedVariants && doc.extractedVariants.length > 0) {
              <div>
                <h4 class="font-bold text-slate-800 mb-1.5 flex items-center space-x-1.5">
                  <mat-icon class="text-purple-700 text-sm">biotech</mat-icon>
                  <span>Pharmacogenomic Alleles & Variants ({{ doc.extractedVariants.length }})</span>
                </h4>
                <div class="flex flex-wrap gap-1.5">
                  @for (v of doc.extractedVariants; track v) {
                    <span class="px-2.5 py-1 bg-purple-50 text-purple-900 rounded-lg border border-purple-200 font-mono text-xs">
                      {{ v }}
                    </span>
                  }
                </div>
              </div>
            }
          </div>

          <!-- Modal Footer with Delete Record Trash Can -->
          <div class="pt-3 border-t border-slate-200 flex items-center justify-between shrink-0">
            <button
              type="button"
              (click)="confirmDeleteFromModal(doc.id)"
              class="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer transition-colors">
              <mat-icon class="text-sm text-rose-600">delete</mat-icon>
              <span>Delete This Record</span>
            </button>

            <button
              type="button"
              (click)="selectedDoc.set(null)"
              class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer">
              Close
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class DocumentManager {
  private readonly pgx = inject(PharmacogenomicsAdvisor);

  readonly documents = input<LoadedDocumentRecord[]>([]);
  readonly compact = input<boolean>(false);
  readonly patientName = input<string>('');

  isContraindicated(medName: string): boolean {
    return this.pgx.isMedicationContraindicated(medName);
  }

  getMedicationFlagState(medName: string): 'high_red' | 'warning' | 'none' {
    const status = this.pgx.checkMedicationContraindication(medName);
    if (!status.isContraindicated) return 'none';
    return status.isWarningOnly ? 'warning' : 'high_red';
  }

  readonly deleteDocument = output<string>();
  readonly uploadRequested = output<File[]>();
  readonly clearAll = output<void>();

  readonly searchQuery = signal<string>('');
  readonly filterType = signal<'all' | 'pgx' | 'medical'>('all');
  readonly selectedDoc = signal<LoadedDocumentRecord | null>(null);
  readonly pendingDeleteDoc = signal<LoadedDocumentRecord | null>(null);

  readonly pgxCount = computed(
    () =>
      this.documents().filter(
        (d) => d.type === 'pharmacogenomics_report' || d.type === 'dna_sequencing'
      ).length
  );

  readonly medicalCount = computed(
    () =>
      this.documents().filter(
        (d) =>
          d.type === 'medical_record' ||
          d.type === 'clinical_consult' ||
          d.type === 'discharge_summary'
      ).length
  );

  readonly filteredDocuments = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const filter = this.filterType();

    return this.documents().filter((doc) => {
      // Type filter
      if (filter === 'pgx') {
        if (doc.type !== 'pharmacogenomics_report' && doc.type !== 'dna_sequencing') {
          return false;
        }
      } else if (filter === 'medical') {
        if (
          doc.type !== 'medical_record' &&
          doc.type !== 'clinical_consult' &&
          doc.type !== 'discharge_summary'
        ) {
          return false;
        }
      }

      // Query filter
      if (!query) return true;
      const matchName = doc.name.toLowerCase().includes(query);
      const matchType = (doc.type || '').toLowerCase().includes(query);
      const matchSummary = (doc.summary || '').toLowerCase().includes(query);
      const matchMeds = (doc.extractedMedications || []).some((m: string) =>
        m.toLowerCase().includes(query)
      );
      const matchVars = (doc.extractedVariants || []).some((v: string) =>
        v.toLowerCase().includes(query)
      );

      return matchName || matchType || matchSummary || matchMeds || matchVars;
    });
  });

  readonly totalStorageFormatted = computed(() => {
    const totalBytes = this.documents().reduce((acc, d) => acc + (d.sizeBytes || 0), 0);
    return this.formatFileSize(totalBytes);
  });

  onSearchInput(event: Event) {
    const target = event.target as HTMLInputElement;
    this.searchQuery.set(target.value);
  }

  clearFilters() {
    this.searchQuery.set('');
    this.filterType.set('all');
  }

  onFileInputChange(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const filesArray = Array.from(input.files);
      this.uploadRequested.emit(filesArray);
      input.value = '';
    }
  }

  requestDelete(doc: LoadedDocumentRecord) {
    this.pendingDeleteDoc.set(doc);
  }

  cancelDelete() {
    this.pendingDeleteDoc.set(null);
  }

  confirmDelete(docId: string) {
    this.pendingDeleteDoc.set(null);
    this.deleteDocument.emit(docId);
  }

  confirmDeleteFromModal(docId: string) {
    this.selectedDoc.set(null);
    this.deleteDocument.emit(docId);
  }

  openDocDetails(doc: LoadedDocumentRecord) {
    this.selectedDoc.set(doc);
  }

  formatFileSize(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  getCategoryLabel(type?: ClinicalDocumentType | string): string {
    switch (type) {
      case 'pharmacogenomics_report':
        return 'Pharmacogenomics Report';
      case 'dna_sequencing':
        return 'DNA Sequencing Loci';
      case 'discharge_summary':
        return 'EHR Discharge Summary';
      case 'clinical_consult':
        return 'Clinical Consultation';
      case 'lab_panel':
        return 'Laboratory Panel';
      default:
        return 'Medical Record';
    }
  }
}
