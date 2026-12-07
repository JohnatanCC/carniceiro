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

## Ainda em aberto

- Quando a partida acaba para cada lado (todos os sonhadores saem? basta um? o pesadelo vence quando todos estão fora?).
- O que acontece se o Carniceiro se teletransportar para um armário com um sonhador escondido.
- A HUD do pesadelo.
