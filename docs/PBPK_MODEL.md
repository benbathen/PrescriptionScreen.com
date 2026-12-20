# Exposure modeling and screening safeguards

## Scope and intended use

This change is a first-stage PBPK implementation, not a validated individual
patient digital twin. It has two deliberately separate layers:

1. **Reduced-order mechanistic, research-only solver**:
   `src/app/utils/pbpk-exposure.ts` exports a parameterized well-stirred
   liver/intestinal/renal oral exposure model. It calculates blood AUC
   over one dosing interval and mean steady-state blood concentration for
   a linear single-active-parent drug. It requires explicit inputs and
   returns null for invalid or missing values. No clinical drug parameter
   registry has been validated for this solver, so production screening does
   not run it against uploaded patient data or output estimates of individual
   exposure, a dose, or probability of harm. No arbitrary default physiology.
2. **Production evidence integration**: the existing drug-specific PGx rule
   includes the published geriatric escitalopram PBPK benchmark for poor
   CYP2C19 metabolizers, with its corresponding observed trough finding and
   explicit population-vs-individual limitation. An evidence-backed escitalopram
   + omeprazole rule is added to the existing interaction catalog, supported by
   both a clinical PK study and an independently reported PBPK comparison.
   These findings are explanatory clinical evidence; no AUC multiplier is
   added to the existing heuristic review-priority score.

This is purposely not a replication of the published Simcyp models or a
claim that the local solver reproduces their predictions. No templates, styles,
routes, forms, API endpoints, network requests, database schemas, external
services or payment flows were changed. Existing cards and report fields consume
the shared evaluation and the interaction catalog. Their clinical findings,
wording and risk levels may change as intended.

## Model mathematics

All clearance and flow terms are in L/h, doses in mg, time in h.
CLint is whole-liver unbound intrinsic clearance; fu,b is unbound
fraction in blood. There is no implicit conversion between blood and plasma.

- CLint = sum(CLint_i * relative enzyme activity_i), including other pathways.
- CLh = Qh * fu,b * CLint / (Qh + fu,b * CLint)
- Fh = Qh / (Qh + fu,b * CLint)
- F = Fa * Fg * Fh
- CL = CLh + CLrenal
- AUC per interval at steady state = Dose * F / CL.
- Mean blood concentration at steady state = AUC / dosing interval.

This is the analytical steady-state solution with a well-stirred liver,
parallel renal elimination and intestinal availability. No numerical time
stepping is required for these metrics. It does **not** model accumulation
time, Cmax, Cmin, tissue/brain distribution, nonlinear metabolism,
time-dependent inhibition, active metabolites, transporter effects,
or drug effects/toxicity. A dose-interval average is not a trough.
Absolute exposure cannot be inferred from a star allele alone.

## Clinical evidence and decisions

- Jang YJ et al. Clin Pharmacol Ther. 2025;117:826–835.
  https://doi.org/10.1002/cpt.3537 (PMID 39717930). Reported a geriatric
  population PBPK exposure ratio of 2.1 for CYP2C19 PM vs EM; in a clinical
  sample of 88 elderly patients the dose-normalized trough concentration ratio
  was 1.6. These are different endpoints, not interchangeable. No patient-level
  multiplier and no certainty of harm follows from these ratios.
- Enhanced CYP2C19-mediated drug-drug interaction risk with escitalopram in
  geriatric populations. Front Pharmacol. 2025.
  https://doi.org/10.3389/fphar.2025.1711196, Table 2. For the specific
  healthy adult clinical trial (single 20 mg escitalopram after five days
  of omeprazole 30 mg daily), observed AUC ratio 1.51; simulated 1.52.
  The interaction is regimen- and phenotype-dependent. Do not multiply
  the poor metabolizer and inhibitor ratios. Other simulated inhibitors
  need separate clinical evidence and regimen validation before a new
  clinical rule is enabled.
- CPIC 2023 serotonin reuptake inhibitor guideline, Table 3:
  https://doi.org/10.1002/cpt.2903. Escitalopram poor metabolizer guidance
  concerns alternative selection or lower starting dose, slower titration and
  reduced maintenance dosing if appropriate. FDA citalopram PM dose limit
  does not apply as a genotype-specific FDA maximum for escitalopram.
  Fluoxetine/norfluoxetine are active; no CYP2D6-based fluoxetine dose
  recommendation is established. No parent-only model extrapolation.
- FDA Lexapro label (2024): https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/021365s041lbl.pdf
- CYP2C19 phenotype combinations: CPIC 2022 guideline,
  https://doi.org/10.1002/cpt.2526; supported exact diplotypes are intentionally
  limited to *1, *2, *3, *4, *5, *6, *7, *8, *17. Unknown/compound/suballele
  or discordant results require verification, rather than guessing a normal
  genotype or fabricating a diplotype from a phenotype. A reported canonical
  phenotype without genotype remains a reported phenotype, not a confirmed
  diplotype. User-entered and recorded CYP2C19 results are reconciled; a
  manual override cannot silently suppress conflicts.
- Reporting disproportionality (PRR/ROR) is not incidence or causality.
  The former mandatory PGx + FAERS score floor and contraindication badge are
  disabled; existing score factors remain heuristic. The deprecated field is
  kept for compatibility. Existing genuine drug-specific action tiers are
  preserved; this change is not a comprehensive audit of every contraindication.

## Verification

Run from repository root with Node 24+:

    node --test scripts/pbpk-smoke.mjs

With installed project dependencies:

    npm test
    npm run lint
    npm run build

The smoke tests use synthetic PK inputs to verify model mathematics,
monotonic effects, fail-closed behavior, exact CYP2C19 resolution, and actual
shared screening functions. They do not establish clinical predictive
performance. The Vitest regression tests also cover the changed existing
contract; the PDF test verifies that fabricated contraindication labeling
does not appear. The full Angular/Vitest build and browser/PDF rendering
must be checked in the owner's normal development environment.

## Required before enabling a patient-specific model in production

- Obtain provenance-backed, versioned drug models with drug-specific absorption,
  blood/plasma ratio, organ partitioning, enzyme-specific clearance,
  renal elimination, and inhibitor/inducer kinetics. Use an independently
  validated platform, e.g. Open Systems Pharmacology PK-Sim/MoBi, when feasible.
- Require verified dose, interval, route, adherence, age, body size, documented
  organ impairment and clinically verified genotype where relevant; indicate
  unavailable rather than guessing. Reconcile timing of drugs, withdrawal
  and patient-specific organ function. Reconcile overlapping inhibitors using
  pathway activity, not multiplied phenotypes.
- Replicate reported IV and oral PK, independently validate Cmax, AUC, troughs
  and interaction ratios against external clinical data, including phenotypes,
  ages and organ-impairment strata. Quantify uncertainty and out-of-distribution
  detection; compare predicted levels against therapeutic drug monitoring.
- Validate the separate clinical outcome model with longitudinal data
  including prescription/exposure denominators, event definitions, date
  order, confounding and indication; assess calibration, sensitivity,
  specificity, PPV and false-negative/false-positive harms. Avoid training
  an individual-event predictor using only spontaneous reports.
- Have clinical pharmacology and pharmacy experts approve every model,
  intended use, documentation and release. Do not market the current
  heuristic as a validated risk probability or automated prescription decision.
