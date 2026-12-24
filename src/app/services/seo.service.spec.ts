import { TestBed } from '@angular/core/testing';
import { DOCUMENT, PLATFORM_ID } from '@angular/core';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SeoService } from './seo.service';
import { AnalyticsService } from './analytics.service';
import {
  PUBLIC_INDEXABLE_ROUTES,
  TRUST_PAGES,
  buildRobotsTxt,
  buildSitemapXml,
} from '../data/public-routes';
import { SEO_GUIDES, SEO_GUIDES_BY_SLUG } from '../data/seo-guides.data';
import { HOMEPAGE_FAQS } from '../components/landing-page';

describe('SeoService, Sitemap/Robots & Zero-PHI Organic Attribution', () => {
  let seo: SeoService;
  let analytics: AnalyticsService;
  let doc: Document;
  let gtagSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    gtagSpy = vi.fn();
    (window as unknown as { gtag?: unknown }).gtag = gtagSpy;

    TestBed.configureTestingModule({
      providers: [
        SeoService,
        AnalyticsService,
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    seo = TestBed.inject(SeoService);
    analytics = TestBed.inject(AnalyticsService);
    doc = TestBed.inject(DOCUMENT);
  });

  afterEach(() => {
    delete (window as unknown as { gtag?: unknown }).gtag;
    sessionStorage.clear();
    localStorage.clear();
  });

  it('normalizes canonical URLs to HTTPS non-www without trailing slashes on non-root paths', () => {
    expect(seo.normalizeCanonicalUrl('/')).toBe('https://prescriptionscreen.com/');
    expect(seo.normalizeCanonicalUrl('')).toBe('https://prescriptionscreen.com/');
    expect(seo.normalizeCanonicalUrl('/resources/')).toBe('https://prescriptionscreen.com/resources');
    expect(seo.normalizeCanonicalUrl('/cyp2c19-and-lexapro/?utm_source=google#top')).toBe(
      'https://prescriptionscreen.com/cyp2c19-and-lexapro'
    );
  });

  it('applies unique route-specific metadata and removes stale article OG tags on non-article routes', () => {
    const guide = SEO_GUIDES_BY_SLUG['cyp2c19-and-lexapro'];
    seo.applyRouteSeo({
      title: guide.metaTitle,
      description: guide.metaDescription,
      path: guide.path,
      ogType: 'article',
      publishedTime: guide.publishedDate,
      modifiedTime: guide.updatedDate,
      articleSection: guide.category,
      jsonLd: seo.buildGuideArticleJsonLd(guide),
    });

    expect(doc.title).toBe(guide.metaTitle);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://prescriptionscreen.com/cyp2c19-and-lexapro'
    );
    expect(doc.querySelector('meta[property="article:published_time"]')?.getAttribute('content')).toBe(
      guide.publishedDate
    );

    const articleJsonLd = JSON.parse(doc.getElementById('ps-route-jsonld')?.textContent || '{}');
    const types = (articleJsonLd['@graph'] as Array<{ '@type': string }>).map((n) => n['@type']);
    expect(types).toContain('Article');
    expect(types).toContain('BreadcrumbList');
    expect(types).not.toContain('FAQPage');
    expect(types).not.toContain('VideoObject');

    // Navigate back to homepage — article:* tags should be cleanly removed
    seo.applyRouteSeo({
      title: 'Prescription Screen | Free Medication Interaction & Side-Effect Checker',
      description: 'Homepage description',
      path: '/',
      ogType: 'website',
      jsonLd: seo.buildHomepageJsonLd(HOMEPAGE_FAQS),
    });

    expect(doc.querySelector('meta[property="article:published_time"]')).toBeNull();
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://prescriptionscreen.com/'
    );

    const homeJsonLd = JSON.parse(doc.getElementById('ps-route-jsonld')?.textContent || '{}');
    const graph = homeJsonLd['@graph'] as Array<Record<string, unknown>>;
    const videoNode = graph.find((n) => n['@type'] === 'VideoObject');
    const faqNode = graph.find((n) => n['@type'] === 'FAQPage');
    expect(videoNode?.['uploadDate']).toBe('2026-02-01T00:00:00Z');
    expect(videoNode?.['contentUrl']).toBe('https://prescriptionscreen.com/assets/video/intro_compressed.mp4');
    expect((faqNode?.['mainEntity'] as unknown[]).length).toBe(HOMEPAGE_FAQS.length);
  });

  it('generates an XML sitemap with all 19 canonical public routes and excludes private/clinical routes', () => {
    const xml = buildSitemapXml();
    expect(PUBLIC_INDEXABLE_ROUTES.length).toBe(2 + SEO_GUIDES.length + TRUST_PAGES.length);
    expect(PUBLIC_INDEXABLE_ROUTES.length).toBe(19);

    for (const route of PUBLIC_INDEXABLE_ROUTES) {
      const expectedLoc =
        route.path === '/'
          ? 'https://prescriptionscreen.com/'
          : `https://prescriptionscreen.com${route.path}`;
      expect(xml).toContain(`<loc>${expectedLoc}</loc>`);
    }

    expect(xml).toContain('<lastmod>');
    expect(xml).toContain('<video:publication_date>2026-02-01T00:00:00Z</video:publication_date>');
    expect(xml).not.toContain('/screen');
    expect(xml).not.toContain('/api/');
    expect(xml).not.toContain('www.prescriptionscreen.com');
  });

  it('generates a compliant robots.txt blocking private, clinical, and Stripe callback URLs', () => {
    const robots = buildRobotsTxt();
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Disallow: /screen');
    expect(robots).toContain('Disallow: /assets/aistudio/');
    expect(robots).toContain('Disallow: /*?session_id=');
    expect(robots).toContain('Sitemap: https://prescriptionscreen.com/sitemap.xml');
  });

  it('captures first-touch non-PHI public attribution and forwards it on guide CTA and funnel events without PHI', () => {
    analytics.capturePublicAttribution('/blood-thinner-drug-interactions');
    // Subsequent navigation must preserve first-touch entry path
    analytics.capturePublicAttribution('/resources');
    // Clinical paths are never recorded
    sessionStorage.removeItem('ps_public_attribution_v1');
    analytics.capturePublicAttribution('/screen');
    expect(analytics.getPublicAttribution()).toBeNull();

    analytics.capturePublicAttribution('/blood-thinner-drug-interactions');
    analytics.trackGuideCtaClicked('blood-thinner-drug-interactions', 'banner_checker');

    expect(gtagSpy).toHaveBeenCalledWith(
      'event',
      'guide_cta_clicked',
      expect.objectContaining({
        event_category: 'acquisition',
        guide_slug: 'blood-thinner-drug-interactions',
        cta_type: 'banner_checker',
        acquisition_entry_path: '/blood-thinner-drug-interactions',
        transport_type: 'beacon',
      })
    );
  });
});
