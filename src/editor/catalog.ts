/** What the editor offers: the 9 tabs, the drawing tools of Paredes/Pisos, and the items of the other tabs. */
export type TabId = 'paredes' | 'pisos' | 'estrutura' | 'aberturas' | 'mobilia' | 'interativos' | 'luzes' | 'decoracao' | 'jogo';
export type ToolId = 'select' | 'erase' | 'pick' | 'wall' | 'room' | 'gap' | 'unwall' | 'paintwall' | 'tile' | 'area' | 'bucket' | 'unfloor' | 'place' | 'decal' | 'close';
export type Marker = 'spawn' | 'exit' | 'monster';
export interface Item { ch: string; name: string; tab: TabId; sub: string; hint: string; marker?: Marker }
export interface Tool { id: ToolId; name: string; icon: string; hint: string }

export const TABS: { id: TabId; name: string; icon: string }[] = [
  { id: 'paredes', name: 'Paredes', icon: 'wall' }, { id: 'pisos', name: 'Pisos', icon: 'floor' }, { id: 'estrutura', name: 'Estrutura', icon: 'struct' },
  { id: 'aberturas', name: 'Aberturas', icon: 'open' }, { id: 'mobilia', name: 'Mobília', icon: 'chair' }, { id: 'interativos', name: 'Interativos', icon: 'locker' },
  { id: 'luzes', name: 'Luzes', icon: 'bulb' }, { id: 'decoracao', name: 'Decoração', icon: 'deco' }, { id: 'jogo', name: 'Jogo', icon: 'flag' },
];
export const WALL_TOOLS: Tool[] = [
  { id: 'room', name: 'Cômodo', icon: 't-room', hint: 'Clique e arraste: solte para criar as 4 paredes com chão dentro.' },
  { id: 'wall', name: 'Parede', icon: 't-line', hint: 'Clique e arraste uma linha reta de parede.' },
  { id: 'unwall', name: 'Tirar parede', icon: 't-gap', hint: 'Arraste sobre paredes para abrir passagem (vira chão).' },
  { id: 'paintwall', name: 'Pintar parede', icon: 't-brush', hint: 'Escolha um acabamento e arraste sobre as paredes.' },
];
export const FLOOR_TOOLS: Tool[] = [
  { id: 'bucket', name: 'Preencher cômodo', icon: 't-bucket', hint: 'Clique dentro de um cômodo para trocar o piso inteiro.' },
  { id: 'tile', name: 'Ladrilho a ladrilho', icon: 't-tile', hint: 'Clique ou arraste para pintar célula por célula.' },
  { id: 'area', name: 'Área', icon: 't-area', hint: 'Arraste um retângulo para pintar o piso.' },
  { id: 'unfloor', name: 'Tirar piso', icon: 't-erase', hint: 'Arraste para transformar o chão em terreno sólido.' },
];

const I = (tab: TabId, sub: string, ch: string, name: string, hint: string, marker?: Marker): Item => ({ ch, name, tab, sub, hint, marker });
export const ITEMS: Item[] = [
  I('estrutura', 'Escadas', '^', 'Escada', 'Ocupa 8 × 2 e liga os dois andares. Precisa de chão nos dois.'),
  I('estrutura', 'Pilares', 'o', 'Pilastra', 'Coluna de concreto que bloqueia a passagem e a visão.'),
  I('estrutura', 'Vãos', '~', 'Vão aberto', 'Só no 2º andar: buraco no piso, como o céu do pátio.'),
  I('estrutura', 'Ruínas', 'R', 'Entulho', 'Desabamento que fecha a célula.'),
  I('aberturas', 'Portas', 'D', 'Vão de porta', 'Em uma parede: abre passagem com batente. Portas de 2 células ficam melhores.'),
  I('aberturas', 'Janelas', 'W', 'Janela de pulo', 'Em uma parede: o jogador e o Carniceiro pulam por ela.'),
  I('mobilia', 'Sala de aula', 'k', 'Carteira', 'Bloqueia; fileiras viram salas de aula.'),
  I('mobilia', 'Sala de aula', 't', 'Mesa', 'Junte várias para uma mesa grande.'),
  I('mobilia', 'Sala de aula', 'b', 'Banco', 'Assento baixo.'),
  I('mobilia', 'Armazenagem', 's', 'Estante', 'Alta: bloqueia a visão.'),
  I('mobilia', 'Armazenagem', 'a', 'Arquivo baixo', 'Armário baixo encostado na parede.'),
  I('mobilia', 'Armazenagem', 'v', 'Vitrine', 'Alta, de vidro.'),
  I('mobilia', 'Outros', 'n', 'Balcão', 'Junte várias para um balcão longo.'),
  I('mobilia', 'Outros', 'B', 'Cama', 'Cama de enfermaria.'),
  I('mobilia', 'Outros', 'z', 'Sofá', 'Encostado na parede.'),
  I('mobilia', 'Outros', 'p', 'Piano', 'Para a sala de música.'),
  I('mobilia', 'Outros', 'i', 'Estante de partitura', 'Pedestal fino.'),
  I('interativos', 'Esconder', 'L', 'Armário', 'O jogador se esconde; o Carniceiro também. Precisa de chão na frente.'),
  I('interativos', 'Busca', 'c', 'Gaveta', 'Pode ter chave, kit médico ou cadeado. O mapa precisa de 3 ou mais.'),
  I('interativos', 'Busca', 'C', 'Armário de busca', 'Como a gaveta, mais alto.'),
  I('interativos', 'Bloqueio', 'P', 'Barricada', 'Ocupa 2 células em linha. Gire com R antes de colocar.'),
  I('luzes', 'Teto', '*', 'Lâmpada quente', 'Luz amarelada no teto. A força se ajusta no inspetor.'),
  I('luzes', 'Teto', '+', 'Lâmpada fria', 'Luz azulada no teto.'),
  I('luzes', 'Externas', 'y', 'Poste', 'Poste de luz alto, para o pátio.'),
  I('decoracao', 'Plantas', 'q', 'Vaso com planta', 'Enfeite; bloqueia a célula.'),
  I('decoracao', 'Plantas', 'f', 'Canteiro com árvore', 'Para o pátio.'),
  I('decoracao', 'Objetos', 'x', 'Lixeira', 'Enfeite.'),
  I('decoracao', 'Objetos', 'h', 'Bebedouro', 'Enfeite de corredor.'),
  I('decoracao', 'Objetos', 'e', 'Esqueleto', 'Para o laboratório.'),
  I('decoracao', 'Chão', 'g', 'Vidro quebrado', 'Faz barulho quando pisado.'),
  I('jogo', 'Pontos', 'spawn', 'Início do jogador', 'Onde a partida começa (térreo). Gire no inspetor.', 'spawn'),
  I('jogo', 'Pontos', 'exit', 'Saída', 'Numa parede do térreo com chão de um lado. Abre com as 3 chaves.', 'exit'),
  I('jogo', 'Pontos', 'monster', 'Carniceiro', 'Onde ele começa a patrulha.', 'monster'),
];
export const itemByCh = (ch: string) => ITEMS.find((i) => i.ch === ch);
/** Name of what a grid character is, for the inspector and the list. */
export function cellName(ch: string): string {
  if (ch === '#') return 'Parede'; if (ch === '.') return 'Chão'; if (ch === '^') return 'Escada';
  return itemByCh(ch)?.name ?? ch;
}
