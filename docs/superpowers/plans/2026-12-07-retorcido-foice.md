# Retorcido com foice — plano

**Spec:** docs/superpowers/specs/2026-12-07-retorcido-foice-design.md. Execução inline, TDD, revisão final.

## Restrições globais
- `TSTATES` só cresce no fim. Modelo ilegível não derruba o jogo. 16 unidades = 1 m, frente −z. Nunca `--force` depois de o usuário editar.

## Foco da revisão
- Sonhador escondido/caído no meio da ceifada; alvo atrás dele no instante do corte; outro andar.
- Modelo sem um osso do contrato (osso apagado no Blockbench).
- Retorcido que volta a aparecer (estava longe) no meio da ceifada.
- Partida em rede: convidado vê o estado `ceifar`.

## Tarefas
1. **Simulação** (`src/sim/twisted.ts`, `match.ts`): `TState` + `'ceifar'`; constantes `SLASH_FROM, SLASH_R, SLASH_WIND, SLASH_TIME, SLASH_COS, RECOVER_SLASH_HIT, RECOVER_SLASH_MISS`; evento `twistedSlash`. Testes: entra a <1,8 m e tira 1 barra em 0,35 s; alvo que sai do alcance não leva dano; alvo atrás não leva; tiro interrompe; `TSTATES` termina em `ceifar`.
2. **Modelo** (`scripts/modelos/retorcido.mjs` → `retorcido.bbmodel`; `src/render/retorcido/ossos.ts` com o contrato de nomes). Testes: o arquivo tem todos os ossos do contrato, lâmina à frente e com ~0,8 m, limites de cubos e textura.
3. **View** (`src/render/twisted.ts`): juntas posicionadas pelo arquivo; `SkinnedMesh` por Retorcido; cópia junta→osso; pose/trilha `ceifar` com `twist`. Testes: os existentes; ponta da lâmina varre de um lado ao outro na ceifada; osso faltando não derruba; 1 draw call por Retorcido.
4. **Som e cenas**: `ceifada` em `sfx.ts`; `twistedSlash` em `scene.tsx` e `matchScene.tsx`; botão na vitrine; README.
5. Conferir no navegador, revisão final, merge `--no-ff`.
