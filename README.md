# O Carniceiro

Jogo de terror em primeira pessoa (React + TypeScript + React Three Fiber). Você está numa escola abandonada de 2 andares, precisa achar 3 chaves e abrir a saída do saguão enquanto o Carniceiro caça você pelos armários.

## Rodar

```bash
npm install
npm run dev      # abre em http://localhost:5173
```

Outros comandos: `npm test` (testes das regras e da IA), `npm run build` (versão final em `dist/`).

Use Chrome, Edge ou Firefox no computador (o áudio é `.ogg`; o Safari pode ficar mudo).

## Controles

| Tecla | Ação |
|---|---|
| W A S D | andar |
| Shift | correr (faz barulho) |
| C | andar agachado (silencioso, não estala vidro) |
| E | procurar gaveta/armário, trancar armário, derrubar ou pular barricada, pular janela, abrir a saída |
| Q ou botão direito | curar com o kit médico (parado) |
| Espaço | teste de perícia |
| F | lanterna |
| Esc | pausar |

## Regras principais

- 4 barras de vida. O golpe do Carniceiro tira 2; com 2 ou 1 barra, o golpe mata.
- Kit médico: 4 cargas, 4 s por barra. Um kit por vez.
- Armário que treme: ele entrou. Depois de 5 s sai névoa e rosnado; ele fica no máximo 10 s. Se você passar perto, ele sai e persegue.
- Tranca (achada nas buscas): cada armário pode ser trancado uma vez; ele leva 2,5 s a mais para sair e destrói a tranca.
- Pegar uma chave faz o Carniceiro aparecer perto: num armário ou no teto do lado de fora da sala (ouça o gotejar).
- Vidro no chão e teste de perícia falhado denunciam sua posição.
- **Os sonhadores:** no menu (`SONHADOR: …`, ou `?sonhador=emy`) e na sala (o botão `SONHADOR: …`; sem escolher, cada um entra com um diferente pela ordem) você escolhe quem é. **Denis** salta janelas e barricadas em 60% do tempo. **Bianca** começa com um kit médico. **Emy** salta correndo e pisa no vidro em silêncio (sem barulho para o pesadelo, sem alerta na partida); o silêncio se gasta e volta em 20 s (aparece no HUD). **Douglas** começa com 18 cartuchos (6 a mais) e cada busca lhe dá de 1 a 3 (os outros, 1). Os números estão em `src/sim/sonhadores.ts`.
- **Multiplayer:** a tela é a mesma do jogo solo: sangue nas bordas ao levar golpe, coração e vinheta com o medo (pelo pesadelo mais perto), lanterna que treme, névoa que se move e o filtro PS2.
- **Dificuldade Pesadelo** (menu: DIFICULDADE, ou `?dificuldade=pesadelo`): o golpe do pesadelo tira as 4 barras (um golpe mata), três de cada quatro lâmpadas estão mortas, não há música de aproximação (só a de perseguição) e o Carniceiro, perseguindo você a 24 m ou mais, some e sai do armário mais perto de você, ainda na perseguição (recarga de 20 s). O Zelador não tem armários: nele só valem o dano, as luzes e a música. No multiplayer, quem criou a sala escolhe a DIFICULDADE: no Pesadelo um golpe do Carniceiro ou do Zelador derruba o sonhador, as luzes são as mesmas apagadas para todos e os sonhadores só ouvem a música da perseguição (o teleporte para o armário já é o poder do Carniceiro jogado por alguém).

## Estrutura

- `src/sim/` — regras puras, sem gráficos: `layoutData.ts` (a planta da escola **desenhada em texto**, 64×64 m por andar, com a legenda no topo do arquivo), `layout.ts` (lê o desenho), `map.ts` (monta o mapa e sorteia o que tem nas gavetas), `nav.ts` (caminhos e visão), `game.ts` (jogador), `monster.ts` (IA do Carniceiro). Os números de balanceamento ficam no topo de `game.ts` e `monster.ts`.
- `src/render/` — mundo 3D gerado a partir da grade, luz das lâmpadas pré-calculada, névoa, Carniceiro (`carniceiro/`: o modelo do Blockbench animado pelos ossos, a cauda de gosma e a cena de morte; `bbmodel.ts` lê o arquivo).
- `src/audio.ts`, `src/hud.tsx`, `src/App.tsx` — som, interface e telas.
- `tools/gen_sfx.py` e `tools/gen_musica.py` — geram os sons (Python com numpy, scipy, soundfile e ffmpeg).
- `tools/mapa.ts` — desenha a planta em `docs/mapa-v2.svg`: `npx vite-node tools/mapa.ts` (rode depois de mexer em `layoutData.ts`).
- `docs/` — documentos de design, planos e a planta em SVG.

### Mexer no mapa

Abra `src/sim/layoutData.ts` e troque caracteres de lugar (por exemplo, mova um `P` de barricada ou um `L` de armário). Depois rode `npm test`: os testes avisam se algo ficou inalcançável, se uma porta ficou estreita ou se o laço de uma barricada ficou fora de 10 a 16 m.

Para testar sem travar o mouse: `http://localhost:5173/?nolock&seed=1`.

### Ajustar o Carniceiro no Blockbench

O Carniceiro é um modelo do [Blockbench](https://www.blockbench.net) (formato livre, só cubos): `src/assets/modelos/carniceiro.bbmodel`. O jogo lê esse arquivo direto e anima o modelo girando os grupos (ossos) pelo nome.

1. Rode `npm run dev` e abra `http://localhost:5173/?vitrine` — a vitrine mostra só o monstro, com um botão para cada estado, "Andar em círculo", "Mãos da morte" e "Morte (6 s)".
2. Abra o `.bbmodel` no Blockbench, ajuste e salve por cima. A vitrine recarrega sozinha a cada salvamento.
3. Rode `npx vitest run` antes de commitar: os testes avisam se faltou um osso, se passou do limite de cubos ou da altura das portas.

O que pode e o que não pode:

- **Pode** mover, redimensionar, girar, apagar e criar cubos; repintar as texturas; mudar a pose de descanso (o jogo soma a animação à pose salva); criar grupos novos.
- **Não renomeie nem apague** os grupos que o jogo procura pelo nome. A lista está em `src/render/carniceiro/ossos.ts`: `base`, `tronco_*`, `peito_*`, `pescoco_*`, `cabeca_*`, `queixo_*`, `ombro_*`, `cotovelo_*`, `mao_*` (para `topo`, `esq` e `dir`) e `morte_*` (as seis mãos da cena de morte, que ficam encolhidas fora dela). Se um sumir, o jogo segue sem aquela parte e avisa no console.
- Grupos que começam com `mecha_`, `tira_`, `dedo_` e `polegar_` são opcionais: cabelo e tiras balançam sozinhos, dedos fecham. Pode criar mais com o mesmo prefixo (uma mecha pode ter um filho terminado em `_ponta`).
- **São duas texturas do mesmo tamanho**: a 1ª é a cor; a 2ª (`carniceiro_brilho`) é o que brilha no escuro — pinte nela só os olhos e o que deve acender, o resto fica preto.
- A frente do modelo é o norte do Blockbench; 16 unidades = 1 m; mantenha o topo da cabeça abaixo de 2,2 m no arquivo. No jogo ele se ergue uns 45 cm acima disso e se abaixa sozinho para passar sob as portas (2,3 m).
- Só cubos: malhas (mesh), locators e outros tipos de peça o jogo não lê. Se o arquivo tiver uma, o Carniceiro aparece só como gosma, sem os corpos, e o console do navegador (F12) diz qual peça tirar.
- O jogo usa sempre a 1ª textura como cor e a 2ª como brilho, em todos os cubos; ignora "inflate", rotação de UV por face e uma 3ª textura. Um cubo novo precisa ter textura nas faces para aparecer.

`npm run modelo:carniceiro` gera o modelo inicial de novo e **se recusa a sobrescrever** o arquivo (só com `--force`): depois de ajustar à mão, não rode com `--force`, ou o ajuste se perde.

### Ajustar o Retorcido no Blockbench

O Retorcido também é um modelo do Blockbench: `src/assets/modelos/retorcido.bbmodel`, em pé e reto na pose de descanso, com uma lâmina de foice no lugar da cabeça. A vitrine dele é `http://localhost:5173/?vitrine=retorcido` (um botão por estado, inclusive "Ceifada"). Valem as mesmas regras do Carniceiro (só cubos, frente = norte, 16 unidades = 1 m, salvar por cima), com estas diferenças:

- Os grupos que o jogo procura estão em `src/render/retorcido/ossos.ts`: `quadril`, `coluna`, `peito`, `pescoco`, `cabeca`, `lamina`, `lamina_ponta` e, para `esq` e `dir`, `braco_*`, `antebraco_*`, `mao_*`, `perna_*`, `canela_*`, `pe_*`. Os `dedo_*` são opcionais.
- A lâmina inteira está no grupo `lamina`: gire ou redesenhe à vontade. No arquivo ela aponta para a frente; o jogo a levanta e abaixa girando `pescoco` e `cabeca`.
- **Não gire os grupos animados** (todos os da lista acima, menos `lamina` e `lamina_ponta`): para entortar um braço ou o tronco, gire os cubos dentro do grupo. O console avisa se um deles estiver girado.
- Mover o pivô de um grupo muda onde a junta fica no jogo. **Não mude o comprimento das pernas** (coxa de 8 unidades, canela de 7,68): os passos são calculados com essas medidas, e os pés afundariam ou flutuariam.
- É uma textura só (`retorcido.png`), sem a de brilho.
- Se o arquivo não puder ser lido, os Retorcidos ficam invisíveis e o console (F12) diz o motivo.

`npm run modelo:retorcido` gera o modelo inicial de novo e também se recusa a sobrescrever sem `--force`.

**Lâmina Mortal.** É uma variação do Retorcido com uma lâmina no lugar de cada mão: `src/assets/modelos/lamina-mortal.bbmodel` (`npm run modelo:lamina` gera o inicial). Segue as mesmas regras e os mesmos grupos; não tem `dedo_*`, as lâminas ficam dentro de `mao_esq` / `mao_dir` e os grupos `garra_esq` / `garra_dir` (opcionais) marcam as pontas. Na vitrine do Retorcido, o botão "Lâmina Mortal" troca o modelo, e há os estados "Fugindo" e "Descansando". No jogo há uma por andar: tem o dobro da vida (80), cada golpe tira 2 barras, e com metade da vida ou menos ela foge do jogador; depois de 3 s sem ser vista de perto, deita e recupera 6 de vida por segundo até encher (chegar perto a levanta antes).

**A voz deles.** Os Retorcidos urram grave, um grito rasgado de peito com um rosnado embaixo; a Lâmina Mortal urra mais fundo ainda, com duas vozes em trítono e um anel de aço no meio. Gritam ao acordar, ao dar o bote, ao levar tiro e, perseguindo alguém, a cada 2,2 a 4,2 s, então dá para ouvi-los chegando; ao cair, a voz afunda num gorgolejo. Os gritos alcançam mais longe que os outros sons, e os passos ficaram mais altos. Tudo é sintetizado em `src/sfx.ts` (`retGrito`, `lamGrito`, `retAgonia`); `npm run sons` grava todas as versões em `demo-musica/retorcidos.wav`.

### O Zelador (o segundo pesadelo)

Um homem alto de macacão de faxineiro rasgado, a cabeça amarrada num pano velho com uma mancha de sangue no lugar de cada olho, arrastando uma espada enorme. No menu, `PESADELO: …` escolhe quem caça no NOVO JOGO; na sala do multiplayer, quem está do lado do pesadelo troca no botão `PESADELO: …`.

- **Modelo:** `src/assets/modelos/zelador.bbmodel` (`npm run modelo:zelador` gera o inicial; não rode de novo depois de editar no Blockbench, ele não sobrescreve sem `--force`). Valem as mesmas regras do Carniceiro: 16 unidades = 1 m, frente para −z, grupos com os nomes `quadril, tronco, peito, cabeca, braco_/antebraco_/mao_/perna_/canela_/pe_ esq|dir, espada, espada_ponta` e sem rotação (gire os cubos dentro deles; só `espada` pode estar inclinada). `espada_ponta` marca a ponta da lâmina: o jogo a usa para apoiar a espada no chão.
- **Vitrine:** `http://localhost:5173/?vitrine=zelador` mostra cada animação.
- **Regras:** anda um pouco mais devagar que o Carniceiro e não usa armários nem teto. Segurando o botão direito (ou Q) a espada vai para o chão: ele anda mais devagar ainda, o mouse gira 45%, e cada quadrado por onde passa fica com arame (até 60 quadrados, 45 s cada). Quem pisa no arame em pé faz barulho e anda à metade da velocidade por 0,6 s (no máximo uma vez por segundo); agachado passa em silêncio. Com a espada no chão, o clique solta a **rajada farpada**: arame vermelho corre em linha reta numa faixa de 2,5 m de largura (o quadrado da linha e um de cada lado), 1 m a cada 0,12 s, até 20 m ou o primeiro obstáculo no meio da faixa, tira 1 barra de quem estiver no quadrado em que ele sobe (depois de 8 s vira rastro comum), e no fim levanta uma parede de arame de 5 m de largura, do chão ao teto, por 8 s (bloqueia a passagem e os golpes, não a visão nem os tiros; nunca fecha em cima de alguém, some quando o próprio Zelador chega a 2 m dela, e **um tiro que acerte qualquer parte dela derruba a parede inteira**). São 2 cargas, 4 s entre uma rajada e outra, 8 s para cada carga voltar. Os números estão no topo de `src/sim/zelador.ts`.
- **A morte:** quando ele mata, a cena dura 6 s: recua o braço e dá um soco no rosto do sonhador (0,45 s), ergue a espada, finca a lâmina no peito (1,7 s) e levanta o sonhador nela; a partir de 3,5 s arames vermelhos entram por todas as bordas da tela, fecham no meio e a imagem escurece até o corte para o preto (5,4 s). Qualquer tecla ou clique pula, como na morte do Carniceiro. No multiplayer a cena (dele e a do Carniceiro) passa só na tela de quem morreu, quando o pesadelo estava a até 2,5 m; o pesadelo segue jogando, e depois da cena o sonhador assiste os colegas até renascer. Os tempos estão em `src/render/zeladorMorte.ts` e as poses (`mataRecua`, `mataSoco`, `mataArma`, `mataFinca`, `mataErgue`) em `src/render/zelador.ts`.
- **Offline:** o jogo o controla (`src/sim/monster.ts`): ronda arrastando a espada, e numa perseguição solta a rajada quando vê o jogador a mais de 4 m (ele enxerga até 15 m). O arame dele não o detém.
- **Sons:** não tem passos nem voz; ouve-se a respiração e a espada raspando o chão (sintetizadas em `src/sfx.ts`).
- **Música:** rock orquestral pesado, **Marcha de Ferro** (ré menor, 100 bpm, 4/4): guitarras em marcha 3+3+2, cordas, coro, tambores e bigornas de aço. Na perseguição a marcha vira uma escalada: a base sobe meio tom a cada dois compassos (ré, mi bemol, mi, depois fá e fá sustenido) e volta a ré no começo do laço, guitarras e cordas em semicolcheias, violinos gritando meio tom, metais em golpes com trítono fora do tempo, um tom que sobe sem parar (glissando de Shepard) por baixo de tudo, e cada compasso mais forte que o anterior. São quatro trechos com o mesmo andamento e tamanho (longe, se aproximando, muito perto, perseguição); cada um soma instrumentos ao anterior e a troca acontece no mesmo ponto do compasso, então a tensão cresce em camadas até a perseguição. É tudo sintetizado em `src/zelMusica.ts`, num Worker, alguns segundos depois de a partida abrir; até a perseguição ficar pronta toca o trecho pronto mais próximo. `npm run musica` grava `demo-musica/zelador.wav` (de longe até a perseguição) para ouvir fora do jogo.

## O que ainda é provisório

- Texturas e móveis são feitos por código. O Carniceiro e o Retorcido já são modelos do Blockbench (gerados por script como ponto de partida, para ajustar à mão); A Mão ainda é feita por código.
- Todos os sons são sintetizados.
- A Mão (segundo inimigo) não está nesta versão.
