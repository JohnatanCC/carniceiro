# Multiplayer, parte 2.1: o núcleo da partida — design

Data: 2026-12-06. Base: `2026-12-06-multiplayer-partida-notas.md` (regras decididas com o usuário) e o projeto 1
(rede e sala, já no `main`). Este documento cobre só o **núcleo**. Depois vêm 2.2 (poder do Carniceiro e esconder-se
em armários) e 2.3 (IAs na partida).

## Por quê

Hoje a partida em rede só movimenta corpos. O núcleo transforma isso num jogo de verdade: o pesadelo caça, os
sonhadores juntam chaves, abrem as portas e fogem. Ao fim do núcleo dá para jogar uma partida inteira, do início à tela
de resultado, ainda sem o poder do Carniceiro.

## Metas

- Pesadelo: golpe de perto e investida; quebrar barricadas; pular janelas devagar.
- Sonhador: 4 barras de vida, 3 chances de renascer, corpo no chão, espectador por 30 s, renascer longe do pesadelo,
  colega acelera o renascimento no corpo.
- Chaves pessoais; duas portas que contam juntas; contagem de 3 min; espinhos; aura depois dos espinhos.
- Chaves de quem morre de vez caem no chão, com aura.
- Fim da partida, tela de resultado e volta para a sala.
- HUD do sonhador (opção A) e HUD do pesadelo (sem a parte do poder, que vem na 2.2).
- Raio de terror (som em 4 faixas) para o sonhador.

## Não-metas (agora)

- Visão de armários, teleporte, esconder-se em armários, animação exclusiva → 2.2.
- Retorcidos e a Mão na partida → 2.3. No núcleo a partida não tem IA.
- Visual próprio do Carniceiro (Blockbench), mapa em 3 tamanhos (projeto 3). O tamanho escolhido na sala ainda usa a
  escola de sempre.

## Anti-metas

- Quebrar o modo de 1 jogador. Ele continua igual, com os testes atuais passando.
- O convidado ver um mundo diferente do anfitrião (gaveta aberta para um e fechada para outro, barricada em pé para um e
  derrubada para outro).

## Caminho escolhido (A)

O `Match` cresce e passa a ter as regras da partida. As regras que valem nos dois modos saem do `Game` para funções
puras compartilhadas (como já foi feito com `body.ts`): procurar gaveta, derrubar e pular barricada, quebrar
barricada, curar. O `Game` passa a chamar essas funções e continua com o mesmo comportamento.

Considerados e descartados:
- **B)** fazer o `Game` aceitar vários jogadores: ele foi feito em volta de `this.player`; refatoração grande com risco
  para o modo de 1 jogador.
- **C)** escrever as regras do multiplayer do zero: duplica gaveta, chave, barricada e cura.

## Regras do núcleo

### Pesadelo

- Anda sempre a 115% da corrida do sonhador (como no Dead by Daylight). *Escolha minha: 4,6 × 1,15 ≈ 5,3 m/s.*
- **Clique do botão esquerdo:** golpe de perto, alcance ~1,8 m num cone à frente.
- **Segurar o botão esquerdo:** investida a 1,5× por até ~0,6 s, golpeando no fim ou ao soltar.
- Depois de acertar: pausa de 2,7 s. Depois de errar (inclusive bater na parede): 1,5 s. Valores a ajustar jogando.
- Golpe tira 1 barra do sonhador. A 4ª barra mata.
- **Barricada derrubada:** Espaço diante dela quebra (o tempo do Carniceiro atual, `BREAK_TIME`).
- **Barricada derrubada em cima do pesadelo:** atordoa 2 s (como hoje).
- **Janela:** pula mais devagar que o sonhador. *Escolha minha: 1,7 s.*
- Não pega chaves, não procura gavetas, não abre portas.
- Vê as indicações de barulho (ver "Itens").

### Sonhador

- **Rastros de corrida:** correndo, o sonhador deixa arranhões vermelhos brilhantes no chão e nas paredes perto, que
  somem aos poucos em 6 s. *Escolha minha (como no Dead by Daylight): só o pesadelo vê; um a cada ~0,8 m corrido, com
  posição e ângulo um pouco aleatórios.*
- Anda, corre, agacha, pula janelas e barricadas e derruba barricadas como hoje.
- Procura gavetas e armários de busca segurando E, com teste de habilidade.
  - O teste roda na máquina do próprio jogador, que manda acerto ou erro ao anfitrião. *Escolha minha: o atraso da rede
    tornaria o teste injusto; confiamos no cliente por enquanto (tudo é local).*
- Depois de um golpe: corrida de 1,8 s e 1,2 s sem levar outro golpe (como hoje).
- **Morte (com chances):** o corpo fica no chão onde caiu. O jogador vira espectador por 30 s (câmera seguindo outro
  sonhador; clique troca de quem; sem nenhum, a câmera fica sobre o corpo). Depois renasce com 4 barras no ponto livre
  mais longe de todos os pesadelos. Perde uma chance. Continua com as chaves.
- **Colega no corpo:** segurar E no corpo acelera a contagem (*escolha minha: 4× mais rápido*). Se a contagem acabar
  enquanto o colega segura, o morto renasce ali mesmo, ao lado do corpo.
- **Morte sem chances (de vez):** fica "fora" e assiste até o fim. As chaves que carregava caem no chão, num item que
  qualquer sonhador pega com E. A aura dessas chaves aparece através das paredes para os sonhadores. *Escolha minha:
  o pesadelo não vê essa aura.*
- A aura dos corpos aparece para os colegas (das notas).

### Chaves e portas

- Chaves necessárias: as da sala (`resolveKeys`). O mapa sorteia exatamente esse número de chaves nas gavetas, em
  salas diferentes quando der.
- Quem acha a chave fica com ela (cada sonhador carrega as próprias).
- **Duas portas.** A escola ganha uma segunda saída. *Escolha minha: no lado norte do térreo, oposta ao saguão; o
  usuário pode mudar.* Ela é um campo só do multiplayer no layout (opcional); o modo de 1 jogador continua com uma
  saída só e não mostra a segunda. A partida usa sempre a escola (mapas do editor ficam fora por enquanto). Segurar E numa porta coloca uma chave (1,5 s por chave). O contador é único para as duas.
- Com a última chave, as duas portas abrem e começa a contagem de **3 min**. Sonhador que passa por uma porta aberta
  foge e vira espectador.
- **Fim da contagem:** as portas fecham com espinhos. O pesadelo passa a ver a aura de todos os sonhadores dentro. Daí
  em diante toda morte é de vez, mesmo com chances. Quem estava morto esperando renasce normalmente, já com a aura.

### Fim da partida

- Acaba quando não sobra sonhador dentro (fugiu ou fora), ou quando não sobra pesadelo na partida, ou quando não sobra
  sonhador na partida.
- Tela de resultado para todos: cada sonhador com "fugiu" ou "caiu".
- **Vitória é individual para os sonhadores:** quem sai vivo vence; quem cai, perde.
- **O pesadelo vence se eliminou pelo menos 3 sonhadores.** *Escolha minha: com menos de 3 sonhadores na partida, o
  pesadelo precisa eliminar todos.* Com 2 pesadelos, a vitória é dos dois juntos.
- *Escolhas minhas:* se o último pesadelo sai, quem está dentro conta como fugido. Sonhador que sai da partida
  deixa as chaves no chão (como na morte de vez) e aparece como "saiu", sem contar para nenhum lado.
- Depois da tela, todos voltam para a sala, com "pronto" desmarcado.

### Itens: dois espaços (decidido)

- Cada sonhador tem dois espaços: **arma principal** (hoje só a espingarda) e **item secundário** (hoje só o kit médico).
- *Escolha minha:* todo sonhador começa com a espingarda, como no modo de 1 jogador; cartuchos vêm das buscas. O kit
  médico se acha nas gavetas e armários de busca. Trancas ficam fora até a 2.2.
- **Espingarda:** acerta o pesadelo e o atordoa como hoje. Atirar **não** cria indicação visual para o pesadelo, mas ele
  ouve o tiro (som posicional).
- **Fogo amigo** ligado por padrão: um tiro que acerta outro sonhador tira 1 barra dele (e pode matar). *Escolha minha:
  vira uma opção da sala, "Fogo amigo: ligado/desligado", só o anfitrião muda.*
- **Cura:**
  - com kit médico: 4 s por barra (como hoje), em si mesmo ou num colega perto; gasta a carga de quem cura;
  - sem kit: só num colega perto, 8 s por barra (4 s a mais);
  - durante a cura os testes de habilidade aparecem com mais frequência.
- **Indicação para o pesadelo** (marcador visual + som, por alguns segundos, no lugar): errar teste de habilidade,
  pular janela ou barricada rápido, derrubar barricada. *Escolha minha: vidro também, como hoje.*

### Outras escolhas minhas

- O modo de 1 jogador não muda: o Carniceiro da IA continua tirando 2 barras e com as pausas de hoje. As funções
  puras compartilhadas recebem os números como parâmetro.
- Corpos não se bloqueiam entre si no núcleo (atravessam), como hoje. Bloqueio de corpo fica para depois de jogar.

## HUDs

- **Sonhador (opção A):** equipe no canto superior esquerdo (ícone, 4 barras, bolinhas das chances; "X" e contagem se
  morto; apagado se fora). Chaves no topo ao centro ("CHAVES 2 / 6"). Com a saída aberta, a contagem de 3 min.
  Os dois espaços embaixo (espingarda com cartuchos, kit com cargas), como a HUD de hoje. Mensagens e o prompt de
  interação como hoje.
- **Pesadelo:** sonhadores no canto inferior esquerdo (só o estado). Chaves e contagem no topo. A barra do poder e as
  dicas do poder entram na 2.2.

## Som

- Raio de terror para o sonhador: `public/audio/terror.ogg` em 4 faixas por distância ao pesadelo mais perto
  (32 m / 16 m / 8 m / perseguição), troca com fade curto.
- Perseguição: *escolha minha*: pesadelo correndo, a até 12 m e com o sonhador à vista.
- Sons já existentes (golpe, passos, barricada, vidro, chave) tocados a partir dos eventos do anfitrião.

## Rede

- O anfitrião é a autoridade de tudo. O convidado só prevê o próprio movimento (como hoje).
- Novas entradas no `Input`: segurar o botão esquerdo (investida). O resto já existe.
- O snap passa a levar, por jogador: vida, chances, estado (vivo, morto, fugiu, fora), chaves, contagem para renascer,
  e o estado do golpe do pesadelo (para a animação).
- O estado do mundo (gavetas procuradas, barricadas, chaves no chão, chaves nas portas, contagem, espinhos) precisa ser
  igual em todos. O convidado também precisa dele para prever o próprio movimento (barricada derrubada bloqueia).
- Eventos (sons, mensagens) chegam aos convidados.
- `PROTOCOL_V` sobe para 2.

## O que fica com quem constrói

- Formato exato do snap e de como o mundo chega aos convidados (tudo no snap, ou eventos ordenados + estado completo no
  início), desde que o convidado nunca veja um mundo diferente do anfitrião.
- Como dividir as funções puras tiradas do `Game`.
- Animação do golpe e da investida no `MonsterView` (usar a que existe: windup / lunge).
- Visual do corpo no chão e das auras (pode ser simples: a cápsula deitada, contorno através das paredes).
