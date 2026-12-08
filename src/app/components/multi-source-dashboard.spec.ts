import { describe, beforeEach, it, expect, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { MultiSourceDashboard } from './multi-source-dashboard';
import { PharmacovigilanceService } from '../services/pharmacovigilance.service';
import { ReactionReportingStats } from '../models/pharmacovigilance-sources.models';

describe('MultiSourceDashboard', () => {
  let fixture: ComponentFixture<MultiSourceDashboard>;
  let component: MultiSourceDashboard;
  let pv: PharmacovigilanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MultiSourceDashboard],
      providers: [PharmacovigilanceService],
    }).compileComponents();

    fixture = TestBed.createComponent(MultiSourceDashboard);
    component = fixture.componentInstance;
    pv = TestBed.inject(PharmacovigilanceService);
    fixture.detectChanges();
  });

  it('creates the component and initializes default state', () => {
    expect(component).toBeTruthy();
    expect(component.isImportModalOpen()).toBe(false);
    expect(component.activeClassFilter()).toBe('all');
    expect(component.selectedSocFilter()).toBe('all');
    expect(component.customDrugInput()).toBe('');
  });

  it('selects regulatory sources cleanly', () => {
    component.selectSource('canada_vigilance');
    expect(pv.selectedSourceId()).toBe('canada_vigilance');

    component.selectSource('fda_faers');
    expect(pv.selectedSourceId()).toBe('fda_faers');
  });

  it('selects drug filter and submits custom drug input', () => {
    component.onSelectDrug('apixaban');
    expect(pv.selectedDrugFilter()).toBe('apixaban');

    component.customDrugInput.set('digoxin');
    component.submitCustomDrug();
    expect(pv.selectedDrugFilter()).toBe('digoxin');
    expect(component.customDrugInput()).toBe('');
  });

  it('searches reactions and triggers query methods', () => {
    const spyCanada = vi.spyOn(pv, 'queryCanadaVigilance');
    const spyPmda = vi.spyOn(pv, 'queryPmdaJader');

    component.onSearchReaction('hemorrhage');
    expect(pv.reactionSearchTerm()).toBe('hemorrhage');
    expect(spyCanada).toHaveBeenCalledWith(pv.selectedDrugFilter());
    expect(spyPmda).toHaveBeenCalledWith(pv.selectedDrugFilter());
  });

  it('filters drug options by therapeutic class', () => {
    component.activeClassFilter.set('cardiovascular');
    const cvDrugs = component.drugOptions;
    expect(cvDrugs.every((d) => d.class === 'cardiovascular')).toBe(true);

    component.activeClassFilter.set('all');
    expect(component.drugOptions.length).toBeGreaterThan(cvDrugs.length);
  });

  it('formats access mode labels cleanly', () => {
    expect(component.formatAccessMode('api_live')).toBe('Live REST API');
    expect(component.formatAccessMode('bulk_download')).toBe('Official Bulk Extract / Open Data');
    expect(component.formatAccessMode('authorized_import')).toBe('Authorized Dataset Import');
    expect(component.formatAccessMode('reference_link')).toBe('Official Reference Link');
    expect(component.formatAccessMode('custom_mode')).toBe('custom_mode');
  });

  it('counts significant signals accurately', () => {
    const mockReactions: any[] = [
      {
        reactionMedDraPt: 'Rhabdomyolysis',
        socSystemOrganClass: 'Musculoskeletal',
        targetCasesA: 200,
        comparatorCasesC: 500,
        prr: 4.5,
        ror: 4.8,
        chiSquare: 120,
        isSignalSignificant: true,
      },
      {
        reactionMedDraPt: 'Nausea',
        socSystemOrganClass: 'Gastrointestinal',
        targetCasesA: 50,
        comparatorCasesC: 10000,
        prr: 0.9,
        ror: 0.9,
        chiSquare: 1.2,
        isSignalSignificant: false,
      },
    ];

    expect(component.countSignificantSignals(mockReactions)).toBe(1);
  });

  it('opens and closes contingency drawer', () => {
    const rx: any = {
      reactionMedDraPt: 'Stevens-Johnson syndrome',
      socSystemOrganClass: 'Skin',
      targetCasesA: 40,
      comparatorCasesC: 100,
      prr: 5.2,
      ror: 5.4,
      chiSquare: 88,
      isSignalSignificant: true,
    };

    component.viewContingencyDrawer(rx, 1000, 50000);
    expect(component.selectedContingencyReaction()).toEqual({
      reaction: rx,
      targetTotal: 1000,
      databaseTotal: 50000,
    });
  });

  it('emits triggerPrintReport when requested', () => {
    const spy = vi.fn();
    component.triggerPrintReport.subscribe(spy);

    component.triggerPrintReport.emit();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('handles disabled_awaiting_agreement access mode format', () => {
    expect(component.formatAccessMode('disabled_awaiting_agreement')).toBe('Awaiting Approved Agreement');
  });

  it('handles file input change and drag drop for CSV imports', () => {
    const importSpy = vi.spyOn(pv, 'importCanadaVigilanceCsv').mockImplementation(() => {});
    const file = new File(['report_id,drug\n1,fluoxetine'], 'test.csv', { type: 'text/csv' });

    // Mock FileReader
    const originalFileReader = globalThis.FileReader;
    class MockFileReader {
      result = 'report_id,drug\n1,fluoxetine';
      onload: any = null;
      readAsText(_f: any) {
        if (this.onload) this.onload();
      }
    }
    (globalThis as any).FileReader = MockFileReader;

    const mockEvent = {
      target: {
        files: [file],
      },
    } as unknown as Event;

    component.onFileInputChange(mockEvent);
    expect(importSpy).toHaveBeenCalledWith('report_id,drug\n1,fluoxetine', 'test.csv');

    const mockDropEvent = {
      preventDefault: vi.fn(),
      dataTransfer: {
        files: [file],
      },
    } as unknown as DragEvent;

    component.onFileDrop(mockDropEvent);
    expect(mockDropEvent.preventDefault).toHaveBeenCalled();
    expect(importSpy).toHaveBeenCalledTimes(2);

    globalThis.FileReader = originalFileReader;
  });
});
