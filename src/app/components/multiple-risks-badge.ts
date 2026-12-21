import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Compact caution triangle + "Multiple Serious Risks" badge displayed next to prescribed
 * medications when more than one independent risk factor is present (e.g., CYP450 DNA
 * variations combined with a disproportionately high adverse drug event rate).
 * Visual indicator only — does not alter risk score calculations.
 */
@Component({
  selector: 'app-multiple-risks-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50/90 text-red-900 font-bold tracking-tight shrink-0 shadow-2xs"
      [class.px-2]="!compact()"
      [class.py-0.5]="!compact()"
      [class.text-xs]="!compact()"
      [class.px-1.5]="compact()"
      [class.py-0.5]="compact()"
      [class.text-[10px]]="compact()"
      [attr.title]="tooltip()"
      role="status"
      aria-label="Caution: Multiple serious risks">
      <svg
        [class.w-4]="!compact()"
        [class.h-4]="!compact()"
        [class.w-3.5]="compact()"
        [class.h-3.5]="compact()"
        class="shrink-0"
        viewBox="0 0 64 58"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true">
        <path
          d="M28.54 5.25C30.08 2.58 33.92 2.58 35.46 5.25L60.21 48.12C61.75 50.79 59.82 54.12 56.75 54.12H7.25C4.18 54.12 2.25 50.79 3.79 48.12L28.54 5.25Z"
          fill="#FFFFFF"
          stroke="#DC2626"
          stroke-width="6"
          stroke-linejoin="round" />
        <rect x="29" y="19" width="6" height="17" rx="3" fill="#0F172A" />
        <circle cx="32" cy="43.5" r="3.4" fill="#0F172A" />
      </svg>
      <span class="whitespace-nowrap">Multiple Serious Risks</span>
    </span>
  `,
})
export class MultipleRisksBadge {
  readonly compact = input<boolean>(false);
  readonly tooltip = input<string>(
    'Multiple risk factors identified (e.g., CYP450 genetic variation and elevated adverse drug event reporting). Visual caution indicator only; does not alter numeric risk score.'
  );
}
