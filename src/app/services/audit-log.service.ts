import { Injectable, signal, computed } from '@angular/core';
import { AuditLogEntry, AuditActionType } from '../models/health.models';

@Injectable({
  providedIn: 'root',
})
export class AuditLogService {
  private readonly _logs = signal<AuditLogEntry[]>([]);

  readonly logs = computed(() => this._logs());
  readonly totalEventsCount = computed(() => this._logs().length);
  readonly securityEventsCount = computed(
    () => this._logs().filter((l) => l.severity === 'security_event').length
  );

  constructor() {
    this.recordEvent(
      'SESSION_INITIALIZED',
      'Secure workstation session initialized with ephemeral Web Crypto AES-256-GCM context.',
      'info'
    );
  }

  /**
   * Logs a compliance or cryptographic event into the ledger
   */
  recordEvent(
    action: AuditActionType,
    description: string,
    severity: 'info' | 'notice' | 'security_event' = 'info',
    details?: string,
    checksumSha256?: string
  ): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: 'audit-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      timestamp: new Date().toISOString(),
      action,
      description,
      details,
      actor: 'client_workstation',
      severity,
      checksumSha256,
    };

    this._logs.update((current) => [entry, ...current]);
    return entry;
  }

  /**
   * Clears the current session audit log
   */
  clearLogs() {
    this._logs.set([]);
    this.recordEvent('SESSION_INITIALIZED', 'Audit ledger reset by authorized workstation user.', 'notice');
  }

  /**
   * Exports the complete audit ledger as formatted JSON
   */
  exportAuditLogJson(): string {
    const exportPayload = {
      complianceStandard: '45 CFR § 164.312(b) Audit Controls & § 164.514 Safe Harbor',
      application: 'Prescription Screen',
      exportedAt: new Date().toISOString(),
      totalEvents: this._logs().length,
      events: this._logs(),
    };
    return JSON.stringify(exportPayload, null, 2);
  }

  /**
   * Initiates browser download of the audit trail
   */
  downloadAuditLog() {
    const jsonStr = this.exportAuditLogJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prescription_screen_audit_log_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.recordEvent('EXPORT_GENERATED', 'Cryptographic compliance audit log exported as JSON.', 'notice');
  }
}
