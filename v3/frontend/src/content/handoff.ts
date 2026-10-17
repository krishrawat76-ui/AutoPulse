// The landing → dashboard hand-off (TorqueTwin v4, spec 02): the landing ends on two glowing dots and the
// dashboard starts black with two dots in exactly the same pixels, which become the car's headlights.
// One definition, read by both pages.

export const HANDOFF = {
  y: 0.56,                    // of the viewport height
  dx: 0.085,                  // each dot's distance from the centre, of the viewport width
  record: 'tt-intro',         // sessionStorage: { at, dots, w, h }, written right before navigating
  played: 'tt-intro-played',  // sessionStorage: the full intro has played in this browser session
  param: 'intro',             // /dashboard?intro=1
};

/** The two dots' centres in CSS px for a viewport. */
export function handoffDots(w: number, h: number): [number, number][] {
  const y = HANDOFF.y * h;
  return [[w * (0.5 - HANDOFF.dx), y], [w * (0.5 + HANDOFF.dx), y]];
}
