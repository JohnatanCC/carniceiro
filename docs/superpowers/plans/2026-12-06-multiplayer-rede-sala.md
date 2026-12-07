# Multiplayer parte 1: rede e sala — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Navegadores se acham por um código de sala, ficam numa sala no pátio, escolhem o lado, ficam prontos e entram juntos na escola, onde se veem andando, com o próprio movimento sem atraso.

**Architecture:** A sinalização (registro de salas e repasse do aperto de mão WebRTC) roda como plugin do Vite em `/sinal`. O anfitrião roda a sala e a partida (`Match`). Os clientes mandam `Input` com número de sequência e recebem `snap` 20 vezes/s. Cada cliente prevê o próprio corpo com as mesmas funções de `sim/body.ts` e corrige ao receber o `snap`. Os outros jogadores aparecem interpolados 100 ms atrás. A troca futura para o servidor é só a peça `Transport`.

**Tech Stack:** React 18, TypeScript, three 0.169, @react-three/fiber, Vitest, Vite 5. WebRTC nativo no cliente. `ws` só no Node (plugin do Vite e `server/sinal.ts`).

**Spec:** `docs/superpowers/specs/2026-12-06-multiplayer-rede-sala-design.md` (decisões do projeto 2 em `2026-12-06-multiplayer-partida-notas.md`, não usadas aqui).

## Global Constraints

- Tudo local por enquanto: `npm run dev` sobe jogo e sinalização na mesma porta; o cliente conecta em `ws(s)://<origem da página>/sinal`.
- `sim/` não importa nada de `net/` nem de `render/`, e nada de DOM.
- Lados: **pesadelo** 1–2, **sonhador** 1–4, no máximo 6 humanos por sala.
- Código da sala: 4 caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- Configurações (só o anfitrião muda): tamanho `'dinamico' | 'pequeno' | 'medio' | 'grande'`, chaves `'dinamico' | 1..12`; ambas começam em `'dinamico'`. Dinâmico: 1 sonhador → pequeno, 2–3 → médio, 4 → grande; chaves = sonhadores + 2. Por enquanto todo tamanho joga a escola embutida.
- Trocar de lado ou mudar configuração desmarca todos os PRONTO. Começo automático após 3 s de contagem com todos prontos e sala válida; qualquer mudança cancela.
- Partida do projeto 1: só andar, correr, agachar, pular janela e olhar. Sem IA, sem interações, ninguém morre nem escapa.
- Simulação a 60 passos/s; `snap` a 20/s; atraso de interpolação 0,1 s.
- O anfitrião saindo encerra a sala/partida para todos com "O anfitrião saiu"; outro saindo libera a vaga / some da partida.
- NOVO JOGO (1 jogador) e o editor não mudam de comportamento.
- Português nas telas; commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Anfitrião numa aba em segundo plano** (o teste normal é várias abas no mesmo PC): o navegador freia `requestAnimationFrame` e `setInterval` da aba escondida, e a partida pararia para todos. Esperado: a partida segue. O passo do anfitrião roda por um relógio num Web Worker (Task 6), com teste do laço guiado por tempo.
2. **Código errado, sala cheia ou já começada:** mensagem clara na tela de entrar e nada quebra (Task 1 e Task 3 testam as respostas `erro`).
3. **Jogador (não anfitrião) cai no meio da partida:** o corpo dele some para os outros e a partida segue (Task 6, teste de `leave`).
4. **Pacotes atrasados ou em rajada:** o canal é confiável e ordenado; rajadas de `snap` não podem fazer o próprio jogador "voltar" nem os outros pularem (Task 5, testes de reconciliação e interpolação com relógio irregular).
5. **Mapa diferente entre anfitrião e cliente:** o cliente monta o mapa com a semente do `start`; a geometria precisa ser idêntica, ou a previsão diverge. Teste: dois `buildMap(seed)` dão a mesma grade e `stepBody` dá o mesmo resultado (Task 4).

---

### Task 1: Sinalização — registro de salas e plugin do Vite

**Files:**
- Create: `src/net/signal/rooms.ts`, `src/net/signal/rooms.test.ts`, `server/sinal.ts`
- Modify: `vite.config.ts`, `package.json` (dependência `ws`)

**Interfaces:**
- Produces:
  - `type SigIn = { t: 'create' } | { t: 'join'; code: string } | { t: 'signal'; to: string; data: unknown }`
  - `type SigOut = { t: 'created'; code: string; id: string } | { t: 'joined'; code: string; id: string; host: string } | { t: 'peer'; id: string } | { t: 'signal'; from: string; data: unknown } | { t: 'left'; id: string } | { t: 'closed' } | { t: 'erro'; msg: string }`
  - `class SignalRooms { constructor(send: (conn: string, m: SigOut) => void, rnd?: () => number); open(conn: string): void; message(conn: string, m: SigIn): void; close(conn: string): void; markStarted(code: string): void }`
  - `export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'`, `MAX_PEERS = 6`
  - `attachSignal(server: import('http').Server, path = '/sinal')` em `server/sinal.ts` (usa `ws` com `noServer` e `upgrade`); também executável sozinho (`vite-node server/sinal.ts` escuta na porta 8787).
  - Mensagem extra do cliente: `{ t: 'start' }` vindo do anfitrião marca a sala como começada (adicionar ao `SigIn`).

- [ ] **Step 1: Write the failing tests** (`rooms.test.ts`, com um `send` que grava as saídas por conexão):
  - `create` responde `created` com código de 4 caracteres de `CODE_CHARS` e `id` = a conexão; dois `create` dão códigos diferentes.
  - `join` com código existente: quem entra recebe `joined { host }`, o anfitrião recebe `peer { id }`. Código em minúsculas também vale.
  - `join` com código inexistente → `erro { msg: 'Sala não encontrada' }`; sala com 6 → `'Sala cheia'`; sala marcada com `start` → `'A partida já começou'`.
  - `signal` repassa `{ t: 'signal', from, data }` só se os dois estão na mesma sala; senão é ignorado.
  - `close` de um convidado → anfitrião recebe `left { id }`; `close` do anfitrião → todos recebem `closed` e o código deixa de existir.
- [ ] **Step 2: Run** `npx vitest run src/net/signal/rooms.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3: Implement** `SignalRooms` (puro, sem `ws`). Depois `npm i ws`, `server/sinal.ts` (cola `ws` ↔ `SignalRooms`, JSON por mensagem, mensagens inválidas ignoradas) e o plugin no `vite.config.ts` (`configureServer(s) { attachSignal(s.httpServer!) }`).
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS. Com `npm run dev` rodando, conferir com um script `vite-node` de duas conexões `ws` em `ws://localhost:<porta>/sinal`: `create` → `created`, `join` → `joined`/`peer`.
- [ ] **Step 5: Commit** `git commit -m "Rede: sinalização de salas por código (plugin do Vite em /sinal)"`

### Task 2: Transporte — interface, versão local e WebRTC

**Files:**
- Create: `src/net/transport.ts`, `src/net/local.ts`, `src/net/local.test.ts`, `src/net/webrtc.ts`, `src/net/sigClient.ts`

**Interfaces:**
- Consumes: `SigIn`/`SigOut` (Task 1).
- Produces:
  - `interface Transport { readonly id: string; readonly host: string; send(to: string, msg: unknown): void; broadcast(msg: unknown): void; onMessage(fn: (from: string, msg: unknown) => void): void; onPeer(fn: (id: string) => void): void; onLeave(fn: (id: string) => void): void; onClosed(fn: (why: string) => void): void; close(): void }`. No anfitrião, `broadcast` manda a todos; num cliente, `send`/`broadcast` só alcançam o anfitrião (estrela).
  - `class LocalHub { join(): Transport; create(): Transport }` — salas em memória, entrega na ordem, entrega assíncrona com `queueMicrotask` (para os testes pegarem ordem e reentrância), e `drop(id)` simula a queda.
  - `createRoom(url): Promise<{ code: string; t: Transport }>` e `joinRoom(url, code): Promise<Transport>` em `webrtc.ts`: `RTCPeerConnection` com STUN `stun:stun.l.google.com:19302`, um `RTCDataChannel` ordenado e confiável por par, sinalização via `sigClient.ts`. Erros de entrada rejeitam a promessa com o texto do `erro`.
- [ ] **Step 1: Write the failing tests** (`local.test.ts`): anfitrião recebe `onPeer` ao entrar um convidado; mensagens chegam na ordem em que foram mandadas; `broadcast` do anfitrião chega a todos e não volta para ele; convidado não fala com convidado; `drop` do convidado dispara `onLeave` no anfitrião; `close` do anfitrião dispara `onClosed('O anfitrião saiu')` em todos.
- [ ] **Step 2: Run** `npx vitest run src/net/local.test.ts` → FAIL.
- [ ] **Step 3: Implement** `transport.ts`, `local.ts`; depois `sigClient.ts` e `webrtc.ts` (sem teste automático: o Node não tem `RTCPeerConnection`; a conferência é no navegador, Task 8).
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Rede: transporte (local para testes e WebRTC em estrela)"`

### Task 3: Protocolo e regras da sala

**Files:**
- Create: `src/sim/side.ts`, `src/net/protocol.ts`, `src/net/room.ts`, `src/net/room.test.ts`

**Interfaces:**
- Produces:
  - `type Side = 'pesadelo' | 'sonhador'` em `src/sim/side.ts` (o `Match` usa; `sim/` não importa `net/`), reexportado por `protocol.ts`; `type MapSize = 'dinamico' | 'pequeno' | 'medio' | 'grande'`; `type Keys = 'dinamico' | number`
  - `interface Member { id: string; name: string; side: Side; ready: boolean }`; `interface Settings { size: MapSize; keys: Keys }`
  - `interface RoomState { code: string; host: string; members: Member[]; settings: Settings; countdown: number | null }`
  - Mensagens (`protocol.ts`, todas com campo `t`): cliente → anfitrião `hello { v: 1, name }`, `side {}` (pedido de troca), `ready { on }`, `settings { size?, keys? }`, `input { seq, inputs: Input[] }`, `leave {}`; anfitrião → clientes `room { state: RoomState }`, `start { seed, settings, members }`, `snap { … }` (Task 5), `erro { msg }`. `PROTOCOL_V = 1`; `hello` com outra versão recebe `erro 'Versão diferente do jogo'`.
  - `room.ts` (puro): `newRoom(code, host, hostName): RoomState`; `addMember(s, id, name): RoomState | string` (entra sonhador; se já há 4 sonhadores, pesadelo; cheio → `'Sala cheia'`); `removeMember(s, id)`; `toggleSide(s, id): RoomState | string` (`'Já há 2 pesadelos'` / `'Já há 4 sonhadores'`); `setReady(s, id, on)`; `setSettings(s, by, p): RoomState | string` (só o anfitrião; chaves inteiras 1..12); `valid(s): boolean`; `tick(s, dt): { s: RoomState; start: boolean }` (contagem de 3 s); `resolveSize(st: Settings, sonhadores: number): 'pequeno' | 'medio' | 'grande'`; `resolveKeys(st, sonhadores): number`.
- [ ] **Step 1: Write the failing tests** (`room.test.ts`):
  - a sala nova tem o anfitrião como sonhador não pronto e configurações `{ size: 'dinamico', keys: 'dinamico' }`;
  - o 5º a entrar vira pesadelo; o 7º recebe `'Sala cheia'`;
  - trocar de lado é recusado com 2 pesadelos ou 4 sonhadores, e desmarca o PRONTO de todos quando aceito;
  - `setSettings` de quem não é anfitrião → `'Só quem criou a sala muda isso'`; chaves 0 ou 13 recusadas; mudança aceita desmarca todos;
  - `valid` é falso sem pesadelo, sem sonhador, ou com 3 pesadelos; verdadeiro com 1 pesadelo e 1 sonhador;
  - todos prontos e válida: `tick` liga `countdown = 3`, chega a `start: true` depois de 3 s acumulados e não antes; um `setReady(false)` no meio zera a contagem para `null`;
  - `resolveSize` dinâmico: 1 → pequeno, 2 → médio, 3 → médio, 4 → grande; fixo devolve o próprio. `resolveKeys` dinâmico = sonhadores + 2; fixo devolve o número.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Rede: protocolo e regras da sala (lados, pronto, configurações, contagem)"`

### Task 4: Movimento do corpo fora do `Game`

**Files:**
- Create: `src/sim/body.ts`, `src/sim/body.test.ts`
- Modify: `src/sim/game.ts` (sem mudar comportamento)

**Interfaces:**
- Produces:
  - `interface Body { x: number; y: number; z: number; yaw: number; vault: Vault | null; moving: boolean; running: boolean; sneaking: boolean }` (`Player` passa a estender `Body`).
  - `canStand(map: GameMap, b: Body, x: number, z: number): boolean`
  - `stepBody(map: GameMap, b: Body, input: Input, dt: number, speedMul = 1): number` — aplica `yaw`, avança o pulo de janela se houver, senão anda com colisão e deslize de canto; devolve a distância andada (o `Game` usa para os passos e o vidro).
  - `windowAhead(map: GameMap, b: Body): WindowV | null` (mesma regra de foco de janela do `Game`: alcance 1,6, olhando para ela) e `startVault(map, b, tx, tz, fast): boolean`, `vaultWindow(map, b, w, fast): boolean`.
  - Constantes de velocidade e `CORNER_SLIDE` movem para `body.ts` (o `Game` reexporta o que outros importam).
- [ ] **Step 1: Write the failing tests** (`body.test.ts`): andando para a frente por 1 s numa sala livre, o corpo avança 2,9 m (andar), 4,6 m (correr) e 1,4 m (agachado); contra a parede não atravessa; o pulo de janela leva 0,85 s (0,5 correndo) e termina do outro lado; **determinismo:** dois `buildMap(7)` têm grades iguais, e a mesma sequência de 600 `Input` dá posições idênticas nos dois.
- [ ] **Step 2: Run** `npx vitest run src/sim/body.test.ts` → FAIL.
- [ ] **Step 3: Implement** `body.ts` movendo o código de `canStand`, `slideCorner`, `startVault`, `vaultWindow` e a parte de andar de `updatePlayer`; o `Game` passa a chamar essas funções (o reforço de velocidade vira `speedMul = 1.5`).
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS, **com todos os testes antigos de `game.test.ts` e companhia intactos** (é a prova de que nada mudou no modo de 1 jogador).
- [ ] **Step 5: Commit** `git commit -m "Sim: movimento do corpo em funções puras (body.ts), usadas pelo Game"`

### Task 5: Partida multiplayer, previsão e interpolação

**Files:**
- Create: `src/sim/match.ts`, `src/sim/match.test.ts`, `src/net/predict.ts`, `src/net/interp.ts`, `src/net/predict.test.ts`, `src/net/interp.test.ts`

**Interfaces:**
- Consumes: `stepBody`, `windowAhead`, `vaultWindow` (Task 4); `Side` de `sim/side.ts` (Task 3).
- Produces:
  - `const SIM_DT = 1 / 60`
  - `interface MPlayer { id: string; side: Side; body: Body; ack: number; queue: Input[]; last: Input }`
  - `class Match { map: GameMap; players: Map<string, MPlayer>; time: number; constructor(seed: number, members: { id: string; side: Side }[]); push(id: string, seq: number, inputs: Input[]): void; step(): void; remove(id: string): void; snap(): Snap }` — `step` avança 1 `SIM_DT`: cada jogador consome 1 `Input` da fila (se vazia, repete o último com os `*Pressed` falsos), e `interactPressed` diante de janela faz o pulo. `ack` = maior `seq` consumido.
  - `spawnPoints(map: GameMap, n: number, near: { x: number; z: number }): { x: number; z: number }[]` — células livres distintas, sem rampa, mais próximas de `near` pela grade de navegação.
  - Sonhadores nascem em `spawnPoints(map, n, map.spawn)`; pesadelos em `spawnPoints(map, n, map.monsterSpawn)`.
  - `interface Snap { t: number; players: { id: string; side: Side; x: number; y: number; z: number; yaw: number; moving: boolean; running: boolean; sneaking: boolean; vault: Vault | null; ack: number }[] }`
  - `class Predictor { constructor(map: GameMap, body: Body); input(seq: number, i: Input): void /* aplica stepBody já */; reconcile(s: Snap['players'][number]): void /* volta ao estado confirmado e reaplica os Input com seq > ack */; body: Body }`
  - `class Interp { constructor(delay = 0.1); push(s: Snap, at: number): void; sample(now: number): Map<string, { x; y; z; yaw; moving; running; sneaking }> }` — mantém os snaps, amostra em `now - delay` interpolando entre os dois vizinhos; sem vizinho à frente, segura o último (sem extrapolar).
- [ ] **Step 1: Write the failing tests:**
  - `match.test.ts`: 2 sonhadores e 1 pesadelo nascem em células diferentes e livres; `push` de 60 `Input` "frente" e 60 `step` andam ~2,9 m; com a fila vazia o jogador continua com o último movimento; `ack` acompanha o `seq`; `remove` tira o jogador do `snap`; `interactPressed` olhando para uma janela começa o pulo.
  - `predict.test.ts`: com um `Match` de verdade, o cliente prevê 30 passos, o anfitrião processa só os 20 primeiros e manda o `snap`; depois de `reconcile`, o corpo previsto fica igual (±1e-6) ao que o `Match` terá após os 30. Um `snap` velho (ack menor que o já reconciliado) é ignorado.
  - `interp.test.ts`: snaps em t=0 e t=0,05 com x=0 e x=1; `sample(0,125)` (delay 0,1) dá x=0,5; chegadas em rajada (dois snaps no mesmo instante) não fazem a posição voltar; jogador ausente no último snap some do `sample`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Sim/rede: partida multiplayer, previsão do próprio corpo e interpolação dos outros"`

### Task 6: Sessão — anfitrião e cliente ligando sala e partida

**Files:**
- Create: `src/net/session.ts`, `src/net/session.test.ts`, `src/net/clock.ts`, `src/net/clockWorker.ts`

**Interfaces:**
- Consumes: `Transport` (Task 2), `room.ts`/`protocol.ts` (Task 3), `Match`/`Predictor`/`Interp` (Task 5).
- Produces:
  - `class Session` com `static host(t: Transport, code: string, name: string): Session` e `static guest(t: Transport, name: string): Session`; estado observável `room: RoomState | null`, `phase: 'sala' | 'partida' | 'fim'`, `error: string | null`, `onChange(fn)`.
  - Ações: `toggleSide()`, `setReady(on)`, `setSettings(p)` (no anfitrião aplicam direto; no convidado viram mensagens).
  - Na partida: `myId`, `seed`, `localInput(i: Input)` (convidado: guarda com `seq`, aplica no `Predictor`, manda em lotes a cada 2 passos; anfitrião: entra direto no `Match`), `view(now): { me: Body; others: Map<…> }` (anfitrião: tudo do `Match`; convidado: `Predictor` + `Interp`).
  - `advance(dt)`: anfitrião roda `tick` da sala e, na partida, `Match.step()` em passos fixos de `SIM_DT` com acumulador, manda `snap` a cada 3 passos (20/s). Convidado: só acumula para os lotes de `input`.
  - `clock.ts`: `startClock(fn: (dt: number) => void): () => void` — usa um Worker (`clockWorker.ts`, `setInterval` de 1000/60 ms postando mensagens) para o anfitrião não parar em aba de fundo; cai para `setInterval` se o Worker falhar. `dt` medido por `performance.now()`, limitado a 0,25 s.
  - Saídas: convidado caindo → `removeMember`/`Match.remove`; anfitrião caindo → `phase = 'fim'`, `error = 'O anfitrião saiu'`.
- [ ] **Step 1: Write the failing tests** (`session.test.ts`, com `LocalHub` e `advance` chamado à mão):
  - anfitrião + 2 convidados: `room` chega igual nos três; um convidado troca para pesadelo e todos veem; todos prontos → 3 s de `advance` → `phase === 'partida'` nos três com a mesma `seed`;
  - na partida, o convidado anda 1 s para a frente: na visão do anfitrião ele avançou ~2,9 m, e na visão do outro convidado também (com o atraso de interpolação);
  - convidado cai: some da `view` dos outros e a partida segue; anfitrião cai: os convidados ficam com `phase 'fim'` e `error 'O anfitrião saiu'`;
  - `hello` com versão errada recebe o erro e não entra na sala.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Rede: sessão do anfitrião e do convidado (sala, partida, saídas)"`

### Task 7: Telas e cena da sala

**Files:**
- Create: `src/lobby.tsx`, `src/render/lobbyScene.tsx`, `src/render/stand-in.ts` (figura de lugar do sonhador), `src/lobby.css` (ou no `styles.css`)
- Modify: `src/App.tsx` (item MULTIPLAYER e telas novas)

**Interfaces:**
- Consumes: `Session` (Task 6), `createRoom`/`joinRoom` (Task 2), `buildWorld` (mundo), `MonsterView` (o Carniceiro na sala).
- Produces:
  - Menu principal: **MULTIPLAYER** entre NOVO JOGO e EDITOR DE MAPA.
  - Tela MULTIPLAYER: campo **Seu nome** (guardado em `localStorage['carniceiro.nome']`, até 16 caracteres, padrão "Sonhador"), **CRIAR SALA**, campo de código + **ENTRAR**, **VOLTAR**. Erros da entrada aparecem embaixo.
  - Tela da sala: a cena 3D por trás; por cima, o código (`SALA K7Q2`), a lista dos membros com lado e ✔, o ícone de **trocar de lado**, **PRONTO**, as configurações (anfitrião: escolhe; outros: só leem: "Mapa: Dinâmico (médio)", "Chaves: Dinâmico (4)"), a contagem "Começando em 3…" e **SAIR**. Avisos curtos para recusas ("Já há 2 pesadelos").
  - `stand-in.ts`: `standInGeometry(): THREE.BufferGeometry` — cápsula baixa-poli (corpo 1,7 m) para sonhador; cor por posição na fileira.
  - Cena da sala: a escola com `buildWorld` sem teto no pátio; luz baixa com os postes; sonhadores em fileira encostados na parede norte do pátio (zona `yard`), espaçados 1,2 m, olhando para o sul; pesadelos (o `MonsterView` parado) 5 m ao sul, olhando para o norte. Câmera do sonhador: de lado da fileira, enquadrando todos; do pesadelo: atrás do ombro do próprio corpo, de frente para a fileira (esboço aprovado). Nomes e ✔ em sprites sobre cada figura.
- [ ] **Step 1:** Nenhum teste de unidade novo além dos já existentes (a lógica está em `room.ts`/`session.ts`); a conferência é no navegador.
- [ ] **Step 2: Implement** e **Step 3: conferir no navegador** com 3 abas (anfitrião + 2): criar, entrar pelo código, código errado ("Sala não encontrada"), trocar de lado, recusa com o lado cheio, configurações só no anfitrião, PRONTO, contagem, cancelamento da contagem ao desmarcar. Captura de tela da visão do sonhador e do pesadelo.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Multiplayer: telas de entrada e sala no pátio"`

### Task 8: A partida na tela e a conferência

**Files:**
- Create: `src/render/matchScene.tsx`
- Modify: `src/App.tsx`, `src/controls.ts` (só se precisar expor algo; o `read()` atual já serve)

**Interfaces:**
- Consumes: `Session.view`, `Session.localInput`, `startClock`.
- Produces:
  - `MatchScene({ session, controls, onLeave })`: monta o mapa com `buildMap(seed)` e `buildWorld(map, tex)` (sem `furniture: false`; os objetos dinâmicos com o `Dynamic` e um `GameLike` falso como faz o `EditorView.tsx`), câmera em primeira pessoa no corpo previsto (altura dos olhos como no jogo), lanterna como no jogo, figuras dos outros jogadores (cápsula para sonhador, `MonsterView` para pesadelo) com nome acima.
  - A cada quadro: `controls.read()` vira `localInput` em passos de `SIM_DT`; Esc abre a pausa com **SAIR DA PARTIDA**.
  - O laço do anfitrião (`advance`) roda pelo `startClock`, não pelo quadro.
  - Fim: `phase 'fim'` → volta ao menu com a mensagem (`error`).
- [ ] **Step 1: Implement.**
- [ ] **Step 2: Conferir no navegador** (`npm run dev`, 3 abas: anfitrião + 2): os três entram na escola com a mesma semente; cada um anda sem atraso e vê os outros se mexendo suave; pular janela aparece para os outros; o anfitrião em aba de fundo (trocar de aba) e os convidados continuam vendo os outros andarem; um convidado fecha a aba e some; o anfitrião fecha e os outros voltam ao menu com "O anfitrião saiu". NOVO JOGO e o editor continuam funcionando.
- [ ] **Step 3: Run** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 4: Commit** `git commit -m "Multiplayer: partida na tela (previsão, interpolação, saídas)"`, depois a revisão final do ramo, o merge `--no-ff` na `main` e apagar o ramo.
