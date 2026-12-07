# Carniceiro — modelo novo no Blockbench (Design)

## Intenção e porquê

O Carniceiro de hoje é uma massa preta com rostos soltos e braços de cilindro, toda feita por código
(`src/render/carniceiro/`). O usuário quer um monstro com **forma clara, a partir de uma referência**: os corpos dos
professores da escola grudados numa sombra, e quer **poder ajustar a aparência ele mesmo no Blockbench**.

Combinado na conversa: **o Claude gera o modelo por script, o usuário ajusta no Blockbench**. O rascunho do corpo do
topo (156 cubos, textura de 128×128, em `rascunho/`) foi aprovado como nível de detalhe.

## O que o usuário decidiu

- **Forma:** um corpo de professor no topo, com o rosto principal. De cada lado, um corpo com várias mãos grudadas;
  esses dois corpos formam os braços do pesadelo. **3 rostos no total.**
- **Parte de baixo:** continua gosma preta e sombra.
- **Movimento:** bem mais fluido, rastejando como uma serpente.
- **Morte nova, cinematográfica, com cerca de 6 segundos:** ele grita no rosto do sonhador e o derruba; depois saem
  mãos da parte de baixo, cada uma com uma tesoura ou lâmina, que golpeiam o sonhador repetidamente.
- **Nível de detalhe:** o do segundo rascunho.
- **Quem modela:** o Claude gera, o usuário ajusta.

## Objetivos

1. Um arquivo `.bbmodel` do Carniceiro completo, gerado por script, que abre no Blockbench e que o jogo lê direto.
2. O jogo anima esse modelo por código, movendo ossos pelo nome, em todos os estados da IA que já existem.
3. Corpo de serpente e gosma feitos por código, seguindo o caminho que ele andou.
4. A cinemática de morte de 6 s no jogo de 1 jogador.
5. A vitrine (`?vitrine`) mostra o modelo novo, todos os estados e a cinemática.
6. O usuário salva no Blockbench, recarrega o jogo e vê a mudança, sem passo de exportar.

## Fora do escopo

- O Retorcido novo (lâmina em foice e ataque de perto): projeto seguinte, com desenho próprio.
- A Mão: fica como está.
- O volume dos sons: mudança pequena, feita à parte, antes deste projeto.
- Mudanças na IA, nas regras e nos tempos do jogo, **com uma exceção**: a tela de fim do jogo de 1 jogador passa a
  esperar o fim da cinemática (6 s em vez de 2,3 s).
- A cinemática de morte nas partidas em rede (ver "Decisões do Claude").
- Animações gravadas no Blockbench.

## Anti-objetivos

- **Avisos menos legíveis.** O bote, a queda do teto e a saída do armário continuam com sinal claro antes do golpe.
- **Boneco duro.** Cubos parados, girando como peças de robô, não assustam. Cabelo, tiras de roupa, dedos e pescoços
  têm de balançar e atrasar.
- **Perder o ajuste do usuário.** Rodar o gerador de novo não pode apagar o que ele mudou no Blockbench sem que ele peça.
- **Queda de desempenho.** 60 FPS numa Intel UHD; o monstro inteiro em no máximo 6 draw calls.
- **Cópia reconhecível** de uma criatura de outro jogo. A referência dá a ideia; a silhueta e os detalhes são nossos.

## Restrições

- three.js 0.169 + React Three Fiber, sem dependências novas.
- A classe `MonsterView` mantém a interface de hoje (`group`, `update`, `MonsterLike`), porque o jogo, a partida, o
  lobby e o menu a usam.
- O visual só **lê** o estado do `Monster` e os eventos.
- Estilo PS2: textura com filtro "nearest", sem suavização.

## Abordagens

| | Como | Prós | Contras |
|---|---|---|---|
| **A (escolhida)** | O jogo lê o `.bbmodel` direto; animação por código | salvar e recarregar; um arquivo só; a animação reage ao jogo | só cubos; um leitor nosso para manter |
| B | Exportar glTF do Blockbench; o jogo carrega o glTF | formato padrão, qualquer forma | exportar a cada ajuste; dois arquivos |
| C | Animar também no Blockbench | o usuário controla cada movimento | animação gravada não olha para o jogador nem segue o caminho andado |

O usuário entregou o "como" ao Claude; a escolha é **A**, com a parte de baixo por código, porque cubos não escorrem.

## Desenho

### O arquivo do modelo

- **Onde:** `src/assets/modelos/carniceiro.bbmodel`, com a textura embutida (128×128 ou 256×256).
- **Gerador:** `scripts/modelos/carniceiro.mjs`, nascido do rascunho. Só escreve por cima de um arquivo existente com
  `--force`. Depois do primeiro ajuste do usuário, **o `.bbmodel` é a verdade**; o gerador vira ponto de partida.
- **Escala:** 16 unidades = 1 m; a frente é o norte (−z), como no Blockbench.
- **Contrato de ossos:** o jogo acha os ossos pelo nome. Um teste lista os nomes obrigatórios e falha, com o nome que
  falta, se o usuário apagar ou renomear um. Ossos e cubos a mais são livres.
- **Limite:** até cerca de 900 cubos no total.
- **Pose de descanso neutra:** o arquivo guarda o modelo ereto, braços caídos, queixo fechado (a pose dramática do
  rascunho vira pose de código). As poses do código são **somadas** à pose de descanso; se o usuário mudar o descanso
  de um osso no Blockbench, todas as poses mudam junto, de propósito.
- **Olhos que brilham:** uma segunda textura embutida, `carniceiro_brilho.png`, do mesmo tamanho e com o mesmo UV:
  o que estiver pintado nela brilha no escuro (preto = não brilha). O usuário pinta o brilho no Blockbench como pinta
  a cor.
- **Ordem de entrega:** o modelo **inteiro** (os 3 corpos, braços e mãos da morte) é gerado e visto na vitrine antes
  de ir para o usuário ajustar. Depois disso o gerador não é mais rodado sobre esse arquivo; mudanças vêm do
  Blockbench, ou de um script pontual que troca só os cubos de um osso, a pedido.

### As peças do modelo

- **Corpo do topo (a professora do rascunho):** tronco, peito, pescoço, cabeça, queixo, cabelo em mechas, dois braços
  com dedos de três falanges, tiras do vestido. Sai do alto da gosma, a cerca de 1,2 m do chão; o topo da cabeça fica a no máximo 2,2 m (a verga das portas fica a 2,3 m).
- **Dois corpos laterais:** um de cada lado, saindo da gosma à altura do peito do corpo do topo, inclinados para fora
  e para a frente. São professores diferentes (um homem de camisa e gravata; uma mulher de cabelo preso) com o rosto
  virado em ângulo errado. Cada um tem **4 a 5 braços** grudados no tronco e nos ombros, de comprimentos diferentes:
  são os "braços do pesadelo". O conjunto de cada lado se move como um braço só (abre, fecha, golpeia), e cada mão
  ainda mexe sozinha. Em descanso, a largura total fica perto de 1,6 m; na perseguição os braços vão para a frente e o
  conjunto estreita.
- **Rostos:** 3, um por corpo. Cada um com queixo em osso próprio, olhos com brilho vermelho fraco (emissivo) e
  pescoço que estala.
- **Mãos da morte:** 6 braços finos guardados dentro da gosma (invisíveis fora da cinemática), cada um com uma
  ferramenta na mão: 3 tesouras (duas lâminas com osso, abrem e fecham), 2 estiletes, 1 faca de cozinha.

### O leitor (`src/render/bbmodel.ts`)

- Lê grupos (ossos, com origem e rotação), cubos (com rotação própria), UV por face e a textura embutida.
- Monta **uma malha só com ossos** (cada cubo preso a um osso), para o modelo inteiro custar 1 draw call.
- Devolve os ossos por nome e a pose de descanso.
- Erros de arquivo viram mensagem clara em português (qual cubo, qual osso).
- Coberto por testes sem GPU: hierarquia, posições dos cantos de um cubo girado, UV, ossos por nome.

### Parte de baixo: gosma e serpente

- O `MonsterView` guarda o **rastro**: as últimas posições no chão, cerca de 3,5 m de caminho.
- Um tubo afilado por código segue esse rastro (grosso sob o tronco, fino na ponta), com o material preto úmido e o
  deslocamento por ruído que o corpo de hoje já tem. A fumaça continua nas bordas.
- A base do tronco ondula de lado em S conforme a distância andada (não conforme o tempo): parado, só respira.
- Em curva, o tronco inclina para dentro e os corpos laterais atrasam.
- Uma poça de sombra escura acompanha o corpo no chão.

### Movimento e vida

- Tudo com molas amortecidas (`src/render/anim.ts`): nada troca de pose num estalo, exceto os estalos de pescoço e o bote.
- **Cabelo e tiras:** cada mecha e cada tira é um pêndulo de dois gomos, puxado pela gravidade e pelo movimento. No
  teto, caem para o lado certo sozinhos.
- **Rostos:** viram para o sonhador com atraso próprio, um de cada vez; estalos de 20 a 60°; o queixo treme no
  sussurro e escancara no grito (`chaseStart`, `lockerBurst`, `ceilingDrop`, `death`).
- **Mãos:** os dedos abrem e fecham devagar; na perseguição, as mãos dos corpos laterais agarram o chão alternadas,
  puxando o corpo, no ritmo da distância andada.
- **Paredes e portas:** o visual não enxerga paredes (o construtor continua recebendo só os armários). Braços e a
  ponta da cauda podem atravessar um batente ao passar por uma porta de 1 m, como a massa de hoje já faz; é uma sombra.

### Coreografia por estado

A tabela de poses de `choreo.ts` continua, com alvos novos (inclinação do tronco, abertura dos dois conjuntos de
braços, atenção dos rostos, onda da serpente):

| Estado | Corpo do topo | Corpos laterais / braços | Serpente |
|---|---|---|---|
| `patrol`, `wait`, `search` | ereto, cabeça caída, olha em volta | pendurados, dedos tateando | onda lenta |
| `investigate` | inclina para o barulho, um rosto "escuta" | um conjunto tateia à frente | onda lenta |
| `chase` | deitado à frente, braços estendidos para o sonhador | agarram o chão alternados | onda rápida e larga |
| `windup` | ergue-se e recua, os 3 rostos viram, bocas abrem | abertos para trás, mãos espalmadas | enrola (encurta) |
| bote | lança-se à frente | fecham como tesoura | estica de uma vez |
| `recover` | desaba, cabelo cobre o rosto | caídos | frouxa |
| `stunned` | convulsão, cabeças batendo | se debatem | chicoteia |
| `breaking` | golpeia com os dois braços | golpes para baixo, alternados | firme |
| `toLocker`, `inLocker` | invisível | — | — |
| `exitLocker` | sai espremido | mãos saem primeiro e agarram as bordas | escorre atrás |
| `ceiling` | de cabeça para baixo, cabelo e braços pendendo | pendurados | colada no teto |
| `dropping` | despenca de braços abertos | abertos | estica para baixo |

### A cinemática de morte (1 jogador, 6,0 s)

Só quando quem mata é o Carniceiro: o evento `death` já traz de onde veio o golpe, e o visual compara com a posição
do Carniceiro (a até 2,5 m, foi ele), sem mexer na simulação. Morte por outro inimigo: a câmera cai como hoje, a tela
de fim vem aos 2,3 s, e o Carniceiro segue na pose do estado em que estava. O sonhador perde o controle da câmera no
instante da morte.

**Pular:** depois do grito (0,9 s), qualquer tecla ou clique corta para o preto e a tela de fim. Pausar o jogo congela
a cinemática e o som.

| Tempo | O que acontece | Câmera e tela | Som |
|---|---|---|---|
| 0,0 – 0,9 s | O corpo do topo avança até 0,4 m; o rosto principal grita com o queixo além do limite, cabelo voando | presa no rosto; tremor forte | o grito (`jumpscare`) |
| 0,9 – 1,6 s | Os dois conjuntos de braços empurram | a câmera cai de costas e bate no chão; clarão | baque |
| 1,6 – 2,4 s | Ele se debruça sobre o sonhador; as 6 mãos da morte sobem da gosma, uma a uma, abrindo as tesouras | olhando para cima, do chão; a visão escurece nas bordas | metal raspando, tesouras |
| 2,4 – 5,4 s | Golpes repetidos, desencontrados e cada vez mais rápidos (cerca de 14) | um solavanco e um clarão vermelho por golpe; sangue na tela acumulando | um golpe úmido por golpe; os 3 rostos gritam |
| 5,4 – 6,0 s | Último golpe, todas juntas | corte para o preto | silêncio seco |

A tela de fim aparece aos 6,0 s. A linha do tempo é uma tabela de dados em um arquivo próprio, testável sem GPU
(dado um tempo, quais mãos estão em que fase; a soma dá 6,0 s; os golpes caem dentro da janela).

### Vitrine

`?vitrine` mostra o modelo novo, com os botões de estado de hoje, mais: "morte (6 s)", "mãos da morte", e um botão
"recarregar modelo" para ver o que foi salvo no Blockbench sem recarregar a página.

### Fluxo com o Blockbench

1. O usuário abre `src/assets/modelos/carniceiro.bbmodel` no Blockbench.
2. Ajusta cubos, pinta a textura, muda a pose de descanso. Não renomeia os ossos do contrato.
3. Salva. Com o jogo aberto (`npm run dev`), a página recarrega sozinha; na vitrine, o botão recarrega só o modelo.
4. `npx vitest run` avisa se algum osso do contrato sumiu.

## Decisões do Claude (para o usuário conferir)

- **Cinemática só no jogo de 1 jogador, por enquanto.** Numa partida, quem controla o Carniceiro é um jogador, e
  travá-lo 6 s a cada morte muda o equilíbrio. Nas partidas, o modelo novo e todas as outras animações valem; a morte
  fica como hoje. Levar a cinemática para a rede fica para depois, se o usuário quiser.
- **Altura de 2,2 m** (o pedido não deu medida), para passar sob as portas.
- **A cinemática pode ser pulada** depois do grito, porque morrer várias vezes é normal neste jogo.
- **O brilho dos olhos** é pintado numa segunda textura, editável no Blockbench.
- **O arquivo guarda a pose neutra;** a pose do rascunho (inclinado, braços estendidos, boca aberta) passa a ser animação.
- **Corpos laterais:** um homem de gravata e uma mulher de cabelo preso, para os três rostos serem diferentes.
- **Ferramentas das mãos da morte:** 3 tesouras, 2 estiletes, 1 faca.
- **O gerador não sobrescreve** o arquivo sem `--force`.
- **Os rostos que afloravam e afundavam na massa acabam:** agora são 3 rostos fixos, cada um no seu corpo.
- **O código antigo** de corpo/rostos/braços por código sai quando o novo estiver no lugar; a fumaça e o material da
  gosma são reaproveitados.

## O que fica para quem constrói

- As medidas exatas de cada cubo e a pintura da textura dos corpos laterais e das ferramentas.
- Os valores das molas e das poses por estado, ajustados olhando a vitrine.
- A forma de recarregar o modelo no dev (import do Vite com `?raw`/`?url`, ou leitura por `fetch`).
- Os sons novos da cinemática (baque, metal, golpe), gerados como os atuais (`tools/gen_sfx.py`).

## Testes e verificação

- **Vitest, sem GPU:** leitor do `.bbmodel`; contrato de ossos contra o arquivo real; coreografia por estado; rastro
  da serpente (comprimento constante, sem saltos); pêndulos (caem para baixo, e para "cima" no teto); linha do tempo
  da morte; o gerador produz um arquivo que o leitor aceita.
- **No navegador:** vitrine em todos os estados; uma perseguição e uma morte no jogo de 1 jogador; uma partida de
  duas abas com o pesadelo visto pelo sonhador; contagem de draw calls e FPS.
- **No Blockbench:** o usuário abre o arquivo gerado (o Claude não consegue abrir o Blockbench).
