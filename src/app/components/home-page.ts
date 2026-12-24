import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import {
  HOMEPAGE_FAQS,
  LandingPage,
  type DemoScenarioId,
  type LandingMedicationEntry,
} from './landing-page';
import { SeoService } from '../services/seo.service';
import { ScreeningHandoffService } from '../services/screening-handoff.service';

@Component({
  selector: 'app-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingPage],
  template: `
    <app-landing-page
      (startScreening)="onStartEmptyScreening()"
      (startFreeScreening)="onStartFreeScreening($event)"
      (startDemoScenario)="onStartDemoScenario($event)" />
  `,
})
export class HomePage implements OnInit {
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly seo = inject(SeoService);
  private readonly handoff = inject(ScreeningHandoffService);

  ngOnInit(): void {
    this.seo.applyRouteSeo({
      title: 'Prescription Screen | Free Medication Interaction & Side-Effect Checker',
      description:
        'Check your medications for potential drug interactions, FDA adverse event reports, and optional CYP450 genetic guidelines for free. Optional $20 printable Physician Discussion Packet.',
      path: '/',
      ogType: 'website',
      ogTitle: 'Prescription Screen | Could Your Medications Be Causing Problems?',
      ogDescription:
        'Check your medications for potential interactions, FDA adverse event reports, and optional CYP450 genetic factors for free. No account, DNA test, or credit card required.',
      jsonLd: this.seo.buildHomepageJsonLd(HOMEPAGE_FAQS),
    });

    // Preserve Stripe Checkout return URLs (e.g. /?session_id=... or /?payment_status=...)
    // by immediately handing off to the lazy-loaded clinical screening workspace.
    if (isPlatformBrowser(this.platformId)) {
      const params = new URLSearchParams(window.location.search);
      if (params.has('session_id') || params.has('payment_status')) {
        void this.router.navigate(['/screen'], {
          queryParamsHandling: 'preserve',
          replaceUrl: true,
        });
      }
    }
  }

  onStartEmptyScreening(): void {
    this.handoff.setPending({ kind: 'empty_screening' });
    void this.router.navigate(['/screen']);
  }

  onStartFreeScreening(entries: LandingMedicationEntry[]): void {
    this.handoff.setPending({ kind: 'free_screening', entries });
    void this.router.navigate(['/screen']);
  }

  onStartDemoScenario(scenario: DemoScenarioId): void {
    this.handoff.setPending({ kind: 'demo_scenario', scenario });
    void this.router.navigate(['/screen']);
  }
}
