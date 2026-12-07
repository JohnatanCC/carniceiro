/**
 * Wall and floor finishes a map can paint per cell (LayoutDef.paint). Each uses its own pixel-art texture
 * (render/textureSet.ts). Only paint is tinted: the plaster ('reboco') and the dado ('barrado'). A wall finish may have
 * a `lower` part: the dado from the floor up to LOWER_H, with the rail on the line.
 */
export interface FinishPart { tex: string; tint?: number }
export interface Finish extends FinishPart { id: string; name: string; group: string; lower?: FinishPart }
export const LOWER_H = 1.2;

export const WALL_FINISHES: Finish[] = [
  { id: 'a', name: 'Meia-parede verde', group: 'Pintura', tex: 'reboco', tint: 0xc4bea6, lower: { tex: 'barrado', tint: 0x697b70 } },
  { id: 'f', name: 'Tinta azulada', group: 'Pintura', tex: 'reboco', tint: 0xa9b8c4, lower: { tex: 'barrado', tint: 0x55657a } },
  { id: 'h', name: 'Reboco cru', group: 'Pintura', tex: 'reboco', tint: 0xd0c4a0 },
  { id: 'd', name: 'Azulejo', group: 'Azulejos', tex: 'azulejo' },
  { id: 'b', name: 'Concreto', group: 'Alvenaria', tex: 'concreto' },
  { id: 'e', name: 'Tijolo', group: 'Alvenaria', tex: 'tijolo' },
  { id: 'c', name: 'Lambri de madeira', group: 'Madeira', tex: 'lambri' },
  { id: 'g', name: 'Chapa de metal', group: 'Alvenaria', tex: 'chapa' },
];
export const FLOOR_FINISHES: Finish[] = [
  { id: 'a', name: 'Ladrilho xadrez', group: 'Ladrilhos', tex: 'ladrilho' },
  { id: 'e', name: 'Granilite', group: 'Ladrilhos', tex: 'granilite' },
  { id: 'c', name: 'Taco de madeira', group: 'Madeira', tex: 'taco' },
  { id: 'b', name: 'Cimento queimado', group: 'Cimento', tex: 'cimento' },
  { id: 'f', name: 'Linóleo', group: 'Cimento', tex: 'linoleo' },
  { id: 'h', name: 'Carpete gasto', group: 'Cimento', tex: 'carpete' },
  { id: 'g', name: 'Grade metálica', group: 'Externos', tex: 'grade' },
  { id: 'd', name: 'Terra do pátio', group: 'Externos', tex: 'terra' },
  { id: 'i', name: 'Grama rala', group: 'Externos', tex: 'grama' },
];
export const DEFAULT_WALL = 'a', DEFAULT_FLOOR = 'a', DEFAULT_YARD = 'd';
export const wallFinish = (id: string) => WALL_FINISHES.find((f) => f.id === id) ?? WALL_FINISHES[0];
export const floorFinish = (id: string) => FLOOR_FINISHES.find((f) => f.id === id) ?? FLOOR_FINISHES[0];
