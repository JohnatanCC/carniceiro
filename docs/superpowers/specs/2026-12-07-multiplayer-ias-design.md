# Multiplayer 2.3 — os Retorcidos e a Mão na partida

Data: 2026-12-07. Base: `2026-12-06-multiplayer-partida-notas.md` ("Os Retorcidos e a Mão continuam na escola,
controlados pela IA, não jogáveis") e as partes 2.1/2.2 no `main`. O usuário pediu "faça o recomendado": tudo que as
notas não decidem está marcado **(escolha minha)**.

## Por quê

No modo de 1 jogador a escola é perigosa mesmo longe do Carniceiro: Retorcidos dormem nas salas e mãos saem das
paredes. Na partida ela está vazia além do pesadelo. Trazer as duas IAs devolve esse perigo aos sonhadores e dá ao
pesadelo pistas (a mão que agarra faz barulho).

## Metas

- Os Retorcidos (4 por andar) e a Mão (6) existem na partida, com as mesmas regras do modo de 1 jogador, agindo sobre
  todos os sonhadores.
- O anfitrião simula; os convidados veem e ouvem tudo igual.
- O modo de 1 jogador continua igual (mesmos testes passando).

## Fora (não-metas)

- IAs jogáveis; novos inimigos; mudar números de equilíbrio das IAs.

## Abordagens

1. **Tirar as IAs do `Game` e pôr atrás de uma "arena" com vários alvos** (escolhida): `Hands` e `TwistedPack` passam a
   falar com uma interface pequena (mapa, navegação, eventos, barulho e a lista de alvos com o que podem sofrer). O
   `Game` de 1 jogador vira uma arena com um alvo; o `Match` vira uma arena com os sonhadores. Uma lógica só.
2. Copiar as IAs para dentro do `Match`: rápido, mas duas cópias divergem na primeira correção.
3. Um `Game` falso por sonhador: as IAs ficariam duplicadas por alvo (6 mãos por sonhador) — errado.

## Escolhas minhas

- **Só sonhadores são alvos.** As IAs ignoram os pesadelos (não perseguem, não agarram, não levam dano deles).
- **Alvo do Retorcido:** acorda com o sonhador mais perto que o veja/esteja ao alcance; persegue o alvo mais perto que
  ele vê (troca de alvo se outro ficar mais perto à vista); desiste após 7 s sem ver ninguém, como hoje.
- **Esquiva do Retorcido:** usa a espingarda e a mira *do seu alvo* para achar a abertura.
- **Golpe do Retorcido:** 1 barra de saúde (como o golpe do pesadelo, com o mesmo tempo de invulnerabilidade); a 4ª
  barra mata, custa uma chance; depois dos espinhos é definitiva.
- **A Mão:** cada mão reage ao sonhador mais perto no seu andar; agarra quem passa andando (não agachado, não pulando),
  segura 1 s (1,4 s correndo) parado; a lanterna de qualquer sonhador de perto a recolhe. O agarrão faz barulho: alerta
  vermelho para os pesadelos (como vidro) e acorda Retorcidos.
- **Tiros:** o tiro de um sonhador fere Retorcidos como hoje (a mesma função de dano).
- **Escondido no armário, preso na captura, morto ou fora:** não é alvo de nenhuma IA.
- **Agarrado pela mão:** parado (a previsão do convidado também), não age, não atira.
- **Sala:** chip `INIMIGOS DA ESCOLA: LIGADO/DESLIGADO` do anfitrião (padrão ligado), como o FOGO AMIGO.
- **Rede:** o mundo leva, a cada snap, os Retorcidos (posição, giro, estado, tempo) e as mãos (ponto, estado). Os
  convidados desenham com as mesmas vistas do modo de 1 jogador. Os eventos de som já existem (`twisted*`, `tstep`,
  `hand*`).

## O que fica para quem constrói

Formato exato dos dados no snap, arredondamentos, a ordem dos passos dentro do `step()`.
