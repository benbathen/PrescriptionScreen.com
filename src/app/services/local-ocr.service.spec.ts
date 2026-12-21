import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  LocalOcrService,
  SELF_HOSTED_TESSERACT_CONFIG,
  LOCAL_OCR_ENGINE_LABEL,
  resolveSupportedOcrMimeType,
  resolveTesseractCreateWorker,
  isSupportedLocalOcrImageFile,
  isSupportedLocalOcrFile,
  type LocalOcrProgress,
  type LocalOcrWorkerLike,
} from './local-ocr.service';
import {
  PdfExtractorService,
  createCancellationToken,
} from './pdf-extractor.service';

describe('LocalOcrService (Self-Hosted Tesseract.js Browser OCR)', () => {
  let service: LocalOcrService;
  let pdfExtractor: PdfExtractorService;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LocalOcrService);
    pdfExtractor = TestBed.inject(PdfExtractorService);
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it('resolves createWorker from both named ESM exports and esbuild CommonJS default-only exports', () => {
    const fakeCreateWorker = vi.fn();
    expect(resolveTesseractCreateWorker({ createWorker: fakeCreateWorker })).toBe(fakeCreateWorker);
    expect(resolveTesseractCreateWorker({ default: { createWorker: fakeCreateWorker } })).toBe(
      fakeCreateWorker
    );
    expect(
      resolveTesseractCreateWorker({ default: { default: { createWorker: fakeCreateWorker } } })
    ).toBe(fakeCreateWorker);
    expect(() => resolveTesseractCreateWorker({})).toThrow(/createWorker/i);
  });

  it('configures strictly self-hosted local Tesseract.js asset paths with zero external CDN URLs', () => {
    expect(SELF_HOSTED_TESSERACT_CONFIG.workerPath).toBe('/assets/tesseract/worker.min.js');
    expect(SELF_HOSTED_TESSERACT_CONFIG.corePath).toBe('/assets/tesseract/core');
    expect(SELF_HOSTED_TESSERACT_CONFIG.langPath).toBe('/assets/tesseract/lang');
    expect(SELF_HOSTED_TESSERACT_CONFIG.workerBlobURL).toBe(false);
    expect(SELF_HOSTED_TESSERACT_CONFIG.gzip).toBe(true);
    expect(SELF_HOSTED_TESSERACT_CONFIG.language).toBe('eng');

    for (const val of [
      SELF_HOSTED_TESSERACT_CONFIG.workerPath,
      SELF_HOSTED_TESSERACT_CONFIG.corePath,
      SELF_HOSTED_TESSERACT_CONFIG.langPath,
    ]) {
      expect(val.startsWith('/')).toBe(true);
      expect(val).not.toMatch(/^https?:\/\//i);
      expect(val).not.toMatch(/jsdelivr|unpkg|cdnjs/i);
    }
  });

  it('recognizes supported file formats (PDF, PNG, JPEG, WebP) and rejects unsupported formats', () => {
    const pdf = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });
    const png = new File(['png'], 'rx.png', { type: 'image/png' });
    const jpg = new File(['jpg'], 'lab.jpg', { type: 'image/jpeg' });
    const webp = new File(['webp'], 'bottle.webp', { type: 'image/webp' });
    const extOnlyWebp = new File(['webp'], 'photo.WEBP', { type: '' });
    const exe = new File(['mz'], 'malware.exe', { type: 'application/octet-stream' });
    const tiff = new File(['ii'], 'legacy.tiff', { type: 'image/tiff' });

    expect(resolveSupportedOcrMimeType(pdf)).toBe('application/pdf');
    expect(resolveSupportedOcrMimeType(png)).toBe('image/png');
    expect(resolveSupportedOcrMimeType(jpg)).toBe('image/jpeg');
    expect(resolveSupportedOcrMimeType(webp)).toBe('image/webp');
    expect(resolveSupportedOcrMimeType(extOnlyWebp)).toBe('image/webp');
    expect(resolveSupportedOcrMimeType(exe)).toBeNull();
    expect(resolveSupportedOcrMimeType(tiff)).toBeNull();

    expect(isSupportedLocalOcrImageFile(png)).toBe(true);
    expect(isSupportedLocalOcrImageFile(jpg)).toBe(true);
    expect(isSupportedLocalOcrImageFile(webp)).toBe(true);
    expect(isSupportedLocalOcrImageFile(pdf)).toBe(false);
    expect(isSupportedLocalOcrFile(pdf)).toBe(true);
    expect(isSupportedLocalOcrFile(exe)).toBe(false);
  });

  it.each([
    { ext: 'png', mime: 'image/png' },
    { ext: 'jpg', mime: 'image/jpeg' },
    { ext: 'webp', mime: 'image/webp' },
  ])(
    'runs local browser OCR on $ext images with progress reporting, mandatory verification, and zero network calls',
    async ({ ext, mime }) => {
      const mockWorker: LocalOcrWorkerLike = {
        recognize: vi.fn().mockResolvedValue({
          data: {
            text: 'Current Medications: Escitalopram 20 mg daily\nCYP2C19 *2/*2 Poor Metabolizer',
            confidence: 92,
          },
        }),
        terminate: vi.fn().mockResolvedValue(undefined),
      };

      vi.spyOn(service as any, 'createSelfHostedWorker').mockImplementation(
        async (...args: unknown[]) => {
          const onLogger = args[0] as ((status: string, progress: number) => void) | undefined;
          onLogger?.('loading language traineddata', 0.5);
          onLogger?.('recognizing text', 0.6);
          return mockWorker;
        }
      );

      const file = new File(['mock image bytes'], `prescription_label.${ext}`, { type: mime });
      const progressEvents: LocalOcrProgress[] = [];

      const result = await service.recognizeFile(file, {
        onProgress: (p) => progressEvents.push(p),
      });

      expect(result.status).toBe('completed');
      expect(result.mimeType).toBe(mime);
      expect(result.ocrEngine).toBe(LOCAL_OCR_ENGINE_LABEL);
      expect(result.combinedText).toContain('Escitalopram 20 mg');
      expect(result.combinedText).toContain('CYP2C19 *2/*2');
      expect(result.averageConfidence).toBe(92);
      expect(result.totalPagesProcessed).toBe(1);
      expect(result.requiresClinicalVerification).toBe(true);
      expect(result.transmittedExternally).toBe(false);
      expect(result.warnings).toEqual([]);
      expect(progressEvents.length).toBeGreaterThanOrEqual(3);
      expect(progressEvents[progressEvents.length - 1].overallPercent).toBe(100);
      expect(progressEvents[progressEvents.length - 1].stage).toBe('completed');
      expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
      expect(service.isRunning()).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    }
  );

  it('adds a low-confidence verification warning when image OCR confidence is below threshold', async () => {
    const mockWorker: LocalOcrWorkerLike = {
      recognize: vi.fn().mockResolvedValue({
        data: { text: 'Warfarin 5mg', confidence: 54 },
      }),
      terminate: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(service as any, 'createSelfHostedWorker').mockResolvedValue(mockWorker);

    const file = new File(['blurry scan'], 'blurry_rx.jpg', { type: 'image/jpeg' });
    const result = await service.recognizeImageFile(file);

    expect(result.status).toBe('completed');
    expect(result.averageConfidence).toBe(54);
    expect(result.pages[0].lowConfidenceWarning).toBe(true);
    expect(result.warnings.some((w) => w.includes('54%'))).toBe(true);
    expect(result.requiresClinicalVerification).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('renders scanned PDF pages locally with PdfExtractorService and runs Tesseract.js page-by-page without network calls', async () => {
    const renderSpy = vi.spyOn(pdfExtractor, 'renderPdfPagesToImages').mockResolvedValue({
      totalPagesInPdf: 18,
      renderedPages: [
        {
          pageNumber: 1,
          width: 1200,
          height: 1600,
          imageBlob: new Blob(['page1'], { type: 'image/png' }),
        },
        {
          pageNumber: 2,
          width: 1200,
          height: 1600,
          imageBlob: new Blob(['page2'], { type: 'image/png' }),
        },
      ],
      truncatedPagesCount: 3,
    });

    const mockWorker: LocalOcrWorkerLike = {
      recognize: vi
        .fn()
        .mockResolvedValueOnce({
          data: { text: 'Medication: Clopidogrel 75 mg daily', confidence: 88 },
        })
        .mockResolvedValueOnce({
          data: { text: 'CYP2C19 *2/*3 Poor Metabolizer', confidence: 84 },
        }),
      terminate: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(service as any, 'createSelfHostedWorker').mockResolvedValue(mockWorker);

    const pdfFile = new File(['%PDF-1.4 scanned'], 'Scanned_Cardiology_Report.pdf', {
      type: 'application/pdf',
    });
    const progressEvents: LocalOcrProgress[] = [];

    const result = await service.recognizeFile(pdfFile, {
      pageNumbers: [1, 2],
      onProgress: (p) => progressEvents.push(p),
    });

    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(mockWorker.recognize).toHaveBeenCalledTimes(2);
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('completed');
    expect(result.totalPagesProcessed).toBe(2);
    expect(result.averageConfidence).toBe(86);
    expect(result.truncatedPagesCount).toBe(3);
    expect(result.combinedText).toContain('Clopidogrel 75 mg');
    expect(result.combinedText).toContain('CYP2C19 *2/*3');
    expect(result.warnings.some((w) => w.includes('3 remaining pages were skipped'))).toBe(true);
    expect(result.requiresClinicalVerification).toBe(true);
    expect(result.transmittedExternally).toBe(false);
    expect(progressEvents.some((p) => p.stage === 'rendering_pdf')).toBe(true);
    expect(progressEvents[progressEvents.length - 1].overallPercent).toBe(100);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('cancels immediately on pre-cancelled token without launching worker', async () => {
    const createWorkerSpy = vi.spyOn(service as any, 'createSelfHostedWorker');
    const token = createCancellationToken();
    token.cancel();

    const file = new File(['png bytes'], 'scan.png', { type: 'image/png' });
    const result = await service.recognizeImageFile(file, { cancellationToken: token });

    expect(result.status).toBe('cancelled');
    expect(result.transmittedExternally).toBe(false);
    expect(createWorkerSpy).not.toHaveBeenCalled();
    expect(service.isRunning()).toBe(false);
  });

  it('terminates the active Web Worker cleanly when cancelActiveJob() is called mid-recognition', async () => {
    let resolveRecognize: ((value: { data: { text: string; confidence: number } }) => void) | null = null;
    const mockWorker: LocalOcrWorkerLike = {
      recognize: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveRecognize = resolve;
          })
      ),
      terminate: vi.fn().mockImplementation(async () => {
        resolveRecognize?.({ data: { text: '', confidence: 0 } });
      }),
    };
    vi.spyOn(service as any, 'createSelfHostedWorker').mockResolvedValue(mockWorker);

    const file = new File(['png bytes'], 'slow_scan.png', { type: 'image/png' });
    const jobPromise = service.recognizeImageFile(file);

    await new Promise((r) => setTimeout(r, 10));
    await service.cancelActiveJob();

    const result = await jobPromise;
    expect(result.status).toBe('cancelled');
    expect(mockWorker.terminate).toHaveBeenCalled();
    expect(service.isRunning()).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('handles empty files, oversized files, unsupported formats, and worker failures gracefully', async () => {
    const emptyFile = new File([], 'empty.png', { type: 'image/png' });
    const emptyRes = await service.recognizeFile(emptyFile);
    expect(emptyRes.status).toBe('failed');
    expect(emptyRes.errorMessage).toContain('empty');

    const hugeFile = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(hugeFile, 'size', { value: 25 * 1024 * 1024 });
    const hugeRes = await service.recognizeFile(hugeFile);
    expect(hugeRes.status).toBe('failed');
    expect(hugeRes.errorMessage).toContain('20 MB');

    const unsupportedFile = new File(['data'], 'archive.zip', { type: 'application/zip' });
    const unsupportedRes = await service.recognizeFile(unsupportedFile);
    expect(unsupportedRes.status).toBe('failed');
    expect(unsupportedRes.errorMessage).toContain('Unsupported file format');

    vi.spyOn(service as any, 'createSelfHostedWorker').mockRejectedValueOnce(
      new Error('WASM initialization failed')
    );
    const validPng = new File(['png'], 'valid.png', { type: 'image/png' });
    const errRes = await service.recognizeImageFile(validPng);
    expect(errRes.status).toBe('failed');
    expect(errRes.errorMessage).toContain('WASM initialization failed');
    expect(errRes.transmittedExternally).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps external cloud OCR blocked by default in PdfExtractorService', async () => {
    const scannedPdf = new File(['%PDF'], 'private_patient.pdf', { type: 'application/pdf' });
    await expect(pdfExtractor.runOcrOnDocument(scannedPdf, 'application/pdf')).rejects.toThrow(
      /External cloud OCR is disabled/i
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
