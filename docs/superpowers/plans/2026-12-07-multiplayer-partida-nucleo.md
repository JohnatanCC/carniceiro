# Multiplayer — núcleo da partida: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar a partida em rede (hoje só corpos andando) num jogo completo: o pesadelo golpeia e investe, os sonhadores juntam chaves, curam, atiram, morrem, renascem, abrem as duas portas e fogem; a partida acaba numa tela de resultado e volta para a sala.

**Architecture:** O `Match` (host-autoritativo, passo fixo de 1/60 s) ganha as regras da partida. As regras que valem também no modo de 1 jogador saem do `Game` para funções puras em `src/sim/rules.ts` (como foi feito com `body.ts`); o `Game` passa a chamá-las sem mudar de comportamento. O snap leva, além dos corpos, o estado de cada jogador, o mundo inteiro (pequeno) e os eventos desde o último snap; o convidado aplica o mundo no próprio mapa para prever o movimento. Desenho e HUD leem uma visão da sessão.

**Tech Stack:** React 18, TypeScript, three 0.169, @react-three/fiber, Vitest, Vite 5. WebRTC (canal ordenado e confiável).

**Spec:** `docs/superpowers/specs/2026-12-06-multiplayer-partida-nucleo-design.md` (regras), com `docs/superpowers/specs/2026-12-06-multiplayer-partida-notas.md` (decisões anteriores).

## Global Constraints

- O modo de 1 jogador não muda: todos os testes de `src/sim/game.test.ts`, `gun.test.ts`, `monster.test.ts`, `hands.test.ts`, `twisted.test.ts` continuam passando sem alteração de valores esperados.
- Toda regra roda no anfitrião. O convidado prevê só o próprio movimento; o resto vem do snap.
- Passo fixo `SIM_DT = 1/60`; snap a cada 3 passos; canal ordenado e confiável (eventos não se perdem).
- `PROTOCOL_V` passa de 1 para 2.
- Textos da interface em português do Brasil.
- Valores (em `src/sim/mrules.ts`, exportados):
  `PES_SPEED = 1.15` (multiplicador da corrida → ~5,3 m/s); `HIT_RANGE = 1.8`; `HIT_CONE = 0.6` (meio-ângulo, rad);
  `HOLD_LUNGE = 0.18` (segurar mais que isso vira investida); `LUNGE_MUL = 1.5`; `LUNGE_MAX = 0.6`; `SWING_TIME = 0.25`;
  `PAUSE_HIT = 2.7`; `PAUSE_MISS = 1.5`; `PES_VAULT = 1.7`; `PALLET_STUN = 2`; `SHOT_STUN = 0.8`; `SHOT_STUN_RANGE = 8`;
  `SON_HP = 4`; `CHANCES = 3`; `RESPAWN_TIME = 30`; `REVIVE_MUL = 4`; `BOOST_TIME = 1.8`; `BOOST_MUL = 1.5`;
  `INVULN_TIME = 1.2`; `KEY_DEPOSIT = 1.5`; `EXIT_WINDOW = 180`; `ALERT_TIME = 3`; `HEAL_KIT = 4`; `HEAL_HAND = 8`;
  `HEAL_RANGE = 1.5`; `SKILL_CHANCE_HEAL = 0.5`; `SKILL_CHANCE_SEARCH = 0.22`; `WIN_KILLS = 3`; `ESCAPE_RANGE = 1`;
  `RESULT_TIME = 12`; `SCRATCH_LIFE = 6`; `SCRATCH_GAP = 0.8`.
- Sonhador começa com a espingarda como no modo de 1 jogador (`BARRELS` carregados, `START_SHELLS - BARRELS` de reserva); toda busca dá 1 cartucho; o mapa da partida tem `keys` chaves, 3 kits médicos e nenhuma tranca.
- Fogo amigo é opção da sala (`friendlyFire`, padrão `true`, só o anfitrião muda).
- Pesadelo: velocidade fixa (`PES_SPEED` sempre, ignorando correr/agachar; só a investida muda); nenhum som de passos do pesadelo. Raio de terror desligado no armário e 6 s indetectável ao sair ficam para a 2.2 (`terrorBand` já recebe `hidden`).
- Pesadelo vence com `min(WIN_KILLS, nº de sonhadores na partida)` eliminados; vitória do sonhador é individual (fugiu = venceu); com 2 pesadelos a vitória é dos dois; quem saiu da partida aparece como "saiu" e não conta.
- Comandos: testes `npx vitest run`; tipos `npx tsc --noEmit -p .`.

## Review Focus

1. **Mundo divergente no convidado:** barricada derrubada no anfitrião precisa bloquear o convidado (previsão) no mesmo snap; gaveta procurada aparece aberta para todos. → teste na Task 8 (`guest map follows the host's pallets`).
2. **Sonhador sai da partida carregando chaves, ou morto esperando renascer:** chaves caem no chão; partida não trava; resultado mostra "saiu". → teste na Task 7 (`a dreamer who leaves drops their keys and is listed as gone`).
3. **Morte no meio de uma ação:** quem morre durante busca, cura (curando ou sendo curado), pulo ou depósito de chave tem a ação cancelada dos dois lados. → teste na Task 4 (`dying cancels the actions of the dead and of whoever was healing them`).
4. **O último pesadelo sai:** a partida acaba e os sonhadores dentro contam como fugidos. → teste na Task 7.
5. **Mais chaves que salas:** com 12 chaves (máximo da sala) o mapa sempre tem exatamente 12 chaves. → teste na Task 2.

---

### Task 1: Regras compartilhadas (`rules.ts`) tiradas do `Game`

**Files:**
- Create: `src/sim/rules.ts`, `src/sim/rules.test.ts`
- Modify: `src/sim/game.ts` (passa a usar as funções; mesmo comportamento)

**Interfaces:**
- Produces (todas puras, sem `this`, sem emitir eventos — quem chama emite):
  - `interface Inventory { keys: number; locks: number; medkit: number; gun: Gun }`
  - `searchContainer(c: Container, inv: Inventory): 'key' | 'lock' | 'medkit' | 'empty' | 'full-medkit'` — marca `searched`, dá 1 cartucho, aplica o loot (kit médico: 4 cargas; se já tem 4, devolve `'full-medkit'` e deixa o kit no contêiner).
  - `takeMedkit(c: Container, inv: Inventory): boolean`
  - `dropPallet(m: GameMap, pl: Pallet): void` (estado + bloqueio das células)
  - `pushOffPallet(pl: Pallet, b: { x: number; z: number }, margin: number): void`
  - `underPallet(pl: Pallet, b: { x: number; y: number; z: number }): boolean` (mesmo nível e a menos de 1,2 m de uma célula)
  - `breakPallet(m: GameMap, pl: Pallet): void`
  - `palletVaultTarget(pl: Pallet, b: { x: number; z: number }): { x: number; z: number }`
  - `newSkill(R: Rng): Skill`; `stepSkill(s: Skill, dt: number, pressed: boolean): 'good' | 'fail' | null`
  - `stepGun(gun: Gun, dt: number, reloadPressed: boolean): 'reloadStart' | 'reloaded' | null`; `fireGun(gun: Gun): 'shot' | 'dry' | 'reload' | null`
  - `shotDamageAt(m: GameMap, from: Body, x: number, z: number, y: number): number` (o corpo de `Game.shotDamage`)
- `Game` mantém as mesmas assinaturas públicas (`shotDamage`, `breakPallet`, `damagePlayer`, `resolveSkill`).

- [ ] **Step 1: Escrever `rules.test.ts`** com um teste por função, usando `buildMap(1)`:
  - `searchContainer gives a shell and the loot once` — contêiner com `loot='key'`: retorna `'key'`, `inv.keys===1`, `inv.gun.reserve` +1, `c.searched===true`, `c.loot===null`.
  - `a second medkit while carrying a full one stays in the container` — `inv.medkit=4`, `loot='medkit'` → `'full-medkit'`, `c.loot==='medkit'`.
  - `dropPallet blocks its cells and breakPallet frees them` — `m.block[level][idx(cx,cz)]` vira `B_PALLET` e volta para `B_NONE`; `pl.state` `'down'` → `'broken'`.
  - `pushOffPallet moves a body off the fallen pallet to the nearer side`.
  - `stepSkill: pressing inside the zone is good, never pressing is a fail at the end of the turn`.
  - `fireGun with empty barrels starts a reload when there are spare shells`.
- [ ] **Step 2:** `npx vitest run src/sim/rules.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `rules.ts` movendo o código existente do `Game` (sem mudar números) e fazer o `Game` chamar as funções.
- [ ] **Step 4:** `npx vitest run` → tudo PASS (testes do `Game` sem alteração); `npx tsc --noEmit -p .` limpo.
- [ ] **Step 5: Commit** `Sim: regras compartilhadas do jogo em rules.ts (Game sem mudança de comportamento)`.

### Task 2: Mapa da partida — N chaves, sem trancas, segunda saída

**Files:**
- Modify: `src/sim/map.ts`, `src/sim/layout.ts`, `src/sim/layoutData.ts`, `src/render/world.ts`
- Test: `src/sim/map.test.ts`

**Interfaces:**
- Produces:
  - `interface MapOpts { keys?: number; locks?: boolean; secondExit?: boolean }`; `buildMap(seed, def = ESCOLA, opts: MapOpts = {})`. Sem `opts`, o mapa é idêntico ao de hoje (mesmo loot para a mesma semente).
  - `LayoutDef.exit2?: { x; z; cx; cz }` (só a escola tem); `GameMap.exit2?: …` presente só com `secondExit: true`.
  - `world.ts` desenha porta e placa também em `map.exit2` quando existir.
- Loot com `keys = n`: chaves em salas diferentes (pelo menos uma por andar quando `n ≥ 2`; nunca saguão/recepção); faltando salas, repete salas; sempre exatamente `n`. Depois 3 kits; trancas só se `locks !== false`.

- [ ] **Step 1: Testes** em `map.test.ts`:
  - `buildMap without options is unchanged` — para as sementes 1..5, o loot de cada contêiner é igual ao de antes (fixar com um snapshot das chaves/kits/trancas gerado do código atual antes de mudar).
  - `match maps have exactly n keys, 3 medkits and no locks` — para `n` em 1..12.
  - `the school's second exit is on the ground floor, reachable and far from the first` — `exit2` existe com `secondExit`, nível 0, a célula do lado de dentro é `FLOOR`, alcançável a pé do `spawn` (BFS como em `spawnPoints`), distância ao `exit` ≥ 30 m; sem `secondExit`, `exit2` é `undefined`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar. A posição de `exit2`: parede externa do térreo do lado norte (z pequeno), o mais perto de x = 31 que satisfaça o teste; fixar em `layoutData.ts`.
- [ ] **Step 4:** `npx vitest run` PASS; tsc limpo.
- [ ] **Step 5: Commit** `Mapa: chaves por partida, sem trancas e segunda saída na escola`.

### Task 3: Botão esquerdo segurado no `Input`

**Files:**
- Modify: `src/sim/game.ts` (`Input`, `noInput`), `src/controls.ts`, `src/sim/match.ts` (`PRESSES`/`held` intactos), `src/net/session.ts` (input padrão de `take`)
- Test: `src/controls.test.ts` (criar se não existir) ou teste de `noInput` em `game.test.ts`

**Interfaces:**
- Produces: `Input.fire: boolean` (botão esquerdo segurado agora); `Input.skillId: number` e `Input.skillOk: boolean` (resposta do teste de habilidade decidido no cliente; `skillId = 0` quando nenhuma). `noInput()` com `fire: false, skillId: 0, skillOk: false`. `Session.take` usa `noInput()` em vez do objeto literal.
- `Controls`: `mousedown` botão 0 liga `fire`, `mouseup` botão 0 desliga; `setLocked(false)` desliga.

- [ ] **Step 1:** Teste `fire is held between mousedown and mouseup and cleared on unlock` (Controls com eventos sintéticos; `noLock`/`locked` como os testes existentes fazem) e `noInput has fire off and no skill answer`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Commit** `Entrada: botão esquerdo segurado e resposta do teste de habilidade`.

### Task 4: Estado do sonhador — vida, morte, corpo, renascer

**Files:**
- Create: `src/sim/mrules.ts` (constantes da Global Constraints e tipos abaixo)
- Modify: `src/sim/match.ts`
- Test: `src/sim/match.test.ts`

**Interfaces:**
- Produces:
  - `type Life = 'vivo' | 'morto' | 'fugiu' | 'fora' | 'saiu'`
  - `interface MAction { kind: 'search' | 'heal' | 'deposit' | 'revive'; target: string | number; progress: number }` (`target`: id do contêiner, id do jogador curado/revivido, índice da porta)
  - `interface SonState { hp; chances; life: Life; respawn: number; corpse: { x; y; z } | null; inv: Inventory; boost; invuln; action: MAction | null; skill: (Skill & { id: number }) | null; aura: boolean }`
  - `interface PesState { attack: 'pronto' | 'segurando' | 'investida' | 'golpe' | 'pausa'; t: number; stun: number; kills: number }`
  - `MPlayer.son?: SonState; MPlayer.pes?: PesState`
  - `new Match(seed, members, opts?: { keys?: number; friendlyFire?: boolean })` — usa `buildMap(seed, undefined, { keys, locks: false, secondExit: true })`.
  - `Match.hurt(id: string, n: number, from?: { x: number; z: number }): void` — ignora quem não está `'vivo'` ou tem `invuln > 0`; tira `n` barras; sobrou vida → `boost = BOOST_TIME`, `invuln = INVULN_TIME`, evento `hit`; zerou → `die(id)`.
  - morte: cancela a ação do morto e de quem tinha `action.target === id`; `vault = null`; `corpse` = posição; se `chances > 0` e sem espinhos → `life='morto'`, `respawn = RESPAWN_TIME`, `chances--`; senão `life='fora'` e as chaves viram `DroppedKeys` no mundo (`Match.dropped: { id: number; x; y; z; n: number }[]`), evento `death`.
  - renascer: `respawn` cai `SIM_DT` por passo (× `REVIVE_MUL` enquanto um colega `'vivo'` faz `action.kind==='revive'` nele); em 0 → `hp = SON_HP`, `life='vivo'`, `corpse = null`; posição: ao lado do corpo se havia colega revivendo, senão `farthestSpawn()` (célula livre do térreo ou 1º andar mais longe, a pé, de todos os pesadelos).
  - quem não está `'vivo'` não anda (o passo do corpo é pulado) e é ignorado por golpes e tiros.
  - `MAction 'revive'`: segurar E (`interact`) a até `HEAL_RANGE` de um `corpse` de um `'morto'`.
- `stepPlayer(m, b, i, mods: Mods)` com `interface Mods { speedMul: number; frozen: boolean; side: Side }`; `modsOf(p: MPlayer): Mods` (pesadelo: `PES_SPEED` × e investida `LUNGE_MUL`; sonhador: `BOOST_MUL` com `boost > 0`; `frozen` se não está vivo, ou pesadelo em `golpe`/`pausa`/atordoado).

- [ ] **Step 1: Testes** (`match.test.ts`, com `trio()` e `lane()` como hoje):
  - `four hits kill; with chances left the body stays and the dreamer respawns after 30 s far from the nightmare`
  - `a teammate holding E on the body makes the respawn 4x faster and brings them back beside it`
  - `the last death (no chances left) is final and drops the keys carried`
  - `dying cancels the actions of the dead and of whoever was healing them` (Review Focus 3)
  - `a dead dreamer does not move and cannot be hit`
  - `the nightmare runs 15% faster than a running dreamer` (distância em 60 passos ≈ 4,6 × 1,15)
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Commit** `Partida: vida, morte, corpo e renascimento do sonhador`.

### Task 5: O pesadelo — golpe, investida, barricadas, janelas

**Files:**
- Modify: `src/sim/match.ts`, `src/sim/body.ts` (`startVault`/`vaultWindow` aceitam duração opcional `dur?: number`)
- Test: `src/sim/match.test.ts`, `src/sim/body.test.ts`

**Interfaces:**
- Máquina do `PesState.attack` (só pesadelo, a cada passo):
  - `'pronto'` + `fire` → `'segurando'` (t=0).
  - `'segurando'`: soltou antes de `HOLD_LUNGE` → `'golpe'`; passou de `HOLD_LUNGE` com `fire` → `'investida'`.
  - `'investida'`: anda a `LUNGE_MUL`; soltou, ou `t ≥ LUNGE_MAX`, ou bateu na parede (andou < 30% do esperado no passo) → `'golpe'`.
  - `'golpe'`: dura `SWING_TIME`; no início procura o sonhador `'vivo'` mais perto no mesmo nível, a ≤ `HIT_RANGE`, dentro de `HIT_CONE` em relação ao olhar `(-sin yaw, -cos yaw)`, sem parede no meio (`shotDamageAt` > 0 serve de linha de visão) → `hurt(id, 1, pesadelo)`; evento `swing`.
  - depois → `'pausa'` por `PAUSE_HIT` (acertou) ou `PAUSE_MISS` → `'pronto'`.
- `skillPressed` (Espaço) do pesadelo: diante de barricada `'down'` a ≤ 1,2 m → quebra depois de `BREAK_TIME` (do `monster.ts`) parado (evento `palletBreak`); diante de janela → `vaultWindow(..., dur = PES_VAULT)`. `interactPressed` do pesadelo não faz nada.
- Barricada derrubada por um sonhador com o pesadelo `underPallet` → empurra e `stun = PALLET_STUN` (evento `stun`). Atordoado: `frozen`, ataque volta a `'pronto'`.

- [ ] **Step 1: Testes:**
  - `a click hits a dreamer in front within 1.8 m and takes one bar; then a 2.7 s pause`
  - `a miss pauses 1.5 s`
  - `holding the button lunges at 1.5x for at most 0.6 s and swings at the end`
  - `a lunge into a wall ends in a missed swing`
  - `no hit through a wall`
  - `space at a fallen pallet breaks it; at a window vaults it in 1.7 s`
  - `a pallet dropped on the nightmare stuns it for 2 s`
  - `body.test`: `vaultWindow with a duration takes that long`
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Commit** `Partida: golpe, investida e barricadas do pesadelo`.

### Task 6: O sonhador — buscas, barricadas, cura, espingarda, indicações

**Files:**
- Modify: `src/sim/match.ts`
- Test: `src/sim/match.test.ts`

**Interfaces:**
- Foco do sonhador: a mesma escolha do `Game.computeFocus` (extrair para `rules.ts` como `pickFocus(m, b, extra)`, mantendo o `Game` igual) estendida com: corpo de colega `'morto'`, colega `'vivo'` ferido (`hp < SON_HP`) a ≤ `HEAL_RANGE`, chaves no chão, porta (Task 7). `Match.focusOf(id)` devolve `{ type, id } | null` e `Match.promptOf(id)` o texto (como o `Game.promptFor`).
- Ações segurando E (cancelam ao andar, como no `Game`): busca `SEARCH_TIME`; cura num colega (`HEAL_KIT` com carga, gastando a carga de quem cura; `HEAL_HAND` sem kit); revive (Task 4). Cura em si mesmo: segurar Q (`heal`) parado com kit, `HEAL_KIT` por barra.
- Teste de habilidade decidido no cliente: o anfitrião sorteia (`SKILL_CHANCE_SEARCH`/`SKILL_CHANCE_HEAL` por segundo) e põe `skill` com `id` crescente no estado do jogador; o cliente desenha a agulha localmente e manda `skillId` + `skillOk` no input; o anfitrião aplica só se `skillId === skill.id` (bom: +5%; erro: −30%, pausa 1 s, alerta). Sem resposta em 2 s depois do aviso → erro.
- Pegar chaves do chão: E diante de `dropped` → soma ao inventário, remove do mundo.
- Espingarda: `stepGun`/`fireGun` de `rules.ts`; tiro emite evento `shot` (som), **sem alerta**; acerta o pesadelo a ≤ `SHOT_STUN_RANGE` → `stun = SHOT_STUN`; acerta sonhador `'vivo'` com `friendlyFire` → `hurt(id, 1, atirador)`. Mira = `yaw` do input; altura do olho como no `Game`.
- Alertas para o pesadelo: `Match.alerts: { x; y; z; t: number }[]` (somem em `ALERT_TIME`) e evento `alert` em: erro de teste, pulo rápido (janela/barricada com `run`), derrubar barricada, vidro.

- Rastros de corrida: `Match.scratches: { x; y; z; yaw: number; t: number }[]` — sonhador `'vivo'` correndo deixa um a cada
  `SCRATCH_GAP` m andados (desvio lateral até 0,4 m e ângulo aleatórios pelo `R` do match); cada um some com
  `SCRATCH_LIFE` s; vão no `WorldState` (Task 8) como lista.

- [ ] **Step 1: Testes:**
  - `running leaves a scratch every 0.8 m that is gone after 6 s; walking leaves none`
  - `searching a drawer with E gives its key to the searcher only`
  - `healing a teammate takes 4 s per bar with a kit (using the healer's charge) and 8 s without`
  - `self-heal needs a kit`
  - `a skill answer for the current check counts; a stale id is ignored; silence is a fail`
  - `a failed check, a fast vault and a dropped pallet raise alerts; a shot does not`
  - `friendly fire takes one bar when on and nothing when off`
  - `a shot within 8 m stuns the nightmare`
  - `dropped keys are picked up with E`
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Commit** `Partida: buscas, cura, espingarda e alertas do sonhador`.

### Task 7: Portas, contagem, espinhos, fim e resultado

**Files:**
- Modify: `src/sim/match.ts`
- Test: `src/sim/match.test.ts`

**Interfaces:**
- `Match.doors = { keys: number; need: number; open: boolean; timer: number | null; spikes: boolean }`; as duas portas são `map.exit` e `map.exit2`.
- Depositar: E segurado diante de uma porta fechada com `inv.keys > 0` → a cada `KEY_DEPOSIT` s, 1 chave sai do inventário e `doors.keys++` (evento `keyIn`). Ao chegar em `need` → `open = true`, `timer = EXIT_WINDOW`, evento `exitOpen`.
- Porta aberta: sonhador `'vivo'` a ≤ `ESCAPE_RANGE` de `exit`/`exit2` → `life='fugiu'` (evento `escaped`).
- `timer` chega a 0 → `open = false`, `spikes = true`, evento `spikes`; todo sonhador ainda dentro ganha `aura = true`; daí em diante `die` sempre é final; quem estava `'morto'` renasce normalmente com `aura`.
- `Match.remove(id)` de um sonhador: chaves no chão onde estava (ou no corpo), `life='saiu'` mantido para o resultado (o jogador fica na lista, sem corpo no mundo).
- `Match.result: Result | null` com `interface Result { dreamers: { id: string; outcome: 'fugiu' | 'caiu' | 'saiu' }[]; nightmareWins: boolean; kills: number }`. Fica pronto quando: nenhum sonhador dentro (`'vivo'`/`'morto'`); ou nenhum pesadelo na partida (os de dentro viram `'fugiu'`); ou nenhum sonhador na partida. `nightmareWins = kills ≥ min(WIN_KILLS, sonhadores que não saíram)`; `'fora'` conta como `'caiu'`. Depois do resultado, `step()` não faz nada.

- [ ] **Step 1: Testes:**
  - `keys from any dreamer at either door add to one counter; the last key opens both and starts 3 minutes`
  - `a dreamer at an open door escapes`
  - `when the timer ends the doors shut with spikes, the ones inside get aura and any death is final`
  - `the match ends when no dreamer is left inside; the nightmare wins with 3 kills` (e com 2 sonhadores precisa eliminar os 2)
  - `a dreamer who leaves drops their keys and is listed as gone` (Review Focus 2)
  - `if the last nightmare leaves, the dreamers inside escape` (Review Focus 4)
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Commit** `Partida: portas, contagem, espinhos e resultado`.

### Task 8: Rede — snap v2, mundo no convidado, sala com fogo amigo, resultado

**Files:**
- Modify: `src/net/protocol.ts`, `src/net/room.ts`, `src/net/session.ts`, `src/net/predict.ts`, `src/sim/match.ts` (`snap`, `applyWorld`)
- Test: `src/net/session.test.ts`, `src/net/room.test.ts`, `src/net/predict.test.ts`, `src/sim/match.test.ts`

**Interfaces:**
- `PROTOCOL_V = 2`. `Settings.friendlyFire: boolean` (padrão `true`; `setSettings` aceita; mensagem `settings` leva `friendlyFire?`). `start` leva `settings: { size; keys; friendlyFire }`.
- `SnapPlayer` ganha: `life, hp, chances, respawn, keys, medkit, loaded, reserve, reloading, action: MAction | null, skill: (Skill & {id}) | null, aura, corpse, attack, stun, speedMul, frozen`.
- `Snap` ganha `world: WorldState` e `events: GameEvent[]` (os desde o snap anterior); `interface WorldState { searched: string /* '0'/'1' por contêiner */; loot: string /* por contêiner: '-' nada, 'k','m' */; pallets: string /* 'u','d','b' */; dropped; doors; alerts; scratches; result: Result | null }`.
- `Match.world(): WorldState`; `applyWorld(m: GameMap, w: WorldState): void` (pura, em `match.ts`: aplica estados das barricadas com bloqueio de células e dos contêineres).
- `Match.drainEvents(): GameEvent[]`. A sessão guarda os eventos para a cena: `Session.takeEvents(): GameEvent[]` (anfitrião: do `drainEvents`; convidado: dos snaps).
- `Predictor.reconcile(s: SnapPlayer)` passa a usar `s.speedMul`/`s.frozen` nos passos repetidos e seguintes (via `stepPlayer(..., mods)`).
- `Session.phase` ganha `'resultado'`: quando `snap.world.result` aparece (ou `match.result` no anfitrião) → `'resultado'` por `RESULT_TIME` s; então o anfitrião volta todos para a sala (`room` com todos `ready=false`, `phase='sala'`, `match=null`), e os convidados voltam ao receber `room` estando em `'resultado'`.
- `Session.view()` ganha `meState: SnapPlayer` (o próprio estado vindo do anfitrião), `players: SnapPlayer[]`, `world: WorldState`.

- [ ] **Step 1: Testes:**
  - `room.test`: `friendly fire defaults on and only the host changes it`.
  - `session.test`: `guest map follows the host's pallets` (Review Focus 1: sonhador anfitrião derruba barricada; após o próximo snap, o mapa do convidado tem `B_PALLET` e o corpo previsto do convidado não atravessa).
  - `session.test`: `events reach the guest once, in order`.
  - `session.test`: `after the result both sides show it, then return to the room with nobody ready`.
  - `session.test`: `a hello with version 1 is refused`.
  - `predict.test`: `prediction uses the speed and freeze the host reports`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Commit** `Rede: snap com estado e mundo, fogo amigo na sala, resultado e volta à sala`.

### Task 9: A partida na tela — objetos, pesadelo atacando, corpos, auras, espectador, sons

**Files:**
- Modify: `src/render/matchScene.tsx`, `src/lobby.tsx` (opção de fogo amigo na sala), `src/App.tsx` (fase `'resultado'`)
- Create: `src/render/matchLook.ts` (+ `matchLook.test.ts`) — funções puras de decisão do desenho

**Interfaces:**
- `matchGameLike(session): GameLike` — `map` da sessão, `monster` fora do mapa, `player.action` do próprio estado; `Dynamic` passa a mostrar gavetas abrindo e barricadas caindo e quebrando a partir do mundo.
- `matchLook.ts` (testável sem three):
  - `spectateTarget(players, myId, pick: number): string | null` — sonhadores `'vivo'` em ordem; `pick` gira com o clique.
  - `aurasFor(view, mySide): { kind: 'corpse' | 'keys' | 'dreamer'; x; y; z }[]` — sonhador vê corpos de colegas e chaves no chão; pesadelo vê sonhadores com `aura`.
  - `pesAnim(attack): MonsterLike['state']` — `'segurando'`→`'windup'`, `'investida'`→`'lunge'`, `'golpe'`→`'lunge'`, `'pausa'`→`'recover'`, atordoado → `'stunned'`, andando → `'patrol'`/`'chase'`.
- Rastros: só para pesadelos, decalques vermelhos emissivos (aditivos) deitados no chão em cada `scratch`, opacidade
  `1 - t / SCRATCH_LIFE`; função pura `scratchAlpha(t)` em `matchLook.ts` com teste.
- Desenho: corpo de quem morreu = cápsula deitada no `corpse`; auras = contorno visível através das paredes (material sem `depthTest`, cor amarela para corpo/chaves, vermelha para sonhador); alerta do pesadelo = marcador vermelho no lugar por `ALERT_TIME` (só para pesadelos); porta da `exit2`; portas com espinhos (grade vermelha) quando `spikes`.
- Câmera: vivo → primeira pessoa como hoje; sonhador morto/fugiu/fora → atrás do `spectateTarget` (clique troca); sem alvo → sobre o corpo.
- Sons: `takeEvents()` tocados com `AudioEngine.play` (mesmos nomes do modo de 1 jogador: `hit`, `pallet_drop`, `pallet_break`, `vault`, `glass`, `key`, `search`, `skill_fail`, `skill_good`, `exit_open`, `shotgun`, `roar1` para golpe), posicionais.
- Espingarda em primeira pessoa para o sonhador (`shotgun.ts`, como o `scene.tsx`).
- Sala: anfitrião vê chip "FOGO AMIGO: LIGADO/DESLIGADO"; convidado vê o valor.

- [ ] **Step 1:** Testes em `matchLook.test.ts` para as três funções (casos: ninguém vivo → null; troca circular; sonhador não vê sonhadores; pesadelo só vê com `aura`; cada estado de ataque).
- [ ] **Step 2:** FAIL. **Step 3:** implementar as funções e a cena. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Verificar no navegador** (3 abas: anfitrião sonhador, convidado sonhador, convidado pesadelo; `window.__net` para acelerar): golpe tira barra e aparece para todos; morte deixa corpo, câmera de espectador, renascer; barricada cai em todas as abas; porta abre com as chaves; espinhos; tela de resultado e volta à sala. Anotar no ledger o que foi visto.
- [ ] **Step 6: Commit** `Multiplayer: partida na tela (ataque, corpos, auras, espectador, sons)`.

### Task 10: HUDs e tela de resultado

**Files:**
- Create: `src/matchHud.tsx`, `src/matchHud.test.ts` (funções de texto/estado puras), estilos em `src/lobby.css`
- Modify: `src/render/matchScene.tsx` (monta a HUD), `src/App.tsx`

**Interfaces:**
- `teamRows(players, members): { id; name; icon: 'vivo' | 'morto' | 'fugiu' | 'fora' | 'saiu'; hp; chances; respawn: number | null }[]`
- `keysText(doors): string` → `"CHAVES 2 / 6"`; `exitText(doors): string | null` → `"SAÍDA ABERTA 2:41"`, `"PORTAS FECHADAS"` com espinhos, `null` antes.
- `resultText(result, myId, mySide): { title: string; rows: … }` — sonhador: "VOCÊ FUGIU" / "VOCÊ CAIU"; pesadelo: "VITÓRIA" / "DERROTA"; linhas com nome e "fugiu"/"caiu"/"saiu".
- `SonhadorHud`: equipe no canto superior esquerdo (ícone, 4 barras, bolinhas das chances, "X" + contagem se morto, apagado se fora); chaves e contagem no topo ao centro; espaços embaixo (cartuchos nos canos + reserva; kit com cargas); prompt/ação/teste de habilidade no centro como a `Hud` atual (a agulha é local e manda `skillId`/`skillOk` pela sessão: `Session.answerSkill(id, ok)` guarda para o próximo input).
- `PesadeloHud`: sonhadores no canto inferior esquerdo (só estado); chaves e contagem no topo.
- `ResultScreen`: título, linhas, "Voltando para a sala…".

- [ ] **Step 1:** Testes das funções puras (`teamRows` com morto/fora/saiu; `exitText` nos três momentos e formato `m:ss`; `resultText` para os dois lados, inclusive empate impossível — o pesadelo vence ou não).
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Verificar no navegador** as duas HUDs e o resultado (captura de tela das duas).
- [ ] **Step 6: Commit** `Multiplayer: HUD do sonhador, HUD do pesadelo e tela de resultado`.

### Task 11: Raio de terror

**Files:**
- Modify: `src/audio.ts` (nome `terror` na lista; `terror(band)`), `src/render/matchScene.tsx`
- Create: `src/terror.ts`, `src/terror.test.ts`

**Interfaces:**
- `TERROR_BANDS = [{ max: 32, from: 0, to: 29 }, { max: 16, from: 29, to: 59 }, { max: 8, from: 59, to: 88 }, { chase: true, from: 88, to: Infinity }]`.
- `terrorBand(dist: number, chase: boolean, hidden = false): 0 | 1 | 2 | 3 | null` — `null` além de 32 m ou com `hidden`; `3` em perseguição.
- `isChase(pes: SnapPlayer, me: Body, seen: boolean): boolean` — pesadelo correndo (`running` ou investida), a ≤ 12 m e `seen` (linha de visão: `shotDamageAt` > 0 ou equivalente).
- `AudioEngine.terror(band | null)`: um laço por faixa (`loopStart/loopEnd` no mesmo buffer, `to = Infinity` → `duration`), troca com fade de 0,6 s; `null` silencia. Só o sonhador vivo ouve (distância ao pesadelo mais perto).

- [ ] **Step 1:** Testes de `terrorBand` (bordas 32/16/8, perseguição vence a distância) e `isChase`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar e ligar na cena. **Step 4:** suite PASS, tsc limpo.
- [ ] **Step 5: Verificar no navegador** que a faixa muda ao aproximar (log de `band` via `window.__net` ou console).
- [ ] **Step 6: Commit** `Multiplayer: raio de terror em quatro faixas`.
