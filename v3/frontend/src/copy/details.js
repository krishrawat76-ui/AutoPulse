// Each page's Details drawer (spec 5B B4): the sections, in page order, and the glossary terms whose full text
// (`detail`) each one holds. A card's Details button opens its section; a hover card's "Details →" opens the drawer
// at that term. `render` names live content the drawer draws itself (the model tables).
// Pure data: the node tests check every term here has a glossary entry with a detail.

export const DETAILS = {
  signatures: [
    { id: 'detectors', title: 'Detectors', terms: ['classifier', 'deviation', 'faultShare', 'fusedModels'] },
    { id: 'models', title: 'Model details', terms: [], render: 'models' },
    { id: 'cycle', title: 'Engine cycle', terms: ['engineCycle'] },
    { id: 'evidence', title: 'Evidence', terms: ['evidence', 'learned'] },
    { id: 'scatter', title: 'Operating point', terms: ['scatter'] },
    { id: 'timeline', title: 'Timeline', terms: ['timeline'] },
    { id: 'signals', title: 'Signals', terms: ['waveform', 'spectrum', 'spectrogram', 'envelope', 'orders', 'crank'] },
    { id: 'sensors', title: 'Sensors', terms: ['mic', 'accel', 'engineState'] },
  ],
};
