#!/usr/bin/env node
/**
 * Automatically generates public/sitemap.xml and public/robots.txt
 * from the canonical route definitions in src/app/data/seo-guides.data.ts
 * and src/app/data/public-routes.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const GUIDES_FILE = resolve(ROOT, 'src/app/data/seo-guides.data.ts');
const PUBLIC_ROUTES_FILE = resolve(ROOT, 'src/app/data/public-routes.ts');
const SITEMAP_OUT = resolve(ROOT, 'public/sitemap.xml');
const ROBOTS_OUT = resolve(ROOT, 'public/robots.txt');

const CANONICAL_ORIGIN = 'https://prescriptionscreen.com';
const DEFAULT_SOCIAL_IMAGE_URL = 'https://i.ytimg.com/vi/z0wZbw0rrCs/maxresdefault.jpg';

function extractEntries(sourceText, blockMarker) {
  const startIdx = sourceText.indexOf(blockMarker);
  if (startIdx === -1) {
    throw new Error(`Could not locate "${blockMarker}" in source file.`);
  }
  const slice = sourceText.slice(startIdx);
  const results = [];
  const pattern = /path:\s*'(\/[a-z0-9-]+)'[\s\S]*?updatedDate:\s*'(\d{4}-\d{2}-\d{2})'/g;
  let match;
  while ((match = pattern.exec(slice)) !== null) {
    const [, path, lastmod] = match;
    if (!results.some((r) => r.path === path)) {
      results.push({ path, lastmod });
    }
  }
  return results;
}

const guidesSrc = readFileSync(GUIDES_FILE, 'utf8');
const publicRoutesSrc = readFileSync(PUBLIC_ROUTES_FILE, 'utf8');

const guideEntries = extractEntries(guidesSrc, 'export const SEO_GUIDES');
const trustEntries = extractEntries(publicRoutesSrc, 'export const TRUST_PAGES');

if (guideEntries.length < 10) {
  throw new Error(`Expected at least 10 SEO guides, found ${guideEntries.length}.`);
}
if (trustEntries.length < 3) {
  throw new Error(`Expected at least 3 trust pages, found ${trustEntries.length}.`);
}

const latestDate = [...guideEntries, ...trustEntries]
  .map((e) => e.lastmod)
  .sort()
  .at(-1) || '2026-03-15';

const allRoutes = [
  { path: '/', lastmod: latestDate, changefreq: 'weekly', priority: '1.0', includeHomepageVideo: true },
  { path: '/resources', lastmod: latestDate, changefreq: 'weekly', priority: '0.9' },
  ...guideEntries.map((g) => ({
    path: g.path,
    lastmod: g.lastmod,
    changefreq: 'monthly',
    priority: '0.8',
  })),
  ...trustEntries.map((t) => ({
    path: t.path,
    lastmod: t.lastmod,
    changefreq: 'monthly',
    priority: '0.6',
  })),
];

const urlNodes = allRoutes
  .map((route) => {
    const loc = route.path === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${route.path}`;
    const videoBlock = route.includeHomepageVideo
      ? `
    <video:video>
      <video:thumbnail_loc>${DEFAULT_SOCIAL_IMAGE_URL}</video:thumbnail_loc>
      <video:title>How Prescription Screen Helps You Review Medications and Pharmacogenomic Factors</video:title>
      <video:description>Walkthrough showing how Prescription Screen checks prescriptions for drug interactions, openFDA adverse event reports, and optional CYP450 pharmacogenomic guidelines to prepare a Physician Discussion Packet.</video:description>
      <video:content_loc>${CANONICAL_ORIGIN}/assets/video/intro_compressed.mp4</video:content_loc>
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
  })
  .join('\n');

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urlNodes}
</urlset>
`;

const robotsTxt = [
  'User-agent: *',
  'Allow: /',
  'Disallow: /api/',
  'Disallow: /screen',
  'Disallow: /assets/aistudio/',
  'Disallow: /private-source-docs/',
  'Disallow: /*?session_id=',
  'Disallow: /*?payment_status=',
  '',
  `Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`,
  '',
].join('\n');

writeFileSync(SITEMAP_OUT, sitemapXml, 'utf8');
writeFileSync(ROBOTS_OUT, robotsTxt, 'utf8');

console.log(
  `[seo:generate] Wrote ${allRoutes.length} canonical URLs (${guideEntries.length} guides, ${trustEntries.length} trust pages) to public/sitemap.xml and public/robots.txt.`
);
