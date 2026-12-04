# Mapa v2 — escola maior, desenhada em texto (Design)

## Intenção e porquê

O jogador testou o MVP: o medo de andar pelos corredores funciona. Os problemas são de espaço e posicionamento:

- O mapa é apertado: corredores de 3 m, salas de ~7×13 m e **portas de 1 m** para um corpo de 0,6 m. O jogador raspa em batentes e móveis e acha "complicado de andar".
- As barricadas estão mal posicionadas e parecem inúteis. Elas fecham corredores de um anel, então sempre há outro caminho, e não existe "laço" curto para contornar (a dinâmica do DBD).
- Hoje tudo é posicionado por coordenadas soltas em tabelas (`src/sim/map.ts`). Ajustar o posicionamento é trabalhoso e propenso a erro.

O objetivo desta fase é uma escola **maior, mais fácil de percorrer e fácil de ajustar**, com barricadas que salvam a vida do jogador. É a base para as fases seguintes (visual com Blockbench e polimento).

## Objetivos

1. Planta nova numa grade de **64×64 células de 1 m** por andar, desenhada em **texto (ASCII)** dentro do código, uma string por andar.
2. Proporções: **portas de 2 m**, **corredores de 4 m**, salas de ~10×14 m (com variação), saguão e pátio amplos.
3. **Barricadas em laços:** cada barricada fica entre uma parede e um bloco contornável (pilha de entulho, pilastra ou móvel grande). Derrubada, ela obriga o Carniceiro a dar a volta ou a quebrá-la.
4. **Movimento sem agarrar:** a colisão desliza nas quinas (empurrãozinho lateral quando o jogador bate de raspão num canto).
5. Reposicionar armários, gavetas, móveis, vidro, janelas e lâmpadas no layout novo, com "ilhas de luz".
6. Manter todas as regras e a IA atuais, e todos os testes de regras passando. Os testes do mapa são reescritos para o layout novo.

## Fora do escopo (fases seguintes)

- Modelos do Blockbench, texturas novas, pós-processamento, decalques de sangue.
- Mecânicas novas (A Mão etc.).
- Menu de opções e áudio no Safari.

## Anti-objetivos

- Mapa grande mas **vazio ou cansativo**. Referência: indo a pé (sem correr) do início até a sala mais distante leva no máximo ~45 s.
- Carniceiro que **nunca encontra** o jogador porque o mapa cresceu. Distâncias da IA (diretor, emboscadas) são reajustadas para manter a frequência de encontros.
- Perda da sensação de corredor apertado e opressivo. Os corredores ficam com 4 m, não viram salões.
- Queda de desempenho perceptível no navegador.

## Restrições

- A simulação continua em grade de 1 m: armários, gavetas e móveis ocupam 1 célula e a IA navega pela grade (`nav.ts`).
- Dois andares, anel de corredores em volta de um pátio central, escadas em cantos opostos, trechos desabados que forçam desvios (documento de design original).
- 3 chaves em 3 salas diferentes, ao menos uma por andar; kit médico sempre na enfermaria.
- Todos os textos do jogo em português.

## Abordagens consideradas

- **A) Esticar a grade atual (1 m → 1,5 m por célula).** Barato, mas estica armários e móveis e mantém o posicionamento ruim.
- **B) Redesenhar a planta em texto numa grade maior.** ✅ **Escolhida pelo usuário.** Resolve escala e posicionamento, e torna o ajuste fácil (mover um caractere), mantendo a IA e os testes.
- **C) Mapa modelado em 3D (Blockbench/editor).** Visual mais livre, mas perde a grade de que a IA e os testes dependem: seria quase reescrever o jogo.

## Como (decidido)

### Formato do layout

Cada andar é um array de 64 strings de 64 caracteres. Legenda (decisão minha, ajustável):

| Car. | Significado |
|---|---|
| `#` | parede/sólido |
| `.` | chão |
| `D` | vão de porta (chão; usado para detectar portas das zonas) |
| `~` | vazio (vão do pátio visto do 2º andar) |
| `R` | entulho (bloqueia) |
| `g` | chão com vidro quebrado |
| `L` | armário do Carniceiro (a frente é a célula de chão vizinha; se houver mais de uma, a oposta à parede) |
| `c` / `C` | gaveta / armário de busca |
| `P` | barricada (células `P` contíguas formam uma barricada; a orientação sai da direção da fileira) |
| `W` | janela (pular) |
| `k` `t` `s` `b` `B` `p` `o` | carteira, mesa, estante (alta), banco, cama, piano, pilastra |
| `*` / `+` | chão com lâmpada quente / fria no teto |
| `^` | rampa de escada |

Ficam em pequenas tabelas no código, ao lado das strings, o que o texto não expressa bem: nome e tipo de cada sala (pelo retângulo), sentido e altura das rampas, spawn do jogador e do Carniceiro, posição da saída, potência das lâmpadas que fogem do padrão e a gaveta fixa do kit médico na enfermaria.

O parser preenche a mesma estrutura `GameMap` de hoje. O resto do jogo (regras, IA, render) continua consumindo `GameMap` sem mudanças de interface, exceto onde há números fixos do mapa antigo (abaixo).

### Pontos do código com números do mapa antigo

- `W = 46` vira `W = 64`. `rampHeight` tem as posições das escadas fixas (8 e 38) e passa a ler a definição de rampas do layout.
- `src/sim/map.test.ts` usa coordenadas fixas e é reescrito com marcos nomeados vindos do layout.
- `monster.ts`: distâncias do diretor (8–16 m), emboscada após chave (≤14 m), raio de busca. São revisadas para a escala nova.
- `world.ts`/`builder.ts` já iteram por `W` e devem funcionar. A névoa (`FogExp2 0.095`) e o `far` da câmera continuam iguais, para manter o clima.

### Barricadas em laços

- Cerca de 10 barricadas (5 por andar). Cada uma tem **2 células** e fecha um vão de 2 m entre uma parede e um bloco contornável de ~2×3 m (entulho `R`, pilastras `o` ou mesa grande).
- O laço inteiro (dar a volta no bloco) tem entre 10 e 16 m de caminho.
- Pelo menos 3 barricadas ficam em salas de duas portas ou perto de janelas, formando rotas de fuga combinadas.
- Teste novo: com a barricada derrubada, existe caminho em volta, e ele não passa de 16 m.

### Colisão

Quando o movimento num eixo é bloqueado e o bloqueio é só uma quina (a colisão do outro lado do raio está livre), o jogador recebe um deslocamento lateral de até 0,25 m/quadro na direção livre. As regras de `canStand` continuam iguais.

### Validação visual antes de ligar tudo

Antes de trocar o mapa no jogo, gerar uma **imagem de cima dos dois andares** (PNG, uma cor por tipo de célula) para o usuário revisar e pedir ajustes no posicionamento.

## Novos testes (além de reescrever os atuais)

- Toda porta tem pelo menos 2 m de vão; todo corredor tem pelo menos 3 m livres.
- Toda barricada tem laço (descrito acima).
- Todo armário, gaveta, escada e a saída são alcançáveis a partir do início, em 20 seeds.
- Caminho a pé do início até o contêiner mais distante ≤ 45 s × 2,9 m/s ≈ 130 m.
- Os testes de regras e de IA atuais continuam passando (ajustando apenas coordenadas, se houver).

## Decisões tomadas após a revisão (minhas, marcadas para conferência)

- **Onde ficam os laços:** em salas de duas portas, no saguão, no pátio e nos **cantos do anel**, onde o corredor se alarga localmente para ~8×8 m. O teste de "3 m livres" vale só para trechos retos de corredor fora desses alargamentos.
- **Deslize na quina:** só age quando a sobreposição com a quina é de até 0,25 m. O deslocamento lateral é limitado à velocidade atual do jogador × dt, então não depende da taxa de quadros nem acelera o jogador.
- **Zonas de corredor:** cada lado do anel é dividido em 2 a 3 trechos de 15 a 20 m, com nomes ("Corredor Norte, ala leste" etc.), como hoje. O pátio continua uma zona só.
- **Salas jogáveis:** 7 por andar (14 no total, contra 15 hoje com salas menores). As outras portas ficam trancadas ou desabadas, desenhadas como parede ou entulho. Todas as salas com gaveta podem ter chave, exceto saguão e recepção (regra atual).
- **Carteiras:** fixas no texto (`k`), para a imagem aprovada ser igual ao jogo. A aleatoriedade por seed fica só no loot.

## Carniceiro diante de barricada derrubada (decidido pelo usuário: opção C)

Esta é a única mudança de comportamento da IA nesta fase.

- Durante a perseguição, ao topar com uma barricada derrubada, ele compara o caminho em volta do laço com quebrar (2,2 s parado + caminho direto) e escolhe o mais rápido. Na prática: se o jogador está perto da barricada, ele contorna.
- Ele conta as voltas que deu em cada barricada na mesma perseguição. **Depois de 2 contornos na mesma barricada, ele sempre a quebra.** O contador zera quando a perseguição termina.
- Testes: jogador colado ao outro lado da barricada → ele contorna; jogador longe → quebra; na 3ª vez na mesma perseguição → quebra.

## Deixado para o construtor

- O desenho exato da planta (respeitando as proporções e regras acima), os nomes das salas novas se houver mais salas, e a posição de cada objeto.
- Os números finos da IA para a escala nova, conferidos em testes e jogando.
- A forma exata do código do parser.
