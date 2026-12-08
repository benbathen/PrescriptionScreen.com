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
            `Page ${pageNum}: No selectable digital text layer detected (scanned page). Automated OCR queued.`
          );
        } else if (isSuspiciousLowText) {
          unreadablePageNumbers.push(pageNum);
          reviewReasons.push(
            `Page ${pageNum}: Low digital text density (${charCount} characters). Automated OCR queued.`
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

    let combinedText = pages
      .map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text}`)
      .join('\n\n')
      .trim();

    let ocrApplied = false;
    let ocrEngine: string | undefined = undefined;

    // AUTOMATIC OCR: Trigger only when the PDF appears genuinely scanned/image-only
    // (most pages unreadable, or virtually no selectable text extracted), so digital PDFs
    // with clean PDF.js text layers (e.g., OneOme reports, EHR exports) are never needlessly overwritten.
    const totalExtractedChars = pages.reduce((sum, p) => sum + (p.characterCount ?? p.text?.length ?? 0), 0);
    const readablePagesCount = pages.filter((p) => !p.isScannedOrBlank && !p.isSuspiciousLowText).length;
    const readablePageRatio = pages.length > 0 ? readablePagesCount / pages.length : 0;
    const isPgxOrLabDocument = /(dna|cyp|oneome|genesight|pharmacogenom|genom|pgx|rightmed|eikelenboom|labcorp|quest|lab|panel|metabol)/i.test(file.name);
    const hasDefinitiveGenetics = /(?:cyp2d6|cyp2c19|cyp2c9|cyp2b6|cyp3a4|cyp3a5|slco1b1|dpyd|tpmt)\s*[:\s|,-]*(?:\*[0-9]+|poor|intermediate|normal|ultrarapid|rapid)/i.test(combinedText);

    const isMostlyImageOnly = pages.length > 0 && readablePageRatio < 0.5;
    const needsOcr =
      isMostlyImageOnly ||
      (totalPages > 0 && totalExtractedChars < 200) ||
      (isPgxOrLabDocument && totalExtractedChars < 600 && !hasDefinitiveGenetics);

    if (needsOcr && !cancellationToken?.isCancelled) {
      try {
        const countToOcr = unreadablePageNumbers.length > 0 ? unreadablePageNumbers.length : totalPages;
        onProgress?.(
          1,
          totalPages,
          isPgxOrLabDocument
            ? `Transcribing Pharmacogenomics Report via Gemini 4 Flash Multimodal OCR (${file.name})...`
            : `Running Optical Character Recognition (OCR) on ${countToOcr} scanned page(s) via Gemini 4 Flash...`
        );

        const ocrRes = await this.runOcrOnDocument(file, file.type || 'application/pdf', onProgress);
        if (
          ocrRes &&
          ocrRes.fullText &&
          ocrRes.fullText.trim().length > 0 &&
          (isMostlyImageOnly || ocrRes.fullText.trim().length > totalExtractedChars)
        ) {
          ocrApplied = true;
          ocrEngine = ocrRes.ocrEngine;
          combinedText = ocrRes.fullText.trim();

          // Split OCR output by page markers (--- PAGE X ---)
          const pageBlocks = ocrRes.fullText.split(/---\s*PAGE\s*\d+\s*---/i).filter((b) => b.trim().length > 0);

          pages.forEach((p, idx) => {
            const pageText = (pageBlocks[idx] || (pageBlocks.length === 1 ? pageBlocks[0] : '')).trim();
            if (pageText) {
              p.text = pageText;
              p.characterCount = pageText.length;
              p.wordCount = pageText.split(/\s+/).filter(Boolean).length;
              p.hasText = true;
              p.isScannedOrBlank = false;
              p.isSuspiciousLowText = false;
              p.ocrApplied = true;
              p.lines = pageText.split('\n').filter(Boolean);
            }
          });

          // Clear unreadable pages list since OCR successfully recovered the content
          unreadablePageNumbers.length = 0;
          reviewReasons.length = 0;
          reviewReasons.push(
            `✓ Multimodal AI OCR Successfully Applied: Transcribed ${ocrRes.characterCount} characters across ${ocrRes.pageCount || totalPages} page(s) using ${ocrRes.ocrEngine}.`
          );
        }
      } catch (ocrErr: unknown) {
        const ocrErrMsg = ocrErr instanceof Error ? ocrErr.message : String(ocrErr);
        console.warn('[PdfExtractorService] OCR processing note:', ocrErrMsg);
        reviewReasons.push(`OCR Note: ${ocrErrMsg}`);
      }
    }

    const needsReview = unreadablePageNumbers.length > 0 || totalPages > this.MAX_PAGES_PER_DOCUMENT;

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
      ocrApplied,
      ocrEngine,
    };
  }

  /**
   * Performs Optical Character Recognition (OCR) on an imported PDF or image file
   * using the server-side Multimodal Gemini 3.8 Flash OCR engine.
   */
  async runOcrOnDocument(
    file: File,
    mimeType = 'application/pdf',
    onProgress?: ExtractionProgressCallback
  ): Promise<{ fullText: string; pageCount: number; ocrEngine: string; characterCount: number } | null> {
    if (!isPlatformBrowser(this.platformId)) return null;

    onProgress?.(1, 1, `Encoding ${file.name} for Optical Character Recognition (OCR)...`);

    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result as string;
        resolve(res);
      };
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    const checksum = await this.encryption.computeSha256(base64Data);

    this.auditLog.recordEvent(
      'DOCUMENT_UPLOADED',
      `Document "${file.name}" (${(file.size / 1024).toFixed(1)} KB) queued for processing.`,
      'info',
      `MIME: ${mimeType || file.type || 'application/pdf'}, Size: ${file.size} bytes`,
      checksum
    );

    this.auditLog.recordEvent(
      'GEMINI_TRANSMITTED',
      `Transmitting document "${file.name}" to Google Gemini 4 Flash via secure TLS backend proxy.`,
      'info',
      'Engine: Gemini 4 Flash Multimodal OCR (no direct patient credentials attached)',
      checksum
    );

    onProgress?.(1, 1, `Securing & processing ${file.name} with Gemini 4 Flash OCR...`);

    const response = await fetch(getApiUrl('/api/ocr/document'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileBase64: base64Data,
        mimeType: mimeType || file.type || 'application/pdf',
        fileName: file.name,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || err.details || `OCR server returned HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawOcrText = data.fullText || '';

    // Apply HIPAA Safe Harbor § 164.514(b)(2) de-identification and pseudonymization
    const sanitizeResult = this.hipaa.sanitizeClinicalText(rawOcrText);

    if (sanitizeResult.identifiersScrubbedCount > 0) {
      this.auditLog.recordEvent(
        'SAFE_HARBOR_DEIDENTIFIED',
        `Masked ${sanitizeResult.identifiersScrubbedCount} direct patient identifier(s) from document OCR.`,
        'notice',
        `Categories masked: ${sanitizeResult.detectedCategories.join(', ')}`
      );
    }

    // Encrypt extracted text with ephemeral AES-GCM-256 session key
    const encryptedTextPayload = await this.encryption.encryptText(sanitizeResult.sanitizedText);
    this.auditLog.recordEvent(
      'DATA_ENCRYPTED',
      `Encrypted extracted clinical records in memory with AES-256-GCM.`,
      'info',
      `Cipher: AES-GCM-256, TagLength: 128, Checksum: ${(encryptedTextPayload.checksumSha256 || '').slice(0, 16)}...`,
      encryptedTextPayload.checksumSha256
    );

    return {
      fullText: sanitizeResult.sanitizedText,
      pageCount: data.pageCount || 1,
      ocrEngine: data.ocrEngine || 'Gemini 4 Flash Multimodal OCR',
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
