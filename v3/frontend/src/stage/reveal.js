// Spec 5F add-on 2: the nano flip's two time grids, shared by every material they touch.
//   - the paint: the coupé is hidden at each spot once the cube covering it has finished its turn (Krish: until then
//     any gap between turning cubes shows paint, not the background);
//   - the x-ray: the paired car shows at each spot once the nearest cube there has landed (spec §5; a 3-D grid, not
//     screen space: from the front the side panels are edge-on).
// A spot no cube reaches: the x-ray there shows at the wave's time + 0.3 s, the paint stays until the dissolve; `force`
// (the dissolve on) shows the whole x-ray and takes the last of the paint.
// Both look up the fragment's position in the car's own frame (uNanoInv: the coupé's car group, inverted), which is the
// plan's frame. While `on` is 0 nothing changes: the dashboard keeps its x-ray car as it was.
import * as THREE from 'three';

const empty = new THREE.Data3DTexture(new Float32Array([1e4]), 1, 1, 1);
empty.format = THREE.RedFormat;
empty.type = THREE.FloatType;
empty.needsUpdate = true;

/** The uniforms every patched material shares (one object each: setting .value reaches them all). */
export const NANO = {
  uNanoOn: { value: 0 },
  uNanoT: { value: 0 },
  uNanoForce: { value: 0 },
  uNanoInv: { value: new THREE.Matrix4() },
  uNanoHide: { value: empty },
  uNanoReveal: { value: empty },
  uNanoMin: { value: new THREE.Vector3() },
  uNanoMax: { value: new THREE.Vector3(1, 1, 1) },
  uNanoWave: { value: new THREE.Vector4(0, 1, 0, 1) },   // nose (along fwd), length, ground y, height
  uNanoFwd: { value: new THREE.Vector2(1, 0) },
};

const DECL = /* glsl */ `
uniform float uNanoOn, uNanoT, uNanoForce;
uniform highp sampler3D uNanoHide, uNanoReveal;
uniform vec3 uNanoMin, uNanoMax;
uniform vec4 uNanoWave;
uniform vec2 uNanoFwd;
varying vec3 vNanoP;
float nanoWave(vec3 p) {
  float a = p.x * uNanoFwd.x + p.z * uNanoFwd.y;
  return 0.05 + clamp((uNanoWave.x - a) / uNanoWave.y, 0.0, 1.0) + 0.08 * clamp((p.y - uNanoWave.z) / uNanoWave.w, 0.0, 1.0);
}
// a grid's time at p (seconds), or 1e4 where no cube reaches
float nanoGrid(highp sampler3D g, vec3 p) {
  vec3 uvw = (p - uNanoMin) / (uNanoMax - uNanoMin);
  float t = 1e4;
  if (all(greaterThanEqual(uvw, vec3(0.0))) && all(lessThanEqual(uvw, vec3(1.0)))) t = texture(g, uvw).r;
  return t;
}
// ... else the wave's + 0.3 s
float nanoAt(highp sampler3D g, vec3 p) {
  float t = nanoGrid(g, p);
  return t > 100.0 ? nanoWave(p) + 0.3 : t;
}
`;

const VERT_DECL = 'uniform mat4 uNanoInv;\nvarying vec3 vNanoP;\n';

function patch(material, key, vertexP, fragmentCode) {
  if (!material || material.userData.nano === key) return material;
  material.userData.nano = key;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, r) => {
    prev?.call(material, shader, r);
    Object.assign(shader.uniforms, NANO);
    shader.vertexShader = VERT_DECL + shader.vertexShader.replace('void main() {', `void main() {\n  vNanoP = (uNanoInv * modelMatrix * vec4(${vertexP}, 1.0)).xyz;`);
    shader.fragmentShader = DECL + shader.fragmentShader.replace('void main() {', `void main() {\n${fragmentCode}`);
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|${key}`;
  material.needsUpdate = true;
  return material;
}

/**
 * The coupé's paint: gone at each spot once its cube has turned. Where no cube covers it (a tyre's underside, a deep
 * opening: seen from the low camera, but not given cubes) it stays until the dissolve (`force`), so no gap ever shows
 * the background there (Krish, step 2: gaps show paint).
 */
export const patchPaint = (m) => patch(m, 'nano-paint', 'position',
  '  if (uNanoOn > 0.5) { float h = nanoGrid(uNanoHide, vNanoP); if (uNanoForce > 0.5 || (h < 100.0 && uNanoT >= h)) discard; }');

/** The x-ray car: shows at each spot once its cube has landed. `line`: a LineSegments2 material (its ends are attributes). */
export const patchXray = (m, line = false) => patch(m, 'nano-xray', line ? '(position.y < 0.5 ? instanceStart : instanceEnd)' : 'position',
  '  if (uNanoOn > 0.5 && uNanoForce < 0.5 && uNanoT < nanoAt(uNanoReveal, vNanoP)) discard;');

/** Everything back as before the intro: off, the grids empty. */
export function resetNano() {
  NANO.uNanoOn.value = 0;
  NANO.uNanoForce.value = 0;
  NANO.uNanoHide.value = empty;
  NANO.uNanoReveal.value = empty;
}

/** A grid of seconds (Uint16 ms, 0xffff empty) as a 3-D texture. */
export function gridTexture(grid, dims) {
  const f = new Float32Array(grid.length);
  for (let i = 0; i < grid.length; i++) f[i] = grid[i] === 0xffff ? 1e4 : grid[i] / 1000;
  const t = new THREE.Data3DTexture(f, dims[0], dims[1], dims[2]);
  t.format = THREE.RedFormat;
  t.type = THREE.FloatType;
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
