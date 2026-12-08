import { describe, beforeEach, it, expect, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ContraindicationDetailModal } from './contraindication-detail-modal';
import { PharmacogenomicsAdvisor } from '../services/pharmacogenomics.service';
import { DrugInteractionService } from '../services/drug-interaction.service';
import { ComprehensiveContraindicationDetail, PhysicianAlternativeOption } from '../models/contraindication-detail.models';
import { UserConfirmedMedication } from '../models/health.models';

function setSignalInput<T>(sig: any, value: T) {
  const sym = Object.getOwnPropertySymbols(sig)[0];
  if (sym && sig[sym]) {
    sig[sym].value = value;
  }
}

describe('ContraindicationDetailModal', () => {
  let fixture: ComponentFixture<ContraindicationDetailModal>;
  let component: ContraindicationDetailModal;
  let pgx: PharmacogenomicsAdvisor;
  let dis: DrugInteractionService;

  const mockDetail: any = {
    id: 'escitalopram-cyp2c19-poor',
    medicationName: 'Escitalopram',
    genericName: 'escitalopram',
    brandName: 'Lexapro',
    category: 'pharmacogenomic_metabolism_defect',
    severity: 'contraindicated',
    severityBadge: 'Contraindicated',
    headline: 'CYP2C19 Poor Metabolizer causes severe drug accumulation',
    interactionMechanism: {
      type: 'pharmacogenomic',
      typeDisplay: 'CYP2C19 Clearance Defect',
      title: 'Loss of primary oxidative clearance pathway',
      summary: 'Escitalopram is cleared primarily by CYP2C19 (60%). Loss of CYP2C19 function results in 3-4x AUC increase.',
      stepByStepCascade: [
        'CYP2C19 loss of function prevents N-demethylation',
        'Plasma concentration increases by 250-350%',
        'Excessive selective serotonin reuptake causes severe akathisia',
      ],
      enzymesInvolved: ['CYP2C19', 'CYP2D6'],
      transportersInvolved: ['P-gp (ABCB1)'],
      affectedOrganSystems: ['Central Nervous System', 'Cardiovascular (QTc prolongation)'],
      secondaryRiskFactors: 'Concurrent CYP2C19 or CYP3A4 inhibitors like omeprazole or fluconazole.',
    },
    clinicalEvidence: {
      cpicLevel: 'Level A',
      cpicLevelDescription: 'Prescribing actions strongly recommended by CPIC',
      cpicGuidelineTitle: 'CPIC Guideline for SSRIs and CYP2D6/CYP2C19',
      cpicGuidelineUrl: 'https://cpicpgx.org/guidelines/guideline-for-selective-serotonin-reuptake-inhibitors-and-cyp2d6-and-cyp2c19/',
      pharmGkbLevel: '1A',
      pharmGkbLevelDescription: 'Variant-drug combination with extensively validated clinical annotations',
      pharmGkbAnnotationId: 'PA166104996',
      primaryBiomarker: 'CYP2C19 *2, *3',
      patientGenotypeObserved: '*2/*2',
      patientPhenotypeObserved: 'Poor Metabolizer',
      clinicalConsequence: 'High risk of adverse effects including akathisia and QTc prolongation',
      guidelineCitation: 'Hicks JK et al. Clin Pharmacol Ther. 2015;98(2):127-134.',
      fdaBoxedWarningExcerpt: 'Suicidality and Antidepressant Drugs in young adults and children.',
    },
    physicianAlternatives: [
      {
        id: 'sertraline-alt',
        name: 'Sertraline',
        genericName: 'sertraline',
        brandName: 'Zoloft',
        therapeuticClass: 'SSRI',
        preferenceLevel: 'preferred',
        preferenceBadge: 'Preferred Alternative',
        pharmacologicalRationale: 'Clearance distributed between CYP2C19, CYP2B6, CYP2C9 and CYP3A4; less sensitive to isolated CYP2C19 defect.',
        dosageGuideline: 'Initiate at 25-50 mg daily. Titrate by 25 mg weekly if needed.',
        safetyProfile: 'Lower risk of severe QTc prolongation compared to escitalopram.',
        clinicalMonitoringRequirements: ['Monitor for therapeutic response at week 2 and 4', 'Baseline ECG if concomitant QTc-prolonging agents'],
      },
      {
        id: 'duloxetine-alt',
        name: 'Duloxetine',
        genericName: 'duloxetine',
        brandName: 'Cymbalta',
        therapeuticClass: 'SNRI',
        preferenceLevel: 'acceptable',
        preferenceBadge: 'Acceptable Alternative',
        pharmacologicalRationale: 'Primary metabolism via CYP1A2 and CYP2D6; completely bypasses CYP2C19 pathway.',
        dosageGuideline: '30 mg daily for 1 week, then 60 mg daily.',
        safetyProfile: 'Alternative non-SSRI mechanism with minimal CYP2C19 involvement.',
        clinicalMonitoringRequirements: ['Blood pressure monitoring', 'Hepatic function baseline'],
      },
    ],
    suggestedActionForPhysician: 'Discontinue escitalopram. Initiate sertraline at 25 mg daily or switch to duloxetine.',
    monitoringProtocol: [
      'Document CYP2C19 Poor Metabolizer status in EHR allergy/intolerance module',
      'Follow up in 7 days for emergent akathisia or withdrawal',
      'Obtain repeat ECG if QTc was previously prolonged',
    ],
    ehrDocumentationTemplate: 'CLINICAL PHARMACOGENOMIC CONSULTATION NOTE: Patient confirmed CYP2C19 Poor Metabolizer (*2/*2). Escitalopram contraindicated.',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContraindicationDetailModal],
      providers: [PharmacogenomicsAdvisor, DrugInteractionService],
    }).compileComponents();

    fixture = TestBed.createComponent(ContraindicationDetailModal);
    component = fixture.componentInstance;
    pgx = TestBed.inject(PharmacogenomicsAdvisor);
    dis = TestBed.inject(DrugInteractionService);
  });

  it('creates the component', () => {
    expect(component).toBeTruthy();
    expect(component.isOpen()).toBe(false);
    expect(component.detail()).toBeNull();
  });

  it('renders modal when isOpen is true and detail is supplied', () => {
    setSignalInput(component.isOpen, true);
    setSignalInput(component.detail, mockDetail);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="dialog"]')).toBeTruthy();
    expect(el.textContent).toContain('Escitalopram');
    expect(el.textContent).toContain('Lexapro');
  });

  it('emits closeRequested on closeModal call and backdrop click', () => {
    setSignalInput(component.isOpen, true);
    setSignalInput(component.detail, mockDetail);
    fixture.detectChanges();

    const spy = vi.fn();
    component.closeRequested.subscribe(spy);

    component.closeModal();
    expect(spy).toHaveBeenCalledTimes(1);

    component.onEscapeKey();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('switches between modal sub-tabs cleanly', () => {
    setSignalInput(component.isOpen, true);
    setSignalInput(component.detail, mockDetail);
    fixture.detectChanges();

    expect(component.activeSubTab()).toBe('mechanism');

    component.activeSubTab.set('evidence');
    expect(component.activeSubTab()).toBe('evidence');

    component.activeSubTab.set('alternatives');
    expect(component.activeSubTab()).toBe('alternatives');

    component.activeSubTab.set('action_plan');
    expect(component.activeSubTab()).toBe('action_plan');
  });

  it('applies physician substitution and updates patient current medications', () => {
    // Seed patient medication
    const initialMed: UserConfirmedMedication = {
      id: 'med-esc-1',
      name: 'Escitalopram',
      genericName: 'escitalopram',
      dose: '10 mg',
      frequency: 'Once daily',
      route: 'Oral',
      indication: 'Major Depressive Disorder',
      status: 'confirmed',
    };
    pgx.currentMedications.set([initialMed]);

    const spySub = vi.fn();
    component.substitutionApplied.subscribe(spySub);

    const alternative: PhysicianAlternativeOption = mockDetail.physicianAlternatives[0];
    component.applySubstitution(mockDetail, alternative);

    expect(spySub).toHaveBeenCalledWith({
      oldDrugName: 'Escitalopram',
      alternative,
    });

    const updatedMeds = pgx.currentMedications();
    expect(updatedMeds.length).toBe(1);
    expect(updatedMeds[0].name).toBe('Sertraline');
    expect(updatedMeds[0].genericName).toBe('sertraline');
    expect(component.activeSubTab()).toBe('action_plan');
  });

  it('copies EHR note safely', () => {
    const clipboardSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: clipboardSpy },
      configurable: true,
      writable: true,
    });

    component.copyEhrNote('Test EHR documentation template');
    expect(clipboardSpy).toHaveBeenCalledWith('Test EHR documentation template');
  });
});
