# Barricadas, armários e móveis — novo visual (Design)

## Intenção e porquê

Com a escola nova e o Carniceiro novo prontos, o que ainda denuncia o jogo como protótipo são os objetos: tudo é caixa. A barricada é uma tábua em pé que vira outra deitada sem animação. O armário do Carniceiro é um bloco liso que só treme. Gavetas, carteiras, mesas, estantes, camas e piano são montados com caixas simples.

O usuário reclamou que as barricadas pareciam "inúteis" e que faltava polimento. A posição delas foi resolvida na fase do mapa. Esta fase cuida de três coisas:
- **Leitura:** dá para ver o que cada objeto é e em que estado está (barricada em pé, derrubada, quebrada; armário trancado; gaveta já procurada).
- **Peso nas ações:** derrubar a barricada, o Carniceiro estourando a porta e a gaveta abrindo na busca precisam ter impacto.
- **Escola abandonada:** os móveis precisam ter cara de escola abandonada.

Escolha do usuário: **tudo por código**, como o Carniceiro.

## Objetivos

1. **Barricada** (estrado de tábuas irregulares, travessas e pregos, encostado em pé):
   - **Derrubar:** tomba e bate no chão em ~0,25 s, levantando poeira.
   - **Quebrando:** durante o estado `breaking` do Carniceiro, cada golpe faz a barricada tremer e soltar lascas.
   - **Quebrada:** no `palletBreak`, as tábuas voam em pedaços e ficam como entulho no chão.
2. **Armário do Carniceiro** (armário de escola de metal, com porta em dobradiça, frestas de ventilação, puxador, plaquinha de número e amassados):
   - **Entrada (`lockerShake`):** a porta chacoalha.
   - **Tranca colocada:** cadeado de verdade na argola.
   - **Luta contra a tranca (`lockStruggle`):** a porta estufa e bate durante a luta.
   - **Saída (`lockerBurst`):** a porta estoura, abre e volta balançando até parar.
   - **Névoa:** sai pelas frestas, no lugar das nuvens de hoje.
3. **Gavetas e armários de busca:**
   - Durante a busca, a gaveta desliza para fora ou as portas do armário abrem, acompanhando a barra de progresso.
   - Busca cancelada: volta devagar.
   - Busca concluída: fica entreaberta para sempre, como sinal de "já procurei aqui".
4. **Móveis** (por código, no estilo da escola):
   - carteira com cadeira e pés de metal
   - mesa de professor
   - estante com livros
   - cama de enfermaria com estrutura de metal
   - piano com teclas
   - banco
   - pilastra com rodapé
   - algumas variações tombadas ou desarrumadas (cadeira caída, livros no chão)
5. **Vitrine `?vitrine=objetos`:** uma barricada, um armário e uma gaveta, com botões para cada animação e evento.

## Fora do escopo

- Qualquer mudança na IA, nas regras, nos tempos ou nas posições do mapa. O visual só lê o estado e os eventos.
- Pós-processamento, sangue novo, menu de opções e áudio (fase de polimento).
- Portas das salas, janelas e entulho (`rubble`), que continuam como estão.

## Anti-objetivos

- **A barricada derrubada não pode parecer passável nem a em pé parecer bloqueando.** A regra muda na hora (a célula bloqueia no instante do `palletDrop`), então a animação de queda tem que ser curta (~0,25 s) e terminar exatamente onde o bloqueio está.
- **Avisos que deixam de ser legíveis.** O armário que treme e a névoa saindo dele são avisos do design; precisam continuar tão claros ou mais.
- **Queda de desempenho.** Hoje cada armário são 2 malhas (44 armários ≈ 88 draw calls). O novo não pode aumentar isso: as peças que se mexem viram malhas instanciadas.
- **Objetos que mudam o espaço por onde se anda.** O modelo novo ocupa a mesma célula que o antigo e não pode invadir o corredor, para não parecer que bloqueia o que não bloqueia.

## Restrições

- three.js 0.169 + React Three Fiber, sem novas dependências.
- A luz das lâmpadas está assada nos vértices (`world.light(...)` em `src/render/builder.ts`). Os objetos novos usam a mesma luz assada, para não destoar.
- Móveis parados continuam juntos na malha estática do mundo (`src/render/world.ts`, `B.<material>.box(...)`).
- Objetos que mudam (barricadas, armários do Carniceiro, gavetas e armários de busca) ficam em `src/render/dynamic.ts` ou numa pasta nova, com uma `InstancedMesh` por tipo de peça.
- Números do mapa de referência (seed 1): 44 armários do Carniceiro, 43 recipientes de busca (28 gavetas, 15 armários), 10 barricadas, 80 carteiras, 44 mesas, 21 estantes, 11 bancos, 36 pilastras, 4 camas e 2 pianos.

## Abordagens consideradas

- **A) Tudo por código, com peças instanciadas para o que se mexe.** ✅ Escolhida pelo usuário: mesmo estilo do Carniceiro, sem fluxo de arquivos externos, e dá para animar peça por peça.
- **B) Modelos do Blockbench feitos pelo usuário.** O visual fica com a mão dele, mas cada objeto depende de ele modelar, e o programa não pode ser operado daqui.
- **Dentro de A, para os objetos que mudam:** uma malha por objeto (simples, mas centenas de draw calls) ou **`InstancedMesh` por peça** (poucas draw calls, matrizes atualizadas só quando algo se move). Fica a segunda.

## Como (decidido)

### Barricada

- **Modelo:**
  - 5 a 6 tábuas verticais de larguras diferentes, com 2 travessas e pregos.
  - Cor de madeira velha e lascas claras nas pontas.
  - Mesmas medidas de hoje: 2 células de comprimento e ~2,3 m de altura em pé.
  - Encostada na parede do lado da célula inicial, como hoje.
- **Queda (`palletDrop`):**
  - Gira em torno da base até ficar deitada sobre as 2 células, como hoje.
  - Dura 0,25 s com aceleração (parece cair, não deslizar), seguida de um quique pequeno.
  - Poeira na batida.
- **Quebrando:**
  - Enquanto o Carniceiro está em `breaking` perto dela (o estado não diz qual barricada; a visualização usa a barricada derrubada mais próxima dele, até 2,5 m), ela treme no ritmo dos golpes dos braços e solta lascas a cada golpe.
- **Quebrada (`palletBreak`):**
  - As tábuas se soltam e voam com rotação por ~0,6 s, depois param no chão.
  - Os pedaços ficam espalhados nas 2 células, baixos o bastante para não parecerem obstáculo.

### Armário do Carniceiro

- **Modelo:**
  - Carcaça de metal com rodapé e topo.
  - Porta com dobradiça de um lado, frestas de ventilação em cima e embaixo, puxador e plaquinha com número.
  - Amassados e ferrugem em variações por armário (sorteadas com semente fixa).
- **Animações:**
  - **`lockerShake`:** a porta treme na dobradiça e a carcaça vibra, como hoje.
  - **`lockPlace` / trancado:** cadeado de verdade passado na argola do puxador.
  - **`lockStruggle`:** a porta estufa para fora em pancadas durante a luta (3 s), e o cadeado pula.
  - **`lockBreak`:** o cadeado cai no chão.
  - **`lockerBurst`:** a porta abre de uma vez (~0,1 s) até ~110° e volta balançando com amortecimento até fechar.
- **Névoa:** as nuvens saem das frestas da porta, nos mesmos tempos de hoje.

### Gavetas e armários de busca

- **Modelo:**
  - Gaveta: gaveteiro de madeira com 2 a 3 gavetas e puxadores.
  - Armário: armário alto de metal com 2 portas.
  - A frente fica virada para uma célula livre vizinha (escolhida pela visualização, porque o mapa não guarda a direção).
- **Animação:**
  - Enquanto `player.action` é `search` com `target` igual ao recipiente, a gaveta de cima desliza (ou as portas abrem) proporcional a `progress`.
  - Busca cancelada: volta em ~0,3 s.
  - `searched = true`: fica entreaberta.

### Móveis

- Feitos no construtor estático, com as mesmas cores assadas:
  - carteira (tampo, pés de tubo, cadeira separada)
  - mesa de professor com gaveta
  - estante com livros de cores e alturas variadas
  - cama de enfermaria (estrutura de tubo, colchão, travesseiro)
  - piano (corpo, teclado com teclas brancas e pretas, banco)
  - banco
  - pilastra com rodapé
- Cerca de 10% das carteiras ficam desarrumadas (cadeira tombada, tampo torto), com semente fixa. Nada sai da célula.

### Desempenho

- **Peças que mudam:** uma `InstancedMesh` por peça, por exemplo:
  - carcaça do armário, porta do armário, cadeado
  - corpo do gaveteiro, gaveta
  - tábua de barricada, lasca
- A matriz de cada instância só é recalculada quando o objeto está animando.
- **Alvo:** reduzir as draw calls dos objetos dinâmicos de ~90 para no máximo ~20.
- **Móveis:** continuam na malha estática. O alvo é o FPS do jogo seguir perto de 60 na máquina do usuário.

## Testes e verificação

- **Testes automáticos (Vitest, sem GPU):**
  - Curva da queda da barricada: começa em pé, termina deitada em 0,25 s, sem passar do chão.
  - Escolha da barricada que está sendo quebrada (a mais próxima, até 2,5 m).
  - Mola da porta no `lockerBurst`: abre e volta a fechar, sem oscilar para sempre.
  - Abertura da gaveta segue `progress`, volta quando cancela e fica entreaberta depois de procurada.
  - Escolha da frente do recipiente (sempre uma célula livre).
  - Contagem de draw calls dos objetos dinâmicos.
- **Verificação visual:** capturas da vitrine `?vitrine=objetos` e do jogo (barricada em pé, caindo, quebrando, quebrada; armário tremendo, trancado, estourando; gaveta abrindo; salas com móveis), revisadas pelo usuário.

## Decisões tomadas após a revisão (minhas, marcadas para conferência)

- **Forma da barricada derrubada.** Ela tomba em torno da base e termina **inclinada**, com o topo apoiado no fim da 2ª célula a ~1,1 m de altura (2,3 m de estrado sobre 2 m de vão), e não deitada rente ao chão.
  - Se ficasse deitada, teria ~0,2 m de altura e pareceria fácil de pular por cima, o que contradiz o anti-objetivo.
  - Inclinada, ela ainda lê como barreira, cobre as 2 células e a queda é fisicamente correta.
  - Se não houver nada para apoiar no fim da 2ª célula, um toco de madeira ou um caixote baixo é desenhado ali como apoio.
  - "Termina exatamente onde o bloqueio está" passa a querer dizer: a barricada inclinada cobre as 2 células bloqueadas e não passa delas.
- **Móveis em bloco viram um móvel só.** A visualização detecta grupos de células vizinhas do mesmo tipo:
  - Um bloco de `t` vira uma mesa só, do tamanho do bloco:
    - Fileira de 1 célula de largura: mesa do professor, com gaveta.
    - Bloco mais largo: mesa grande de refeitório, biblioteca ou laboratório, conforme o tipo da sala.
  - Um bloco de `o` vira uma coluna larga só, com rodapé.
  - Uma fileira de `b` vira um banco comprido.
  - `k` (carteira), `s` (estante), `B` (cama) e `p` (piano) continuam um por célula.
- **Para onde as carteiras olham.** Para a mesa (`t`) mais próxima na mesma sala; sem mesa na sala, para a parede mais próxima no eixo mais longo da sala. A cadeira fica do lado oposto. Nada muda no formato do mapa (`layout.ts`, `layoutData.ts`).

## Deixado para o construtor

- As proporções exatas, quantas tábuas, lascas e livros, as cores, os números das animações e o desenho da vitrine, desde que respeitem o que está acima.
