/**
 * Self-Hosted Local Browser OCR Service (Tesseract.js WebAssembly)
 *
 * Privacy & Architecture Guarantees:
 *  - Runs 100% inside the user's browser via self-hosted Web Worker, WebAssembly binaries,
 *    and English traineddata served from local /assets/tesseract/*.
 *  - NEVER calls external CDNs (no jsDelivr/unpkg) and NEVER transmits patient documents
 *    to external servers or /api/ocr/document.
 *  - Supports scanned PDFs (rendered locally via PdfExtractorService / PDF.js) and
 *    PNG, JPEG, and WebP images.
 *  - Provides real-time progress reporting, true worker termination on cancellation,
 *    strict file/page/error handling, and flags every result as requiring mandatory
 *    user/clinician verification before clinical screening.
 */

import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  PdfExtractorService,
  ExtractionCancellationToken,
  createCancellationToken,
} from './pdf-extractor.service';
import { AuditLogService } from './audit-log.service';

export const SELF_HOSTED_TESSERACT_CONFIG = {
  workerPath: '/assets/tesseract/worker.min.js',
  corePath: '/assets/tesseract/core',
  langPath: '/assets/tesseract/lang',
  language: 'eng',
  oem: 1, // LSTM_ONLY — matches self-hosted 4.0.0_best_int/eng.traineddata.gz
  workerBlobURL: false,
  gzip: true,
  cacheMethod: 'none',
} as const;

export const LOCAL_OCR_ENGINE_LABEL = 'Tesseract.js Local Browser WASM (Self-Hosted)';

export const SUPPORTED_LOCAL_OCR_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export const SUPPORTED_LOCAL_OCR_MIMES = new Set([
  'application/pdf',
  ...SUPPORTED_LOCAL_OCR_IMAGE_MIMES,
]);

export type LocalOcrStage =
  | 'initializing_engine'
  | 'rendering_pdf'
  | 'recognizing_text'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface LocalOcrProgress {
  fileName: string;
  stage: LocalOcrStage;
  message: string;
  currentPage: number;
  totalPages: number;
  overallPercent: number; // 0..100
}

export interface LocalOcrPageResult {
  pageNumber: number;
  text: string;
  confidence: number; // 0..100
  lowConfidenceWarning: boolean;
}

export interface LocalOcrResult {
  fileName: string;
  mimeType: string;
  status: 'completed' | 'cancelled' | 'failed';
  ocrEngine: string;
  combinedText: string;
  pages: LocalOcrPageResult[];
  averageConfidence: number;
  totalPagesProcessed: number;
  truncatedPagesCount: number;
  warnings: string[];
  errorMessage?: string;
  requiresClinicalVerification: true;
  transmittedExternally: false;
}

export interface LocalOcrWorkerLike {
  recognize: (
    image: Blob | File | HTMLCanvasElement | string
  ) => Promise<{ data: { text?: string; confidence?: number } }>;
  terminate: () => Promise<unknown>;
}

export function resolveSupportedOcrMimeType(file: File): string | null {
  const rawMime = (file.type || '').toLowerCase().trim();
  if (rawMime === 'image/jpg') return 'image/jpeg';
  if (SUPPORTED_LOCAL_OCR_MIMES.has(rawMime)) return rawMime;

  const name = (file.name || '').toLowerCase().trim();
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  return null;
}

export function isSupportedLocalOcrImageFile(file: File): boolean {
  const mime = resolveSupportedOcrMimeType(file);
  return mime !== null && SUPPORTED_LOCAL_OCR_IMAGE_MIMES.has(mime);
}

export function isSupportedLocalOcrFile(file: File): boolean {
  return resolveSupportedOcrMimeType(file) !== null;
}

export type TesseractCreateWorkerFn = (
  langs?: string | string[],
  oem?: number,
  options?: Record<string, unknown>
) => Promise<unknown>;

/**
 * Resolves `createWorker` across both ESM named-export shapes and CommonJS default-export
 * bundles emitted by esbuild/Vite in browser builds (`export default require_src()`).
 */
export function resolveTesseractCreateWorker(mod: unknown): TesseractCreateWorkerFn {
  const candidate = mod as {
    createWorker?: unknown;
    default?: {
      createWorker?: unknown;
      default?: {
        createWorker?: unknown;
      };
    };
  } | null;

  const fn =
    candidate?.createWorker ??
    candidate?.default?.createWorker ??
    candidate?.default?.default?.createWorker;

  if (typeof fn !== 'function') {
    throw new Error(
      'Self-hosted Tesseract.js module did not expose a createWorker function.'
    );
  }
  return fn as TesseractCreateWorkerFn;
}

@Injectable({
  providedIn: 'root',
})
export class LocalOcrService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly pdfExtractor = inject(PdfExtractorService);
  private readonly auditLog = inject(AuditLogService);

  readonly MAX_OCR_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
  readonly MAX_OCR_PAGES = 15;
  readonly LOW_CONFIDENCE_THRESHOLD = 70;

  // Live reactive progress state for UI progress indicators & cancellation controls
  readonly isRunning = signal<boolean>(false);
  readonly currentProgress = signal<LocalOcrProgress | null>(null);

  private activeWorker: LocalOcrWorkerLike | null = null;
  private activeToken: ExtractionCancellationToken | null = null;

  /**
   * Immediately cancels any in-flight local OCR job and terminates its Web Worker.
   */
  async cancelActiveJob(): Promise<void> {
    if (this.activeToken) {
      this.activeToken.cancel();
    }
    const worker = this.activeWorker;
    this.activeWorker = null;
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignore worker termination errors on abrupt cancel
      }
    }
    const prev = this.currentProgress();
    if (prev) {
      this.currentProgress.set({
        ...prev,
        stage: 'cancelled',
        message: 'Local OCR was cancelled. No data was transmitted externally.',
      });
    }
    this.isRunning.set(false);
  }

  /**
   * Lazily initializes a self-hosted Tesseract.js WebAssembly worker in the browser.
   * Extracted as a protected/testable method so unit tests can mock the WASM worker cleanly.
   */
  protected async createSelfHostedWorker(
    onLoggerProgress?: (status: string, progress: number) => void
  ): Promise<LocalOcrWorkerLike> {
    if (!isPlatformBrowser(this.platformId)) {
      throw new Error('Local browser OCR cannot run on the server during SSR.');
    }

    const tesseractModule = await import('tesseract.js');
    const createWorkerFn = resolveTesseractCreateWorker(tesseractModule);
    const worker = await createWorkerFn(
      SELF_HOSTED_TESSERACT_CONFIG.language,
      SELF_HOSTED_TESSERACT_CONFIG.oem,
      {
        workerPath: SELF_HOSTED_TESSERACT_CONFIG.workerPath,
        corePath: SELF_HOSTED_TESSERACT_CONFIG.corePath,
        langPath: SELF_HOSTED_TESSERACT_CONFIG.langPath,
        workerBlobURL: SELF_HOSTED_TESSERACT_CONFIG.workerBlobURL,
        gzip: SELF_HOSTED_TESSERACT_CONFIG.gzip,
        cacheMethod: SELF_HOSTED_TESSERACT_CONFIG.cacheMethod,
        logger: (msg: { status?: string; progress?: number }) => {
          if (msg && typeof msg.progress === 'number') {
            onLoggerProgress?.(msg.status || 'processing', msg.progress);
          }
        },
      }
    );

    return worker as unknown as LocalOcrWorkerLike;
  }

  /**
   * Unified entry point supporting scanned PDFs, PNG, JPEG, and WebP files completely locally.
   */
  async recognizeFile(
    file: File,
    options?: {
      pageNumbers?: number[];
      cancellationToken?: ExtractionCancellationToken;
      onProgress?: (progress: LocalOcrProgress) => void;
    }
  ): Promise<LocalOcrResult> {
    const mimeType = resolveSupportedOcrMimeType(file);
    if (!mimeType) {
      return this.buildFailedResult(
        file.name,
        file.type || 'unknown',
        'Unsupported file format for local OCR. Supported formats: Scanned PDF, PNG, JPEG, and WebP.'
      );
    }

    if (mimeType === 'application/pdf') {
      return this.recognizeScannedPdf(file, options);
    }
    return this.recognizeImageFile(file, options);
  }

  /**
   * Runs local self-hosted Tesseract.js OCR on a PNG, JPEG, or WebP image file.
   */
  async recognizeImageFile(
    file: File,
    options?: {
      cancellationToken?: ExtractionCancellationToken;
      onProgress?: (progress: LocalOcrProgress) => void;
    }
  ): Promise<LocalOcrResult> {
    const mimeType = resolveSupportedOcrMimeType(file) || file.type || 'unknown';
    const validationErr = this.validateInputFile(file, mimeType, false);
    if (validationErr) {
      return this.buildFailedResult(file.name, mimeType, validationErr);
    }

    const token = options?.cancellationToken ?? createCancellationToken();
    this.activeToken = token;
    this.isRunning.set(true);

    const emit = (progress: LocalOcrProgress) => {
      this.currentProgress.set(progress);
      options?.onProgress?.(progress);
    };

    let worker: LocalOcrWorkerLike | null = null;
    try {
      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }

      emit({
        fileName: file.name,
        stage: 'initializing_engine',
        message: 'Loading local self-hosted OCR engine (WebAssembly)...',
        currentPage: 1,
        totalPages: 1,
        overallPercent: 10,
      });

      worker = await this.createSelfHostedWorker((status, progress) => {
        if (token.isCancelled) return;
        const pct =
          status === 'recognizing text'
            ? Math.min(98, Math.round(25 + progress * 73))
            : Math.min(24, Math.round(10 + progress * 14));
        emit({
          fileName: file.name,
          stage: status === 'recognizing text' ? 'recognizing_text' : 'initializing_engine',
          message:
            status === 'recognizing text'
              ? `Recognizing text locally in your browser (${Math.round(progress * 100)}%)...`
              : 'Initializing local OCR language model (eng)...',
          currentPage: 1,
          totalPages: 1,
          overallPercent: pct,
        });
      });
      this.activeWorker = worker;

      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }

      emit({
        fileName: file.name,
        stage: 'recognizing_text',
        message: `Running local OCR on ${file.name}...`,
        currentPage: 1,
        totalPages: 1,
        overallPercent: 25,
      });

      const recognition = await worker.recognize(file);
      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }

      const rawText = (recognition?.data?.text || '').trim();
      const confidence = Math.round(
        Math.max(0, Math.min(100, Number(recognition?.data?.confidence ?? 0)))
      );
      const lowConfidenceWarning = confidence < this.LOW_CONFIDENCE_THRESHOLD;
      const warnings: string[] = [];

      if (!rawText) {
        warnings.push(
          'Local OCR could not detect readable text in this image. Ensure the scan is sharp, well-lit, and upright, or enter medications and lab results manually.'
        );
      } else if (lowConfidenceWarning) {
        warnings.push(
          `OCR confidence was ${confidence}% (below ${this.LOW_CONFIDENCE_THRESHOLD}%). Carefully verify every drug name, dosage, and star-allele diplotype against your original document.`
        );
      }

      this.auditLog.recordEvent(
        'DOCUMENT_UPLOADED',
        `Completed local browser OCR on image (${mimeType}, ${(file.size / 1024).toFixed(1)} KB; zero external transmission).`,
        'info',
        `Engine: ${LOCAL_OCR_ENGINE_LABEL}, Confidence: ${confidence}%`
      );

      emit({
        fileName: file.name,
        stage: 'completed',
        message: 'Local OCR complete. Mandatory verification required before applying records.',
        currentPage: 1,
        totalPages: 1,
        overallPercent: 100,
      });

      return {
        fileName: file.name,
        mimeType,
        status: 'completed',
        ocrEngine: LOCAL_OCR_ENGINE_LABEL,
        combinedText: rawText,
        pages: [
          {
            pageNumber: 1,
            text: rawText,
            confidence,
            lowConfidenceWarning,
          },
        ],
        averageConfidence: confidence,
        totalPagesProcessed: 1,
        truncatedPagesCount: 0,
        warnings,
        requiresClinicalVerification: true,
        transmittedExternally: false,
      };
    } catch (err: unknown) {
      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }
      const msg = err instanceof Error ? err.message : String(err);
      emit({
        fileName: file.name,
        stage: 'error',
        message: `Local OCR failed: ${msg}`,
        currentPage: 1,
        totalPages: 1,
        overallPercent: 0,
      });
      return this.buildFailedResult(
        file.name,
        mimeType,
        `Local browser OCR failed for "${file.name}": ${msg}. Your document stayed in your browser—you may retry or enter details manually.`
      );
    } finally {
      await this.cleanupWorker(worker);
      this.isRunning.set(false);
    }
  }

  /**
   * Renders scanned PDF pages locally using PdfExtractorService (PDF.js) and extracts text
   * page-by-page using self-hosted Tesseract.js WebAssembly.
   */
  async recognizeScannedPdf(
    file: File,
    options?: {
      pageNumbers?: number[];
      cancellationToken?: ExtractionCancellationToken;
      onProgress?: (progress: LocalOcrProgress) => void;
    }
  ): Promise<LocalOcrResult> {
    const mimeType = 'application/pdf';
    const validationErr = this.validateInputFile(file, mimeType, true);
    if (validationErr) {
      return this.buildFailedResult(file.name, mimeType, validationErr);
    }

    const token = options?.cancellationToken ?? createCancellationToken();
    this.activeToken = token;
    this.isRunning.set(true);

    const emit = (progress: LocalOcrProgress) => {
      this.currentProgress.set(progress);
      options?.onProgress?.(progress);
    };

    let worker: LocalOcrWorkerLike | null = null;
    try {
      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }

      emit({
        fileName: file.name,
        stage: 'rendering_pdf',
        message: 'Rendering scanned PDF pages locally with PDF.js...',
        currentPage: 0,
        totalPages: options?.pageNumbers?.length || 1,
        overallPercent: 5,
      });

      const rendered = await this.pdfExtractor.renderPdfPagesToImages(file, {
        pageNumbers: options?.pageNumbers,
        maxPages: this.MAX_OCR_PAGES,
        scale: 2.0,
        cancellationToken: token,
        onProgress: (cur, total, stageMsg) => {
          const pct = Math.min(25, Math.round(5 + (cur / Math.max(1, total)) * 20));
          emit({
            fileName: file.name,
            stage: 'rendering_pdf',
            message: stageMsg,
            currentPage: cur,
            totalPages: total,
            overallPercent: pct,
          });
        },
      });

      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }

      const pagesToOcr = rendered.renderedPages;
      if (pagesToOcr.length === 0) {
        return this.buildFailedResult(
          file.name,
          mimeType,
          'No renderable pages were found in this PDF document.'
        );
      }

      emit({
        fileName: file.name,
        stage: 'initializing_engine',
        message: 'Loading local self-hosted OCR engine (WebAssembly)...',
        currentPage: 0,
        totalPages: pagesToOcr.length,
        overallPercent: 28,
      });

      let currentIdx = 0;
      worker = await this.createSelfHostedWorker((status, progress) => {
        if (token.isCancelled) return;
        if (status === 'recognizing text') {
          const base = 30 + (currentIdx / pagesToOcr.length) * 68;
          const span = 68 / pagesToOcr.length;
          const pct = Math.min(99, Math.round(base + progress * span));
          const pageNum = pagesToOcr[currentIdx]?.pageNumber ?? currentIdx + 1;
          emit({
            fileName: file.name,
            stage: 'recognizing_text',
            message: `Recognizing page ${pageNum} (${currentIdx + 1} of ${pagesToOcr.length}) — ${Math.round(progress * 100)}%`,
            currentPage: currentIdx + 1,
            totalPages: pagesToOcr.length,
            overallPercent: pct,
          });
        }
      });
      this.activeWorker = worker;

      const pageResults: LocalOcrPageResult[] = [];
      const warnings: string[] = [];

      if (rendered.truncatedPagesCount > 0) {
        warnings.push(
          `This PDF has ${rendered.totalPagesInPdf} pages. Local OCR processed the first ${pagesToOcr.length} pages to protect browser memory (${rendered.truncatedPagesCount} remaining pages were skipped).`
        );
      }

      for (let i = 0; i < pagesToOcr.length; i++) {
        currentIdx = i;
        if (token.isCancelled) {
          return this.buildCancelledResult(file.name, mimeType);
        }

        const pageImg = pagesToOcr[i];
        emit({
          fileName: file.name,
          stage: 'recognizing_text',
          message: `Recognizing text locally on page ${pageImg.pageNumber} (${i + 1} of ${pagesToOcr.length})...`,
          currentPage: i + 1,
          totalPages: pagesToOcr.length,
          overallPercent: Math.round(30 + (i / pagesToOcr.length) * 68),
        });

        const recognition = await worker.recognize(pageImg.imageBlob);
        if (token.isCancelled) {
          return this.buildCancelledResult(file.name, mimeType);
        }

        const pageText = (recognition?.data?.text || '').trim();
        const confidence = Math.round(
          Math.max(0, Math.min(100, Number(recognition?.data?.confidence ?? 0)))
        );
        const lowConfidenceWarning = confidence < this.LOW_CONFIDENCE_THRESHOLD;

        if (lowConfidenceWarning) {
          warnings.push(
            `Page ${pageImg.pageNumber}: OCR confidence was ${confidence}%. Verify all extracted medications, doses, and genotypes carefully.`
          );
        }

        pageResults.push({
          pageNumber: pageImg.pageNumber,
          text: pageText,
          confidence,
          lowConfidenceWarning,
        });
      }

      const combinedText = pageResults
        .map((p) => `--- PAGE ${p.pageNumber} (LOCAL OCR) ---\n${p.text}`)
        .join('\n\n')
        .trim();

      const averageConfidence =
        pageResults.length > 0
          ? Math.round(pageResults.reduce((sum, p) => sum + p.confidence, 0) / pageResults.length)
          : 0;

      if (!pageResults.some((p) => p.text.length > 0)) {
        warnings.push(
          'Local OCR did not detect readable text on the scanned pages. Please verify whether pages are blank or enter medications and lab results manually.'
        );
      }

      this.auditLog.recordEvent(
        'DOCUMENT_UPLOADED',
        `Completed local browser OCR on scanned PDF (${pageResults.length} page(s), ${(file.size / 1024).toFixed(1)} KB; zero external transmission).`,
        'info',
        `Engine: ${LOCAL_OCR_ENGINE_LABEL}, Avg Confidence: ${averageConfidence}%`
      );

      emit({
        fileName: file.name,
        stage: 'completed',
        message: `Local OCR complete (${pageResults.length} page${pageResults.length === 1 ? '' : 's'}). Mandatory verification required.`,
        currentPage: pageResults.length,
        totalPages: pageResults.length,
        overallPercent: 100,
      });

      return {
        fileName: file.name,
        mimeType,
        status: 'completed',
        ocrEngine: LOCAL_OCR_ENGINE_LABEL,
        combinedText,
        pages: pageResults,
        averageConfidence,
        totalPagesProcessed: pageResults.length,
        truncatedPagesCount: rendered.truncatedPagesCount,
        warnings,
        requiresClinicalVerification: true,
        transmittedExternally: false,
      };
    } catch (err: unknown) {
      if (token.isCancelled) {
        return this.buildCancelledResult(file.name, mimeType);
      }
      const msg = err instanceof Error ? err.message : String(err);
      emit({
        fileName: file.name,
        stage: 'error',
        message: `Local PDF OCR failed: ${msg}`,
        currentPage: 0,
        totalPages: 1,
        overallPercent: 0,
      });
      return this.buildFailedResult(
        file.name,
        mimeType,
        `Local browser OCR failed for "${file.name}": ${msg}. Your document stayed in your browser—you may retry or enter details manually.`
      );
    } finally {
      await this.cleanupWorker(worker);
      this.isRunning.set(false);
    }
  }

  private validateInputFile(file: File, mimeType: string, expectPdf: boolean): string | null {
    if (!isPlatformBrowser(this.platformId)) {
      return 'Local browser OCR can only execute in a web browser.';
    }
    if (!file || file.size === 0) {
      return 'The selected file is empty (0 bytes).';
    }
    if (file.size > this.MAX_OCR_FILE_SIZE_BYTES) {
      return `File size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the ${
        this.MAX_OCR_FILE_SIZE_BYTES / (1024 * 1024)
      } MB local browser OCR limit.`;
    }
    if (expectPdf && mimeType !== 'application/pdf') {
      return `Expected a PDF file for scanned PDF OCR, received ${mimeType}.`;
    }
    if (!expectPdf && !SUPPORTED_LOCAL_OCR_IMAGE_MIMES.has(mimeType)) {
      return `Unsupported image format (${mimeType}). Supported formats: PNG, JPEG, WebP.`;
    }
    return null;
  }

  private async cleanupWorker(worker: LocalOcrWorkerLike | null): Promise<void> {
    if (this.activeWorker === worker) {
      this.activeWorker = null;
    }
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignore cleanup termination errors
      }
    }
  }

  private buildCancelledResult(fileName: string, mimeType: string): LocalOcrResult {
    return {
      fileName,
      mimeType,
      status: 'cancelled',
      ocrEngine: LOCAL_OCR_ENGINE_LABEL,
      combinedText: '',
      pages: [],
      averageConfidence: 0,
      totalPagesProcessed: 0,
      truncatedPagesCount: 0,
      warnings: ['Local OCR was cancelled before completion.'],
      errorMessage: 'Local OCR cancelled by user.',
      requiresClinicalVerification: true,
      transmittedExternally: false,
    };
  }

  private buildFailedResult(fileName: string, mimeType: string, errorMessage: string): LocalOcrResult {
    return {
      fileName,
      mimeType,
      status: 'failed',
      ocrEngine: LOCAL_OCR_ENGINE_LABEL,
      combinedText: '',
      pages: [],
      averageConfidence: 0,
      totalPagesProcessed: 0,
      truncatedPagesCount: 0,
      warnings: [errorMessage],
      errorMessage,
      requiresClinicalVerification: true,
      transmittedExternally: false,
    };
  }
}
