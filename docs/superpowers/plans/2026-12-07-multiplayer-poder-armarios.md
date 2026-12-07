# Multiplayer 2.2 — poder do Carniceiro e armários — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** O pesadelo mira armários, teleporta, espera dentro, sai; o sonhador se esconde, fica exposto e pode ser pego.

**Architecture:** Estados novos em `PesState.power` e `SonState.hide` dentro do `Match` (passo fixo, anfitrião manda);
o cliente escolhe o armário mirado e manda o id no input (`aim`); snap e mundo levam os estados; a cena e as HUDs leem
deles.

**Tech Stack:** TypeScript, Vitest, three/@react-three/fiber, React 18.

**Spec:** `docs/superpowers/specs/2026-12-07-multiplayer-poder-armarios-design.md`

## Global Constraints

- `TELEPORT_TIME = 1.5`, `POWER_CD = 12`, `STEALTH_TIME = 6`, `EXPOSE_TIME = 10`, `HIDE_TIME = 0.6`,
  `KILL_TIME = 2.4` com golpes em `KILL_HITS = [0.6, 1.2, 1.8]`, `OPEN_TIME = 1`, `LOCK_TIME = 1.5`,
  `LOCKER_EXIT = 0.5`, `LOCK_DELAY = 2.5`, `LOCKER_FOG = 5`, `AIM_CONE = 0.14` rad (~8°).
- Modo de 1 jogador inalterado. Sem passos do pesadelo; velocidade fixa (núcleo).
- Raio de terror mudo com o pesadelo em `teleporte`/`armario`/`saindo`/`matando` e com `stealth > 0`.
- Textos em português; commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Dois no mesmo armário:** dois sonhadores não entram no mesmo; dois pesadelos não teleportam para o mesmo; um
   sonhador entrando enquanto o pesadelo chega. → teste na Task 2/3 (`one body per locker`).
2. **Morte, saída ou fim de partida com alguém dentro:** quem sai da partida escondido libera o armário; um pesadelo
   que sai da partida dentro do armário libera o armário; a vítima da animação que sai da partida não trava o pesadelo.
   → teste na Task 3 (`leaving frees the locker and the killer`).
3. **Atordoado/estado ocupado:** o pesadelo não teleporta atordoado, golpeando, quebrando barricada ou em pausa. → Task 3.
4. **Convidado prevendo:** o corpo de quem está dentro do armário (sonhador ou pesadelo) fica parado no convidado. → Task 4.
5. **Espinhos:** morte pela animação depois dos espinhos é definitiva. → Task 3.

---

### Task 1: Regras, input e trancas no mapa da partida

**Files:** `src/sim/mrules.ts`, `src/sim/game.ts` (Input `aim`), `src/sim/match.ts`, `src/controls.ts`, testes em
`src/sim/match.test.ts`, `src/controls.test.ts`.

**Interfaces:**
- Constantes acima em `mrules.ts`.
- `PesState.power: { mode: 'livre' | 'teleporte' | 'armario' | 'saindo' | 'abrindo' | 'matando'; locker: number; t: number; cooldown: number; stealth: number; victim: string | null }`.
- `SonState.hide: { mode: 'entrando' | 'dentro' | 'saindo'; locker: number; t: number; hidden: number } | null`.
- `Input.aim: number` (−1 sem mirar); `noInput().aim === -1`; `Controls.read()` devolve `aim: -1` e a cena preenche.
- Partida com trancas: `buildMap(..., { locks: true })`; `SonState.inv.locks` passa a contar.
- `WorldState.lockers: string` — por armário `'0'` livre, `'1'` trancado, `'2'` tranca usada e quebrada;
  `applyWorld` aplica.

- [ ] Testes: `noInput().aim` é −1; a partida tem 12 trancas nas gavetas; `world().lockers` reflete `locked/lockUsed`
      e `applyWorld` traz de volta. FAIL → implementar → PASS → commit `Partida 2.2: regras, mira no input e trancas`.

### Task 2: Sonhador nos armários

**Files:** `src/sim/match.ts`, `src/sim/match.test.ts`.

- Foco `'locker'` volta para o sonhador (`mapCandidates(m, b, true)`), prompt: livre → `[E] Esconder-se`; com tranca
  e livre → `[E] Esconder-se · segure [E] trancar`… **(escolha)**: aperto E esconde; segurar E com tranca tranca
  (ação `lock`, `LOCK_TIME`); trancado → `Armário trancado`; ocupado por sonhador → `Armário ocupado`.
- Entrar: `hide = { mode: 'entrando', locker, t: 0, hidden: 0 }`, corpo na célula da frente parado e virado para fora;
  após `HIDE_TIME` → `'dentro'`. Dentro: `hidden += SIM_DT`; ao cruzar `EXPOSE_TIME` emite `exposed` (kind = id).
  E aperta → `'saindo'`, após `HIDE_TIME` → `hide = null`.
- Escondido não é golpeado (`swing` ignora), não deixa rastros, não pega foco, não atira, não aparece no `swing`.
- Entrar num armário com pesadelo dentro (`power.mode === 'armario'` naquele armário) → animação (Task 3 `catchIn`).
- `remove`/`die` limpam `hide`.

- [ ] Testes: entra e sai; exposto aos 10 s com evento; trancado não deixa entrar; dois não entram no mesmo
      (`one body per locker`); escondido não leva golpe; tranca com E segurado. → commit
      `Partida 2.2: sonhador se esconde e tranca armários`.

### Task 3: O poder do pesadelo

**Files:** `src/sim/match.ts`, `src/sim/match.test.ts`.

- `nightmarePower(p, i)` antes do ataque. Livre e pronto (`attack === 'pronto'`, sem atordoamento, sem quebrar,
  `cooldown <= 0`) com `i.aim >= 0` e `i.firePressed` → `teleporte` para `aim` (armário existe e nenhum outro
  pesadelo está nele/indo); some (emite `teleportOut` na origem). Mirando (`aim >= 0`) não ataca.
- Após `TELEPORT_TIME`: se há sonhador `dentro`/`entrando` naquele armário → `matando` com vítima; senão `armario`
  (corpo na célula da frente, emite `lockerShake`).
- `armario`: pode teleportar de novo (sem recarga) com `aim`+clique; Espaço → `saindo` (`LOCKER_EXIT`, +`LOCK_DELAY`
  e quebra a tranca se trancado, emite `lockStruggle`/`lockBreak`), ao fim `lockerBurst`, `livre`, `cooldown =
  POWER_CD`, `stealth = STEALTH_TIME`.
- `abrindo`: E num armário à frente (foco a 1,7 m), `OPEN_TIME` parado; com sonhador dentro → `matando`; senão livre.
- `matando`: `KILL_TIME`; vítima arremessada para a célula da frente, parada; golpes (`hit`) em `KILL_HITS`; no fim
  `die(vítima)` (chance perdida; definitiva com espinhos ou sem chances), pesadelo `livre` com `attack = 'pausa'`
  (`PAUSE_HIT`), `cooldown = POWER_CD`. Vítima que sai da partida: termina na hora.
- Pesadelo que sai da partida libera o armário.

- [ ] Testes: teleporte leva 1,5 s e chega dentro; recarga só ao sair; troca de armário lá dentro sem recarga; sair
      trancado demora 3 s e quebra; não teleporta atordoado/golpeando/quebrando/em pausa/em recarga; teleporte para
      armário ocupado mata e custa uma chance; definitiva depois dos espinhos; abrir armário pega quem está dentro;
      sonhador que entra no armário do pesadelo é pego; `leaving frees the locker and the killer`. → commit
      `Partida 2.2: teleporte, armário e a animação de captura`.

### Task 4: Rede

**Files:** `src/sim/match.ts` (`modsOf`, `snapOf`), `src/net/predict.ts` se preciso, testes em `src/sim/match.test.ts`
e `src/net/session.test.ts`.

- `modsOf`: sonhador com `hide` → `frozen`; pesadelo com `power.mode !== 'livre'` → `frozen`.
- `SnapPlayer.son.hide: { mode; locker; exposed: boolean } | null`; `SnapPlayer.pes.power: { mode; locker; t;
  cooldown; stealth }`; `pes.aim` não vai (é do cliente).
- [ ] Testes: snap leva os campos; convidado escondido fica parado (previsão `frozen`); mundo leva trancas. → commit
      `Partida 2.2: armários e poder na rede`.

### Task 5: Na tela

**Files:** `src/render/matchLook.ts` (+ teste), `src/render/matchMarks.ts`, `src/render/matchScene.tsx`.

- `aimLocker(eye: {x,y,z}, dir: {x,y,z}, lockers): number` — o armário de menor ângulo dentro de `AIM_CONE`, −1 sem.
- `lockerMarks(view, myId)`: para a visão de armários — cada armário com `'livre' | 'trancado' | 'exposto'`.
- Pesadelo segurando o botão direito (`Mouse2`) e `power.mode` em `livre` pronto ou `armario`: tela escurece (CSS),
  armários destacados através das paredes (amarelo; mirado mais claro; exposto vermelho com silhueta clara; trancado
  cinza); `input.aim` = `aimLocker` da câmera.
- Câmera dentro do armário (sonhador `dentro`/pesadelo `armario`/`saindo`): na célula do armário olhando para fora;
  sonhador escondido com frestas (CSS). Teleporte: tela do pesadelo escurece e clareia.
- Corpos escondidos não aparecem; `pesAnim` mostra o pesadelo escondido (`'inLocker'`) em `teleporte`/`armario`/
  `saindo`; em `matando` usa `'dropping'`. O `fake.monster` do `Dynamic` mostra tremor/névoa do armário ocupado
  (névoa após `LOCKER_FOG` s) e a porta abrindo na saída.
- Sons: `teleportOut` (growl na origem), `lockerShake`, `lockStruggle`, `lockBreak`, `lockerBurst`, `exposed` (aviso
  para o sonhador: `skill_warn` grave), `lockPlace`, golpes `hit` + `roar1`.
- [ ] Testes de `aimLocker` e `lockerMarks`. Navegador: mirar, teleportar, esconder, exposto, captura. → commit
      `Partida 2.2: armários e poder na tela`.

### Task 6: HUDs e raio de terror

**Files:** `src/matchHud.tsx` (+ teste), `src/render/matchScene.tsx`, `src/terror.ts` (já tem `hidden`).

- `powerHud(pes): { bar: number; hints: string[] }` — barra 0..1 da recarga (1 pronto); dicas por momento:
  livre pronto → `['[BOTÃO DIREITO] armários', '[CLIQUE] teleportar']` (a segunda só mirando); recarga → `[]`;
  `armario` → `['[BOTÃO DIREITO] armários', '[ESPAÇO] sair do armário']`.
- `hideText(son): string | null` — `'Escondido · [E] sair'`, `'EXPOSTO · [E] sair'`.
- Raio de terror: `hidden` quando o pesadelo está em `teleporte`/`armario`/`saindo`/`matando` ou `stealth > 0`.
- [ ] Testes das funções e de `pesHidden`. Navegador. → commit `Partida 2.2: HUD do poder, esconderijo e raio mudo`.
