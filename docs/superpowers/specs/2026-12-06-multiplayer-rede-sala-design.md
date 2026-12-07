# Multiplayer, parte 1: rede e sala — design

Data: 2026-12-06. Projeto 1 de 2 do multiplayer. O projeto 2 (a partida: pesadelo jogável, vidas, renascer, HUD) tem suas
decisões anotadas em `2026-12-06-multiplayer-partida-notas.md` e terá documento próprio.

## Por quê

O Carniceiro vira um jogo assimétrico no estilo de Dead by Daylight: até 4 **sonhadores** (sobreviventes) contra 1 ou 2
**pesadelos** (perseguidores), cada um num navegador. Este projeto entrega o alicerce: os navegadores se acham por um
código de sala, ficam juntos numa sala no pátio da escola, ficam prontos e entram juntos na escola, onde se veem andando.
Tudo que o projeto 2 fizer (golpes, vidas, chaves por jogador) passa por esse caminho.

## Objetivos

- Menu principal ganha **MULTIPLAYER**, com **Criar sala** e **Entrar por código**. NOVO JOGO (1 jogador, Carniceiro na
  IA) continua como está.
- Uma sala fechada de até 6 humanos: 1–2 pesadelos e 1–4 sonhadores.
- A sala é uma cena 3D no pátio da escola: sonhadores lado a lado em fileira; o pesadelo vê a fileira de frente.
- Cada jogador escolhe o lado com um ícone de **trocar de lado**; o único outro botão é **PRONTO**.
- Quem cria a sala escolhe o **tamanho do mapa** (Dinâmico, Pequeno, Médio, Grande) e as **chaves** (Dinâmico ou um
  número exato, mínimo 1).
- Com todos prontos e a sala válida, a partida começa: todos entram na escola e se veem se movendo, com o próprio
  movimento sem atraso.

## Não objetivos (ficam para o projeto 2 ou depois)

- Golpes, investida, teletransporte, vidas, renascer, corpo no chão, espectar, HUD nova, chaves por número de jogadores
  dentro da partida, fim de partida multiplayer.
- Partida rodando no servidor (vem depois; este design deixa o caminho pronto).
- Entrar numa partida já começada, reconectar, matchmaking, lista pública de salas, chat, contas.
- Modelos finais de sonhador e pesadelo (Blockbench, projeto 5). Na sala e na partida, os sonhadores são figuras
  simples de lugar.
- Os mapas pequeno e médio da escola (projeto 3). Até lá, **todos os tamanhos jogam o mapa atual**; a escolha já é
  guardada e enviada.

## Antiobjetivos (falharia mesmo funcionando)

- Movimento do próprio jogador atrasado pela rede (andar "borrachudo").
- Quebrar o modo de 1 jogador ou o editor.
- Código de rede espalhado pela simulação: `sim/` continua puro (sem DOM, sem rede), para rodar no Node depois.
- Depender de serviço de terceiros pago ou que some (o aperto de mão passa pelo servidor do usuário).

## Caminho escolhido e alternativas

| | Como | Troca |
|---|---|---|
| **A (escolhido)** | O navegador de quem cria a sala (anfitrião) roda o `Game`. Os outros mandam `Input` e recebem o estado ~20 vezes/s. Conexão direta WebRTC; o servidor do usuário só repassa o aperto de mão e guarda os códigos. | Se o anfitrião sai, a partida acaba. Algumas redes bloqueiam a conexão direta. |
| B | O servidor do usuário roda o `Game` desde já, tudo por WebSocket. | Servidor com Node ligado o tempo todo; o usuário pediu começar pelo navegador. Fica como a próxima troca. |
| C | Todos rodam a mesma simulação e trocam só comandos (lockstep). | Exige simulação idêntica bit a bit em 5–6 máquinas com IA e física. Descartado. |

A troca A → B fica restrita a uma peça: o **transporte** (interface abaixo). O anfitrião vira "o servidor" e o resto não
muda.

## Como funciona

### Peças

1. **Servidor de sinalização** (`server/sinal.ts`, Node, só `ws` como dependência). Guarda salas por código e repassa as
   mensagens do aperto de mão WebRTC (oferta, resposta, candidatos ICE) entre o anfitrião e quem entra. Não vê o jogo.
   Também roda em desenvolvimento junto do Vite.
2. **Transporte** (`src/net/transport.ts`): interface `{ send(to, msg), onMessage, onPeer, onLeave, close }`. Implementação
   `webrtc.ts` com `RTCPeerConnection` e um `RTCDataChannel` por par (anfitrião ↔ cada jogador, topologia em estrela),
   STUN público. Implementação `local.ts` em memória para testes e para 1 jogador.
3. **Protocolo** (`src/net/protocol.ts`): mensagens tipadas e versionadas (`v` no hello). Sala: `hello`, `roster`,
   `side`, `ready`, `settings`, `start`, `leave`. Partida: `input` (cliente → anfitrião), `snap` (anfitrião → clientes).
4. **Sala** (`src/net/room.ts`, puro): estado da sala e regras. Testável sem rede.
5. **Simulação com vários jogadores:** o movimento do jogador (andar, colidir, deslizar no canto, pular janela) sai do
   `Game` para funções puras em `sim/body.ts`, usadas pelo `Game` (1 jogador, sem mudança de comportamento) e por uma
   partida multiplayer própria, `sim/match.ts` (`Match`), com vários jogadores e `step(dt)` consumindo o `Input` de cada
   um. *(Decisão do plano: neste projeto a partida é só andar; o projeto 2, com interações e IA, decide como `Game` e
   `Match` se juntam.)*
6. **Cena da sala** (`src/render/lobbyScene.tsx`) e **tela** (`src/lobby.tsx`): UI no estilo PS2 do menu.

### A sala

- **Criar sala:** o servidor devolve um código de 4 caracteres (sem 0/O, 1/I). Quem cria é o anfitrião e entra como
  sonhador. Nome do jogador: digitado na tela de multiplayer, guardado no navegador.
- **Entrar por código:** se a sala existe, não começou e não está cheia (6), o jogador entra como sonhador; se já há 4
  sonhadores, entra como pesadelo.
- **Trocar de lado:** recusado se o outro lado já está cheio (4 sonhadores ou 2 pesadelos).
- **PRONTO:** cada um marca e desmarca. Trocar de lado ou mudar as configurações desmarca todos.
- **Começar:** automático, depois de 3 s de contagem visível, quando todos estão prontos e a sala é válida: 1–2 pesadelos
  e 1–4 sonhadores. Qualquer mudança cancela a contagem.
- **Configurações** (só o anfitrião muda; todos veem):
  - Tamanho: **Dinâmico** (1 sonhador → pequeno, 2–3 → médio, 4 → grande), Pequeno, Médio, Grande.
  - Chaves: **Dinâmico** (sonhadores + 2) ou número exato, mínimo 1, máximo 12. Proposta: máximo 12 porque o mapa
    precisa de gavetas de sobra.
  - Ao criar, as duas começam em Dinâmico.
- **Saídas:** se o anfitrião sai, a sala acaba e todos voltam ao menu com o aviso "O anfitrião saiu". Se outro sai, a vaga
  libera.

### A cena da sala

- O pátio da escola, construído com `buildWorld` (as mesmas texturas do jogo), à noite, com os postes acesos.
- Sonhadores em fileira lado a lado, encostados numa parede do pátio, com nome em cima e ✔ quando prontos. Vagas
  livres aparecem apagadas.
- Cada sonhador vê a fileira de lado (como o esboço aprovado). O pesadelo vê a fileira de frente, com o próprio corpo em
  primeiro plano (o modelo atual do Carniceiro).
- Com 2 pesadelos, os dois ficam lado a lado de frente para a fileira; cada um vê a cena de trás do próprio ombro.
- Esboço aprovado: `.superpowers/brainstorm/…/sala-e-hud.html` (visão do sonhador e do pesadelo).

### A partida neste projeto

- **Mapa:** sempre a escola embutida, com a semente sorteada pelo anfitrião. O `start` leva só a semente e as
  configurações. Mapas do editor no multiplayer ficam para depois. *(Decisão minha: mandar um mapa do editor para todos
  exige validação e uma mensagem grande, e não faz falta nesta etapa.)*
- **Início:** os sonhadores começam perto do ponto de início do mapa, cada um numa célula livre diferente, escolhida em
  código a partir da grade de navegação, sem marcadores novos no formato do mapa. Os pesadelos começam no ponto do
  Carniceiro. *(Decisão minha: assim o editor fica intacto. Renascer longe do pesadelo é assunto do projeto 2.)*
- **Só andar:** nesta etapa os jogadores andam, correm, se agacham, pulam janelas e olham em volta, e nada mais. Gavetas,
  armários, barricadas, saída, espingarda, kit e testes de habilidade ficam desligados no multiplayer. *(Decisão minha:
  inventário por jogador e mudanças no mundo compartilhado vêm no projeto 2, junto com as regras de morte.)*
- **Sem IA nesta etapa:** o Carniceiro da IA não existe numa partida multiplayer, e os Retorcidos e a Mão ficam
  desligados até o projeto 2, que decide quem eles caçam e o que acontece quando ferem um jogador. Ninguém morre nem
  escapa no projeto 1. *(Decisão minha: ligar a IA agora obrigaria a decidir dano e fim de partida duas vezes.)*
- O anfitrião roda o `Game` com a lista de todos os jogadores. O modo de 1 jogador continua idêntico: um jogador, IA
  ligada.
- **Rede:** cada cliente manda o seu `Input` com número de sequência a cada quadro de simulação (60/s, agrupado em ~30
  pacotes/s). O anfitrião manda `snap` 20 vezes/s com posições, rumos e estados de todos, mais os números de sequência
  já processados.
- **Sem atraso no próprio movimento:** o cliente move o próprio jogador na hora com a mesma função da simulação
  (predição) e, ao receber o `snap`, corrige a partir do estado confirmado, refazendo os `Input` ainda não confirmados.
- Os outros jogadores aparecem ~100 ms atrás, interpolados entre dois `snap`.
- Para a partida acabar neste projeto: qualquer jogador pode sair pelo menu de pausa; o anfitrião saindo encerra para
  todos.

## Restrições

- Stack atual: React 18, TypeScript, three 0.169, @react-three/fiber, Vitest, Vite. Nada de biblioteca de rede no cliente
  (WebRTC nativo). No servidor, só `ws`.
- `sim/` não importa nada de `net/` nem de `render/`.
- **Por enquanto tudo roda local** (decisão do usuário). A sinalização entra como plugin do servidor de desenvolvimento
  do Vite, na mesma porta, no caminho `/sinal`: um `npm run dev` só, e o cliente acha a sinalização na própria origem da
  página. Para testar, várias abas ou janelas no mesmo computador; com `vite --host`, outros computadores da mesma rede
  local também entram. O mesmo código fica executável à parte (`server/sinal.ts`) para a publicação no servidor do
  usuário, que vem depois e usará `wss://` atrás do HTTPS. *(Decisão minha: plugin em vez de segundo processo.)*
- Mensagens em JSON por enquanto; o tamanho do `snap` com 6 jogadores e a IA cabe sem compactação.

## Deixado para quem constrói

- Nomes de arquivos e funções, além dos citados.
- O formato exato das mensagens, dentro das listas acima.
- A posição exata da fileira no pátio e da câmera, seguindo o esboço.
- Figuras de lugar dos sonhadores (caixas, cápsulas), desde que diferentes do Carniceiro.
