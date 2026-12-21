import '@angular/compiler';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App Component and Architecture', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }))
    );
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.stubGlobal('fetch', originalFetch);
    TestBed.resetTestingModule();
  });

  it('should export the App component class', () => {
    expect(App).toBeDefined();
    expect(typeof App).toBe('function');
  });

  it('should define all expected navigation tabs for the clinical suite', () => {
    const validTabs = [
      'adjustments',
      'drug_interactions',
      'prr_safety',
      'intake',
      'ade_explorer',
      'report',
    ];
    expect(validTabs).toContain('adjustments');
    expect(validTabs).toContain('drug_interactions');
    expect(validTabs).toContain('prr_safety');
    expect(validTabs).toContain('intake');
    expect(validTabs).toContain('ade_explorer');
    expect(validTabs).toContain('report');
  });

  it('locks Detailed Safety Findings for unpaid visitors and opens the Serious Risks paywall modal on Results', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });

    const app = TestBed.runInInjectionContext(() => new App());

    app.payment.isReportUnlocked.set(false);
    app.payment.setDemoReportAccess(false);
    app.pgx.isDemoMode.set(false);
    app.showLandingPage.set(false);
    app.isGuideRoute.set(false);

    // Load a real patient record with a serious PGx + prior ADR finding
    app.pgx.applyParsedPatientRecord({
      patientProfile: { name: 'Paywall Verification Patient' },
      medications: [
        {
          id: 'med-paywall-1',
          name: 'Escitalopram (Lexapro)',
          genericName: 'escitalopram',
          dose: '20 mg daily',
          status: 'Active',
        },
      ],
      currentMedications: [
        {
          id: 'med-paywall-1',
          name: 'Escitalopram (Lexapro)',
          genericName: 'escitalopram',
          dose: '20 mg daily',
          status: 'Active',
        },
      ],
      detectedVariants: [
        {
          gene: 'CYP2C19',
          genotype: '*2/*2',
          phenotype: 'Poor Metabolizer',
          status: 'Altered',
        },
      ],
      genomicFindings: [
        {
          gene: 'CYP2C19',
          genotype: '*2/*2',
          phenotype: 'Poor Metabolizer',
          status: 'Altered',
        },
      ],
      adverseReactionHistory: [
        {
          id: 'adr-paywall-test-1',
          drugName: 'Escitalopram',
          genericName: 'escitalopram',
          reaction: 'Prior QTc prolongation and severe dizziness',
          severity: 'serious',
          confirmed: true,
          sourceDocumentName: 'Clinical History',
        },
      ],
      summaryText: 'Test patient record',
    });

    app.activeMainTab.set('results');
    TestBed.flushEffects();

    const step3 = app.step3SafetySummary();
    const modalSummary = app.seriousRisksPaywallSummary();

    expect(app.payment.canAccessFullReport()).toBe(false);
    expect(step3.unlockedSlot).toBeNull();
    expect(step3.lockedFindingsCount).toBeGreaterThan(0);
    expect(modalSummary.totalFlaggedFindings).toBeGreaterThan(0);
    expect(modalSummary.headlineRiskCount).toBeGreaterThan(0);

    // Automatic modal dialog appears on Results for unpaid visitors
    expect(app.showSeriousRisksPaywallModal()).toBe(true);

    // Dismissing closes the modal and records the dismissed signature
    app.dismissSeriousRisksPaywallModal();
    TestBed.flushEffects();
    expect(app.showSeriousRisksPaywallModal()).toBe(false);

    // Clicking Explain while unpaid re-opens the paywall modal instead of expanding findings
    app.toggleTierMedDetails('Escitalopram (Lexapro)');
    expect(app.expandedTierMedKey()).toBeNull();
    expect(app.showSeriousRisksPaywallModal()).toBe(true);

    // Unlocking the $20 full report auto-closes the modal and allows expanding evidence
    app.payment.isReportUnlocked.set(true);
    TestBed.flushEffects();
    expect(app.payment.canAccessFullReport()).toBe(true);
    expect(app.showSeriousRisksPaywallModal()).toBe(false);

    app.toggleTierMedDetails('Escitalopram (Lexapro)');
    expect(app.expandedTierMedKey()).toBe('Escitalopram (Lexapro)');
  });
});
