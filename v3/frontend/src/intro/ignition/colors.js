// The ignition intro's health colours (spec 5A §5): the lamps, beams, floor spill and mist light take the colour of
// the same severity rung the cockpit headline uses (copy/ladder.js). Knock is "moderate", so amber; red only for
// "Stop safely". Pure, no React or three.js.
import { HEADLINE, RUNGS } from '../../copy/ladder.js';

const fog = (r, g, b) => `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  2.3 0 0 0 -0.82`;

/** core / tube / bloom per spec §5, plus the mockup's floor, beam and beam-fog values. */
export const IGNITION_COLORS = {
  none: { core: '#FFFFFF', tube: '#E6EEFF', bloom: '#C9DBFF', floor: 'rgba(205,220,255,.10)', beam: 'rgba(214,226,255,.22)', fogMatrix: fog(0.86, 0.9, 1) },
  advisory: { core: '#F6F1FF', tube: '#B9A2FF', bloom: '#8461FF', floor: 'rgba(132,97,255,.12)', beam: 'rgba(150,118,255,.24)', fogMatrix: fog(0.62, 0.5, 1) },
  warning: { core: '#FFFCE6', tube: '#FFE24A', bloom: '#FFC21A', floor: 'rgba(255,194,26,.12)', beam: 'rgba(255,200,60,.24)', fogMatrix: fog(1, 0.8, 0.25) },
  critical: { core: '#FFD9D2', tube: '#FF3326', bloom: '#FF1608', floor: 'rgba(255,40,24,.14)', beam: 'rgba(255,46,28,.28)', fogMatrix: fog(1, 0.2, 0.12) },
};

/** The colour set for a rung ('moderate' shares warning's amber); unknown or missing -> none. */
export function ignitionColors(rung) {
  const key = rung === 'moderate' ? 'warning' : RUNGS.includes(rung) ? rung : 'none';
  return { ...IGNITION_COLORS[key], word: HEADLINE[RUNGS.includes(rung) ? rung : 'none'] };
}
