# Multiplayer, parte 2: a partida — decisões já tomadas

Data: 2026-12-06. Notas para o documento do projeto 2. Nada aqui é feito no projeto 1 (rede e sala).

## Papéis

- **Pesadelos:** perseguidores, 1 ou 2 por partida, jogados por humanos. Hoje só existe o Carniceiro; outros virão.
- **Sonhadores:** sobreviventes, 1 a 4 por partida.
- Os Retorcidos e a Mão continuam na escola, controlados pela IA, não jogáveis.
- O modo de 1 jogador (NOVO JOGO, Carniceiro na IA) continua.

## Objetivo dos sonhadores

- Juntar as chaves nas gavetas e abrir a saída, como hoje.
- Chaves: sonhadores + 2 no modo Dinâmico (1 → 3, 2 → 4, 3 → 5, 4 → 6), ou o número exato escolhido na sala (mínimo 1).

## Vida e morte do sonhador

- 4 barras de saúde. Cada golpe do pesadelo tira 1. A 4ª mata.
- 3 chances de renascer. Na 4ª morte, ele fica só assistindo até a partida acabar.
- Morto: o corpo fica no chão, e ele assiste os outros sonhadores por 30 s, depois renasce longe do pesadelo.
- Um colega que interage com o corpo acelera a contagem, e o morto renasce ali mesmo.
- A aura do corpo aparece no mapa para os colegas.

## O Carniceiro jogável (inspirado na Draga do Dead by Daylight; visual próprio depois, no Blockbench)

- Controles iguais aos do Dead by Daylight.
- **Botão esquerdo:** clique é golpe de perto. Segurar é investida e golpe.
  - Proposta: alcance ~1,8 m; investida 1,5× por até ~0,6 s (~5 m); pausa de 2,7 s depois de acertar e 1,5 s depois de
    errar (bater na parede conta como erro). Ajustar jogando.
- **Botão direito segurado:** a tela escurece e os armários aparecem em amarelo através das paredes. O da mira fica
  destacado.
- **Esquerdo, mirando um armário:** teletransporta para ele numa transição (~1,5 s, proposta).
- **Dentro do armário:**
  - ele espera o quanto quiser;
  - gira a câmera e pode mirar outro armário;
  - sai com Espaço, pela regra de saída atual do Carniceiro.
- **Recarga:** começa ao sair do armário (proposta ~12 s).

## HUD do sonhador (opção A aprovada)

- A equipe fica empilhada no canto superior esquerdo. Cada sonhador mostra:
  - um ícone;
  - 4 barras de saúde;
  - bolinhas das chances de renascer.
- Morto: "X" no ícone e a contagem para renascer. Fora (sem chances): o ícone fica apagado.
- Chaves no topo, ao centro: "CHAVES 2 / 6", com uma barrinha por chave.
- Esboço: `.superpowers/brainstorm/…/sala-e-hud.html`, opção A.

## Fim da partida (decidido)

- Cada sonhador carrega as próprias chaves.
- Duas saídas. A chave posta numa porta conta para as duas (o pesadelo não consegue guardar a única porta).
- Quando a última chave necessária entra, as duas portas abrem e começa uma contagem de 3 min para todos saírem.
- Acabou o tempo: as portas fecham com espinhos e o pesadelo passa a ver a aura de quem ficou o tempo todo. Ele pode
  eliminar ali mesmo, mesmo que o sonhador ainda tenha chances de renascer.
- Sonhador que morre de vez: as chaves dele caem no chão e a aura delas fica destacada no mapa.

## Esconder-se em armários (decidido; novo — hoje o jogador só tranca armários)

- O sonhador pode entrar num armário e se esconder.
- Escondido há mais de 10 s: quando o pesadelo segura o botão direito (seleção de armários), aquele armário aparece
  com um efeito marcante (silhueta clara dentro do armário vermelho). O sonhador ouve um aviso de que está exposto.
- Se o pesadelo se teletransporta para esse armário: animação exclusiva. O sonhador é arremessado para fora, o
  pesadelo surge e o golpeia várias vezes com as mãos. O sonhador morre ali, seja qual for a vida, e perde uma chance.

## Raio de terror (som)

- Arquivo `public/audio/terror.ogg` (~2:08), tocado em trechos em laço (`loopStart`/`loopEnd`, como `audio.ts` já faz),
  sem recortar o arquivo:
  - 0:00–0:29 → pesadelo a até 32 m (distante);
  - 0:29–0:59 → até 16 m (perto);
  - 0:59–1:28 → até 8 m (muito perto);
  - 1:28–fim → perseguição.
- Só o sonhador ouve; troca de faixa com fade curto.

## Pesadelo: furtividade e velocidade (decidido, 2026-12-07)

- Velocidade fixa: a mesma andando ou perseguindo (núcleo).
- Sem sons de passos do pesadelo (núcleo).
- Dentro de um armário o raio de terror não toca (2.2).
- Ao sair de um armário fica 6 s indetectável, sem raio de terror (2.2).

## HUD do pesadelo (decidida)

- Canto inferior esquerdo: os sonhadores, cada um com vida (4 barras), chances, contagem se morto, "fugiu" ou "fora".
  Só o estado; onde estão, não.
- Embaixo ao centro: a barra de recarga do poder (TELEPORTE) e dicas só do poder, conforme o momento:
  "[botão direito] armários", "[clique] teleportar", "[ESPAÇO] sair do armário". Ataque e investida não aparecem.
- Topo: as chaves (como para os sonhadores) e, com a saída aberta, a contagem de 3 min.
- Visão de armários: o resto da tela escurece. Depois dos espinhos: aura dos sonhadores restantes através das paredes.

## Ainda em aberto

- Nada de regra. Falta decidir como construir e em que ordem.
