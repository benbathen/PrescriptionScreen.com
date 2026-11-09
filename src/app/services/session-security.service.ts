import { Injectable, PLATFORM_ID, inject, signal, computed } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuditLogService } from './audit-log.service';

@Injectable({
  providedIn: 'root',
})
export class SessionSecurityService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auditLog = inject(AuditLogService);

  readonly TIMEOUT_SECONDS = 15 * 60; // 15 minutes per HIPAA § 164.312(a)(2)(iii)
  readonly WARNING_THRESHOLD_SECONDS = 2 * 60; // 2 minutes warning

  readonly timeRemainingSeconds = signal<number>(this.TIMEOUT_SECONDS);
  readonly isSessionLocked = signal<boolean>(false);
  readonly isSecurityModalOpen = signal<boolean>(false);

  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastActivityTimestamp = Date.now();

  readonly isWarningShown = computed(() => {
    const rem = this.timeRemainingSeconds();
    return rem <= this.WARNING_THRESHOLD_SECONDS && rem > 0 && !this.isSessionLocked();
  });

  readonly formattedTimeRemaining = computed(() => {
    const totalSec = Math.max(0, this.timeRemainingSeconds());
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  });

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.initActivityWatchdog();
    }
  }

  private initActivityWatchdog() {
    // Reset activity timestamp on user interactions
    const activityEvents = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'];
    const onUserActivity = () => {
      if (!this.isSessionLocked()) {
        const now = Date.now();
        // Throttle reset calls to at most once per 2 seconds
        if (now - this.lastActivityTimestamp > 2000) {
          this.lastActivityTimestamp = now;
          this.timeRemainingSeconds.set(this.TIMEOUT_SECONDS);
        }
      }
    };

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, onUserActivity, { passive: true });
    });

    // 1-second countdown interval
    this.intervalId = setInterval(() => {
      if (this.isSessionLocked()) return;

      const elapsed = Math.floor((Date.now() - this.lastActivityTimestamp) / 1000);
      const remaining = Math.max(0, this.TIMEOUT_SECONDS - elapsed);
      this.timeRemainingSeconds.set(remaining);

      if (remaining === 0 && !this.isSessionLocked()) {
        this.lockSession(true);
      }
    }, 1000);
  }

  /**
   * Extends the session and resets the inactivity countdown
   */
  keepSessionActive() {
    this.lastActivityTimestamp = Date.now();
    this.timeRemainingSeconds.set(this.TIMEOUT_SECONDS);
    this.auditLog.recordEvent('INTEGRITY_VERIFIED', 'User extended workstation session; inactivity timer reset to 15m.', 'info');
  }

  /**
   * Locks the workstation session
   */
  lockSession(isAutomatic = false) {
    this.isSessionLocked.set(true);
    const reason = isAutomatic
      ? 'Automatic 15-minute inactivity timeout triggered (§ 164.312(a)(2)(iii)).'
      : 'Manual session lock initiated by workstation user.';
    this.auditLog.recordEvent('SESSION_LOCKED', reason, 'notice');
  }

  /**
   * Resumes and unlocks the session
   */
  unlockSession() {
    this.isSessionLocked.set(false);
    this.lastActivityTimestamp = Date.now();
    this.timeRemainingSeconds.set(this.TIMEOUT_SECONDS);
    this.auditLog.recordEvent('SESSION_UNLOCKED', 'Workstation session unlocked by user.', 'info');
  }

  /**
   * Opens or closes the Security & Privacy Center modal
   */
  openSecurityModal() {
    this.isSecurityModalOpen.set(true);
  }

  closeSecurityModal() {
    this.isSecurityModalOpen.set(false);
  }
}
