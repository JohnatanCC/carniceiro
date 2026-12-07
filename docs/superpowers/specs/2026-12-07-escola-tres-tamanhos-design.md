# Projeto 3 — a escola nova em três tamanhos (e o editor que ela precisa)

Data: 2026-12-07. Base: `2026-12-06-mapa-escola-notas.md` (planta, tamanhos, bloqueio) e as plantas
`mapa/planta-terreo.png` e `mapa/planta-andar-1.png`. O usuário pediu "faça o recomendado": tudo que as notas não
decidem está marcado **(escolha minha)**.

## Por quê

O usuário quer uma escola mais bem planejada, que cresça com o número de jogadores: pequena com 1 sonhador, média com
2 ou 3, grande com 4. Ele mesmo vai posicionar os objetos depois, no editor. Por isso esta parte entrega a **planta**
(paredes, portas, salas, escadas, peças de jogo indispensáveis) e o **caminho de volta** do editor para o jogo.

## Metas

- A escola nova, desenhada a partir das duas plantas, substitui a atual.
- Três tamanhos da mesma planta, feitos fechando alas, com o fechamento visível (entulho), nunca parede invisível.
- A partida usa o tamanho que a sala resolveu (hoje o `Match` ignora esse valor).
- A torre CT com uma escada em espiral (peça nova do motor), aberta só no tamanho grande.
- O editor abre a escola sem perder nada, mostra e edita os fechamentos de cada tamanho e exporta o mapa para virar a
  escola do jogo.

## Fora (não-metas)

- Decorar as salas (carteiras, estantes etc.): é o usuário quem faz.
- O 3º andar: a escada verde fica desenhada e bloqueada.
- Armas corpo a corpo (projeto 4) e objetos do Blockbench (projeto 5).
- Mudar números de equilíbrio (velocidades, danos, tempos).

## Anti-metas

- Um tamanho em que se possa ficar preso, ou em que uma chave caia num lugar fechado.
- Uma ala fechada que pareça parede lisa.
- O convidado montar um mapa diferente do anfitrião.

## A planta

Grade de 64 × 64 células de 1 m, dois andares, mesmos caracteres do formato atual (`LayoutDef`). Norte em cima.

**Térreo.** Anel de salas em volta de um corredor que contorna o pátio.
- Norte: escada noroeste, Depósito, entrada norte (saída 2 da partida), Salão.
- Oeste: Sala dos Professores ×2, Banheiro ×2 (canto sudoeste).
- Leste: Sala de Aula ×2, escada sudeste.
- Sul: Recepção, Saguão com a saída principal, Enfermaria (com o kit médico fixo).
- Pátio com entradas ao norte e ao sul; no canto sudeste dele, a torre CT.

**Andar de cima.**
- Norte: escada noroeste, Equipamentos do Laboratório, Laboratório de Química, Reserva da Biblioteca, Biblioteca.
- Oeste: Sala de Aula ×2, Banheiro ×2.
- Leste: Sala de Aula ×2; no canto sudeste chega a escada sudeste, e dali sai a escada verde (3º andar), bloqueada.
- Sul: Sala de Música, vão sobre o Saguão (pé-direito duplo), Vestiário.
- O pátio é vazado. **(escolha minha)** Uma passarela no andar de cima liga o topo da torre CT ao corredor.

**Peças de jogo que eu ponho (escolha minha).** O suficiente para jogar já: portas, janelas, barricadas, lâmpadas,
armários do Carniceiro e gavetas/armários de busca (ao menos `chaves + 3` por tamanho, espalhados pelas salas abertas).
Mobília decorativa fica para o usuário.

**Nomes de marcas.** Mantenho os nomes que os testes usam (`spawn`, `exit`, `escadaNO_topo`, `escadaSE_topo`, …) com
posições novas; testes que dependem de coordenadas da escola velha são atualizados para a nova.

## Os tamanhos

| Tamanho | Aberto |
|---|---|
| **Grande** | Tudo: os dois andares, as duas escadas, a torre CT. |
| **Médio** | O térreo inteiro. Em cima, só as alas oeste e sul; escada noroeste aberta. Ala norte, ala leste, escada sudeste e torre fechadas. Cerca de 60% da área andável do grande. |
| **Pequeno** | Só o térreo. Escadas e torre fechadas; Salão e as duas salas de aula do leste fechados. |

**Escolhas minhas:**
- **Como se fecha.** O `LayoutDef` ganha `closed`: por tamanho (`medio`, `pequeno`), uma lista de retângulos
  (andar, x0, z0, x1, z1). Montar um tamanho = dentro dos retângulos tudo vira parede (`#`), menos o vazio (`~`), que
  continua vazio; e cada célula fechada que era passagem e encosta numa célula aberta de fora vira **entulho** (`R`).
  Rampas inteiras dentro de um fechamento somem; zonas e marcas lá dentro também. Assim navegação, IAs, armários e
  saque nem enxergam a ala fechada, e quem olha vê entulho tapando portas e corredores.
- **O corredor leste do térreo fica aberto no pequeno.** Só as salas fecham; o anel em volta do pátio continua inteiro
  (o laço é o que dá perseguição boa).
- **Entulho é o único visual de bloqueio** nesta parte. Porta acorrentada e barricada pregada ficam para depois.
- **Grande = o mapa sem fechamentos.** Não há lista para ele.
- **O jogo de 1 jogador (NOVO JOGO) usa a escola grande.** A regra 1/2–3/4 das notas é da partida em sala, e o
  Carniceiro de IA foi afinado num mapa de dois andares. Na sala, 1 sonhador → pequeno, como pedido.
- **Saque por tamanho.** A partida já usa `assignMatchLoot` (chaves em salas diferentes, alternando andares). Com um
  andar só ele continua valendo; o teste garante que há gavetas bastantes em cada tamanho.
- **Retorcidos num andar fechado.** Hoje são 4 por andar; num andar sem salas abertas não nasce nenhum (sem mudar o
  número nos andares abertos).
- **O mesmo mapa nos dois lados.** O tamanho resolvido vai na mensagem de início da partida; anfitrião e convidado
  montam `buildMap(seed, ESCOLA, { …, size })`.

## A torre CT e a escada em espiral

**Escolhas minhas:**
- A rampa ganha um segundo tipo: `spiral`, com centro, raio interno/externo, ângulo de partida e **3/4 de volta**
  subindo do térreo ao andar de cima. A altura vem do ângulo. Uma volta inteira não cabe: a saída de cima ficaria em
  cima da entrada de baixo, e o formato só guarda uma altura por célula.
- Torre de 6 × 6 com parede, miolo de 2 × 2 maciço e um anel de 12 células: 9 são degraus, 3 são o patamar de baixo
  com a porta. O topo sai por um vão na parede para a passarela do andar de cima.
- Entre o último degrau (altura 3,5 m) e o patamar (0 m) o degrau alto já impede passar (`STEP`); o desenho põe um
  guarda-corpo ali.
- `rampHeight` passa a receber `(x, z)`; a rampa reta continua igual. Navegação, corpo e desenho usam a altura do novo
  tipo sem caso especial além disso.

## A escada verde

**Escolha minha:** desenhada como o começo de um lance que sobe do patamar da escada sudeste no andar de cima, com
entulho no pé. Não é rampa de verdade (não há 3º andar); ninguém entra nela em nenhum tamanho.

## O editor

O editor recebe só o que esta planta precisa. **Escolhas minhas:**
1. **Abrir a escola sem perder nada.** Hoje "copiar a escola" perde a saída 2, as marcas, o kit médico fixo, os
   fechamentos e partes do visual. A ida e a volta (`fromLayout` → `toLayout`) passam a devolver o mesmo `LayoutDef`.
2. **Exportar.** Um botão baixa o mapa como `escola.json`. A escola do jogo passa a morar em `src/sim/escola.json`:
   o usuário posiciona os objetos, exporta, e o arquivo substitui o da escola (anfitrião e convidado têm o mesmo
   mapa porque ele vem no código, não no navegador).
3. **Tamanhos no editor.** Um seletor Grande/Médio/Pequeno: o editor mostra as alas fechadas daquele tamanho
   (sombreadas, com o entulho que vai surgir) e tem uma ferramenta para desenhar/apagar retângulos de fechamento.
   A validação avisa se a nascença, a saída, o kit médico ou gavetas de menos caem dentro de um fechamento.
4. **Painel sobreposto.** Em janelas estreitas o inspetor cobre a busca: o painel passa a rolar/encolher sem cobrir.
5. **A espiral no editor.** Aparece e é preservada; colocar uma espiral nova fica fora (só a torre CT usa).

## Abordagens

1. **Uma planta com fechamentos por tamanho** (escolhida): um desenho só, três montagens. Corrigir a planta corrige
   os três tamanhos; o editor edita uma coisa só.
2. Três layouts separados: liberdade total por tamanho, mas três cópias que divergem na primeira correção, e o usuário
   teria que decorar três vezes.
3. Gerar os tamanhos cortando por andar/ala fixos no código: sem dados novos no formato, mas o usuário não consegue
   ajustar no editor e o código fica preso a esta planta.

## Testes que provam

- Cada tamanho monta sem erro; nascença, saída(s), marca do Carniceiro e kit médico ficam em lugar aberto e
  alcançável a partir da nascença.
- Toda sala aberta é alcançável a pé a partir da nascença; nenhuma célula de ala fechada é.
- Médio fica entre 50% e 70% da área andável do grande; pequeno abaixo do médio.
- Escada noroeste sobe no grande e no médio; a sudeste e a torre só no grande; a escada verde nunca.
- Há gavetas abertas para `chaves + 3` (até 5 chaves) em cada tamanho; as chaves só caem em gavetas alcançáveis.
- Espiral: a altura sobe sem saltos maiores que `STEP` ao longo dos degraus; do topo se anda até a passarela; do
  patamar não se sobe "por trás".
- A partida monta o tamanho da sala; o convidado monta o mesmo mapa.
- Editor: ida e volta da escola devolve o mesmo `LayoutDef`; exportar gera JSON que o `parseLayout` aceita; o seletor
  de tamanho mostra os fechamentos.

## O que fica para quem constrói

Coordenadas exatas das salas (fiéis às plantas), posição das portas, janelas e barricadas, o desenho dos degraus da
espiral e do guarda-corpo, o formato exato do `closed` no `EditMap`, onde fica o botão de exportar.
