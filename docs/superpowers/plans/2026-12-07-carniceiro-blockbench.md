# Carniceiro no Blockbench — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o Carniceiro feito por código por um modelo `.bbmodel` (3 corpos de professores sobre gosma em forma de serpente), animado por código pelos ossos, com a cinemática de morte de 6 s no jogo de 1 jogador.

**Architecture:** Um leitor puro (`parseBB`) transforma o JSON do Blockbench em ossos e cubos; `buildBB` monta uma `SkinnedMesh` rígida (1 draw call). O `MonsterView` mantém a interface de hoje e passa a compor: malha do modelo + cauda por código que segue um rastro + fumaça. A animação é uma tabela de poses por estado (offsets somados à pose de descanso), molas, pêndulos para cabelo/tiras e uma linha do tempo de dados para a morte.

**Tech Stack:** TypeScript, three 0.169, React Three Fiber, Vitest, Vite (`?raw`), Node (gerador `.mjs`), Python (`tools/gen_sfx.py`).

**Spec:** `docs/superpowers/specs/2026-12-07-carniceiro-blockbench-design.md`

## Global Constraints

- Sem dependências novas.
- `MonsterView` mantém: `constructor(tex: Textures, map: Pick<GameMap,'lockers'>, rnd?)`, `group`, `update(dt, m: MonsterLike, cam, dying = false)`, `onEvent(e)`, `drawCalls()`, `dispose()`.
- O visual só lê o estado e os eventos; a única mudança fora do visual é a tela de fim de 1 jogador esperar a cinemática.
- Monstro inteiro em ≤ 6 draw calls; ≤ 900 cubos; topo da cabeça ≤ 2,2 m.
- Textura com `NearestFilter`; 16 unidades do Blockbench = 1 m; frente do modelo = norte (−z).
- Poses de código são **somadas** à pose de descanso do arquivo.
- O gerador nunca sobrescreve um `.bbmodel` existente sem `--force`.
- Mensagens de erro e nomes de teste em português; código e comentários em inglês, como o resto do repositório.
- Verificação de cada tarefa: `npx vitest run` e `npx tsc --noEmit -p .`.
- Commits terminam com `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Branch: `carniceiro-blockbench`.

## Review Focus

1. **Osso do contrato apagado ou renomeado no Blockbench:** o teste do contrato diz qual falta; no jogo, osso opcional ausente não derruba o `MonsterView`. → Task 2 (contrato) e Task 5 (`MonsterView` com modelo sem cabelo/tiras).
2. **Teleporte, escada, saída do armário ou do teto:** o rastro reinicia; a cauda não estica pelo mapa. → Task 3.
3. **`dt` grande (aba em segundo plano) ou `dt` 0:** molas e pêndulos não explodem nem geram NaN. → Task 4 e Task 5.
4. **Morte por outro inimigo, ou com o Carniceiro longe/no armário:** sem cinemática, fim aos 2,3 s. → Task 7.
5. **Pular e pausar a cinemática:** tecla antes de 0,9 s não pula; depois pula; pausado o tempo não anda. → Task 7.

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `src/render/bbmodel.ts` (novo) | ler `.bbmodel` (`parseBB`) e montar a malha com ossos (`buildBB`, `bbTexture`) |
| `scripts/modelos/carniceiro.mjs` (novo) | gerar o modelo completo e as duas texturas embutidas |
| `src/assets/modelos/carniceiro.bbmodel` (novo) | o modelo (depois do 1º ajuste do usuário, a verdade) |
| `src/render/carniceiro/ossos.ts` (novo) | contrato: nomes de ossos obrigatórios e prefixos dos opcionais |
| `src/render/carniceiro/rastro.ts` (novo) | rastro no chão (puro) |
| `src/render/carniceiro/cauda.ts` (novo) | tubo da serpente + poça de sombra |
| `src/render/carniceiro/pendulo.ts` (novo) | pêndulo de 2 gomos (puro) |
| `src/render/carniceiro/choreo.ts` (reescrito) | tabela de poses por estado, mistura |
| `src/render/carniceiro/rig.ts` (novo) | aplica pose, rostos, mãos e pêndulos aos ossos |
| `src/render/carniceiro/morte.ts` (novo) | linha do tempo da cinemática (dados + funções puras) |
| `src/render/carniceiro/index.ts` (reescrito) | `MonsterView` |
| `src/render/carniceiro/{arm,faceCtl,faceGeo}.ts` + testes | apagados na Task 5/6 |
| `src/render/carniceiro/body.ts` | fica só o material da gosma (`makeGooMaterial`) |
| `src/render/scene.tsx`, `src/render/cameraFx.ts`, `src/audio.ts`, `tools/gen_sfx.py` | cinemática: câmera, fim, sons |
| `src/vitrine.tsx` | botões novos |

---

### Task 1: Leitor de `.bbmodel`

**Files:**
- Create: `src/render/bbmodel.ts`, `src/render/bbmodel.test.ts`
- Modify: `src/node-shims.d.ts` (declarar `*.bbmodel?raw` se o `?raw` ainda não estiver tipado)

**Interfaces:**
- Produces:

```ts
export type V3 = [number, number, number];
export type BBFaceName = 'north' | 'south' | 'east' | 'west' | 'up' | 'down';
export interface BBBone { name: string; parent: number /* -1 = root */; origin: V3; rotation: V3 /* degrees */ }
export interface BBCube { name: string; bone: number; from: V3; to: V3; origin: V3; rotation: V3; faces: Partial<Record<BBFaceName, { uv: [number, number, number, number]; texture: number }>> }
export interface BBModel { name: string; width: number; height: number; bones: BBBone[]; cubes: BBCube[]; textures: { name: string; source: string }[] }
export const BB_SCALE = 1 / 16;
/** throws Error('modelo: …') in Portuguese naming the cube/bone at fault */
export function parseBB(json: unknown): BBModel;
export interface BBMesh { mesh: THREE.SkinnedMesh; bones: Map<string, THREE.Bone>; rest: Map<string, { p: THREE.Vector3; q: THREE.Quaternion }> }
/** one rigid-skinned mesh for the whole model: each cube bound to its bone with weight 1; metres; no DOM needed */
export function buildBB(model: BBModel, material: THREE.Material): BBMesh;
/** browser only: a NearestFilter sRGB texture from an embedded data URL (fills in when the image decodes) */
export function bbTexture(source: string): THREE.Texture;
```

Convenções do Blockbench que o leitor segue: origem de grupo e `from`/`to` são absolutos na pose sem rotação; rotação de grupo e de cubo em graus, ordem de Euler `ZYX`, em torno de `origin`; UV em pixels com v a partir do topo; cubos soltos na raiz do outliner vão para um osso `raiz` criado pelo leitor; uma face sem `texture` (ou `null`) não gera triângulos; cubos com `type` diferente de `cube` são erro com o nome.

- [ ] **Step 1: testes que falham** em `bbmodel.test.ts`, com um modelo mínimo escrito à mão no teste (2 ossos aninhados, o filho com rotação `[0,0,90]`, um cubo em cada, um cubo com rotação própria):
  - `'lê ossos, pais e cubos'`: `bones.map(b => b.name)`, `parent`, `cubes[i].bone`.
  - `'cubo solto na raiz vai para o osso raiz'`.
  - `'erro diz o cubo'`: `to` com 2 números → `toThrow(/modelo: .*cubo "x"/)`; JSON sem `elements` → `toThrow(/modelo:/)`.
  - `'a malha tem 1 draw call e os cantos no lugar'`: após `buildBB` e `mesh.skeleton.update()`, transformar os vértices pela matriz do osso (helper do teste com `applyBoneTransform`) e conferir que o cubo `[0,16,0]→[16,32,16]` do osso girado 90° em Z em torno de `[0,16,0]` ocupa x∈[−1,0], y∈[1,2] (metros), tolerância 1e-5.
  - `'cubo com rotação própria gira em torno da sua origem'`.
  - `'UV em pixels vira 0..1 com v invertido'`: face `uv:[0,0,32,32]` numa textura 128 → u∈{0,0.25}, v∈{1,0.75}.
  - `'rest guarda a pose de descanso de cada osso'` e `'face sem textura não gera triângulos'`.
- [ ] **Step 2:** `npx vitest run src/render/bbmodel.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: implementar** `parseBB`, `buildBB`, `bbTexture`. `buildBB`: `THREE.Bone` por osso com posição = origem − origem do pai (× `BB_SCALE`), `rotation.order = 'ZYX'`; geometria única com `skinIndex`/`skinWeight`; rotação própria do cubo assada nos vértices (no espaço do osso); `mesh.frustumCulled = false`.
- [ ] **Step 4:** testes passam; `npx tsc --noEmit -p .` limpo.
- [ ] **Step 5: commit** `Carniceiro BB: leitor de .bbmodel`.

---

### Task 2: O modelo completo e o contrato de ossos

**Files:**
- Create: `scripts/modelos/carniceiro.mjs` (a partir de `rascunho/gerar.mjs`), `src/assets/modelos/carniceiro.bbmodel`, `src/render/carniceiro/ossos.ts`, `src/render/carniceiro/ossos.test.ts`
- Modify: `package.json` (script `"modelo:carniceiro": "node scripts/modelos/carniceiro.mjs"`)
- Delete (no fim da tarefa): `rascunho/`

**Interfaces:**
- Consumes: `parseBB` (Task 1).
- Produces (`ossos.ts`):

```ts
export const CORPOS = ['topo', 'esq', 'dir'] as const;            // the three teacher bodies
export type Corpo = (typeof CORPOS)[number];
/** bones the game needs; a missing one is an error naming it */
export const OSSOS: string[];
/** optional families found by prefix: hair strands, cloth strips, fingers */
export const PREFIXOS = { mecha: 'mecha_', tira: 'tira_', dedo: 'dedo_', polegar: 'polegar_' } as const;
/** names of the bones missing from a model ([] = fine) */
export function ossosFaltando(nomes: Iterable<string>): string[];
```

Nomes de ossos (o gerador e `OSSOS` usam exatamente estes):
- raiz: `base` (origem `[0,0,0]`, tudo é filho dele).
- por corpo `c` ∈ `topo|esq|dir`: `tronco_c`, `peito_c`, `pescoco_c`, `cabeca_c`, `queixo_c`.
- braços: `ombro_c_k`, `cotovelo_c_k`, `mao_c_k` com `k` = 1..N; `topo` tem N = 2; `esq` e `dir` têm N = 5 no gerador e o contrato exige só `k` = 1..4.
- mãos da morte: `morte_j`, `morte_cotovelo_j`, `morte_mao_j`, `morte_ferramenta_j` para `j` = 1..6; tesouras (j = 1..3) têm também `morte_lamina_j` (a lâmina que abre).
- opcionais por prefixo: `mecha_*` e `tira_*` (cada um com um filho `*_ponta`), `dedo_*`, `polegar_*`.

O que o gerador produz (medidas e pintura ficam com quem constrói, dentro destes limites):
- **Pose de descanso neutra:** troncos eretos (os laterais já inclinados ~35° para fora e ~20° para a frente no osso `tronco_esq`/`tronco_dir`), braços caídos, queixos fechados, dedos quase retos.
- `tronco_topo` sai de y = 19 (1,2 m); topo da cabeça ≤ y = 35 (2,2 m). `tronco_esq`/`tronco_dir` saem de y ≈ 17, a x = ±5.
- Lateral `esq`: homem de camisa e gravata, cabelo curto, rosto virado; lateral `dir`: mulher de cabelo preso em coque meio desfeito. 5 braços cada, de comprimentos diferentes, saindo de ombros, costelas e costas.
- Mãos da morte: braços finos e longos (≈ 1,3 m), em descanso dobrados para baixo dentro da gosma (y < 12), 3 tesouras, 2 estiletes, 1 faca.
- Duas texturas embutidas do mesmo tamanho (256×256 se 128 não couber): `carniceiro.png` (cor) e `carniceiro_brilho.png` (preto, com as íris dos 3 rostos pintadas de vermelho). Todas as faces usam `texture: 0`.
- `--force` para sobrescrever; sem ele, se o arquivo existe: mensagem `já existe; use --force para gerar por cima` e saída com código 1.

- [ ] **Step 1: testes que falham** em `ossos.test.ts`:
  - `'o modelo do Carniceiro tem todos os ossos do contrato'`: `import raw from '../../assets/modelos/carniceiro.bbmodel?raw'`; `ossosFaltando(parseBB(JSON.parse(raw)).bones.map(b => b.name))` → `[]`.
  - `'ossosFaltando diz os nomes'`: sem `queixo_esq` → `['queixo_esq']`.
  - `'limites do modelo'`: ≤ 900 cubos; maior y de qualquer `to` ≤ 35,5; 2 texturas, a segunda chamada `carniceiro_brilho.png`, mesmas dimensões.
  - `'3 rostos, mechas e tiras'`: há `cabeca_topo|esq|dir`; ≥ 10 ossos `mecha_`; ≥ 8 `tira_`; cada um tem filho `_ponta`.
  - `'o gerador não escreve por cima sem --force'`: `spawnSync('node', ['scripts/modelos/carniceiro.mjs'])` com o arquivo presente → status 1 e arquivo inalterado (comparar `mtime`/conteúdo).
- [ ] **Step 2:** rodar → FAIL (arquivo e módulo não existem).
- [ ] **Step 3:** escrever `ossos.ts`; mover o rascunho para `scripts/modelos/carniceiro.mjs` e ampliar: os 3 corpos, 12 braços, mãos da morte, textura de brilho, pose neutra, `--force`. Rodar `npm run modelo:carniceiro -- --force`.
- [ ] **Step 4:** testes passam. Conferir no navegador com `rascunho/ver.html` apontado para o arquivo novo (duas capturas: frente e 3/4), depois apagar `rascunho/`.
- [ ] **Step 5: commit** `Carniceiro BB: modelo completo e contrato de ossos`.

---

### Task 3: Rastro e cauda de serpente

**Files:**
- Create: `src/render/carniceiro/rastro.ts`, `rastro.test.ts`, `cauda.ts`, `cauda.test.ts`
- Modify: `src/render/carniceiro/body.ts` (extrair `makeGooMaterial(): { material: THREE.MeshStandardMaterial; uniforms: BodyUniforms }` do material de hoje; a classe `Body` sai na Task 5)

**Interfaces:**
- Produces:

```ts
// rastro.ts
export const RASTRO_LEN = 3.5, RASTRO_JUMP = 1.5;
export class Rastro {
  /** records the ground position; a step longer than RASTRO_JUMP (teleport, locker, ceiling drop) or a change of level |dy| > 1 restarts the trail there */
  push(x: number, y: number, z: number): void;
  /** point `d` metres back along the path (0 = head), clamped to the oldest point; never NaN */
  at(d: number, out: { x: number; y: number; z: number }): typeof out;
  /** metres travelled since the trail began (drives the S wave) */
  readonly travelled: number;
  reset(): void;
}
// cauda.ts
export const CAUDA_SEGS = 14;
export class Cauda {
  readonly mesh: THREE.Mesh; readonly pool: THREE.Mesh;       // tube (goo material) and the shadow pool decal
  constructor();
  /** world-space: bends the tube along the trail, radius 0.42 under the trunk tapering to 0.05; wave = lateral S amplitude in metres */
  update(rastro: Rastro, wave: number, time: number): void;
  readonly uniforms: BodyUniforms;
  dispose(): void;
}
```

- [ ] **Step 1: testes que falham:**
  - `rastro`: `'anda 5 m em linha: at(2) fica 2 m atrás'`; `'passo de 10 m reinicia: at(3) é o ponto novo'`; `'subir de andar reinicia'`; `'sem pontos: at devolve zeros, sem NaN'`; `'parado não acumula travelled'`; `'guarda no máximo RASTRO_LEN + folga'` (memória não cresce: 10 000 pushes → ≤ 200 pontos internos).
  - `cauda`: `'o tubo começa na cabeça do rastro e afina'` (bounding box do tubo depois de `update` contém `at(0)` e `at(3)`; raio do último anel < raio do primeiro); `'curva de 90° não torce nem gera NaN'`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar. Cauda: anéis de 8 lados reposicionados na CPU a cada quadro ao longo de `at(k * RASTRO_LEN / CAUDA_SEGS)` com deslocamento lateral `wave * sin(travelled * 2.2 − k * 0.7) * (k / CAUDA_SEGS)`; `frustumCulled = false`. A cauda fica no espaço do mundo (não é filha do `group` que gira).
- [ ] **Step 4:** PASS. **Step 5: commit** `Carniceiro BB: rastro e cauda`.

---

### Task 4: Pêndulos (cabelo e tiras)

**Files:**
- Create: `src/render/carniceiro/pendulo.ts`, `pendulo.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Pendulo { ax: Spring; az: Spring; bx: Spring; bz: Spring }   // root and tip swing angles (rad) about local x and z
export const novoPendulo: () => Pendulo;
/**
 * One step. `down` is world-down in the strand's parent space (unit vector: (0,-1,0) upright, (0,1,0) on the ceiling);
 * `accel` is the parent's acceleration in that space (m/s²). The strand settles hanging along `down` and lags behind accel.
 * dt is clamped to 1/20; angles are clamped to ±2.6 rad.
 */
export function stepPendulo(p: Pendulo, down: V3, accel: V3, dt: number, stiff?: number): void;
```

- [ ] **Step 1: testes que falham:** `'em pé, descansa em zero'`; `'no teto vira para o outro lado'` (|ax| ou |az| converge para ~π limitado a 2,6 — conferir que o sinal acompanha `down`); `'aceleração para a frente joga a mecha para trás e depois volta'`; `'a ponta atrasa em relação à raiz'`; `'dt 0, dt 5 e 600 passos de dt aleatório não geram NaN nem passam de 2,6'`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar com `springTo` de `src/render/anim.ts`. **Step 4:** PASS. **Step 5: commit** `Carniceiro BB: pêndulos`.

---

### Task 5: `MonsterView` novo — modelo, cauda, poses por estado

**Files:**
- Rewrite: `src/render/carniceiro/choreo.ts`, `choreo.test.ts`, `index.ts`, `index.test.ts`
- Create: `src/render/carniceiro/rig.ts`, `rig.test.ts`
- Delete: `src/render/carniceiro/arm.ts`, `arm.test.ts`, `body.test.ts` (o que testava a esfera), classe `Body`
- Modify: `src/vitrine.tsx` só se algo deixar de compilar (`ARMS`, `FACES`)

**Interfaces:**
- Consumes: `parseBB`, `buildBB`, `bbTexture`, `OSSOS`, `PREFIXOS`, `ossosFaltando`, `Rastro`, `Cauda`, `stepPendulo`, `makeGooMaterial`, `Smoke`.
- Produces (`choreo.ts`):

```ts
export type MonsterLike = Pick<Monster, 'x' | 'y' | 'z' | 'yaw' | 'state' | 't' | 'chasing' | 'lockerId'>;
export type MaosModo = 'pendurado' | 'tatear' | 'alcancar' | 'rastejar' | 'aberto' | 'caido' | 'debater' | 'golpear' | 'teto' | 'agarrar';
export interface Pose {
  visible: boolean;
  /** radians, added to rest: trunk pitch (＋ forward), side bodies spread (＋ outward) and reach (＋ forward) */
  lean: number; spread: number; reach: number;
  /** metres the top body rises (＋) or sinks into the goo */
  rise: number;
  /** tail: lateral wave amplitude (m) and coil 0..1 (1 = trail pulled in under the body) */
  wave: number; coil: number;
  /** faces: 0..1 how hard they track the dreamer; jaw 0..1; neck snaps per second; tremor 0..1 */
  attention: number; jaw: number; snaps: number; tremor: number;
  /** goo shader */
  pulse: number; convulse: number;
  maos: MaosModo;
}
export function poseFor(state: MState, chasing: boolean): Pose;     // calm states take the chase pose while chasing, as today
export function blendPose(a: Pose, b: Pose, k: number): Pose;       // numbers lerp; visible and maos switch at k >= 0.5
export function transitionTime(to: MState): number;                 // windup 0.08, dropping 0.1, others 0.15–0.4
```

- Produces (`rig.ts`):

```ts
export class Rig {
  constructor(bb: BBMesh, rnd: () => number);
  /** numbers of `pose` go through springs; camLocal = the dreamer's eye in the model's space (null = nobody to look at) */
  update(dt: number, pose: Pose, o: { camLocal: THREE.Vector3 | null; down: V3; accel: V3; cycle: number; time: number }): void;
  scream(corpo: Corpo | 'todos', secs?: number): void;
  /** world position of a named bone (after update) */
  bonePos(name: string, out: THREE.Vector3): THREE.Vector3;
  readonly jawOpen: Record<Corpo, number>;                           // for tests and audio sync
}
```

- `index.ts` continua exportando `MonsterView`, `MonsterLike`, `SMOKE_COUNT`; `ARMS` e `FACES` saem (`FACES = 3` pode ficar se a vitrine usar).

Comportamento (os valores de pose/mola ficam com quem constrói, ajustados na vitrine; a tabela do spec "Coreografia por estado" é a referência):
- O modelo é lido uma vez por módulo (`?raw` → `parseBB`) e cada `MonsterView` faz seu `buildBB`. Material: `MeshStandardMaterial` com `map` e `emissiveMap` (a 2ª textura), `emissive` branco, `roughness` 0,9, `NearestFilter`.
- Ossos faltando do contrato: `console.error('modelo: faltam os ossos …')` uma vez e o `Rig` ignora o que não acha (não lança).
- `group` (o que as cenas adicionam) fica na origem do mundo, sem transformação; um `inner` leva a posição `m.x/y/z` e o `yaw` amortecido; a `Cauda`, que trabalha em coordenadas do mundo, é irmã de `inner` dentro de `group`. Na partida e no lobby o `group` é filho de outro grupo já posicionado: lá o `MonsterLike` recebido já está em coordenadas desse pai, então nada muda.
- `ceiling`: `inner` de cabeça para baixo como hoje; `down` passado ao `Rig` é `(0,1,0)`; a cauda encolhe (`coil` 1) junto ao forro.
- `inLocker`/`toLocker` como hoje (invisível / andando); `exitLocker`: mãos primeiro (`maos: 'agarrar'`), corpo com `rise` negativo subindo.
- Rostos: cada cabeça vira para `camLocal` com atraso próprio (0,3 / 0,8 / 1,4 s), limite ±70°; estalos de 20–60° em 1–2 quadros à taxa `snaps`; queixo = `jaw` + tremor; `scream` segura o queixo aberto pelo tempo dado. Eventos: `chaseStart` → 1 rosto (às vezes 2); `ceilingDrop` → 2; `lockerBurst` → todos + escorrer como hoje; `death` → todos.
- Mãos (`maos`): dedos por prefixo `dedo_`; `rastejar` alterna os conjuntos esq/dir conforme `cycle` (distância andada, como `CRAWL_LEN` hoje): parado quase não mexe.
- `dying` nesta tarefa: os 3 rostos gritam e o corpo do topo avança para a câmera (a cinemática completa vem na Task 7).
- `drawCalls()`: modelo 1 + cauda 1 + poça 1 + fumaça 1 = 4.

- [ ] **Step 1: testes que falham.** `choreo.test.ts`: todo `MState` tem pose; `inLocker` invisível; `chase` tem `lean` e `wave` maiores que `patrol`; `windup` tem `coil` > 0,5 e `jaw` > 0,5; `blendPose(a,b,0) = a`, `(…,1) = b`; perseguindo, `patrol` devolve a pose de `chase`. `rig.test.ts` (com o modelo real): `'pose neutra deixa os ossos no descanso'` (lean/spread/reach 0, após assentar: quaternions ≈ rest, tolerância 0,02, exceto pêndulos); `'lean inclina o tronco do topo para a frente'` (`bonePos('cabeca_topo')` avança em −z); `'spread abre os corpos laterais'`; `'os rostos viram para quem olha, com atraso diferente'`; `'scream abre o queixo e depois fecha'`; `'modelo sem mechas e sem tiras funciona'` (filtrar esses ossos de um clone do `BBModel`); `'dt 0, dt 0,5 e dt aleatório não geram NaN em nenhum osso'`. `index.test.ts`: reaproveitar os casos de hoje que ainda valem — ≤ 6 draw calls; invisível no armário; `lockerBurst` escorre e todos gritam; `chaseStart` faz ao menos um rosto gritar; estado muda sem evento e nada fica preso; no teto fica junto do forro e de cabeça para baixo; `dt` 0 e 0,1 não quebram; `dispose` libera geometrias e materiais; virar é suave; parado quase não rasteja; trocar de estado andando não faz a inclinação saltar; **novo:** `'teleporte não estica a cauda'` (mover 20 m num quadro → bounding box da cauda ≤ 4,5 m de lado); `'topo da cabeça ≤ 2,3 m em patrulha'`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar `choreo.ts`, `rig.ts`, `index.ts`; apagar os arquivos antigos.
- [ ] **Step 4:** `npx vitest run` inteiro e `tsc` passam (menu, lobby, partida e vitrine compilam sem mudança de chamada).
- [ ] **Step 5: navegador:** `?vitrine` — capturas em `patrol`, `chase`, `windup`, `ceiling`; anotar FPS e draw calls no ledger.
- [ ] **Step 6: commit** `Carniceiro BB: MonsterView novo`.

---

### Task 6: Vida — mãos, saída do armário, perseguição no jogo

Ajuste fino visto no jogo real; separado da Task 5 para a revisão poder aceitar a estrutura e rejeitar a animação.

**Files:**
- Modify: `src/render/carniceiro/rig.ts`, `choreo.ts`, `index.ts`, testes correspondentes; `src/vitrine.tsx` (botão "andar em círculo", para ver a serpente e o rastejar)

**Interfaces:** nenhuma nova.

- [ ] **Step 1: testes que falham:** `'rastejando, os dois conjuntos alternam'` (em `chase` andando 4 m: o sinal de `reach` do conjunto esq e do dir trocam ao menos 2 vezes, defasados); `'bote: os conjuntos fecham em menos de 0,2 s'`; `'breaking: golpes para baixo alternados'`; `'exitLocker: as mãos ficam à frente do tronco'` (z local das `mao_esq_1`/`mao_dir_1` < z do `peito_topo`); `'em curva o tronco inclina para dentro'` (yaw girando → roll com o sinal da curva); `'cabelo atrasa numa arrancada'`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar.
- [ ] **Step 4: navegador, jogo de 1 jogador** (`?nolock`, `window.__dbg`): provocar uma perseguição, uma quebra de barricada, uma saída de armário e uma queda do teto; conferir que o aviso do bote continua legível; uma partida de duas abas com o pesadelo visto pelo sonhador; menu e lobby. Anotar no ledger o que foi visto.
- [ ] **Step 5: commit** `Carniceiro BB: mãos, armário e perseguição`.

---

### Task 7: A cinemática de morte (1 jogador)

**Files:**
- Create: `src/render/carniceiro/morte.ts`, `morte.test.ts`
- Modify: `src/render/carniceiro/index.ts` + teste, `src/render/scene.tsx`, `src/render/cameraFx.ts` (+ teste), `src/audio.ts` (nomes novos em `NAMES`), `tools/gen_sfx.py` (sons `baque`, `tesoura`, `golpe`), `src/vitrine.tsx`

**Interfaces:**
- Produces (`morte.ts`):

```ts
export const MORTE_SECS = 6.0, MORTE_PULAR = 0.9, MORTE_ALCANCE = 2.5, FIM_SIMPLES = 2.3;
export type FaseMorte = 'grito' | 'queda' | 'maos' | 'golpes' | 'fim';
export const FASES: { fase: FaseMorte; de: number; ate: number }[];           // 0–0.9, 0.9–1.6, 1.6–2.4, 2.4–5.4, 5.4–6.0
export const faseEm: (t: number) => FaseMorte;
/** the strikes: time of impact and which death hand (0..5); ~14, inside 2.4..5.4 plus the last at 5.4 with every hand; gaps shrink */
export const GOLPES: { t: number; mao: number }[];
/** per hand at time t: 0 hidden in the goo … 1 raised; and strike 0..1 (1 at the moment of impact) */
export function maoEm(mao: number, t: number): { subida: number; golpe: number };
/** strikes whose impact falls in (t0, t1] — for sound, camera jolt and red flash */
export function golpesEntre(t0: number, t1: number): number[];
/** was it the Carniceiro? the death event's origin within MORTE_ALCANCE of him, and he is not in a locker */
export function foiOCarniceiro(from: { x: number; z: number } | undefined, m: Pick<MonsterLike, 'x' | 'z' | 'state'>): boolean;
/** a key during the cinematic: skips only after MORTE_PULAR */
export const podePular: (t: number) => boolean;
```

- `MonsterView.update(dt, m, cam, dying)`: `dying` continua booleano (a cena decide com `foiOCarniceiro`); o view conta o próprio `deathT` e expõe `readonly deathT: number` e `golpesAgora: number[]` (os golpes do último quadro).
- `CameraRig` ganha `kill(t: number, face: THREE.Vector3)`: 0–0,9 olha para o rosto e treme; 0,9–1,6 cai de costas (altura dos olhos → 0,25 m, pitch → para cima); depois fica no chão olhando para cima; `jolt()` por golpe.

Comportamento:
- `scene.tsx`: no evento `death`, guardar `kill = foiOCarniceiro(e, m)`. Se `kill`: `mv.update(..., true)`, câmera por `cam.kill`, `fx` com clarão vermelho por golpe e vinheta crescente, sons (`jumpscare` em 0; `baque` em 0,9; `tesoura` em 1,6–2,4; `golpe` por golpe), corte para o preto a 5,4; `onEnd('dead')` em `MORTE_SECS`, ou antes se `podePular(deathT)` e houver tecla/clique. Se não `kill`: `mv.update(..., false)`, queda de câmera de hoje, `onEnd` em `FIM_SIMPLES`.
- Pausado: `deathT` não anda (a cena já passa `dt` 0 quando pausada — conferir e, se não, passar).
- Partidas (`matchScene.tsx`): nada muda.
- Vitrine: botões "Morte (6 s)" (toca a cinemática com a câmera da vitrine presa como a do jogo) e "Mãos da morte" (levanta e deixa visíveis); "Recarregar modelo" refaz o `MonsterView` (o Vite já recarrega o `?raw` salvo).

- [ ] **Step 1: testes que falham.** `morte.test.ts`: `'as fases cobrem 0 a 6,0 s sem buracos'`; `'cerca de 14 golpes, todos entre 2,4 e 5,4, com intervalos que encolhem'` (12 ≤ n ≤ 16 antes do final; último em 5,4 com as 6 mãos); `'toda mão golpeia ao menos duas vezes'`; `'antes de 1,6 s as mãos estão escondidas; em 2,4 s todas subiram'`; `'golpesEntre não perde nem repete golpe com dt irregular'` (somar sobre passos aleatórios = `GOLPES.length`); `'foiOCarniceiro: perto sim; longe não; no armário não; sem origem não'`; `'podePular só depois de 0,9 s'`. `index.test.ts`: `'na morte as mãos da morte sobem e ficam visíveis; fora dela ficam dentro da gosma'` (y de `morte_mao_1` < 0,75 m em patrulha; > 1 m em `deathT` 2,4); `'dying com dt 0 não avança'`. `cameraFx.test.ts`: `'kill: a câmera termina perto do chão olhando para cima'`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar `morte.ts`, a parte do `Rig`/`MonsterView`, `CameraRig.kill`, `scene.tsx`; gerar os 3 sons com `tools/gen_sfx.py` (mesmo formato e pasta dos atuais) e registrar em `NAMES`.
- [ ] **Step 4:** suíte inteira e `tsc` passam.
- [ ] **Step 5: navegador:** vitrine "Morte (6 s)" com capturas em 0,5 / 1,3 / 2,2 / 4,0 s; no jogo, morrer para o Carniceiro (cronometrar ≈ 6 s até a tela de fim), pular com uma tecla depois do grito, e morrer para um Retorcido (fim em ≈ 2,3 s, sem cinemática). FPS e draw calls no ledger.
- [ ] **Step 6: commit** `Carniceiro BB: cinemática de morte`.

---

### Task 8: Entrega para o Blockbench

**Files:**
- Modify: `README.md` (seção curta "Ajustar o Carniceiro no Blockbench": abrir o arquivo, não renomear ossos do contrato, pintar o brilho na 2ª textura, salvar, `npx vitest run`)

- [ ] **Step 1:** salvar um ajuste à mão no `.bbmodel` (mudar a cor de um pixel pela edição do JSON de teste, em cópia) e conferir que o dev server recarrega e a vitrine mostra; desfazer.
- [ ] **Step 2:** suíte inteira, `tsc`, `npm run build`.
- [ ] **Step 3: commit** `Carniceiro BB: como ajustar no Blockbench`.
