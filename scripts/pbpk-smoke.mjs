import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.ts', context);
  return nextResolve(specifier, context);
}});
const dir = new URL('../src/app/utils/', import.meta.url).href;
const { calculateOralPbpkExposure: solve, escitalopramPbpkEvidenceSummary: evidence } = await import(dir+'pbpk-exposure.ts');
const { evaluateDrugSpecificPgx: evaluate, resolveCanonicalGenePhenotype: classify, resolveGeneStatusWithConflictDetection: resolve } = await import(dir+'clinical-pgx-rules.ts');
const { calculateMedicationRiskScore: score } = await import(dir+'medication-risk-score.ts');
const { CLINICAL_DRUG_INTERACTION_RULES: ddi } = await import(dir+'drug-interaction-database.ts');
const p = { hepaticBloodFlowLPerHour:90, unboundBloodFraction:.5, fractionAbsorbed:.9,
  fractionEscapingGutMetabolism:.8, renalBloodClearanceLPerHour:5, oralDoseMg:10, doseIntervalHours:24,
  pathways:[{enzyme:'CYP2C19', intrinsicClearanceLPerHour:60,relativeActivity:1},{enzyme:'OTHER',intrinsicClearanceLPerHour:40,relativeActivity:1}] };
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const r=solve(p);
test('analytic hepatic clearance and oral AUC',()=>{approx(r.hepaticClearanceLPerHour,90*50/140);approx(r.fractionEscapingLiver,90/140);approx(r.aucBloodMgHourPerL,10*.9*.8*(90/140)/(90*50/140+5));approx(r.averageBloodConcentrationMgPerL,r.aucBloodMgHourPerL/24)});
test('loss of CYP leaves parallel clearance',()=>{const x=solve({...p,pathways:[{...p.pathways[0],relativeActivity:0},p.pathways[1]]});assert.ok(x.aucBloodMgHourPerL>r.aucBloodMgHourPerL);assert.ok(x.hepaticClearanceLPerHour>0)});
test('increased activity decreases exposure',()=>assert.ok(solve({...p,pathways:[{...p.pathways[0],relativeActivity:2},p.pathways[1]]}).aucBloodMgHourPerL<r.aucBloodMgHourPerL));
test('renal clearance drop increases exposure',()=>assert.ok(solve({...p,renalBloodClearanceLPerHour:1}).aucBloodMgHourPerL>r.aucBloodMgHourPerL));
test('dose proportional in linear model',()=>approx(solve({...p,oralDoseMg:20}).aucBloodMgHourPerL,2*r.aucBloodMgHourPerL));
test('invalid parameters rejected',()=>{for(const patch of [{hepaticBloodFlowLPerHour:NaN},{fractionAbsorbed:1.1},{doseIntervalHours:0},{unboundBloodFraction:0},{pathways:[p.pathways[0],p.pathways[0]]},{renalBloodClearanceLPerHour:0,pathways:[{...p.pathways[0],relativeActivity:0}]}])assert.equal(solve({...p,...patch}),null)});
for(const [g,expected] of [['*3/*17','Intermediate Metabolizer'],['*17/*3','Intermediate Metabolizer'],['*4/*4','Poor Metabolizer'],['*1/*99','Indeterminate / Conflicting'],['*1/*1','Normal Metabolizer'],['*17/*17','Ultrarapid Metabolizer'],['*1/*17','Rapid Metabolizer'],['*2/*17','Intermediate Metabolizer']])test('CYP2C19 '+g,()=>assert.equal(classify('CYP2C19',undefined,g).phenotype,expected));
test('genotype/phenotype conflict fails closed',()=>assert.equal(classify('CYP2C19','Normal Metabolizer','*2/*2').phenotype,'Indeterminate / Conflicting'));
test('no genotype invented',()=>assert.equal(classify('CYP2C19','Poor Metabolizer').genotype,''));
test('published cohort evidence only for PM',()=>{assert.match(evidence('Poor Metabolizer'),/2.1-fold.*1.6-fold.*not an individual/);assert.equal(evidence('Normal Metabolizer'),'');assert.equal(evidence('Indeterminate / Conflicting'),'')});
test('shared Lexapro evaluator includes benchmark, no contraindication',()=>{const pm=resolve('CYP2C19',[{gene:'CYP2C19',reportedGenotype:'*2/*2'}]);const e=evaluate('Lexapro',undefined,{CYP2C19:pm});assert.match(e.mechanismSummary,/2.1-fold/);assert.equal(e.isAbsoluteContraindication,false);assert.equal(e.clinicalActionTier,'dose_adjustment_or_alternative');assert.doesNotMatch(e.prescribingGuidance,/10 mg\/day/)});
test('unknown allele and conflict withhold exposure',()=>{const pm=resolve('CYP2C19',[{gene:'CYP2C19',reportedGenotype:'*1/*99'}]);const e=evaluate('Lexapro',undefined,{CYP2C19:pm});assert.equal(e.clinicalActionTier,'conflicting_results');assert.doesNotMatch(e.mechanismSummary,/2.1-fold/)});
test('fluoxetine active metabolite and no genotype-based recommendation',()=>{const d=resolve('CYP2D6',[{gene:'CYP2D6',reportedGenotype:'*4/*4',reportedPhenotype:'Poor Metabolizer'}]);const f=evaluate('Prozac',undefined,{CYP2D6:d});assert.equal(f.drugRole,'active_parent_with_active_metabolite');assert.equal(f.isActionable,false);assert.match(f.mechanismSummary,/not applicable/)});
test('new omeprazole rule moderate with observed comparison',()=>{const d=ddi.find(d=>d.id==='ddi_escitalopram_omeprazole');assert.equal(d.severity,'moderate');assert.match(d.mechanismDescription,/1.51-fold.*1.52-fold/)});
test('no automatic PGx + FAERS contraindication; retain heuristic warning',()=>{const s=score({medicationName:'Lexapro',hasGeneticData:true,hasMetabolizerDefect:true,phenotype:'Intermediate Metabolizer',pgxActionTier:'caution_monitor',prrValue:3,hasBoxedWarning:true});assert.equal(s.isDualMetabolicAdrContraindicated,false);assert.equal(s.score,6);assert.equal(s.tone,'amber')});
test('normal/untested/conflicting PGx no genetic points',()=>{for(const tier of ['standard_use','untested','conflicting_results']){const s=score({medicationName:'Lexapro',hasGeneticData:true,hasMetabolizerDefect:true,pgxActionTier:tier});assert.equal(s.score,1)}});
