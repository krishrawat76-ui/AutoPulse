// One glossary for the whole dashboard (spec 5B Part B). Every piece of information has three levels, each in one
// place: the glance (a label of 3 words or less on the card), the hover (1-2 plain sentences, this file's `hover`)
// and the detail (the full technical text, shown in the page's Details drawer, this file's `detail`).
// Entries: { id, label, hover, detail?, see? }. `label`, `hover` and `detail` may be functions of `vars` so live
// numbers stay live (the deviation line, the model names). Pure data, no React: the node tests read it too.

const fmtThr = (v) => (v?.threshold ?? 3.5);

const ENTRIES = [
  // ------------------------------------------------------------------ detectors
  {
    id: 'classifier', label: 'Classifier',
    hover: 'The models that recognise known faults by their sound. This one raises the alarm.',
    detail: (v) => `Largest fault share of the ${v?.total ?? 2} models' vote${v?.names?.length ? ` (${v.names.join(', ')})` : ''}, averaged over 5 s. A fault is confirmed at 0.50 or more for 2 s in a row. On the timeline: the non-healthy share, 5 s mean; the bar marks the seconds a fault was confirmed (red or amber).`,
    see: ['faultShare', 'fusedModels'],
  },
  {
    id: 'deviation', label: 'Deviation',
    hover: 'How different this car sounds from its own healthy normal. On its own it only raises an advisory.',
    detail: (v) => `RMS of the 5 largest feature z-scores against what this car sounded like when healthy (max 10). Normal is learned for each engine state${v?.context ? ` (now ${v.context})` : ''}. It is a second, independent detector: on its own it only raises an advisory (violet bar on the timeline), never an alarm.`,
    see: ['devLine', 'engineState'],
  },
  {
    id: 'fusedModels', label: 'Fused SVM, Fused ANN',
    hover: 'Two models that listen to the microphone and the vibration sensor together. Live driving uses these two.',
    detail: 'An SVM (support vector machine) and an ANN (a small neural network), each trained on the microphone and accelerometer features together. Each votes on every second; the vote is averaged over the models, then over the last 5 s.',
  },
  {
    id: 'faultShare', label: 'Fault share',
    hover: 'How much of the vote went to the leading fault. 0.50 or more for 2 s confirms it.',
    detail: 'The largest 5 s share of any fault class: the number the backend compares with 0.50. The alarm follows the classifier: a fault is confirmed when one class holds 0.50 or more of the 5 s vote for 2 s in a row.',
  },
  { id: 'agreement', label: 'Models agree', hover: 'How many models picked the same fault.' },
  {
    id: 'devLine', label: (v) => `${fmtThr(v)} line`,
    hover: 'Above this for 3 s, the car sounds unusual and you get an advisory.',
  },
  {
    id: 'alarmLine', label: '0.50 line',
    hover: 'A fault share at or above this for 2 s confirms the fault and raises the alarm.',
  },
  // ------------------------------------------------------------------ signals
  { id: 'knockBand', label: 'Knock band', hover: '5.5–8 kHz, where engine knock rings. Shaded on the spectrum.' },
  {
    id: 'spectrum', label: 'Spectrum',
    hover: 'How loud each pitch is, this second. Peaks are the engine\'s tones.',
    detail: 'Where the energy sits. Knock lifts the 5.5–8 kHz band; belt squeal is a narrow tone at 2.5–3.5 kHz. Welch PSD · Hann 1024 samples (42.7 ms), 50% overlap · 1 s at 24 kHz · Δf 23.4 Hz.',
  },
  {
    id: 'spectrogram', label: 'Spectrogram',
    hover: 'The spectrum over time. A fault shows as a stripe that stays.',
    detail: 'How the spectrum changes inside one second. This image is what the CNN (a convolutional neural network) looks at.',
  },
  {
    id: 'orders', label: 'Orders',
    hover: 'Pitch measured in multiples of engine speed, so a fault stays put as rpm changes.',
    detail: 'Energy at multiples of crank speed, linear amplitude. 0.5× rises with misfire, 1× with imbalance; 2× is normal firing.',
  },
  {
    id: 'waveform', label: 'Waveform',
    hover: 'Raw vibration over 200 ms. Each firing is a spike.',
    detail: 'First 200 ms of the window, every 6th sample (4 kHz, not anti-alias filtered: high-frequency ringing appears folded). One impulse per firing.',
  },
  {
    id: 'envelope', label: 'Envelope',
    hover: 'How often impacts repeat. A worn bearing shows as a peak at its own rate.',
    detail: 'Hilbert envelope of 2–7.5 kHz · 0–399 Hz in 1 Hz steps · normalised to its peak. A bearing defect shows as a peak at its defect frequency.',
  },
  {
    id: 'engineCycle', label: 'Engine cycle',
    hover: 'Two crank turns: all four cylinders fire once. Estimated from the sound, so cylinders can\'t be named.',
    detail: (v) => `Energy per 6° of crank from the first 200 ms of this second (4 kHz), folded with rpm; 0° = the first firing found. F1–F4: firings in order, with mean crank-speed change. No crank or cam reference in the stream, so cylinders can't be named.${v?.base ? ` Band: normal per firing, ${v.base} healthy s${v.context ? ` (${v.context})` : ''}.` : ' Still learning this car\'s normal per firing.'}`,
  },
  { id: 'firings', label: 'F1–F4', hover: 'The four firings of one engine cycle, in the order they fire.' },
  { id: 'estimated', label: 'Estimated', hover: 'Worked out from the sound alone, without a crank or cam sensor.' },
  {
    id: 'engineState', label: 'Engine state',
    hover: 'Normal is learned separately for each temperature and rpm range, e.g. "warm · 1,800–2,600 rpm".',
    detail: 'The rpm ranges are idle (under 1,000 rpm), low band (1,000–1,800), mid band (1,800–2,600) and high band (2,600 and up). Cold means under 60 °C.',
  },
  {
    id: 'learned', label: 'Healthy seconds',
    hover: 'How many seconds of healthy driving this car\'s normal is built from, for this engine state.',
    detail: 'Normal = mean ± 2σ of the seconds the models called healthy, for this engine state, learned in this browser. 10 s are needed before a band shows.',
  },
  {
    id: 'normalBand', label: 'Normal band',
    hover: 'The shaded band is this car\'s healthy range at this engine state. Anything above it is shaded warm.',
  },
  // ------------------------------------------------------------------ verdict and actions
  { id: 'advisory', label: 'Advisory', hover: 'Something sounds unusual, but no known fault is confirmed. Keep an ear out.' },
  { id: 'onset', label: 'Since onset', hover: 'How long the fault has been confirmed.' },
  { id: 'markServiced', label: 'Mark serviced', hover: 'Tell AutoPulse the car was just serviced, so it relearns what normal sounds like.' },
  { id: 'acknowledge', label: 'Acknowledge', hover: 'You\'ve seen this alarm. It stays on screen until the problem clears.' },
  { id: 'guidance', label: 'Guidance', hover: 'What to do now, step by step.' },
  { id: 'health', label: 'Health', hover: '100 is all normal. The number always sits in the band of the headline\'s severity.' },
  {
    id: 'stethoscope', label: 'Stethoscope',
    hover: 'Listen to the engine with your microphone, or upload a clip. Four models judge every second.',
  },
  { id: 'illustrative', label: 'Illustrative data', hover: 'The vehicle laptop simulates this car\'s sensors. The models and the screens are real.' },
  // ------------------------------------------------------------------ sensors (the pins)
  { id: 'mic', label: 'Microphone', hover: 'Listens to the engine bay.', detail: 'Engine sound.' },
  { id: 'accel', label: 'Accelerometer', hover: 'A vibration sensor on the engine, read 24,000 times a second.', detail: 'On the block, 24 kHz.' },
  { id: 'crank', label: 'Crank speed', hover: 'How fast the crankshaft turns, tick by tick.', detail: 'Speed change on every firing. A misfiring cylinder stops pushing, so the crank slows on its turn.' },
  { id: 'belt', label: 'Belt and pulley', hover: 'The accessory drive at the front of the engine: the belt and the pulleys it turns.' },
  // ------------------------------------------------------------------ Signature lab cards
  { id: 'modelVotes', label: 'Model votes', hover: 'Each model\'s vote this second. A bigger dot is a bigger share.' },
  {
    id: 'evidence', label: 'Evidence', hover: 'The one chart that proves the diagnosis, against this car\'s normal.',
    detail: (v) => [v?.caption, v?.normal].filter(Boolean).join(' ')
      || 'Normal = mean ± 2σ of the seconds the models called healthy, for this engine state, learned in this browser.',
  },
  { id: 'scatterHealthy', label: 'Healthy area', hover: 'Grey: where the models called it healthy (the backend\'s last 15 min).' },
  { id: 'scatterTrail', label: 'Last 15 s', hover: 'The bright dot is now; the line is where the engine was over the last 15 s.' },
  {
    id: 'scatter', label: 'Operating point',
    hover: 'Throttle against rpm, this session.',
    detail: 'Throttle against rpm, this session. Grey: where the models called it healthy (backend history, 15 min). Dots: seconds a fault was confirmed (since this page opened). Bright dot and trail: the last 15 s. When the action says to ease off, an arrow shows which way that moves the operating point.',
  },
  {
    id: 'timeline', label: 'Timeline',
    hover: 'Both detectors over the last 3 minutes, on one time axis.',
    detail: 'The top lane is the deviation from this car\'s normal against its own line (it can only raise an advisory). The bottom lane is the classifier: its non-healthy share and, underneath, the seconds it actually confirmed a fault (that is what raises the alarm). Dragging on either lane, or the arrow keys, picks a past second for every evidence view; Esc returns to live.',
  },
  // ------------------------------------------------------------------ Cockpit sensors (short lane labels)
  { id: 'coolant', label: 'Coolant', hover: 'Engine coolant temperature. Normal when warm is about 85–100 °C.' },
  { id: 'oilPressure', label: 'Oil pressure', hover: 'Pressure in the oil system. It rises with engine speed; a drop is urgent.' },
  { id: 'battery', label: 'Battery', hover: 'System voltage. About 14 V with the engine running means it is charging.' },
  { id: 'fuelTrim', label: 'Fuel trim', hover: 'How much the engine corrects its fuel mix. Near 0 % is normal; large values point to a leak.' },
  { id: 'tyres', label: 'Tyres', hover: (v) => `The lowest tyre pressure of the four${v?.which ? `, now ${v.which}` : ''}.` },
  { id: 'recognition', label: 'Engine · last 5 s', hover: 'What the models hear in the engine, voted over the last 5 s.' },
  // ------------------------------------------------------------------ other tabs (Health check, Insights, Evidence)
  { id: 'obd', label: 'OBD-II', hover: 'The car\'s own diagnostic port. AutoPulse reads speed, temperatures and voltages from it.' },
  { id: 'pid', label: 'PID', hover: 'The number of one OBD-II reading, e.g. PID 05 is coolant temperature.' },
  { id: 'abs', label: 'ABS', hover: 'The anti-lock brakes. Their wheel-speed sensors also show a tyre losing pressure.' },
  { id: 'imu', label: 'IMU', hover: 'A motion sensor: it measures how the car accelerates and turns.' },
  { id: 'tpms', label: 'TPMS', hover: 'The tyre-pressure monitor: one pressure sensor in each wheel.' },
  { id: 'map', label: 'MAP sensor', hover: 'Measures the air pressure in the intake, which tells the engine how much air it gets.' },
  { id: 'cnn', label: 'CNN', hover: 'A neural network that reads the spectrogram as an image.' },
  { id: 'macroF1', label: 'Macro F1', hover: 'One score from 0 to 1 for how well every class is caught, each class counted equally.' },
  { id: 'fpr', label: 'Healthy FPR', hover: 'How often a healthy engine is wrongly called faulty. Lower is better.' },
  { id: 'dsp', label: 'DSP', hover: 'Signal processing: the maths that turns raw vibration into features.' },
  { id: 'matlab', label: 'MATLAB', hover: 'Engineering software, used here to rebuild the features and engine models independently.' },
  { id: 'stft', label: 'STFT', hover: 'A spectrum taken over short, sliding slices of time: how a spectrogram is made.' },
  { id: 'dc', label: 'DC offset', hover: 'A constant shift in the signal, removed before analysis.' },
  { id: 'ecu', label: 'ECU', hover: 'The engine\'s computer. It reports fault codes and sensor readings over OBD-II.' },
  { id: 'rbf', label: 'RBF', hover: 'The kind of SVM used here: it draws curved boundaries between the faults.' },
  { id: 'mlp', label: 'MLP', hover: 'A small neural network of stacked layers: the ANN model.' },
  { id: 'lr', label: 'LR', hover: 'Logistic regression: the simplest model here, a straight-line boundary per fault.' },
  { id: 'cv', label: 'CV', hover: 'Cross-validation: train on part of the data, test on the rest, and repeat.' },
  { id: 'ci', label: 'CI', hover: 'Confidence interval: the range the true score is likely in.' },
  { id: 'cwru', label: 'CWRU', hover: 'Case Western Reserve University\'s public bearing-fault recordings, a standard test set.' },
  { id: 'frontLeft', label: 'FL', hover: 'Front-left: the tyre or wheel at the driver\'s front left.' },
];

// ---------------------------------------------------------------------- spec 5G: the five Signature lab charts
// The plain name of every measured signal the "furthest from normal" chart can show (ids from pages/lab/charts/features.js),
// with the technical word only in the hover. Lab-wide terms for the charts follow.
const FEATURE_WORDS = {
  overall_vibration: ['Overall vibration', 'Average strength of the engine block\'s vibration (RMS), taken from the spectrum\'s total power.'],
  knock_band_energy: ['Ringing in the knock band', 'Sound energy between 5.5 and 8 kHz, where knock rings (band energy).'],
  band_20_200: ['Deep rumble', 'The share of the sound below 200 Hz (band energy, 20–200 Hz).'],
  band_200_500: ['Low hum', 'The share of the sound between 200 and 500 Hz (band energy).'],
  band_500_1000: ['Low-mid tone', 'The share of the sound between 0.5 and 1 kHz (band energy).'],
  band_1000_2000: ['Mid tone', 'The share of the sound between 1 and 2 kHz (band energy).'],
  band_2000_3000: ['Upper-mid tone', 'The share of the sound between 2 and 3 kHz, where belt squeal starts (band energy).'],
  band_3000_4000: ['High tone', 'The share of the sound between 3 and 4 kHz (band energy).'],
  band_4000_5000: ['Very high tone', 'The share of the sound between 4 and 5 kHz, where valve ticking rings (band energy).'],
  band_5000_6000: ['Bright ringing', 'The share of the sound between 5 and 6 kHz (band energy).'],
  band_6000_7500: ['Sharp ringing', 'The share of the sound between 6 and 7.5 kHz (band energy).'],
  band_7500_10000: ['Top-end hiss', 'The share of the sound above 7.5 kHz (band energy).'],
  spectral_centroid_khz: ['Pitch of the engine sound', 'Where the sound\'s energy sits, low to high (spectral centroid).'],
  spectral_flatness: ['How hissy the sound is', 'High means an even hiss; low means a few strong tones (spectral flatness).'],
  'order_0.5': ['Beat at half speed', 'Strength of the sound that repeats once every two crank turns (the 0.5× engine order).'],
  'order_1.0': ['Beat at engine speed', 'Strength of the sound that repeats once per crank turn (the 1× engine order).'],
  'order_1.5': ['Beat at 1.5× speed', 'Strength of the sound that repeats three times every two crank turns (the 1.5× engine order).'],
  'order_2.0': ['Beat at twice speed', 'Strength of the sound that repeats twice per crank turn, the firing beat of four cylinders (the 2× engine order).'],
  'order_3.0': ['Beat at 3× speed', 'Strength of the sound that repeats three times per crank turn (the 3× engine order).'],
  'order_4.0': ['Beat at 4× speed', 'Strength of the sound that repeats four times per crank turn (the 4× engine order).'],
  crank_irregularity: ['Unevenness between firings', 'How much the crank speeds up and slows down between firings.'],
  crank_min_dip: ['Biggest slow-down', 'The deepest dip in crank speed after a firing, in rpm.'],
};
for (const [id, [label, hover]] of Object.entries(FEATURE_WORDS)) ENTRIES.push({ id: `feature.${id}`, label, hover });
export const FEATURE_TERMS = Object.keys(FEATURE_WORDS);

ENTRIES.push(
  {
    id: 'normalSpeed', label: 'Is this sound normal for this speed?',
    hover: 'The sound\'s strength at each pitch (the spectrum) against this car\'s own healthy normal at this engine speed.',
    detail: 'The line is this second\'s spectrum. The shaded band is the mean ± one spread of the spectra this browser has seen while the models called the car healthy, learned separately for each engine state (cold or warm, idle, low, mid or high rpm). Where the line rises above the band that stretch is coloured. It needs 10 healthy seconds in the engine state before the band is drawn.',
    see: ['spectrum', 'engineState'],
  },
  {
    id: 'furthest', label: 'What\'s furthest from normal right now',
    hover: 'The measured signals that sit furthest from this car\'s own normal, learned here from healthy seconds.',
    detail: 'Twenty-two signals measured from the spectrum, the engine-order amplitudes and the crank speed, each compared with its own normal in this engine state. These are measured in the browser; they are not the alarm\'s own scores, which the backend does not send. Signals that need the raw vibration (kurtosis, crest factor and similar) are not shown.',
    see: ['farFromNormal', 'deviation'],
  },
  {
    id: 'farFromNormal', label: 'how far from normal',
    hover: 'Measured in this car\'s usual spread at this speed (z-score).',
    detail: 'a bit higher or lower: 1 to 2.5 spreads from this car\'s average. much higher or lower: more than 2.5. Under 1 is normal and is not listed. The spread is the standard deviation of the healthy seconds learned in this engine state.',
  },
  {
    id: 'speedMap', label: 'Speed map',
    hover: 'Sound energy by engine speed and pitch (a Campbell diagram).',
    detail: 'The average spectrum at each engine speed (100 rpm steps) over this session, so each pitch is followed as the engine speeds up. Cells not yet visited stay empty. Pitch is on a log scale so the engine-order lines (1×, 2×, 4×) and the 5.5–8 kHz knock band both stay readable.',
    see: ['engineOrders', 'knockBand'],
  },
  { id: 'engineOrders', label: 'Engine-speed lines', hover: 'Sounds that rise and fall with engine speed, like firing and rotation.' },
  {
    id: 'learnedHere', label: 'Learned here',
    hover: 'Healthy seconds seen at this engine speed and throttle. Ten seconds counts as learned.',
    detail: 'A count of seconds the models called healthy in each engine-speed (500 rpm) and throttle (10 %) cell, over this car\'s session. Where it is still low, the detectors have little to compare with, so an alarm there is only advisory.',
  },
  {
    id: 'whatModelsThink', label: 'What the models think',
    hover: 'The share each model gives each possibility, combined (the ensemble probability).',
    detail: 'Each second, the models\' shares for each fault class are averaged and stacked to 100 %. The class confirmed as a fault is drawn in the status colour. Seconds with no data (engine off, link lost) are gaps: nothing is filled in.',
  },
);

// what each fault sounds like (the Signature lab's fault library)
const SOUND = {
  healthy: 'Even firing, nothing ringing.',
  knock: 'Sharp ringing at 5.5–8 kHz after firings.',
  misfire: 'One cylinder skips: the crank slows once per cycle.',
  valve_tick: 'A click once per engine cycle, 4–7 kHz.',
  bearing: 'Impacts repeating at a bearing-defect rate.',
  belt_squeal: 'A narrow tone near 3 kHz.',
  imbalance: 'Strong vibration at crank speed.',
};
const FAULT_LABEL = {
  healthy: 'Sounds normal', knock: 'Engine knocking', misfire: 'Misfiring', valve_tick: 'Valve ticking',
  bearing: 'Bearing whine', belt_squeal: 'Belt squealing', imbalance: 'Engine shaking',
};
for (const [k, hover] of Object.entries(SOUND)) ENTRIES.push({ id: `fault.${k}`, label: FAULT_LABEL[k], hover });

export const FAULT_SOUND = SOUND;
export const GLOSSARY = Object.fromEntries(ENTRIES.map((e) => [e.id, e]));

/**
 * Technical words and acronyms that can appear on screen, each with the glossary entry that explains it. The
 * jargon-coverage test fails on any acronym in the pages' text that is not here (or on the units allowlist).
 */
export const JARGON = {
  classifier: 'classifier', deviation: 'deviation', 'fault share': 'faultShare', 'z-score': 'deviation', RMS: 'deviation',
  'fused svm': 'fusedModels', 'fused ann': 'fusedModels', SVM: 'fusedModels', ANN: 'fusedModels',
  'knock band': 'knockBand', spectrum: 'spectrum', spectrogram: 'spectrogram', orders: 'orders', waveform: 'waveform',
  envelope: 'envelope', 'engine cycle': 'engineCycle', 'engine state': 'engineState', 'healthy s': 'learned',
  advisory: 'advisory', 'since onset': 'onset', 'mark serviced': 'markServiced', acknowledge: 'acknowledge',
  guidance: 'guidance', microphone: 'mic', accelerometer: 'accel',
  'crank speed': 'crank', stethoscope: 'stethoscope', PSD: 'spectrum', FFT: 'spectrum', 'model votes': 'modelVotes',
  'illustrative data': 'illustrative', OBD: 'obd', 'OBD-II': 'obd', PID: 'pid', ABS: 'abs', IMU: 'imu', TPMS: 'tpms',
  MAP: 'map', CNN: 'cnn', ECU: 'ecu', RBF: 'rbf', MLP: 'mlp', LR: 'lr', CV: 'cv', CI: 'ci', CWRU: 'cwru', FL: 'frontLeft', 'macro f1': 'macroF1', F1: 'firings', F2: 'firings', F3: 'firings', F4: 'firings', FPR: 'fpr', DSP: 'dsp', MATLAB: 'matlab', STFT: 'stft', DC: 'dc',
};

/** Units and everyday abbreviations that need no entry. */
export const UNITS = ['Hz', 'kHz', 'dB', 'rpm', 'RPM', 'km', 'ms', 'MB', 'CSV', 'JSON', 'WAV', 'PDF', 'OK', 'ID', 'UI', 'API', 'USB',
  'SUV', 'AI',
  // the printed report's column heads are upper-case words, not acronyms
  'ENG', 'BAT', 'RAD', 'FUEL', 'FRONT'];

const call = (x, vars) => (typeof x === 'function' ? x(vars ?? {}) : x);

/** The entry with its label, hover and detail resolved for these live values (null when the id is unknown). */
export function glossaryText(id, vars) {
  const e = GLOSSARY[id];
  if (!e) return null;
  return { id, label: call(e.label, vars), hover: call(e.hover, vars), detail: e.detail ? call(e.detail, vars) : null, see: e.see ?? [] };
}
