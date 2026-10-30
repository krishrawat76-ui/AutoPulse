# Copy audit (spec 5B, Part C)

Every visible sentence on each tab, the level it lives at now, and the repeats. The three levels (spec 5B B1):

- **Glance:** on the card, always visible. A label of 3 words or less, a number with its unit, or one short sentence
  (90 characters at most).
- **Hover:** a hover card on that label. 1–2 plain sentences, from `src/copy/glossary.js`.
- **Details:** the tab's Details drawer (each card's Details link). The long technical text, unchanged in meaning: a
  glossary entry's `detail`, or a card's own note (`useDetailNote` / `<Caption>` in `src/components/details.jsx`).

**How this was made.**
- The "before" text was captured from the base commit (3388499) with `e2e/copy-audit.mjs`, against the running stack:
  1440 × 900, dark theme, knock and a front-left puncture active on the vehicle.
- The "after" text was captured from this branch the same way.
- Short rows (fewer than 4 words: axis ticks, units, single labels) are left out of the tables below.
- **Timing:** the tables were filled in from that capture after the Signature lab had already been rewritten (Part C2),
  not before it.

## Summary

| Tab | Words before | Words after | Change | Repeated sentences before | After |
|---|---|---|---|---|---|
| Cockpit | 215 | 207 | 4 % | 1 | 0 |
| Health check | 111 | 91 | 18 % | 0 | 0 |
| Live drive | 176 | 160 | 9 % | 1 | 1 |
| Signature lab › Live engine | 693 | 358 | 48 % | 1 | 0 |
| Insights | 168 | 136 | 19 % | 0 | 0 |
| Evidence | 1670 | 1144 | 31 % | 1 | 1 |

What still repeats after the changes, and why:
- **Live drive, "Puncture · front-left tyre":** the alarm's name appears in the banner and in the alert list. The
  list is where the banner's Guidance button leads (the full steps), so the name stays on both.
- **Evidence, "Real trips + injected faults":** this is a source badge (the data-kind legend), shown once per section
  that uses that data.

The audit treats navigation (the side list of sections, the tabs) and table cells as data. They are counted in the
words, but never as repeated sentences.

Spec 03's wording is unchanged everywhere: the ladder headlines, the alarm titles and the action lines (e.g. "Ease
off. Shift up.", "Slow down. Stop safely.").

## Cockpit

Words on screen: 215 before → 207 after (4 % fewer).

| Visible text (before) | Level now | Repeat? |
|---|---|---|
| Warm engine · mid band, 1,800–2,600 rpm | Glance, shortened: "Warm engine · 1,800–2,600 rpm"; the band name is in the hover |  |
| Puncture · front-left tyre | Glance, in the banner only; the Cockpit's guidance tile now shows the steps after it ("Then …") | yes |
| Slow down. Stop safely. | Glance, in the banner only (as above) |  |
| Sedan · unit 8 | Glance (kept) |  |
| Sensors · last 2 min | Glance (kept) |  |
| Tyres · lowest FL | Glance "Tyres"; which tyre is lowest is in the hover |  |
| Record the next minute and replay it on stage, exactly as it happened. | Glance (kept) |  |
| The front-left tyre is losing pressure fast. Slow down and stop safely. | Glance (kept) |  |
| Health 26 /100 3 of 8 systems need attention | Glance (kept) |  |
| trim + 3 % | Glance (kept) |  |
| 4 / 34 psi | Glance (kept) |  |
| Engine · last 5 s | Glance (kept) |  |
| 2 of 2 models agree · Fused SVM, Fused ANN | Glance "2 of 2 models agree"; the model names are in the hover |  |
| Vs this car's normal | Glance (kept) |  |
| 2,192 rpm · One impulse per firing (faint lines). Knock rings after each; valve wear clicks once per cycle. | Glance "rpm · Raw vibration over 200 ms. Each firing is a spike." (the glossary hover) |  |
| · this second, knock band shaded | Removed: the knock band is labelled in the chart |  |
| Hear it, then see why: the signal pipeline, the detectors and the evidence. | Glance (kept) |  |

## Health check

Words on screen: 111 before → 91 after (18 % fewer).

| Visible text (before) | Level now | Repeat? |
|---|---|---|
| Sedan · unit 8 · | Glance (kept) |  |
| No data from the vehicle | Glance (kept) |  |
| Puncture · front-left tyre | Glance (kept) |  |
| Slow down. Stop safely. | Glance (kept) |  |
| X-ray view · drag to rotate | Glance (kept) |  |
| Sedan · unit 8 | Glance (kept) |  |
| ECU & fault codes | Glance (kept) |  |
| Fault codes stored for the workshop | Glance (kept) |  |
| Engine sound & vibration | Glance (kept) |  |
| Select a check to see which sensors it reads and how the verdict is reached. The car turns to that part. Results keep updating every second. | Glance shortened: "Select a check to see how it's judged. Results update every second." |  |
| · this second, knock band shaded | Removed: the knock band is labelled in the chart |  |

## Live drive

Words on screen: 176 before → 160 after (9 % fewer).

| Visible text (before) | Level now | Repeat? |
|---|---|---|
| Sedan · unit 8 · | Glance (kept) |  |
| Puncture · front-left tyre | Glance (kept) | yes |
| Slow down. Stop safely. | Glance (kept) |  |
| Streamed from the vehicle once a second. Dashed line: the hard limit the safety rules use. | Glance shortened: "Dashed line: the hard limit the safety rules use." |  |
| Alerts & guidance · newest first | Glance (kept) |  |
| Fault Nearest help on maps | Glance (kept) |  |
| The front-left tyre is losing pressure fast. Slow down and stop safely. | Glance (kept) |  |
| Pull over somewhere safe and fit the spare / call for help | Glance (kept) |  |
| Check Nearest help on maps | Glance (kept) |  |
| Engine knocking under load. Avoid hard acceleration and have it checked. | Glance (kept) |  |
| Ease off. Shift up. | Glance (kept) |  |
| Fill the recommended octane next time | Glance (kept) |  |
| Persistent knock damages pistons: get it checked | Glance (kept) |  |
| · this second, knock band shaded | Removed: the knock band is labelled in the chart |  |

## Signature lab › Live engine

Words on screen: 693 before → 358 after (48 % fewer).

| Visible text (before) | Level now | Repeat? |
|---|---|---|
| Warm engine · mid band, 1,800–2,600 rpm | Glance, shortened: "Warm engine · 1,800–2,600 rpm"; the band name is in the hover |  |
| No data from the vehicle | Glance (kept) |  |
| Puncture · front-left tyre | Glance (kept) |  |
| Slow down. Stop safely. | Glance (kept) |  |
| Why · where · what next | Glance (kept) |  |
| Even firing, nothing ringing. | Hover / Details (glossary) |  |
| Sharp ringing at 5.5–8 kHz after firings. | Glance (kept) |  |
| One cylinder skips: the crank slows once per cycle. | Hover / Details (glossary) |  |
| A click once per engine cycle, 4–7 kHz. | Hover / Details (glossary) |  |
| Impacts repeating at a bearing-defect rate. | Hover / Details (glossary) |  |
| A narrow tone near 3 kHz. | Hover / Details (glossary) |  |
| Strong vibration at crank speed. | Hover / Details (glossary) |  |
| 2/2 models · ≥ 1 s | Glance: "2 of 2 models · confirmed 1 s ago" (the readout moved to Evidence; ≥ dropped) |  |
| Ease off. Shift up. | Glance (kept) |  |
| Largest fault share of the 2 models' vote ( Fused SVM, Fused ANN ), averaged over 5 s. A fault is confirmed at 0.50 or more for 2 s in a row. | Details (Detectors › Classifier) |  |
| Deviation from this car's normal | Glance "Deviation"; the long name is the hover |  |
| RMS of the 5 largest feature z-scores against what this car sounded like when healthy (max 10). Normal for warm engine · mid band, 1,800–2,600 rpm , learned fro… | Details (Detectors › Deviation); the learned count moved to Evidence |  |
| The classifier confirmed knock while the deviation stays under its line. They measure different things, so both can be true. | Glance, one live sentence: "Knock confirmed. The sound is still within this car's normal range." |  |
| 2 / 2 models | Removed (KPI strip: repeated the Diagnosis line) |  |
| 1 s engine knocking | Removed (KPI strip: repeated the onset under the headline) |  |
| Model votes · this second | Glance "Model votes"; the fault share is in Detectors only |  |
| 03 / Engine cycle | Glance "Engine cycle" (no numbering) |  |
| estimated · cylinder mapping unavailable | Glance chip "Estimated"; the reason is in the hover |  |
| The four firings look alike (within 3 dB). | Glance (kept) | yes |
| Energy per 6° of crank from the first 200 ms of this second (4 kHz), folded with rpm; 0° = the first firing found. F1–F4: firings in order, with mean crank-spee… | Details (Engine cycle) |  |
| 04 / Evidence · energy in the knock band against this car's normal | Glance "Evidence · energy in the knock band against this car's normal" (no numbering) |  |
| No normal yet for mid band, 1,800–2,600 rpm (0 / 10 healthy s). | Glance, once: "Still learning normal at this speed (0 of 10 s)." |  |
| Learning this car's normal · 0 / 10 healthy s in warm engine · mid band, 1,800–2,600 rpm . The band appears once it has. | Removed (repeated the line above) |  |
| knock band 5.5–8 kHz | Glance (kept) |  |
| Welch PSD · Hann 1024 samples (42.7 ms), 50% overlap · 1 s at 24 kHz · Δf 23.4 Hz. | Hover / Details (glossary) |  |
| 05 / Why · where · what next | Glance "Why · where · what next" (no numbering) |  |
| Sharp 5.5-8 kHz ringing just after firings: fuel is detonating instead of burning. | Glance (kept) |  |
| Not yet: No normal yet for mid band, 1,800–2,600 rpm (0 / 10 healthy s). | Glance shortened: "Not yet: still learning normal." |  |
| Where in the cycle | Glance (kept) |  |
| Confirmed at least 1 s ago, first time since this page opened. | Glance "First time since this page opened." (the onset itself is under the headline only) |  |
| Fill the recommended octane next time · Persistent knock damages pistons: get it checked | Glance (kept) |  |
| Throttle against rpm, this session. Grey: where the models called it healthy (backend history, 15 min). Dots: seconds a fault was confirmed (since this page ope… | Hover / Details (glossary) |  |
| 06 / Timeline · last 3 min | Glance "Timeline · last 3 min" |  |
| Drag, or focus and use ← →, to inspect a past second | Glance shortened: "Drag, or use ← →, to look back." |  |
| The alarm follows the classifier: a fault is confirmed when one class holds 0.50 or more of the 5 s vote for 2 s in a row (red or amber bar). The deviation is a… | Details (Timeline) |  |
| Where the energy sits. Knock lifts the 5.5–8 kHz band; belt squeal is a narrow tone at 2.5–3.5 kHz. | Hover / Details (glossary) |  |
| Spectrum · this second, knock band shaded | Glance "Spectrum" |  |

## Insights

Words on screen: 168 before → 136 after (19 % fewer).

| Visible text (before) | Level now | Repeat? |
|---|---|---|
| Sedan · unit 8 · | Glance (kept) |  |
| Puncture · front-left tyre | Glance (kept) |  |
| Slow down. Stop safely. | Glance (kept) |  |
| False-alarm days · fixed | Glance (kept) |  |
| Alarms before any fault existed | Glance (kept) |  |
| False-alarm days · adaptive | Glance (kept) |  |
| Seasons and ageing absorbed | Glance (kept) |  |
| Detection delay · adaptive | Glance (kept) |  |
| From the first sign of valve wear | Glance (kept) |  |
| Cold start · anomaly score | Glance (kept) |  |
| Warm idle · anomaly score | Glance (kept) |  |
| Ambient temperature · summer → winter | Glance (kept) |  |
| One simulated car over 240 days. The fixed baseline false-alarms as winter cold starts get noisier; the adaptive one stays quiet until valve wear begins on day … | Glance "One simulated car over 240 days." + Details |  |
| · this second, knock band shaded | Removed: the knock band is labelled in the chart |  |

## Evidence

Words on screen: 1670 before → 1144 after (31 % fewer).

| Visible text (before) | Level now | Repeat? |
|---|---|---|
| Sedan · unit 8 · | Glance (kept) |  |
| Puncture · front-left tyre | Glance (kept) |  |
| Slow down. Stop safely. | Glance (kept) |  |
| Hugging Face RashmiKarunarathne/MyDataSet (real engine recordings, 48 kHz) · 321 recordings, 3869 one-second windows · 5-fold cross-validation grouped by record… | Details (Real engine sound); glance "321 real recordings, each tested by models that never heard it." |  |
| ± 2.4 across folds, per 1 s window | Glance (kept) |  |
| all four classes weighted equally | Glance (kept) |  |
| window probabilities averaged per recording | Glance (kept) |  |
| Healthy flagged as a fault | Glance (kept) |  |
| per recording, SVM; 12.6% per window | Glance (kept) |  |
| Every model · held out by recording | Glance (kept) |  |
| Healthy FPR · win / rec | Glance (kept) |  |
| ANN (MLP + softmax) | Glance (kept) |  |
| CNN v2 (SpecAugment, class-weighted, early stop, 3 seeds) | Glance (kept) |  |
| Ensemble (mean of SVM, Softmax, ANN, CNN) | Glance (kept) |  |
| SVM · per class (per window, mean over folds) | Glance (kept) |  |
| Confusion · windows, all folds pooled | Glance (kept) |  |
| CNN, old vs improved. Adding SpecAugment, a class-weighted loss, early stopping on a held-out set of training recordings and the average of 3 seeds raised the C… | Glance one line ("83.3% → 87.7%, likely but not proven better.") + Details |  |
| Answer only when confident · coverage vs accuracy | Glance (kept) |  |
| Each point is one confidence threshold (0.30 to 0.95) on the held-out recordings: the share it answers, and how good those answers are. Below the threshold the … | Details; glance "Each point is one confidence threshold." |  |
| Healthy FPR on answered | Glance (kept) |  |
| healthy FPR target 5% | Glance (kept) |  |
| The curve describes every threshold; it was not used to choose one. per outer fold, inner 3-fold split grouped by recording on that fold's training recordings o… | Details (Answer only when confident) |  |
| Ensemble (mean of SVM, Softmax, ANN, CNN) · per recording | Glance (kept) |  |
| Thresholds picked per fold without seeing its test recordings: 0.84, 0.90, 0.94, 0.82 . “Before” answers everything. An unsure healthy recording is not an alarm… | Details; glance keeps "An unsure healthy recording is not an alarm." |  |
| Closing the sim-to-real gap · tested on real recordings | Glance (kept) |  |
| Real test · sim training (b–e) | Glance (kept) |  |
| 5 grouped folds; 1000 simulated windows per training set. ↑ better than (a), ↓ worse, = within 0.005. | Details; glance keeps "↑ better than (a), ↓ worse, = within 0.005." |  |
| ( a ) real only: trained on the fold's real training recordings (the baseline to beat) | Glance shortened to the clause before the brackets; full text in Details |  |
| ( b ) simulator only, plain generator (zero-shot) | Glance shortened to the clause before the brackets; full text in Details |  |
| ( c ) simulator only, domain-randomised (zero-shot); background bank = healthy windows of the fold's training recordings | Glance shortened to the clause before the semicolon; full text in Details |  |
| ( d ) CNN pretrained on randomised simulator spectrograms, fine-tuned on the fold's real training windows (6 epochs, lr 5e-4) | Glance shortened to the clause before the brackets; full text in Details |  |
| ( e ) feature models trained on real training windows + randomised simulator windows | Glance (kept) |  |
| Independent engine models and DSP cross-check | Glance (kept) |  |
| Engines we did not build (MathWorks) or built separately in MATLAB; the detector ran on them blind. | Glance shortened: "Engines we didn't build, or built separately; the detector ran on them blind." |  |
| misfires detected · 2 false alarms in 71 healthy strokes | Glance (kept) |  |
| Signature features re-done in MATLAB | Glance (kept) |  |
| agree to 6e-14 (worst: log_rms) | Glance (kept) |  |
| misfires detected over 84 runs · cylinder named 100.0% | Glance (kept) |  |
| MathWorks Powertrain Blockset example autoblkSICoreOBDMisfire (Simulink), 1 s at 2841 rpm, misfires injected on cylinder 3 | Glance: the source name only; the run details in Details |  |
| 11 / 11 detected, 2 false alarms in 71 healthy strokes; misfiring stroke -23 rpm vs 1 healthy | Glance (kept) |  |
| matlab/crank_sim.m (ode45 crankshaft dynamics, 4-cyl, firing order 1-3-4-2) | Glance: the file name only; the method in Details |  |
| 100.0% detected, cylinder named 100.0% | Glance (kept) |  |
| 28 features on 60 windows; worst relative difference 6.0e-14 | Glance (kept) |  |
| Adaptive baseline on real driving | Glance (kept) |  |
| Real trips + injected faults | Glance (kept) | yes |
| carOBD (Toyota Etios, real OBD-II, 1 Hz, 129 trips). 42% of trips teach the baseline; 18% (calibration) choose each method's settings and set its threshold so <… | Details; glance "Real trips, faults injected in software, held-out trips scored once." |  |
| Healthy trips with a false alarm · adaptive | Glance (kept) |  |
| 35 held-out real trips | Glance (kept) |  |
| Healthy trips with a false alarm · fixed | Glance (kept) |  |
| same trips, one fixed baseline for every trip | Glance (kept) |  |
| Learning / calibration / test trips | Glance (kept) |  |
| Every injected fault · detection on held-out trips | Glance (kept) |  |
| Fault (injected from minute 3) | Glance (kept) |  |
| MAP sensor drift and timing retard are mostly missed by both methods at these thresholds. | Glance (kept) |  |
| Cross-sensor residuals · before → after | Glance (kept) |  |
| map_kpa ~ gradient boosting(rpm, throttle_pct, iat_c), fitted on the learning trips' rows; timing_deg ~ gradient boosting(rpm, engine_load, coolant_c), fitted o… | Details; glance "Each sensor predicted from the others; a big miss counts as a fault sign." |  |
| Healthy trips with a false alarm | Glance (kept) |  |
| map sensor drift detected | Glance (kept) |  |
| Bearing test rig (motor), known-easy benchmark | Glance (kept) |  |
| CWRU bearing data center, 12 kHz drive end, faults 0.007" and 0.021" · leave-one-motor-load-out: train on 3 loads, test on the 4th, all 4 rotations averaged. A … | Details; glance "A motor rig, not an engine; listed for completeness." |  |
| Simulator results (upper bound) | Glance (kept) |  |
| Generator and features were designed together, so these numbers are optimistic. | Glance (kept) |  |
| 1680 training windows, 420 test windows; split by car: cars 0-7 train, cars 8-9 test . | Glance "1680 training windows, 420 test windows." + Details (the split) |  |
| Trained on the simulator only, tested on real engine sound (zero-shot) | Glance (kept) |  |
| Multivariable fusion: microphone + accelerometer + OBD | Glance (kept) |  |
| by car: cars 0-7 train, cars 8-9 test (as train.py) · 420 test windows per condition · live model: mic+accel+obd SVM (feature fusion) | Details (Fusion); glance "Simulator only: upper bounds, not real-world accuracy." |  |
| Ablation · test cars | Glance (kept) |  |
| late fusion · SVM per modality + LR stacker | Glance (kept) |  |
| Bold: best per column. per-modality SVM probabilities -> logistic regression fitted on 4-fold out-of-fold probabilities grouped by training car . | Glance "Bold: best per column."; the stacker method in Details |  |
| Simulator evidence only: the generator, both sensor paths and the OBD effects were written by us, and the same code generates training and test cars, so these a… | Details (Fusion) |  |
| Robustness: one condition changed at a time | Glance (kept) |  |
| Test cars 8 and 9 · 12 windows per class per car per condition · models/*.joblib + cnn.pt (train.py, cars 0-7) and models/fusion (train_fusion.py) | Details (Robustness); glance "Simulator only: sensitivity inside our own physics model." |  |
| Models × conditions ( noise, severity, rpm, coolant, gain ) | Glance (kept) |  |
| Trained on plain sim | Glance (kept) |  |
| Trained on randomised sim | Glance (kept) |  |
| Defaults unless swept: noise ×1, severity 0.4–1.0, rpm 750–4000, train.py’s coolant mix, gain 0 dB. | Details (Robustness) |  |
| Simulator only: test cars 8-9 come from the same generator as the training cars, so this measures sensitivity to each factor inside our own physics model, not r… | Details (Robustness) |  |
| · this second, knock band shaded | Removed: the knock band is labelled in the chart |  |
