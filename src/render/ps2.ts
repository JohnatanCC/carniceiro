import * as THREE from 'three';

/** Light "PS2" look: the scene at 448 lines, softly upscaled, colour cut to 32 levels with ordered dither. */
export const PS2_LINES = 448, PS2_LEVELS = 31;
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Internal render size for a w×h screen: 448 lines, same aspect, never larger than the screen. */
export function ps2Size(w: number, h: number): [number, number] {
  if (h <= PS2_LINES) return [Math.round(w), Math.round(h)];
  return [Math.round((w * PS2_LINES) / h), PS2_LINES];
}
/** Reference of the shader's per-channel quantisation (tests). */
export function quantize(v: number, x: number, y: number): number {
  const t = (BAYER4[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
  return Math.min(PS2_LEVELS, Math.floor(v * PS2_LEVELS + t)) / PS2_LEVELS;
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = /* glsl */ `
uniform sampler2D tScene; uniform vec2 size; uniform float bayer[16]; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;          // linear HDR: tone map + encode here, as the screen pass would
  c = toneMapping(c); c = linearToOutputTexel(vec4(c, 1.0)).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 0.86);                       // a little washed out
  ivec2 p = ivec2(floor(vUv * size));               // dither on the low-res pixel grid
  int i = (p.y - (p.y / 4) * 4) * 4 + (p.x - (p.x / 4) * 4);
  float t = 0.5 / 16.0;
  for (int k = 0; k < 16; k++) if (k == i) t = (bayer[k] + 0.5) / 16.0;
  c = min(vec3(${PS2_LEVELS}.0), floor(c * ${PS2_LEVELS}.0 + t)) / ${PS2_LEVELS}.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Ps2Filter {
  private rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType });
  private mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, uniforms: { tScene: { value: null }, size: { value: new THREE.Vector2(4, 4) }, bayer: { value: BAYER4 } } });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private v = new THREE.Vector2();

  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    gl.getDrawingBufferSize(this.v);
    const [w, h] = ps2Size(this.v.x, this.v.y);
    if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.mat.uniforms.size.value.set(w, h); }
    gl.setRenderTarget(this.rt); gl.render(scene, camera);
    gl.setRenderTarget(null); this.mat.uniforms.tScene.value = this.rt.texture; gl.render(this.quad, this.cam);
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
