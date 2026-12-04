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

## Estrutura

- `src/sim/` — regras puras, sem gráficos: `map.ts` (escola em grade), `nav.ts` (caminhos e visão), `game.ts` (jogador), `monster.ts` (IA do Carniceiro). Os números de balanceamento ficam no topo de `game.ts` e `monster.ts`.
- `src/render/` — mundo 3D gerado a partir da grade, luz das lâmpadas pré-calculada, névoa, Carniceiro.
- `src/audio.ts`, `src/hud.tsx`, `src/App.tsx` — som, interface e telas.
- `tools/gen_sfx.py` e `tools/gen_musica.py` — geram os sons (Python com numpy, scipy, soundfile e ffmpeg).
- `docs/` — documento de design e plano.

Para testar sem travar o mouse: `http://localhost:5173/?nolock&seed=1`.

## O que ainda é provisório

- Texturas, móveis e o Carniceiro são feitos por código; trocar por modelos e texturas reais é o próximo passo visual.
- Todos os sons são sintetizados.
- A Mão (segundo inimigo) não está nesta versão.
