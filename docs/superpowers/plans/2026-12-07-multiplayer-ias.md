# Multiplayer 2.3 — Retorcidos e a Mão na partida — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** As duas IAs da escola agem na partida sobre todos os sonhadores, simuladas pelo anfitrião e vistas por todos.

**Architecture:** `Hands` e `TwistedPack` deixam de depender do `Game` e passam a falar com uma `Arena` (mapa,
navegação, eventos, barulho, alvos). O `Game` vira uma arena de um alvo; o `Match` uma arena de vários. O mundo do
snap leva as IAs; a cena da partida usa as vistas do modo de 1 jogador.

**Tech Stack:** TypeScript, Vitest, three/@react-three/fiber, React 18.

**Spec:** `docs/superpowers/specs/2026-12-07-multiplayer-ias-design.md`

## Global Constraints

- Números das IAs inalterados (`HAND_COUNT 6`, `PER_FLOOR 4`, `HOLD 1`, `HOLD_RUN 1.4`, `NOISE_R 30`, etc.).
- Modo de 1 jogador inalterado: `hands.test.ts`, `twisted.test.ts`, `game.test.ts` passam sem mudar asserções.
- Só sonhadores `vivo`, sem `hide`, sem `caught` são alvos.
- Textos em português; commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Vários alvos:** um Retorcido com o alvo escondido/morto/saído não fica preso perseguindo o nada. → Task 2.
2. **Agarrado:** o sonhador agarrado não anda nem no anfitrião nem na previsão do convidado. → Task 2/3.
3. **Sair da partida:** quem sai agarrado ou perseguido não trava a IA. → Task 2.
4. **1 jogador:** o refactor não muda o comportamento (testes antigos verdes, mesma semente → mesmos eventos). → Task 1.
5. **Sala sem IAs:** com o chip desligado, nada de IA no mundo nem no snap. → Task 3.

---

### Task 1: A arena

**Files:** criar `src/sim/arena.ts`; mudar `src/sim/hands.ts`, `src/sim/twisted.ts`, `src/sim/game.ts`; testes em
`src/sim/arena.test.ts`.

**Interfaces:**
- `Target { id: string; x; y; z; yaw; moving; running; sneaking; vault: unknown; held: number; light: boolean; gun: { reloading: number; loaded: number } }`
- `Arena { map: GameMap; nav: Nav; targets(): Target[]; emit(type, e?); noise(x, z, y, radius, kind); hold(id, secs); damage(id, n, from?); playing(): boolean }`
- `new Hands(arena, R)`, `new TwistedPack(arena, R)`; `TwistedPack.shot(hit)` (o dono chama no tiro); `Twisted.target: string | null`.
- `Game` implementa a arena com um alvo `'p'` (o jogador) e chama `twisted.shot` no tiro.
- [ ] Testes: arena com dois alvos — a mão agarra o segundo que passa; o Retorcido acorda e persegue o mais perto que
      vê; troca para outro quando o alvo some da lista. Antigos verdes. → commit `IAs: a arena de vários alvos`.

### Task 2: As IAs no `Match`

**Files:** `src/sim/match.ts`, `src/sim/mrules.ts`, `src/sim/match.test.ts`.

- `MatchOpts.enemies?: boolean` (padrão true; testes antigos passam `quiet()` sem IA para não mudar resultados).
- `SonState.held: number`; `modsOf` congela com `held > 0`; `dreamerActs` não age agarrado; `die`/`remove`/renascer
  zeram.
- O `Match` é a arena: alvos = sonhadores válidos (com a espingarda e a lanterna do último input); `damage` → `hurt`;
  `hold` → cancela a ação, `held`; `noise` → `alert` para os pesadelos e `twisted.hear`.
- O passo chama `hands.update(SIM_DT)` e `twisted.update(SIM_DT)` depois dos sonhadores; o tiro do sonhador chama
  `twisted.shot`.
- [ ] Testes: agarrado não anda e gera alerta; golpe do Retorcido tira 1 barra; escondido não é alvo; sair agarrado não
      trava; tiro derruba Retorcido; `enemies: false` não cria IAs. → commit `Partida 2.3: Retorcidos e a Mão na partida`.

### Task 3: Rede e sala

**Files:** `src/sim/match.ts` (`WorldState`, `world`, `applyWorld`), `src/net/*` (opção na sala), `src/lobby.tsx`,
testes.

- `WorldState.twisted: number[]` plano `[x, y, z, yaw, estado, t]` por Retorcido; `WorldState.hands: number[]` plano
  `[x, z, nível, parede(0/1), nx, nz, estado, t]` por mão; estados como índice numa lista fixa.
- `twistedList(w)` e `handList(w)` leem de volta para as vistas.
- `SonSnap.held` (número) — o convidado congela pela previsão (`frozen` já vem de `modsOf`).
- Sala: opção `enemies` como `friendlyFire`, chip `INIMIGOS DA ESCOLA` para o anfitrião, valor para os convidados.
- [ ] Testes: o mundo leva e devolve as IAs; sem IAs as listas são vazias; a opção da sala chega no `Match`. → commit
      `Partida 2.3: IAs na rede e na sala`.

### Task 4: Na tela

**Files:** `src/render/matchScene.tsx`.

- `HandsView` e `TwistedView` alimentadas pelas listas do mundo (no anfitrião e no convidado igual); sons dos eventos
  `twisted*`, `tstep`, `hand*` como no modo de 1 jogador (agarrão do próprio jogador com tremor).
- [ ] Navegador: Retorcidos e mãos aparecem nos dois lados; agarrão e golpe. → commit `Partida 2.3: IAs na tela`.
