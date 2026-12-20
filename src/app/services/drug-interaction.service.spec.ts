import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { DrugInteractionService } from './drug-interaction.service';

describe('DrugInteractionService — Expanded Bleeding Coverage & Contraindication vs. Warning Classification', () => {
  let service: DrugInteractionService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient()],
    });
    service = TestBed.inject(DrugInteractionService);
  });

  it('detects Warfarin + Ibuprofen bleeding interaction as a Warning & Precaution (NOT an absolute contraindication) with FDA labeling citation', () => {
    const report = service.evaluateMedicationList(['Warfarin 5mg', 'Ibuprofen 400mg']);

    expect(report.detectedInteractions.length).toBeGreaterThanOrEqual(1);
    const match = report.detectedInteractions.find(
      (i) => i.rule.id === 'ddi_warfarin_nsaid_ibuprofen'
    );
    expect(match).toBeDefined();
    expect(match!.rule.clinicalClassification).toBe('warning_precaution');
    expect(match!.rule.severity).toBe('major');
    expect(match!.rule.evidenceSource).toMatch(/FDA|Prescribing Information/i);
    expect(match!.rule.clinicalConsequences).toMatch(/bleed|hemorrhage/i);
    expect(report.contraindicatedPairsCount).toBe(0);
    expect(report.overallRegimenSafetyStatus).not.toBe('CRITICAL_CONTRAINDICATION_DETECTED');
  });

  it('detects Warfarin + Naproxen (and brand names Coumadin + Advil) bleeding precautions', () => {
    const brandReport = service.evaluateMedicationList(['Coumadin', 'Advil']);
    expect(
      brandReport.detectedInteractions.some((i) => i.rule.id === 'ddi_warfarin_nsaid_ibuprofen')
    ).toBe(true);

    const naproxenReport = service.evaluateMedicationList(['Warfarin', 'Naproxen']);
    expect(
      naproxenReport.detectedInteractions.some((i) => i.rule.id === 'ddi_warfarin_nsaid_ibuprofen')
    ).toBe(true);
    expect(naproxenReport.contraindicatedPairsCount).toBe(0);
  });

  it('detects Clopidogrel + Warfarin bleeding interaction as a Warning & Precaution with FDA prescribing citation', () => {
    const report = service.evaluateMedicationList(['Plavix 75mg', 'Warfarin 5mg']);

    const match = report.detectedInteractions.find(
      (i) => i.rule.id === 'ddi_clopidogrel_warfarin'
    );
    expect(match).toBeDefined();
    expect(match!.rule.clinicalClassification).toBe('warning_precaution');
    expect(match!.rule.severity).toBe('major');
    expect(match!.rule.evidenceSource).toMatch(/FDA|Prescribing Information/i);
    expect(match!.rule.clinicalConsequences).toMatch(/bleed|hemorrhage/i);
    expect(report.contraindicatedPairsCount).toBe(0);
    expect(report.overallRegimenSafetyStatus).not.toBe('CRITICAL_CONTRAINDICATION_DETECTED');
  });

  it('detects Clopidogrel + NSAIDs (Ibuprofen and Naproxen) GI bleeding precaution without marking as absolute contraindication', () => {
    const ibuReport = service.evaluateMedicationList(['Clopidogrel', 'Ibuprofen']);
    const ibuMatch = ibuReport.detectedInteractions.find(
      (i) => i.rule.id === 'ddi_clopidogrel_nsaid'
    );
    expect(ibuMatch).toBeDefined();
    expect(ibuMatch!.rule.clinicalClassification).toBe('warning_precaution');
    expect(ibuMatch!.rule.evidenceSource).toMatch(/FDA|Prescribing Information/i);
    expect(ibuReport.contraindicatedPairsCount).toBe(0);

    const napReport = service.evaluateMedicationList(['Plavix', 'Aleve']);
    expect(
      napReport.detectedInteractions.some((i) => i.rule.id === 'ddi_clopidogrel_nsaid')
    ).toBe(true);
    expect(napReport.contraindicatedPairsCount).toBe(0);
  });

  it('reserves Absolute Contraindication classification strictly for true FDA-contraindicated pairs (e.g., Nitroglycerin + Sildenafil, Simvastatin + Clarithromycin)', () => {
    const nitratePde5 = service.evaluateMedicationList(['Nitroglycerin', 'Sildenafil']);
    const nitrateMatch = nitratePde5.detectedInteractions.find(
      (i) => i.rule.severity === 'contraindicated'
    );
    expect(nitrateMatch).toBeDefined();
    expect(nitrateMatch!.rule.clinicalClassification).toBe('contraindication');
    expect(nitratePde5.contraindicatedPairsCount).toBeGreaterThanOrEqual(1);
    expect(nitratePde5.overallRegimenSafetyStatus).toBe('CRITICAL_CONTRAINDICATION_DETECTED');

    const statinMacrolide = service.evaluateMedicationList(['Simvastatin', 'Clarithromycin']);
    const statinMatch = statinMacrolide.detectedInteractions.find(
      (i) => i.rule.severity === 'contraindicated'
    );
    expect(statinMatch).toBeDefined();
    expect(statinMatch!.rule.clinicalClassification).toBe('contraindication');
    expect(statinMacrolide.contraindicatedPairsCount).toBeGreaterThanOrEqual(1);
    expect(statinMacrolide.overallRegimenSafetyStatus).toBe('CRITICAL_CONTRAINDICATION_DETECTED');
  });
});
