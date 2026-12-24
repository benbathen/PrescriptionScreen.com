import { Routes } from '@angular/router';
import { SEO_GUIDES } from './data/seo-guides.data';
import { TRUST_PAGES } from './data/public-routes';

const loadHomePage = () =>
  import('./components/home-page').then((m) => m.HomePage);

const loadClinicalWorkspace = () =>
  import('./app').then((m) => m.App);

const loadEducationalGuide = () =>
  import('./components/educational-guide').then((m) => m.EducationalGuide);

const loadTrustPage = () =>
  import('./components/trust-page').then((m) => m.TrustPage);

const loadNotFoundPage = () =>
  import('./components/not-found').then((m) => m.NotFoundPage);

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: loadHomePage },
  { path: 'screen', loadComponent: loadClinicalWorkspace },
  { path: 'resources', loadComponent: loadEducationalGuide },
  ...SEO_GUIDES.map((guide) => ({
    path: guide.slug,
    loadComponent: loadEducationalGuide,
    data: { slug: guide.slug },
  })),
  ...TRUST_PAGES.map((page) => ({
    path: page.slug,
    loadComponent: loadTrustPage,
    data: { slug: page.slug },
  })),
  { path: '**', loadComponent: loadNotFoundPage },
];
