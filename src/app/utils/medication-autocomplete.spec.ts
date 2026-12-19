import { describe, expect, it } from 'vitest';
import {
  formatDrugTitleCase,
  sanitizeDrugSearchQuery,
  searchLocalMedicationAutocomplete,
} from './medication-autocomplete';

describe('medication-autocomplete', () => {
  it('matches brand names like Effexor, Zoloft, Lexapro, and Tylenol to their generic entries', () => {
    const effexor = searchLocalMedicationAutocomplete('effex');
    expect(effexor.length).toBeGreaterThan(0);
    expect(effexor[0].genericName).toBe('venlafaxine');
    expect(effexor[0].displayName).toContain('Effexor');

    const zoloft = searchLocalMedicationAutocomplete('zoloft');
    expect(zoloft[0].genericName).toBe('sertraline');
    expect(zoloft[0].displayName).toContain('Zoloft');

    const lexapro = searchLocalMedicationAutocomplete('lexa');
    expect(lexapro[0].genericName).toBe('escitalopram');
    expect(lexapro[0].displayName).toContain('Lexapro');

    const tylenol = searchLocalMedicationAutocomplete('tylen');
    expect(tylenol[0].genericName).toBe('acetaminophen');
    expect(tylenol[0].displayName).toContain('Tylenol');
  });

  it('ranks exact and prefix matches ahead of substring matches', () => {
    const matches = searchLocalMedicationAutocomplete('lisin');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].genericName).toBe('lisinopril');
  });

  it('returns empty results for queries shorter than 2 characters', () => {
    expect(searchLocalMedicationAutocomplete('')).toEqual([]);
    expect(searchLocalMedicationAutocomplete('a')).toEqual([]);
  });

  it('sanitizes Lucene special characters from openFDA search terms', () => {
    expect(sanitizeDrugSearchQuery('effexor*:"(test)+[1]')).toBe('effexor test 1');
    expect(sanitizeDrugSearchQuery('  venlafaxine-xr  ')).toBe('venlafaxine-xr');
  });

  it('formats uppercase FDA names into readable Title Case', () => {
    expect(formatDrugTitleCase('VENLAFAXINE HYDROCHLORIDE')).toBe('Venlafaxine Hydrochloride');
    expect(formatDrugTitleCase('EFFEXOR XR')).toBe('Effexor Xr');
  });
});
