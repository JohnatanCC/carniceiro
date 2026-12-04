# A Mão — design

## Por quê
Um segundo perigo que **atrapalha o caminho** do jogador e **entrega a posição dele ao Carniceiro**. Não mata, não tira vida: custa tempo e chama o monstro.

## Abordagens consideradas
1. **Evitar (escolhida pelo usuário):** mãos fixas em paredes e chão; o jogador desvia com habilidade (agachado ou lanterna).
2. Perseguir: mão que se move atrás do jogador — rejeitada, competiria com o Carniceiro.
3. Bloquear recursos: mão que tranca barricadas e janelas — rejeitada por ora; tira opções de fuga sem jogo de habilidade.

## Regras (aprovadas)
- **Pontos:** cerca de 20 candidatos (vãos de porta, corredores junto à parede, células ao lado de janelas e barricadas), a pelo menos 4 m um do outro, nunca a menos de 8 m do início nem da saída. **6 ativas** por vez.
- **Troca:** a cada 60–90 s uma mão escondida, a mais de 10 m do jogador, muda para um ponto livre a mais de 12 m do jogador.
- **Pistas:** escondida = rachadura/poça escura; arranhar audível a até 6 m. A até 4 m os dedos saem (`emerging`).
- **Agarrão:** jogador a até 0,8 m, andando ou correndo (não agachado, não pulando) → preso 1 s (1,4 s se corria). Barulho de raio 30 m (`kind: 'hand'`), o Carniceiro investiga. Sem dano. Depois a mão recua e se muda para outro ponto longe.
- **Evitar:** agachado não é agarrado. Lanterna apontada (ângulo horizontal, cos ≥ 0,9) a até 6 m, com linha de visão, por 1,5 s → a mão recua e some por 25 s, depois volta ao mesmo ponto.
- **Preso:** sem andar, ações canceladas; pode olhar. HUD mostra "Preso!" e a câmera treme.
- **Visual por código:** braço magro e pálido, dedos longos, saindo de uma poça escura (chão) ou rachadura (parede).
- **Vitrine:** `?vitrine=mao`.

## Decisões minhas (o construtor pode seguir)
- Mãos de parede ficam a 0,35 m da face da parede: num corredor de 3 m, o meio é seguro; encostar na parede não.
- Mãos de chão ficam nos vãos de porta e nas células de pouso de janelas/barricadas — essas são as que "fecham o caminho".
- A lanterna entra na simulação como `Input.light` (vem de `controls.flashlight`); a mira usa o `yaw` que já existe.
- Sons do arranhar e do agarrão gerados por código no `AudioEngine` (não há arquivo .ogg para eles).
- RNG próprio e determinístico por semente.

## Fora do escopo
Dano, telecinese, espinhos, bloquear barricadas (ideias antigas de `docs/design.md`).
