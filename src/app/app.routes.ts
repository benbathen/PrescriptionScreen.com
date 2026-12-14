import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Routes } from '@angular/router';

@Component({
  selector: 'app-route-shell',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class RouteShellComponent {}

const loadEducationalGuide = () =>
  import('./components/educational-guide').then((m) => m.EducationalGuide);

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: RouteShellComponent },
  { path: 'screen', component: RouteShellComponent },
  { path: 'resources', loadComponent: loadEducationalGuide },
  {
    path: 'medication-interaction-checker',
    loadComponent: loadEducationalGuide,
    data: { slug: 'medication-interaction-checker' },
  },
  {
    path: 'pharmacogenomic-testing',
    loadComponent: loadEducationalGuide,
    data: { slug: 'pharmacogenomic-testing' },
  },
  {
    path: 'how-to-read-a-pharmacogenomic-report',
    loadComponent: loadEducationalGuide,
    data: { slug: 'how-to-read-a-pharmacogenomic-report' },
  },
  {
    path: 'cyp450-medication-metabolism',
    loadComponent: loadEducationalGuide,
    data: { slug: 'cyp450-medication-metabolism' },
  },
  {
    path: 'cyp2c19-and-lexapro',
    loadComponent: loadEducationalGuide,
    data: { slug: 'cyp2c19-and-lexapro' },
  },
  {
    path: 'cyp2d6-medication-metabolism',
    loadComponent: loadEducationalGuide,
    data: { slug: 'cyp2d6-medication-metabolism' },
  },
  {
    path: 'medication-review-checklist',
    loadComponent: loadEducationalGuide,
    data: { slug: 'medication-review-checklist' },
  },
  {
    path: 'how-to-check-prescription-side-effects',
    loadComponent: loadEducationalGuide,
    data: { slug: 'how-to-check-prescription-side-effects' },
  },
  {
    path: 'understanding-fda-adverse-event-reports',
    loadComponent: loadEducationalGuide,
    data: { slug: 'understanding-fda-adverse-event-reports' },
  },
  {
    path: 'medication-review-for-caregivers',
    loadComponent: loadEducationalGuide,
    data: { slug: 'medication-review-for-caregivers' },
  },
];
