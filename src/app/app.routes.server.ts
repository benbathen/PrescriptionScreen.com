import { RenderMode, ServerRoute } from '@angular/ssr';
import { ALL_PUBLIC_PRERENDER_PATHS } from './data/public-routes';

/**
 * Angular SSR & Prerendering route configuration:
 * - All 19 public marketing, educational, and trust pages are statically prerendered
 *   at build time for instant TTFB and complete non-JS crawlable HTML.
 * - '/screen' uses Server rendering (noindex, nofollow) so private user sessions and
 *   Stripe return URLs are never cached or indexed.
 * - Unknown routes ('**') return an authentic HTTP 404 status with a branded NotFoundPage.
 */
export const serverRoutes: ServerRoute[] = [
  ...ALL_PUBLIC_PRERENDER_PATHS.map(
    (path): ServerRoute => ({
      path,
      renderMode: RenderMode.Prerender,
    })
  ),
  {
    path: 'screen',
    renderMode: RenderMode.Server,
  },
  {
    path: '**',
    renderMode: RenderMode.Server,
    status: 404,
  },
];
