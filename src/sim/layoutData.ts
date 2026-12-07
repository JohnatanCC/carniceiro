import type { LayoutDef } from './layout';
import escola from './escola.json';

/*
 * A escola, desenhada em texto: 64×64 células de 1 m por andar. Linha = z (norte em cima), coluna = x.
 *  #  parede         .  chão           D  vão de porta     ~  vazio (pátio visto de cima)
 *  R  entulho        g  vidro quebrado  L  armário do Carniceiro
 *  c  gaveta         C  armário de busca  P  barricada (2 células em linha)   W  janela
 *  k  carteira  t  mesa  s  estante  b  banco  B  cama  p  piano  o  pilastra
 *  f  canteiro com árvore  y  poste de luz (pátio)  x  lixeira  h  bebedouro
 *  a  arquivo/armário baixo  q  vaso com planta  z  sofá  n  balcão/bancada  v  vitrine  e  esqueleto  i  estante de partitura
 *  *  lâmpada quente  +  lâmpada fria   ^  rampa de escada
 */
/** A escola: gerada por scripts/escola/gerar.mjs a partir das plantas, ou exportada pelo editor (botão EXPORTAR). */
export const ESCOLA = escola as unknown as LayoutDef;
