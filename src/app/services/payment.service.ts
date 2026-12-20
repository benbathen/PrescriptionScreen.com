import { DestroyRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PRICING_CONFIG } from '../config/pricing.config';
import { AnalyticsService, CheckoutCtaLocation } from './analytics.service';

export interface StripeConfig {
  productId: string;
  priceId: string;
  amountCents: number;
  currency: string;
  isLiveConfigured: boolean;
  webhookConfigured?: boolean;
  devSimulationAllowed?: boolean;
}

export interface VerifySessionResult {
  paid: boolean;
  status?: string;
  paymentStatus?: string;
  sessionId?: string;
  purchaseRef?: string;
  reportHash?: string;
  entitlementToken?: string;
  amountTotal?: number;
  currency?: string;
  verifiedVia?: string;
  verifiedAt?: string;
  isDemo?: boolean;
  error?: string;
}

const STORAGE_ENTITLEMENT_TOKEN = 'ps_entitlement_token';
const STORAGE_SESSION_ID = 'ps_stripe_session_id';
const STORAGE_PURCHASE_REF = 'ps_purchase_ref';
const LEGACY_STORAGE_UNLOCKED_FLAG = 'ps_medication_report_unlocked';

@Injectable({
  providedIn: 'root',
})
export class PaymentService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly analytics = inject(AnalyticsService);

  // Authoritative pricing constants (always $20.00 USD)
  readonly PRODUCT_ID = PRICING_CONFIG.defaultStripeProductId;
  readonly PRICE_ID = '';
  readonly PRICE_DISPLAY = PRICING_CONFIG.displayFull;
  readonly PRICE_SHORT = PRICING_CONFIG.displayShort;
  readonly PRICE_AMOUNT = PRICING_CONFIG.amountDollars;
  readonly PRICE_CENTS = PRICING_CONFIG.amountCents;
  readonly PRICE_TERMS = PRICING_CONFIG.termsLabel;

  // Paid report entitlement (only true after server-signed verification)
  readonly isReportUnlocked = signal<boolean>(false);
  // Strictly isolated demo access for fictional walkthrough examples (never unlocks real reports)
  readonly isDemoReportAccess = signal<boolean>(false);
  // Combined view accessor for rendering/downloading the active report
  readonly canAccessFullReport = computed(() => this.isReportUnlocked() || this.isDemoReportAccess());

  readonly isRedirectingToCheckout = signal<boolean>(false);
  readonly isVerifyingSession = signal<boolean>(false);
  readonly showPurchaseModal = signal<boolean>(false);
  readonly paymentSuccessMessage = signal<string | null>(null);
  readonly paymentErrorMessage = signal<string | null>(null);
  readonly activeSessionId = signal<string | null>(null);
  readonly activePurchaseRef = signal<string | null>(null);
  readonly stripeConfig = signal<StripeConfig | null>(null);

  // Embedded-iframe handoff state (Stripe Checkout cannot render inside cross-origin iframes)
  readonly isEmbeddedIframe = signal<boolean>(false);
  readonly checkoutUrl = signal<string | null>(null);
  readonly pendingSessionId = signal<string | null>(null);
  readonly checkoutNotice = signal<string | null>(null);

  private returnFocusHandler: (() => void) | null = null;
  private returnVisibilityHandler: (() => void) | null = null;
  private storageSyncHandler: ((e: StorageEvent) => void) | null = null;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.isEmbeddedIframe.set(this.detectEmbeddedIframe());
      // Remove legacy spoofable boolean flag if present
      try {
        localStorage.removeItem(LEGACY_STORAGE_UNLOCKED_FLAG);
      } catch {
        // Ignore storage access errors
      }
      this.startCrossTabEntitlementListener();
      this.destroyRef.onDestroy(() => {
        this.stopPendingReturnWatcher();
        this.stopCrossTabEntitlementListener();
      });
    }
  }

  /**
   * Explicitly toggle access for fictional demonstration scenarios only.
   * Never touches isReportUnlocked or server-verified payment storage.
   */
  setDemoReportAccess(enabled: boolean): void {
    this.isDemoReportAccess.set(enabled);
  }

  private startCrossTabEntitlementListener(): void {
    this.storageSyncHandler = (event: StorageEvent) => {
      if (event.key === STORAGE_ENTITLEMENT_TOKEN) {
        if (event.newValue) {
          const storedSession = localStorage.getItem(STORAGE_SESSION_ID) || this.pendingSessionId() || '';
          void this.verifyStoredEntitlement(event.newValue, storedSession);
        } else {
          this.isReportUnlocked.set(false);
          this.activeSessionId.set(null);
        }
      }
    };
    window.addEventListener('storage', this.storageSyncHandler);
  }

  private stopCrossTabEntitlementListener(): void {
    if (this.storageSyncHandler) {
      window.removeEventListener('storage', this.storageSyncHandler);
      this.storageSyncHandler = null;
    }
  }

  private detectEmbeddedIframe(): boolean {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }

  private isAllowedCheckoutUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com') {
        return true;
      }
      return parsed.origin === window.location.origin;
    } catch {
      return false;
    }
  }

  private isExternalStripeCheckoutUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com';
    } catch {
      return false;
    }
  }

  private getOrCreateAnonymousPurchaseRef(): string {
    try {
      const existing = localStorage.getItem(STORAGE_PURCHASE_REF);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        this.activePurchaseRef.set(existing);
        return existing;
      }
    } catch {
      // Ignore storage read failure
    }

    const bytes = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const ref = `ps_ref_${hex}`;
    this.activePurchaseRef.set(ref);
    try {
      localStorage.setItem(STORAGE_PURCHASE_REF, ref);
    } catch {
      // Ignore storage write failure
    }
    return ref;
  }

  private applyVerifiedEntitlement(
    sessionId: string,
    entitlementToken: string,
    purchaseRef?: string,
    silent = false
  ): void {
    this.isReportUnlocked.set(true);
    this.activeSessionId.set(sessionId);
    if (purchaseRef) {
      this.activePurchaseRef.set(purchaseRef);
    }
    try {
      localStorage.setItem(STORAGE_ENTITLEMENT_TOKEN, entitlementToken);
      localStorage.setItem(STORAGE_SESSION_ID, sessionId);
      if (purchaseRef) {
        localStorage.setItem(STORAGE_PURCHASE_REF, purchaseRef);
      }
    } catch {
      // Ignore storage errors
    }

    this.checkoutUrl.set(null);
    this.pendingSessionId.set(null);
    this.checkoutNotice.set(null);
    this.paymentErrorMessage.set(null);
    this.showPurchaseModal.set(false);
    this.stopPendingReturnWatcher();
    if (!silent) {
      this.paymentSuccessMessage.set(
        `Payment verified (${this.PRICE_DISPLAY}). Your complete Personalized Medication Report and printable Physician Discussion Packet are ready to download.`
      );
    }
  }

  private clearStoredEntitlement(): void {
    this.isReportUnlocked.set(false);
    this.activeSessionId.set(null);
    try {
      localStorage.removeItem(STORAGE_ENTITLEMENT_TOKEN);
      localStorage.removeItem(STORAGE_SESSION_ID);
      localStorage.removeItem(LEGACY_STORAGE_UNLOCKED_FLAG);
    } catch {
      // Ignore storage errors
    }
  }

  /**
   * Verifies a previously saved server-signed entitlement token (or Stripe sessionId)
   * against /api/stripe/verify-entitlement so localStorage tampering cannot unlock paid reports.
   */
  async verifyStoredEntitlement(tokenOverride?: string, sessionIdOverride?: string): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;

    let token = tokenOverride || '';
    let sessionId = sessionIdOverride || '';
    try {
      token = token || localStorage.getItem(STORAGE_ENTITLEMENT_TOKEN) || '';
      sessionId = sessionId || localStorage.getItem(STORAGE_SESSION_ID) || '';
    } catch {
      return false;
    }

    if (!token && !sessionId) return false;

    try {
      const response = await fetch('/api/stripe/verify-entitlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entitlementToken: token, sessionId }),
      });

      if (!response.ok) {
        this.clearStoredEntitlement();
        return false;
      }

      const data = await response.json();
      if (data?.valid) {
        const finalToken = typeof data.entitlementToken === 'string' && data.entitlementToken ? data.entitlementToken : token;
        const finalSession = typeof data.sessionId === 'string' && data.sessionId ? data.sessionId : sessionId;
        this.applyVerifiedEntitlement(finalSession, finalToken, data.purchaseRef, true);
        return true;
      }

      this.clearStoredEntitlement();
      return false;
    } catch {
      // Network offline: do not unlock unverified token; keep locked until verified
      return false;
    }
  }

  /**
   * Initializes payment state on application load:
   * 1) Fetches server Stripe config
   * 2) Handles Stripe return URL (?session_id=...&payment_status=success|cancelled|failed)
   * 3) Otherwise verifies any stored server-signed entitlement token
   */
  async initPaymentState(): Promise<{ autoDownload: boolean }> {
    if (!isPlatformBrowser(this.platformId)) {
      return { autoDownload: false };
    }

    // 1. Fetch server config in background
    void this.fetchStripeConfig();

    // 2. Check URL search parameters from Stripe Checkout redirect
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    const paymentStatus = params.get('payment_status');

    if (paymentStatus === 'success' && sessionId) {
      this.isVerifyingSession.set(true);
      try {
        const response = await fetch(`/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`);
        if (response.ok) {
          const data: VerifySessionResult = await response.json();
          if (data.paid && data.entitlementToken) {
            this.applyVerifiedEntitlement(sessionId, data.entitlementToken, data.purchaseRef, false);
            this.analytics.trackPurchaseCompleted(
              data.purchaseRef || sessionId,
              data.amountTotal ?? this.PRICE_CENTS,
              data.currency || 'USD'
            );
            this.cleanUrlParams(['session_id', 'payment_status']);
            return { autoDownload: true };
          }
        }
        this.paymentErrorMessage.set(
          'Your payment has not been confirmed yet. If you were charged, click "Verify Payment" or refresh in a moment.'
        );
        this.pendingSessionId.set(sessionId);
      } catch {
        this.paymentErrorMessage.set(
          'Unable to verify your Stripe checkout session right now. Your screening data is preserved—please retry verification in a moment.'
        );
        this.pendingSessionId.set(sessionId);
      } finally {
        this.isVerifyingSession.set(false);
      }
      return { autoDownload: false };
    }

    if (paymentStatus === 'cancelled') {
      this.analytics.track('checkout_cancelled', undefined, 'url_cancel');
      this.paymentErrorMessage.set(
        'Checkout was cancelled and no charge was made. Your free medication review and entered medications are still available below.'
      );
      this.cleanUrlParams(['payment_status', 'session_id']);
      return { autoDownload: false };
    }

    if (paymentStatus === 'failed') {
      this.analytics.track('checkout_failed', undefined, 'url_fail');
      this.paymentErrorMessage.set(
        'Payment could not be completed. No report charge was finalized—you can review your free results or try checkout again.'
      );
      this.cleanUrlParams(['payment_status', 'session_id']);
      return { autoDownload: false };
    }

    // 3. Re-verify any previously saved server-signed entitlement token
    await this.verifyStoredEntitlement();
    return { autoDownload: false };
  }

  async fetchStripeConfig(): Promise<void> {
    try {
      const res = await fetch('/api/stripe/config');
      if (res.ok) {
        const config: StripeConfig = await res.json();
        this.stripeConfig.set(config);
      }
    } catch {
      // Ignore background config failure
    }
  }

  openPurchaseModal(ctaLocation: CheckoutCtaLocation = 'unknown'): void {
    this.paymentErrorMessage.set(null);
    this.showPurchaseModal.set(true);
    this.analytics.trackCheckoutModalViewed(ctaLocation);
  }

  closePurchaseModal(): void {
    this.showPurchaseModal.set(false);
  }

  resetPendingCheckout(): void {
    this.checkoutUrl.set(null);
    this.pendingSessionId.set(null);
    this.checkoutNotice.set(null);
    this.paymentErrorMessage.set(null);
    this.stopPendingReturnWatcher();
  }

  dismissSuccessMessage(): void {
    this.paymentSuccessMessage.set(null);
  }

  dismissErrorMessage(): void {
    this.paymentErrorMessage.set(null);
  }

  /**
   * Starts a Stripe Checkout session for exactly $20.00 USD.
   * Sends ONLY an anonymous purchaseRef and optional anonymous reportHash (ZERO PHI).
   */
  async proceedToCheckout(
    reportHash?: string,
    ctaLocation: CheckoutCtaLocation = 'unknown'
  ): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    if (this.isRedirectingToCheckout()) return;

    this.isRedirectingToCheckout.set(true);
    this.paymentErrorMessage.set(null);
    this.checkoutNotice.set(null);

    this.analytics.track('checkout_started');
    this.analytics.trackCheckoutStarted(
      ctaLocation,
      PRICING_CONFIG.amountDollars,
      PRICING_CONFIG.currency.toUpperCase()
    );
    this.analytics.trackBeginCheckout(ctaLocation);

    try {
      const origin = window.location.origin;
      const purchaseRef = this.getOrCreateAnonymousPurchaseRef();

      const response = await fetch('/api/stripe/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin,
          purchaseRef,
          reportHash: reportHash || '',
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        this.analytics.track('checkout_failed');
        throw new Error(
          data.error ||
            'Unable to start Stripe Checkout right now. Your free medication review remains available.'
        );
      }

      // Duplicate-charge protection: already paid for this anonymous purchaseRef
      if (data.alreadyPaid && data.sessionId && data.entitlementToken) {
        this.applyVerifiedEntitlement(data.sessionId, data.entitlementToken, data.purchaseRef, false);
        this.isRedirectingToCheckout.set(false);
        return;
      }

      if (!data.url || typeof data.url !== 'string' || !this.isAllowedCheckoutUrl(data.url)) {
        this.analytics.track('checkout_failed');
        throw new Error('No valid Stripe checkout URL was returned by the server.');
      }

      if (typeof data.sessionId === 'string') {
        this.pendingSessionId.set(data.sessionId);
      }

      // Stripe Hosted Checkout cannot render inside cross-origin iframes.
      if (this.isEmbeddedIframe() && this.isExternalStripeCheckoutUrl(data.url)) {
        this.checkoutUrl.set(data.url);
        this.checkoutNotice.set(
          `Your secure Stripe Checkout session (${this.PRICE_DISPLAY}) is ready. Click below to complete payment in a new browser tab, then return here to unlock your report.`
        );
        this.showPurchaseModal.set(true);
        this.isRedirectingToCheckout.set(false);
        this.startPendingReturnWatcher();
        return;
      }

      window.location.href = data.url;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.paymentErrorMessage.set(msg);
      this.isRedirectingToCheckout.set(false);
    }
  }

  /**
   * Checks a pending Stripe Checkout session created for a new-tab flow or recovery.
   */
  async verifyPendingSession(silentIfUnpaid = false): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;

    const sessionId = this.pendingSessionId();
    if (!sessionId || this.isVerifyingSession()) return false;

    this.isVerifyingSession.set(true);
    if (!silentIfUnpaid) {
      this.paymentErrorMessage.set(null);
    }

    try {
      const response = await fetch(`/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`);
      if (!response.ok) {
        if (!silentIfUnpaid) {
          this.paymentErrorMessage.set(
            'Unable to verify payment status right now. Please try again in a moment.'
          );
        }
        return false;
      }

      const data: VerifySessionResult = await response.json();
      if (data.paid && data.entitlementToken) {
        this.applyVerifiedEntitlement(sessionId, data.entitlementToken, data.purchaseRef, false);
        this.analytics.trackPurchaseCompleted(
          data.purchaseRef || sessionId,
          data.amountTotal ?? this.PRICE_CENTS,
          data.currency || 'USD'
        );
        return true;
      }

      if (!silentIfUnpaid) {
        this.paymentErrorMessage.set(
          'Payment is not completed yet. Finish checkout in the Stripe tab, then click Verify Payment again.'
        );
      }
      return false;
    } catch {
      if (!silentIfUnpaid) {
        this.paymentErrorMessage.set('Could not check payment status. Please try again.');
      }
      return false;
    } finally {
      this.isVerifyingSession.set(false);
    }
  }

  private startPendingReturnWatcher(): void {
    this.stopPendingReturnWatcher();
    if (!isPlatformBrowser(this.platformId)) return;

    this.returnFocusHandler = () => {
      if (this.pendingSessionId() && !this.isReportUnlocked()) {
        void this.verifyPendingSession(true);
      }
    };
    this.returnVisibilityHandler = () => {
      if (document.visibilityState === 'visible' && this.pendingSessionId() && !this.isReportUnlocked()) {
        void this.verifyPendingSession(true);
      }
    };

    window.addEventListener('focus', this.returnFocusHandler);
    document.addEventListener('visibilitychange', this.returnVisibilityHandler);
  }

  private stopPendingReturnWatcher(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    if (this.returnFocusHandler) {
      window.removeEventListener('focus', this.returnFocusHandler);
      this.returnFocusHandler = null;
    }
    if (this.returnVisibilityHandler) {
      document.removeEventListener('visibilitychange', this.returnVisibilityHandler);
      this.returnVisibilityHandler = null;
    }
  }

  /**
   * Development-only unlock helper. Strictly disabled in production
   * and whenever the server does not explicitly permit dev payment simulation.
   */
  unlockReportForTesting(): void {
    if (!this.stripeConfig()?.devSimulationAllowed) {
      this.paymentErrorMessage.set(
        `Simulated test unlocks are disabled. Please complete Stripe Checkout (${this.PRICE_DISPLAY}) to unlock your personalized report.`
      );
      return;
    }
    this.isReportUnlocked.set(true);
    this.checkoutUrl.set(null);
    this.pendingSessionId.set(null);
    this.checkoutNotice.set(null);
    this.stopPendingReturnWatcher();
    this.paymentSuccessMessage.set(
      `Development test mode unlocked. Production deployments require a verified ${this.PRICE_DISPLAY} Stripe payment.`
    );
    this.closePurchaseModal();
  }

  /**
   * Clears active payment session state and starts a fresh anonymous purchase reference.
   */
  relockReportForTesting(): void {
    this.clearStoredEntitlement();
    this.resetPendingCheckout();
    try {
      localStorage.removeItem(STORAGE_PURCHASE_REF);
    } catch {
      // Ignore storage errors
    }
    this.activePurchaseRef.set(null);
  }

  private cleanUrlParams(paramKeys: string[]): void {
    try {
      const url = new URL(window.location.href);
      for (const k of paramKeys) {
        url.searchParams.delete(k);
      }
      window.history.replaceState(
        {},
        document.title,
        url.pathname + (url.search ? url.search : '') + url.hash
      );
    } catch {
      // Ignore history API failure
    }
  }
}
