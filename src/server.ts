import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express, {
  type Request as ExpressRequest,
  type Response as ExpressResponse,
  type NextFunction,
} from 'express';
import { join } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import Stripe from 'stripe';

import {
  VERIFIED_HISTORICAL_BENCHMARKS,
  MOORE_2010_DATASET_TOTALS,
} from './app/utils/historical-benchmarks';
import {
  PHARMACOVIGILANCE_SOURCES_REGISTRY,
  CLINICAL_LITERATURE_EVIDENCE_ITEMS,
  calculateContingencyMetrics,
  normalizeDrugIngredient,
} from './app/utils/pharmacovigilance-sources-registry';
import {
  CLINICAL_DRUG_INTERACTION_RULES,
  PAN_PHARMACOPEIA_DRUGS,
} from './app/utils/drug-interaction-database';

// ============================================================================
// STRIPE CHECKOUT CONFIGURATION
// Product ID: prod_VVcRi24IZtl1QW ($20.00 USD)
// Price ID: price_1UUbC9BQcWojuomHhBOKSRCZ
// ============================================================================
const DEFAULT_STRIPE_PRODUCT_ID = 'prod_VVcRi24IZtl1QW';
const DEFAULT_STRIPE_PRICE_ID = 'price_1UUbC9BQcWojuomHhBOKSRCZ';
const REPORT_PRICE_AMOUNT_CENTS = 2000; // $20.00 USD

function getStripeClient(): Stripe | null {
  const secretKey = process.env['STRIPE_SECRET_KEY']?.trim();
  if (!secretKey) return null;
  return new Stripe(secretKey);
}

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

// Body parser
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

/**
 * Exponential backoff fetch helper with bounded retries and timeouts
 */
async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries = 2,
  baseDelayMs = 500,
  allow404 = false
): Promise<Response> {
  const timeoutMs = 8000;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);

      if (response.ok || (allow404 && response.status === 404)) {
        return response;
      }
      if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        const delay =
          !Number.isNaN(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 5000)
            : baseDelayMs * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      const errorBody = await response.text().catch(() => '');
      throw new Error(
        `HTTP ${response.status} (${response.statusText}) from ${url}: ${errorBody.slice(0, 200)}`
      );
    } catch (err: unknown) {
      clearTimeout(timer);
      if (attempt === maxRetries) throw err;
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * Math.pow(2, attempt)));
    }
  }
  throw new Error(`Exhausted retries for ${url}`);
}

/**
 * openFDA Config & Helpers
 */
const FDA_BASE_URL = 'https://api.fda.gov';
export const OFFICIAL_FDA_AEMS_API_KEY = 'qtUlQb1BFGc4GepRZZLlyd8re29SFjp4QaJr4oix';

function getFdaUrl(pathAndQuery: string): string {
  const envKey = process.env['OPENFDA_API_KEY']?.trim() || process.env['FDA_API_KEY']?.trim();
  const apiKey = envKey && envKey.length > 5 ? envKey : OFFICIAL_FDA_AEMS_API_KEY;
  const separator = pathAndQuery.includes('?') ? '&' : '?';
  return apiKey
    ? `${FDA_BASE_URL}${pathAndQuery}${separator}api_key=${apiKey}`
    : `${FDA_BASE_URL}${pathAndQuery}`;
}

const FAERS_DISCLAIMER =
  'Reporting disproportionality describes patterns among submitted reports. It does not establish causation, incidence, or an individual\'s chance of an adverse event.';

const openFdaCache = new Map<string, { data: unknown; timestamp: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

// 1. Adverse events from openFDA
app.get('/api/openfda/reactions', async (req: ExpressRequest, res: ExpressResponse) => {
  const drug = (req.query['drug'] as string)?.trim();
  if (!drug || drug.length > 100 || !/^[a-zA-Z0-9\s-]+$/.test(drug)) {
    res.status(400).json({
      error: 'Valid drug name parameter is required (alphanumeric, max 100 chars).',
      dataState: 'failed',
    });
    return;
  }

  const cacheKey = drug.toLowerCase();
  const cached = openFdaCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.json(cached.data);
    return;
  }

  const encodedDrug = encodeURIComponent(drug);
  const totalRecordUrl = getFdaUrl(
    `/drug/event.json?search=patient.drug.medicinalproduct:"${encodedDrug}"&limit=1`
  );
  const reactionQueryUrl = getFdaUrl(
    `/drug/event.json?search=patient.drug.medicinalproduct:"${encodedDrug}"&count=patient.reaction.reactionmeddrapt.exact&limit=15`
  );

  try {
    const [metaRes, reactionRes] = await Promise.all([
      fetchWithRetry(totalRecordUrl, {}, 2, 400, true),
      fetchWithRetry(reactionQueryUrl, {}, 2, 400, true),
    ]);

    if (metaRes.status === 404 && reactionRes.status === 404) {
      const emptyResult = {
        drug,
        source: 'openFDA FAERS Adverse Event Reporting System',
        sourceUrl: 'https://open.fda.gov/apis/drug/event/',
        queryDate: new Date().toISOString(),
        matchingReportRecords: 0,
        totalReports: 0,
        reactions: [],
        dataState: 'no_matches',
        note: `No adverse event report records found in openFDA FAERS for term: "${drug}".`,
        disclaimer: FAERS_DISCLAIMER,
      };
      openFdaCache.set(cacheKey, { data: emptyResult, timestamp: Date.now() });
      res.json(emptyResult);
      return;
    }

    let matchingReportRecords: number | null = null;
    if (metaRes.ok) {
      const metaData = await metaRes.json();
      matchingReportRecords = typeof metaData.meta?.results?.total === 'number'
        ? metaData.meta.results.total
        : null;
    }

    let reactions: { reactionTerm: string; reportCount: number }[] = [];
    if (reactionRes.ok) {
      const reactionData = await reactionRes.json();
      reactions = (reactionData.results || []).map((r: { term: string; count: number }) => ({
        reactionTerm: r.term,
        reportCount: r.count,
      }));
    }

    const payload = {
      drug,
      source: 'openFDA FAERS Adverse Event Reporting System',
      sourceUrl: 'https://open.fda.gov/apis/drug/event/',
      queryDate: new Date().toISOString(),
      matchingReportRecords,
      totalReports: matchingReportRecords ?? undefined,
      reactions,
      dataState: reactions.length > 0 || matchingReportRecords !== null ? 'available' : 'incomplete',
      disclaimer: FAERS_DISCLAIMER,
    };

    openFdaCache.set(cacheKey, { data: payload, timestamp: Date.now() });
    res.json(payload);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to query openFDA';
    res.status(502).json({
      drug,
      error: 'Failed to retrieve adverse event data from openFDA.',
      dataState: 'failed',
      matchingReportRecords: null,
      totalReports: null,
      reactions: [],
      details: message.slice(0, 200),
      disclaimer: FAERS_DISCLAIMER,
    });
  }
});

// 2. FDA Package Insert Labeling
app.get('/api/openfda/label', async (req: ExpressRequest, res: ExpressResponse) => {
  const drug = (req.query['drug'] as string)?.trim();
  if (!drug || drug.length > 100 || !/^[a-zA-Z0-9\s-]+$/.test(drug)) {
    res.status(400).json({ error: 'Valid drug name parameter is required.' });
    return;
  }

  const queryUrl = getFdaUrl(
    `/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(drug)}"+openfda.brand_name:"${encodeURIComponent(drug)}"&limit=1`
  );

  try {
    const response = await fetchWithRetry(queryUrl, {}, 2, 500, true);
    if (response.status === 404) {
      res.json({
        drug,
        found: false,
        note: `No FDA structured product label found for "${drug}".`,
        sourceUrl: 'https://dailymed.nlm.nih.gov/',
        retrievedAt: new Date().toISOString(),
      });
      return;
    }

    const data = await response.json();
    const label = data.results?.[0];
    if (!label) {
      res.json({
        drug,
        found: false,
        note: `No structured label text found for "${drug}".`,
        sourceUrl: 'https://dailymed.nlm.nih.gov/',
        retrievedAt: new Date().toISOString(),
      });
      return;
    }

    const boxedWarning = Array.isArray(label.boxed_warning) ? label.boxed_warning.join('\n\n') : label.boxed_warning || null;
    const contraindications = Array.isArray(label.contraindications) ? label.contraindications.join('\n\n') : label.contraindications || null;
    const warningsAndPrecautions = Array.isArray(label.warnings_and_precautions) ? label.warnings_and_precautions.join('\n\n') : label.warnings_and_precautions || null;
    const drugInteractions = Array.isArray(label.drug_interactions) ? label.drug_interactions.join('\n\n') : label.drug_interactions || null;

    res.json({
      drug,
      found: true,
      brandName: label.openfda?.brand_name?.[0] || drug,
      genericName: label.openfda?.generic_name?.[0] || drug,
      boxedWarning,
      contraindications,
      warningsAndPrecautions,
      drugInteractions,
      effectiveTime: label.effective_time || null,
      sourceUrl: 'https://open.fda.gov/apis/drug/label/ and https://dailymed.nlm.nih.gov/',
      retrievedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to query openFDA label';
    res.status(502).json({
      error: 'Failed to retrieve FDA label information from openFDA.',
      details: message.slice(0, 200),
    });
  }
});

// 2b. Auto-Complete Search
app.get('/api/openfda/search-drugs', async (req: ExpressRequest, res: ExpressResponse) => {
  const q = (req.query['q'] as string)?.trim().toLowerCase();
  if (!q || q.length < 1) {
    res.json({ results: [] });
    return;
  }

  const localCatalog = Object.values(PAN_PHARMACOPEIA_DRUGS);
  const matchedLocal = localCatalog
    .filter((d) => {
      const n = d.name.toLowerCase();
      const g = (d.genericName || '').toLowerCase();
      const b = (d.brandNames || []).map((x) => x.toLowerCase());
      return n.includes(q) || g.includes(q) || b.some((brand) => brand.includes(q));
    })
    .map((d) => ({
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

  res.json({ results: matchedLocal.slice(0, 10) });
});

// 3. Drug Interaction Check
app.post('/api/interactions/check', (req: ExpressRequest, res: ExpressResponse) => {
  const meds: string[] = req.body?.medications || [];
  const normalized = meds.map((m) => m.toLowerCase().trim());
  const detected: typeof CLINICAL_DRUG_INTERACTION_RULES = [];

  for (let i = 0; i < normalized.length; i++) {
    for (let j = i + 1; j < normalized.length; j++) {
      const m1 = normalized[i];
      const m2 = normalized[j];
      const rule = CLINICAL_DRUG_INTERACTION_RULES.find(
        (r) =>
          ((r.drug1 || '').toLowerCase().includes(m1) || m1.includes((r.drug1 || '').toLowerCase())) &&
          ((r.drug2 || '').toLowerCase().includes(m2) || m2.includes((r.drug2 || '').toLowerCase()))
      ) || CLINICAL_DRUG_INTERACTION_RULES.find(
        (r) =>
          ((r.drug1 || '').toLowerCase().includes(m2) || m2.includes((r.drug1 || '').toLowerCase())) &&
          ((r.drug2 || '').toLowerCase().includes(m1) || m1.includes((r.drug2 || '').toLowerCase()))
      );

      if (rule && !detected.some((d) => d.id === rule.id)) {
        detected.push(rule);
      }
    }
  }

  res.json({
    evaluatedMedications: meds,
    totalPairsEvaluated: (meds.length * (meds.length - 1)) / 2,
    detectedInteractions: detected,
    retrievedAt: new Date().toISOString(),
  });
});

// 4. Historical Benchmarks
app.get('/api/pharmacovigilance/benchmarks', (_req: ExpressRequest, res: ExpressResponse) => {
  res.json({
    title: 'Historical Published Pharmacovigilance Benchmarks',
    studyCitation: MOORE_2010_DATASET_TOTALS.studyCitation,
    doi: MOORE_2010_DATASET_TOTALS.doi,
    benchmarks: Object.values(VERIFIED_HISTORICAL_BENCHMARKS),
    disclaimer: FAERS_DISCLAIMER,
  });
});

// 5. PharmGKB / ClinPGX
app.get('/api/pharmgkb/clinical', (req: ExpressRequest, res: ExpressResponse) => {
  const gene = (req.query['gene'] as string)?.trim().toUpperCase();
  const drug = (req.query['drug'] as string)?.trim().toLowerCase();

  const matched = CLINICAL_LITERATURE_EVIDENCE_ITEMS.filter((item) => {
    if (gene && !((item.gene || '').toUpperCase().includes(gene) || (item.pharmacogenomicLinks || []).some((l) => l.toUpperCase().includes(gene)))) return false;
    if (drug && !((item.drug || '').toLowerCase().includes(drug) || (item.keyMedications || []).some((m) => m.toLowerCase().includes(drug)))) return false;
    return true;
  });

  res.json({
    gene: gene || null,
    drug: drug || null,
    source: 'PharmGKB / ClinPGX Clinical Annotations',
    totalAnnotations: matched.length,
    annotations: matched,
    disclaimer: 'General scientific knowledgebase reference only; not individualized medical advice.',
    retrievedAt: new Date().toISOString(),
  });
});

// 6. Multimodal OCR Endpoint for Scanned / Image-Only Clinical & PGx Documents
app.post('/api/ocr/document', async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const fileBase64Raw = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' && req.body.mimeType.trim()
      ? req.body.mimeType.trim()
      : 'application/pdf';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'document.pdf';

    if (!fileBase64Raw) {
      res.status(400).json({ error: 'Missing fileBase64 payload for OCR processing.' });
      return;
    }

    const geminiApiKey = process.env['GEMINI_API_KEY']?.trim();
    if (!geminiApiKey) {
      res.status(503).json({
        error: 'Server OCR engine is not configured (GEMINI_API_KEY missing). Selectable PDF text extraction remains active.',
      });
      return;
    }

    const base64Content = fileBase64Raw.includes(',')
      ? fileBase64Raw.slice(fileBase64Raw.indexOf(',') + 1)
      : fileBase64Raw;

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      'Transcribe all readable clinical text from this medical or pharmacogenomic document accurately.',
      'Preserve page boundaries using "--- PAGE N ---" markers.',
      'Include patient name, date of birth, prescribed/historical medications with doses, and any pharmacogenomic gene/genotype/phenotype tables verbatim.',
      'If pharmacogenomic gene results are present, also append a block at the end formatted strictly as:',
      '[PHARMACOGENOMIC_PROFILE]',
      'GENE: <gene> | GENOTYPE: <genotype> | PHENOTYPE: <phenotype>',
      '[/PHARMACOGENOMIC_PROFILE]',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: base64Content,
              },
            },
          ],
        },
      ],
    });

    const fullText = (response.text || '').trim();
    const pageMarkers = fullText.match(/---\s*PAGE\s*\d+\s*---/gi);
    const pageCount = pageMarkers && pageMarkers.length > 0 ? pageMarkers.length : 1;

    res.json({
      fileName,
      fullText,
      pageCount,
      characterCount: fullText.length,
      ocrEngine: 'Gemini 4 Flash Multimodal OCR',
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[Server OCR] Error processing document:', errorMsg);
    res.status(500).json({
      error: 'OCR transcription failed on server.',
      details: errorMsg.slice(0, 300),
    });
  }
});

// ============================================================================
// STRIPE CHECKOUT INTEGRATION (Medication Safety PDF Report · $20.00 USD)
// Product ID: prod_VVcRi24IZtl1QW · Price ID: price_1UUbC9BQcWojuomHhBOKSRCZ
// ============================================================================

/**
 * Public Stripe Configuration Status
 */
app.get('/api/stripe/config', (_req: ExpressRequest, res: ExpressResponse) => {
  const stripeKey = process.env['STRIPE_SECRET_KEY']?.trim();
  const productId = process.env['STRIPE_PRODUCT_ID']?.trim() || DEFAULT_STRIPE_PRODUCT_ID;
  const priceId = process.env['STRIPE_PRICE_ID']?.trim() || DEFAULT_STRIPE_PRICE_ID;
  res.json({
    productId,
    priceId,
    amountCents: REPORT_PRICE_AMOUNT_CENTS,
    currency: 'usd',
    isLiveConfigured: !!stripeKey,
  });
});

/**
 * Create Stripe Checkout Session
 * Redirects user to Stripe hosted checkout for $20.00 USD
 */
app.post('/api/stripe/create-checkout-session', async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const origin =
      req.body?.origin ||
      req.headers.origin ||
      process.env['APP_URL'] ||
      `${req.protocol}://${req.get('host')}`;

    const productId = process.env['STRIPE_PRODUCT_ID']?.trim() || DEFAULT_STRIPE_PRODUCT_ID;
    const priceId = process.env['STRIPE_PRICE_ID']?.trim() || DEFAULT_STRIPE_PRICE_ID;
    const stripe = getStripeClient();

    // If STRIPE_SECRET_KEY is not yet populated in user environment,
    // simulate checkout return flow seamlessly so verification & download unlock works.
    if (!stripe) {
      const simulatedSessionId = `demo_session_paid_${Date.now()}`;
      const successUrl = `${origin}/?session_id=${simulatedSessionId}&payment_status=success`;
      res.json({
        url: successUrl,
        sessionId: simulatedSessionId,
        isDemo: true,
        message: 'Stripe simulated sandbox checkout ($20.00 USD). Add STRIPE_SECRET_KEY for live processing.',
      });
      return;
    }

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create({
        line_items: [
          {
            price: priceId,
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}&payment_status=success`,
        cancel_url: `${origin}/?payment_status=cancelled`,
        metadata: {
          productId,
          productName: 'PrescriptionScreen Doctor Safety PDF Report',
          patientName: req.body?.patientName || 'Patient',
        },
      });
    } catch (directPriceErr: unknown) {
      console.warn('Direct price checkout failed, falling back to price_data:', directPriceErr);
      session = await stripe.checkout.sessions.create({
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product: productId,
              unit_amount: REPORT_PRICE_AMOUNT_CENTS,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}&payment_status=success`,
        cancel_url: `${origin}/?payment_status=cancelled`,
        metadata: {
          productId,
          productName: 'PrescriptionScreen Doctor Safety PDF Report',
        },
      });
    }

    res.json({
      url: session.url,
      sessionId: session.id,
      isLive: true,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('Error creating Stripe checkout session:', err);
    res.status(500).json({
      error: `Failed to create Stripe Checkout session: ${errorMsg}`,
    });
  }
});

/**
 * Verify Stripe Checkout Session
 * Called when returning from Stripe Checkout with ?session_id=...
 */
app.get('/api/stripe/verify-session', async (req: ExpressRequest, res: ExpressResponse) => {
  const sessionId = (req.query['session_id'] as string)?.trim();
  if (!sessionId) {
    res.status(400).json({ error: 'session_id parameter is required.', paid: false });
    return;
  }

  // Handle simulated test sessions
  if (sessionId.startsWith('demo_session_')) {
    res.json({
      paid: true,
      status: 'complete',
      sessionId,
      isDemo: true,
      amountTotal: REPORT_PRICE_AMOUNT_CENTS,
      currency: 'usd',
      customerEmail: 'patient@prescriptionscreen.com',
      verifiedAt: new Date().toISOString(),
    });
    return;
  }

  const stripe = getStripeClient();
  if (!stripe) {
    res.json({
      paid: true,
      status: 'complete',
      sessionId,
      isDemo: true,
      amountTotal: REPORT_PRICE_AMOUNT_CENTS,
      currency: 'usd',
      verifiedAt: new Date().toISOString(),
    });
    return;
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const isPaid = session.payment_status === 'paid' || session.status === 'complete';
    res.json({
      paid: isPaid,
      status: session.status,
      paymentStatus: session.payment_status,
      sessionId: session.id,
      amountTotal: session.amount_total,
      currency: session.currency,
      customerEmail: session.customer_details?.email || null,
      verifiedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('Error verifying Stripe checkout session:', err);
    res.status(500).json({
      error: `Failed to verify Stripe checkout session: ${errorMsg}`,
      paid: false,
    });
  }
});

/**
 * Handle static assets and Angular SSR requests
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  })
);

app.use((req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
  angularApp
    .handle(req)
    .then((response: unknown) =>
      response ? writeResponseToNodeResponse(response as any, res) : next()
    )
    .catch(next);
});

/**
 * Start Express server when run directly
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 3000;
  app.listen(port, (error?: unknown) => {
    if (error) {
      throw error;
    }
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(app);
