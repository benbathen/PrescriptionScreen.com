import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DrugInteractionService } from './services/drug-interaction.service';
import { PharmacogenomicsAdvisor } from './services/pharmacogenomics.service';
import { AnalyticsService } from './services/analytics.service';
import { PRICING_CONFIG } from './config/pricing.config';
import { SEO_GUIDES, SEO_GUIDES_BY_SLUG } from './data/seo-guides.data';

describe('Freemium Screening, Fictional Demos, Privacy Analytics & SEO Guides', () => {
  let dis: DrugInteractionService;
  let pgx: PharmacogenomicsAdvisor;
  let analytics: AnalyticsService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    dis = TestBed.inject(DrugInteractionService);
    pgx = TestBed.inject(PharmacogenomicsAdvisor);
    analytics = TestBed.inject(AnalyticsService);
  });

  it('supports medication-only screening without DNA data and detects real interactions', () => {
    pgx.clearPatientProfileAndMedicalRecords();
    dis.syncWithPatientMedications(['Nitroglycerin', 'Sildenafil']);

    const report = dis.screeningReport();
    expect(report.totalPairsEvaluated).toBe(1);
    expect(report.detectedInteractions.length).toBeGreaterThan(0);
    expect(pgx.detectedVariants().length).toBe(0);
    expect(pgx.laboratoryFindings().length).toBe(0);
  });

  it('handles empty medication lists gracefully without errors', () => {
    dis.syncWithPatientMedications([]);
    const report = dis.screeningReport();
    expect(report.totalPairsEvaluated).toBe(0);
    expect(report.detectedInteractions.length).toBe(0);
  });

  it('provides 3 clearly labeled synthetic fictional demonstration scenarios', () => {
    const poly = pgx.loadFictionalDemoScenario('polypharmacy');
    const pgxDemo = pgx.loadFictionalDemoScenario('pgx');
    const visit = pgx.loadFictionalDemoScenario('visit_prep');

    expect(poly.patientProfile.name).toContain('Fictional Example');
    expect((poly.currentMedications ?? []).length).toBeGreaterThanOrEqual(3);
    expect((poly.detectedVariants ?? []).length).toBe(0);

    expect(pgxDemo.patientProfile.name).toContain('Fictional Example');
    expect((pgxDemo.detectedVariants ?? []).length).toBeGreaterThanOrEqual(3);
    expect((pgxDemo.laboratoryFindings ?? []).length).toBeGreaterThanOrEqual(3);

    expect(visit.patientProfile.name).toContain('Fictional Example');
    expect((visit.currentMedications ?? []).some((m) => m.name.toLowerCase().includes('warfarin'))).toBe(true);
  });

  it('keeps authoritative report price locked at $20.00 USD (2000 cents)', () => {
    expect(PRICING_CONFIG.amountCents).toBe(2000);
    expect(PRICING_CONFIG.amountDollars).toBe(20);
    expect(PRICING_CONFIG.currency).toBe('usd');
    expect(PRICING_CONFIG.displayShort).toBe('$20');
  });

  it('buckets medication counts coarsely for privacy-preserving aggregate analytics', () => {
    expect(analytics.bucketMedicationCount(0)).toBe('0');
    expect(analytics.bucketMedicationCount(1)).toBe('1');
    expect(analytics.bucketMedicationCount(3)).toBe('2_to_4');
    expect(analytics.bucketMedicationCount(7)).toBe('5_plus');
  });

  it('defines all 14 required educational SEO guides with meta descriptions, citations, and questions', () => {
    const expectedSlugs = [
      'medication-interaction-checker',
      'pharmacogenomic-testing',
      'how-to-read-a-pharmacogenomic-report',
      'cyp450-medication-metabolism',
      'cyp2c19-and-lexapro',
      'cyp2d6-medication-metabolism',
      'medication-review-checklist',
      'how-to-check-prescription-side-effects',
      'understanding-fda-adverse-event-reports',
      'medication-review-for-caregivers',
      'blood-thinner-drug-interactions',
      'antidepressant-drug-interactions-cyp450',
      'nsaid-drug-interactions-safety',
      'statin-muscle-pain-slco1b1-genetics',
    ];

    expect(SEO_GUIDES.length).toBe(14);
    for (const slug of expectedSlugs) {
      const guide = SEO_GUIDES_BY_SLUG[slug];
      expect(guide).toBeDefined();
      expect(guide.metaTitle.length).toBeGreaterThan(20);
      expect(guide.metaDescription.length).toBeGreaterThan(60);
      expect(guide.publishedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(guide.updatedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(guide.sections.length).toBeGreaterThanOrEqual(2);
      expect(guide.sources.length).toBeGreaterThanOrEqual(2);
      expect(guide.clinicianQuestions.length).toBeGreaterThanOrEqual(2);
    }
  });
});
