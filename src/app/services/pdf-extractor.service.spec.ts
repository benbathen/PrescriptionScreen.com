import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  PdfExtractorService,
  createCancellationToken,
} from './pdf-extractor.service';
import { EncryptionService } from './encryption.service';
import { HipaaPrivacyService } from './hipaa-privacy.service';
import { AuditLogService } from './audit-log.service';

describe('PdfExtractorService', () => {
  let service: PdfExtractorService;
  let encryption: EncryptionService;
  let hipaa: HipaaPrivacyService;
  let auditLog: AuditLogService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PdfExtractorService);
    encryption = TestBed.inject(EncryptionService);
    hipaa = TestBed.inject(HipaaPrivacyService);
    auditLog = TestBed.inject(AuditLogService);
  });

  it('creates and manages cancellation tokens', () => {
    const token = createCancellationToken();
    expect(token.isCancelled).toBe(false);
    token.cancel();
    expect(token.isCancelled).toBe(true);
  });

  it('rejects empty files with status empty', async () => {
    const emptyFile = new File([], 'empty.pdf', { type: 'application/pdf' });
    const result = await service.extractPdf(emptyFile);

    expect(result.status).toBe('empty');
    expect(result.totalPages).toBe(0);
    expect(result.errorMessage).toContain('Empty PDF');
  });

  it('rejects files exceeding MAX_FILE_SIZE_BYTES with status unsupported', async () => {
    const largeFile = new File(['x'], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(largeFile, 'size', { value: 60 * 1024 * 1024 });

    const result = await service.extractPdf(largeFile);
    expect(result.status).toBe('unsupported');
    expect(result.errorMessage).toContain('maximum supported file size');
  });

  it('aborts extraction when cancellation token is pre-cancelled', async () => {
    const file = new File(['dummy content'], 'test.pdf', { type: 'application/pdf' });
    const token = createCancellationToken();
    token.cancel();

    const result = await service.extractPdf(file, token);
    expect(result.status).toBe('failed');
    expect(result.errorMessage).toContain('cancelled');
  });

  it('blocks external cloud OCR by default and never transmits files over the network without explicit opt-in', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const testFile = new File(['mock scanned pdf bytes'], 'Patient_John_Doe_Labs.pdf', {
      type: 'application/pdf',
    });

    await expect(service.runOcrOnDocument(testFile, 'application/pdf')).rejects.toThrow(
      /External cloud OCR is disabled/i
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('does NOT auto-upload scanned or blank PDFs to external cloud OCR during extractPdf()', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const mockPdfDoc = {
      numPages: 1,
      getPage: vi.fn().mockResolvedValue({
        getTextContent: vi.fn().mockResolvedValue({ items: [] }),
        cleanup: vi.fn(),
      }),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(service as any, 'getPdfJs').mockResolvedValue({
      getDocument: vi.fn().mockReturnValue({ promise: Promise.resolve(mockPdfDoc) }),
    });

    const scannedFile = new File(['scanned image pdf'], 'Scanned_PGx_Report.pdf', {
      type: 'application/pdf',
    });

    const result = await service.extractPdf(scannedFile);
    expect(result.status).toBe('needs_review');
    expect(result.ocrApplied).toBe(false);
    expect(result.unreadablePageNumbers).toEqual([1]);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('supports explicit non-production opt-in OCR when both consent flags are explicitly granted and handles server errors cleanly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/ocr/document')) {
        return new Response(JSON.stringify({ error: 'External cloud OCR is disabled to protect your privacy.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}');
    });

    const testFile = new File(['bad pdf'], 'OptIn_Error.pdf', { type: 'application/pdf' });

    await expect(
      service.runOcrOnDocument(testFile, 'application/pdf', undefined, {
        explicitUserConsent: true,
        allowNonProductionCloudOcr: true,
      })
    ).rejects.toThrow(/disabled to protect your privacy/i);

    fetchSpy.mockRestore();
  });

  it('groups spatial text items into clean structured lines based on coordinates', () => {
    const items = [
      { str: 'Patient Name:', transform: [1, 0, 0, 1, 50, 700], width: 80, height: 12 },
      { str: 'Alex Morgan', transform: [1, 0, 0, 1, 150, 700], width: 100, height: 12 },
      { str: 'Medication:', transform: [1, 0, 0, 1, 50, 680], width: 70, height: 12 },
      { str: 'Escitalopram 10 mg', transform: [1, 0, 0, 1, 150, 680], width: 110, height: 12 },
    ];

    const lines = (service as any).groupTextItemsIntoLines(items);
    expect(lines.length).toBe(2);
    expect(lines[0]).toBe('Patient Name: Alex Morgan');
    expect(lines[1]).toBe('Medication: Escitalopram 10 mg');
  });

  it('returns empty array when no spatial items are provided', () => {
    const lines = (service as any).groupTextItemsIntoLines([]);
    expect(lines).toEqual([]);
  });

  it('extracts multi-page PDF documents successfully via mock PDF.js engine', async () => {
    const mockPdfDoc = {
      numPages: 2,
      getPage: vi.fn().mockImplementation(async (pageNum: number) => ({
        getTextContent: vi.fn().mockResolvedValue({
          items: [
            { str: `Sample Page Content ${pageNum}`, transform: [1, 0, 0, 1, 50, 700], width: 100, height: 12 },
            { str: 'CYP2C19: *1/*2 Intermediate Metabolizer', transform: [1, 0, 0, 1, 50, 680], width: 120, height: 12 },
          ],
        }),
        cleanup: vi.fn(),
      })),
      destroy: vi.fn().mockResolvedValue(undefined),
    };

    const mockPdfJs = {
      getDocument: vi.fn().mockReturnValue({
        promise: Promise.resolve(mockPdfDoc),
      }),
    };

    vi.spyOn(service as any, 'getPdfJs').mockResolvedValue(mockPdfJs);

    const testFile = new File(['valid pdf binary content'], 'Genetics_Report.pdf', {
      type: 'application/pdf',
    });

    const progressLogs: string[] = [];
    const result = await service.extractPdf(testFile, undefined, (_p, _t, msg) => progressLogs.push(msg));

    expect(result.status).toBe('ready');
    expect(result.totalPages).toBe(2);
    expect(result.pages?.length).toBe(2);
    expect(result.combinedText).toContain('CYP2C19');
  });

  it('detects password-protected PDF files cleanly', async () => {
    const passErr: any = new Error('Password required');
    passErr.name = 'PasswordException';

    const mockPdfJs = {
      getDocument: vi.fn().mockImplementation(() => ({
        promise: new Promise((_, reject) => {
          setTimeout(() => reject(passErr), 0);
        }),
      })),
    };

    vi.spyOn(service as any, 'getPdfJs').mockResolvedValue(mockPdfJs);

    const testFile = new File(['encrypted pdf content'], 'Encrypted_Records.pdf', {
      type: 'application/pdf',
    });

    const result = await service.extractPdf(testFile);
    expect(result.status).toBe('password_protected');
    expect(result.errorMessage).toContain('password protected');
  });

  it('detects corrupted or invalid PDF files cleanly', async () => {
    const corruptErr: any = new Error('Invalid PDF structure');
    corruptErr.name = 'InvalidPDFException';

    const mockPdfJs = {
      getDocument: vi.fn().mockImplementation(() => ({
        promise: new Promise((_, reject) => {
          setTimeout(() => reject(corruptErr), 0);
        }),
      })),
    };

    vi.spyOn(service as any, 'getPdfJs').mockResolvedValue(mockPdfJs);

    const testFile = new File(['garbage bytes'], 'Corrupted.pdf', {
      type: 'application/pdf',
    });

    const result = await service.extractPdf(testFile);
    expect(result.status).toBe('corrupt');
    expect(result.errorMessage).toContain('Corrupt');
  });

  it('handles disk read failures when accessing array buffer', async () => {
    const testFile = new File(['pdf data'], 'Disk_Error.pdf', { type: 'application/pdf' });
    vi.spyOn(testFile, 'arrayBuffer').mockRejectedValueOnce(new Error('I/O Failure'));

    const result = await service.extractPdf(testFile);
    expect(result.status).toBe('corrupt');
    expect(result.errorMessage).toContain('I/O Failure');
  });

  it('handles PDF.js engine loading failure', async () => {
    vi.spyOn(service as any, 'getPdfJs').mockRejectedValueOnce(new Error('CDN unreachable'));

    const testFile = new File(['pdf data'], 'Engine_Fail.pdf', { type: 'application/pdf' });
    const result = await service.extractPdf(testFile);
    expect(result.status).toBe('failed');
    expect(result.errorMessage).toContain('CDN unreachable');
  });
});
