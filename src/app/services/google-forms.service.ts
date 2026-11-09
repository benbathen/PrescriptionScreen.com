import { Injectable, signal } from '@angular/core';

export interface FormSubmissionAnswer {
  question: string;
  response: string;
}

export interface FormSubmissionRecord {
  id: string;
  timestamp: string;
  answers: FormSubmissionAnswer[];
}

@Injectable({
  providedIn: 'root',
})
export class GoogleFormsIntake {
  readonly isAuthenticated = signal<boolean>(false);
  readonly isCreatingForm = signal<boolean>(false);
  readonly activeFormId = signal<string | null>(null);
  readonly activeFormUrl = signal<string | null>(null);
  readonly isSyncing = signal<boolean>(false);
  readonly lastSyncTime = signal<string | null>(null);
  readonly submissions = signal<FormSubmissionRecord[]>([]);

  async signInWithGoogle(): Promise<void> {
    // In browser/demo environment, simulate Google Workspace authentication
    this.isAuthenticated.set(true);
  }

  async signOutGoogle(): Promise<void> {
    this.isAuthenticated.set(false);
    this.activeFormId.set(null);
    this.activeFormUrl.set(null);
  }

  async createIntakeForm(): Promise<{ formId: string; formUrl: string }> {
    this.isCreatingForm.set(true);
    try {
      // Simulate creating standard HIPAA clinical intake questionnaire
      await new Promise((resolve) => setTimeout(resolve, 600));
      const formId = 'pgx-intake-' + Math.random().toString(36).substring(2, 8).toUpperCase();
      const formUrl = `https://docs.google.com/forms/d/e/${formId}/viewform`;
      this.activeFormId.set(formId);
      this.activeFormUrl.set(formUrl);
      return { formId, formUrl };
    } finally {
      this.isCreatingForm.set(false);
    }
  }

  async syncFormResponses(): Promise<FormSubmissionRecord[]> {
    this.isSyncing.set(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 500));
      this.lastSyncTime.set(new Date().toLocaleTimeString());
      return this.submissions();
    } finally {
      this.isSyncing.set(false);
    }
  }
}
