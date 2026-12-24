import { Injectable } from '@angular/core';
import type { DemoScenarioId, LandingMedicationEntry } from '../components/landing-page';

export type ScreeningHandoffPayload =
  | { kind: 'free_screening'; entries: LandingMedicationEntry[] }
  | { kind: 'empty_screening' }
  | { kind: 'demo_scenario'; scenario: DemoScenarioId };

/**
 * Lightweight in-memory handoff service between the public Homepage (/)
 * and the lazy-loaded Clinical Screening Workspace (/screen).
 * Prevents importing heavy clinical services or workspace templates on public SEO routes.
 */
@Injectable({
  providedIn: 'root',
})
export class ScreeningHandoffService {
  private pending: ScreeningHandoffPayload | null = null;

  setPending(payload: ScreeningHandoffPayload): void {
    this.pending = payload;
  }

  consumePending(): ScreeningHandoffPayload | null {
    const current = this.pending;
    this.pending = null;
    return current;
  }
}
