# O Retorcido no Blockbench, com lâmina de foice — desenho

Aprovado pelo usuário em 2026-12-07 ("Sim, siga").

## Intenção
O Retorcido passa a ser um modelo do Blockbench que o usuário ajusta ("você gera, eu ajusto"), com uma lâmina curva
de foice no lugar do pedaço de carne da cabeça, e ganha um ataque de perto com ela: a ceifada.

## Objetivos
- `src/assets/modelos/retorcido.bbmodel` gerado por `scripts/modelos/retorcido.mjs` (recusa sobrescrever sem `--force`).
- Mesmo corpo de hoje: fino, curvado, membros longos, tiras escuras no tronco. No pescoço, uma lâmina de foice (~0,8 m).
- A animação de hoje (molas, passos com IK sem escorregar, trancos) continua valendo e passa a mover os ossos do modelo.
- Ceifada: perto do sonhador ele recua a lâmina e corta em arco à frente.
- Vitrine `?vitrineRetorcido` com botão para a ceifada; README explica os ossos.

## Não objetivos
- Mudar a IA fora da ceifada; mudar A Mão ou o Carniceiro; animações feitas no Blockbench (o jogo anima por código).

## Anti-objetivos
- Arquivo ilegível derrubar o jogo (cai num modelo vazio com erro no console, como o Carniceiro).
- Quebrar partidas em rede: o estado novo entra no FIM da lista `TSTATES`.

## Abordagens
1. **Manter o esqueleto de animação atual e copiar para os ossos do modelo (escolhida).** As juntas `Object3D` de
   `twisted.ts` continuam sendo animadas como hoje; as primitivas somem; a cada quadro cada osso do modelo recebe a
   rotação da sua junta (mudança de base fixa: frente −z do Blockbench, membros modelados pendurados). As posições das
   juntas vêm do arquivo, então mover um pivô no Blockbench vale no jogo. Risco baixo: os testes de pés/passos seguem.
2. Reescrever a animação direto nos ossos (como o rig do Carniceiro): mais limpo, mas refaz 300 linhas já testadas.
3. Só trocar a cabeça por primitivas de lâmina: não entrega o modelo ajustável.

## Ceifada (simulação)
- Estado novo `ceifar` (último de `TSTATES`). Entra de `chase` ou `dodge` com o alvo a menos de `SLASH_FROM = 1.8` m,
  mesmo andar e linha de visão; emite `twistedSlash`.
- `SLASH_WIND = 0.35` s virando para o alvo; no instante 0,35 s acerta quem estiver a até `SLASH_R = 1.6` m e dentro de
  um cone de ~120° à frente: `damage(id, 1)` e `twistedHit`. O golpe termina em `SLASH_TIME = 0.6` s e ele vai para
  `recover` (1,5 s se acertou, 0,9 s se errou). Tiro durante a ceifada o faz recuar como sempre.
- O bote longo continua igual.

## Deixado ao construtor
Formato exato da lâmina e das texturas; poses da ceifada; som (sintetizado em `sfx.ts`).
