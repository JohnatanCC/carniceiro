import * as THREE from 'three';
import type { FxValues } from './screenFx';

/** Light "PS2" look (optional, P): the scene at 448 lines, softly upscaled, colour cut to 32 levels with ordered dither. */
export const PS2_LINES = 448, PS2_LEVELS = 31;
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** the video look: how much darker every other line of the screen is (interlaced, the field swapping each frame), the grain */
export const PS2_LINHA = 0.07, PS2_GRAO = 0.03;
/** Reference of the shader's interlace: the brightness of screen row `y` in frame `frame`. */
export function entrelacado(y: number, frame: number): number { return (y + frame) % 2 === 0 ? 1 : 1 - PS2_LINHA; }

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
uniform sampler2D tScene; uniform vec2 size; uniform float bayer[16]; uniform float ps2, aspect, time, frame;
uniform float blood, aberr, vig, desat, warp, dark;
varying vec2 vUv;
vec3 grade(vec3 c) { c = toneMapping(c); return linearToOutputTexel(vec4(c, 1.0)).rgb; } // linear HDR → screen, as the screen pass would
void main() {
  vec2 uv = vUv;
  uv += warp * vec2(sin(uv.y * 17.0 + time * 2.7), cos(uv.x * 13.0 + time * 2.1));   // panic wobble
  vec2 d = (uv - 0.5) * vec2(aspect, 1.0); float r = length(d); float re = length((uv - 0.5) * 2.0); // re: 1 at the middle of each edge
  vec2 off = (uv - 0.5) * aberr * (0.4 + r * r * 3.0);                                 // colour fringing, stronger at the edges
  vec3 c = vec3(texture2D(tScene, uv + off).r, texture2D(tScene, uv).g, texture2D(tScene, uv - off).b);
  if (ps2 > 0.5) {
    // sangra: composite video smears the colour sideways, the brightness stays sharp
    vec2 px = vec2(1.6 / size.x, 0.0);
    vec3 side = (texture2D(tScene, uv - px).rgb + texture2D(tScene, uv + px).rgb + c) / 3.0;
    float y0 = dot(c, vec3(0.299, 0.587, 0.114)), y1 = dot(side, vec3(0.299, 0.587, 0.114));
    c = max(vec3(0.0), side + (y0 - y1));
  }
  c = grade(c);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, vec3(l), desat);
  if (ps2 > 0.5) c = mix(vec3(l), c, 0.86);                                            // a little washed out
  float edge = smoothstep(0.55, 1.4, re);
  c *= 1.0 - vig * edge * 0.85;                                                         // vignette
  float vein = 0.8 + 0.2 * sin(atan(d.y, d.x) * 7.0 + re * 6.0);                      // ragged edge of the blood
  float b = blood * smoothstep(0.45, 1.2, re * vein + blood * 0.25);
  c = mix(c, vec3(0.32, 0.0, 0.01) + c * vec3(0.35, 0.02, 0.02), clamp(b, 0.0, 0.92));
  c *= 1.0 - dark;
  if (ps2 > 0.5) {
    // entrelace: every other line of the screen a little darker, the field swapping each frame
    float row = floor(gl_FragCoord.y);
    c *= 1.0 - ${PS2_LINHA} * mod(row + frame, 2.0);
    // grao: a fine moving grain
    float g = fract(sin(dot(floor(vUv * size) + vec2(time * 61.0, time * 37.0), vec2(12.9898, 78.233))) * 43758.5453);
    c += (g - 0.5) * ${PS2_GRAO} * 2.0;
    c = clamp(c, 0.0, 1.0);
    ivec2 p = ivec2(floor(vUv * size));             // dither on the low-res pixel grid
    int i = (p.y - (p.y / 4) * 4) * 4 + (p.x - (p.x / 4) * 4);
    float t = 0.5 / 16.0;
    for (int k = 0; k < 16; k++) if (k == i) t = (bayer[k] + 0.5) / 16.0;
    c = min(vec3(${PS2_LEVELS}.0), floor(c * ${PS2_LEVELS}.0 + t)) / ${PS2_LEVELS}.0;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * The last pass of every frame: the scene drawn to a texture (at PS2 resolution when that filter is on, else full
 * size with MSAA), then the player's screen effects and, optionally, the PS2 colour cut.
 */
export class ScreenPass {
  private low = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType });
  private full = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType, samples: 4 });
  private mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
    uniforms: {
      tScene: { value: null }, size: { value: new THREE.Vector2(4, 4) }, bayer: { value: BAYER4 }, ps2: { value: 1 }, aspect: { value: 1 }, time: { value: 0 }, frame: { value: 0 },
      blood: { value: 0 }, aberr: { value: 0 }, vig: { value: 0 }, desat: { value: 0 }, warp: { value: 0 }, dark: { value: 0 },
    },
  });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private v = new THREE.Vector2();

  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, ps2: boolean, fx: FxValues, time: number) {
    gl.getDrawingBufferSize(this.v);
    const [w, h] = ps2 ? ps2Size(this.v.x, this.v.y) : [this.v.x, this.v.y], rt = ps2 ? this.low : this.full, u = this.mat.uniforms;
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    u.size.value.set(w, h); u.ps2.value = ps2 ? 1 : 0; u.aspect.value = w / h; u.time.value = time; u.frame.value = (u.frame.value + 1) % 2;
    u.blood.value = fx.blood; u.aberr.value = fx.aberration; u.vig.value = fx.vignette; u.desat.value = fx.desat; u.warp.value = fx.warp; u.dark.value = fx.dark;
    gl.setRenderTarget(rt); gl.render(scene, camera);
    gl.setRenderTarget(null); u.tScene.value = rt.texture; gl.render(this.quad, this.cam);
  }
  /** the fragment shader, as compiled (tests) */
  fragmento(): string { return this.mat.fragmentShader; }
  dispose() { this.low.dispose(); this.full.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
