# Multiplayer 2.2 — o poder do Carniceiro e esconder-se em armários

Data: 2026-12-07. Base: `2026-12-06-multiplayer-partida-notas.md` (regras do usuário) e o núcleo da partida (2.1, já no
`main`). O usuário pediu "faça o recomendado": o que as notas não decidem está marcado **(escolha minha)**.

## Por quê

O Carniceiro jogável hoje só anda, golpeia e quebra barricadas. O que o torna ele é o poder dos armários (inspirado na
Draga): mirar armários através das paredes, sumir e surgir dentro de um deles. Do outro lado, o sonhador ganha um
esconderijo com risco: o armário protege, mas expõe quem fica demais, e o pesadelo pode cair exatamente ali.

## Metas

- Pesadelo: visão de armários (botão direito), teleporte (clique) com transição de 1,5 s, espera dentro do armário,
  troca de armário lá de dentro, saída com Espaço, recarga de 12 s ao sair, 6 s indetectável ao sair.
- Sonhador: entra e sai de armários com E; escondido há mais de 10 s fica **exposto** (aviso para ele, destaque na
  visão de armários do pesadelo).
- Teleporte para armário ocupado por sonhador: animação exclusiva (arremessado para fora, vários golpes), morte que
  custa uma chance.
- Raio de terror mudo com o pesadelo no armário, no teleporte e nos 6 s depois de sair.
- HUD do pesadelo com a barra TELEPORTE e as dicas do poder; HUD do sonhador com "Escondido" e "EXPOSTO".

## Fora (não-metas)

- IAs na partida (2.3). Modelo novo do Carniceiro (Blockbench, depois).
- Nada muda no modo de 1 jogador.

## Abordagens

1. **Crescer o `Match` com estados novos** (escolhida): o poder e o esconderijo são estados de `PesState`/`SonState`
   na mesma simulação de passo fixo; a escolha do armário mirado vem do cliente no input (ele tem a câmera com a
   inclinação), o anfitrião valida. Mesmo caminho do núcleo, testável sem tela.
2. Teleporte calculado no cliente e só avisado ao anfitrião: mais simples, mas o anfitrião deixaria de mandar — rompe
   o modelo de autoridade da rede.
3. Reaproveitar o `Monster` do modo de 1 jogador (estados `toLocker/inLocker/exitLocker`): ele é uma IA com caminhos
   e decisões próprias; adaptar a um humano custaria mais que escrever os estados de novo.

## Regras (decididas nas notas, com os números propostos nelas)

- Segurar o botão direito: visão de armários. Clique mirando um armário: teleporte com transição de 1,5 s.
- Dentro do armário: espera o quanto quiser, gira a câmera, pode mirar outro armário e teleportar de novo; sai com
  Espaço pela regra de saída atual (0,5 s; armário trancado: +2,5 s e a tranca quebra).
- Recarga de 12 s começa ao sair do armário. Indetectável por 6 s depois de sair.
- Escondido > 10 s: exposto; o sonhador ouve o aviso; na visão de armários o armário dele aparece vermelho com uma
  silhueta clara dentro.
- Teleporte para o armário de um sonhador: arremessado para fora, golpeado várias vezes, morre e perde uma chance
  (morte definitiva se não tiver mais chances ou depois dos espinhos).

## Escolhas minhas

- **Qualquer sonhador dentro** do armário de destino é pego, exposto ou não; a exposição só revela.
- **Sonhador que tenta entrar no armário onde o pesadelo está** é pego do mesmo jeito (como no modo de 1 jogador).
- **Pesadelo abre armário de perto:** E num armário à frente (1 s parado); se houver sonhador, a mesma animação.
- **Trancas voltam:** 12 trancas nas gavetas (como no modo de 1 jogador). Sonhador com tranca segura E num armário
  vazio por 1,5 s. Armário trancado: ninguém se esconde nele; o pesadelo pode teleportar para ele, mas sair demora
  +2,5 s e quebra a tranca. Na visão de armários ele aparece cinza.
- **Entrar e sair do armário (sonhador):** 0,6 s cada, parado. Escondido: não deixa rastros, não pode ser golpeado,
  não aparece para ninguém.
- **Animação exclusiva:** 2,4 s, os dois parados; 3 golpes (0,6 s, 1,2 s, 1,8 s) e a morte no fim. O pesadelo termina
  fora do armário, com a pausa de acerto e a recarga começando.
- **Transição do teleporte:** quem teleporta some na hora (rosnado no lugar de onde saiu); o armário de destino treme
  quando ele chega; a névoa aparece depois de 5 s lá dentro (regra do modo de 1 jogador). A tela dele escurece e
  clareia.
- **Mira:** o cliente escolhe o armário mais perto do centro da tela (até ~8°, qualquer andar, qualquer distância) e
  manda o id no input (`aim`, −1 sem mirar); o anfitrião aceita se o armário existe e o poder está pronto.
- **Botão direito** vira o campo `aim` do input; para o pesadelo o campo `heal` (Q/botão direito) não faz nada.
- **Corpo dentro do armário:** fica na célula da frente, parado; a câmera vai para dentro do armário olhando para fora;
  para o sonhador escondido, frestas escuras na tela.

## O que fica para quem constrói

Formas e cores exatas do destaque dos armários, das frestas e da animação; ajustes de som.
