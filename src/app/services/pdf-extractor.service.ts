import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  PdfExtractionResult,
  PdfPageExtraction,
} from '../models/health.models';
import { getApiUrl } from '../utils/api.utils';

import { EncryptionService } from './encryption.service';
import { HipaaPrivacyService } from './hipaa-privacy.service';
import { AuditLogService } from './audit-log.service';

export type ExtractionProgressCallback = (currentPage: number, totalPages: number, stage: string) => void;

export interface ExtractionCancellationToken {
  isCancelled: boolean;
  cancel: () => void;
}

export interface RenderedPdfPageImage {
  pageNumber: number;
  width: number;
  height: number;
  imageBlob: Blob;
}

/**
 * Creates an extraction cancellation token
 */
export function createCancellationToken(): ExtractionCancellationToken {
  return {
    isCancelled: false,
    cancel() {
      this.isCancelled = true;
    },
  };
}

@Injectable({
  providedIn: 'root',
})
export class PdfExtractorService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly encryption = inject(EncryptionService);
  private readonly hipaa = inject(HipaaPrivacyService);
  private readonly auditLog = inject(AuditLogService);
  private pdfjsModule: typeof import('pdfjs-dist') | null = null;
  private workerConfigured = false;

  // Reasonable limits to protect client memory and performance
  readonly MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
  readonly MAX_PAGES_PER_DOCUMENT = 50;
  readonly SUSPICIOUS_LOW_TEXT_CHAR_THRESHOLD = 35;
  readonly BLANK_PAGE_CHAR_THRESHOLD = 5;

  /**
   * Lazily loads PDF.js only in browser environment to prevent SSR platform crashes.
   * Configures the worker from local Angular assets (/assets/pdf.worker.min.mjs).
   */
  private async getPdfJs(): Promise<typeof import('pdfjs-dist')> {
    if (!isPlatformBrowser(this.platformId)) {
      throw new Error('PDF extraction is strictly browser-only and cannot run on server during SSR.');
    }

    if (!this.pdfjsModule) {
      // Dynamic import ensures zero server-side bundle contamination
      const pdfjs = await import('pdfjs-dist');
      this.pdfjsModule = pdfjs;

      if (!this.workerConfigured) {
        // Point to the locally bundled worker served via Angular assets
        pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.min.mjs';
        this.workerConfigured = true;
      }
    }

    return this.pdfjsModule;
  }

  /**
   * Extracts text, lines, and spatial layout from a File object.
   * Emits progress, respects cancellation token, flags blank/scanned pages,
   * and cleans up all PDF.js document resources upon completion.
   */
  async extractPdf(
    file: File,
    cancellationToken?: ExtractionCancellationToken,
    onProgress?: ExtractionProgressCallback,
    jobId = `pdf-job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  ): Promise<PdfExtractionResult> {
    const fileName = file.name;
    const fileSizeBytes = file.size;

    // File size guard
    if (fileSizeBytes > this.MAX_FILE_SIZE_BYTES) {
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'unsupported',
        reviewReasons: [
          `File size (${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB) exceeds the client-side safety limit of ${
            this.MAX_FILE_SIZE_BYTES / (1024 * 1024)
          } MB.`,
        ],
        unreadablePageNumbers: [],
        errorMessage: 'File exceeds maximum supported file size limit.',
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    if (fileSizeBytes === 0) {
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'empty',
        reviewReasons: ['The uploaded file contains zero bytes (empty file).'],
        unreadablePageNumbers: [],
        errorMessage: 'Empty PDF file (0 bytes).',
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    if (cancellationToken?.isCancelled) {
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'failed',
        reviewReasons: ['Extraction was cancelled by user.'],
        unreadablePageNumbers: [],
        errorMessage: 'Operation cancelled.',
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    let pdfjs: typeof import('pdfjs-dist');
    try {
      pdfjs = await this.getPdfJs();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'failed',
        reviewReasons: ['Failed to initialize browser PDF.js engine.'],
        unreadablePageNumbers: [],
        errorMessage: msg,
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    // Read file buffer
    let arrayBuffer: ArrayBuffer;
    try {
      arrayBuffer = await file.arrayBuffer();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'corrupt',
        reviewReasons: ['Could not read file binary buffer from disk.'],
        unreadablePageNumbers: [],
        errorMessage: msg,
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    if (cancellationToken?.isCancelled) {
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'failed',
        reviewReasons: ['Extraction was cancelled by user.'],
        unreadablePageNumbers: [],
        errorMessage: 'Operation cancelled.',
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    // Load PDF document through PDF.js
    let loadingTask: import('pdfjs-dist').PDFDocumentLoadingTask;
    let pdfDoc: import('pdfjs-dist').PDFDocumentProxy | null = null;

    try {
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(arrayBuffer),
        cMapUrl: '/assets/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/assets/standard_fonts/',
        stopAtErrors: false,
      });

      pdfDoc = await loadingTask.promise;
    } catch (err: unknown) {
      const errorObj = err as { name?: string; message?: string };
      const errName = errorObj?.name || '';
      const errMsg = errorObj?.message || String(err);

      if (errName === 'PasswordException' || /password/i.test(errMsg)) {
        return {
          fileName,
          fileSizeBytes,
          totalPages: 0,
          pages: [],
          combinedText: '',
          status: 'password_protected',
          reviewReasons: [
            'This PDF file is password protected. Password-protected documents cannot be inspected without decryption.',
          ],
          unreadablePageNumbers: [],
          errorMessage: 'PDF is password protected.',
          extractedAt: new Date().toISOString(),
          jobId,
        };
      }

      if (errName === 'InvalidPDFException' || /invalid|corrupt/i.test(errMsg)) {
        return {
          fileName,
          fileSizeBytes,
          totalPages: 0,
          pages: [],
          combinedText: '',
          status: 'corrupt',
          reviewReasons: ['The PDF file structure appears invalid, corrupted, or incomplete.'],
          unreadablePageNumbers: [],
          errorMessage: 'Corrupt or malformed PDF format.',
          extractedAt: new Date().toISOString(),
          jobId,
        };
      }

      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'failed',
        reviewReasons: [`Failed to load PDF document: ${errMsg}`],
        unreadablePageNumbers: [],
        errorMessage: errMsg,
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    const totalPages = pdfDoc.numPages;

    if (totalPages === 0) {
      try {
        await (pdfDoc as any).destroy?.();
      } catch {
        // cleanup ignore
      }
      return {
        fileName,
        fileSizeBytes,
        totalPages: 0,
        pages: [],
        combinedText: '',
        status: 'empty',
        reviewReasons: ['The PDF document contains 0 pages.'],
        unreadablePageNumbers: [],
        errorMessage: 'Document contains no pages.',
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    // Page limit guard
    const pagesToExtract = Math.min(totalPages, this.MAX_PAGES_PER_DOCUMENT);
    const pages: PdfPageExtraction[] = [];
    const unreadablePageNumbers: number[] = [];
    const reviewReasons: string[] = [];

    if (totalPages > this.MAX_PAGES_PER_DOCUMENT) {
      reviewReasons.push(
        `Document contains ${totalPages} pages. Only the first ${this.MAX_PAGES_PER_DOCUMENT} pages were extracted to prevent client memory exhaustion.`
      );
    }

    try {
      for (let pageNum = 1; pageNum <= pagesToExtract; pageNum++) {
        if (cancellationToken?.isCancelled) {
          throw new Error('Extraction cancelled by user');
        }

        onProgress?.(pageNum, pagesToExtract, `Extracting text and layout from page ${pageNum} of ${pagesToExtract}...`);

        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();

        // Extract lines with spatial position grouping (avoiding naïve concatenation that collapses tables)
        const extractedLines = this.groupTextItemsIntoLines(textContent.items);
        const pageText = extractedLines.join('\n').trim();
        const charCount = pageText.length;
        const wordCount = pageText.trim().split(/\s+/).filter(Boolean).length;

        const isScannedOrBlank = charCount <= this.BLANK_PAGE_CHAR_THRESHOLD;
        const isSuspiciousLowText =
          !isScannedOrBlank && charCount < this.SUSPICIOUS_LOW_TEXT_CHAR_THRESHOLD;

        if (isScannedOrBlank) {
          unreadablePageNumbers.push(pageNum);
          reviewReasons.push(
            `Page ${pageNum}: No selectable digital text layer detected (scanned or image-only page). External cloud OCR is disabled by default to keep your records in your browser—please enter medications or lab results manually, paste text, or upload a digital selectable-text PDF.`
          );
        } else if (isSuspiciousLowText) {
          unreadablePageNumbers.push(pageNum);
          reviewReasons.push(
            `Page ${pageNum}: Very low selectable digital text density (${charCount} characters). External cloud OCR is disabled by default to protect privacy—please verify extracted details or enter items manually.`
          );
        }

        pages.push({
          pageNumber: pageNum,
          text: pageText,
          characterCount: charCount,
          wordCount,
          hasText: charCount > this.BLANK_PAGE_CHAR_THRESHOLD,
          isSuspiciousLowText,
          isScannedOrBlank,
          userConfirmedBlank: false,
          lines: extractedLines,
        });

        // Clean up individual page resource
        page.cleanup();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      try {
        await (pdfDoc as any).destroy?.();
      } catch {
        // cleanup ignore
      }

      return {
        fileName,
        fileSizeBytes,
        totalPages,
        pages,
        combinedText: pages.map((p) => p.text).join('\n\n'),
        status: cancellationToken?.isCancelled ? 'failed' : 'failed',
        reviewReasons: [msg],
        unreadablePageNumbers,
        errorMessage: msg,
        extractedAt: new Date().toISOString(),
        jobId,
      };
    }

    // Clean up document proxy
    try {
      await (pdfDoc as any).destroy?.();
    } catch {
      // cleanup ignore
    }

    const combinedText = pages
      .map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text}`)
      .join('\n\n')
      .trim();

    // PRIVACY SAFEGUARD (Phase 2):
    // NEVER automatically upload medical records, genetic files, or original images to external cloud AI/OCR.
    // Digital selectable-text PDFs are parsed 100% locally in the browser using PDF.js.
    // When pages are scanned/image-only, surface clear guidance for manual entry instead of transmitting PHI.
    const totalExtractedChars = pages.reduce((sum, p) => sum + (p.characterCount ?? p.text?.length ?? 0), 0);
    const readablePagesCount = pages.filter((p) => !p.isScannedOrBlank && !p.isSuspiciousLowText).length;
    const readablePageRatio = pages.length > 0 ? readablePagesCount / pages.length : 0;
    const isMostlyImageOnly = pages.length > 0 && readablePageRatio < 0.5;

    if ((isMostlyImageOnly || (totalPages > 0 && totalExtractedChars < 50)) && reviewReasons.length === 0) {
      reviewReasons.push(
        'This PDF appears to contain scanned images without an embedded digital text layer. External cloud OCR is disabled by default so your documents never leave your browser—please enter medications or genetic results manually, paste text, or upload a digital text-based PDF.'
      );
    }

    const needsReview =
      unreadablePageNumbers.length > 0 ||
      isMostlyImageOnly ||
      totalPages > this.MAX_PAGES_PER_DOCUMENT;

    return {
      fileName,
      fileSizeBytes,
      totalPages,
      pages,
      combinedText,
      status: needsReview ? 'needs_review' : 'ready',
      reviewReasons,
      unreadablePageNumbers,
      extractedAt: new Date().toISOString(),
      jobId,
      ocrApplied: false,
      ocrEngine: undefined,
    };
  }

  /**
   * Renders scanned PDF pages to local PNG Blobs completely inside the browser using PDF.js.
   * Used exclusively by LocalOcrService (self-hosted Tesseract.js WASM) — never transmits files externally.
   */
  async renderPdfPagesToImages(
    file: File,
    options?: {
      pageNumbers?: number[];
      maxPages?: number;
      scale?: number;
      maxCanvasDimension?: number;
      cancellationToken?: ExtractionCancellationToken;
      onProgress?: ExtractionProgressCallback;
    }
  ): Promise<{
    totalPagesInPdf: number;
    renderedPages: RenderedPdfPageImage[];
    truncatedPagesCount: number;
  }> {
    if (!isPlatformBrowser(this.platformId)) {
      throw new Error('PDF page rendering is browser-only and cannot execute during SSR.');
    }
    if (!file || file.size === 0) {
      throw new Error('Empty PDF file (0 bytes).');
    }
    if (file.size > this.MAX_FILE_SIZE_BYTES) {
      throw new Error('PDF exceeds maximum client-side size limit.');
    }
    if (options?.cancellationToken?.isCancelled) {
      return { totalPagesInPdf: 0, renderedPages: [], truncatedPagesCount: 0 };
    }

    const pdfjs = await this.getPdfJs();
    const arrayBuffer = await file.arrayBuffer();
    if (options?.cancellationToken?.isCancelled) {
      return { totalPagesInPdf: 0, renderedPages: [], truncatedPagesCount: 0 };
    }

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      cMapUrl: '/assets/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/assets/standard_fonts/',
      stopAtErrors: false,
    });

    const pdfDoc = await loadingTask.promise;
    const totalPagesInPdf = pdfDoc.numPages;
    const maxPages = Math.max(1, options?.maxPages ?? 15);
    const requestedScale = options?.scale ?? 2.0;
    const maxDim = options?.maxCanvasDimension ?? 2400;

    const requestedPages =
      options?.pageNumbers && options.pageNumbers.length > 0
        ? Array.from(new Set(options.pageNumbers))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= totalPagesInPdf)
            .sort((a, b) => a - b)
        : Array.from({ length: totalPagesInPdf }, (_, idx) => idx + 1);

    const targetPages = requestedPages.slice(0, maxPages);
    const truncatedPagesCount = Math.max(0, requestedPages.length - targetPages.length);
    const renderedPages: RenderedPdfPageImage[] = [];

    try {
      for (let i = 0; i < targetPages.length; i++) {
        if (options?.cancellationToken?.isCancelled) {
          break;
        }
        const pageNum = targetPages[i];
        options?.onProgress?.(
          i + 1,
          targetPages.length,
          `Rendering scanned PDF page ${pageNum} (${i + 1} of ${targetPages.length}) locally...`
        );

        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1.0 });
        const maxSideAtScale = Math.max(baseViewport.width, baseViewport.height) * requestedScale;
        const effectiveScale =
          maxSideAtScale > maxDim
            ? requestedScale * (maxDim / Math.max(1, maxSideAtScale))
            : requestedScale;
        const viewport = page.getViewport({ scale: effectiveScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          page.cleanup();
          throw new Error('Browser 2D canvas context unavailable for local PDF rendering.');
        }

        // Fill solid white background to improve OCR contrast on transparent scanned PDFs
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, canvas, viewport }).promise;

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => {
              if (b) resolve(b);
              else reject(new Error(`Failed to encode PDF page ${pageNum} to PNG.`));
            },
            'image/png'
          );
        });

        renderedPages.push({
          pageNumber: pageNum,
          width: canvas.width,
          height: canvas.height,
          imageBlob: blob,
        });

        // Release canvas backing memory and PDF.js page resources promptly
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    } finally {
      try {
        await (pdfDoc as any).destroy?.();
      } catch {
        // ignore cleanup error
      }
    }

    return {
      totalPagesInPdf,
      renderedPages,
      truncatedPagesCount,
    };
  }

  /**
   * External cloud OCR is DISABLED by default and unavailable in production to prevent
   * unintended transmission of medical records, genetic files, or images to third-party AI services.
   *
   * Calling this method without explicit pre-transmission user consent AND explicit non-production
   * enablement throws a clear privacy error without making any network request.
   */
  async runOcrOnDocument(
    file: File,
    mimeType = 'application/pdf',
    onProgress?: ExtractionProgressCallback,
    options?: {
      explicitUserConsent?: boolean;
      allowNonProductionCloudOcr?: boolean;
    }
  ): Promise<{ fullText: string; pageCount: number; ocrEngine: string; characterCount: number } | null> {
    if (!isPlatformBrowser(this.platformId)) return null;

    if (!options?.explicitUserConsent || !options?.allowNonProductionCloudOcr) {
      throw new Error(
        'External cloud OCR is disabled by default so medical records and genetic files stay in your browser. Please upload a selectable-text PDF, CSV, or TXT file, or enter your medications and genetic results manually.'
      );
    }

    const ALLOWED_OCR_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
    const effectiveMime = (mimeType || file.type || 'application/pdf').toLowerCase().trim();
    if (!ALLOWED_OCR_MIMES.has(effectiveMime)) {
      throw new Error(`Unsupported file type (${effectiveMime}) for OCR.`);
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new Error('File exceeds the 10 MB limit for optional non-production OCR.');
    }

    onProgress?.(1, 1, `Preparing consented non-production OCR request...`);

    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    const checksum = await this.encryption.computeSha256(base64Data);
    this.auditLog.recordEvent(
      'DOCUMENT_UPLOADED',
      `User explicitly consented to non-production OCR processing (${(file.size / 1024).toFixed(1)} KB).`,
      'notice',
      `MIME: ${effectiveMime}, Size: ${file.size} bytes`,
      checksum
    );

    const response = await fetch(getApiUrl('/api/ocr/document'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileBase64: base64Data,
        mimeType: effectiveMime,
        explicitConsentConfirmed: true,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `OCR service unavailable (HTTP ${response.status})`);
    }

    const data = await response.json();
    const rawOcrText = data.fullText || '';
    const sanitizeResult = this.hipaa.sanitizeClinicalText(rawOcrText);
    const encryptedTextPayload = await this.encryption.encryptText(sanitizeResult.sanitizedText);
    this.auditLog.recordEvent(
      'DATA_ENCRYPTED',
      `Encrypted extracted text in local browser memory with AES-256-GCM.`,
      'info',
      `Cipher: AES-GCM-256, Checksum: ${(encryptedTextPayload.checksumSha256 || '').slice(0, 16)}...`,
      encryptedTextPayload.checksumSha256
    );

    return {
      fullText: sanitizeResult.sanitizedText,
      pageCount: data.pageCount || 1,
      ocrEngine: data.ocrEngine || 'Non-Production Consented OCR',
      characterCount: sanitizeResult.sanitizedText.length,
    };
  }

  /**
   * Groups PDF text items into lines using their 2D transform coordinates [scaleX, skewY, skewX, scaleY, tx, ty].
   * Sorts items top-to-bottom (Y) with vertical line grouping tolerance, and left-to-right (X).
   * Prevents line collapse and table row corruption.
   */
  private groupTextItemsIntoLines(items: unknown[]): string[] {
    interface SpatialItem {
      str: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }

    const spatialItems: SpatialItem[] = [];

    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const it = raw as { str?: string; transform?: number[]; width?: number; height?: number };
      const str = typeof it.str === 'string' ? it.str : '';
      if (!str && !it.width) continue;

      const transform = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
      const x = typeof transform[4] === 'number' ? transform[4] : 0;
      const y = typeof transform[5] === 'number' ? transform[5] : 0;
      const width = typeof it.width === 'number' ? it.width : 0;
      const height = typeof it.height === 'number' ? it.height : 10;

      spatialItems.push({ str, x, y, width, height });
    }

    if (spatialItems.length === 0) return [];

    // PDF coordinate system has Y = 0 at the bottom of the page, increasing upwards.
    // Therefore, top-to-bottom sorting requires descending Y coordinates (highest Y is at page top).
    // Group items into the same line if their Y coordinates are within a tolerance threshold (typically 3.5px).
    const LINE_Y_TOLERANCE = 3.5;

    // Sort initially by descending Y (top to bottom)
    spatialItems.sort((a, b) => b.y - a.y);

    const lineBuckets: { yAnchor: number; items: SpatialItem[] }[] = [];

    for (const item of spatialItems) {
      let matchedBucket = lineBuckets.find(
        (b) => Math.abs(b.yAnchor - item.y) <= LINE_Y_TOLERANCE
      );

      if (!matchedBucket) {
        matchedBucket = { yAnchor: item.y, items: [] };
        lineBuckets.push(matchedBucket);
      }

      matchedBucket.items.push(item);
    }

    // Sort lines top to bottom by yAnchor descending
    lineBuckets.sort((a, b) => b.yAnchor - a.yAnchor);

    const resultLines: string[] = [];

    for (const bucket of lineBuckets) {
      // Sort items within line left to right by x ascending
      bucket.items.sort((a, b) => a.x - b.x);

      let lineStr = '';
      let prevX = -1;
      let prevWidth = 0;

      for (const it of bucket.items) {
        if (!it.str) continue;

        // If there is significant horizontal gap between items and no trailing space, insert space
        if (prevX >= 0 && it.x > prevX + prevWidth + 2 && !lineStr.endsWith(' ') && !it.str.startsWith(' ')) {
          lineStr += ' ';
        }

        lineStr += it.str;
        prevX = it.x;
        prevWidth = it.width;
      }

      const trimmed = lineStr.trim();
      if (trimmed) {
        resultLines.push(trimmed);
      }
    }

    return resultLines;
  }
}
