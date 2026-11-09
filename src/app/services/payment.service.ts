import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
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
  amountTotal?: number;
  customerEmail?: string | null;
  isDemo?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class PaymentService {
  private readonly platformId = inject(PLATFORM_ID);

  // Constants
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

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.checkLocalUnlockStatus();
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
            this.isReportUnlocked.set(true);
            this.activeSessionId.set(sessionId);
            if (data.customerEmail) {
              this.verifiedCustomerEmail.set(data.customerEmail);
            }
            try {
              localStorage.setItem('ps_medication_report_unlocked', 'true');
              localStorage.setItem('ps_stripe_session_id', sessionId);
            } catch (storageErr) {
              console.warn('Failed to store unlock status in localStorage:', storageErr);
            }

            this.paymentSuccessMessage.set(
              'Payment successful! Your Medication Safety & Gene-Drug Contraindication PDF report is now unlocked.'
            );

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

  dismissSuccessMessage(): void {
    this.paymentSuccessMessage.set(null);
  }

  dismissErrorMessage(): void {
    this.paymentErrorMessage.set(null);
  }

  /**
   * Triggers the Stripe Checkout Session creation and redirects the user
   */
  async proceedToCheckout(patientName?: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    this.isRedirectingToCheckout.set(true);
    this.paymentErrorMessage.set(null);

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
          productId: this.PRODUCT_ID,
          priceId: this.PRICE_ID,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP ${response.status}: Failed to initiate Stripe checkout`);
      }

      const data = await response.json();
      if (data.url) {
        // Redirect user to Stripe Checkout (or simulated success URL)
        window.location.href = data.url;
      } else {
        throw new Error('No checkout URL received from server.');
      }
    } catch (err: unknown) {
      console.error('Error starting Stripe checkout:', err);
      const msg = err instanceof Error ? err.message : String(err);
      this.paymentErrorMessage.set(`Unable to connect to Stripe Checkout: ${msg}`);
      this.isRedirectingToCheckout.set(false);
    }
  }

  /**
   * Unlock the report for instant verification in testing/demo mode
   */
  unlockReportForTesting(): void {
    this.isReportUnlocked.set(true);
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
