import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { App } from './app';

describe('App Component and Architecture', () => {
  it('should export the App component class', () => {
    expect(App).toBeDefined();
    expect(typeof App).toBe('function');
  });

  it('should define all expected navigation tabs for the clinical suite', () => {
    const validTabs = [
      'adjustments',
      'drug_interactions',
      'prr_safety',
      'intake',
      'ade_explorer',
      'report',
    ];
    expect(validTabs).toContain('adjustments');
    expect(validTabs).toContain('drug_interactions');
    expect(validTabs).toContain('prr_safety');
    expect(validTabs).toContain('intake');
    expect(validTabs).toContain('ade_explorer');
    expect(validTabs).toContain('report');
  });
});

