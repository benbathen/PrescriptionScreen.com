import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import {
  normalizeEnzymePhenotype,
  isDifferentPatient,
  KNOWN_PHARMACOGENOMIC_VARIANTS,
  LAB_FINDING_ATTRIBUTION,
} from './pharmacogenomics.service';
import { PatientProfile } from '../models/health.models';

describe('Pharmacogenomics Service Logic & Normalization', () => {
  describe('normalizeEnzymePhenotype', () => {
    it('normalizes poor metabolizer strings and genotypes', () => {
      const res = normalizeEnzymePhenotype('poor metabolizer', '*2/*2', 'CYP2C19');
      expect(res.phenotype).toBe('Poor Metabolizer');
      expect(res.genotype).toBe('*2/*2');
      expect(res.isDefective).toBe(true);
    });

    it('infers Poor Metabolizer from double loss-of-function star alleles if phenotype is missing', () => {
      const res = normalizeEnzymePhenotype(undefined, '*2/*3', 'CYP2C19');
      expect(res.phenotype).toBe('Poor Metabolizer');
      expect(res.isDefective).toBe(true);
    });

    it('normalizes intermediate metabolizer correctly', () => {
      const res = normalizeEnzymePhenotype('IM', '*1/*4', 'CYP2D6');
      expect(res.phenotype).toBe('Intermediate Metabolizer');
      expect(res.isDefective).toBe(true);
    });

    it('defaults to Normal Metabolizer for baseline *1/*1 or normal text', () => {
      const res = normalizeEnzymePhenotype('Extensive / Normal', '*1/*1', 'CYP2C9');
      expect(res.phenotype).toBe('Normal Metabolizer');
      expect(res.isDefective).toBe(false);
    });

    it('returns Not Tested for blank or unknown strings instead of fabricating Normal Metabolizer', () => {
      const res = normalizeEnzymePhenotype('', undefined, 'CYP2D6');
      expect(res.phenotype).toBe('Not Tested');
      expect(res.genotype).toBe('');
      expect(res.isDefective).toBe(false);
    });

    it('resolves SLCO1B1 *1/*1 Normal Function, *1/*5 Decreased Function, and *5/*5 Poor Function accurately without mislabeling *1/*5 as Poor', () => {
      const normal = normalizeEnzymePhenotype('Normal Function', '*1/*1', 'SLCO1B1');
      expect(normal.phenotype).toBe('Normal Function');
      expect(normal.isDefective).toBe(false);

      const decreased = normalizeEnzymePhenotype('Decreased Function', '*1/*5', 'SLCO1B1');
      expect(decreased.phenotype).toBe('Decreased Function');
      expect(decreased.genotype).toBe('*1/*5');
      expect(decreased.isDefective).toBe(true);

      const poor = normalizeEnzymePhenotype('Poor Function', '*5/*5', 'SLCO1B1');
      expect(poor.phenotype).toBe('Poor Function');
      expect(poor.genotype).toBe('*5/*5');
      expect(poor.isDefective).toBe(true);
    });

    it('never invents a diplotype when rawGenotype is omitted', () => {
      const res = normalizeEnzymePhenotype('Poor Metabolizer', undefined, 'CYP2D6');
      expect(res.phenotype).toBe('Poor Metabolizer');
      expect(res.genotype).toBe('');
    });
  });

  describe('isDifferentPatient (Patient Identity Safety Guard)', () => {
    const basePatient: PatientProfile = {
      name: 'Eleanor Vance',
      age: 62,
      sex: 'Female',
      dateOfBirth: '1964-03-15',
      primaryDiagnosis: 'Major Depressive Disorder',
    };

    it('treats identical or slightly formatted names as the SAME patient', () => {
      expect(isDifferentPatient(basePatient, 'Eleanor Vance', '1964-03-15')).toBe(false);
      expect(isDifferentPatient(basePatient, 'VANCE, ELEANOR', '1964-03-15')).toBe(false);
      expect(isDifferentPatient(basePatient, 'Eleanor M. Vance', '1964-03-15')).toBe(false);
    });

    it('flags a distinctly different patient name as a different patient', () => {
      expect(isDifferentPatient(basePatient, 'Marcus Holloway', '1988-11-04')).toBe(true);
      expect(isDifferentPatient(basePatient, 'David Chen', '1975-01-20')).toBe(true);
    });

    it('does not flag generic placeholder names as different patient', () => {
      expect(isDifferentPatient(basePatient, 'Patient Profile', null)).toBe(false);
      expect(isDifferentPatient(basePatient, 'Unknown Patient', null)).toBe(false);
    });
  });

  describe('Curated Knowledge Base Integrity', () => {
    it('contains reference star alleles for critical CYP loci', () => {
      expect(KNOWN_PHARMACOGENOMIC_VARIANTS.rs4244285.gene).toBe('CYP2C19');
      expect(KNOWN_PHARMACOGENOMIC_VARIANTS.rs4244285.starAllele).toContain('*2');
      expect(KNOWN_PHARMACOGENOMIC_VARIANTS.rs4986893.starAllele).toContain('*3');
      expect(LAB_FINDING_ATTRIBUTION).toContain('Reported by the laboratory');
    });
  });
});
