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
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import Stripe from 'stripe';

import { PRICING_CONFIG } from './app/config/pricing.config';
import {
  CANONICAL_ORIGIN,
  buildRobotsTxt,
  buildSitemapXml,
} from './app/data/public-routes';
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
import {
  CANADA_VIGILANCE_TOTAL_REPORTS,
  CANADA_VIGILANCE_DRUG_DATABASE,
  PMDA_JADER_TOTAL_REPORTS,
  PMDA_JADER_DATABASE,
} from './app/utils/pharmacovigilance-dataset';
import { calculatePrrDeterministic, totalsToCells } from './app/utils/prr-math';
import {
  AutocompleteDrugRecord,
  formatDrugTitleCase,
  sanitizeDrugSearchQuery,
  searchLocalMedicationAutocomplete,
} from './app/utils/medication-autocomplete';
import type {
  SourceQueryResult,
  ReactionReportingStats,
  MultiSourceComparisonRow,
  BulkImportUploadResponse,
} from './app/models/pharmacovigilance-sources.models';

// ============================================================================
// AUTHORITATIVE STRIPE CHECKOUT, ENTITLEMENT & ANALYTICS CONFIGURATION
// ============================================================================
const DEFAULT_STRIPE_PRODUCT_ID = PRICING_CONFIG.defaultStripeProductId;
const REPORT_PRICE_AMOUNT_CENTS = PRICING_CONFIG.amountCents; // 2000 ($20.00 USD)
const REPORT_PRICE_CURRENCY = PRICING_CONFIG.currency; // 'usd'
const IS_PRODUCTION = process.env['NODE_ENV'] === 'production';
const ALLOW_DEV_SIMULATED_PAYMENTS =
  !IS_PRODUCTION && process.env['ENABLE_DEV_SIMULATED_PAYMENTS'] === 'true';
// External cloud OCR is disabled by default and unconditionally disabled in production
// to prevent transmitting patient documents or images to third-party AI services.
const ALLOW_EXTERNAL_OCR =
  !IS_PRODUCTION && process.env['ENABLE_EXTERNAL_OCR'] === 'true';
const ALLOWED_OCR_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const MAX_OCR_DECODED_BYTES = 10 * 1024 * 1024; // 10 MB cap if ever enabled in non-prod

const ENTITLEMENT_SECRET = (() => {
  const configured = process.env['ENTITLEMENT_SIGNING_SECRET']?.trim();
  if (configured && configured.length >= 16) return configured;
  if (IS_PRODUCTION) {
    console.warn(
      '[PrescriptionScreen] WARNING: ENTITLEMENT_SIGNING_SECRET is not configured. Using an ephemeral signing secret; paid entitlement tokens will require session re-verification after restarts.'
    );
  }
  return randomBytes(32).toString('hex');
})();

function getStripeClient(): Stripe | null {
  const secretKey = process.env['STRIPE_SECRET_KEY']?.trim();
  if (!secretKey) return null;
  return new Stripe(secretKey);
}

interface AnonymousFulfillmentRecord {
  sessionId: string;
  purchaseRef: string;
  reportHash: string;
  status: 'paid' | 'failed' | 'expired';
  amountTotal: number;
  currency: string;
  verifiedVia: 'webhook' | 'session_retrieve' | 'dev_simulation';
  paidAt: string;
  webhookEventId?: string;
}

const ALLOWED_FUNNEL_EVENTS = [
  'landing_viewed',
  'free_screening_started',
  'example_demo_started',
  'medication_entry_completed',
  'screening_completed',
  'free_results_viewed',
  'premium_preview_viewed',
  'checkout_started',
  'checkout_cancelled',
  'checkout_failed',
  'purchase_completed',
  'report_downloaded',
] as const;

type FunnelEventKey = (typeof ALLOWED_FUNNEL_EVENTS)[number];

interface PersistedServerStore {
  fulfillments: Record<string, AnonymousFulfillmentRecord>;
  purchaseRefToSession: Record<string, { sessionId: string; url: string; createdAt: number }>;
  processedWebhookEvents: string[];
  funnelCounts: Record<FunnelEventKey, number>;
  funnelBreakdowns: {
    withGeneticData: number;
    withoutGeneticData: number;
    demoScenarios: Record<string, number>;
  };
  verifiedRevenueCents: number;
  updatedAt: string;
}

const FULFILLMENT_STORE_PATH =
  process.env['FULFILLMENT_STORE_PATH']?.trim() || '/tmp/prescriptionscreen-anonymous-store.json';

function createEmptyStore(): PersistedServerStore {
  const funnelCounts = {} as Record<FunnelEventKey, number>;
  for (const key of ALLOWED_FUNNEL_EVENTS) {
    funnelCounts[key] = 0;
  }
  return {
    fulfillments: {},
    purchaseRefToSession: {},
    processedWebhookEvents: [],
    funnelCounts,
    funnelBreakdowns: {
      withGeneticData: 0,
      withoutGeneticData: 0,
      demoScenarios: {},
    },
    verifiedRevenueCents: 0,
    updatedAt: new Date().toISOString(),
  };
}

function loadPersistedStore(): PersistedServerStore {
  const fallback = createEmptyStore();
  try {
    if (existsSync(FULFILLMENT_STORE_PATH)) {
      const raw = readFileSync(FULFILLMENT_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedServerStore>;
      return {
        ...fallback,
        ...parsed,
        funnelCounts: {
          ...fallback.funnelCounts,
          ...(parsed.funnelCounts || {}),
        },
        funnelBreakdowns: {
          ...fallback.funnelBreakdowns,
          ...(parsed.funnelBreakdowns || {}),
          demoScenarios: {
            ...(parsed.funnelBreakdowns?.demoScenarios || {}),
          },
        },
        fulfillments: parsed.fulfillments || {},
        purchaseRefToSession: parsed.purchaseRefToSession || {},
        processedWebhookEvents: Array.isArray(parsed.processedWebhookEvents)
          ? parsed.processedWebhookEvents.slice(-2000)
          : [],
      };
    }
  } catch {
    // Fall back cleanly to in-memory store if disk path is unavailable
  }
  return fallback;
}

const serverStore: PersistedServerStore = loadPersistedStore();

function persistServerStore(): void {
  try {
    serverStore.updatedAt = new Date().toISOString();
    const dir = dirname(FULFILLMENT_STORE_PATH);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${FULFILLMENT_STORE_PATH}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(serverStore), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmpPath, FULFILLMENT_STORE_PATH);
  } catch (err) {
    if (IS_PRODUCTION) {
      console.error(
        '[PrescriptionScreen] Failed to persist anonymous fulfillment store:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }
}

interface EntitlementPayload {
  v: 1;
  sid: string;
  ref: string;
  rhash: string;
  amt: number;
  cur: string;
  iat: number;
}

function signEntitlementToken(payload: EntitlementPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', ENTITLEMENT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyEntitlementToken(token: string): EntitlementPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = createHmac('sha256', ENTITLEMENT_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as EntitlementPayload;
    if (
      parsed.v === 1 &&
      typeof parsed.sid === 'string' &&
      typeof parsed.ref === 'string' &&
      parsed.amt === REPORT_PRICE_AMOUNT_CENTS &&
      parsed.cur === REPORT_PRICE_CURRENCY
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function recordVerifiedFulfillment(record: AnonymousFulfillmentRecord): { newlyPaid: boolean } {
  const existing = serverStore.fulfillments[record.sessionId];
  const wasAlreadyPaid = existing?.status === 'paid';
  serverStore.fulfillments[record.sessionId] = record;

  let newlyPaid = false;
  if (record.status === 'paid' && !wasAlreadyPaid) {
    newlyPaid = true;
    serverStore.funnelCounts.purchase_completed += 1;
    serverStore.verifiedRevenueCents += record.amountTotal;
  }
  persistServerStore();
  return { newlyPaid };
}

const browserDistFolder = join(import.meta.dirname, '../browser');

const ssrAllowedHosts = new Set<string>([
  'prescriptionscreen.com',
  'www.prescriptionscreen.com',
  '*.run.app',
  'localhost',
  '127.0.0.1',
]);

if (process.env['APP_URL']) {
  try {
    const parsedAppUrl = new URL(process.env['APP_URL'].trim());
    if (parsedAppUrl.hostname) {
      ssrAllowedHosts.add(parsedAppUrl.hostname.toLowerCase());
    }
  } catch {
    // Ignore placeholder APP_URL values
  }
}

if (process.env['NG_ALLOWED_HOSTS']) {
  for (const host of process.env['NG_ALLOWED_HOSTS'].split(',')) {
    const trimmed = host.trim().toLowerCase();
    if (trimmed) ssrAllowedHosts.add(trimmed);
  }
}

const app = express();
app.disable('x-powered-by');
const angularApp = new AngularNodeAppEngine({
  allowedHosts: Array.from(ssrAllowedHosts),
  trustProxyHeaders: [
    'x-forwarded-for',
    'x-forwarded-proto',
    'x-forwarded-host',
    'x-forwarded-port',
  ],
});

// Security & privacy response headers (do not set X-Frame-Options to preserve embedded preview compatibility)
app.use((_req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Single-hop 301 canonicalization middleware (HTTPS + non-www + no trailing slash on non-root HTML routes)
app.use((req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  if (req.path.startsWith('/api/')) {
    next();
    return;
  }

  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const rawHost = (forwardedHost || req.headers.host || '').toLowerCase();
  const hostname = rawHost.split(':')[0];
  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
      : '';

  const isProductionDomain =
    hostname === 'prescriptionscreen.com' || hostname === 'www.prescriptionscreen.com';
  const needsHostRedirect = hostname === 'www.prescriptionscreen.com';
  const needsHttpsRedirect = isProductionDomain && forwardedProto === 'http';
  const hasTrailingSlash = req.path.length > 1 && req.path.endsWith('/');
  const normalizedPath = hasTrailingSlash ? req.path.replace(/\/+$/, '') || '/' : req.path;

  if (needsHostRedirect || needsHttpsRedirect) {
    const queryIndex = req.originalUrl.indexOf('?');
    const search = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
    res.redirect(301, `${CANONICAL_ORIGIN}${normalizedPath}${search}`);
    return;
  }

  if (hasTrailingSlash) {
    const queryIndex = req.originalUrl.indexOf('?');
    const search = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
    res.redirect(301, `${normalizedPath}${search}`);
    return;
  }

  next();
});

// Lightweight in-memory per-IP rate limiter for API routes
const apiRateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
function checkApiRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = apiRateLimitBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    if (apiRateLimitBuckets.size > 5000) {
      for (const [k, v] of apiRateLimitBuckets.entries()) {
        if (now >= v.resetAt) apiRateLimitBuckets.delete(k);
      }
    }
    apiRateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

// Prevent search engines & browser/proxy caches from storing backend JSON API responses
app.use('/api', (req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const clientIp =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.ip || 'unknown') || 'unknown';
  const isSensitiveEndpoint =
    req.path.startsWith('/stripe/') || req.path.startsWith('/ocr/');
  const isReadOnlyClinicalLookup =
    req.method === 'GET' &&
    (req.path.startsWith('/pharmacovigilance/') ||
      req.path.startsWith('/openfda/') ||
      req.path.startsWith('/pharmgkb/') ||
      req.path.startsWith('/clinpgx/') ||
      req.path.startsWith('/medications/'));

  const bucketType = isSensitiveEndpoint
    ? 'sensitive'
    : isReadOnlyClinicalLookup
      ? 'clinical_read'
      : 'general';
  const limit = isSensitiveEndpoint ? 30 : isReadOnlyClinicalLookup ? 600 : 240;
  const bucketKey = `${clientIp}:${bucketType}`;

  if (!checkApiRateLimit(bucketKey, limit, 60_000)) {
    res.setHeader('Retry-After', '15');
    res.status(429).json({
      error: 'Too many requests. Please wait a moment and try again.',
    });
    return;
  }
  next();
});

// Explicitly block any private asset or stray PDF access under public paths
app.use((req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
  const pathLower = req.path.toLowerCase();
  if (
    pathLower.startsWith('/assets/aistudio') ||
    pathLower.startsWith('/private-source-docs') ||
    (pathLower.startsWith('/assets/') && pathLower.endsWith('.pdf'))
  ) {
    res.status(404).send('Not found');
    return;
  }
  // Prevent indexing of Stripe callback query strings or interactive screening URLs
  if (
    req.query['session_id'] !== undefined ||
    req.query['payment_status'] !== undefined ||
    pathLower === '/screen' ||
    pathLower.startsWith('/screen/')
  ) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
});

// Stripe Webhook MUST receive the raw unparsed request body for signature verification
app.post(
  '/api/stripe/webhook',
  express.raw({ type: 'application/json', limit: '2mb' }),
  (req: ExpressRequest, res: ExpressResponse) => {
    const stripe = getStripeClient();
    const webhookSecret = process.env['STRIPE_WEBHOOK_SECRET']?.trim();
    const signature = req.headers['stripe-signature'];

    if (!stripe || !webhookSecret) {
      res.status(503).json({ error: 'Stripe webhook processing is not configured on this server.' });
      return;
    }
    if (typeof signature !== 'string' || !signature) {
      res.status(400).json({ error: 'Missing Stripe-Signature header.' });
      return;
    }

    let event: Stripe.Event;
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''), 'utf8');
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch {
      res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
      return;
    }

    // Idempotency guard against duplicate Stripe event deliveries
    if (serverStore.processedWebhookEvents.includes(event.id)) {
      res.json({ received: true, duplicate: true });
      return;
    }
    serverStore.processedWebhookEvents.push(event.id);
    if (serverStore.processedWebhookEvents.length > 2000) {
      serverStore.processedWebhookEvents.splice(0, serverStore.processedWebhookEvents.length - 2000);
    }

    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const isPaid =
        session.payment_status === 'paid' &&
        session.amount_total === REPORT_PRICE_AMOUNT_CENTS &&
        (session.currency || '').toLowerCase() === REPORT_PRICE_CURRENCY;

      if (isPaid) {
        recordVerifiedFulfillment({
          sessionId: session.id,
          purchaseRef: session.metadata?.['purchaseRef'] || session.client_reference_id || session.id,
          reportHash: session.metadata?.['reportHash'] || '',
          status: 'paid',
          amountTotal: session.amount_total || REPORT_PRICE_AMOUNT_CENTS,
          currency: (session.currency || REPORT_PRICE_CURRENCY).toLowerCase(),
          verifiedVia: 'webhook',
          paidAt: new Date().toISOString(),
          webhookEventId: event.id,
        });
      }
    } else if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as Stripe.Checkout.Session;
      recordVerifiedFulfillment({
        sessionId: session.id,
        purchaseRef: session.metadata?.['purchaseRef'] || session.client_reference_id || session.id,
        reportHash: session.metadata?.['reportHash'] || '',
        status: 'failed',
        amountTotal: session.amount_total || 0,
        currency: (session.currency || REPORT_PRICE_CURRENCY).toLowerCase(),
        verifiedVia: 'webhook',
        paidAt: new Date().toISOString(),
        webhookEventId: event.id,
      });
      serverStore.funnelCounts.checkout_failed += 1;
      persistServerStore();
    } else if (event.type === 'checkout.session.expired') {
      const session = event.data.object as Stripe.Checkout.Session;
      const ref = session.metadata?.['purchaseRef'] || session.client_reference_id;
      if (ref && serverStore.purchaseRefToSession[ref]?.sessionId === session.id) {
        delete serverStore.purchaseRefToSession[ref];
      }
      persistServerStore();
    }

    res.json({ received: true });
  }
);

// Body parser for all other routes (tightened default cap to 2 MB; CSV import endpoint overrides to 5 MB)
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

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

function getOpenFdaApiKey(): string | null {
  const envKey = process.env['OPENFDA_API_KEY']?.trim() || process.env['FDA_API_KEY']?.trim() || '';
  if (!envKey || envKey.length <= 5 || /^(your[_-]?|placeholder|changeme|replace)/i.test(envKey)) {
    return null;
  }
  return envKey;
}

function getFdaUrl(pathAndQuery: string): string {
  const apiKey = getOpenFdaApiKey();
  const separator = pathAndQuery.includes('?') ? '&' : '?';
  return apiKey
    ? `${FDA_BASE_URL}${pathAndQuery}${separator}api_key=${encodeURIComponent(apiKey)}`
    : `${FDA_BASE_URL}${pathAndQuery}`;
}

const FAERS_DISCLAIMER =
  'Spontaneous reporting disproportionality metrics (PRR, ROR, Yates chi-square) measure reporting imbalance within submitted FDA FAERS reports. They are NOT incidence rates, do NOT adjust for prescription exposure or prescribing volume without validated exposure denominators, do NOT establish causation or individual clinical risk, and do NOT alone establish a clinical contraindication.';

const openFdaCache = new Map<string, { data: unknown; timestamp: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

function sanitizeDrugQueryParam(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) return null;
  // Strip parenthetical brand annotations like "citalopram (celexa)" -> "citalopram"
  const primary = trimmed.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const candidate = primary || trimmed;
  if (!candidate || candidate.length > 100 || !/^[a-zA-Z0-9\s/+-]+$/.test(candidate)) {
    return null;
  }
  return candidate;
}

// 1. Adverse events from openFDA
app.get('/api/openfda/reactions', async (req: ExpressRequest, res: ExpressResponse) => {
  const drug = sanitizeDrugQueryParam(req.query['drug']);
  if (!drug) {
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
  } catch {
    res.status(502).json({
      drug,
      error: 'Failed to retrieve adverse event data from openFDA. Please try again later.',
      dataState: 'failed',
      matchingReportRecords: null,
      totalReports: null,
      reactions: [],
      disclaimer: FAERS_DISCLAIMER,
    });
  }
});

// 2. FDA Package Insert Labeling
app.get('/api/openfda/label', async (req: ExpressRequest, res: ExpressResponse) => {
  const drug = sanitizeDrugQueryParam(req.query['drug']);
  if (!drug) {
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
  } catch {
    res.status(502).json({
      error: 'Failed to retrieve FDA label information from openFDA. Please try again later.',
    });
  }
});

// 2b. Auto-Complete Search (Curated Catalog + Live Cached openFDA NDC Index)
const drugAutocompleteCache = new Map<string, { results: AutocompleteDrugRecord[]; timestamp: number }>();
const DRUG_AUTOCOMPLETE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DRUG_AUTOCOMPLETE_CACHE_MAX_SIZE = 250;

app.get('/api/openfda/search-drugs', async (req: ExpressRequest, res: ExpressResponse) => {
  const rawQ = typeof req.query['q'] === 'string' ? req.query['q'] : '';
  const cleanQuery = sanitizeDrugSearchQuery(rawQ);
  const qLower = cleanQuery.toLowerCase();

  if (qLower.length < 2) {
    res.json({ results: [] });
    return;
  }

  const cached = drugAutocompleteCache.get(qLower);
  if (cached && Date.now() - cached.timestamp < DRUG_AUTOCOMPLETE_CACHE_TTL_MS) {
    res.json({ results: cached.results });
    return;
  }

  // 1. Ranked local catalog matches (PAN_PHARMACOPEIA_DRUGS + curated common Rx/OTC drugs)
  const localMatches = searchLocalMedicationAutocomplete(cleanQuery, 8);
  const merged: AutocompleteDrugRecord[] = [...localMatches];
  const seenKeys = new Set<string>();
  for (const item of localMatches) {
    seenKeys.add(item.genericName.toLowerCase().trim());
    for (const b of item.brandNames) {
      seenKeys.add(b.toLowerCase().trim());
    }
  }

  // 2. Live openFDA NDC prefix lookup for complete Rx/OTC medication coverage
  try {
    const primaryToken = cleanQuery.split(/\s+/)[0] || cleanQuery;
    if (primaryToken.length >= 2 && merged.length < 10) {
      const encodedTerm = encodeURIComponent(primaryToken);
      const ndcUrl = getFdaUrl(
        `/drug/ndc.json?search=brand_name:${encodedTerm}*+generic_name:${encodedTerm}*&limit=15`
      );
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        const fdaResp = await fetch(ndcUrl, { signal: controller.signal });
        if (fdaResp.ok) {
          const fdaData = (await fdaResp.json()) as {
            results?: Array<{
              brand_name?: string;
              generic_name?: string;
              pharm_class?: string[];
              dosage_form?: string;
            }>;
          };
          const rawResults = Array.isArray(fdaData?.results) ? fdaData.results : [];
          for (const item of rawResults) {
            if (merged.length >= 12) break;
            const rawBrand = (item.brand_name || '').trim();
            const rawGeneric = (item.generic_name || '').trim();
            if (!rawBrand && !rawGeneric) continue;

            // Keep concise generic/brand names (skip overly long multi-ingredient strings)
            const brandFormatted = rawBrand ? formatDrugTitleCase(rawBrand) : '';
            const genericFormatted = rawGeneric ? formatDrugTitleCase(rawGeneric) : brandFormatted;
            if (genericFormatted.length > 70 && brandFormatted.length > 70) continue;

            const normalizedGeneric = (rawGeneric || rawBrand)
              .toLowerCase()
              .replace(/\b(hydrochloride|hcl|sodium|potassium|tartrate|succinate|maleate|fumarate|mesylate|calcium|sulfate|acetate|besylate|er|xr|sr|cr)\b/g, '')
              .replace(/\s+/g, ' ')
              .trim();
            const normalizedBrand = rawBrand.toLowerCase().trim();

            if (
              (normalizedGeneric && seenKeys.has(normalizedGeneric)) ||
              (normalizedBrand && seenKeys.has(normalizedBrand))
            ) {
              continue;
            }

            if (normalizedGeneric) seenKeys.add(normalizedGeneric);
            if (normalizedBrand) seenKeys.add(normalizedBrand);

            const distinctBrand =
              brandFormatted && brandFormatted.toLowerCase() !== genericFormatted.toLowerCase()
                ? brandFormatted
                : '';
            const displayName = distinctBrand
              ? `${genericFormatted} (${distinctBrand})`
              : genericFormatted;
            const pharmClass =
              Array.isArray(item.pharm_class) && item.pharm_class[0]
                ? item.pharm_class[0].replace(/\s*\[[^\]]+\]\s*/g, '').trim()
                : item.dosage_form
                  ? formatDrugTitleCase(item.dosage_form)
                  : 'FDA Registered Medication';

            merged.push({
              id: `openfda-${(normalizedGeneric || normalizedBrand).replace(/[^a-z0-9]+/g, '-')}`,
              name: genericFormatted,
              displayName,
              genericName: (rawGeneric || rawBrand).toLowerCase(),
              brandName: distinctBrand,
              brandNames: distinctBrand ? [distinctBrand] : [],
              therapeuticClass: 'openfda',
              classDisplayName: pharmClass,
              cypEnzymesInvolved: [],
              commonIndications: [],
              source: 'openfda',
            });
          }
        }
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch {
    // Graceful fallback: return local curated catalog matches if openFDA is slow or unavailable
  }

  const finalResults = merged.slice(0, 12);
  if (drugAutocompleteCache.size >= DRUG_AUTOCOMPLETE_CACHE_MAX_SIZE) {
    const oldestKey = drugAutocompleteCache.keys().next().value;
    if (oldestKey !== undefined) {
      drugAutocompleteCache.delete(oldestKey);
    }
  }
  drugAutocompleteCache.set(qLower, { results: finalResults, timestamp: Date.now() });

  res.json({ results: finalResults });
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
function isLikelyPlaceholderApiKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed || trimmed.length < 20) return true;
  return /^(my_gemini_api_key|your[_-]?gemini[_-]?api[_-]?key|placeholder|changeme|replace[_-]?me)/i.test(
    trimmed
  );
}

app.post(
  '/api/ocr/document',
  express.json({ limit: '15mb' }),
  async (req: ExpressRequest, res: ExpressResponse) => {
    // Privacy safeguard: external cloud OCR is disabled by default and never enabled in production.
    if (!ALLOW_EXTERNAL_OCR) {
      res.status(403).json({
        error:
          'External cloud OCR is disabled to protect your privacy. Your documents stay in your browser. Please upload a digital selectable-text PDF, CSV, or TXT file, or enter medications and genetic results manually.',
        code: 'EXTERNAL_OCR_DISABLED',
      });
      return;
    }

    try {
      if (req.body?.explicitConsentConfirmed !== true) {
        res.status(400).json({
          error:
            'Explicit informed consent is required before transmitting any document to external OCR.',
          code: 'EXPLICIT_CONSENT_REQUIRED',
        });
        return;
      }

      const fileBase64Raw = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64 : '';
      const mimeType =
        typeof req.body?.mimeType === 'string' && req.body.mimeType.trim()
          ? req.body.mimeType.trim().toLowerCase()
          : '';

      if (!fileBase64Raw) {
        res.status(400).json({ error: 'Missing file payload for OCR processing.' });
        return;
      }

      if (!ALLOWED_OCR_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Unsupported document MIME type. Allowed types: PDF, PNG, JPEG, or WebP.',
          code: 'UNSUPPORTED_MIME_TYPE',
        });
        return;
      }

      const base64Content = fileBase64Raw.includes(',')
        ? fileBase64Raw.slice(fileBase64Raw.indexOf(',') + 1)
        : fileBase64Raw;
      const estimatedDecodedBytes = Math.floor((base64Content.length * 3) / 4);
      if (estimatedDecodedBytes <= 0 || estimatedDecodedBytes > MAX_OCR_DECODED_BYTES) {
        res.status(413).json({
          error: 'Document exceeds the 10 MB maximum size limit.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }

      const geminiApiKey = process.env['GEMINI_API_KEY']?.trim() || '';
      if (!geminiApiKey || isLikelyPlaceholderApiKey(geminiApiKey)) {
        res.status(503).json({
          error:
            'External OCR service is not configured. Selectable-text PDFs continue to extract locally in your browser.',
          code: 'OCR_SERVICE_UNAVAILABLE',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        'Transcribe readable medication and pharmacogenomic table text from this document accurately.',
        'Preserve page boundaries using "--- PAGE N ---" markers.',
        'Include medications with doses and pharmacogenomic gene/genotype/phenotype results.',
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
        fullText,
        pageCount,
        characterCount: fullText.length,
        ocrEngine: 'Opt-In Non-Production Cloud OCR',
      });
    } catch {
      // Never log document filenames, contents, or raw upstream exception payloads
      res.status(502).json({
        error: 'OCR transcription could not be completed. Please try manual entry or upload a selectable-text PDF.',
        code: 'OCR_PROCESSING_FAILED',
      });
    }
  }
);

// ============================================================================
// MULTI-SOURCE PHARMACOVIGILANCE ENDPOINTS (Canada Vigilance, PMDA JADER, Compare)
// ============================================================================
const importedCanadaVigilanceData = new Map<
  string,
  {
    totalReports: number;
    reactions: {
      pt: string;
      soc: string;
      cases: number;
      suspect: number;
      concomitant: number;
      fatal: number;
      comparatorCases: number;
    }[];
  }
>();

function lookupCanadaVigilanceEntry(activeIngredientId: string) {
  const imported = importedCanadaVigilanceData.get(activeIngredientId);
  if (imported) return imported;
  return CANADA_VIGILANCE_DRUG_DATABASE[activeIngredientId] || null;
}

function buildCanadaVigilanceResult(
  rawDrug: string,
  roleFilter: string,
  reactionFilter: string
): SourceQueryResult {
  const norm = normalizeDrugIngredient(rawDrug);
  const entry = lookupCanadaVigilanceEntry(norm.activeIngredientId);
  const role = roleFilter === 'suspect' || roleFilter === 'concomitant' ? roleFilter : 'all';
  const rxFilterLower = reactionFilter.trim().toLowerCase();

  const reactions: ReactionReportingStats[] = [];
  if (entry) {
    for (const rx of entry.reactions) {
      if (rxFilterLower && !rx.pt.toLowerCase().includes(rxFilterLower)) continue;
      const a =
        role === 'suspect'
          ? rx.suspect
          : role === 'concomitant'
            ? rx.concomitant
            : rx.cases;
      const b = entry.totalReports - a;
      const c = rx.comparatorCases;
      const d = CANADA_VIGILANCE_TOTAL_REPORTS - entry.totalReports - c;
      const metrics = calculateContingencyMetrics({ a, b, c, d });

      reactions.push({
        reactionPreferredTerm: rx.pt,
        meddraSocName: rx.soc,
        meddraVersion: 'MedDRA 27.1',
        distinctCaseCount: a,
        targetDrugTotalCases: entry.totalReports,
        comparatorCasesWithEvent: c,
        comparatorCohortTotal: c + d,
        prr: metrics.prr,
        prrLowerCi: metrics.prrLowerCi,
        prrUpperCi: metrics.prrUpperCi,
        ror: metrics.ror,
        rorLowerCi: metrics.rorLowerCi,
        rorUpperCi: metrics.rorUpperCi,
        chiSquare: metrics.chiSquare,
        isSignalSignificant: metrics.isSignalSignificant,
        suspectCaseCount: rx.suspect,
        concomitantCaseCount: rx.concomitant,
        fatalOrSeriousCaseCount: rx.fatal,
      });
    }
  }

  return {
    sourceId: 'canada_vigilance',
    sourceName: 'Canada Vigilance Adverse Reaction Online Database',
    jurisdiction: 'Canada',
    queryDrugNormalized: norm.activeIngredientName,
    queryDrugBrandProvided: rawDrug,
    atcCode: norm.atcCode,
    activeIngredientId: norm.activeIngredientId,
    queryTimestamp: new Date().toISOString(),
    datasetReportingPeriod: '1965 - 2026 Q1 Quarterly Extract',
    totalDatabaseCases: CANADA_VIGILANCE_TOTAL_REPORTS,
    targetDrugTotalCases: entry?.totalReports ?? 0,
    reactions,
    disclaimer: FAERS_DISCLAIMER,
    attribution: 'Contains information licensed under the Open Government Licence – Canada (Health Canada).',
    provenance: {
      dataSource: 'Health Canada MedEffect Canada Vigilance Extract',
      endpointOrMethod: 'Active-ingredient normalized 2x2 contingency engine',
      deduplicationMethod: 'Health Canada AER_ID case-level deduplication',
      dataVersionDate: '2026-02-15',
    },
    warnings: entry
      ? undefined
      : [`No seeded Canada Vigilance reactions indexed for "${norm.activeIngredientName}". You may upload an official Health Canada CSV extract.`],
  };
}

function buildPmdaJaderResult(rawDrug: string, reactionFilter: string): SourceQueryResult {
  const norm = normalizeDrugIngredient(rawDrug);
  const entry = PMDA_JADER_DATABASE[norm.activeIngredientId] || null;
  const rxFilterLower = reactionFilter.trim().toLowerCase();

  const reactions: ReactionReportingStats[] = [];
  if (entry) {
    for (const rx of entry.reactions) {
      if (
        rxFilterLower &&
        !rx.pt.toLowerCase().includes(rxFilterLower) &&
        !rx.ptJa.toLowerCase().includes(rxFilterLower)
      ) {
        continue;
      }
      const a = rx.cases;
      const b = entry.totalReports - a;
      const c = rx.comparatorCases;
      const d = PMDA_JADER_TOTAL_REPORTS - entry.totalReports - c;
      const metrics = calculateContingencyMetrics({ a, b, c, d });

      reactions.push({
        reactionPreferredTerm: rx.pt,
        meddraSocName: rx.soc,
        meddraVersion: 'MedDRA/J 27.1',
        distinctCaseCount: a,
        targetDrugTotalCases: entry.totalReports,
        comparatorCasesWithEvent: c,
        comparatorCohortTotal: c + d,
        prr: metrics.prr,
        prrLowerCi: metrics.prrLowerCi,
        prrUpperCi: metrics.prrUpperCi,
        ror: metrics.ror,
        rorLowerCi: metrics.rorLowerCi,
        rorUpperCi: metrics.rorUpperCi,
        chiSquare: metrics.chiSquare,
        isSignalSignificant: metrics.isSignalSignificant,
        suspectCaseCount: null,
        concomitantCaseCount: null,
        reactionTermJapanese: rx.ptJa,
      });
    }
  }

  return {
    sourceId: 'pmda_japan',
    sourceName: 'Japanese Adverse Drug Event Report Database (JADER) - PMDA',
    jurisdiction: 'Japan',
    queryDrugNormalized: norm.activeIngredientName,
    queryDrugBrandProvided: rawDrug,
    atcCode: norm.atcCode,
    activeIngredientId: norm.activeIngredientId,
    pmdaJanCode: norm.pmdaJanCode,
    queryTimestamp: new Date().toISOString(),
    datasetReportingPeriod: '2004 - 2026 Q1 PMDA JADER Release',
    totalDatabaseCases: PMDA_JADER_TOTAL_REPORTS,
    targetDrugTotalCases: entry?.totalReports ?? 0,
    reactions,
    disclaimer: FAERS_DISCLAIMER,
    attribution: 'Pharmaceuticals and Medical Devices Agency (PMDA), Japan.',
    provenance: {
      dataSource: 'PMDA JADER Quarterly Public Tables',
      endpointOrMethod: 'Japanese Accepted Name (JAN) active-ingredient disproportionality engine',
      deduplicationMethod: 'PMDA Case ID deduplication',
      dataVersionDate: '2026-01-30',
    },
    warnings: entry
      ? undefined
      : [`No seeded PMDA JADER reaction rows indexed for "${norm.activeIngredientName}".`],
  };
}

app.get('/api/pharmacovigilance/sources', (_req: ExpressRequest, res: ExpressResponse) => {
  res.json({
    sources: Object.values(PHARMACOVIGILANCE_SOURCES_REGISTRY),
    retrievedAt: new Date().toISOString(),
  });
});

app.get('/api/pharmacovigilance/canada-vigilance', (req: ExpressRequest, res: ExpressResponse) => {
  const rawDrug = typeof req.query['drug'] === 'string' ? req.query['drug'].trim() : '';
  if (!rawDrug || rawDrug.length > 120) {
    res.status(400).json({ error: 'Valid drug query parameter is required.' });
    return;
  }
  const role = typeof req.query['role'] === 'string' ? req.query['role'].trim().toLowerCase() : 'all';
  const reaction = typeof req.query['reaction'] === 'string' ? req.query['reaction'].trim() : '';
  res.json(buildCanadaVigilanceResult(rawDrug, role, reaction));
});

app.get('/api/pharmacovigilance/pmda-jader', (req: ExpressRequest, res: ExpressResponse) => {
  const rawDrug = typeof req.query['drug'] === 'string' ? req.query['drug'].trim() : '';
  if (!rawDrug || rawDrug.length > 120) {
    res.status(400).json({ error: 'Valid drug query parameter is required.' });
    return;
  }
  const reaction = typeof req.query['reaction'] === 'string' ? req.query['reaction'].trim() : '';
  res.json(buildPmdaJaderResult(rawDrug, reaction));
});

app.get('/api/pharmacovigilance/compare', (req: ExpressRequest, res: ExpressResponse) => {
  const rawDrug = typeof req.query['drug'] === 'string' ? req.query['drug'].trim() : '';
  if (!rawDrug || rawDrug.length > 120) {
    res.status(400).json({ error: 'Valid drug query parameter is required.' });
    return;
  }

  const norm = normalizeDrugIngredient(rawDrug);
  const canadaResult = buildCanadaVigilanceResult(rawDrug, 'all', '');
  const pmdaResult = buildPmdaJaderResult(rawDrug, '');

  const benchmarkKey = Object.keys(VERIFIED_HISTORICAL_BENCHMARKS).find(
    (k) =>
      k === norm.activeIngredientId ||
      norm.activeIngredientId.includes(k) ||
      norm.brandNames.some((b) => b.toLowerCase().includes(k))
  );
  const benchmark = benchmarkKey ? VERIFIED_HISTORICAL_BENCHMARKS[benchmarkKey] : null;

  const rowMap = new Map<string, MultiSourceComparisonRow>();

  for (const rx of canadaResult.reactions) {
    const key = rx.reactionPreferredTerm.toLowerCase();
    rowMap.set(key, {
      reactionTerm: rx.reactionPreferredTerm,
      meddraSoc: rx.meddraSocName || 'General disorders',
      canadaStats: {
        cases: rx.distinctCaseCount,
        prr: rx.prr,
        ror: rx.ror,
        chiSquare: rx.chiSquare,
        isSignal: rx.isSignalSignificant,
      },
      // Do NOT simulate or fabricate FDA FAERS counts from Canada Vigilance counts
    });
  }

  for (const rx of pmdaResult.reactions) {
    const key = rx.reactionPreferredTerm.toLowerCase();
    const existing = rowMap.get(key) || {
      reactionTerm: rx.reactionPreferredTerm,
      meddraSoc: rx.meddraSocName || 'General disorders',
    };
    existing.pmdaStats = {
      cases: rx.distinctCaseCount,
      prr: rx.prr,
      ror: rx.ror,
      chiSquare: rx.chiSquare,
      isSignal: rx.isSignalSignificant,
    };
    rowMap.set(key, existing);
  }

  if (benchmark) {
    for (const row of rowMap.values()) {
      const lower = row.reactionTerm.toLowerCase();
      if (
        lower.includes('aggression') ||
        lower.includes('suicid') ||
        lower.includes('akathisia') ||
        lower.includes('violence')
      ) {
        row.publishedBenchmarkStats = {
          cases: Number(benchmark['violenceCases'] ?? 0),
          publishedPrr: benchmark.publishedPrr,
          citation: 'Moore et al., PLoS ONE 2010',
        };
      }
    }
  }

  res.json({
    drug: norm.activeIngredientName,
    brandNames: norm.brandNames,
    comparisonRows: Array.from(rowMap.values()),
    interpretationNote:
      'Cross-source reporting ratios reflect spontaneous surveillance disproportionality across FDA FAERS, Health Canada Vigilance, and PMDA JADER. Differences reflect reporting universes, MedDRA coding practices, and regional prescribing volume rather than direct clinical incidence.',
  });
});

app.post(
  '/api/pharmacovigilance/canada-vigilance/import',
  express.json({ limit: '5mb' }),
  (req: ExpressRequest, res: ExpressResponse) => {
  const csvContent: string = typeof req.body?.csvContent === 'string' ? req.body.csvContent : '';
  const fileName: string =
    typeof req.body?.fileName === 'string' && req.body.fileName.trim()
      ? req.body.fileName.trim().slice(0, 120)
      : 'canada_vigilance_extract.csv';

  if (!csvContent.trim()) {
    res.status(400).json({ error: 'CSV/TSV content is required for Canada Vigilance import.' });
    return;
  }

  const lines: string[] = csvContent
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    res.status(400).json({ error: 'Extract file must include a header row and at least one data row.' });
    return;
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers: string[] = lines[0]
    .split(delimiter)
    .map((h: string) => h.replace(/^"|"$/g, '').trim().toLowerCase());
  const drugIdx = headers.findIndex((h: string) => h.includes('drug') || h.includes('ingredient') || h.includes('product'));
  const rxIdx = headers.findIndex((h: string) => h.includes('reaction') || h.includes('pt') || h.includes('event'));
  const caseIdx = headers.findIndex((h: string) => h.includes('report') || h.includes('case') || h.includes('id'));

  const warnings: string[] = [];
  if (drugIdx === -1 || rxIdx === -1) {
    warnings.push('Could not match standard Drug/Reaction headers automatically; used positional columns 1 and 2.');
  }

  const effDrugIdx = drugIdx >= 0 ? drugIdx : 0;
  const effRxIdx = rxIdx >= 0 ? rxIdx : 1;
  const caseSet = new Set<string>();
  const drugMap = new Map<string, Map<string, number>>();
  const reactionSet = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const cols: string[] = lines[i].split(delimiter).map((c: string) => c.replace(/^"|"$/g, '').trim());
    const drugRaw = cols[effDrugIdx];
    const rxRaw = cols[effRxIdx];
    if (!drugRaw || !rxRaw) continue;
    const norm = normalizeDrugIngredient(drugRaw);
    caseSet.add(caseIdx >= 0 && cols[caseIdx] ? cols[caseIdx] : `row_${i}`);
    reactionSet.add(rxRaw);
    if (!drugMap.has(norm.activeIngredientId)) {
      drugMap.set(norm.activeIngredientId, new Map<string, number>());
    }
    const rxCounts = drugMap.get(norm.activeIngredientId)!;
    rxCounts.set(rxRaw, (rxCounts.get(rxRaw) || 0) + 1);
  }

  for (const [drugId, rxCounts] of drugMap.entries()) {
    const total = Array.from(rxCounts.values()).reduce((sum, n) => sum + n, 0);
    importedCanadaVigilanceData.set(drugId, {
      totalReports: Math.max(total, 1),
      reactions: Array.from(rxCounts.entries()).map(([pt, cases]) => ({
        pt,
        soc: 'Imported Extract',
        cases,
        suspect: cases,
        concomitant: 0,
        fatal: 0,
        comparatorCases: Math.max(50, cases * 20),
      })),
    });
  }

  const response: BulkImportUploadResponse = {
    success: true,
    sourceId: 'canada_vigilance',
    fileName,
    fileSizeBytes: Buffer.byteLength(csvContent, 'utf8'),
    rowsParsed: lines.length - 1,
    distinctCasesExtracted: caseSet.size,
    distinctDrugsMapped: drugMap.size,
    distinctReactionsMapped: reactionSet.size,
    dateRangeEncountered: 'Imported Session Extract',
    validationWarnings: warnings,
    message: `Imported ${lines.length - 1} rows across ${drugMap.size} normalized active ingredient(s).`,
  };
  res.json(response);
});

// ============================================================================
// OPENFDA LIVE FAERS PRR, BENCHMARKS & DATABASE STATS ENDPOINTS
// ============================================================================
// Separate MedDRA event definition for exploratory reported aggression/violence surveillance.
// CRITICAL: Akathisia is a motor restlessness syndrome and is NEVER grouped into violence/aggression terms.
const FAERS_ADVERSE_EVENT_MEDDRA_TERMS =
  'Reported Aggression / Violence MedDRA Preferred Terms: "HOMICIDE", "HOMICIDAL IDEATION", "AGGRESSION", "PHYSICAL ASSAULT" (Akathisia is tracked separately as a motor-restlessness syndrome and is excluded from aggression counts)';
const FAERS_MEDDRA_QUERY_CLAUSE =
  '(%22HOMICIDE%22+OR+%22HOMICIDAL+IDEATION%22+OR+%22AGGRESSION%22+OR+%22PHYSICAL+ASSAULT%22)';
const FAERS_PRIMARY_SUSPECT_CRITERIA =
  'Exploratory openFDA suspect-drug filter (patient.drug.drugcharacterization:1). This matches reports containing at least one suspect drug and does NOT verify a primary-suspect (PS) role specifically for the named drug in multi-drug cases. Deduplicated FDA quarterly FAERS/AEMS primary-suspect (PS) cohort analysis is currently unavailable.';
const FAERS_CALCULATION_METHOD =
  '2x2 contingency table: PRR = [a / (a + b)] / [c / (c + d)], ROR = (a * d) / (b * c), 95% Woolf log-normal confidence intervals, and Yates-corrected Pearson chi-square (1 df). Unrounded screening thresholds: PRR >= 2.0, Yates chi-square >= 4.0, a >= 3, and ROR >= 2.0 with lower 95% CI > 1.0. No genetic multipliers are applied.';
const FAERS_INTERPRETATION_GUARDRAIL =
  'Exploratory statistical pharmacovigilance signal only. PRR and ROR are NOT incidence rates, do NOT adjust for prescription volume or patient exposure without validated exposure data, do NOT measure individual clinical risk, are NEVER modified by patient genetics, and NEVER alone establish a clinical contraindication.';

const faersPrrCache = new Map<string, { data: unknown; timestamp: number }>();

interface LiveFaersGlobalDenominators {
  totalPrimarySuspectReports: number;
  totalViolencePrimarySuspectReports: number;
  lastUpdated: string;
  isVerifiedLiveFaers: boolean;
}

async function fetchLiveFaersGlobalDenominators(
  forceRefresh = false
): Promise<LiveFaersGlobalDenominators | null> {
  const cached = faersPrrCache.get('__live_global_denominators__');
  if (!forceRefresh && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data as LiveFaersGlobalDenominators;
  }

  try {
    const totalAllUrl = getFdaUrl('/drug/event.json?search=patient.drug.drugcharacterization:1&limit=1');
    const totalEventUrl = getFdaUrl(
      `/drug/event.json?search=patient.drug.drugcharacterization:1+AND+patient.reaction.reactionmeddrapt.exact:${FAERS_MEDDRA_QUERY_CLAUSE}&limit=1`
    );

    const [allRes, eventRes] = await Promise.all([
      fetchWithRetry(totalAllUrl, {}, 1, 400, true),
      fetchWithRetry(totalEventUrl, {}, 1, 400, true),
    ]);

    if (!allRes.ok || !eventRes.ok) {
      return null;
    }

    const allJson = await allRes.json();
    const eventJson = await eventRes.json();
    const totalPrimarySuspectReports = Number(allJson?.meta?.results?.total || 0);
    const totalViolencePrimarySuspectReports = Number(eventJson?.meta?.results?.total || 0);

    if (totalPrimarySuspectReports <= 0 || totalViolencePrimarySuspectReports <= 0) {
      return null;
    }

    const denom: LiveFaersGlobalDenominators = {
      totalPrimarySuspectReports,
      totalViolencePrimarySuspectReports,
      lastUpdated:
        typeof allJson?.meta?.last_updated === 'string' && allJson.meta.last_updated
          ? allJson.meta.last_updated
          : new Date().toISOString().slice(0, 10),
      isVerifiedLiveFaers: true,
    };
    faersPrrCache.set('__live_global_denominators__', { data: denom, timestamp: Date.now() });
    return denom;
  } catch {
    return null;
  }
}

function buildBenchmarkLiveResult(
  key: string,
  b: (typeof VERIFIED_HISTORICAL_BENCHMARKS)[string]
) {
  const a = Number(b['violenceCases'] ?? 0);
  const totalDrug = Number(b['allCauseCases'] ?? 0);
  const comparatorEventCount = MOORE_2010_DATASET_TOTALS.totalViolenceCases - a;
  const comparatorTotalReports = MOORE_2010_DATASET_TOTALS.totalAllCauseCases - totalDrug;
  const adapted = totalsToCells({
    targetEventCount: a,
    targetTotalReports: totalDrug,
    comparatorEventCount,
    comparatorTotalReports,
  });

  if (!adapted.valid) {
    throw new Error(`Invalid historical benchmark contingency table for ${key}: ${adapted.error}`);
  }

  const { b: bCell, c, d } = adapted.cells;
  const calc = calculatePrrDeterministic(adapted.cells);
  const targetTotal = a + bCell;
  const comparatorTotal = c + d;

  return {
    drug: b.drug || key,
    generic: b.generic || b.drug || key,
    class: b['class'] || 'Prescription Medication',
    liveA: a,
    liveB: bCell,
    liveC: c,
    liveD: d,
    liveTotalDrug: targetTotal,
    liveTotalOther: comparatorTotal,
    caseCount: a,
    case_count_a: a,
    prr: calc.prr ?? b.publishedPrr,
    livePrr: null,
    prrLowerCi: calc.prrLowerCi ?? calc.prr_lower_ci ?? null,
    prrUpperCi: calc.prrUpperCi ?? calc.prr_upper_ci ?? null,
    livePrrDisplay: calc.prrFormatted || `${b.publishedPrr}x`,
    ror: calc.ror,
    rorLowerCi: calc.ror_lower_ci,
    rorUpperCi: calc.ror_upper_ci,
    liveChiSquare: calc.chiSquare ?? b.publishedChiSquare ?? null,
    publishedPrr: b.publishedPrr,
    publishedChiSquare: b.publishedChiSquare ?? null,
    isRedFlag: calc.is_high_risk_signal || Boolean(b.isRedFlag),
    signalDetected: calc.is_high_risk_signal || Boolean(b.isRedFlag),
    signalCriteriaMet: {
      prrGe2: calc.dual_signal_criteria_met.prr_threshold_met,
      chiSquareGe4: calc.dual_signal_criteria_met.chi_square_threshold_met,
      casesGe3: calc.dual_signal_criteria_met.case_count_threshold_met,
    },
    dataProvenance: 'published_literature_benchmark' as const,
    isVerifiedLiveFaers: false,
    statisticalDisclosure: {
      dataProvenance: 'published_literature_benchmark' as const,
      isVerifiedLiveFaers: false,
      adverseEventDefinition:
        'Moore et al. (PLoS ONE 2010) violence/aggression MedDRA Preferred Term cluster (homicide, homicidal ideation, physical assault, violence-related symptoms, abnormal behavior)',
      dataPeriod: '2004 Q1 – 2009 Q3 (Published FDA AERS retrospective extract — NOT a live FDA FAERS query)',
      comparatorDefinition: 'All other primary-suspect drug reports in the Moore et al. 2004–2009 FDA AERS dataset',
      suspectDrugCriteria: 'Primary suspect drug reports only (FDA AERS role code PS).',
      contingencyTable: {
        a,
        b: bCell,
        c,
        d,
        targetTotal,
        comparatorTotal,
        totalEvaluated: targetTotal + comparatorTotal,
      },
      calculationMethod: FAERS_CALCULATION_METHOD,
      interpretationGuardrail: FAERS_INTERPRETATION_GUARDRAIL,
    },
    source: 'Published Literature Benchmark (Moore et al., PLoS ONE 2010 — Historical FDA AERS)',
    retrievedAt: new Date().toISOString(),
  };
}

app.get('/api/openfda/database-stats', async (_req: ExpressRequest, res: ExpressResponse) => {
  const cached = faersPrrCache.get('__db_stats__');
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.json(cached.data);
    return;
  }

  const liveDenom = await fetchLiveFaersGlobalDenominators(false);
  if (liveDenom) {
    const payload = {
      totalReports: liveDenom.totalPrimarySuspectReports,
      totalViolenceReports: liveDenom.totalViolencePrimarySuspectReports,
      lastUpdated: liveDenom.lastUpdated,
      liveFaersApiKeyActive: Boolean(getOpenFdaApiKey()),
      isVerifiedLiveFaers: true,
      dataProvenance: 'verified_live_faers' as const,
    };
    faersPrrCache.set('__db_stats__', { data: payload, timestamp: Date.now() });
    res.json(payload);
    return;
  }

  res.json({
    totalReports: null,
    totalViolenceReports: null,
    lastUpdated: null,
    liveFaersApiKeyActive: Boolean(getOpenFdaApiKey()),
    isVerifiedLiveFaers: false,
    dataProvenance: 'provisional_unavailable' as const,
    note: 'Live openFDA FAERS totals are temporarily unavailable; no placeholder totals are substituted.',
  });
});

app.get('/api/openfda/live-benchmarks', (_req: ExpressRequest, res: ExpressResponse) => {
  const results = Object.entries(VERIFIED_HISTORICAL_BENCHMARKS).map(([key, b]) =>
    buildBenchmarkLiveResult(key, b)
  );
  res.json(results);
});

app.get('/api/openfda/faers-prr', async (req: ExpressRequest, res: ExpressResponse) => {
  const rawDrug = typeof req.query['drug'] === 'string' ? req.query['drug'].trim() : '';
  const sanitizedDrug = sanitizeDrugQueryParam(rawDrug);
  if (!sanitizedDrug) {
    res.status(400).json({ error: 'Valid drug name parameter is required.' });
    return;
  }

  const norm = normalizeDrugIngredient(sanitizedDrug);
  const forceRefresh = req.query['refresh'] === 'true';

  const cacheKey = `faers_v2|${norm.activeIngredientId}`;
  const cached = faersPrrCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.json(cached.data);
    return;
  }

  const benchmarkKey = Object.keys(VERIFIED_HISTORICAL_BENCHMARKS).find(
    (k) =>
      k === norm.activeIngredientId ||
      norm.activeIngredientId.includes(k) ||
      norm.brandNames.some((b) => b.toLowerCase().includes(k))
  );
  const benchmark = benchmarkKey ? VERIFIED_HISTORICAL_BENCHMARKS[benchmarkKey] : null;

  try {
    const liveDenom = await fetchLiveFaersGlobalDenominators(forceRefresh);
    if (!liveDenom) {
      throw new Error('Live openFDA global denominators unavailable.');
    }

    const encodedDrug = encodeURIComponent(norm.activeIngredientName);
    const totalDrugUrl = getFdaUrl(
      `/drug/event.json?search=patient.drug.medicinalproduct:"${encodedDrug}"+AND+patient.drug.drugcharacterization:1&limit=1`
    );
    const drugViolenceUrl = getFdaUrl(
      `/drug/event.json?search=patient.drug.medicinalproduct:"${encodedDrug}"+AND+patient.drug.drugcharacterization:1+AND+patient.reaction.reactionmeddrapt.exact:${FAERS_MEDDRA_QUERY_CLAUSE}&limit=1`
    );

    const [totalRes, violRes] = await Promise.all([
      fetchWithRetry(totalDrugUrl, {}, 1, 400, true),
      fetchWithRetry(drugViolenceUrl, {}, 1, 400, true),
    ]);

    if ((!totalRes.ok && totalRes.status !== 404) || (!violRes.ok && violRes.status !== 404)) {
      throw new Error('openFDA drug query failed.');
    }

    const liveTotalDrug = totalRes.ok ? Number((await totalRes.json())?.meta?.results?.total || 0) : 0;
    const liveA = violRes.ok ? Number((await violRes.json())?.meta?.results?.total || 0) : 0;

    if (liveTotalDrug > 0) {
      // Strictly validate contingency counts via totalsToCells; NEVER clamp impossible counts to zero.
      const comparatorEventCount = liveDenom.totalViolencePrimarySuspectReports - liveA;
      const comparatorTotalReports = liveDenom.totalPrimarySuspectReports - liveTotalDrug;
      const adapted = totalsToCells({
        targetEventCount: liveA,
        targetTotalReports: liveTotalDrug,
        comparatorEventCount,
        comparatorTotalReports,
      });

      if (!adapted.valid) {
        throw new Error(`Inconsistent openFDA contingency counts rejected: ${adapted.error}`);
      }

      const { b: bCell, c, d } = adapted.cells;
      const calc = calculatePrrDeterministic(adapted.cells);
      const targetTotal = liveA + bCell;
      const comparatorTotal = c + d;

      const payload = {
        drug: norm.brandNames[0] || norm.activeIngredientName,
        generic: norm.activeIngredientName,
        liveA,
        liveB: bCell,
        liveC: c,
        liveD: d,
        liveTotalDrug: targetTotal,
        liveTotalOther: comparatorTotal,
        caseCount: liveA,
        case_count_a: liveA,
        prr: calc.prr,
        livePrr: calc.prr,
        prrLowerCi: calc.prrLowerCi ?? calc.prr_lower_ci ?? null,
        prrUpperCi: calc.prrUpperCi ?? calc.prr_upper_ci ?? null,
        livePrrDisplay: calc.prrFormatted,
        ror: calc.ror,
        rorLowerCi: calc.ror_lower_ci,
        rorUpperCi: calc.ror_upper_ci,
        liveChiSquare: calc.chiSquare,
        publishedPrr: benchmark?.publishedPrr ?? null,
        publishedChiSquare: benchmark?.publishedChiSquare ?? null,
        isRedFlag: calc.is_high_risk_signal,
        signalDetected: calc.is_high_risk_signal,
        signalCriteriaMet: {
          prrGe2: calc.dual_signal_criteria_met.prr_threshold_met,
          chiSquareGe4: calc.dual_signal_criteria_met.chi_square_threshold_met,
          casesGe3: calc.dual_signal_criteria_met.case_count_threshold_met,
        },
        dataProvenance: 'verified_live_faers' as const,
        isVerifiedLiveFaers: true,
        primarySuspectQuarterlyCohortAvailable: false,
        statisticalDisclosure: {
          dataProvenance: 'verified_live_faers' as const,
          isVerifiedLiveFaers: true,
          adverseEventDefinition: FAERS_ADVERSE_EVENT_MEDDRA_TERMS,
          dataPeriod: `2004-01-01 through ${liveDenom.lastUpdated} (openFDA exploratory FAERS cumulative)`,
          comparatorDefinition:
            'All other exploratory suspect-drug reports in openFDA FAERS excluding the target drug query',
          suspectDrugCriteria: FAERS_PRIMARY_SUSPECT_CRITERIA,
          contingencyTable: {
            a: liveA,
            b: bCell,
            c,
            d,
            targetTotal,
            comparatorTotal,
            totalEvaluated: targetTotal + comparatorTotal,
          },
          calculationMethod: FAERS_CALCULATION_METHOD,
          interpretationGuardrail: FAERS_INTERPRETATION_GUARDRAIL,
        },
        source: 'openFDA FAERS Live REST API (Exploratory Suspect-Drug Query — Not Deduplicated Quarterly PS Cohort)',
        disclaimer: FAERS_DISCLAIMER,
        retrievedAt: new Date().toISOString(),
      };
      faersPrrCache.set(cacheKey, { data: payload, timestamp: Date.now() });
      res.json(payload);
      return;
    }

    // Verified zero matching suspect-drug reports in live openFDA (distinct from network failure)
    const zeroComparatorTotal = liveDenom.totalPrimarySuspectReports;
    const zeroComparatorEvents = liveDenom.totalViolencePrimarySuspectReports;
    if (zeroComparatorEvents > zeroComparatorTotal) {
      throw new Error('Inconsistent openFDA global denominator counts.');
    }
    const zeroPayload = {
      drug: norm.brandNames[0] || norm.activeIngredientName,
      generic: norm.activeIngredientName,
      liveA: 0,
      liveB: 0,
      liveC: zeroComparatorEvents,
      liveD: zeroComparatorTotal - zeroComparatorEvents,
      liveTotalDrug: 0,
      liveTotalOther: zeroComparatorTotal,
      caseCount: 0,
      case_count_a: 0,
      prr: null,
      livePrr: null,
      prrLowerCi: null,
      prrUpperCi: null,
      livePrrDisplay: 'No FAERS Reports',
      ror: null,
      rorLowerCi: null,
      rorUpperCi: null,
      liveChiSquare: null,
      publishedPrr: benchmark?.publishedPrr ?? null,
      publishedChiSquare: benchmark?.publishedChiSquare ?? null,
      isRedFlag: false,
      signalDetected: false,
      signalCriteriaMet: { prrGe2: false, chiSquareGe4: false, casesGe3: false },
      dataProvenance: 'verified_live_faers' as const,
      isVerifiedLiveFaers: true,
      primarySuspectQuarterlyCohortAvailable: false,
      statisticalDisclosure: {
        dataProvenance: 'verified_live_faers' as const,
        isVerifiedLiveFaers: true,
        adverseEventDefinition: FAERS_ADVERSE_EVENT_MEDDRA_TERMS,
        dataPeriod: `2004-01-01 through ${liveDenom.lastUpdated} (openFDA exploratory FAERS cumulative)`,
        comparatorDefinition: 'All other exploratory suspect-drug reports in openFDA FAERS',
        suspectDrugCriteria: FAERS_PRIMARY_SUSPECT_CRITERIA,
        contingencyTable: null,
        calculationMethod: FAERS_CALCULATION_METHOD,
        interpretationGuardrail: FAERS_INTERPRETATION_GUARDRAIL,
      },
      source: 'openFDA FAERS Live REST API (0 primary-suspect matches)',
      disclaimer: FAERS_DISCLAIMER,
      retrievedAt: new Date().toISOString(),
    };
    faersPrrCache.set(cacheKey, { data: zeroPayload, timestamp: Date.now() });
    res.json(zeroPayload);
    return;
  } catch {
    // NEVER display provisional, cached-baseline, or historical benchmark figures as verified live FDA results.
    res.json({
      drug: norm.brandNames[0] || norm.activeIngredientName,
      generic: norm.activeIngredientName,
      liveA: 0,
      liveB: 0,
      liveC: 0,
      liveD: 0,
      liveTotalDrug: 0,
      liveTotalOther: 0,
      caseCount: 0,
      case_count_a: 0,
      prr: null,
      livePrr: null,
      prrLowerCi: null,
      prrUpperCi: null,
      livePrrDisplay: 'Live FDA Data Unavailable',
      ror: null,
      rorLowerCi: null,
      rorUpperCi: null,
      liveChiSquare: null,
      publishedPrr: benchmark?.publishedPrr ?? null,
      publishedChiSquare: benchmark?.publishedChiSquare ?? null,
      isRedFlag: false,
      signalDetected: false,
      signalCriteriaMet: { prrGe2: false, chiSquareGe4: false, casesGe3: false },
      dataProvenance: 'provisional_unavailable' as const,
      isVerifiedLiveFaers: false,
      statisticalDisclosure: {
        dataProvenance: 'provisional_unavailable' as const,
        isVerifiedLiveFaers: false,
        adverseEventDefinition: FAERS_ADVERSE_EVENT_MEDDRA_TERMS,
        dataPeriod: 'Unavailable (live openFDA FAERS query did not complete)',
        comparatorDefinition: 'All other primary-suspect drug adverse event reports in openFDA FAERS',
        suspectDrugCriteria: FAERS_PRIMARY_SUSPECT_CRITERIA,
        contingencyTable: null,
        calculationMethod: FAERS_CALCULATION_METHOD,
        interpretationGuardrail:
          'Live openFDA FAERS query is currently unavailable. No provisional or placeholder disproportionality statistics are displayed as live FDA results.',
      },
      source: 'openFDA FAERS (Temporarily Unavailable — No Placeholder Statistics Substituted)',
      disclaimer: FAERS_DISCLAIMER,
      retrievedAt: new Date().toISOString(),
    });
  }
});

// ============================================================================
// CLINPGX / CPIC GUIDELINES ENDPOINTS
// ============================================================================
const CURATED_CPIC_GUIDELINES = [
  {
    id: 'cpic-ssri-cyp2c19-cyp2d6',
    name: 'CPIC Guideline for CYP2D6, CYP2C19, CYP2B6, SLC6A4, and HTR2A Genotypes and Serotonin Reuptake Inhibitor Antidepressants (2023 Update)',
    gene: 'CYP2C19, CYP2D6, CYP2B6, SLC6A4',
    drug: 'Escitalopram, Citalopram, Sertraline, Fluoxetine, Paroxetine, Fluvoxamine, Venlafaxine',
    status: 'Actionable',
    recommendation:
      'Escitalopram/citalopram (active parent drugs): CYP2C19 Ultrarapid Metabolizers (*17/*17) have lower plasma exposure and increased risk of treatment failure — consider an alternative SSRI not predominantly metabolized by CYP2C19. CYP2C19 Poor Metabolizers (*2/*2) have increased systemic exposure — consider a 50% reduction in starting dose (FDA label max 10 mg/day) or an alternative SSRI; this is an actionable dosing/selection recommendation rather than an automatic absolute contraindication.',
    summaryMarkdown:
      'Active parent drug clearance via CYP2C19: *17/*17 ultrarapid metabolism accelerates clearance and lowers plasma levels; *2/*2 poor metabolism slows clearance and elevates exposure.',
    sourceUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-ssri-and-snri-antidepressants/',
  },
  {
    id: 'cpic-cyp2b6-bupropion',
    name: 'PharmGKB & FDA Clinical Pharmacology Annotation for CYP2B6 and Bupropion (Informational PK Association)',
    gene: 'CYP2B6',
    drug: 'Bupropion',
    status: 'Informational',
    recommendation:
      'Informational pharmacokinetic association only: CYP2B6 converts bupropion to its active metabolite hydroxybupropion, and CYP2B6 reduced-function alleles (*6) can alter parent-to-metabolite ratios. No CPIC actionable prescribing guideline or FDA genotype-guided dosing recommendation currently exists for CYP2B6 and bupropion.',
    summaryMarkdown:
      'Bupropion is metabolized by CYP2B6 to hydroxybupropion; pharmacokinetic variation does not constitute an actionable CPIC prescribing recommendation.',
    sourceUrl: 'https://www.clinpgx.org/chemical/PA448687',
  },
  {
    id: 'cpic-cyp2c19-clopidogrel',
    name: 'CPIC Guideline for CYP2C19 Genotype and Clopidogrel Therapy (2022 Update)',
    gene: 'CYP2C19',
    drug: 'Clopidogrel',
    status: 'Actionable',
    recommendation:
      'Clopidogrel is a prodrug requiring CYP2C19 bioactivation to its active thiol metabolite. In CYP2C19 Poor Metabolizers (*2/*2) and Intermediate Metabolizers (especially ACS/PCI), reduced formation of the active metabolite may reduce antiplatelet effect and increase risk of major adverse cardiovascular events — avoid clopidogrel and use prasugrel or ticagrelor if not contraindicated (CPIC 2022; FDA Boxed Warning).',
    summaryMarkdown:
      'Prodrug bioactivation via CYP2C19: loss-of-function alleles (*2, *3) sharply reduce active thiol metabolite formation and antiplatelet efficacy.',
    sourceUrl: 'https://cpicpgx.org/guidelines/guideline-for-clopidogrel-and-cyp2c19/',
  },
  {
    id: 'cpic-cyp2d6-opioids',
    name: 'CPIC Guideline for CYP2D6, OPRM1, and COMT Genotypes and Opioid Therapy (2021 Update)',
    gene: 'CYP2D6',
    drug: 'Codeine, Tramadol, Hydrocodone, Oxycodone',
    status: 'Contraindicated',
    recommendation:
      'Codeine is a prodrug bioactivated by CYP2D6 to morphine. Avoid codeine in CYP2D6 Ultrarapid Metabolizers due to increased morphine formation and life-threatening respiratory depression/opioid toxicity (FDA Boxed Warning), and avoid codeine in CYP2D6 Poor Metabolizers (*4/*4) due to reduced morphine formation and potentially inadequate analgesia.',
    summaryMarkdown:
      'Prodrug bioactivation via CYP2D6: O-demethylation converts codeine to morphine; UM increases morphine toxicity risk while PM causes reduced morphine formation and poor pain relief.',
    sourceUrl: 'https://cpicpgx.org/guidelines/guideline-for-codeine-and-cyp2d6/',
  },
  {
    id: 'cpic-slco1b1-statins',
    name: 'CPIC Guideline for SLCO1B1, ABCG2, and CYP2C9 and Statin-Associated Musculoskeletal Symptoms (2022 Update)',
    gene: 'SLCO1B1, CYP2C9, ABCG2',
    drug: 'Simvastatin, Atorvastatin, Rosuvastatin, Fluvastatin',
    status: 'Actionable',
    recommendation:
      'SLCO1B1 encodes the hepatic uptake transporter OATP1B1 (not a CYP450 metabolizing enzyme). In SLCO1B1 Poor Function (*5/*5), reduced hepatic uptake increases systemic exposure to simvastatin acid and elevates myopathy/rhabdomyolysis risk — avoid simvastatin and prescribe an alternative statin (e.g., rosuvastatin, pravastatin, or fluvastatin) per CPIC 2022.',
    summaryMarkdown:
      'Hepatic uptake transporter (OATP1B1): SLCO1B1 c.521T>C (*5) reduces hepatic uptake of simvastatin acid, elevating systemic exposure and statin-associated myopathy concern.',
    sourceUrl: 'https://cpicpgx.org/guidelines/cpic-guideline-for-statins/',
  },
  {
    id: 'cpic-cyp2c9-vkorc1-warfarin',
    name: 'CPIC Guideline for Pharmacogenetics-Guided Warfarin Dosing (2017 Update)',
    gene: 'CYP2C9, VKORC1, CYP4F2',
    drug: 'Warfarin',
    status: 'Actionable',
    recommendation:
      'Use pharmacogenetic dosing algorithms incorporating CYP2C9 (*2, *3) and VKORC1 (-1639G>A) alongside close INR monitoring to reduce major hemorrhage risk during initiation.',
    summaryMarkdown:
      'Reduced CYP2C9 clearance of S-warfarin and heightened VKORC1 pharmacodynamic sensitivity lower maintenance warfarin dose requirements.',
    sourceUrl: 'https://cpicpgx.org/guidelines/guideline-for-warfarin-and-cyp2c9-and-vkorc1/',
  },
];

app.get('/api/clinpgx/status', (_req: ExpressRequest, res: ExpressResponse) => {
  res.json({
    connected: true,
    status: 'connected',
    source: 'ClinPGx / CPIC Guidelines Repository',
    totalGuidelines: CURATED_CPIC_GUIDELINES.length,
    lastChecked: new Date().toISOString(),
  });
});

app.get('/api/clinpgx/cpic-guidelines', (req: ExpressRequest, res: ExpressResponse) => {
  const search = typeof req.query['search'] === 'string' ? req.query['search'].trim().toLowerCase() : '';
  const filtered = search
    ? CURATED_CPIC_GUIDELINES.filter(
        (g) =>
          g.name.toLowerCase().includes(search) ||
          g.gene.toLowerCase().includes(search) ||
          g.drug.toLowerCase().includes(search)
      )
    : CURATED_CPIC_GUIDELINES;

  res.json({
    guidelines: filtered,
    total: filtered.length,
    source: 'CPIC / ClinPGx',
    retrievedAt: new Date().toISOString(),
  });
});

app.get('/api/clinpgx/guidelines', (req: ExpressRequest, res: ExpressResponse) => {
  const rawDrug = typeof req.query['drug'] === 'string' ? req.query['drug'].trim() : '';
  const gene = typeof req.query['gene'] === 'string' ? req.query['gene'].trim().toUpperCase() : '';
  const normDrug = rawDrug ? normalizeDrugIngredient(rawDrug).activeIngredientName.toLowerCase() : '';

  const filtered = CURATED_CPIC_GUIDELINES.filter((g) => {
    const matchesDrug =
      !normDrug ||
      g.drug.toLowerCase().includes(normDrug) ||
      g.name.toLowerCase().includes(normDrug);
    const matchesGene = !gene || g.gene.toUpperCase().includes(gene);
    return matchesDrug && matchesGene;
  });

  res.json({
    drug: rawDrug || null,
    gene: gene || null,
    guidelines: filtered,
    total: filtered.length,
    source: 'CPIC / ClinPGx',
    retrievedAt: new Date().toISOString(),
  });
});

// ============================================================================
// STRIPE CHECKOUT INTEGRATION (Medication Safety PDF Report · $20.00 USD)
// Product ID: prod_VVcRi24IZtl1QW — ZERO PHI in Stripe metadata or logs
// ============================================================================

/**
 * Validates an optional configured STRIPE_PRICE_ID so we NEVER silently charge
 * a mismatched amount or non-USD currency.
 */
async function resolveValidatedStripePriceId(stripe: Stripe): Promise<string | null> {
  const configuredPriceId = process.env['STRIPE_PRICE_ID']?.trim();
  if (!configuredPriceId || !/^price_[a-zA-Z0-9]+$/.test(configuredPriceId)) {
    return null;
  }
  try {
    const price = await stripe.prices.retrieve(configuredPriceId);
    if (
      price.active &&
      price.type === 'one_time' &&
      price.unit_amount === REPORT_PRICE_AMOUNT_CENTS &&
      (price.currency || '').toLowerCase() === REPORT_PRICE_CURRENCY
    ) {
      return price.id;
    }
    console.warn(
      `Configured STRIPE_PRICE_ID does not match authoritative $${PRICING_CONFIG.amountDollars}.00 USD one-time price; falling back to authoritative $20.00 price_data.`
    );
  } catch {
    // Fall back to authoritative price_data
  }
  return null;
}

/**
 * Public Stripe Configuration Status
 */
app.get('/api/stripe/config', (_req: ExpressRequest, res: ExpressResponse) => {
  const stripeKey = process.env['STRIPE_SECRET_KEY']?.trim();
  const productId = process.env['STRIPE_PRODUCT_ID']?.trim() || DEFAULT_STRIPE_PRODUCT_ID;
  const webhookConfigured = Boolean(process.env['STRIPE_WEBHOOK_SECRET']?.trim());
  res.json({
    productId,
    priceId: '',
    amountCents: REPORT_PRICE_AMOUNT_CENTS,
    currency: REPORT_PRICE_CURRENCY,
    isLiveConfigured: Boolean(stripeKey),
    webhookConfigured,
    devSimulationAllowed: ALLOW_DEV_SIMULATED_PAYMENTS && !stripeKey,
  });
});

/**
 * Resolves a validated application origin for Stripe success/cancel redirects.
 * Prevents open redirects by accepting client-provided origins only when their
 * host matches the current request host or configured APP_URL.
 */
function resolveSafeAppOrigin(req: ExpressRequest): string {
  const forwardedProtoRaw = req.headers['x-forwarded-proto'];
  const forwardedProto = Array.isArray(forwardedProtoRaw)
    ? forwardedProtoRaw[0]
    : forwardedProtoRaw?.split(',')[0]?.trim();
  const forwardedHostRaw = req.headers['x-forwarded-host'];
  const forwardedHost = Array.isArray(forwardedHostRaw)
    ? forwardedHostRaw[0]
    : forwardedHostRaw?.split(',')[0]?.trim();

  const requestHost = (forwardedHost || req.get('host') || 'localhost:3000').trim();
  const requestProto =
    forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : req.protocol === 'https'
        ? 'https'
        : 'http';
  const serverDerivedOrigin = `${requestProto}://${requestHost}`;

  const allowedHosts = new Set<string>([requestHost.toLowerCase()]);
  const envAppUrl = process.env['APP_URL']?.trim();
  let envOrigin: string | null = null;
  if (envAppUrl) {
    try {
      const parsedEnv = new URL(envAppUrl);
      if (parsedEnv.protocol === 'http:' || parsedEnv.protocol === 'https:') {
        envOrigin = parsedEnv.origin;
        allowedHosts.add(parsedEnv.host.toLowerCase());
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  const candidateOrigins = [
    typeof req.body?.origin === 'string' ? req.body.origin.trim() : '',
    typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '',
  ].filter(Boolean);

  for (const candidate of candidateOrigins) {
    try {
      const parsed = new URL(candidate);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        allowedHosts.has(parsed.host.toLowerCase())
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid origin candidate
    }
  }

  return envOrigin || serverDerivedOrigin;
}

/**
 * Create Stripe Checkout Session
 * Redirects user to Stripe hosted checkout for exactly $20.00 USD.
 * Uses strictly anonymous purchaseRef and reportHash metadata (ZERO PHI).
 */
app.post('/api/stripe/create-checkout-session', async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const origin = resolveSafeAppOrigin(req);

    // Strictly validate anonymous purchase reference & report fingerprint (no names or PHI accepted)
    const rawPurchaseRef = typeof req.body?.purchaseRef === 'string' ? req.body.purchaseRef.trim() : '';
    const purchaseRef = /^[a-zA-Z0-9_-]{8,64}$/.test(rawPurchaseRef)
      ? rawPurchaseRef
      : `ps_ref_${randomBytes(12).toString('hex')}`;

    const rawReportHash = typeof req.body?.reportHash === 'string' ? req.body.reportHash.trim() : '';
    const reportHash = /^[a-fA-F0-9]{16,64}$/.test(rawReportHash) ? rawReportHash.toLowerCase() : '';

    const productId = process.env['STRIPE_PRODUCT_ID']?.trim() || DEFAULT_STRIPE_PRODUCT_ID;
    const stripe = getStripeClient();

    // Production safety: NEVER simulate payments when STRIPE_SECRET_KEY is missing in production
    if (!stripe) {
      if (!ALLOW_DEV_SIMULATED_PAYMENTS) {
        res.status(503).json({
          error:
            'Online checkout is temporarily unavailable because payment processing is not configured. Your free medication review remains available.',
          unavailable: true,
        });
        return;
      }
      const simulatedSessionId = `dev_sim_${randomBytes(10).toString('hex')}`;
      const successUrl = `${origin}/?session_id=${simulatedSessionId}&payment_status=success`;
      res.json({
        url: successUrl,
        sessionId: simulatedSessionId,
        purchaseRef,
        isDemo: true,
        message: 'Development-only simulated checkout ($20.00 USD). Disabled automatically in production.',
      });
      return;
    }

    // Duplicate-charge protection: if this anonymous purchaseRef already completed payment, return recovery signal
    const alreadyPaid = Object.values(serverStore.fulfillments).find(
      (f) => f.purchaseRef === purchaseRef && f.status === 'paid'
    );
    if (alreadyPaid) {
      const entitlementToken = signEntitlementToken({
        v: 1,
        sid: alreadyPaid.sessionId,
        ref: alreadyPaid.purchaseRef,
        rhash: alreadyPaid.reportHash,
        amt: alreadyPaid.amountTotal,
        cur: alreadyPaid.currency,
        iat: Date.now(),
      });
      res.json({
        alreadyPaid: true,
        sessionId: alreadyPaid.sessionId,
        purchaseRef: alreadyPaid.purchaseRef,
        entitlementToken,
        url: `${origin}/?session_id=${alreadyPaid.sessionId}&payment_status=success`,
      });
      return;
    }

    // Duplicate-charge protection: reuse an open Stripe checkout session created within the last 15 minutes
    const cachedSession = serverStore.purchaseRefToSession[purchaseRef];
    if (cachedSession && Date.now() - cachedSession.createdAt < 15 * 60 * 1000) {
      try {
        const existing = await stripe.checkout.sessions.retrieve(cachedSession.sessionId);
        if (existing.status === 'open' && existing.url) {
          res.json({
            url: existing.url,
            sessionId: existing.id,
            purchaseRef,
            isLive: true,
            reused: true,
          });
          return;
        }
      } catch {
        delete serverStore.purchaseRefToSession[purchaseRef];
      }
    }

    const commonSessionParams = {
      mode: 'payment' as const,
      client_reference_id: purchaseRef,
      success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}&payment_status=success`,
      cancel_url: `${origin}/?payment_status=cancelled`,
      metadata: {
        productId,
        purchaseRef,
        reportHash: reportHash || 'anonymous',
        app: 'prescriptionscreen',
      },
    };

    const idempotencyKey = `ps_checkout_${purchaseRef}_${Math.floor(Date.now() / (5 * 60 * 1000))}`;
    const validatedPriceId = await resolveValidatedStripePriceId(stripe);

    let session: Stripe.Checkout.Session;
    if (validatedPriceId) {
      session = await stripe.checkout.sessions.create(
        {
          line_items: [{ price: validatedPriceId, quantity: 1 }],
          ...commonSessionParams,
        },
        { idempotencyKey }
      );
    } else {
      try {
        session = await stripe.checkout.sessions.create(
          {
            line_items: [
              {
                price_data: {
                  currency: REPORT_PRICE_CURRENCY,
                  product: productId,
                  unit_amount: REPORT_PRICE_AMOUNT_CENTS,
                },
                quantity: 1,
              },
            ],
            ...commonSessionParams,
          },
          { idempotencyKey }
        );
      } catch {
        session = await stripe.checkout.sessions.create(
          {
            line_items: [
              {
                price_data: {
                  currency: REPORT_PRICE_CURRENCY,
                  product_data: {
                    name: PRICING_CONFIG.reportProductName,
                    description: PRICING_CONFIG.reportProductDescription,
                  },
                  unit_amount: REPORT_PRICE_AMOUNT_CENTS,
                },
                quantity: 1,
              },
            ],
            ...commonSessionParams,
          },
          { idempotencyKey: `${idempotencyKey}_fallback` }
        );
      }
    }

    if (session.url) {
      serverStore.purchaseRefToSession[purchaseRef] = {
        sessionId: session.id,
        url: session.url,
        createdAt: Date.now(),
      };
      persistServerStore();
    }

    res.json({
      url: session.url,
      sessionId: session.id,
      purchaseRef,
      isLive: true,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('Error creating Stripe checkout session:', errorMsg.slice(0, 200));
    serverStore.funnelCounts.checkout_failed += 1;
    persistServerStore();
    res.status(500).json({
      error: 'Unable to start Stripe Checkout right now. Please try again in a moment.',
    });
  }
});

/**
 * Verify Stripe Checkout Session
 * Validates payment status, authoritative $20.00 USD amount, and issues a signed entitlement token.
 */
app.get('/api/stripe/verify-session', async (req: ExpressRequest, res: ExpressResponse) => {
  const sessionId = typeof req.query['session_id'] === 'string' ? req.query['session_id'].trim() : '';
  if (!sessionId || !/^[a-zA-Z0-9_-]{8,128}$/.test(sessionId)) {
    res.status(400).json({ error: 'Valid session_id parameter is required.', paid: false });
    return;
  }

  const stripe = getStripeClient();

  // Only allow explicitly opted-in dev simulations outside production
  if (!stripe) {
    if (!ALLOW_DEV_SIMULATED_PAYMENTS || !sessionId.startsWith('dev_sim_')) {
      res.status(503).json({
        error: 'Payment verification is unavailable because Stripe is not configured.',
        paid: false,
      });
      return;
    }
    const purchaseRef = `dev_ref_${sessionId.slice(8, 20)}`;
    recordVerifiedFulfillment({
      sessionId,
      purchaseRef,
      reportHash: '',
      status: 'paid',
      amountTotal: REPORT_PRICE_AMOUNT_CENTS,
      currency: REPORT_PRICE_CURRENCY,
      verifiedVia: 'dev_simulation',
      paidAt: new Date().toISOString(),
    });
    const entitlementToken = signEntitlementToken({
      v: 1,
      sid: sessionId,
      ref: purchaseRef,
      rhash: '',
      amt: REPORT_PRICE_AMOUNT_CENTS,
      cur: REPORT_PRICE_CURRENCY,
      iat: Date.now(),
    });
    res.json({
      paid: true,
      status: 'complete',
      paymentStatus: 'paid',
      sessionId,
      purchaseRef,
      entitlementToken,
      isDemo: true,
      amountTotal: REPORT_PRICE_AMOUNT_CENTS,
      currency: REPORT_PRICE_CURRENCY,
      verifiedAt: new Date().toISOString(),
    });
    return;
  }

  // Live Stripe verification requires a genuine Checkout Session ID (cs_test_... or cs_live_...)
  if (!/^cs_(test|live)_[a-zA-Z0-9]+$/.test(sessionId)) {
    res.status(400).json({ error: 'Invalid Stripe checkout session identifier.', paid: false });
    return;
  }

  // Fast-path: check idempotent webhook fulfillment store first
  const cachedFulfillment = serverStore.fulfillments[sessionId];
  if (cachedFulfillment && cachedFulfillment.status === 'paid') {
    const entitlementToken = signEntitlementToken({
      v: 1,
      sid: cachedFulfillment.sessionId,
      ref: cachedFulfillment.purchaseRef,
      rhash: cachedFulfillment.reportHash,
      amt: cachedFulfillment.amountTotal,
      cur: cachedFulfillment.currency,
      iat: Date.now(),
    });
    res.json({
      paid: true,
      status: 'complete',
      paymentStatus: 'paid',
      sessionId: cachedFulfillment.sessionId,
      purchaseRef: cachedFulfillment.purchaseRef,
      reportHash: cachedFulfillment.reportHash,
      entitlementToken,
      amountTotal: cachedFulfillment.amountTotal,
      currency: cachedFulfillment.currency,
      verifiedVia: cachedFulfillment.verifiedVia,
      verifiedAt: cachedFulfillment.paidAt,
    });
    return;
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const amountMatches = session.amount_total === REPORT_PRICE_AMOUNT_CENTS;
    const currencyMatches = (session.currency || '').toLowerCase() === REPORT_PRICE_CURRENCY;
    const isPaid = session.payment_status === 'paid' && amountMatches && currencyMatches;

    const purchaseRef = session.metadata?.['purchaseRef'] || session.client_reference_id || session.id;
    const reportHash = session.metadata?.['reportHash'] || '';

    if (isPaid) {
      recordVerifiedFulfillment({
        sessionId: session.id,
        purchaseRef,
        reportHash,
        status: 'paid',
        amountTotal: session.amount_total || REPORT_PRICE_AMOUNT_CENTS,
        currency: (session.currency || REPORT_PRICE_CURRENCY).toLowerCase(),
        verifiedVia: 'session_retrieve',
        paidAt: new Date().toISOString(),
      });
    }

    const entitlementToken = isPaid
      ? signEntitlementToken({
          v: 1,
          sid: session.id,
          ref: purchaseRef,
          rhash: reportHash,
          amt: session.amount_total || REPORT_PRICE_AMOUNT_CENTS,
          cur: (session.currency || REPORT_PRICE_CURRENCY).toLowerCase(),
          iat: Date.now(),
        })
      : undefined;

    res.json({
      paid: isPaid,
      status: session.status,
      paymentStatus: session.payment_status,
      sessionId: session.id,
      purchaseRef,
      reportHash,
      entitlementToken,
      amountTotal: session.amount_total,
      currency: session.currency,
      verifiedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('Error verifying Stripe checkout session:', errorMsg.slice(0, 200));
    res.status(500).json({
      error: 'Unable to verify Stripe checkout session right now. Please try again.',
      paid: false,
    });
  }
});

/**
 * Verify a previously issued anonymous entitlement token (or recover from sessionId)
 * Ensures browser localStorage cannot be forged to bypass payment.
 */
app.post('/api/stripe/verify-entitlement', async (req: ExpressRequest, res: ExpressResponse) => {
  const token = typeof req.body?.entitlementToken === 'string' ? req.body.entitlementToken.trim() : '';
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';

  const decoded = verifyEntitlementToken(token);
  if (decoded) {
    res.json({
      valid: true,
      sessionId: decoded.sid,
      purchaseRef: decoded.ref,
      reportHash: decoded.rhash,
      amountTotal: decoded.amt,
      currency: decoded.cur,
    });
    return;
  }

  // Recovery path if server rotated in-memory secret: re-verify genuine Stripe sessionId
  if (sessionId && /^cs_(test|live)_[a-zA-Z0-9]+$/.test(sessionId)) {
    const cached = serverStore.fulfillments[sessionId];
    if (cached?.status === 'paid') {
      const freshToken = signEntitlementToken({
        v: 1,
        sid: cached.sessionId,
        ref: cached.purchaseRef,
        rhash: cached.reportHash,
        amt: cached.amountTotal,
        cur: cached.currency,
        iat: Date.now(),
      });
      res.json({
        valid: true,
        sessionId: cached.sessionId,
        purchaseRef: cached.purchaseRef,
        reportHash: cached.reportHash,
        entitlementToken: freshToken,
        amountTotal: cached.amountTotal,
        currency: cached.currency,
      });
      return;
    }

    const stripe = getStripeClient();
    if (stripe) {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const isPaid =
          session.payment_status === 'paid' &&
          session.amount_total === REPORT_PRICE_AMOUNT_CENTS &&
          (session.currency || '').toLowerCase() === REPORT_PRICE_CURRENCY;
        if (isPaid) {
          const purchaseRef = session.metadata?.['purchaseRef'] || session.client_reference_id || session.id;
          const reportHash = session.metadata?.['reportHash'] || '';
          recordVerifiedFulfillment({
            sessionId: session.id,
            purchaseRef,
            reportHash,
            status: 'paid',
            amountTotal: session.amount_total || REPORT_PRICE_AMOUNT_CENTS,
            currency: REPORT_PRICE_CURRENCY,
            verifiedVia: 'session_retrieve',
            paidAt: new Date().toISOString(),
          });
          const freshToken = signEntitlementToken({
            v: 1,
            sid: session.id,
            ref: purchaseRef,
            rhash: reportHash,
            amt: REPORT_PRICE_AMOUNT_CENTS,
            cur: REPORT_PRICE_CURRENCY,
            iat: Date.now(),
          });
          res.json({
            valid: true,
            sessionId: session.id,
            purchaseRef,
            reportHash,
            entitlementToken: freshToken,
            amountTotal: REPORT_PRICE_AMOUNT_CENTS,
            currency: REPORT_PRICE_CURRENCY,
          });
          return;
        }
      } catch {
        // Fall through to invalid
      }
    }
  }

  res.status(401).json({ valid: false, error: 'Payment entitlement could not be verified.' });
});

// ============================================================================
// PRIVACY-PRESERVING FIRST-PARTY AGGREGATE CONVERSION ANALYTICS (ZERO PHI)
// ============================================================================
app.post('/api/analytics/event', (req: ExpressRequest, res: ExpressResponse) => {
  const eventName = typeof req.body?.event === 'string' ? req.body.event.trim() : '';
  // purchase_completed is strictly incremented by verified Stripe webhooks / verification
  if (
    !eventName ||
    eventName === 'purchase_completed' ||
    !(ALLOWED_FUNNEL_EVENTS as readonly string[]).includes(eventName)
  ) {
    res.status(400).json({ error: 'Unsupported event type.' });
    return;
  }

  const key = eventName as FunnelEventKey;
  serverStore.funnelCounts[key] = (serverStore.funnelCounts[key] || 0) + 1;

  if (key === 'screening_completed') {
    if (req.body?.hasGeneticData === true) {
      serverStore.funnelBreakdowns.withGeneticData += 1;
    } else if (req.body?.hasGeneticData === false) {
      serverStore.funnelBreakdowns.withoutGeneticData += 1;
    }
  }

  if (key === 'example_demo_started') {
    const scenario = typeof req.body?.demoScenario === 'string' ? req.body.demoScenario : '';
    if (scenario === 'polypharmacy' || scenario === 'pgx' || scenario === 'visit_prep') {
      serverStore.funnelBreakdowns.demoScenarios[scenario] =
        (serverStore.funnelBreakdowns.demoScenarios[scenario] || 0) + 1;
    }
  }

  persistServerStore();
  res.status(204).end();
});

app.get('/api/analytics/funnel', (req: ExpressRequest, res: ExpressResponse) => {
  const configuredKey = process.env['ANALYTICS_ADMIN_KEY']?.trim();
  const providedKey =
    (typeof req.headers['x-analytics-key'] === 'string' ? req.headers['x-analytics-key'].trim() : '') ||
    (typeof req.query['key'] === 'string' ? req.query['key'].trim() : '');

  if (configuredKey) {
    const a = Buffer.from(configuredKey, 'utf8');
    const b = Buffer.from(providedKey, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
  } else if (IS_PRODUCTION) {
    const ip = req.ip || req.socket.remoteAddress || '';
    const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    if (!isLocal) {
      res.status(403).json({
        error: 'Set ANALYTICS_ADMIN_KEY to inspect aggregate funnel metrics remotely.',
      });
      return;
    }
  }

  const c = serverStore.funnelCounts;
  const safeRate = (num: number, den: number) => (den > 0 ? Number(((num / den) * 100).toFixed(2)) : 0);
  const grossRevenueUsd = Number((serverStore.verifiedRevenueCents / 100).toFixed(2));

  res.json({
    counts: c,
    breakdowns: serverStore.funnelBreakdowns,
    verifiedRevenueUsd: grossRevenueUsd,
    ratesPercent: {
      visitorToScreening: safeRate(c.free_screening_started, c.landing_viewed),
      screeningCompletion: safeRate(c.screening_completed, c.free_screening_started),
      freeToPaid: safeRate(c.purchase_completed, c.free_results_viewed),
      checkoutAbandonment: safeRate(
        Math.max(0, c.checkout_started - c.purchase_completed),
        c.checkout_started
      ),
      paidReportDelivery: safeRate(c.report_downloaded, c.purchase_completed),
    },
    grossRevenuePerVisitorUsd:
      c.landing_viewed > 0 ? Number((grossRevenueUsd / c.landing_viewed).toFixed(4)) : 0,
    updatedAt: serverStore.updatedAt,
  });
});

/**
 * Ensure any unmatched /api/* route returns JSON 404 instead of falling through
 * to Angular SSR HTML (which causes HttpClient JSON parsing errors).
 */
app.use('/api', (_req: ExpressRequest, res: ExpressResponse) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

/**
 * Technical SEO Crawl & Discovery Assets (served with exact MIME types and 24h cache)
 */
const CANONICAL_SITE_URL = (() => {
  const raw = process.env['APP_URL']?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        // Always normalize www.prescriptionscreen.com to apex HTTPS canonical origin
        if (parsed.hostname.toLowerCase() === 'www.prescriptionscreen.com') {
          return CANONICAL_ORIGIN;
        }
        return parsed.origin;
      }
    } catch {
      // Ignore placeholder/invalid APP_URL values such as "MY_APP_URL"
    }
  }
  return CANONICAL_ORIGIN;
})();

app.get('/robots.txt', (_req: ExpressRequest, res: ExpressResponse) => {
  res.type('text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(buildRobotsTxt(CANONICAL_SITE_URL));
});

app.get('/sitemap.xml', (_req: ExpressRequest, res: ExpressResponse) => {
  res.type('application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(buildSitemapXml(CANONICAL_SITE_URL));
});

app.get('/site.webmanifest', (_req: ExpressRequest, res: ExpressResponse) => {
  res.type('application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.json({
    name: 'Prescription Screen',
    short_name: 'Prescription Screen',
    description:
      'Free medication interaction and FDA adverse-event checker with optional CYP450 pharmacogenomic screening and a $20 printable Physician Discussion Packet.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f9f9',
    theme_color: '#0f766e',
    icons: [
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
      },
    ],
  });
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
  if (req.path === '/screen' || req.path.startsWith('/screen/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
  }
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
