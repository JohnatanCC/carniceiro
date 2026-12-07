# Projeto 3 — a escola nova em três tamanhos — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A escola nova (das plantas) em três tamanhos por fechamento de alas, usada pela partida conforme a sala, com
a torre CT em espiral, e o editor capaz de abrir, ajustar e exportar essa escola.

**Architecture:** O `LayoutDef` ganha `closed` (retângulos fechados por tamanho) e `sizeLayout(def, size)` monta o
tamanho antes do `parseLayout`. A rampa ganha o tipo espiral, com altura por ângulo. A escola sai do texto em
`layoutData.ts` para `src/sim/escola.json` (mesmo formato que o editor exporta). O `Match` monta o tamanho da sala nos
dois lados.

**Tech Stack:** TypeScript, Vitest, three/@react-three/fiber, React 18.

**Spec:** `docs/superpowers/specs/2026-12-07-escola-tres-tamanhos-design.md`

## Global Constraints

- Grade 64 × 64, 2 andares, `H = 3.5`, `STEP = 0.7`; caracteres do formato atual.
- Tamanhos: `type SchoolSize = 'pequeno' | 'medio' | 'grande'`; grande = sem fechamentos.
- NOVO JOGO (1 jogador) usa a escola **grande**; a sala usa `resolveSize` (1 → pequeno, 2–3 → médio, 4 → grande).
- Fechamento visível só com entulho (`R`); nada de parede invisível.
- Números de equilíbrio inalterados.
- Textos em português; commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Preso num tamanho:** uma porta ou corredor que leva a uma ala fechada sem entulho (buraco na parede) ou um pedaço
   aberto isolado da nascença. → Task 4 (alcance de cada sala a partir da nascença; nenhuma célula fechada alcançável).
2. **Chave inalcançável:** gaveta dentro de ala fechada recebendo chave. → Task 1/4 (gavetas fechadas somem).
3. **Mapas diferentes na rede:** o convidado monta outro tamanho. → Task 2.
4. **Espiral:** cair pelo vão entre o último degrau e o patamar, ou subir "por trás". → Task 3.
5. **Editor perdendo dados:** abrir e salvar a escola apaga saída 2, kit médico, marcas, fechamentos ou a espiral. → Task 5.

---

### Task 1: Tamanhos no motor

**Files:** `src/sim/layout.ts`, `src/sim/map.ts`, testes em `src/sim/size.test.ts`.

**Interfaces:**
- `export type SchoolSize = 'pequeno' | 'medio' | 'grande'` (em `layout.ts`).
- `export interface Area { level: number; x0: number; z0: number; x1: number; z1: number }`
- `LayoutDef.closed?: Partial<Record<'medio' | 'pequeno', Area[]>>`
- `export function sizeLayout(def: LayoutDef, size: SchoolSize): LayoutDef` — puro; grande devolve `def`.
- `MapOpts.size?: SchoolSize`; `buildMap` aplica `sizeLayout` antes de `parseLayout`.

Regras de `sizeLayout`: dentro de cada área, todo caractere que não é `~` vira `#`; depois, cada célula da área que
**era** passável (chão, porta, objeto, `^`) e tem vizinho (4 direções, mesmo andar) aberto fora de qualquer área vira
`R`. Rampas com alguma célula dentro de uma área somem (e suas `^` nos dois andares viram `#`/`R` pela mesma regra).
Zonas cujo retângulo está todo dentro de áreas somem; marcas dentro somem. `spawn`, `exit`, `exit2`,
`monsterSpawn` e `infirmaryMedkit` dentro de uma área → erro (`layout: … fechado no tamanho …`).

- [ ] Testes (mapa pequeno sintético de 64×64 com duas salas e uma rampa): fechar uma sala tapa a porta com `R` e
      some com as gavetas dela; rampa dentro some; `~` continua `~`; grande devolve o mesmo objeto; nascença fechada
      dá erro; `buildMap(seed, def, { size })` não põe saque em ala fechada.
- [ ] Commit `Escola 3: tamanhos no motor`.

### Task 2: A partida monta o tamanho da sala

**Files:** `src/sim/match.ts`, `src/net/session.ts`, `src/sim/match.test.ts`, `src/net/session.test.ts` (se existir;
senão no teste do `Match`).

- `MatchOpts.size?: SchoolSize` (padrão `'grande'`); o construtor passa `size` para `buildMap`.
- Anfitrião (`session.ts:225`) e convidado (`session.ts:263`) passam `settings.size` (o convidado também passa
  `enemies`).
- [ ] Testes: `new Match(seed, ms, { size: 'pequeno' })` não tem célula de chão no andar 1 alcançável (com a escola
      ainda velha, usar um `def` sintético via `MatchOpts.layout?: LayoutDef` só para testes **ou** testar só que
      `buildMap` recebeu o tamanho — escolher o primeiro); anfitrião e convidado com os mesmos `settings` têm o mesmo
      `map.cells`. → commit `Escola 3: a partida usa o tamanho da sala`.

### Task 3: A escada em espiral

**Files:** `src/sim/map.ts`, `src/sim/layout.ts`, `src/sim/nav.ts`, `src/sim/body.ts` (se preciso),
`src/render/world.ts`, `src/sim/stairs.test.ts`, `src/editor/model.ts` (só para não quebrar com o tipo novo).

**Interfaces:**
- `Ramp` vira `StraightRamp | SpiralRamp`; `StraightRamp` = o atual com `kind?: 'straight'`.
- `SpiralRamp { kind: 'spiral'; x0; z0; x1; z1 (caixa das células); cx; cz (centro, m); a0 (ângulo de partida, rad,
  0 = +x, sentido de +z); turn (rad, ±1.5π) }`.
- `rampHeight(r: Ramp, x: number, z: number): number` — reta: como hoje (ignora z); espiral:
  `H * clamp(ang / |turn|)`, `ang` = ângulo de (x,z) a partir de `a0` no sentido de `turn`, em `[0, 2π)`; ângulos
  depois do fim e antes do começo dão o mais próximo (0 ou H) — o patamar não é rampa.
- Em `parseLayout`, a espiral marca como rampa só as células `^` da sua caixa (a reta continua marcando a caixa toda).
- Todos os usos de `rampHeight` passam `z` (nav usa o centro da célula).
- Desenho: degraus em setores (um bloco por fatia de ângulo por célula do anel), guarda-corpo no lado de dentro e
  entre o último degrau e o patamar; o resto (paredes da torre) sai da grade.

- [ ] Testes com uma torre sintética (6×6, miolo 2×2 `#`, 9 `^` + 3 de patamar, porta no patamar, vão no topo para
      uma passarela no andar 1): andar pela espiral do patamar até o andar de cima chega a `y > 3.0` sem desvio da
      altura > 0.05; do patamar não se entra no último degrau nem do último degrau se cai no patamar; `Nav.path` do
      patamar até a passarela existe; testes das rampas retas iteram só as retas.
- [ ] Commit `Escola 3: escada em espiral`.

### Task 4: A escola nova

**Files:** criar `src/sim/escola.json` (um `LayoutDef`) e `scripts/escola/gerar.mjs` (fora do bundle; gera o JSON a
partir de retângulos de salas, para ficar fácil de corrigir); `src/sim/layoutData.ts` passa a reexportar o JSON como
`ESCOLA`; testes em `src/sim/escola.test.ts`; ajustes nos testes que usam coordenadas da escola velha.

Planta (fiel às duas plantas do usuário, norte = z 0): anel externo de salas com 14–15 m de fundo, corredor de 4 m em
volta do pátio; pátio ≈ x 20–43, z 20–43, com entradas norte e sul; torre CT 6×6 no canto sudeste do pátio;
passarela de 2 m no andar 1 do topo da torre até o corredor leste ou sul. Salas, escadas e saídas como no desenho.
Peças: portas, janelas, barricadas, lâmpadas, armários do Carniceiro, ≥ 8 gavetas/armários de busca abertas no
pequeno (5 chaves + 3), espalhadas. Marcas com os nomes usados nos testes. `closed.medio` e `closed.pequeno` como no
desenho. A escada verde: patamar no andar 1 com entulho; não é rampa.

- [ ] Testes por tamanho: monta; nascença/saídas/Carniceiro/kit médico alcançáveis a pé (BFS sobre `surface`, com as
      rampas); toda zona de sala aberta tem uma célula alcançável; nenhuma célula de área fechada alcançável; área
      andável do médio entre 50% e 70% do grande, pequeno < médio; NO sobe no grande e no médio, SE e torre só no
      grande; `assignMatchLoot` com 5 chaves funciona em cada tamanho; `new Game(seed)` (grande) e
      `new Match(seed, ms, { size })` sobem sem erro nos três.
- [ ] Rodar a suíte inteira; corrigir testes que dependiam da escola velha usando marcas da nova (ledger: lista dos
      testes mudados).
- [ ] Commit `Escola 3: a escola nova`.

### Task 5: O editor

**Files:** `src/editor/model.ts`, `src/editor/Editor.tsx`, `src/editor/EditorView.tsx`, `src/editor/EditorHome.tsx`,
CSS do editor; testes em `src/editor/model.test.ts`.

**Interfaces:**
- `EditMap` ganha `keep?: Pick<LayoutDef, 'marks' | 'exit2' | 'infirmaryMedkit' | 'closed' | 'extraLamps'>` (o que o
  editor não edita mas preserva) e `closed` editável por tamanho (dentro de `keep.closed`).
- `fromLayout(def: LayoutDef, name: string): EditMap` — tudo; `fromSchool('full')` = `fromLayout(ESCOLA, …)`.
- `toLayout` devolve também `keep` e usa as marcas/`exit2`/kit médico preservados.
- `exportJson(m: EditMap): string` — `JSON.stringify(toLayout(m), null, 1)` com as linhas da grade legíveis.
- `validate(m, size?)` valida o tamanho dado (aplica `sizeLayout`).
- UI: seletor `GRANDE / MÉDIO / PEQUENO` na barra; no médio/pequeno as áreas fechadas aparecem sombreadas e o
  entulho que vai surgir aparece marcado; ferramenta "Fechar ala" (arrasta um retângulo; clique numa área fechada a
  apaga) só no médio/pequeno; botão `EXPORTAR` baixa `escola.json`.
- Painel: o inspetor não cobre a busca em janelas estreitas (rolagem própria / coluna que encolhe).

- [ ] Testes: `toLayout(fromLayout(ESCOLA))` preserva grade, rampas (com a espiral), marcas, `exit2`, kit médico,
      `closed`, nascença, Carniceiro, saída e nomes/tipos de zonas; `exportJson` → `JSON.parse` → `parseLayout` sem
      erro; `validate(m, 'pequeno')` acusa a nascença dentro de um fechamento; apagar/colocar perto da espiral não a
      destrói.
- [ ] Navegador: abrir a escola no editor, trocar tamanhos, desenhar um fechamento, exportar; painel em janela
      estreita.
- [ ] Commit `Escola 3: o editor abre, fecha alas e exporta a escola`.

### Task 6: Checagem no navegador

- [ ] NOVO JOGO: a escola nova (grande), subir pela espiral até a passarela.
- [ ] Sala com 1 sonhador: pequeno (entulho tapando escadas e alas); com 2: médio; convidado vê o mesmo mapa.
- [ ] Ledger: o que foi visto; sem commit se nada mudar.
