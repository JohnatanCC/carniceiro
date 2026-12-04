# O Retorcido e a escopeta — design

## Pedido do usuário (fixo)
- Humanoide distorcido, **adormecido no chão**, geralmente em salas. Chegar perto **acorda** e ele **persegue**.
- Levou tiro: **recua um pouco** e fica **desviando** até achar uma boa oportunidade de dar o **bote**.
- **40 de vida**. Não morre: fica **nocauteado** no chão e **volta após 2 minutos**.
- **7 salas por andar; 4 sorteadas por andar** recebem um (8 no total).
- **Escopeta de 2 tiros** (cano duplo), **1 s para recarregar**, o jogador começa com **12 tiros**, e **cada busca garante 1 cartucho**.

## Visual
Original, inspirado só no clima das referências (sem copiar criaturas de outro jogo): corpo nu, magro e curvado, membros longos demais, cabeça substituída por uma massa de carne alongada que pende para a frente, faixas escuras amarrando o tronco. Tudo por código.

## Decisões minhas (recomendadas)
- **Dano:** tiro de escopeta em cone (±0,12 rad), alcance 15 m, com linha de visão. Dano 24 até 4 m, caindo linearmente até 8 a 15 m. De perto, os 2 canos (48) nocauteiam.
- **Barulho:** o tiro faz barulho de raio 35 m: o Carniceiro ouve e investiga; Retorcidos dormindo a até 20 m acordam.
- **Carniceiro:** a escopeta não o fere, mas um acerto a até 8 m o atordoa 0,8 s.
- **Acordar:** a até 4 m (2 m agachado), ou por barulho alto perto.
- **Perseguir:** 3,6 m/s (mais rápido que andar, mais lento que correr).
- **Recuar:** após levar tiro, 0,6 s para trás (até ~1,5 m).
- **Desviar:** passos laterais a 3–5 m do jogador por 1,5–4 s. Dá o bote quando a arma está vazia/recarregando, quando o jogador está de costas, ou quando o tempo acaba.
- **Bote:** 0,4 s de preparo e avanço a 7 m/s por até 4 m. Acerta a 1 m: **1 barra** de dano.
- **Nocaute:** cai; após 120 s levanta com vida cheia, persegue se vê o jogador, senão volta a dormir no seu lugar.
- **Munição:** 2 no cano + 10 de reserva (12). Toda busca (gaveta ou armário) dá +1 cartucho além do item.
- **Controles:** botão esquerdo atira, **R** recarrega (atirar com a arma vazia também recarrega).
- **Posição:** célula livre da sala a ≥ 2 m das portas e ≥ 8 m do início.

## Fora do escopo
Mira para cima/baixo no tiro (só horizontal), animação de corpo ragdoll.
