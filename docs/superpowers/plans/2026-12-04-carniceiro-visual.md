# Carniceiro — novo visual Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o Carniceiro de sprites + cilindros por uma massa escura deformada na GPU, com rostos animados (morph targets), braços articulados e uma coreografia por estado da IA, mais uma vitrine `?vitrine`.

**Architecture:** Tudo novo vive em `src/render/carniceiro/`. A lógica de animação (coreografia, ciclo de rosto, estalo, ângulos de braço) é TypeScript puro com `rnd` injetável e testada no Vitest sem GPU. As peças three.js (corpo com `onBeforeCompile`, fumaça instanciada, rostos com morph targets, braços como uma única `InstancedMesh`) só aplicam os números. `MonsterView` junta tudo, lê o `Monster` e recebe `GameEvent`s; a simulação não muda.

**Tech Stack:** three 0.169, @react-three/fiber 8, TypeScript, Vitest 2 (ambiente node). `OrbitControls` vem de `three/examples/jsm` (já instalado).

**Spec:** `docs/superpowers/specs/2026-12-04-carniceiro-visual-design.md`

## Global Constraints

- three.js 0.169 + React Three Fiber, **sem novas dependências**.
- `src/sim/**` não muda (IA, regras e tempos intactos). O visual só lê `Monster` e eventos.
- Monstro: **≤ 15 draw calls**, ≤ 3 ms de GPU a mais, jogo perto de 60 FPS na máquina do usuário.
- Rostos: 5 a 7 (constante `FACES = 6`). Braços: 4 a 6 (constante `ARMS = 5`). Uma versão só, sem níveis de qualidade.
- Morph targets dos rostos, com esses nomes exatos: `jawOpen`, `scream`, `eyesWide`, `sneer`, `stretch`.
- Estalo: rotação de 20° a 60° completada em ≤ 2 quadros (≤ 2/60 s).
- Olhar: atraso por rosto de 0,3 a 1,5 s, com limite de giro.
- Transições entre estados interpoladas em 0,15 a 0,4 s, exceto o bote (`windup`) e os estalos, que são instantâneos.
- Grito nos eventos `chaseStart`, `lockerBurst`, `ceilingDrop`, `death`.
- `toLocker`/`inLocker`: corpo invisível. `exitLocker`: corpo invisível, só dedos e fumaça na fresta; o corpo "escorre" para fora em ~0,3 s no `lockerBurst`.
- Todo ataque continua com aviso visível: `windup` e `dropping` precisam ter pose clara.
- Sem cópia reconhecível da Draga.
- Textos visíveis ao usuário (vitrine) em português.

## Review Focus

1. **Passo grande ou zero (`dt = 0,1` com a aba escondida; `dt = 0` pausado):** os controladores não podem pular estados, gerar NaN ou disparar dezenas de estalos de uma vez. → teste em Task 2.
2. **Morte vinda do teto ou do armário** (estado `dropping`/`recover` no instante da morte): o close-up precisa ignorar o achatamento do teto e mostrar o corpo inteiro na frente da câmera. → teste em Task 6.
3. **Reinício da partida** (novo `GameCanvas`): geometrias e materiais do monstro precisam ser liberados (`dispose`). → teste em Task 6.
4. **Monstro some e reaparece sem evento** (`enterLocker` com ele visível, `onKeyPicked` → `ceiling`): nada deve ficar preso em "escorrendo" nem com dedos visíveis fora do armário. → teste em Task 6.
5. **Lanterna desligada:** rostos ainda levemente perceptíveis (emissive > 0) e o corpo não some por completo (rim). → teste em Task 3/4.

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `src/render/carniceiro/choreo.ts` | `Pose` por estado, mistura de poses e tempo de transição (puro) |
| `src/render/carniceiro/faceCtl.ts` | `Snapper` (estalo), `FaceCtl` (aflorar/viver/afundar, olhar com atraso, sussurro, grito) (puro) |
| `src/render/carniceiro/faceGeo.ts` | geometria da cabeça + 5 morph targets + cores de vértice |
| `src/render/carniceiro/body.ts` | malha do corpo, material com deslocamento por ruído, uniforms |
| `src/render/carniceiro/smoke.ts` | fumaça das bordas como `InstancedMesh` |
| `src/render/carniceiro/arm.ts` | `armAngles` (puro) + `Arms` (cadeias de `Object3D` → uma `InstancedMesh`) |
| `src/render/carniceiro/index.ts` | `MonsterView` |
| `src/render/carniceiro/*.test.ts` | testes de cada módulo |
| `src/vitrine.tsx` | página `?vitrine` |
| Modificar `src/main.tsx` | rota `?vitrine` |
| Modificar `src/render/scene.tsx` | nova construção, `onEvent`, `update(dt, m, camera, dying)`, `dispose` |
| Remover `src/render/monsterView.ts` | substituído |

Tipos compartilhados (definidos na Task 1, em `choreo.ts`):

```ts
export type MonsterLike = Pick<Monster, 'x' | 'y' | 'z' | 'yaw' | 'state' | 't' | 'chasing' | 'lockerId'>;
export type ArmMode = 'hang' | 'grope' | 'reach' | 'crawl' | 'spread' | 'limp' | 'thrash' | 'slam' | 'ceiling' | 'closeup';
export interface BodyPose { amp: number; freq: number; speed: number; lean: number; stretchY: number; squash: number; pulse: number; convulse: number }
export interface FacePose { attention: number; snapRate: 'rare' | 'normal' | 'often' | 'frantic'; whisper: number; mouth: number; slack: number }
export interface Pose { body: BodyPose; face: FacePose; arms: ArmMode; visible: boolean }
```

---

### Task 1: Coreografia por estado

**Files:**
- Create: `src/render/carniceiro/choreo.ts`
- Test: `src/render/carniceiro/choreo.test.ts`

**Interfaces:**
- Consumes: `MState`, `Monster` de `src/sim/monster.ts`.
- Produces: os tipos acima e
  - `poseFor(state: MState, chasing: boolean): Pose`
  - `blendPose(a: Pose, b: Pose, k: number): Pose` (números interpolados; `arms`, `snapRate` e `visible` vêm de `b` quando `k >= 0.5`, senão de `a`)
  - `transitionTime(to: MState): number` (0 para `windup`; 0,15 a 0,4 para o resto)

Valores (do spec, tabela "Coreografia por estado"; números finais são do construtor, mas estas relações são fixas):

| estado | lean | stretchY | squash | pulse | convulse | amp | attention | snapRate | arms | visible |
|---|---|---|---|---|---|---|---|---|---|---|
| patrol/wait/search | 0 | 1 | 1 | 0.6 | 0 | 0.10 | 0.2 | rare | grope (patrol: hang) | sim |
| investigate | 0.25 | 1 | 1 | 0.8 | 0 | 0.10 | 0.6 | normal | reach | sim |
| chase (ou `chasing` em patrol/search) | 0.55 | 1 | 1 | 1.8 | 0 | 0.16 | 1 | often | crawl | sim |
| windup | -0.15 | 1.15 | 1.1 | 2.2 | 0 | 0.20 | 1 | often | spread | sim |
| recover | 0.3 | 0.85 | 1.05 | 0.5 | 0 | 0.08 | 0.3 | rare | limp | sim |
| stunned | 0.1 | 0.8 | 1.2 | 1.0 | 1 | 0.22 | 0.4 | frantic | thrash | sim |
| breaking | 0.45 | 1 | 1 | 1.4 | 0.2 | 0.14 | 0.5 | often | slam | sim |
| toLocker/inLocker/exitLocker | — | — | — | — | — | — | — | — | hang | **não** |
| ceiling | 0 | 0.4 | 1.5 | 0.4 | 0 | 0.12 | 1 | normal | ceiling | sim |
| dropping | 0.2 | 1.4 | 0.8 | 2.0 | 0.3 | 0.20 | 1 | frantic | spread | sim |

- [ ] **Step 1: Escrever os testes que falham**

```ts
describe('poseFor', () => {
  it('perseguição inclina mais e pulsa mais rápido que patrulha', () => {
    const p = poseFor('patrol', false), c = poseFor('chase', true);
    expect(c.body.lean).toBeGreaterThan(p.body.lean); expect(c.body.pulse).toBeGreaterThan(p.body.pulse);
    expect(c.arms).toBe('crawl'); expect(c.face.attention).toBe(1);
  });
  it('dentro do armário fica invisível', () => { for (const s of ['toLocker', 'inLocker', 'exitLocker'] as const) expect(poseFor(s, false).visible).toBe(false); });
  it('teto achata e alarga; queda estica', () => {
    expect(poseFor('ceiling', false).body.stretchY).toBeLessThan(0.6); expect(poseFor('ceiling', false).body.squash).toBeGreaterThan(1.2);
    expect(poseFor('dropping', false).body.stretchY).toBeGreaterThan(1.2);
  });
  it('atordoado convulsiona; bote abre os braços', () => { expect(poseFor('stunned', false).body.convulse).toBe(1); expect(poseFor('windup', true).arms).toBe('spread'); });
  it('todo estado tem pose', () => { for (const s of ALL_STATES) expect(poseFor(s, false)).toBeDefined(); });
});
describe('transição', () => {
  it('bote é instantâneo, o resto entre 0,15 e 0,4 s', () => {
    expect(transitionTime('windup')).toBe(0);
    for (const s of ALL_STATES.filter((s) => s !== 'windup')) { expect(transitionTime(s)).toBeGreaterThanOrEqual(0.15); expect(transitionTime(s)).toBeLessThanOrEqual(0.4); }
  });
  it('blendPose interpola números e troca o modo dos braços na metade', () => {
    const a = poseFor('patrol', false), b = poseFor('chase', true);
    expect(blendPose(a, b, 0.5).body.lean).toBeCloseTo((a.body.lean + b.body.lean) / 2);
    expect(blendPose(a, b, 0.4).arms).toBe(a.arms); expect(blendPose(a, b, 0.6).arms).toBe(b.arms);
  });
});
```
(`ALL_STATES` é uma lista com os 14 `MState`, declarada no teste.)

- [ ] **Step 2: Rodar e ver falhar** — Run: `npx vitest run src/render/carniceiro/choreo.test.ts` — Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implementar `choreo.ts`** com uma tabela `Record<MState, Pose>` e as três funções.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando — Expected: PASS.
- [ ] **Step 5: Commit** — `git add src/render/carniceiro/choreo*` · `git commit -m "Coreografia por estado do Carniceiro"`

---

### Task 2: Estalo e controlador de rosto

**Files:**
- Create: `src/render/carniceiro/faceCtl.ts`
- Test: `src/render/carniceiro/faceCtl.test.ts`

**Interfaces:**
- Consumes: `FacePose` (Task 1).
- Produces:
  - `SNAP_INTERVAL: Record<FacePose['snapRate'], [number, number]>` = `{ rare: [3, 8], normal: [1.5, 4], often: [0.6, 1.8], frantic: [0.15, 0.5] }`
  - `class Snapper { constructor(rnd: () => number); angle: number /* rad, eixo z/y misturados pelo chamador */; update(dt: number, rate: FacePose['snapRate']): void }` — a cada intervalo sorteado, escolhe novo alvo com |Δ| entre 20° e 60° (sinal aleatório, clamp total em ±70°) e chega nele em **até 2/60 s**; entre estalos segura o ângulo e decai devagar (~0,3 rad/s) para 0.
  - `type FacePhase = 'hidden' | 'emerge' | 'live' | 'sink'`
  - `class FaceCtl { constructor(rnd: () => number, gazeDelay?: number); phase: FacePhase; depth: number /* 0 dentro da massa → 1 para fora (≈0,1 m) */; yaw: number; pitch: number; snap: Snapper; morph: { jawOpen: number; scream: number; eyesWide: number; sneer: number; stretch: number }; gazeDelay: number /* 0,3–1,5 */; update(dt: number, pose: FacePose, toCam: { yaw: number; pitch: number }): void; scream(dur?: number): void; force(phase: FacePhase): void }`
  - Ciclo: `hidden` (0,5–3 s) → `emerge` (0,6 s, depth 0→1) → `live` (4–10 s) → `sink` (0,8 s, depth 1→0) → `hidden`. `scream()` durante `hidden`/`sink` força `emerge` rápido (0,15 s).
  - Olhar: o alvo `toCam` (já relativo ao corpo) entra numa fila e é usado com `gazeDelay` de atraso, multiplicado por `pose.attention`; `yaw` limitado a `GAZE_LIMIT = 1.2` rad e `pitch` a 0,6 rad; aproximação suave (~4 rad/s).
  - Expressões: `whisper` mexe `jawOpen` rápido e pouco (0–0,25, ~9 Hz); `scream()` leva `scream` a 1 e `jawOpen` a 1 por `dur` (padrão 1,1 s) e decai; `slack` puxa `stretch`; `mouth` abre `jawOpen` como base; `eyesWide` sobe com `attention`.
  - Todos os valores de morph ficam em [0, 1] (o close-up da Task 7 pode passar de 1 em `jawOpen`, não aqui).

- [ ] **Step 1: Escrever os testes que falham**

```ts
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
it('estalo chega ao alvo em no máximo 2 quadros', () => {
  const s = new Snapper(seq(0, 0.5, 0.9)); let t = 0;
  while (s.angle === 0 && t < 10) { s.update(1 / 60, 'often'); t += 1 / 60; }
  const start = s.angle; s.update(1 / 60, 'often'); s.update(1 / 60, 'often');
  const settled = s.angle; s.update(1 / 60, 'often');
  expect(Math.abs(s.angle - settled)).toBeLessThan(0.01); // parou de girar rápido
  expect(Math.abs(settled)).toBeGreaterThanOrEqual((20 * Math.PI) / 180 - 1e-6);
  expect(Math.abs(settled)).toBeLessThanOrEqual((70 * Math.PI) / 180 + 1e-6);
});
it('intervalos entre estalos respeitam a faixa do ritmo', () => { /* conta estalos em 60 s simulados por ritmo: rare ≤ 20, often ≥ 33 */ });
it('dt grande não dispara vários estalos de uma vez nem gera NaN', () => {
  const s = new Snapper(Math.random); for (let i = 0; i < 50; i++) s.update(0.1, 'frantic');
  expect(Number.isFinite(s.angle)).toBe(true);
  const f = new FaceCtl(Math.random); f.update(0, POSE, { yaw: 0, pitch: 0 }); for (let i = 0; i < 100; i++) f.update(0.1, POSE, { yaw: 3, pitch: 1 });
  expect(Number.isFinite(f.yaw) && Number.isFinite(f.depth)).toBe(true);
});
it('ciclo aflorar → viver → afundar → escondido, na ordem', () => { /* registra cada troca de phase em 40 s e compara com a sequência cíclica */ });
it('olhar respeita o atraso e o limite de giro', () => {
  const f = new FaceCtl(() => 0.5, 1.0); f.force('live');
  for (let t = 0; t < 0.8; t += 1 / 60) f.update(1 / 60, { ...POSE, attention: 1 }, { yaw: 3, pitch: 0 });
  expect(Math.abs(f.yaw)).toBeLessThan(0.05); // ainda não "viu"
  for (let t = 0; t < 3; t += 1 / 60) f.update(1 / 60, { ...POSE, attention: 1 }, { yaw: 3, pitch: 0 });
  expect(f.yaw).toBeCloseTo(GAZE_LIMIT, 1);
});
it('grito leva scream e jawOpen a 1 e faz o rosto aflorar', () => {
  const f = new FaceCtl(() => 0.5); f.force('hidden'); f.scream();
  for (let t = 0; t < 0.3; t += 1 / 60) f.update(1 / 60, POSE, { yaw: 0, pitch: 0 });
  expect(f.morph.scream).toBeGreaterThan(0.9); expect(f.depth).toBeGreaterThan(0.9);
});
it('morph sempre entre 0 e 1', () => { /* 30 s aleatórios em cada FacePose da Task 1; checa todos os campos */ });
```
(`POSE` é `poseFor('patrol', false).face`.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/render/carniceiro/faceCtl.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar `faceCtl.ts`.** No `Snapper`, o tempo até o próximo estalo é limitado a um disparo por `update` (um `dt` grande consome no máximo um estalo). Fila do olhar: guardar amostras `{t, yaw, pitch}` e ler a mais nova com `t <= agora - gazeDelay`.
- [ ] **Step 4: Rodar e ver passar** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Estalo e controlador dos rostos"`

---

### Task 3: Geometria do rosto com morph targets

**Files:**
- Create: `src/render/carniceiro/faceGeo.ts`
- Test: `src/render/carniceiro/faceGeo.test.ts`

**Interfaces:**
- Produces:
  - `MORPHS = ['jawOpen', 'scream', 'eyesWide', 'sneer', 'stretch'] as const`
  - `makeFaceGeometry(seed: number): THREE.BufferGeometry` — cabeça a partir de uma `SphereGeometry(1, 24, 18)` esculpida (≈0,13 × 0,2 × 0,14 m), testa e queixo assimétricos pelo `seed`, órbitas e boca afundadas, **cor de vértice** (pele pálida manchada; órbitas e boca quase pretas). `morphAttributes.position` com os 5 alvos na ordem de `MORPHS` (deltas relativos: `morphTargetsRelative = true`).
    - `jawOpen`: vértices abaixo da linha da boca descem e giram para trás.
    - `scream`: boca esticada muito além do natural (lado direito desce mais que o esquerdo), bochechas afundam.
    - `eyesWide`: órbitas crescem.
    - `sneer`: um canto da boca e a narina sobem.
    - `stretch`: metade de baixo puxada para baixo e para fora (derretendo).
  - `makeFaceMaterial(): THREE.MeshStandardMaterial` — `vertexColors: true`, `roughness: 0.55`, `emissive: 0x1a120c`, `emissiveIntensity: 0.6` (brilho fraco no escuro).
  - Uma geometria por variação (3 sementes compartilhadas entre os 6 rostos), material único.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('tem os 5 morph targets com o mesmo número de vértices', () => {
  const g = makeFaceGeometry(1), n = g.attributes.position.count;
  expect(g.morphAttributes.position).toHaveLength(MORPHS.length);
  for (const a of g.morphAttributes.position) expect(a.count).toBe(n);
  expect(g.morphTargetsRelative).toBe(true); expect(g.attributes.color.count).toBe(n);
});
it('jawOpen move o queixo para baixo', () => { /* soma dos deltas y dos vértices com y < -0.1 (no espaço da cabeça) é negativa; acima de 0.05, ~0 */ });
it('scream é assimétrico', () => { /* delta y médio do lado x>0 difere do lado x<0 em pelo menos 20% */ });
it('material tem brilho próprio para o escuro', () => { const m = makeFaceMaterial(); expect(m.emissiveIntensity).toBeGreaterThan(0); expect(m.vertexColors).toBe(true); });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/render/carniceiro/faceGeo.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar `faceGeo.ts`.** Cada alvo é uma função `(x, y, z) => [dx, dy, dz]` aplicada a todos os vértices da base com pesos suaves (`smoothstep` por região); manchas com um ruído de valor simples pelo `seed`.
- [ ] **Step 4: Rodar e ver passar** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Geometria do rosto com expressões"`

---

### Task 4: Corpo deformado e fumaça instanciada

**Files:**
- Create: `src/render/carniceiro/body.ts`, `src/render/carniceiro/smoke.ts`
- Test: `src/render/carniceiro/body.test.ts`

**Interfaces:**
- Consumes: `BodyPose` (Task 1).
- Produces:
  - `type BodyUniforms = { uTime: {value:number}; uAmp; uFreq; uSpeed; uLean; uStretchY; uSquash; uPulse; uConvulse }` (todos `{value:number}`).
  - `class Body { mesh: THREE.Mesh; uniforms: BodyUniforms; constructor(); apply(pose: BodyPose, time: number): void; surface(u: number, v: number, out: THREE.Vector3): THREE.Vector3; dispose(): void }`
    - Geometria: 3 esferas (0,5 / 0,46 / 0,36 m, alturas 0,55 / 1,25 / 1,9) fundidas em **uma** `BufferGeometry` (`mergeGeometries` de `three/examples/jsm/utils/BufferGeometryUtils.js`), `widthSegments 32`.
    - Material: `MeshStandardMaterial({ color: 0x050404, roughness: 0.35, metalness: 0, emissive: 0x120303, emissiveIntensity: 0.4 })` (rim avermelhado fraco) com `onBeforeCompile` que declara os uniforms e substitui `#include <begin_vertex>` por deslocamento ao longo da normal com ruído 3D (simplex ou value-noise em GLSL) + `uConvulse` (alta frequência) + `uPulse` (seno de respiração), inclinação `uLean` (desloca x/z pela altura) e escala `uStretchY`/`uSquash`. Normais aproximadas por diferença finita no shader. Também `customProgramCacheKey = () => 'carniceiro-body'`.
    - `surface(u, v)`: ponto aproximado da superfície (sem ruído) para ancorar rostos e ombros; u = ângulo 0..1, v = altura 0..1.
  - `class Smoke { mesh: THREE.InstancedMesh; constructor(tex: THREE.Texture, count = SMOKE_COUNT /* 30 */); update(dt: number, cam: THREE.Camera, intensity: number, groupWorld: THREE.Matrix4): void; dispose(): void }` — `PlaneGeometry` + `MeshBasicMaterial({ map: tex, color: 0, transparent: true, opacity: 0.85, depthWrite: false })`; cada instância sobe e gira em volta do corpo como hoje e é virada para a câmera (billboard via quaternion da câmera relativo ao grupo).

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('o shader recebe os uniforms e o deslocamento', () => {
  const b = new Body(), shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  (b.mesh.material as THREE.Material).onBeforeCompile(shader as never, null as never);
  for (const k of ['uTime', 'uAmp', 'uLean', 'uStretchY', 'uSquash', 'uPulse', 'uConvulse']) { expect(shader.uniforms[k]).toBe(b.uniforms[k as keyof BodyUniforms]); expect(shader.vertexShader).toContain(k); }
  expect(shader.vertexShader).not.toContain('#include <begin_vertex>');
});
it('apply copia a pose para os uniforms', () => { const b = new Body(), p = poseFor('ceiling', false).body; b.apply(p, 2); expect(b.uniforms.uSquash.value).toBe(p.squash); expect(b.uniforms.uTime.value).toBe(2); });
it('corpo é uma malha só; fumaça é uma InstancedMesh com 30 instâncias', () => {
  expect(new Body().mesh.isMesh).toBe(true);
  const s = new Smoke(new THREE.Texture()); expect(s.mesh.isInstancedMesh).toBe(true); expect(s.mesh.count).toBe(30);
});
it('corpo tem rim para não sumir sem lanterna', () => { const m = new Body().mesh.material as THREE.MeshStandardMaterial; expect(m.emissiveIntensity).toBeGreaterThan(0); });
it('surface fica perto do raio das esferas', () => { const p = new Body().surface(0, 0.5, new THREE.Vector3()); expect(Math.hypot(p.x, p.z)).toBeGreaterThan(0.3); expect(Math.hypot(p.x, p.z)).toBeLessThan(0.6); });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/render/carniceiro/body.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar `body.ts` e `smoke.ts`.**
- [ ] **Step 4: Rodar e ver passar** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Corpo deformado na GPU e fumaça instanciada"`

---

### Task 5: Braços articulados

**Files:**
- Create: `src/render/carniceiro/arm.ts`
- Test: `src/render/carniceiro/arm.test.ts`

**Interfaces:**
- Consumes: `ArmMode` (Task 1).
- Produces:
  - `interface ArmAngles { shoulderX: number; shoulderZ: number; elbow: number; wrist: number; curl: number /* 0 aberta → 1 fechada */; reach: number /* 0..1, quanto sai da massa */ }`
  - `armAngles(mode: ArmMode, t: number, phase: number, speed: number): ArmAngles` — puro.
    - `crawl`: ciclo com período `1.2 / max(0.5, speed)`; metade "estica e planta" (curl→0,6 no fim, shoulderX bem à frente), metade "arrasta" (shoulderX volta); `phase` 0/0,5 alterna braços.
    - `grope`: movimento lento, `curl` oscila 0,2–0,7 em ~0,4 Hz.
    - `reach`: um braço estendido para frente (`shoulderX ≈ -1.4`), dedos tateando.
    - `spread`: braços abertos para trás (`shoulderX > 0.6`, `shoulderZ` grande), `curl` 0 — é o aviso do bote.
    - `slam`: golpe para baixo com período 0,55 s: sobe devagar (70%) e desce rápido (30%).
    - `thrash`: ruído rápido em todas as juntas.
    - `limp`/`hang`: pendurados, `curl` 0,4.
    - `ceiling`: pendurados para baixo com dedos mexendo.
    - `closeup`: estendidos para a câmera, `curl` abrindo.
  - `class Arms { mesh: THREE.InstancedMesh; constructor(body: Body, count = ARMS /* 5 */); update(dt: number, mode: ArmMode, speed: number, time: number): void; setFingersOnly(on: boolean, anchor?: THREE.Vector3, dir?: THREE.Vector3): void; dispose(): void }`
    - Cada braço é uma cadeia de `Object3D` (ombro → cotovelo → punho → 5 dedos × 2 falanges); nada disso é renderizado. Depois de calcular, cada segmento vira uma instância da **mesma** `InstancedMesh` (`CylinderGeometry(1, 0.8, 1, 6)` escalada por segmento; material único pálido-acinzentado `MeshStandardMaterial({ color: 0x6d5f52, roughness: 0.7, emissive: 0x0d0906 })`). Total: 5 × (3 + 10) = 65 instâncias, 1 draw call.
    - Ombros ancorados em `body.surface`; braços com `reach` baixo afundam na massa (escala → 0) e trocam de ancoradouro, então o número visível varia.
    - `setFingersOnly(true, anchor, dir)`: esconde braços e mostra só os dedos de 2 mãos saindo pela fresta em `anchor`, apontando em `dir`, arranhando (para `exitLocker`).

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('rastejar alterna os braços', () => { const a = armAngles('crawl', 0.3, 0, 1), b = armAngles('crawl', 0.3, 0.5, 1); expect(Math.sign(a.shoulderX - b.shoulderX)).not.toBe(0); });
it('rastejar acelera com a velocidade', () => { /* número de ciclos (cruzamentos de zero de shoulderX - média) em 6 s com speed 2 > com speed 1 */ });
it('bote abre os braços para trás com a mão aberta', () => { const a = armAngles('spread', 0, 0, 1); expect(a.shoulderX).toBeGreaterThan(0.6); expect(a.curl).toBeLessThan(0.1); });
it('golpe na barricada desce mais rápido do que sobe', () => { /* mede a duração da subida e da descida de shoulderX num período de 0,55 s: descida < subida */ });
it('ângulos sempre finitos', () => { for (const m of MODES) for (let t = 0; t < 5; t += 0.07) for (const v of Object.values(armAngles(m, t, 0.3, 1.5))) expect(Number.isFinite(v)).toBe(true); });
it('todos os braços numa InstancedMesh só', () => { const a = new Arms(new Body()); expect(a.mesh.isInstancedMesh).toBe(true); expect(a.mesh.count).toBe(ARMS * 13); });
it('modo só dedos esconde braços e mostra 10 dedos', () => {
  const a = new Arms(new Body()); a.setFingersOnly(true, new THREE.Vector3(0, 1, 0.5), new THREE.Vector3(0, 0, 1)); a.update(1 / 60, 'hang', 1, 0);
  /* conta instâncias com escala > 0.001: exatamente 2 mãos × 5 dedos × 2 falanges = 20 */
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/render/carniceiro/arm.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar `arm.ts`.**
- [ ] **Step 4: Rodar e ver passar** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Braços articulados com mãos de dedos longos"`

---

### Task 6: MonsterView montada e ligada ao jogo

**Files:**
- Create: `src/render/carniceiro/index.ts`, `src/render/carniceiro/index.test.ts`
- Modify: `src/render/scene.tsx` (linhas 10, 15, 21, 27, 31-33, laço de eventos 45-77, linhas 93-94)
- Delete: `src/render/monsterView.ts`

**Interfaces:**
- Consumes: tudo das Tasks 1-5; `Textures` (`tex.smoke`); `GameMap['lockers']`; `GameEvent`.
- Produces:
  - `export const FACES = 6` aqui; `ARMS` (Task 5, `arm.ts`) e `SMOKE_COUNT` (Task 4, `smoke.ts`) re-exportados.
  - `class MonsterView { group: THREE.Group; constructor(tex: Textures, map: Pick<GameMap, 'lockers'>, rnd?: () => number); update(dt: number, m: MonsterLike, cam: THREE.Camera, dying?: boolean): void; onEvent(e: GameEvent): void; drawCalls(): number; dispose(): void }`
  - **Ruling do plano sobre a assinatura:** o spec troca `override` por `deathCam`. Os rostos precisam da câmera **sempre** (olhar), então a câmera vira parâmetro fixo e o close-up é o booleano `dying`. Mesma intenção do spec: a `MonsterView` decide o enquadramento.

Comportamento:
- Pose atual = `blendPose(anterior, poseFor(m.state, m.chasing), k)` com `k` andando em `transitionTime(m.state)`; `windup` troca na hora.
- Posição: como hoje (`m.x, m.y, m.z, m.yaw`), mais o pendurar no teto: em `ceiling` o grupo sobe para `CEIL - 0.05` e o corpo vira de cabeça para baixo; em `dropping` desce em 0,6 s (mesmo `drop` do código atual).
- Rostos: `FACES` malhas (`makeFaceGeometry` com 3 sementes, `makeFaceMaterial` único), cada uma com seu `FaceCtl`; `toCam` calculado a partir da posição da câmera no espaço do grupo; posição = `body.surface(u, v)` + normal × (`depth` × 0,1 m − 0,12 m); rotação = olhar + estalo; `morphTargetInfluences` ← `ctl.morph`.
- Eventos: `chaseStart` → 1 a 2 rostos gritam; `lockerBurst` → todos os rostos visíveis gritam e começa o **escorrer** (0,3 s: `stretchY` 1,6 → 1, `squash` 0,6 → 1, a partir da frente do armário `e.id`); `ceilingDrop` → 2 rostos gritam; `death` → grava `dying`; `lockStruggle` → dedos arranham mais forte.
- `exitLocker`: corpo e rostos escondidos; `arms.setFingersOnly(true, frente do armário m.lockerId (cx+0.5+dx*0.45, y+1.0, cz+0.5+dz*0.45), (dx, 0, dz))`; fumaça com intensidade 0,3 no mesmo ponto. Qualquer outro estado desliga o modo só-dedos.
- Close-up (`dying`): ignora o estado (inclusive `ceiling`/`dropping`), grupo na frente da câmera a `max(0.9, 2.2 − tempo × 5)` m, escala normal, de frente para ela; o rosto 0 vai para o centro, olha direto e abre `jawOpen` até 1,4; braços em `closeup` (as mãos entram pelas bordas).
- `drawCalls()`: conta malhas visíveis no grupo (`InstancedMesh` conta 1).
- `dispose()`: libera todas as geometrias e materiais.

- [ ] **Step 1: Escrever os testes que falham** (`index.test.ts`, com `Monster` falso e uma `PerspectiveCamera`)

```ts
const map = { lockers: [{ id: 0, level: 0, cx: 5, cz: 5, dx: 0, dz: 1, locked: false, lockUsed: false }] };
const mk = (state: MState, extra: Partial<MonsterLike> = {}): MonsterLike => ({ x: 5.5, y: 0, z: 8, yaw: 0, state, t: 0, chasing: false, lockerId: 0, ...extra });
const tex = { smoke: new THREE.Texture() } as Textures;
it('no máximo 15 draw calls', () => { const v = new MonsterView(tex, map); v.update(1 / 60, mk('chase', { chasing: true }), cam); expect(v.drawCalls()).toBeLessThanOrEqual(15); });
it('dentro do armário fica invisível; saindo, só dedos', () => {
  const v = new MonsterView(tex, map); v.update(1 / 60, mk('inLocker'), cam); expect(v.drawCalls()).toBe(0);
  v.update(1 / 60, mk('exitLocker'), cam); expect(v.body.mesh.visible).toBe(false); expect(v.arms.mesh.visible).toBe(true);
});
it('lockerBurst faz escorrer em ~0,3 s e gritar', () => {
  const v = new MonsterView(tex, map); v.onEvent({ type: 'lockerBurst', id: 0 }); v.update(1 / 60, mk('patrol'), cam);
  expect(v.body.uniforms.uStretchY.value).toBeGreaterThan(1.3);
  for (let i = 0; i < 24; i++) v.update(1 / 60, mk('patrol'), cam);
  expect(v.body.uniforms.uStretchY.value).toBeCloseTo(poseFor('patrol', false).body.stretchY, 1);
  expect(v.faceCtls.some((f) => f.morph.scream > 0.5)).toBe(true);
});
it('estado muda sem evento: nada fica preso', () => {
  const v = new MonsterView(tex, map); v.update(1 / 60, mk('exitLocker'), cam); v.update(1 / 60, mk('ceiling'), cam);
  /* modo só-dedos desligado: braços visíveis com mais de 20 instâncias com escala > 0 e o corpo visível */
});
it('close-up na morte ignora o teto e fica na frente da câmera', () => {
  const v = new MonsterView(tex, map); cam.position.set(0, 1.6, 0); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
  v.update(1 / 60, mk('dropping'), cam, true);
  const d = v.group.position.clone().setY(0).distanceTo(new THREE.Vector3(0, 0, 0)); expect(d).toBeLessThan(2.3);
  expect(v.group.position.z).toBeLessThan(0); // câmera olha para -z
  expect(v.group.scale.y).toBeCloseTo(1); expect(v.body.mesh.visible).toBe(true);
});
it('dt 0 e dt 0,1 não quebram', () => { const v = new MonsterView(tex, map); v.update(0, mk('chase'), cam); for (let i = 0; i < 50; i++) v.update(0.1, mk('stunned'), cam); expect(Number.isFinite(v.group.position.x)).toBe(true); });
it('dispose libera geometrias e materiais', () => { const v = new MonsterView(tex, map); const spy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'); v.dispose(); expect(spy.mock.calls.length).toBeGreaterThanOrEqual(5); });
```
(`body`, `arms`, `faceCtls` ficam públicos e `readonly` para os testes e a vitrine.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/render/carniceiro/index.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar `index.ts`.**
- [ ] **Step 4: Rodar e ver passar** — Expected: PASS.
- [ ] **Step 5: Ligar no jogo** — em `scene.tsx`: importar de `./carniceiro`; `new MonsterView(tex, game.map)`; no laço de eventos, `r.mv.onEvent(e)` antes do `switch`; trocar as linhas 93-94 por `r.mv.update(dt, m, camera, dead)`; no cleanup, `mv.dispose()`. Apagar `src/render/monsterView.ts`.
- [ ] **Step 6: Suíte e tipos** — Run: `npm test` e `npx tsc --noEmit` — Expected: todos os testes passam (69 antigos + novos), sem erros de tipo.
- [ ] **Step 7: Commit** — `git commit -m "Novo Carniceiro ligado ao jogo"`

---

### Task 7: Vitrine e verificação visual

**Files:**
- Create: `src/vitrine.tsx`
- Modify: `src/main.tsx`

**Interfaces:**
- Consumes: `MonsterView`, `MonsterLike`, `makeTextures`, `MState`.
- Produces: rota `?vitrine` (página só de desenvolvimento, sem testes automáticos: é a ferramenta de verificação visual).

Conteúdo:
- `main.tsx`: `params.has('vitrine') ? <Vitrine /> : <App />`, com `Vitrine` importado de forma preguiçosa (`React.lazy`) para não pesar o jogo.
- Cena: piso de 8 × 8 m e uma parede com as texturas do jogo, `FogExp2(0x101417, 0.095)`, mesmo tone mapping, luz ambiente fraca (`AmbientLight(0x404850, 0.35)`), `SpotLight` fixo igual à lanterna, posto a 3 m do monstro. `OrbitControls` de `three/examples/jsm/controls/OrbitControls.js`.
- `Monster` falso (`MonsterLike`) parado no centro; um armário de mentira (caixa) em `lockers[0]` atrás dele para testar a saída.
- Painel HTML (canto esquerdo): botões para os 14 estados, "perseguindo" liga/desliga, botões de evento (`chaseStart`, `lockerBurst`, `ceilingDrop`, `death`, `lockStruggle`), "olhar para a câmera" liga/desliga (quando desligado, a `MonsterView` recebe uma câmera auxiliar parada atrás dele), "lanterna" liga/desliga, e um contador de FPS e de draw calls do monstro (`mv.drawCalls()`) e totais (`gl.info.render.calls`).
- Textos em português.

- [ ] **Step 1: Implementar `vitrine.tsx` e a rota.**
- [ ] **Step 2: Tipos e build** — Run: `npx tsc --noEmit` e `npm run build` — Expected: sem erros.
- [ ] **Step 3: Capturas da vitrine** — abrir `http://localhost:5174/?vitrine` no navegador do app (pane visível) e capturar: patrulha, perseguição, bote, atordoado, quebrando, saindo do armário (dedos), escorrer, teto, queda, close-up. Expected: rostos legíveis sob a lanterna, silhueta com borda de fumaça, bote e queda com pose clara; contador de draw calls do monstro ≤ 15.
- [ ] **Step 4: Capturas e desempenho no jogo** — `?seed=1&nolock`: corredor com o monstro de perto, perseguição, teto, morte. Medir FPS e `gl.info.render.calls` com o monstro visível de perto e comparar com o valor medido antes (60 FPS, 199 malhas). Expected: perto de 60 FPS; se cair, reduzir `FACES`/`ARMS`/`SMOKE_COUNT` e anotar no ledger.
- [ ] **Step 5: Commit** — `git add src/vitrine.tsx src/main.tsx` · `git commit -m "Vitrine do Carniceiro"`
- [ ] **Step 6: Mostrar as capturas ao usuário** para revisão do visual (o spec exige revisão do usuário).
