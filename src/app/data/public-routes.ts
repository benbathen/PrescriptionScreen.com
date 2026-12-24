import { SEO_GUIDES } from './seo-guides.data';

export const CANONICAL_ORIGIN = 'https://prescriptionscreen.com';
export const DEFAULT_SOCIAL_IMAGE_URL = 'https://i.ytimg.com/vi/z0wZbw0rrCs/maxresdefault.jpg';

export interface TrustPageSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface TrustPageSource {
  label: string;
  url: string;
}

export interface TrustPageContent {
  slug: 'methodology' | 'editorial-policy' | 'privacy-policy';
  path: string;
  navLabel: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  publishedDate: string;
  updatedDate: string;
  summary: string;
  sections: TrustPageSection[];
  sources: TrustPageSource[];
}

export const TRUST_PAGES: TrustPageContent[] = [
  {
    slug: 'methodology',
    path: '/methodology',
    navLabel: 'Methodology & Evidence',
    title: 'Clinical Evidence Methodology & Data Sources',
    metaTitle: 'Evidence Methodology & Data Sources | Prescription Screen',
    metaDescription:
      'How Prescription Screen classifies drug interactions, CPIC/PharmGKB pharmacogenomic guidelines, FDA DailyMed labels, and openFDA FAERS disproportionality signals.',
    publishedDate: '2026-01-15',
    updatedDate: '2026-03-15',
    summary:
      'A transparent overview of our 6-tier medication safety classification model, authoritative public data sources, and the critical boundary between spontaneous adverse event signals and proven clinical causation.',
    sections: [
      {
        heading: 'Authoritative Public Data Sources',
        paragraphs: [
          'Prescription Screen organizes medication safety information strictly from established public regulatory, pharmacovigilance, and clinical pharmacogenetics repositories rather than unverified forums or proprietary black-box scores:',
        ],
        bullets: [
          'CPIC (Clinical Pharmacogenetics Implementation Consortium): Peer-reviewed gene-drug prescribing guidelines (CYP2C19, CYP2D6, CYP2B6, CYP2C9, CYP3A5, SLCO1B1, VKORC1) and standardized genotype-to-phenotype translation tables.',
          'PharmGKB / ClinPGx & PharmVar: Curated clinical annotations and standardized star-allele definitions.',
          'NIH DailyMed & openFDA Drug Labeling: Official FDA-structured product labeling including Boxed Warnings, Contraindications, Warnings & Precautions, and Drug Interactions.',
          'openFDA FAERS, Health Canada Vigilance & PMDA JADER: Post-market spontaneous adverse event reporting databases used for disproportionality signal exploration.',
        ],
      },
      {
        heading: 'How Our 6-Tier Evidence Classification Works',
        paragraphs: [
          'Not all medication safety findings carry the same certainty or urgency. Rather than mixing confirmed drug interactions with raw adverse-event report counts, Prescription Screen separates findings into distinct evidence tiers so patients and clinicians can immediately see why a medication was flagged:',
        ],
        bullets: [
          'Actionable Pharmacogenomic / Contraindication Signals: Triggered only when verified genetic results (e.g., CPIC Level A gene-drug pairs) or documented high-severity drug-drug contraindications apply to an active medication.',
          'Major & Moderate Drug-Drug Interactions: Pairwise pharmacokinetic (CYP450 inhibition/induction) and pharmacodynamic (bleeding, serotonin, QT, renal) screening rules.',
          'FDA Labeling & Cumulative Organ Precautions: Boxed warnings, clinical precautions, and additive side-effect burdens across multi-drug regimens.',
          'Post-Market Pharmacovigilance Signals (PRR / ROR): Spontaneous reporting disproportionality metrics computed from 2x2 contingency tables (PRR, ROR with 95% confidence intervals, and Yates-corrected chi-square) clearly separated from established causation.',
          'Not Tested / Data Gaps: If no pharmacogenomic test is provided—or if a lab entry is incomplete or conflicting—pathways are explicitly marked Not Tested or Uncertain rather than assumed normal.',
        ],
      },
      {
        heading: 'Why Adverse Event Reports Do Not Prove Causation',
        paragraphs: [
          'Spontaneous reporting systems such as FDA FAERS collect voluntary and mandatory reports from patients, clinicians, and manufacturers. They do not include the total number of patients prescribed a medication (exposure denominator), and reports can be influenced by underlying illness, co-prescribed drugs, duplicate filings, or media coverage.',
          'Accordingly, Proportional Reporting Ratios (PRR) and Reporting Odds Ratios (ROR) identify statistical reporting imbalance within submitted reports—they are NEVER incidence rates, NEVER proof that a medication caused a symptom, and NEVER estimates of an individual patient’s personal risk.',
        ],
      },
      {
        heading: 'Scope & Clinical Limitations',
        paragraphs: [
          'Prescription Screen is an independent educational research and appointment-preparation platform. Independent clinical validation has not been completed, and this software does not replace clinical diagnosis, laboratory interpretation, or individualized prescribing judgment by a licensed physician or pharmacist.',
        ],
      },
    ],
    sources: [
      { label: 'CPIC Guidelines & Term Standardization', url: 'https://cpicpgx.org/guidelines/' },
      { label: 'FDA — Questions and Answers on FAERS', url: 'https://www.fda.gov/drugs/surveillance/questions-and-answers-fdas-adverse-event-reporting-system-faers' },
      { label: 'openFDA Drug Adverse Event & Labeling APIs', url: 'https://open.fda.gov/apis/drug/' },
      { label: 'NIH DailyMed Structured Product Labeling', url: 'https://dailymed.nlm.nih.gov/dailymed/' },
      { label: 'PharmGKB / ClinPGx Knowledgebase', url: 'https://www.pharmgkb.org/' },
    ],
  },
  {
    slug: 'editorial-policy',
    path: '/editorial-policy',
    navLabel: 'Editorial Policy',
    title: 'Editorial Standards, Authorship & Corrections Policy',
    metaTitle: 'Editorial Policy & Evidence Standards | Prescription Screen',
    metaDescription:
      'How Prescription Screen researches, verifies, dates, and updates patient education guides using FDA, CPIC, PharmGKB, and peer-reviewed sources.',
    publishedDate: '2026-01-15',
    updatedDate: '2026-03-15',
    summary:
      'Our commitment to factual accuracy, primary-source citation, honest authorship attribution, and transparent medical disclaimers across every educational guide.',
    sections: [
      {
        heading: 'Primary-Source Verification Standards',
        paragraphs: [
          'Every educational guide published on PrescriptionScreen.com is drafted and checked against primary scientific and regulatory publications rather than secondary consumer summaries. Required primary references include:',
        ],
        bullets: [
          'U.S. FDA official drug safety communications, CYP interaction tables, and FDA Table of Pharmacogenetic Associations.',
          'NIH DailyMed FDA-approved structured product labels.',
          'Published Clinical Pharmacogenetics Implementation Consortium (CPIC) guidelines and PharmGKB/ClinPGx annotations.',
          'Peer-reviewed pharmacovigilance methodology literature (such as Evans et al., 2001) and public health guidance (CDC, AHRQ, National Institute on Aging).',
        ],
      },
      {
        heading: 'Authorship & Transparency',
        paragraphs: [
          'Educational articles on PrescriptionScreen.com are authored and maintained by the Prescription Screen Editorial & Research Team. We do not fabricate clinician profiles, claim external board endorsements we do not hold, or publish synthetic patient testimonials.',
          'Every guide displays both its original publication date and its most recent substantive review date, along with direct links to the primary references cited in the text.',
        ],
      },
      {
        heading: 'Update Cadence & Corrections Policy',
        paragraphs: [
          'We review our educational library periodically and whenever major CPIC guideline revisions, FDA boxed warning updates, or openFDA schema changes affect covered topics. Readers, clinicians, or pharmacists who identify a factual error, broken reference link, or outdated guideline citation are encouraged to email news@prescriptionscreen.com with the page URL and primary source citation so we can verify and update the page promptly.',
        ],
      },
      {
        heading: 'Editorial Independence & Commercial Separation',
        paragraphs: [
          'Prescription Screen does not accept pharmaceutical advertising, sponsored drug placements, or affiliate commissions from testing laboratories. Our platform is funded solely by optional $20 one-time Physician Discussion Packet purchases, and educational guides remain freely accessible to all visitors without paywalls or registration.',
        ],
      },
    ],
    sources: [
      { label: 'FDA — Drug Information Resources', url: 'https://www.fda.gov/drugs/resources-drugs' },
      { label: 'CPIC Guideline Publication Process', url: 'https://cpicpgx.org/guidelines/' },
      { label: 'AHRQ — Health Literacy & Patient Safety Resources', url: 'https://www.ahrq.gov/questions/index.html' },
    ],
  },
  {
    slug: 'privacy-policy',
    path: '/privacy-policy',
    navLabel: 'Privacy & Data Handling',
    title: 'Privacy & Health Data Handling Policy',
    metaTitle: 'Privacy & Data Handling Policy | Prescription Screen',
    metaDescription:
      'Plain-English explanation of how Prescription Screen handles uploaded records locally in your browser, public API drug lookups, Stripe payments, and zero-PHI analytics.',
    publishedDate: '2026-01-15',
    updatedDate: '2026-03-15',
    summary:
      'We design Prescription Screen to minimize data collection: uploaded medical records and genetic files stay in your browser, no account is required, and analytics never receive personal health information.',
    sections: [
      {
        heading: '1. Local In-Browser Processing of Uploaded Files',
        paragraphs: [
          'When you upload a PDF medication summary, lab report, or supported genetic file (such as 23andMe, AncestryDNA, or clinical PGx PDFs), file extraction and local OCR run directly inside your web browser. Prescription Screen does not require user accounts and does not store your uploaded medical records, genetic variants, or patient profiles in a server database.',
        ],
      },
      {
        heading: '2. Anonymous Public Medical Database Lookups',
        paragraphs: [
          'To display live post-market adverse event summaries, FDA drug labels, and pharmacogenomic guideline references, your browser sends generic medication names (without your name, date of birth, genetic variants, or uploaded files) to our application server, which queries public APIs including openFDA FAERS, DailyMed, Health Canada Vigilance, and PharmGKB/ClinPGx.',
        ],
      },
      {
        heading: '3. Stripe Payment Processing ($20 Optional Report)',
        paragraphs: [
          'If you choose to unlock the optional $20.00 USD Physician Discussion Packet PDF, payment is processed securely by Stripe. Our server transmits only an anonymous purchase reference and report integrity hash to Stripe—never your medication list, genetic profile, or clinical findings. No subscription or recurring charge is created.',
        ],
      },
      {
        heading: '4. Zero-PHI Analytics & Organic Attribution',
        paragraphs: [
          'We use privacy-restricted Google Analytics 4 (with Google Signals disabled, ad personalization disabled, and IP anonymization enabled) alongside aggregate first-party funnel counters to understand how visitors find our educational guides and whether the screening workflow works reliably.',
          'We strictly prohibit sending medication names, dosages, genetic results, uploaded filenames, patient names, or clinical findings to Google Analytics or any third-party marketing service. Clinical screening URLs (/screen) and Stripe callback query parameters are excluded from search engine indexing.',
        ],
      },
      {
        heading: '5. Contacting Support Safely',
        paragraphs: [
          'For billing or technical questions, email news@prescriptionscreen.com with your Stripe receipt reference number. Please never attach personal medical records, genetic files, or full medication lists to support emails.',
        ],
      },
    ],
    sources: [
      { label: 'Stripe Security & Privacy Overview', url: 'https://stripe.com/privacy' },
      { label: 'openFDA Public API Terms', url: 'https://open.fda.gov/terms/' },
    ],
  },
];

export const TRUST_PAGES_BY_SLUG: Record<string, TrustPageContent> = Object.fromEntries(
  TRUST_PAGES.map((p) => [p.slug, p])
);

export interface PublicSitemapRouteEntry {
  path: string;
  lastmod: string;
  changefreq: 'weekly' | 'monthly';
  priority: string;
  includeHomepageVideo?: boolean;
}

export const PUBLIC_INDEXABLE_ROUTES: PublicSitemapRouteEntry[] = [
  {
    path: '/',
    lastmod: '2026-03-15',
    changefreq: 'weekly',
    priority: '1.0',
    includeHomepageVideo: true,
  },
  {
    path: '/resources',
    lastmod: '2026-03-15',
    changefreq: 'weekly',
    priority: '0.9',
  },
  ...SEO_GUIDES.map((guide) => ({
    path: guide.path,
    lastmod: guide.updatedDate,
    changefreq: 'monthly' as const,
    priority: '0.8',
  })),
  ...TRUST_PAGES.map((page) => ({
    path: page.path,
    lastmod: page.updatedDate,
    changefreq: 'monthly' as const,
    priority: '0.6',
  })),
];

export const ALL_PUBLIC_PRERENDER_PATHS: string[] = PUBLIC_INDEXABLE_ROUTES.map((r) =>
  r.path === '/' ? '' : r.path.replace(/^\/+/, '')
);

export function buildRobotsTxt(origin: string = CANONICAL_ORIGIN): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /screen',
    'Disallow: /assets/aistudio/',
    'Disallow: /private-source-docs/',
    'Disallow: /*?session_id=',
    'Disallow: /*?payment_status=',
    '',
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(origin: string = CANONICAL_ORIGIN): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const entries = PUBLIC_INDEXABLE_ROUTES.map((route) => {
    const loc = route.path === '/' ? `${cleanOrigin}/` : `${cleanOrigin}${route.path}`;
    const videoBlock = route.includeHomepageVideo
      ? `
    <video:video>
      <video:thumbnail_loc>${DEFAULT_SOCIAL_IMAGE_URL}</video:thumbnail_loc>
      <video:title>How Prescription Screen Helps You Review Medications and Pharmacogenomic Factors</video:title>
      <video:description>Walkthrough showing how Prescription Screen checks prescriptions for drug interactions, openFDA adverse event reports, and optional CYP450 pharmacogenomic guidelines to prepare a Physician Discussion Packet.</video:description>
      <video:content_loc>${cleanOrigin}/assets/video/intro_compressed.mp4</video:content_loc>
      <video:player_loc>https://www.youtube.com/embed/z0wZbw0rrCs</video:player_loc>
      <video:publication_date>2026-02-01T00:00:00Z</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
    </video:video>`
      : '';

    return `  <url>
    <loc>${loc}</loc>
    <lastmod>${route.lastmod}</lastmod>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>${videoBlock}
  </url>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${entries}
</urlset>
`;
}
