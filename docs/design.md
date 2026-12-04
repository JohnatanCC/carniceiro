# O Carniceiro — Documento de Design (MVP)

Jogo de terror psicológico em primeira pessoa, single-player, em React. Inspirado na Draga (The Dredge) de Dead by Daylight e na estética de Silent Hill. Não é um jogo de DBD: é um jogo sobre a Draga, com o estilo de DBD, em primeira pessoa.

## Intenção
O jogador está sozinho numa escola abandonada, caçado por uma criatura de escuridão com partes humanas e animais que se move por armários. Precisa achar 3 chaves e escapar. A tensão vem de não saber onde a criatura está, e do medo de abrir armários e virar corredores.

## Objetivos
- Um inimigo (o Carniceiro) que seja realmente assustador e que pegue o jogador quando ele menos espera, mas de forma justa.
- Mecânicas de DBD em primeira pessoa: armários, trancas, janelas/barricadas para pular, skill checks, estados de vida.
- Clima de Silent Hill: escola bagunçada, não totalmente escura, desconforto ao virar corredores.

## Fora do escopo (MVP)
- Multiplayer.
- A Mão (a Entidade): telecinese, espinhos e bloqueios ficam para a fase 2.
- Mapa procedural, múltiplas saídas, outras formas de escapar além da porta com 3 chaves.

## Anti-objetivos
- Morte que pareça injusta ou sem aviso. Todo ataque tem um sinal que o jogador pode ouvir ou ver, mesmo que curto.
- Um Carniceiro que "sabe" onde o jogador está o tempo todo.

## Escolhas de construção
- **Stack (decisão minha):** React + TypeScript + React Three Fiber, a mesma base dos outros jogos de terror do usuário.
- **IA do Carniceiro (decisão do usuário): híbrida.** Percepção manda no comportamento normal; um "diretor" leve só ajusta o ritmo.

## Abordagens consideradas
- A) Percepção pura: justo, mas pode ficar previsível ou ausente.
- B) Diretor que trapaceia: sustos bem cronometrados, mas parece injusto.
- **C) Híbrido — escolhida pelo usuário.**

## O Carniceiro (comportamento)
- **Patrulha:** anda pelo mapa o tempo todo.
- **Interesse:** ele registra os lugares onde vê o jogador com frequência (contador por zona, que decai com o tempo). Entende que o jogador quer algo ali e passa a patrulhar essas zonas.
- **Percepção:** visão (cone + distância), audição (passos correndo, vidro quebrado, abertura de gavetas/armários, ação de cura) e memória curta do último ponto visto.
- **Teleporte por armários:** se ficar muito tempo sem achar o jogador, pode escolher se teletransportar entre armários (o jogador não vê o destino).
- **Ao pegar uma chave:** o Carniceiro se teletransporta para perto do jogador, num armário ou no teto, para dar o bote quando ele sair de uma sala.
- **Diretor leve:** se faz tempo sem tensão, empurra o Carniceiro para uma área próxima do jogador, sem revelar a posição exata.

### Regras do armário (do usuário)
- Ao entrar num armário, ele treme levemente.
- Pode ficar até 10s; se passar de 5s, sai névoa escura pelas frestas e um grunhido alto.
- Se o jogador estiver perto, o Carniceiro sai com tudo e inicia a perseguição.
- **Tranca:** o jogador acha objetos pequenos para trancar armários. Armário trancado com o Carniceiro dentro: +2,5s para sair, e a tranca quebra por completo.

### Teto
O Carniceiro pode ficar escondido no teto e dar o bote quando o jogador estiver perto.

## Jogador
- **Vida:** 4 barras. Golpe do Carniceiro tira 2. Com 2 barras ele fica ferido. Com 2 ou 1 barras, um golpe do Carniceiro mata, com animação de morte e jumpscare especiais. (Ataque da Mão tira 1 barra — fase 2.)
- **Kit médico:** cura completamente, 4 cargas, 4s por barra, 16s no total. Pode carregar um equipamento por vez e quantos objetos de tranca quiser.
- **Skill checks** estilo DBD durante a cura e algumas ações.
- **Movimentos:** correr, pular janelas e barricadas como no DBD.

## Mundo
- Escola abandonada, bagunçada, estilo Silent Hill: névoa, iluminação baixa, mas legível.
- **Vidro quebrado** em alguns pontos: pisar faz um som que o Carniceiro ouve.
- **Gavetas e armários interativos** para procurar chaves.
- **Saída:** uma porta que exige 3 chaves espalhadas pelo mapa.

### Mapa (do usuário)
- Escola grande, 2 andares, planta quadrada: um anel de corredores em volta de um pátio central ("praça"), com salas no lado de fora do anel e escadas em cantos opostos. Inspiração de estrutura: a escola de Silent Hill 1. A planta é original, não uma cópia.
- Partes desabadas bloqueiam trechos de corredor e algumas salas; o jogador precisa achar rotas alternativas (pelo outro andar, pelo pátio, por dentro de salas com duas portas, por janelas).
- Foco em um único mapa bem construído.

### Visual (do usuário)
- Realista dentro das limitações: low-poly bem feito, no espírito da era PS2 (geometria simples, texturas boas e sujas, iluminação forte e localizada).
- Névoa "realista" e de curto alcance, para uma ambientação sufocante.
- Referência de iluminação e clima: a versão de Dead by Daylight da escola de Silent Hill — poucas luzes fortes (lâmpada fluorescente, poste) criando ilhas de luz no escuro, névoa visível no feixe de luz, chão molhado e sujo, sangue e massas de carne junto aos armários. Meta: esse clima, não essa fidelidade gráfica.

### Áudio (do usuário)
- Ambiente: `ambiente_B_pulso_v2` (loop 0:10–1:10); volume e abafamento sobem com a proximidade do Carniceiro.
- Perseguição: `perseguicao_B_galope_v2` (10s de entrada + loop de 60s), entra de imediato quando ele vê o jogador.
- Os gritos e urros são a voz do Carniceiro.
- Demais efeitos são criados junto com cada mecânica.

## Decisões minhas (marcadas para revisão)
- **Salas jogáveis:** cerca de 12 salas com interior no MVP (6 por andar); as outras portas ficam trancadas ou desabadas. A escola parece grande, mas o trabalho de construção cabe no escopo.
- **Salas com função:** vestiário cheio de armários (o "ninho" do Carniceiro), sala de música com piano, enfermaria (kits médicos), sala dos professores e biblioteca (gavetas para chaves).
- **Pátio:** atalho entre os lados do anel, com névoa mais densa, vidro quebrado e nenhum armário para trancar — rápido, mas exposto.
- **Névoa:** névoa de distância exponencial + camadas de névoa animada que se movem devagar + lanterna do jogador iluminando a névoa. Névoa volumétrica de verdade fica fora (pesada demais para navegador).
- **Assets:** estrutura, armários, gavetas, névoa e fumaça por código; texturas e objetos de cenário de bibliotecas gratuitas; Carniceiro quase todo de fumaça por código, com poucos membros e rostos modelados no Blockbench. Primeira versão jogável em caixas cinzas.
- Tamanhos e tempos do Carniceiro (cone de visão, raio de audição, cooldowns de teleporte, decaimento do interesse) começam como valores simples e serão ajustados jogando.
- Nome: Carniceiro (a Draga) e A Mão (a Entidade), como o usuário escolheu.

## Deixado para o construtor
Layout exato do mapa, números de ajuste fino, modelos e animações, sistema de áudio e organização do código.

## Fase 2 (depois do MVP)
A Mão: manifesta-se em objetos, telecinese, espinhos que causam dano ao passar, e foco em bloquear os recursos de fuga do jogador durante as perseguições.
