// The landing's one refracting glass element: "Launch dashboard" (a main action). Same library and the same gate as the
// dashboard (lib/refraction.js): Chromium only, and off with ?glass=solid, ?noglass or ?refract=off.
import { useRefraction } from '@zakisheriff/liquid-glass';
import type { RefObject } from 'react';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const REFRACTS = /Chrom(e|ium)\/|Edg\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
  && q.get('glass') !== 'solid' && !q.has('noglass') && q.get('refract') !== 'off';

export function useRefract(ref: RefObject<HTMLElement | null>): void {
  useRefraction(ref, { kind: 'surface', strength: 0.6, bezel: 16, thickness: 22 }, REFRACTS);
}
