import { describe, it, expect } from 'vitest';
import {
  generatePatientPharmacovigilanceRows,
  CANADA_VIGILANCE_DRUG_DATABASE,
  CANADA_VIGILANCE_TOTAL_REPORTS,
} from './pharmacovigilance-dataset';
import { UserConfirmedMedication } from '../models/health.models';

describe('pharmacovigilance-dataset', () => {
  it('exports total reports constant and drug database with entries', () => {
    expect(CANADA_VIGILANCE_TOTAL_REPORTS).toBeGreaterThan(1000000);
    expect(CANADA_VIGILANCE_DRUG_DATABASE['escitalopram']).toBeDefined();
    expect(CANADA_VIGILANCE_DRUG_DATABASE['amlodipine']).toBeDefined();
  });

  describe('generatePatientPharmacovigilanceRows', () => {
    it('returns empty array when no medications are provided', () => {
      expect(generatePatientPharmacovigilanceRows([])).toEqual([]);
      // @ts-expect-error test falsy input
      expect(generatePatientPharmacovigilanceRows(null)).toEqual([]);
    });

    it('generates rich multi-source rows for indexed medications (e.g. Escitalopram)', () => {
      const mockMeds: UserConfirmedMedication[] = [
        {
          id: 'med-1',
          name: 'Lexapro',
          genericName: 'escitalopram',
          dosage: '20 mg',
          dose: '20 mg',
          frequency: 'Daily',
          status: 'confirmed',
          indication: 'Generalized Anxiety Disorder',
          factualStatus: 'source_available',
        },
      ];

      const rows = generatePatientPharmacovigilanceRows(mockMeds);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].medicationName).toBe('Escitalopram');
      expect(rows[0]['fdaDisplay']).toBeDefined();
      expect(rows[0]['canadaDisplay']).toBeDefined();
      expect(rows[0]['pmdaDisplay']).toBeDefined();
      expect(rows[0]['concordanceLabel']).toBeDefined();
    });

    it('handles medications with unindexed reactions by providing monitored placeholder row', () => {
      const mockMeds: UserConfirmedMedication[] = [
        {
          id: 'med-2',
          name: 'RareExperimentalMed',
          genericName: 'rareagent',
          dosage: '50 mg',
          dose: '50 mg',
          frequency: 'Daily',
          status: 'confirmed',
          indication: 'Investigational',
          factualStatus: 'source_available',
        },
      ];

      const rows = generatePatientPharmacovigilanceRows(mockMeds);
      expect(rows.length).toBe(1);
      expect(rows[0]['reactionTerm']).toBe('Adverse Reaction Surveillance');
      expect(rows[0]['canadaDisplay']).toBe('Awaiting Extract Sync');
      expect(rows[0]['concordanceLabel']).toBe('Monitored');
    });

    it('generates rows for multiple medications including cardiovascular and hypertensive', () => {
      const mockMeds: UserConfirmedMedication[] = [
        {
          id: 'med-3',
          name: 'Norvasc',
          genericName: 'amlodipine',
          dosage: '10 mg',
          dose: '10 mg',
          frequency: 'Daily',
          status: 'confirmed',
          factualStatus: 'source_available',
        },
        {
          id: 'med-4',
          name: 'Celexa',
          genericName: 'citalopram',
          dosage: '20 mg',
          dose: '20 mg',
          frequency: 'Daily',
          status: 'confirmed',
          factualStatus: 'source_available',
        },
      ];

      const rows = generatePatientPharmacovigilanceRows(mockMeds);
      expect(rows.length).toBeGreaterThan(2);
    });
  });
});
