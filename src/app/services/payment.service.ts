import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export interface StripeConfig {
  productId: string;
  priceId: string;
  amountCents: number;
  currency: string;
  isLiveConfigured: boolean;
}

export interface VerifySessionResult {
  paid: boolean;
  status?: string;
  paymentStatus?: string;
  amountTotal?: number;
  customerEmail?: string | null;
  isDemo?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class PaymentService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  // Constants (fallback defaults if /api/stripe/config has not loaded yet)
  readonly PRODUCT_ID = 'prod_VVcRi24IZtl1QW';
  readonly PRICE_ID = 'price_1UUbC9BQcWojuomHhBOKSRCZ';
  readonly PRICE_DISPLAY = '$20.00 USD';
  readonly PRICE_AMOUNT = 20.0;

  // Reactive state
  readonly isReportUnlocked = signal<boolean>(false);
  readonly isRedirectingToCheckout = signal<boolean>(false);
  readonly isVerifyingSession = signal<boolean>(false);
  readonly showPurchaseModal = signal<boolean>(false);
  readonly paymentSuccessMessage = signal<string | null>(null);
  readonly paymentErrorMessage = signal<string | null>(null);
  readonly activeSessionId = signal<string | null>(null);
  readonly verifiedCustomerEmail = signal<string | null>(null);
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
      this.checkLocalUnlockStatus();
      this.startCrossTabUnlockListener();
      this.destroyRef.onDestroy(() => {
        this.stopPendingReturnWatcher();
        this.stopCrossTabUnlockListener();
      });
    }
  }

  private startCrossTabUnlockListener(): void {
    this.storageSyncHandler = (event: StorageEvent) => {
      if (event.key === 'ps_medication_report_unlocked' && event.newValue === 'true') {
        const storedSession = localStorage.getItem('ps_stripe_session_id') || this.pendingSessionId() || 'verified_session';
        this.applyUnlockedSession(storedSession);
      } else if (event.key === 'ps_medication_report_unlocked' && event.newValue === null) {
        this.isReportUnlocked.set(false);
        this.activeSessionId.set(null);
      }
    };
    window.addEventListener('storage', this.storageSyncHandler);
  }

  private stopCrossTabUnlockListener(): void {
    if (this.storageSyncHandler) {
      window.removeEventListener('storage', this.storageSyncHandler);
      this.storageSyncHandler = null;
    }
  }

  private detectEmbeddedIframe(): boolean {
    try {
      return window.self !== window.top;
    } catch {
      // Cross-origin frame access throws SecurityError when embedded in an iframe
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

  private checkLocalUnlockStatus(): void {
    try {
      const stored = localStorage.getItem('ps_medication_report_unlocked');
      const storedSession = localStorage.getItem('ps_stripe_session_id');
      if (stored === 'true') {
        this.isReportUnlocked.set(true);
        if (storedSession) {
          this.activeSessionId.set(storedSession);
        }
      }
    } catch (e) {
      console.warn('Unable to access localStorage for payment verification:', e);
    }
  }

  private applyUnlockedSession(sessionId: string, customerEmail?: string | null): void {
    this.isReportUnlocked.set(true);
    this.activeSessionId.set(sessionId);
    if (customerEmail) {
      this.verifiedCustomerEmail.set(customerEmail);
    }
    try {
      localStorage.setItem('ps_medication_report_unlocked', 'true');
      localStorage.setItem('ps_stripe_session_id', sessionId);
    } catch (storageErr) {
      console.warn('Failed to store unlock status in localStorage:', storageErr);
    }

    this.checkoutUrl.set(null);
    this.pendingSessionId.set(null);
    this.checkoutNotice.set(null);
    this.paymentErrorMessage.set(null);
    this.showPurchaseModal.set(false);
    this.stopPendingReturnWatcher();
    this.paymentSuccessMessage.set(
      'Payment successful! Your Medication Safety & Gene-Drug Contraindication PDF report is now unlocked.'
    );
  }

  /**
   * Initializes payment state from URL parameters on application load
   * Returns whether an automatic download should trigger
   */
  async initPaymentState(): Promise<{ autoDownload: boolean }> {
    if (!isPlatformBrowser(this.platformId)) {
      return { autoDownload: false };
    }

    // 1. Fetch server config in background
    this.fetchStripeConfig();

    // 2. Check URL search parameters
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    const paymentStatus = params.get('payment_status');

    if (paymentStatus === 'success' && sessionId) {
      this.isVerifyingSession.set(true);
      try {
        const response = await fetch(`/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`);
        if (response.ok) {
          const data: VerifySessionResult = await response.json();
          if (data.paid) {
            this.applyUnlockedSession(sessionId, data.customerEmail);

            // Clean query params from URL without reloading
            this.cleanUrlParams(['session_id', 'payment_status']);
            this.isVerifyingSession.set(false);

            return { autoDownload: true };
          }
        }
      } catch (err) {
        console.error('Failed to verify Stripe checkout session:', err);
        this.paymentErrorMessage.set('Unable to verify Stripe checkout session. Please contact support if you were charged.');
      } finally {
        this.isVerifyingSession.set(false);
      }
    } else if (paymentStatus === 'cancelled') {
      this.paymentErrorMessage.set('Stripe Checkout was cancelled. You can purchase and unlock your doctor report whenever you are ready.');
      this.cleanUrlParams(['payment_status']);
    }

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

  openPurchaseModal(): void {
    this.paymentErrorMessage.set(null);
    this.showPurchaseModal.set(true);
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
   * Triggers Stripe Checkout Session creation.
   * When running inside an embedded preview iframe, prepares a new-tab Checkout link
   * because Stripe Hosted Checkout blocks loading inside iframes (which otherwise hangs).
   */
  async proceedToCheckout(patientName?: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    this.isRedirectingToCheckout.set(true);
    this.paymentErrorMessage.set(null);
    this.checkoutNotice.set(null);

    try {
      const origin = window.location.origin;
      const response = await fetch('/api/stripe/create-checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          origin,
          patientName: patientName || 'Patient',
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP ${response.status}: Failed to initiate Stripe checkout`);
      }

      const data = await response.json();
      if (!data.url || typeof data.url !== 'string' || !this.isAllowedCheckoutUrl(data.url)) {
        throw new Error('No valid Stripe checkout URL received from server.');
      }

      // Stripe Hosted Checkout hangs on a grey skeleton screen inside cross-origin iframes.
      // When embedded in an iframe, open via a native target="_blank" link in the purchase modal
      // and verify the session automatically when the user returns to this tab.
      if (this.isEmbeddedIframe() && this.isExternalStripeCheckoutUrl(data.url)) {
        this.checkoutUrl.set(data.url);
        this.pendingSessionId.set(typeof data.sessionId === 'string' ? data.sessionId : null);
        this.checkoutNotice.set(
          'Your Stripe Checkout session is ready. Because Stripe cannot load inside an embedded preview window, click below to finish payment in a new browser tab, then return here to unlock your report.'
        );
        this.showPurchaseModal.set(true);
        this.isRedirectingToCheckout.set(false);
        this.startPendingReturnWatcher();
        return;
      }

      // Standalone top-level browser tab or simulated local demo URL: navigate directly
      window.location.href = data.url;
    } catch (err: unknown) {
      console.error('Error starting Stripe checkout:', err);
      const msg = err instanceof Error ? err.message : String(err);
      this.paymentErrorMessage.set(`Unable to connect to Stripe Checkout: ${msg}`);
      this.isRedirectingToCheckout.set(false);
    }
  }

  /**
   * Checks a pending Stripe Checkout session created for a new-tab flow.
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
          this.paymentErrorMessage.set('Unable to verify payment status right now. Please try again in a moment.');
        }
        return false;
      }

      const data: VerifySessionResult = await response.json();
      if (data.paid) {
        this.applyUnlockedSession(sessionId, data.customerEmail);
        return true;
      }

      if (!silentIfUnpaid) {
        this.paymentErrorMessage.set(
          'Payment is not completed yet. Finish checkout in the Stripe tab, then click Verify Payment again.'
        );
      }
      return false;
    } catch (err) {
      console.error('Error verifying pending Stripe checkout session:', err);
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
   * Unlock the report for instant verification in testing/demo mode
   */
  unlockReportForTesting(): void {
    this.isReportUnlocked.set(true);
    this.checkoutUrl.set(null);
    this.pendingSessionId.set(null);
    this.checkoutNotice.set(null);
    this.stopPendingReturnWatcher();
    this.paymentSuccessMessage.set('Report unlocked for testing. Full PDF and doctor dossier are now active.');
    try {
      localStorage.setItem('ps_medication_report_unlocked', 'true');
    } catch (e) {
      console.warn('Local storage error:', e);
    }
    this.closePurchaseModal();
  }

  /**
   * Reset report authorization to test the locked/unpaid flow again
   */
  relockReportForTesting(): void {
    this.isReportUnlocked.set(false);
    this.activeSessionId.set(null);
    this.resetPendingCheckout();
    try {
      localStorage.removeItem('ps_medication_report_unlocked');
      localStorage.removeItem('ps_stripe_session_id');
    } catch (e) {
      console.warn('Local storage error:', e);
    }
  }

  private cleanUrlParams(paramKeys: string[]): void {
    try {
      const url = new URL(window.location.href);
      for (const k of paramKeys) {
        url.searchParams.delete(k);
      }
      window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : '') + url.hash);
    } catch (e) {
      console.warn('Error clearing URL search parameters:', e);
    }
  }
}
