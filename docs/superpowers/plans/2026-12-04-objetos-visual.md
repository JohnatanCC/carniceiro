# Barricadas, armários e móveis — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar as caixas de barricadas, armários do Carniceiro, gavetas/armários de busca e móveis por modelos feitos por código. Os objetos que mudam ganham animações ligadas aos eventos do jogo.

**Architecture:**
- **Pasta nova:** os objetos que mudam vão para `src/render/objects/` e substituem `src/render/dynamic.ts`.
- **Lógica de animação:** fica em funções puras (`anim.ts`), testadas sem GPU.
- **Desenho:** cada tipo de peça é uma `InstancedMesh`. A luz assada vem por instância, num atributo `ibaked` lido por um material `bakedInstMat`, para cada armário receber a luz do seu lugar.
- **Móveis parados:** continuam na malha estática do mundo, agora montados em `src/render/furniture.ts`.

**Tech Stack:** three 0.169, React Three Fiber 8, TypeScript, Vitest 2 (node).

**Spec:** `docs/superpowers/specs/2026-12-04-objetos-visual-design.md`

## Global Constraints

- three.js 0.169 + React Three Fiber, **sem novas dependências**.
- `src/sim/**` não muda: IA, regras, tempos, posições e formato do mapa ficam iguais. O visual só lê o estado e os eventos.
- **Barricada derrubada:**
  - A queda dura ~0,25 s e termina **inclinada**: topo apoiado no fim da 2ª célula, a ~1,1 m de altura (2,3 m sobre 2 m de vão, ≈ 60° da vertical).
  - Não passa das 2 células.
  - Se não houver apoio no fim da 2ª célula, desenha um caixote ou toco de apoio dentro dela.
- **Quebra:** a barricada que está sendo quebrada é a derrubada mais próxima do Carniceiro em `breaking`, até 2,5 m.
- **Porta no `lockerBurst`:** abre em ~0,1 s até ~110° e volta com amortecimento até fechar.
- **Gaveta:** abre proporcional a `progress`. Se a busca for cancelada, volta em ~0,3 s. Depois de `searched`, fica entreaberta.
- **Móveis:**
  - Um bloco de `t` vira uma mesa só: com 1 célula de largura, mesa do professor com gaveta; mais largo, mesa grande.
  - Um bloco de `o` vira uma coluna larga com rodapé.
  - Uma fileira de `b` vira um banco comprido.
  - `k`, `s`, `B` e `p` continuam um por célula.
- **Carteiras:** olham para a mesa (`t`) mais próxima na mesma sala. Sem mesa, olham para a parede mais próxima no eixo mais longo da sala. A cadeira fica do lado oposto.
- Nenhum modelo sai da(s) sua(s) célula(s). ~10% das carteiras ficam desarrumadas, com semente fixa.
- Os objetos que mudam usam **no máximo ~20 draw calls** (hoje são ~90).
- Textos visíveis em português.

## Review Focus

1. **Evento chega no mesmo quadro em que o estado já mudou** (`palletDrop` e depois `palletBreak` em menos de 0,25 s, ou derrubada durante a animação). A animação não pode travar num estado intermediário: o visual sempre termina no estado atual do mapa. → teste na Task 3.
2. **Reinício da partida:** geometrias, materiais e instâncias liberados no `dispose`. → teste na Task 6.
3. **Recipiente sem nenhuma célula livre ao lado** (canto fechado), ou mais de uma: a escolha da frente é determinística e nunca aponta para parede. → teste na Task 1.
4. **Busca trocada de recipiente no meio** (o `target` muda): o anterior fecha e o novo abre. → teste na Task 5.
5. **`dt` grande (0,1) ou zero:** molas e quedas não explodem nem viram NaN. → testes nas Tasks 1 e 4.

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `src/render/objects/anim.ts` | funções puras: queda da barricada, mola da porta, abertura da gaveta, barricada sendo quebrada, frente do recipiente |
| `src/render/objects/parts.ts` | `bakedInstMat` + `Parts` (uma `InstancedMesh` com luz assada por instância) |
| `src/render/objects/models.ts` | geometrias: estrado, apoio, lasca, pedaço de tábua, carcaça, porta e cadeado do armário, gaveteiro, gaveta, armário de busca, porta dele, névoa |
| `src/render/objects/pallets.ts` | `PalletsView` |
| `src/render/objects/lockers.ts` | `LockersView` (tremor, cadeado, luta, estouro, névoa pelas frestas) |
| `src/render/objects/containers.ts` | `ContainersView` |
| `src/render/objects/index.ts` | `Dynamic` (junta as três, recebe eventos) |
| `src/render/furniture.ts` | móveis parados: blocos, direção das carteiras, modelos |
| `src/vitrineObjetos.tsx` | página `?vitrine=objetos` |
| Modificar `src/render/world.ts` | troca o bloco de móveis e recipientes por `buildFurniture` |
| Modificar `src/render/scene.tsx` | `new Dynamic(game, world.light, tex)`, `dyn.onEvent(e)`, remove `dyn.shake(...)` |
| Modificar `src/main.tsx` | `?vitrine=objetos` |
| Remover `src/render/dynamic.ts` | substituído |

Tipos compartilhados (Task 1, `anim.ts`):

```ts
export type GameLike = {
  map: Pick<GameMap, 'lockers' | 'containers' | 'pallets' | 'cells' | 'block' | 'zones' | 'zoneOf' | 'props'>;
  monster: Pick<Monster, 'x' | 'y' | 'z' | 'state' | 'fog' | 'lockerId'>;
  player: { action: Action | null };
};
```

---

### Task 1: Funções puras de animação e posicionamento

**Files:** Create `src/render/objects/anim.ts`, `src/render/objects/anim.test.ts`

**Interfaces:**
- **Produces:**
  - `GameLike` (acima).
  - `PALLET_FALL = 0.25`, `PALLET_REST = Math.acos(2 / 2.3)`, aproximadamente 1,054 rad da vertical.
  - `palletFallAngle(t: number): number`: 0 em pé até `PALLET_REST`. Acelerado (quadrático) até `PALLET_FALL`, depois um quique pequeno que termina parado em `PALLET_REST` até 0,4 s. Nunca passa de `PALLET_REST + 0.05`.
  - `class DoorSpring { angle: number; vel: number; kick(open: number): void; step(dt: number): void }`:
    - `kick` leva o ângulo até `open` (≈ 1,9 rad) em ~0,1 s.
    - Depois, uma mola amortecida (k ≈ 40, c ≈ 5) volta a 0.
    - O ângulo é limitado a [0, 2,0]; ao bater em 0, quica com perda.
    - Integração em sub-passos de no máximo 1/120 s.
  - `drawerTarget(c: Container, action: Action | null): number`, em 0..1:
    - Durante a busca deste recipiente: `0.15 + 0.85 * progress`.
    - `searched`: 0.35.
    - Fora isso: 0.
  - `approach(v: number, to: number, dt: number, time = 0.3): number`: aproxima linearmente com velocidade `1 / time`.
  - `breakingPallet(g: GameLike): number`: id da barricada `down` mais próxima do Carniceiro em `breaking`, no mesmo andar e até 2,5 m do centro dela; −1 se nenhuma.
  - `containerFront(map, c: Container): [number, number]`:
    - Vizinho em 4 direções com `cells == FLOOR`, `block == B_NONE` e, se possível, na mesma zona.
    - Ordem de preferência: +z, −z, +x, −x.
    - Sem nenhum livre: `[0, 1]`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
describe('queda da barricada', () => {
  it('começa em pé e termina inclinada em ~1,05 rad', () => { expect(palletFallAngle(0)).toBe(0); expect(palletFallAngle(0.4)).toBeCloseTo(PALLET_REST, 3); expect(palletFallAngle(5)).toBeCloseTo(PALLET_REST, 3); });
  it('chega ao apoio em 0,25 s e nunca passa muito dele', () => { expect(palletFallAngle(0.25)).toBeGreaterThan(PALLET_REST - 0.02); for (let t = 0; t < 1; t += 0.005) expect(palletFallAngle(t)).toBeLessThanOrEqual(PALLET_REST + 0.05); });
  it('acelera (cai, não desliza)', () => { expect(palletFallAngle(0.125)).toBeLessThan(PALLET_REST * 0.4); });
  it('topo apoiado a ~1,1 m', () => expect(2.3 * Math.cos(PALLET_REST)).toBeCloseTo(1.13, 1));
});
describe('mola da porta', () => {
  it('abre rápido e volta a fechar', () => { const d = new DoorSpring(); d.kick(1.9); let max = 0; for (let i = 0; i < 6; i++) { d.step(1 / 60); max = Math.max(max, d.angle); } expect(max).toBeGreaterThan(1.7); for (let i = 0; i < 300; i++) d.step(1 / 60); expect(d.angle).toBeLessThan(0.02); });
  it('dt grande ou zero não explode', () => { const d = new DoorSpring(); d.kick(1.9); d.step(0); for (let i = 0; i < 50; i++) d.step(0.1); expect(Number.isFinite(d.angle)).toBe(true); expect(d.angle).toBeGreaterThanOrEqual(0); expect(d.angle).toBeLessThanOrEqual(2); });
});
describe('gaveta', () => {
  it('segue o progresso da busca deste recipiente', () => { expect(drawerTarget(C, { kind: 'search', progress: 0.5, target: C.id })).toBeCloseTo(0.575); });
  it('outra ação ou outro alvo: fechada; procurada: entreaberta', () => { expect(drawerTarget(C, { kind: 'search', progress: 0.5, target: 99 })).toBe(0); expect(drawerTarget({ ...C, searched: true }, null)).toBe(0.35); });
  it('approach volta em 0,3 s', () => { let v = 1; for (let i = 0; i < 18; i++) v = approach(v, 0, 1 / 60); expect(v).toBe(0); });
});
describe('barricada sendo quebrada', () => { /* GameLike falso: 2 barricadas down; monstro em breaking a 1 m da segunda → id dela; a 3 m → -1; em chase → -1; barricada up → -1 */ });
describe('frente do recipiente', () => {
  it('aponta para célula livre', () => { /* mapa real buildMap(1): para cada container, a célula frente é FLOOR e block B_NONE */ });
  it('determinística e sem célula livre devolve [0,1]', () => { /* mapa falso com recipiente cercado */ });
});
```
(`C` é um `Container` falso.)

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/objects/anim.test.ts`. Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implementar `anim.ts`.**
- [ ] **Step 4: Rodar e ver passar.** Expected: PASS.
- [ ] **Step 5: Commit.** `Animações puras dos objetos`

---

### Task 2: Peças instanciadas com luz assada e geometrias

**Files:** Create `src/render/objects/parts.ts`, `src/render/objects/models.ts`, `src/render/objects/parts.test.ts`

**Interfaces:**
- **Consumes:** `RGB`, `LightFn` de `src/render/builder.ts`.
- **Produces:**
  - `bakedInstMat(params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial`. Igual a `bakedMat`, mas lê `attribute vec3 ibaked` (por instância) em vez de `baked`. Também define `customProgramCacheKey`.
  - `class Parts`:
    - `constructor(geo: THREE.BufferGeometry, mat: THREE.Material, count: number)`
    - `mesh: THREE.InstancedMesh`
    - `set(i: number, m: THREE.Matrix4): void`
    - `hide(i: number): void` (matriz de escala zero)
    - `light(i: number, c: RGB): void`
    - `flush(): void` (marca `needsUpdate` só se algo mudou)
    - `dispose(): void`
    - O atributo `ibaked` é um `InstancedBufferAttribute` de `count × 3`, e todas as instâncias começam escondidas.
  - Em `models.ts`, cada função devolve uma `BufferGeometry` com `position`, `normal` e `uv`, montada com `mergeGeometries`. A origem fica na base, no centro da célula. A frente é +z para armários e recipientes. Para o estrado, o eixo comprido é +y.
    - `palletGeo()`: 5 a 6 tábuas verticais de larguras diferentes, 2 travessas e cabeças de prego. Ocupa 0,95 (x) × 2,3 (y) × 0,12 (z); a base é o eixo de giro.
    - `crateGeo()`: apoio de 0,35 × 1,1 × 0,35.
    - `splinterGeo()`: lasca pequena.
    - `plankPieceGeo()`: pedaço de tábua de 0,6 × 0,04 × 0,12.
    - `lockerBodyGeo()`: carcaça de 0,94 × 2,0 × 0,86, aberta na frente, com rodapé e topo.
    - `lockerDoorGeo()`: porta de 0,9 × 1,9 com dobradiça em x = −0,45, frestas (fendas recortadas por caixas finas escuras), puxador e plaquinha.
    - `padlockGeo()`
    - `drawerBodyGeo()`: gaveteiro de 0,9 × 0,84 × 0,9 com 3 vãos.
    - `drawerGeo()`: gaveta com puxador.
    - `cabinetBodyGeo()`: 0,9 × 1,8 × 0,9.
    - `cabinetDoorGeo()`: meia porta com dobradiça na borda.
    - `fogQuadGeo()`: plano 1 × 1.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('material lê ibaked por instância', () => { /* onBeforeCompile com ShaderLib.lambert: vertexShader contém 'attribute vec3 ibaked' e não 'attribute vec3 baked;' */ });
it('Parts começa com tudo escondido e guarda a luz', () => { const p = new Parts(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4); /* escala da instância 0 == 0 */ p.light(2, [0.5, 0.4, 0.3]); expect(p.mesh.geometry.getAttribute('ibaked').getX(2)).toBeCloseTo(0.5); });
it('cada geometria cabe na sua célula e tem a base no chão', () => {
  for (const [name, g] of Object.entries(ALL_GEOS())) { g.computeBoundingBox(); const b = g.boundingBox!; expect(b.min.y, name).toBeGreaterThanOrEqual(-1e-3); if (name !== 'pallet') { expect(b.max.x - b.min.x, name).toBeLessThanOrEqual(1); expect(b.max.z - b.min.z, name).toBeLessThanOrEqual(1); } expect(g.getAttribute('uv'), name).toBeDefined(); }
});
it('estrado tem 2,3 m e porta do armário gira na dobradiça (x mínimo ≈ 0)', () => { /* palletGeo bbox y ≈ 2.3; lockerDoorGeo bbox min.x ≈ 0 (origem na dobradiça) */ });
```
(`ALL_GEOS` é um mapa nome → geometria, montado no teste.)

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/objects/parts.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar `parts.ts` e `models.ts`.**
- [ ] **Step 4: Rodar e ver passar.** Expected: PASS.
- [ ] **Step 5: Commit.** `Peças instanciadas e modelos dos objetos`

---

### Task 3: Barricadas

**Files:** Create `src/render/objects/pallets.ts`, `src/render/objects/pallets.test.ts`

**Interfaces:**
- **Consumes:** Tasks 1 e 2 (`Parts`, `palletFallAngle`, `breakingPallet`, geometrias).
- **Produces:** `class PalletsView`:
  - `constructor(g: GameLike, light: LightFn, mats: { wood: THREE.Material; dark: THREE.Material }, rnd?: () => number)`
  - `parts: Parts[]`
  - `onEvent(e: GameEvent): void`
  - `update(dt: number): void`
  - `poseOf(id: number): { angle: number; shake: number; broken: boolean }`
  - `dispose(): void`

**Comportamento:**
- **Peças:** `Parts` de estrado (1 por barricada), apoio (1 por barricada; visível só se a célula depois da 2ª não for parede nem bloqueio), lascas (pool de 40) e pedaços de tábua (6 por barricada).
- **Em pé:** como hoje, encostado na borda da célula inicial, levemente inclinado (0,07 rad).
- **Queda:** no `palletDrop` com `e.id`, um relógio de queda começa. Ângulo = `palletFallAngle(t)` em torno da base, girando na direção das células: eixo z se `alongX`, eixo x se não.
  - Se o mapa já está `down` sem evento (início de cena, evento perdido), a barricada vai direto para `PALLET_REST`.
  - **Regra-mestra:** o visual sempre converge para o estado do mapa.
- **Quebrando:** se `breakingPallet(g) === id`, o tremor sobe a cada ~0,55 s (o mesmo ritmo do golpe dos braços) e solta 2 a 3 lascas por golpe.
- **Quebrada:** no `palletBreak` (ou mapa `broken`), o estrado some e os 6 pedaços voam com velocidade e rotação por ~0,6 s, com gravidade. Depois param no chão (y = altura do pedaço / 2) dentro das 2 células e ficam assim.
- **Lascas:** vivem 0,8 s e caem.

- [ ] **Step 1: Escrever os testes que falham** (`GameLike` com 1 barricada `alongX` nas células (5,5) e (6,5))

```ts
it('em pé fica de pé; derrubada termina inclinada no ângulo de apoio', () => { const v = mk(); v.update(1 / 60); expect(v.poseOf(0).angle).toBeLessThan(0.1); g.map.pallets[0].state = 'down'; v.onEvent({ type: 'palletDrop', id: 0 }); for (let i = 0; i < 30; i++) v.update(1 / 60); expect(v.poseOf(0).angle).toBeCloseTo(PALLET_REST, 2); });
it('a inclinada não sai das 2 células', () => { /* depois da queda: bounding box da instância 0 (geo bbox × matriz) em x dentro de [5, 7] e z dentro de [5, 6] (+ tolerância 0.05) */ });
it('mapa down sem evento: vai direto para o apoio', () => { /* state='down' antes do 1º update; um update → angle ≈ PALLET_REST */ });
it('derrubada e quebrada em menos de 0,25 s termina como entulho', () => { /* palletDrop, 3 updates, state='broken' + palletBreak, 60 updates → poseOf(0).broken, estrado escondido, pedaços com y máximo < 0.4 */ });
it('treme enquanto o Carniceiro quebra e solta lascas', () => { /* monster breaking a 1 m: depois de 1 s shake > 0 e há lascas visíveis */ });
it('apoio só aparece quando não há parede no fim', () => { /* célula (7,5) WALL → apoio escondido; FLOOR → visível */ });
```

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/objects/pallets.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar `pallets.ts`.**
- [ ] **Step 4: Rodar e ver passar.** Expected: PASS.
- [ ] **Step 5: Commit.** `Barricadas que tombam, tremem e se quebram`

---

### Task 4: Armários do Carniceiro

**Files:** Create `src/render/objects/lockers.ts`, `src/render/objects/lockers.test.ts`

**Interfaces:**
- **Consumes:** Tasks 1 e 2 (`DoorSpring`, `Parts`, `lockerBodyGeo`, `lockerDoorGeo`, `padlockGeo`, `fogQuadGeo`).
- **Produces:** `class LockersView`:
  - `constructor(g: GameLike, light: LightFn, mats: { metal: THREE.Material; lock: THREE.Material; fog: THREE.Material }, rnd?: () => number)`
  - `onEvent(e: GameEvent): void`
  - `update(dt: number, cam?: THREE.Camera): void`
  - `doorAngle(id: number): number`
  - `lockVisible(id: number): boolean`
  - `dispose(): void`

**Comportamento:**
- **Peças:**
  - `Parts` de carcaça, porta e cadeado, uma instância de cada por armário.
  - Névoa: `Parts` com 12 quads billboard e `MeshBasicMaterial` transparente com a textura de fumaça. A opacidade de cada quad vai na escala; o `fog` do monstro aparece e some como hoje.
- **Variação:** cada armário tem uma pequena rotação e amassado por semente: escala desigual, até 3%, na porta.
- **`lockerShake` (`e.id`):**
  - Carcaça treme como hoje: duração 0,9 s, amplitude 0,05.
  - A porta bate de 0 a 0,12 rad em ritmo rápido.
- **`lockStruggle`:** por 3 s, a porta estufa: escala z da porta 1 → 1,15 em pancadas e bate até 0,2 rad. O cadeado pula.
- **`lockBreak`:** o cadeado cai até o chão em 0,4 s, com gravidade e rotação, e some 2 s depois.
- **`lockerBurst`:** `DoorSpring.kick(1.9)` na porta daquele armário.
- **Cadeado visível:** quando `map.lockers[i].locked`, ou enquanto cai.
- **Névoa:** quando `monster.fog && lockerId >= 0`, os quads saem das frestas (topo e base da porta, `l.dx/dz`) e sobem e espalham como hoje, virados para `cam`. Sem câmera, usam a orientação do grupo.
- **Matrizes:** só são recalculadas para armários animando; os parados usam a matriz guardada.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('lockerBurst abre a porta e ela volta a fechar', () => { const v = mk(); v.onEvent({ type: 'lockerBurst', id: 0 }); let max = 0; for (let i = 0; i < 10; i++) { v.update(1 / 60); max = Math.max(max, v.doorAngle(0)); } expect(max).toBeGreaterThan(1.7); for (let i = 0; i < 300; i++) v.update(1 / 60); expect(v.doorAngle(0)).toBeLessThan(0.02); });
it('cadeado aparece trancado e cai no lockBreak', () => { /* locked=true → lockVisible; locked=false + lockBreak → ainda visível caindo, y diminui; 3 s depois → escondido */ });
it('lockerShake e lockStruggle mexem a porta e não deixam NaN', () => { /* doorAngle > 0 durante; volta a 0 depois; dt 0.1 × 50 → finito */ });
it('névoa aparece com fog e some sem', () => { /* monster.fog=true, lockerId=0: depois de 1 s algum quad com escala > 0.2; fog=false: depois de 2 s todos escondidos */ });
```

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/objects/lockers.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar `lockers.ts`.**
- [ ] **Step 4: Rodar e ver passar.** Expected: PASS.
- [ ] **Step 5: Commit.** `Armários do Carniceiro com porta, cadeado e névoa pelas frestas`

---

### Task 5: Gavetas e armários de busca

**Files:** Create `src/render/objects/containers.ts`, `src/render/objects/containers.test.ts`

**Interfaces:**
- **Consumes:** Tasks 1 e 2 (`drawerTarget`, `approach`, `containerFront`, `Parts`, `drawerBodyGeo`, `drawerGeo`, `cabinetBodyGeo`, `cabinetDoorGeo`).
- **Produces:** `class ContainersView`:
  - `constructor(g: GameLike, light: LightFn, mats: { wood: THREE.Material; dark: THREE.Material; cabinet: THREE.Material }, rnd?: () => number)`
  - `update(dt: number): void`
  - `openness(id: number): number`
  - `dispose(): void`

**Comportamento:**
- Corpo virado para `containerFront`.
- **Gaveteiro:** 3 gavetas paradas e a de cima anima (desliza até 0,45 m × `openness`).
- **Armário de busca:** 2 portas abrem em sentidos opostos até 1,6 rad × `openness`.
- **`openness`:** `approach(openness, drawerTarget(c, player.action), dt, 0.3)`. Quando o alvo sobe, a abertura acompanha sem atraso; quando desce, volta em 0,3 s.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('abre com o progresso e volta quando cancela', () => { /* action search target 0 progress 0.6 → openness ≈ 0.66; action null → 0 em 0,3 s */ });
it('procurado fica entreaberto', () => { /* searched=true, action null, 1 s → 0.35 */ });
it('trocar de recipiente fecha o anterior e abre o novo', () => { /* target 0 progress .5, depois target 1: openness(0) → 0 e openness(1) > 0 */ });
it('frente virada para a célula livre', () => { /* recipiente com só +x livre: matriz do corpo gira para +x (eixo z local → +x mundo) */ });
```

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/objects/containers.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar `containers.ts`.**
- [ ] **Step 4: Rodar e ver passar.** Expected: PASS.
- [ ] **Step 5: Commit.** `Gavetas e armários que abrem na busca`

---

### Task 6: `Dynamic` novo ligado ao jogo

**Files:**
- Create: `src/render/objects/index.ts`, `src/render/objects/index.test.ts`
- Modify: `src/render/scene.tsx`, `src/render/world.ts` (remover o laço de `map.containers`, que agora é dinâmico)
- Delete: `src/render/dynamic.ts`

**Interfaces:**
- **Consumes:** Tasks 3 a 5, `Textures`, `LightFn`.
- **Produces:** `class Dynamic`:
  - `constructor(g: GameLike, light: LightFn, tex: Textures)`
  - `group: THREE.Group`
  - `onEvent(e: GameEvent): void` (repassa para as views)
  - `update(dt: number, cam?: THREE.Camera): void`
  - `drawCalls(): number`
  - `dispose(): void`
- Os materiais são criados aqui com `bakedInstMat` e as texturas do jogo (`wood`, `metal`, `metal` + cor 0xb9b4a2 para o armário de busca, madeira escura 0x2a2623). O cadeado usa `MeshLambertMaterial` dourado com emissive, e a névoa usa a textura `smoke`.

- [ ] **Step 1: Escrever os testes que falham** (`buildMap(1)` e `GameLike` montado com ele)

```ts
it('no máximo 20 draw calls para todos os objetos que mudam', () => { const d = new Dynamic(g, () => [0.3, 0.3, 0.3], tex); d.update(1 / 60); expect(d.drawCalls()).toBeLessThanOrEqual(20); });
it('cada armário, recipiente e barricada tem sua instância visível', () => { /* contagem de instâncias com escala > 0 nas Parts da carcaça == 44, corpos de recipiente == 43, estrados == 10 */ });
it('dispose libera geometrias e materiais', () => { /* spy em BufferGeometry.prototype.dispose e Material.prototype.dispose: ≥ número de Parts e ≥ número de materiais */ });
```

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/objects/index.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar `index.ts`.**
- [ ] **Step 4: Rodar e ver passar.** Expected: PASS.
- [ ] **Step 5: Ligar no jogo.** Em `scene.tsx`:
  - Importar `Dynamic` de `./objects` e criar com `new Dynamic(game, world.light, tex)`.
  - No laço de eventos, chamar `r.dyn.onEvent(e)` (junto com `r.mv.onEvent(e)`).
  - Remover as chamadas `r.dyn.shake(...)` dos casos `lockerShake`, `lockStruggle` e `lockerBurst`; o áudio fica.
  - Trocar `r.dyn.update(dt)` por `r.dyn.update(dt, camera)`.
  - No cleanup, chamar `dyn.dispose()`.
  - Apagar `src/render/dynamic.ts`. Em `world.ts`, remover o laço `for (const c of map.containers)`.
- [ ] **Step 6: Suíte e tipos.** `npm test` e `npx tsc --noEmit`. Expected: tudo verde.
- [ ] **Step 7: Commit.** `Objetos novos ligados ao jogo`

---

### Task 7: Móveis

**Files:**
- Create: `src/render/furniture.ts`, `src/render/furniture.test.ts`
- Modify: `src/render/world.ts` (o `switch (p.kind)` de móveis vira uma chamada a `buildFurniture`; `rubble` continua no `world.ts`)

**Interfaces:**
- **Consumes:** `GeoBuilder` (`box`, `add`), `GameMap`, `rng`.
- **Produces:**
  - `interface Cluster { kind: string; level: number; cells: [number, number][]; x0: number; z0: number; x1: number; z1: number }`
  - `clusters(map: GameMap, kinds: string[]): Cluster[]`: grupos de células vizinhas (4 direções), mesmo `kind` e mesmo andar.
  - `deskFacing(map: GameMap, p: Prop): [number, number]`:
    - Direção, em eixo, para a célula `table` mais próxima na mesma zona.
    - Sem mesa: para a parede mais próxima no eixo mais longo da zona.
    - Volta como `[dx, dz]` com uma das componentes 0.
  - `buildFurniture(map: GameMap, B: Record<'wood' | 'metal' | 'concrete' | 'cloth' | 'dark', GeoBuilder>, R: Rng): void`, que desenha `desk`, `table`, `shelf`, `bed`, `piano`, `bench` e `pillar`.
  - `furnitureBoxes(map: GameMap): { cells: [number, number][]; level: number; min: [number, number, number]; max: [number, number, number] }[]`: as caixas envolventes de cada móvel gerado, para teste. É a mesma lógica de posição, sem gerar geometria.

**Modelos:**
- **Carteira:** tampo de madeira em pés de tubo (`CylinderGeometry` via `B.metal.add`), com a cadeira separada do lado oposto à frente.
  - 10% desarrumadas, com semente: cadeira tombada no chão (rotação de 90° em x), tampo girado até 0,3 rad. Tudo dentro da célula.
- **Mesa de professor:** um bloco de `t` com 1 célula de largura vira um tampo comprido com gaveteiro numa ponta.
- **Mesa grande:** um bloco largo de `t` vira um tampo único com pés nos cantos e a cada 2 m.
- **Estante:** laterais, 4 prateleiras e livros de alturas e cores variadas (`B.cloth` e `B.wood`); 1 ou 2 livros caídos no chão da célula.
- **Cama:** estrutura de tubo, colchão, travesseiro e grade na cabeceira.
- **Piano:** corpo, teclado (tira branca com teclas pretas em caixas finas) e banquinho dentro da célula.
- **Banco:** uma fileira de `b` vira um assento comprido com pés a cada célula.
- **Pilastra:** um bloco de `o` vira uma coluna única do tamanho do bloco, com rodapé.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('blocos de mesa e de pilastra viram um móvel só', () => { const map = buildMap(1); const cs = clusters(map, ['table', 'pillar']); /* soma de células dos clusters == contagem de props table+pillar; existe algum cluster com mais de 1 célula */ });
it('carteiras olham para a mesa da sala', () => { /* para cada desk em zona com table: deskFacing aponta (no eixo dominante) para o lado da table mais próxima */ });
it('direção sempre em eixo', () => { /* para todos os desks: |dx|+|dz| == 1 */ });
it('nenhum móvel sai das suas células', () => { for (const b of furnitureBoxes(buildMap(1))) { /* min/max x,z dentro do retângulo das células ± 0.02; min y >= nível*H - 0.01 */ } });
it('buildFurniture gera geometria para todos os tipos', () => { /* GeoBuilders reais com luz constante: wood, metal, cloth, dark e concrete não ficam vazios */ });
```

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run src/render/furniture.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar `furniture.ts`.** Em `world.ts`, trocar os casos de móveis pela chamada a `buildFurniture` e manter `rubble`.
- [ ] **Step 4: Rodar e ver passar.** `npm test` e `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** `Móveis novos da escola`

---

### Task 8: Vitrine de objetos e verificação visual

**Files:** Create `src/vitrineObjetos.tsx`; Modify `src/main.tsx`

**Conteúdo:**
- **Rota:** `?vitrine=objetos` carrega `vitrineObjetos` de forma preguiçosa. `?vitrine` sozinho continua abrindo a vitrine do Carniceiro.
- **Cena:**
  - Mapa falso pequeno (`GameLike`) com 1 armário, 1 barricada (célula depois da 2ª livre, para ver o apoio), 1 gaveteiro e 1 armário de busca.
  - Piso e paredes.
  - Luz assada constante, luz ambiente e lanterna.
  - `OrbitControls`.
- **Botões:**
  - Barricada: derrubar, quebrando (monstro falso em `breaking` ao lado), quebrar, reiniciar.
  - Armário: tremer, trancar/destrancar, lutar com a tranca, estourar, névoa liga/desliga.
  - Busca: procurar (progresso animado de 0 a 1 em 3 s), cancelar, marcar procurado.
- **Contador:** FPS e draw calls.

- [ ] **Step 1: Implementar a vitrine e a rota.**
- [ ] **Step 2: Tipos e build.** `npx tsc --noEmit` e `npm run build`. Expected: sem erros.
- [ ] **Step 3: Capturas da vitrine.** Barricada em pé, caindo, inclinada, quebrando e quebrada; armário tremendo, trancado, estourando e com névoa; gaveta e armário abrindo e entreabertos.
- [ ] **Step 4: Capturas e desempenho no jogo** (`?seed=1&nolock`).
  - Salas com carteiras, mesa do professor, biblioteca, enfermaria, sala de música e refeitório.
  - Medir o custo de render como na fase do Carniceiro (render síncrono, melhor de 4) e as draw calls totais, antes e depois.
  - Expected: draw calls totais caem; custo igual ou menor.
- [ ] **Step 5: Commit.** `Vitrine dos objetos`
- [ ] **Step 6: Mostrar as capturas ao usuário.**
