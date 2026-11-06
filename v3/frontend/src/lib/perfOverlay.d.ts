// Types for the landing page (TypeScript) side of lib/perfOverlay.js.
import type { WebGLRenderer } from 'three';

export function registerRenderer(gl: WebGLRenderer, opts?: { ownsReset?: boolean; name?: string }): void;
export function startPerfOverlay(): void;
