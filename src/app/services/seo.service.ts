import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import {
  CANONICAL_ORIGIN,
  DEFAULT_SOCIAL_IMAGE_URL,
  type TrustPageContent,
} from '../data/public-routes';
import type { SeoGuideArticle } from '../data/seo-guides.data';

const JSONLD_SCRIPT_ID = 'ps-route-jsonld';

export interface RouteSeoConfig {
  title: string;
  description: string;
  path: string;
  robots?: string;
  ogType?: 'website' | 'article';
  ogTitle?: string;
  ogDescription?: string;
  imageUrl?: string;
  imageAlt?: string;
  publishedTime?: string;
  modifiedTime?: string;
  articleSection?: string;
  jsonLd?: Record<string, unknown> | null;
}

export interface HomepageFaqItem {
  q: string;
  a: string;
}

@Injectable({
  providedIn: 'root',
})
export class SeoService {
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly document = inject(DOCUMENT);

  normalizeCanonicalUrl(path: string): string {
    const clean = (path || '/').split('?')[0].split('#')[0].trim();
    if (!clean || clean === '/') {
      return `${CANONICAL_ORIGIN}/`;
    }
    const normalizedPath = `/${clean.replace(/^\/+/, '').replace(/\/+$/, '')}`;
    return `${CANONICAL_ORIGIN}${normalizedPath}`;
  }

  applyRouteSeo(config: RouteSeoConfig): void {
    const canonicalUrl = this.normalizeCanonicalUrl(config.path);
    const robots =
      config.robots ||
      'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
    const ogType = config.ogType || 'website';
    const ogTitle = config.ogTitle || config.title;
    const ogDescription = config.ogDescription || config.description;
    const imageUrl = config.imageUrl || DEFAULT_SOCIAL_IMAGE_URL;
    const imageAlt =
      config.imageAlt ||
      'Prescription Screen — Free medication interaction and pharmacogenomic screening tool';

    this.titleService.setTitle(config.title);
    this.metaService.updateTag({ name: 'description', content: config.description });
    this.metaService.updateTag({ name: 'robots', content: robots });

    // Open Graph
    this.metaService.updateTag({ property: 'og:type', content: ogType });
    this.metaService.updateTag({ property: 'og:site_name', content: 'Prescription Screen' });
    this.metaService.updateTag({ property: 'og:locale', content: 'en_US' });
    this.metaService.updateTag({ property: 'og:url', content: canonicalUrl });
    this.metaService.updateTag({ property: 'og:title', content: ogTitle });
    this.metaService.updateTag({ property: 'og:description', content: ogDescription });
    this.metaService.updateTag({ property: 'og:image', content: imageUrl });
    this.metaService.updateTag({ property: 'og:image:alt', content: imageAlt });

    // Article-specific Open Graph tags (cleanly removed on non-article routes)
    if (ogType === 'article' && config.publishedTime) {
      this.metaService.updateTag({
        property: 'article:published_time',
        content: config.publishedTime,
      });
    } else {
      this.metaService.removeTag("property='article:published_time'");
    }
    if (ogType === 'article' && config.modifiedTime) {
      this.metaService.updateTag({
        property: 'article:modified_time',
        content: config.modifiedTime,
      });
    } else {
      this.metaService.removeTag("property='article:modified_time'");
    }
    if (ogType === 'article' && config.articleSection) {
      this.metaService.updateTag({
        property: 'article:section',
        content: config.articleSection,
      });
    } else {
      this.metaService.removeTag("property='article:section'");
    }

    // Twitter / X Card
    this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.metaService.updateTag({ name: 'twitter:title', content: ogTitle });
    this.metaService.updateTag({ name: 'twitter:description', content: ogDescription });
    this.metaService.updateTag({ name: 'twitter:image', content: imageUrl });
    this.metaService.updateTag({ name: 'twitter:image:alt', content: imageAlt });

    // Canonical Link
    let canonical = this.document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = this.document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      this.document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);

    // Structured Data (single clean script per route)
    this.setJsonLd(config.jsonLd ?? null);
  }

  private setJsonLd(payload: Record<string, unknown> | null): void {
    const existing = this.document.getElementById(JSONLD_SCRIPT_ID);
    if (existing) {
      existing.remove();
    }
    if (!payload) return;

    const script = this.document.createElement('script');
    script.id = JSONLD_SCRIPT_ID;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(payload);
    this.document.head.appendChild(script);
  }

  private buildOrganizationNode(): Record<string, unknown> {
    return {
      '@type': 'Organization',
      '@id': `${CANONICAL_ORIGIN}/#organization`,
      name: 'Prescription Screen',
      url: `${CANONICAL_ORIGIN}/`,
      email: 'news@prescriptionscreen.com',
      description:
        'Independent medication screening and research-organization platform helping patients review potential drug interactions, FDA adverse event reports, and optional CYP450 pharmacogenomic guidelines before doctor or pharmacist visits.',
      publishingPrinciples: `${CANONICAL_ORIGIN}/editorial-policy`,
      sameAs: ['https://youtu.be/z0wZbw0rrCs'],
    };
  }

  private buildWebSiteNode(): Record<string, unknown> {
    return {
      '@type': 'WebSite',
      '@id': `${CANONICAL_ORIGIN}/#website`,
      name: 'Prescription Screen',
      url: `${CANONICAL_ORIGIN}/`,
      inLanguage: 'en-US',
      publisher: { '@id': `${CANONICAL_ORIGIN}/#organization` },
    };
  }

  buildHomepageJsonLd(faqs: HomepageFaqItem[]): Record<string, unknown> {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        this.buildOrganizationNode(),
        this.buildWebSiteNode(),
        {
          '@type': 'WebApplication',
          '@id': `${CANONICAL_ORIGIN}/#webapp`,
          name: 'Prescription Screen',
          url: `${CANONICAL_ORIGIN}/`,
          description:
            'Free medication interaction and FDA adverse-event screening tool with optional CYP450 pharmacogenomic review and an optional $20 printable Physician Discussion Packet.',
          applicationCategory: 'HealthApplication',
          operatingSystem: 'All',
          browserRequirements: 'Requires a modern web browser with JavaScript enabled',
          screenshot: DEFAULT_SOCIAL_IMAGE_URL,
          featureList: [
            'Free manual medication interaction screening with no account or credit card required',
            'openFDA FAERS real-world adverse event reporting lookup',
            'Optional pharmacogenomic screening against published CPIC guidelines (CYP2C19, CYP2D6, CYP2B6, CYP3A4, CYP2C9, SLCO1B1)',
            'Local in-browser parsing of uploaded medical records and supported genetic reports',
            'Optional $20 one-time printable Physician Discussion Packet PDF with clinical references and clinician questions',
          ],
          offers: [
            {
              '@type': 'Offer',
              name: 'Free Preliminary Medication Screen',
              price: '0.00',
              priceCurrency: 'USD',
              availability: 'https://schema.org/InStock',
              url: `${CANONICAL_ORIGIN}/`,
            },
            {
              '@type': 'Offer',
              name: 'Personalized Medication Report & Physician Discussion Packet (PDF)',
              price: '20.00',
              priceCurrency: 'USD',
              availability: 'https://schema.org/InStock',
              url: `${CANONICAL_ORIGIN}/`,
            },
          ],
          provider: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        },
        {
          '@type': 'VideoObject',
          '@id': `${CANONICAL_ORIGIN}/#video`,
          name: 'How Prescription Screen Organizes Medication Interactions, Adverse Event Reports, and Genetic Factors',
          description:
            'Walkthrough showing how Prescription Screen checks medications for potential drug interactions, openFDA FAERS adverse event reports, and optional CYP450 pharmacogenomic guidelines to prepare a Physician Discussion Packet.',
          thumbnailUrl: [
            `${CANONICAL_ORIGIN}/assets/video/intro-poster.jpg`,
            DEFAULT_SOCIAL_IMAGE_URL,
          ],
          uploadDate: '2026-02-01T00:00:00Z',
          contentUrl: `${CANONICAL_ORIGIN}/assets/video/intro_compressed.mp4`,
          embedUrl: 'https://www.youtube.com/embed/z0wZbw0rrCs',
          isFamilyFriendly: true,
          publisher: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        },
        {
          '@type': 'FAQPage',
          '@id': `${CANONICAL_ORIGIN}/#faq`,
          mainEntity: faqs.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.a,
            },
          })),
        },
      ],
    };
  }

  buildGuideArticleJsonLd(guide: SeoGuideArticle): Record<string, unknown> {
    const canonicalUrl = this.normalizeCanonicalUrl(guide.path);
    return {
      '@context': 'https://schema.org',
      '@graph': [
        this.buildOrganizationNode(),
        this.buildWebSiteNode(),
        {
          '@type': 'Article',
          '@id': `${canonicalUrl}#article`,
          headline: guide.title,
          description: guide.metaDescription,
          image: DEFAULT_SOCIAL_IMAGE_URL,
          inLanguage: 'en-US',
          articleSection: guide.category,
          datePublished: guide.publishedDate,
          dateModified: guide.updatedDate,
          isAccessibleForFree: true,
          author: {
            '@type': 'Organization',
            name: guide.authorName,
            url: `${CANONICAL_ORIGIN}/editorial-policy`,
          },
          publisher: { '@id': `${CANONICAL_ORIGIN}/#organization` },
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': canonicalUrl,
          },
          citation: guide.sources.map((s) => s.url),
        },
        {
          '@type': 'BreadcrumbList',
          '@id': `${canonicalUrl}#breadcrumb`,
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: `${CANONICAL_ORIGIN}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Educational Guides',
              item: `${CANONICAL_ORIGIN}/resources`,
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: guide.title,
              item: canonicalUrl,
            },
          ],
        },
      ],
    };
  }

  buildResourcesHubJsonLd(guides: SeoGuideArticle[]): Record<string, unknown> {
    const canonicalUrl = this.normalizeCanonicalUrl('/resources');
    return {
      '@context': 'https://schema.org',
      '@graph': [
        this.buildOrganizationNode(),
        this.buildWebSiteNode(),
        {
          '@type': 'CollectionPage',
          '@id': `${canonicalUrl}#collection`,
          name: 'Medication Safety & Pharmacogenomics Guides',
          description:
            'Evidence-based patient guides covering drug-drug interactions, CYP450 pharmacogenomic testing, FDA FAERS adverse event reports, and doctor visit preparation.',
          url: canonicalUrl,
          inLanguage: 'en-US',
          isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: guides.length,
            itemListElement: guides.map((g, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: g.title,
              url: this.normalizeCanonicalUrl(g.path),
            })),
          },
        },
        {
          '@type': 'BreadcrumbList',
          '@id': `${canonicalUrl}#breadcrumb`,
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: `${CANONICAL_ORIGIN}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Educational Guides',
              item: canonicalUrl,
            },
          ],
        },
      ],
    };
  }

  buildTrustPageJsonLd(page: TrustPageContent): Record<string, unknown> {
    const canonicalUrl = this.normalizeCanonicalUrl(page.path);
    return {
      '@context': 'https://schema.org',
      '@graph': [
        this.buildOrganizationNode(),
        this.buildWebSiteNode(),
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          name: page.title,
          description: page.metaDescription,
          url: canonicalUrl,
          inLanguage: 'en-US',
          datePublished: page.publishedDate,
          dateModified: page.updatedDate,
          isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
          publisher: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        },
        {
          '@type': 'BreadcrumbList',
          '@id': `${canonicalUrl}#breadcrumb`,
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: `${CANONICAL_ORIGIN}/`,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: page.navLabel,
              item: canonicalUrl,
            },
          ],
        },
      ],
    };
  }
}
