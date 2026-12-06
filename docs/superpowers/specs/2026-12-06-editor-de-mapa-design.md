# Editor de mapa — design

Conceitos aprovados: https://claude.ai/artifact/Q9CW9WaiX8PHqdjqkDtbUd (4 telas).

## Por quê
O autor quer refazer o layout da escola à mão, não só decorar. Por isso o editor cria mapas novos
(vazio, só as paredes da escola, ou cópia completa) e o jogo passa a rodar qualquer mapa salvo.

## Decisões
- **O mapa continua sendo a grade do jogo**: 2 andares de 64 × 64 células de 1 m (`LayoutDef`).
  Paredes ocupam células (`#`). Paredes finas do conceito ficariam para uma reescrita do motor.
- **Cômodos são detectados sozinhos** (flood fill parando em parede, porta `D` e janela `W`), como no
  The Sims. O autor dá nome e tipo no inspetor; o metadado fica preso a uma célula âncora.
  `ZoneDef.cells` (opcional) diz as células exatas da zona; sem ele vale o retângulo (escola atual).
- **Acabamentos por célula**: `LayoutDef.paint` (um caractere por célula, por andar). Em célula sólida é
  o acabamento da parede; em chão, o do piso. Lista em `src/sim/finishes.ts` (textura base + tom).
- **Jogo genérico**: `buildMap(seed, def)`, `Game(seed, { layout })`; saída virada para qualquer lado;
  mapa sem pátio; loot sorteado em qualquer mapa com 3+ gavetas/armários alcançáveis.
- **`parseLayout(def, problems)`**: com a lista, não lança erro — anota o problema e pula o objeto.
  O editor usa isso para desenhar mapas incompletos e para a checagem do TESTAR.
- **Vista**: three.js isométrica (câmera ortográfica, gira 90°), mesma geometria de móveis do jogo,
  luz chapada; paredes "altas / cortadas / baixas" por plano de corte.
- **Abas (9)**: Paredes, Pisos, Estrutura, Aberturas, Mobília, Interativos, Luzes, Decoração, Jogo.
- **Tamanho**: Pequeno 32×32, Médio 48×48, Grande 64×64 (limite do motor); 1 ou 2 andares.
- **Salvar** no `localStorage`. Menu: EDITOR DE MAPA; NOVO JOGO escolhe o mapa; TESTAR roda o mapa
  e a pausa volta ao editor.

## Fora desta versão
Paredes finas, rotação livre de móveis (o jogo vira cada móvel pela parede), 3º andar, altura de parede
e grade variáveis, texturas diferentes nas duas faces da parede.
