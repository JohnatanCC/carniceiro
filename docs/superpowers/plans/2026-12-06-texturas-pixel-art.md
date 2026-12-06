# Texturas em pixel art — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar as texturas borradas feitas em canvas por PNGs de 64 × 64 px em pixel art. As bases ficam limpas, com variações sutis por bloco de 2 m e adesivos de desgaste (automáticos e manuais) no jogo e no editor.

**Architecture:**
- Um gerador puro em TypeScript (`src/texgen/`) desenha os pixels com uma paleta fechada.
- Um script grava os PNGs **uma vez** em `src/assets/textures/`. Daí em diante eles são os originais.
- O jogo pré-carrega as imagens ao abrir. `makeTextures()` continua síncrono e devolve `THREE.Texture` sem suavização.
- A semente visual, a densidade de desgaste e os adesivos manuais viajam do editor (`EditMap` v2) pelo `LayoutDef` até o `GameMap`.
- `world.ts` monta as variações e os adesivos.

**Tech Stack:** TypeScript, three 0.169, React Three Fiber, Vite (`import.meta.glob`), Vitest, Node 24 (`zlib` só no script), `vite-node` (já instalado).

**Spec:** `docs/superpowers/specs/2026-12-06-texturas-pixel-art-design.md`

## Global Constraints

- Superfícies e materiais: **64 × 64 px**, cobrindo **2 × 2 m** (32 px/m). Adesivos: 32, 64 ou 128 px, na mesma densidade. Adesivos de parede têm no máximo 64 px de largura; os de 128 px são só de chão.
- Os PNGs só usam cores de `PALETTE`; os adesivos também podem ter alfa 0.
- Filtros: `magFilter = NearestFilter`, `minFilter = NearestMipmapLinearFilter`, `generateMipmaps = true`, anisotropia 4, `colorSpace = SRGBColorSpace`.
- O gerador **nunca sobrescreve** um PNG existente, a não ser com `--force <id>`.
- Nenhuma dependência nova no `package.json`.
- Variações: sorteio **por bloco de 2 m**, ~80% `a`, 12% `b`, 8% `c`, feito por hash de `(visualSeed, andar, bloco)`. Nunca um gerador sequencial.
- Ids de acabamento já salvos (`a`–`h` de parede e de piso) continuam válidos.
- Textos da interface em português.
- Fumaça, névoa, vidro e o sangue dos efeitos (`tex.blood` em `twisted.ts` e `scene.tsx`) continuam procedurais.

## Review Focus

1. **Mapas `v: 1` no localStorage:** abrir no editor e jogar pelo NOVO JOGO não pode quebrar. Eles migram para `v: 2` com semente tirada do id.
2. **Adesivo de parede numa parede de 1 m entre duas portas:** se não cabe, não é colocado. Nunca atravessa porta, janela ou canto.
3. **Cintilação de longe:** os mipmaps precisam estar ligados em toda textura de superfície (vale conferir na vitrine, de longe).
4. **Editar uma parede não muda variações nem adesivos automáticos de células distantes** (hash por célula ou por bloco).
5. **A meia-parede verde de hoje continua parecida:** barrado verde até 1,2 m e bege em cima, com o filete na divisa.

---

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `src/texgen/palette.ts` | `PALETTE` (≈48 cores `0xRRGGBB`), `inPalette(rgb)` |
| `src/texgen/pixels.ts` | `Pixels` (RGBA 8 bits), utilidades de desenho com wrap (pixel, retângulo, linha, ruído por hash) |
| `src/texgen/png.ts` | `encodePng(p: Pixels, deflate: (b: Uint8Array) => Uint8Array): Uint8Array` |
| `src/texgen/surfaces.ts` | `drawSurface(id: SurfaceId, variant: 'a'\|'b'\|'c'): Pixels`, `drawMaterial(id): Pixels` |
| `src/texgen/decals.ts` | `drawDecal(id: DecalId): Pixels` |
| `src/render/textureSet.ts` | lista de tudo: `SURFACES`, `MATERIALS`, `DECALS` (id, tamanho, onde pode ir), `fileOf(...)` |
| `scripts/gen-textures.ts` | grava os PNGs que faltam |
| `src/assets/textures/*.png` | os originais (no git) |
| `src/render/textures.ts` | `loadTextures(): Promise<void>`, `makeTextures(): Textures` (lê o cache) |
| `src/sim/finishes.ts` | acabamentos com `tex`, `tint?`, `lower?` |
| `src/sim/visual.ts` | `variantAt`, `hash2`, tipos `DecalDef` e `Wear` |
| `src/sim/decals.ts` | `autoDecals`, `fitDecal`, `allDecals` |
| `src/sim/layout.ts`, `src/sim/map.ts` | `visualSeed`, `wear` e `decals` no `LayoutDef` e no `GameMap` |
| `src/editor/model.ts`, `src/editor/storage.ts` | `EditMap` v2, `migrate`, `placeDecal`, `eraseDecal`, `setWear` |
| `src/render/world.ts` | paredes em duas partes, UV de 2 m, variações, adesivos (no lugar das manchas de sangue) |
| `src/editor/*` | grupo "Desgaste" na Decoração, face de parede pelo ponteiro, inspetor do adesivo, cards com o PNG |
| `src/vitrineTexturas.tsx` | `?vitrine=texturas`: todas lado a lado, perto e longe |

---

### Task 1: Paleta, pixels e PNG

**Files:** create `src/texgen/palette.ts`, `src/texgen/pixels.ts`, `src/texgen/png.ts`, `src/texgen/texgen.test.ts`

**Interfaces:**
- Produz:
  - `PALETTE: readonly number[]` e `inPalette(r, g, b): boolean`.
  - `interface Pixels { w: number; h: number; data: Uint8ClampedArray }` (RGBA).
  - `blank(w, h, rgb?)`; `set(p, x, y, rgb, a = 255)`, com x e y dando a volta (wrap); `get(p, x, y)`; `rect(p, x, y, w, h, rgb)`; `hash2(seed, x, y): number` em [0, 1).
  - `encodePng(p, deflate)`.

- [ ] **Step 1: Write the failing tests**

```ts
it('palette has 40–56 distinct colours', () => { expect(new Set(PALETTE).size).toBe(PALETTE.length); expect(PALETTE.length).toBeGreaterThanOrEqual(40); expect(PALETTE.length).toBeLessThanOrEqual(56); });
it('set wraps around the edges', () => { const p = blank(64, 64); set(p, -1, 64, 0x102030); expect(get(p, 63, 0)).toEqual([0x10, 0x20, 0x30, 255]); });
it('hash2 is deterministic and spread', () => { expect(hash2(7, 3, 4)).toBe(hash2(7, 3, 4)); const v = Array.from({ length: 1000 }, (_, i) => hash2(1, i, 0)); expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThan(1); expect(v.filter((x) => x < 0.5).length).toBeGreaterThan(400); });
it('encodePng writes a PNG that inflates back to the pixels', () => {
  const p = blank(2, 2, 0xff0000), png = encodePng(p, (b) => new Uint8Array(deflateSync(b)));
  expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  // IHDR: width 2, height 2, bit depth 8, colour type 6 (RGBA)
  const dv = new DataView(png.buffer); expect(dv.getUint32(16)).toBe(2); expect(dv.getUint32(20)).toBe(2); expect(png[24]).toBe(8); expect(png[25]).toBe(6);
});
```

- [ ] **Step 2: Run** `npx vitest run src/texgen` → Expected: FAIL (modules missing).
- [ ] **Step 3: Implement.**
  - A paleta é fechada, dessaturada, puxando para o verde-oliva e o marrom, e cobre: tons de reboco, verde do barrado, tijolo, madeira, metal, azulejo, terra, grama, sangue, mofo, sombra quase preta e um quase branco.
  - `encodePng`: assinatura PNG; IHDR, IDAT (cada linha começa com o filtro 0) e IEND, com CRC32 calculado à mão. O `deflate` vem de fora, para o módulo não importar `zlib` e poder ir para o navegador.
- [ ] **Step 4: Run** `npx vitest run src/texgen` → Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Texgen: paleta, pixels com wrap, PNG"`

### Task 2: Lista de texturas e desenhos

**Files:** create `src/render/textureSet.ts`, `src/texgen/surfaces.ts`, `src/texgen/decals.ts`, `src/texgen/draw.test.ts`

**Interfaces:**
- Consome: Task 1.
- Produz:
  - `SURFACES`, com ids:
    - parede: `reboco`, `barrado`, `azulejo`, `tijolo`, `concreto`, `lambri`, `chapa`;
    - piso: `ladrilho`, `granilite`, `taco`, `cimento`, `linoleo`, `carpete`, `grade`, `terra`, `grama`;
    - teto: `forro`.

    Todas têm as variações `a`, `b` e `c`. Arquivo: `<id>_<v>.png`.
  - `MATERIALS`: `madeira`, `metal`, `tecido`, `cortica`, `papel`, com uma variação só. Arquivo: `<id>.png`.
  - `DECALS`, cada um com `{ id, w, h, where }`, onde `where ∈ 'topo' | 'meio' | 'rodape' | 'chao' | 'teto'`:

    | id | w × h | where |
    |---|---|---|
    | `racha_p` | 32 × 32 | `meio` |
    | `racha_m` | 64 × 32 | `meio` |
    | `racha_g` | 64 × 64 | `meio` |
    | `infiltra_1` | 32 × 64 | `topo` |
    | `infiltra_2` | 64 × 64 | `topo` |
    | `mofo_1` | 32 × 32 | `rodape` |
    | `mofo_2` | 64 × 32 | `rodape` |
    | `mancha_1` | 32 × 32 | `chao` |
    | `mancha_2` | 64 × 64 | `chao` |
    | `mancha_3` | 128 × 64 | `chao` |
    | `sangue_respingo` | 32 × 32 | `meio` |
    | `sangue_poca` | 64 × 64 | `chao` |
    | `sangue_arrasto` | 128 × 32 | `chao` |
    | `arrasto` | 128 × 32 | `chao` |
    | `papel` | 32 × 32 | `meio` |
    | `goteira` | 32 × 32 | `teto` |

  - `drawSurface(id, v)`, `drawMaterial(id)`, `drawDecal(id)`.
  - `textureFiles(): string[]`, a lista de todos os nomes de arquivo.

- [ ] **Step 1: Write the failing tests**
  - Para cada superfície e variação, cada material e cada adesivo:
    - o tamanho bate com a lista;
    - todo pixel opaco está em `PALETTE`;
    - superfícies e materiais não têm nenhum pixel transparente.
  - Cada adesivo tem a borda de 1 px toda transparente (nada cortado) e pelo menos 8% de pixels opacos.
  - `b` e `c` diferem de `a` em 2% a 20% dos pixels (sutil, mas diferente).
  - Desenho determinístico: duas chamadas dão bytes iguais.
  - **Sem desgaste na base:** em `a`, nenhum pixel usa as cores de sangue ou mofo da paleta, que ficam marcadas em `PALETTE_WEAR`.
  - `textureFiles()` não tem nomes repetidos e tem 17 × 3 + 5 + 16 = 72 entradas.
- [ ] **Step 2: Run** `npx vitest run src/texgen` → Expected: FAIL.
- [ ] **Step 3: Implement the drawings** (o desenho de cada uma fica a critério de quem constrói).
  - Tudo em pixel art, desenhado com `set` em wrap, para emendar sem costura.
  - O `barrado` tem o conteúdo nas 38 linhas de baixo (0–1,2 m) e um filete escuro nas linhas 25–27. Acima disso, é a mesma cor do reboco.
  - O `reboco` é neutro e claro, para ser tingido.
- [ ] **Step 4: Run** → Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Texgen: superfícies, materiais e adesivos de desgaste"`

### Task 3: Gerar os PNGs

**Files:** create `scripts/gen-textures.ts`; create `src/assets/textures/*.png` (72 arquivos)

- [ ] **Step 1: Implement** `scripts/gen-textures.ts`, rodando com `npx vite-node scripts/gen-textures.ts [--force id ...]`.
  - Para cada arquivo de `textureFiles()`, grava o PNG se ele não existir, ou se o id foi pedido com `--force`.
  - Usa `deflateSync` do `zlib`.
  - Imprime `criado: N, mantido: M`.
- [ ] **Step 2: Run it twice.** Expected: na 1ª vez `criado: 72, mantido: 0`; na 2ª `criado: 0, mantido: 72`.
- [ ] **Step 3:** Adicionar ao `package.json` o script `"texturas": "vite-node scripts/gen-textures.ts"`. Não é dependência nova.
- [ ] **Step 4: Commit** com os PNGs: `git commit -m "Texturas: PNGs gerados (originais a partir daqui)"`

### Task 4: Carregar as texturas no jogo

**Files:** modify `src/render/textures.ts`, `src/main.tsx`; create `src/render/textures.test.ts`

**Interfaces:**
- Consome: `textureFiles()` e a lista da Task 2.
- Produz:
  - `loadTextures(): Promise<void>`: carrega cada PNG com `import.meta.glob('../assets/textures/*.png', { eager: true, query: '?url', import: 'default' })` e `new Image()`, num cache de módulo.
  - `makeTextures(): Textures`: lê o cache e lança erro se ele não estiver pronto. `Textures` passa a ser `Record<string, THREE.Texture>` com:
    - todas as chaves `<arquivo sem .png>`;
    - os apelidos de hoje: `wall→reboco_a`, `floor→ladrilho_a`, `ceil→forro_a`, `yard→terra_a`, `concrete→concreto_a`, `wood→madeira`, `metal→metal`, `cloth→tecido`;
    - `smoke`, `fog`, `glass` e `blood` continuam gerados em canvas como hoje.
  - `texConfig(t)`: aplica os filtros das Global Constraints; superfícies e materiais em `RepeatWrapping`.

- [ ] **Step 1: Write the failing tests** (em Node, sem `Image`):
  - todo nome de `textureFiles()` existe em `src/assets/textures/` (`fs.readdirSync`), e não há PNG sobrando na pasta;
  - `texConfig(new THREE.Texture())` deixa `magFilter === NearestFilter`, `minFilter === NearestMipmapLinearFilter` e `generateMipmaps === true`.
- [ ] **Step 2: Run** → Expected: FAIL (`texConfig` não existe).
- [ ] **Step 3: Implement.**
  - `main.tsx` mostra `<p class="ps2-note">CARREGANDO…</p>` no root, faz `await loadTextures()` e só então renderiza o App ou a vitrine.
  - Remover os desenhos antigos de wall, floor, ceil, yard, wood, metal, concrete e cloth.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → Expected: PASS. Os testes que usam um `Proxy` de `Textures` continuam valendo, porque o tipo continua sendo um mapa de texturas.
- [ ] **Step 5: Commit** `git commit -m "Texturas: carregamento dos PNGs sem suavização, com mipmaps"`

### Task 5: Acabamentos com textura própria, tinta e barrado

**Files:** modify `src/sim/finishes.ts`; create `src/sim/finishes.test.ts`

**Interfaces:**
- Produz:
  - `interface Finish { id; name; group; tex: string; tint?: number; lower?: { tex: string; tint?: number }; swatch: string }`.
  - `LOWER_H = 1.2`.
  - `wallFinish(id)` e `floorFinish(id)`, com a mesma assinatura de hoje.

Remapeamento das paredes (os ids continuam os mesmos):

| id | nome | textura |
|---|---|---|
| `a` | Meia-parede verde | `reboco` com tinta bege, `lower: barrado` com tinta verde |
| `f` | Tinta azulada | `reboco` azulado, `lower: barrado` azul-escuro |
| `h` | Reboco cru | `reboco`, tinta areia |
| `d` | Azulejo | `azulejo` |
| `b` | Concreto | `concreto` |
| `e` | Tijolo | `tijolo` |
| `c` | Lambri de madeira | `lambri` |
| `g` | Chapa de metal | `chapa` |

Remapeamento dos pisos:

| id | textura |
|---|---|
| `a` | `ladrilho` |
| `e` | `granilite` (nome "Granilite") |
| `c` | `taco` |
| `b` | `cimento` |
| `f` | `linoleo` |
| `h` | `carpete` |
| `g` | `grade` |
| `d` | `terra` |
| `i` (novo) | `grama`, "Grama rala", grupo Externos |

O `swatch` passa a ser o caminho do PNG `_a`. Os cards do editor mostram a imagem com `image-rendering: pixelated`.

- [ ] **Step 1: Write the failing tests**
  - todo `tex` e todo `lower.tex` existe em `SURFACES`;
  - as tintas só aparecem em acabamentos com `tex === 'reboco'` ou em `lower`;
  - os ids `a b c d e f g h` existem em parede e em piso, e `i` existe em piso.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS (o editor ainda compila: `npx tsc --noEmit`).
- [ ] **Step 5: Commit** `git commit -m "Acabamentos: textura própria, tinta só no reboco e no barrado"`

### Task 6: Dados visuais no mapa (semente, desgaste, adesivos manuais)

**Files:** create `src/sim/visual.ts`, `src/sim/visual.test.ts`; modify `src/sim/layout.ts`, `src/sim/map.ts`, `src/editor/model.ts`, `src/editor/storage.ts`, `src/editor/model.test.ts`, `src/App.tsx`

**Interfaces:**
- Produz:
  - `type Wear = 'nenhum' | 'pouco' | 'muito'`.
  - `type Face = 'chao' | 'teto' | 'n' | 's' | 'l' | 'o'`. Na parede, `n` é a face que olha para −Z e `l` a que olha para +X.
  - `interface DecalDef { level: number; x: number; z: number; face: Face; id: string; rot: 0 | 1 | 2 | 3; flip: boolean; scale: number }`. `x, z` é a célula de chão; na parede, é a célula de chão em frente à parede, e a parede fica do lado `face`.
  - `variantAt(seed, level, bx, bz): 'a' | 'b' | 'c'`, com `bx, bz` = bloco de 2 m.
  - `LayoutDef.visualSeed?: number`, `.wear?: Wear`, `.decals?: DecalDef[]`.
  - `GameMap.visual: { seed: number; wear: Wear; decals: DecalDef[] }`. O padrão é semente `1`, desgaste `'pouco'` e nenhum adesivo, e é isso que a escola embutida usa.
  - `EditMap`: `v: 2`, mais `visualSeed`, `wear` e `decals`.
  - `migrate(raw: unknown, id?: string): EditMap`: a partir de `v: 1`, gera a semente com o hash do id (ou 1), desgaste `'pouco'` e nenhum adesivo.
  - `listMaps` passa todo mapa salvo por `migrate`.
  - `blankMap` sorteia `visualSeed` com `Math.random`.
  - `toLayout` copia os três campos.

- [ ] **Step 1: Write the failing tests**
  - `variantAt` é determinística; em 20.000 blocos dá `a` entre 76% e 84%, `b` entre 9% e 15% e `c` entre 5% e 11%.
  - `migrate({ v: 1, ...mapaV1 }, 'mabc')` dá `v: 2`, semente estável para o mesmo id, `wear: 'pouco'` e `decals: []`.
  - `parseLayout(toLayout(m)).visual` traz a semente, o desgaste e os adesivos de `m`.
  - `buildMap(seed)` da escola fica com `visual.seed === 1`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Mapa: semente visual, desgaste e adesivos manuais (formato v2 com migração)"`

### Task 7: Onde os adesivos cabem e os automáticos

**Files:** create `src/sim/decals.ts`, `src/sim/decals.test.ts`

**Interfaces:**
- Consome: `DECALS` (Task 2), `DecalDef` e `GameMap.visual` (Task 6).
- Produz:
  - `fitDecal(map, d): { cells: number[] } | null`.
    - **Parede:** a largura em células é `ceil(w × scale / 32)`, ao longo da parede, a partir de `(x, z)`. Todas as células precisam ser de chão aberto, com parede sólida do lado `face`, sem `D` nem `W` atrás. A altura é ditada por `where`: `topo` encosta no teto, `rodape` no chão e `meio` fica centralizado em 1,6 m.
    - **Chão:** o retângulo de `ceil(w×s/32) × ceil(h×s/32)` células (trocado se `rot` for ímpar) precisa ser todo chão aberto e sem rampa.
    - **Teto:** só células que têm teto.
    - Se não couber, devolve `null`.
  - `autoDecals(map): DecalDef[]`.
    - Por célula candidata, sorteia com `hash2(seed, level×4096 + i, idDoTipo)` contra a taxa do desgaste: `nenhum` 0, `pouco` 1×, `muito` 2,5×. A taxa base por tipo é: rachadura 1,5% das faces de parede, infiltração 1%, mofo 1,5%, mancha 2% das células de chão em corredor e perto de porta, sangue 0,6%, papel 0,8%, goteira 1%.
    - Giro, espelho e escala (0,75 / 1 / 1,25) saem de outros hashes da mesma célula.
    - Só mantém o que passa em `fitDecal` e não se sobrepõe a um adesivo já aceito nem a um manual.
  - `allDecals(map)`: os manuais primeiro, depois os automáticos que não ocupam células de manuais.

- [ ] **Step 1: Write the failing tests** (mapa pequeno feito com `parseLayout`):
  - `racha_g` numa parede de 1 m entre duas portas → `null`; numa parede reta de 4 m → 2 células.
  - Adesivo de chão sobre uma rampa → `null`.
  - `wear: 'nenhum'` → `autoDecals` vazio.
  - Na escola, `muito` gera mais adesivos que `pouco`, e `pouco` gera entre 40 e 260.
  - Determinismo: duas chamadas iguais dão o mesmo resultado.
  - **Localidade:** trocar uma célula de chão em (10, 10) por parede não muda nenhum automático a mais de 6 células dali.
  - Um manual numa célula remove o automático que a ocupava.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "Adesivos: encaixe sem atravessar canto e espalhamento automático por hash"`

### Task 8: O mundo com as texturas novas

**Files:** modify `src/render/world.ts`; create `src/render/worldTex.test.ts`

**Interfaces:**
- Consome: Tasks 4–7.
- Produz:
  - UVs em metros/2. O piso continua `cx/2`.
  - Paredes: `u = (x + z)/2` ao longo e `v = altura/2`, contada a partir do chão do andar.
  - Teto: passa de `cx` para `cx/2`.
  - Se o acabamento tem `lower`, cada face de parede vira dois quads: de 0 a `LOWER_H` com o `lower`, e de `LOWER_H` ao topo com o `tex`.
  - A chave do material é `surf:<tex>_<variante>:<tinta hex>`, com `variantAt(seed, level, floor(cx/2), floor(cz/2))` para pisos e teto. Para paredes, o bloco é `floor(u)` ao longo da parede e o andar.
  - `WorldOpts.decals?: boolean` (padrão `true`): um quad por adesivo, no material `decal:<id>`, transparente, com `alphaTest: 0.5`, `depthWrite: false` e `polygonOffset`.
    - Os de chão ficam a +0,012 m, e os de parede a 0,006 m da face.
    - O giro e o espelho só mexem nas UVs, para não borrar.
  - Saem as 26 manchas de sangue sorteadas por `R.pick` e o `opts.blood`. O sangue agora vem dos adesivos `sangue_*`, e `WorldOpts.blood` vira um apelido para `decals`.

- [ ] **Step 1: Write the failing tests.** Montar `buildWorld` com um `Proxy` de `Textures` e a luz plana, sobre um mapa pequeno com uma parede pintada `a`, e checar:
  - existem materiais com as chaves `surf:reboco_a:…` e `surf:barrado_a:…`;
  - a altura máxima dos vértices do barrado é 1,2;
  - com um `DecalDef` manual, existe a malha `decal:<id>`;
  - com `decals: false`, ela não existe.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Mundo: paredes com barrado, UV de 2 m, variações por bloco e adesivos"`

### Task 9: Desgaste no editor

**Files:** modify `src/editor/model.ts`, `src/editor/model.test.ts`, `src/editor/Editor.tsx`, `src/editor/EditorView.tsx`, `src/editor/catalog.ts`, `src/editor/editor.css`

**Interfaces:**
- Consome: Tasks 5–8.
- Produz:
  - `placeDecal(m, d): EditMap`, que devolve `m` se `fitDecal` recusar; `eraseDecal(m, level, x, z, face?)`; `decalAt(m, level, x, z)`; `setWear(m, w)`.
  - `PointerInfo` ganha `fx, fz`, a fração dentro da célula (0–1).
  - A ferramenta `decal` escolhe a face assim:
    - clique numa célula de **parede** cola na face voltada para a célula de chão vizinha mais próxima do ponteiro;
    - clique numa célula de **chão** cola no chão se o adesivo é de chão;
    - para os de parede, cola na parede mais próxima, se ficar a menos de 0,35 da borda da célula.
  - A aba Decoração ganha o subgrupo **Desgaste**, com um card por adesivo mostrando o PNG.
  - O inspetor mostra: com um adesivo selecionado, Girar (R), Espelhar (F) e Apagar; sem nada selecionado e com a aba Decoração aberta, a escolha "Desgaste automático: Nenhum / Pouco / Muito".
  - A vista do editor passa `decals: true` ao `buildWorld`, então mostra os automáticos e os manuais.

- [ ] **Step 1: Write the failing tests** (modelo):
  - `placeDecal` numa parede válida adiciona um adesivo;
  - colar em cima de um adesivo que já existe substitui o anterior;
  - `eraseDecal` remove;
  - `setWear('muito')` muda o campo;
  - `toLayout` leva tudo junto.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** o modelo e depois a interface. **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Editor: adesivos de desgaste à mão e densidade do automático"`

### Task 10: Vitrine e conferência

**Files:** create `src/vitrineTexturas.tsx`; modify `src/main.tsx`

- [ ] **Step 1:** `?vitrine=texturas` mostra:
  - uma grade com cada superfície (`a`, `b`, `c`), material e adesivo em 4× com `pixelated` e o nome;
  - uma cena 3D com um corredor de 24 m em cada acabamento de parede e de piso, vista de perto e de longe, para conferir nitidez, cintilação e repetição.
- [ ] **Step 2: Conferir no navegador:**
  - a vitrine;
  - o menu (o corredor usa `tex.wall` e `tex.floor`);
  - uma partida na escola;
  - o editor (Planta e 3D, um adesivo à mão, desgaste em Muito);
  - um mapa salvo antes desta mudança (formato `v: 1`).
- [ ] **Step 3: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 4: Commit** `git commit -m "Vitrine de texturas"`, depois o merge `--no-ff` na `main` e apagar a branch.
