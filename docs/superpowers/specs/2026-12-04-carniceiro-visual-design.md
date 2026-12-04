# Carniceiro — novo visual e animações (Design)

## Intenção e porquê

Com a escola nova pronta, o próximo salto é o próprio Carniceiro. Hoje ele é uma coluna de 30 sprites pretos com 4 rostos e 5 membros feitos de cilindros, animados por senos simples (`src/render/monsterView.ts`). Ele funciona, mas não assusta de perto.

O usuário quer um Carniceiro **mais assustador, com rostos que se movem e muita animação**: uma massa escura que se deforma, com pedaços humanos, inspirada na sensação da Draga de Dead by Daylight. É um desenho próprio, não uma cópia.

Escolha do usuário: **tudo por código**, sem modelos externos, com capricho.

## Objetivos

1. **Corpo:** massa escura que se deforma de verdade (malha com deslocamento por ruído na GPU), com bordas de fumaça. A forma muda por estado.
2. **Rostos:** 5 a 7 rostos humanos pálidos e deformados, com expressões (mandíbula, grito com boca deslocada, olhos arregalados).
   - Afloram e afundam na massa.
   - Dão estalos bruscos de cabeça.
   - Viram para o jogador com atraso, um de cada vez.
   - Gritam em sincronia com os eventos de grito.
3. **Braços:** 4 a 6 braços articulados com mãos de dedos longos, com animação procedural por estado (rastejar, tatear, abrir e fechar no bote, bater na barricada, sair primeiro do armário).
4. **Uma animação por estado da IA:** patrulha, perseguição, bote, recuperação, atordoado, quebrando barricada, saindo do armário, teto, queda, e o close-up da morte.
5. **Vitrine (`?vitrine`):** página só com o Carniceiro, câmera orbital, luz parecida com a do jogo e botões para cada estado e evento.

## Fora do escopo

- Modelos do Blockbench e texturas desenhadas à mão.
- Armários, barricadas e móveis novos (fases seguintes).
- Pós-processamento da tela.
- Qualquer mudança na IA, nas regras ou nos tempos do jogo: o visual só **lê** o estado do `Monster` e os eventos.

## Anti-objetivos

- **Avisos que deixam de ser legíveis.** O design exige que todo ataque tenha um sinal visível ou audível (`docs/design.md`); a animação do bote e da queda do teto precisa continuar clara, ou mais clara.
- **Corpo de silhueta sólida e lisa**, como um boneco de massinha. As bordas continuam de fumaça.
- **Animação "flutuante" contínua e previsível.** Os estalos e as assimetrias são o que dá medo.
- **Queda de desempenho:** o jogo roda a 60 FPS numa GPU integrada Intel UHD; o Carniceiro novo não pode derrubar isso perceptivelmente (alvo: ≤ 3 ms de GPU a mais e ≤ 15 draw calls para o monstro).
- **Cópia reconhecível da Draga** (formas, rosto ou silhueta característicos).

## Restrições

- three.js 0.169 + React Three Fiber, sem novas dependências.
- A classe mantém a interface usada por `scene.tsx`: `new MonsterView(tex)`, `group`, `update(dt, m, override?)`. Ela ganha um método para receber eventos (`onEvent(e: GameEvent)`), chamado no laço de eventos de `scene.tsx`.
- A IA (`src/sim/monster.ts`) não muda.
- Iluminação do jogo: a lanterna é um `SpotLight` e a luz das lâmpadas está assada nos vértices do mundo, então o monstro recebe luz da lanterna e de uma luz ambiente fraca. Os rostos precisam ser legíveis sob a lanterna, e no escuro só se percebem por um leve brilho próprio (emissive/rim).

## Abordagens consideradas

- **A) Malha deslocada por ruído na GPU + fumaça nas bordas + rostos e braços procedurais.** ✅ Escolhida. É barata (uma malha, um shader) e dá controle por estado via uniforms.
- **B) Metaballs (`MarchingCubes`)**: bolhas que se fundem, muito orgânico, mas recalcula a malha na CPU a cada quadro. Pesado demais com o resto da cena numa GPU integrada.
- **C) Manter sprites e só melhorar rostos e braços.** Barato, mas não entrega "massa que se deforma", que é o pedido central.

## Como (decidido)

### Organização do código

`src/render/monsterView.ts` vira uma pasta `src/render/carniceiro/`, com um arquivo por responsabilidade:

- **corpo** (malha + shader de deformação)
- **fumaça** (sprites de borda)
- **rosto** (geometria com morph targets + controlador de expressão)
- **braço** (cadeia articulada + mão)
- **coreografia** (traduz estado da IA e eventos em alvos para corpo, rostos e braços, com transições suaves)
- **index** (a classe `MonsterView`)

### Corpo

- Esfera subdividida, ou duas a três esferas sobrepostas para quebrar a silhueta.
- Material próprio (MeshStandardMaterial estendido via `onBeforeCompile`, para continuar recebendo a lanterna e a névoa) com deslocamento por ruído 3D animado nos vértices.
- Uniforms controlados pela coreografia:
  - amplitude
  - frequência
  - velocidade
  - inclinação para frente
  - achatamento / esticamento vertical (teto, queda)
  - pulso (respiração)
  - "convulsão" (ruído rápido de alta frequência)
- Cor quase preta, com leve brilho úmido especular e rim escuro avermelhado sutil.

### Rostos

- Geometria de cabeça humana distorcida feita por código, com **morph targets**:
  - `jawOpen`
  - `scream` (boca esticada além do natural)
  - `eyesWide`
  - `sneer`
  - `stretch` (rosto puxado / derretendo)
- Órbitas e boca escuras, pele pálida com manchas, emissive fraco.
- Cada rosto tem um "ancoradouro" na superfície do corpo e um ciclo próprio:
  - **aflorar** (sai da massa até ~0,1 m)
  - **viver** (expressões, sussurro, olhar)
  - **afundar** (some para dentro)
  - reaparece em outro ancoradouro.
- Comportamentos:
  - **Estalo:** rotação brusca de 20 a 60° em 1 a 2 quadros, intervalos aleatórios; mais frequente em perseguição.
  - **Olhar:** cada rosto vira para a câmera com atraso próprio de 0,3 a 1,5 s, com limite de giro.
  - **Sussurro:** mandíbula mexendo rápido e pouco, sem som.
  - **Grito:** nos eventos `chaseStart`, `lockerBurst`, `ceilingDrop` e `death`, um ou mais rostos fazem o `scream`.

### Braços

- Cadeias de 3 segmentos (ombro → cotovelo → punho) com mão de 4 a 5 dedos longos (2 falanges).
- Animação procedural:
  - **Rastejar:** o braço estica para frente, "planta" a mão no chão e arrasta o corpo, alternando os braços, com ritmo ligado à velocidade da perseguição.
  - **Tatear:** dedos abrindo e fechando devagar.
  - **Bote:** abre os braços e fecha no golpe.
  - **Barricada:** golpes repetidos para baixo durante `breaking`.
  - **Armário:** mãos saindo primeiro em `exitLocker`.
- Alguns braços nascem e somem na massa como os rostos, assim o número visível varia.

### Coreografia por estado

| Estado da IA | Corpo | Rostos | Braços |
|---|---|---|---|
| `patrol`, `wait`, `search` | ondulação lenta, respiração | sussurro, olham ao redor, estalos raros | tateando, pendurados |
| `investigate` | inclina na direção do barulho | um rosto "escuta" (vira de lado) | um braço tateia à frente |
| `chase` | inclinado à frente, pulso rápido | olham para o jogador, estalos frequentes, grito ao começar | rastejando |
| `windup` | ergue-se, incha | todos viram para o jogador, bocas abrindo | abertos para trás |
| `recover` | desaba levemente | expressões frouxas | caídos |
| `stunned` | convulsão, achata | caretas, estalos rápidos | se debatendo |
| `breaking` | balança no ritmo dos golpes | gritos curtos | golpeando para baixo |
| `toLocker`, `inLocker` | (invisível, como hoje) | — | — |
| `exitLocker` | sai "escorrendo" do armário (escala/stretch) | um rosto na frente | mãos saem primeiro |
| `ceiling` | esticado e achatado no teto, pingando | olhando para baixo, bocas abertas devagar | pendurados, dedos mexendo |
| `dropping` | estica para baixo e despenca | grito | abertos |
| morte (close-up) | preenche a visão | um rosto avança até a câmera, mandíbula desce além do limite | duas mãos entram pelas bordas da tela |

As transições entre estados são interpoladas (0,15 a 0,4 s), exceto os estalos e o bote, que são bruscos de propósito.

### Vitrine

- `?vitrine` na URL abre uma tela só com o Carniceiro: um piso e uma parede da escola, a lanterna fixa e uma luz ambiente parecida com a do jogo.
- Câmera orbital com o mouse.
- Botões para cada estado e para cada evento de grito.
- Botão "olhar para a câmera", ligado/desligado.

Ela usa um objeto `Monster` falso (só os campos que a visualização lê), não a simulação.

## Testes e verificação

- **Testes automáticos (Vitest, sem GPU):**
  - A coreografia devolve alvos esperados para cada estado.
  - A geometria do rosto tem os morph targets com o mesmo número de vértices.
  - O controlador de rosto respeita aflorar → viver → afundar e o limite de giro do olhar.
  - A rotina de estalo é brusca (≤ 2 quadros) e respeita os intervalos.
- **Verificação visual:** capturas da vitrine em cada estado e capturas no jogo (corredor, perseguição, teto, morte), revisadas pelo usuário.
- **Desempenho:** draw calls do monstro ≤ 15; FPS no jogo com o monstro visível de perto continua perto de 60 na mesma máquina.

## Decisões tomadas após a revisão (minhas, marcadas para conferência)

- **Saída do armário (`exitLocker`).**
  - Durante o estado o corpo continua escondido, como hoje.
  - Pelas frestas do armário (frente, posição `l.dx/dz`) saem **só dedos e fios de fumaça**: não parece que ele já saiu.
  - Na luta contra a tranca (3 s), os dedos arranham e recuam junto com o tremor; o aviso continua sendo "ele está preso".
  - Quando o estado termina, o corpo aparece na frente "escorrendo" para fora em ~0,3 s (esticado → forma normal), com mãos à frente.
  - `grabFromLocker()` (o jogador abre o armário com ele dentro) usa a mesma saída, só que imediata.
  - Para isso, `MonsterView` passa a receber o mapa no construtor: `new MonsterView(tex, map)`. Armários (`dynamic.ts`) não mudam.
- **Close-up da morte.** A pose do close-up passa a ser da `MonsterView`, que recebe a câmera. `scene.tsx` só avisa que é o close-up (troca do parâmetro `override` por `deathCam: THREE.Camera | undefined`); o resto do enquadramento (rosto avançando, mãos pelas bordas) é decidido lá dentro e pode ser testado na vitrine.
- **Desempenho.** Uma versão só, sem níveis de qualidade.
  - A fumaça vira uma malha instanciada (1 draw call) em vez de 30 sprites.
  - Rostos e braços usam materiais compartilhados.
  - A quantidade de rostos e braços fica em constantes, para cortar se precisar.
  - A medição é feita no próprio computador do usuário (o mesmo onde o jogo roda e a vitrine abre), comparando o FPS e as draw calls antes e depois.

## Deixado para o construtor

- A forma exata da cabeça, a quantidade final de rostos e braços (dentro das faixas), os números das animações, o ruído usado no shader e o desenho da vitrine, desde que respeitem o que está acima.
