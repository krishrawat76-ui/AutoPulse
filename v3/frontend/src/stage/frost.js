// Spec 5M, step 3c: frost composited by the stage. The glass cards have no backdrop-filter (Chrome re-ran it on every
// live update under them); instead, each time the stage draws anyway, it draws a blurred copy of itself inside the cards'
// rounded rectangles, and the sharp scene everywhere else. Nothing runs while the stage rests.
//
//   1. copy the frame just drawn (one blit, only the region round the cards): no second render of the scene's ~200 draws
//   2. downsample it to 1/4 size (a 4x4 box)
//   3. a separable Gaussian at 1/4 size, horizontal then vertical (sigma = the glass's 16 CSS px)
//   4. composite into the canvas, inside the rects only (rounded-box distance, 1 px soft edge), with the blurred copy's
//      brightness soft-capped so headlights and the engine glow don't show through a card as bright smudges
//
// The canvas is transparent where there is no car (premultiplied alpha): blurred, that stays transparent, so the page's
// smooth gradient shows through the card as before. Blending is off for every pass: each writes what it computes.
import * as THREE from 'three';
import { MAX_RECTS } from './frostRects.js';

const MAX_TAPS = 16;
/** The glass's blur, CSS px (glass.css --g-blur). */
export const BLUR_CSS = 16;
/** The blurred copy's brightness cap (premultiplied luminance): linear to KNEE, easing to CAP; then a slight dim. */
export const KNEE = 0.45, CAP = 0.6, DIM = 0.92;
/** How strongly the blurred car shows under a card, by theme: in the light theme its lines are dark on a light page, which
 *  the brightness cap doesn't touch, so the copy is weakened (towards the page behind it) to keep dim text at 4.5:1. */
export const STRENGTH = { dark: 1, light: 0.6 };

/**
 * Bilinear Gaussian taps for sigma (texels): [offsets, weights], tap 0 at the centre, each further tap standing for two
 * neighbouring texels (sampled between them), so ~3 sigma of kernel costs ~1.5 sigma samples. Weights sum to 1 over
 * the centre plus both sides.
 */
export function gaussTaps(sigma) {
  const R = Math.max(1, Math.min(2 * (MAX_TAPS - 1), Math.ceil(3 * sigma)));
  const w = [];
  for (let i = 0; i <= R + 1; i++) w.push(i <= R ? Math.exp(-(i * i) / (2 * sigma * sigma)) : 0);
  let sum = w[0];
  for (let i = 1; i <= R; i++) sum += 2 * w[i];
  const off = [0], wt = [w[0] / sum];
  for (let i = 1; i <= R; i += 2) {
    const a = w[i], b = w[i + 1];
    off.push((i * a + (i + 1) * b) / (a + b));
    wt.push((a + b) / sum);
  }
  return [off, wt];
}

/** The brightness cap, in JS (the shader's softCap), for the tests. */
export function softCap(L) {
  if (L <= KNEE) return L;
  const span = CAP - KNEE;
  return KNEE + span * (1 - Math.exp(-(L - KNEE) / span));
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
  void main() {
    gl_FragColor = 0.25 * (texture2D(tSrc, vUv + vec2(-uPx.x, -uPx.y)) + texture2D(tSrc, vUv + vec2(uPx.x, -uPx.y))
                         + texture2D(tSrc, vUv + vec2(-uPx.x, uPx.y)) + texture2D(tSrc, vUv + vec2(uPx.x, uPx.y)));
  }`;

const BLUR = /* glsl */ `
  #define TAPS ${MAX_TAPS}
  uniform sampler2D tSrc; uniform vec2 uDir; uniform float uOff[TAPS]; uniform float uW[TAPS]; uniform int uN; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tSrc, vUv) * uW[0];
    for (int i = 1; i < TAPS; i++) {
      if (i >= uN) break;
      vec2 d = uDir * uOff[i];
      c += (texture2D(tSrc, vUv + d) + texture2D(tSrc, vUv - d)) * uW[i];
    }
    gl_FragColor = c;
  }`;

const COMP = /* glsl */ `
  #define RECTS ${MAX_RECTS}
  uniform sampler2D tSharp; uniform sampler2D tBlur; uniform vec2 uRes; uniform vec4 uRects[RECTS]; uniform float uRadii[RECTS];
  uniform int uCount; uniform float uMix; uniform float uStrength;
  float sdRound(vec2 p, vec2 b, float r) { r = min(r, min(b.x, b.y)); vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  float softCap(float L) { if (L <= ${KNEE.toFixed(3)}) return L; float s = ${(CAP - KNEE).toFixed(3)}; return ${KNEE.toFixed(3)} + s * (1.0 - exp(-(L - ${KNEE.toFixed(3)}) / s)); }
  void main() {
    vec2 f = gl_FragCoord.xy;
    float m = 0.0;
    for (int i = 0; i < RECTS; i++) {
      if (i >= uCount) break;
      m = max(m, clamp(0.5 - sdRound(f - uRects[i].xy, uRects[i].zw, uRadii[i]), 0.0, 1.0));
    }
    if (m <= 0.0) discard;
    vec2 uv = f / uRes;
    vec4 s = texture2D(tSharp, uv);
    vec4 b = texture2D(tBlur, uv);
    float L = dot(b.rgb, vec3(0.2126, 0.7152, 0.0722));
    if (L > 0.0001) b.rgb *= softCap(L) / L;
    b.rgb *= ${DIM.toFixed(3)};
    b *= uStrength;                                    // premultiplied: weaker = more of the page behind shows
    gl_FragColor = mix(s, b, m * uMix);
  }`;

const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, uniforms, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
});

/**
 * The frost pass for one renderer. render() after the scene has been drawn into the canvas; dispose() frees it all.
 * prepare() compiles its three programs in the background (parallel compile) and runs their first use, so the first
 * frost frame never stalls; `ready` is true once that is done, and render() does nothing before.
 */
export function createFrost(gl) {
  // one triangle over the whole target, drawn with an identity camera (the vertex shader ignores the matrices)
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(tri);
  mesh.frustumCulled = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = { set material(m) { mesh.material = m; }, render: (r) => r.render(mesh, cam), dispose: () => tri.dispose() };
  const tgt = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType });
  const A = tgt(), B = tgt();
  let sharp = null;                                    // the full-size copy of the frame
  let W = 0, H = 0, QW = 0, QH = 0, sigmaFor = -1;
  const down = mat(DOWN, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
  const blurU = { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uOff: { value: new Float32Array(MAX_TAPS) },
    uW: { value: new Float32Array(MAX_TAPS) }, uN: { value: 1 } };
  const blur = mat(BLUR, blurU);
  const compU = { tSharp: { value: null }, tBlur: { value: A.texture }, uRes: { value: new THREE.Vector2() },
    uRects: { value: Array.from({ length: MAX_RECTS }, () => new THREE.Vector4()) }, uRadii: { value: new Float32Array(MAX_RECTS) },
    uCount: { value: 0 }, uMix: { value: 1 }, uStrength: { value: 1 } };
  const comp = mat(COMP, compU);
  const size = new THREE.Vector2();
  const ctx = gl.getContext();

  function resize(w, h) {
    W = w; H = h;
    QW = Math.max(1, Math.ceil(w / 4)); QH = Math.max(1, Math.ceil(h / 4));
    sharp?.dispose();
    sharp = new THREE.FramebufferTexture(w, h);
    sharp.minFilter = sharp.magFilter = THREE.LinearFilter;
    gl.initTexture(sharp);
    A.setSize(QW, QH); B.setSize(QW, QH);
    down.uniforms.tSrc.value = sharp;
    compU.tSharp.value = sharp;
    compU.uRes.value.set(w, h);
    down.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  function pass(material, target, x, y, w, h) {
    quad.material = material;
    target.scissor.set(x, y, w, h);
    target.scissorTest = true;
    gl.setRenderTarget(target);
    quad.render(gl);
  }

  /**
   * rects: [{ x, y, w, h, r }] in CSS px (top-left origin), n of them; mix 0..1 fades the frost in and out; cssW/cssH
   * the canvas's CSS size; theme 'dark' | 'light' (STRENGTH).
   */
  function render(rects, n, mix, cssW, cssH, theme = 'dark') {
    gl.getDrawingBufferSize(size);
    if (size.x !== W || size.y !== H) resize(size.x, size.y);
    const k = W / cssW;                               // drawing-buffer px per CSS px
    const sigma = (BLUR_CSS * k) / 4;                 // in 1/4-size texels
    if (sigma !== sigmaFor) {
      sigmaFor = sigma;
      const [off, wt] = gaussTaps(sigma);
      blurU.uOff.value.fill(0); blurU.uW.value.fill(0);
      blurU.uOff.value.set(off); blurU.uW.value.set(wt);
      blurU.uN.value = off.length;
    }
    const R = Math.ceil(3 * sigma) + 2;               // 1/4 texels the blur reaches

    // the cards in drawing-buffer px (bottom-left origin), and their union
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const m = Math.min(n, MAX_RECTS);
    for (let i = 0; i < m; i++) {
      const b = rects[i];
      const bx0 = b.x * k, bx1 = (b.x + b.w) * k, by0 = H - (b.y + b.h) * k, by1 = H - b.y * k;
      compU.uRects.value[i].set((bx0 + bx1) / 2, (by0 + by1) / 2, (bx1 - bx0) / 2, (by1 - by0) / 2);
      compU.uRadii.value[i] = b.r * k;
      x0 = Math.min(x0, bx0); y0 = Math.min(y0, by0); x1 = Math.max(x1, bx1); y1 = Math.max(y1, by1);
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    if (!m || x1 <= x0 || y1 <= y0) return;
    compU.uCount.value = m;
    compU.uMix.value = mix;
    compU.uStrength.value = STRENGTH[theme] ?? 1;

    // the 1/4-size region the blur works in (the union plus its reach), and the full-size region it reads
    const qx0 = Math.max(0, Math.floor(x0 / 4) - R), qy0 = Math.max(0, Math.floor(y0 / 4) - R);
    const qx1 = Math.min(QW, Math.ceil(x1 / 4) + R), qy1 = Math.min(QH, Math.ceil(y1 / 4) + R);
    const cx0 = qx0 * 4, cy0 = qy0 * 4, cw = Math.min(W, qx1 * 4) - cx0, ch = Math.min(H, qy1 * 4) - cy0;

    const autoClear = gl.autoClear;
    gl.autoClear = false;
    // 1. copy the frame just drawn (the canvas's default framebuffer, still bound) into the same place in `sharp`
    gl.setRenderTarget(null);
    gl.state.bindTexture(ctx.TEXTURE_2D, gl.properties.get(sharp).__webglTexture);
    ctx.copyTexSubImage2D(ctx.TEXTURE_2D, 0, cx0, cy0, cx0, cy0, cw, ch);
    gl.state.unbindTexture();
    // 2.-3. downsample, blur horizontally, then vertically (A -> B -> A)
    const qw = qx1 - qx0, qh = qy1 - qy0;
    pass(down, A, qx0, qy0, qw, qh);
    blurU.tSrc.value = A.texture; blurU.uDir.value.set(1 / QW, 0);
    pass(blur, B, qx0, qy0, qw, qh);
    blurU.tSrc.value = B.texture; blurU.uDir.value.set(0, 1 / QH);
    pass(blur, A, qx0, qy0, qw, qh);
    // 4. into the canvas, inside the union only (setScissor takes CSS px, bottom-left origin)
    gl.setRenderTarget(null);
    gl.setScissorTest(true);
    gl.setScissor(x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k);
    quad.material = comp;
    quad.render(gl);
    gl.setScissorTest(false);
    gl.autoClear = autoClear;
  }

  const api = { ready: false, prepared: null, render: (...a) => { if (api.ready) render(...a); }, dispose, prepare };
  /** Compile the passes as they will draw (the blur passes into a target, the composite onto the canvas), then use them once. */
  function prepare() {
    if (api.prepared) return api.prepared;
    const compile = (m, target) => { gl.setRenderTarget(target); mesh.material = m; return gl.compileAsync ? gl.compileAsync(mesh, cam) : (gl.compile(mesh, cam), Promise.resolve()); };
    const rt = gl.getRenderTarget();
    const all = [compile(down, A), compile(blur, A), compile(comp, null)];
    gl.setRenderTarget(rt);
    api.prepared = Promise.all(all).then(() => {
      for (const m of [down, blur, comp]) { const p = gl.properties.get(m).currentProgram; p?.getUniforms(); p?.getAttributes(); }
      api.ready = true;
    });
    return api.prepared;
  }
  function dispose() {
    sharp?.dispose(); A.dispose(); B.dispose();
    down.dispose(); blur.dispose(); comp.dispose(); quad.dispose();
  }
  return api;
}
