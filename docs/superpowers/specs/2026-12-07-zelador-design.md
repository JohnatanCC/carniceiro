# O Zelador: novo pesadelo

## O que é e por quê

Um segundo pesadelo, jogável no multiplayer e escolhível no modo offline. A inspiração é o arquétipo do carrasco
enorme que arrasta uma espada gigante; o personagem em si é próprio do jogo: um zelador da escola.

## Aparência

- Corpo alto e largo, mais pesado que o Carniceiro; anda ereto, devagar.
- Macacão de faxineiro rasgado e manchado, com crachá e cinto de chaves.
- Cabeça coberta por um pano velho amarrado no pescoço; no lugar dos olhos, duas manchas de sangue no pano.
- Espada enorme e enferrujada na mão direita, arrastada atrás dele.
- Modelo do Blockbench `src/assets/modelos/zelador.bbmodel`, gerado por script para ajustar à mão; vitrine em `?vitrine=zelador`.

## Regras (multiplayer, jogador no controle)

| Coisa | Valor |
|---|---|
| Velocidade | 1,08 × a corrida do sonhador (o Carniceiro tem 1,15) |
| Espada no chão (segurar o botão do poder) | 0,92 × a corrida; sensibilidade do mouse × 0,45 |
| Ataque normal | o mesmo golpe e investida do Carniceiro |
| Armários | abre e captura quem está escondido, como o Carniceiro; não se teleporta |

**Rastro de arame.** Com a espada no chão, cada quadrado por onde ele passa ganha arame. Dura 45 s; no máximo
60 quadrados (os mais antigos somem). Sonhador que encosta sem estar agachado (igual ao vidro): faz barulho, o
pesadelo recebe o alerta, e o sonhador fica 50% mais lento por 0,6 s. Cada sonhador só dispara de novo depois de 1 s.

**Rajada farpada.** Com a espada no chão, o botão de ataque gasta uma carga: arames vermelhos avançam em linha reta
para onde ele olha, um quadrado (1 m) a cada 0,12 s, até 20 m ou até a primeira parede, numa faixa de 2,5 m de largura (ajustes pedidos depois: antes 0,2 s, 14 m e 1 m de largura). A parede some quando o Zelador que a fez chega perto. No fim do trajeto nasce uma
parede de arame de 5 m de largura, do chão ao teto, atravessada ao trajeto (cortada pelas paredes da escola).

- 2 cargas; 4 s entre uma rajada e outra; cada carga recarrega em 8 s, uma por vez.
- Sem carga, o botão não faz nada (som seco).

Ajustes meus, por faltarem no pedido:

- Sonhador em cima de um quadrado quando o arame vermelho brota perde 1 barra e fica lento (como no poder de referência).
- Os quadrados da rajada viram rastro comum depois (mesmos 45 s).
- A parede dura 8 s e bloqueia a passagem de todos, inclusive dele; tiros atravessam.

## Som

- Não tem som de passos: tem uma respiração pesada, posicional, que os sonhadores ouvem de perto.
- Raio de terror próprio em quatro trechos (longe, se aproximando, muito perto, perseguição), no mesmo esquema do atual.
- **Os dois arquivos enviados (`Executioner_Breathing.ogg` e `TerrorRadius_Executioner.ogg`) não entram no jogo:**
  são áudio de outro jogo. A respiração e a música são feitas aqui, sintetizadas em `src/sfx.ts`, como os sons do Retorcido.
- Pelo mesmo motivo os nomes são próprios: "O Zelador", "Rastro de arame", "Rajada farpada".

## Modo offline

No menu, um item `PESADELO: CARNICEIRO / ZELADOR` escolhe quem caça em NOVO JOGO. O Zelador offline é controlado
pelo jogo: patrulha e persegue como o Carniceiro (sem armários), arrasta a espada ao perseguir, deixando rastro, e
solta a rajada quando vê o jogador em linha reta entre 4 e 14 m.

## Abordagens

1. **Um tipo de pesadelo por jogador (escolhida).** `PesState` ganha `kind`; as regras de cada tipo ficam em funções
   separadas no `Match`. O Carniceiro não muda. Arames e parede entram no estado do mundo, que já vai para os convidados.
2. Uma classe por pesadelo, com interface comum. Mais limpo, mas exige reescrever o Carniceiro que já funciona.
3. Só offline primeiro. Mais rápido, mas o pedido descreve mouse e botão, ou seja, o jogador no controle.

## Ordem

1. Multiplayer: escolha do pesadelo na sala, regras, modelo, animação, HUD das cargas, sons.
2. Offline: item no menu e o Zelador controlado pelo jogo.

## Fora do escopo

Novas armas ou itens para os sonhadores; mudanças no Carniceiro, no Retorcido e em A Mão.
