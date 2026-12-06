# Texturas em pixel art — design

Parte 1 da reformulação visual de O Carniceiro. Ordem combinada da reformulação: **texturas** → base do multiplayer → editor e mapas (3 tamanhos) → armas corpo a corpo → objetos e inimigos do Blockbench. Este documento cobre só as texturas.

## Por quê

As texturas de hoje são "feias": parecem simples e borradas. A causa:
- elas são desenhadas por código num canvas de 512 px, feitas quase só de manchas em degradê;
- o jogo as suaviza ao esticar (filtro linear).

O desgaste também está assado em toda textura, então a sujeira do piso se repete em padrão bem visível a cada ladrilho.

O jogo novo segue a estética low-poly do Blockbench: pixel art nítida que ainda parece um lugar real e gasto.

**Sucesso:** de perto, cada pixel é nítido e intencional (tijolos, rejuntes, veios de madeira legíveis). De longe, um corredor não mostra um padrão repetido. Cada rachadura ou mancha aparece num lugar específico, como uma marca da história do lugar.

## Objetivos

- Texturas-base **limpas** de 64 × 64 px em pixel art, mostradas sem suavização.
- Cada material de superfície tem **2 ou 3 variações sutis** para quebrar a repetição.
- O desgaste é feito de **adesivos** (rachaduras, mofo, infiltração, manchas, sangue), PNGs com transparência colados por cima das paredes e do chão. São espalhados pelo mapa por sorteio fixo e também colocados à mão no editor.
- As texturas são **arquivos PNG** que o usuário abre e retoca no Blockbench. Os PNGs são os originais.
- Um script gera uma vez o ponto de partida.

## Fora do escopo

- Não entram modelos, objetos novos, o Carniceiro, os inimigos nem a escopeta. Isso vem na parte do Blockbench, mas os objetos de hoje passam a usar as texturas-base novas de madeira, metal e tecido de graça.
- Fumaça, névoa e o filtro PS2 continuam como estão: são efeitos, não superfícies.
- Não entra mudança de iluminação.

## O que não pode acontecer

- Voltar a ficar borrado de perto.
- Cintilar e "chuviscar" de longe. A pixel art sem suavização pisca quando é reduzida na tela; mipmaps resolvem.
- Um adesivo flutuando fora da parede ou atravessando um canto.
- Um retoque do usuário ser apagado por uma nova rodada do gerador.

## Abordagens consideradas

1. **Base limpa + adesivos.** O desgaste fica só onde faz sentido, mas a base repetida ainda forma padrão num corredor longo.
2. **Só variações por célula.** É simples, mas o desgaste fica preso à grade e se repete em blocos.
3. **Os dois (escolhida pelo usuário).** Variações sutis só quebram a repetição; o desgaste forte vem dos adesivos.

Também foi escolhido quem desenha: o Claude gera PNGs em pixel art (por código, uma vez) e o usuário retoca o que quiser. As alternativas recusadas eram: o usuário pintar tudo, ou usar um pacote de texturas CC0.

## Decisões

**Formato e densidade**
- As texturas de superfície têm 64 × 64 px e cobrem **2 × 2 m**: 32 px por metro em todas as superfícies, densidade única como no Blockbench.
- Os adesivos têm 32, 64 ou 128 px na mesma densidade (um adesivo de 64 px cobre 2 m).
- Mesma paleta para todos os arquivos. Paleta fechada, de uns 48 tons, dessaturada e puxando para o verde-oliva e o marrom, que é a cara atual do jogo. Ela fica escrita num arquivo do projeto e o gerador só usa cores dela.

**Filtro**
- Ampliação sem suavizar (`NearestFilter`).
- Redução com mipmaps (`NearestMipmapLinearFilter`), para não cintilar.
- A anisotropia continua.

**Onde ficam os arquivos**
- `src/assets/textures/<id>.png`, importados pelo Vite com `import.meta.glob`. Entram no build e a lista de arquivos é verificável em teste.
- Um arquivo `src/render/textureSet.ts` descreve cada textura: id, tipo (superfície, material ou adesivo), variações e onde o adesivo pode ir.

**Carregamento**
- As imagens carregam antes da partida e do editor abrirem. O editor já tem a tela "CARREGANDO…"; o jogo ganha uma tela igual, curta.
- `makeTextures()` passa a devolver as texturas a partir das imagens carregadas, mantendo a mesma interface `Textures`, para o resto do código mudar pouco.
- Fumaça, névoa e vidro continuam gerados por código.

**Lista de superfícies.** Cada uma tem a variação `a` (principal) e mais `b` e `c`, sutis.
- Paredes:
  - reboco pintado (neutro, para tingir com as cores das tintas)
  - barrado pintado
  - azulejo
  - tijolo
  - concreto
  - lambri de madeira
  - chapa de metal
- Pisos:
  - ladrilho xadrez
  - granilite
  - taco de madeira
  - cimento queimado
  - linóleo
  - carpete
  - grade metálica
  - terra do pátio
  - grama rala
- Teto: placa de forro.
- Materiais dos objetos de hoje:
  - madeira de móvel
  - metal pintado (armários)
  - tecido
  - cortiça
  - papel

**Meia-parede.** Hoje a meia-parede verde é uma textura só, que cobre a altura inteira. Com ladrilhos de 2 m, o acabamento de parede passa a ter até duas partes:
- um **barrado** do chão até 1,2 m;
- uma **parte de cima**, com um filete na divisa.

Os acabamentos do editor (`finishes.ts`) ganham `lower?` e `upper`. Os acabamentos atuais são remapeados para as texturas novas, e os mapas salvos continuam abrindo.

**Variações.** O sorteio é feito **por bloco de 2 × 2 m**, o tamanho de uma textura inteira, e não por célula de 1 m. Assim um tijolo ou um ladrilho nunca é cortado ao meio por outra variação, e o desenho de `b` e `c` fica livre. Cada bloco sorteia a partir da posição e da semente do mapa: cerca de 80% `a`, 12% `b` e 8% `c`. As variações são sutis, por exemplo um tijolo mais escuro ou um ladrilho trincado. O editor e o jogo mostram a mesma coisa. *(Decisão do Claude, levantada pela revisão.)*

**Semente visual.** Cada mapa ganha uma semente própria e fixa, `visualSeed`:
- é criada quando o mapa nasce e é salva junto com ele;
- os mapas salvos antes recebem uma semente tirada do id;
- a escola embutida tem uma semente constante.

Ela não é a semente da partida, que sorteia as chaves. Todo sorteio visual (variações e adesivos automáticos) usa um hash da semente com a posição da célula, nunca uma sequência. Assim, editar uma parede não embaralha o resto do mapa. No multiplayer, cada jogador calcula o mesmo visual a partir do mapa, sem o servidor mandar nada. O formato salvo vai para `v: 2` (semente, densidade de desgaste e adesivos manuais), e os mapas `v: 1` são migrados ao abrir. *(Decisão do Claude.)*

**Tinta.** O tingimento continua só no que é **pintado**: o reboco e o barrado. A parte de cima e o barrado podem ter tintas diferentes, por exemplo verde embaixo e bege em cima. Todos os outros acabamentos (tijolo, azulejo, madeira, metal, pisos) têm a cor desenhada na própria textura, sem tinta. As tintas são escolhidas entre cores da paleta. A regra "só cores da paleta" vale para os PNGs; o resultado na tela, depois de luz e tinta, naturalmente sai dela. Os 8 + 8 acabamentos de hoje são remapeados assim: "Tijolo" usa a textura de tijolo, "Linóleo verde" usa a de linóleo, e assim por diante. *(Decisão do Claude.)*

**Adesivos de desgaste.** Uns 16 no começo:
- rachaduras de parede, 3 tamanhos;
- infiltração descendo do teto, 2;
- mofo junto ao chão, 2;
- manchas de chão, 3;
- sangue: respingo, poça e arrasto;
- marcas de arrasto;
- papel colado ou rasgado na parede.

Cada adesivo declara onde pode ir: parede, chão ou teto, e em que altura da parede (topo, meio ou rodapé).

**Como os adesivos aparecem**
- **Automático.** O mapa espalha adesivos com sorteio fixo, seguindo as regras de cada um: infiltração perto do teto, mofo no rodapé, manchas onde se anda (corredores e portas). A densidade é por mapa, nas opções do editor: `nenhum`, `pouco` (padrão) ou `muito`. O giro (0/90/180/270°), o espelho e o tamanho (entre 75% e 125%) variam, sempre em múltiplos de pixel para não quebrar a nitidez.
- **À mão.** A aba Decoração do editor ganha o grupo "Desgaste". Você clica numa face de parede ou numa célula de chão para colar o adesivo, e o inspetor gira, espelha e apaga. No mapa, o adesivo fica guardado como `{ andar, x, z, face: chão | teto | n | s | l | o, id, giro, espelho, escala, altura }`.
- Os adesivos colocados à mão **somam** com os automáticos. Uma célula com adesivo manual não recebe automático.
- O sangue que hoje é espalhado em `world.ts` passa a ser feito com esses adesivos.

**Nunca atravessar canto.** Uma célula tem 1 m, então a face de parede de uma célula também tem 1 m de largura. Um adesivo de parede pode ocupar uma **sequência reta e contínua de faces de parede** (a mesma parede, sem porta, janela ou canto no meio), e um de chão um grupo de células de chão. O adesivo fica guardado pela célula do canto inicial, com a largura em células calculada pelo tamanho. O que não cabe não é colocado. Os adesivos de parede têm no máximo 64 px (2 m) de largura, e os maiores (128 px) são só de chão. *(Decisão do Claude.)*

**Gerador**
- `scripts/gen-textures.mjs`, em Node, desenha cada textura pixel a pixel com a paleta e uma semente fixa, e grava o PNG.
- Ele **só cria arquivos que ainda não existem**. Para refazer um arquivo é preciso pedir pelo nome com `--force <id>`.
- O script não roda no build. Os PNGs entram no git.

## O que fica para quem constrói

- O desenho exato de cada textura dentro da paleta, a quantidade de tons e a biblioteca de PNG do gerador. Precisa ser leve; se der, sem dependência nova.
- A forma interna de montar a malha dos adesivos (quads com deslocamento de profundidade, como o sangue de hoje).
- A tela de vitrine para conferir as texturas lado a lado. Já existem `vitrine*.tsx` no projeto.
