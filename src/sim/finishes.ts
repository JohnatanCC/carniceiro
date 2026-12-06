/**
 * Wall and floor finishes a map can paint per cell (LayoutDef.paint). Each is one of the game's procedural
 * textures times a tint, so new finishes cost no new art. `swatch` is the CSS used by the editor's cards.
 */
export type FinishBase = 'wall' | 'floor' | 'ceil' | 'yard' | 'wood' | 'metal' | 'concrete' | 'cloth';
export interface Finish { id: string; name: string; group: string; base: FinishBase; tint: number; swatch: string }

export const WALL_FINISHES: Finish[] = [
  { id: 'a', name: 'Meia-parede verde', group: 'Pintura', base: 'wall', tint: 0xffffff, swatch: 'linear-gradient(#8d8873 0 58%,#2f2a22 58% 62%,#4c5647 62%)' },
  { id: 'f', name: 'Tinta azulada', group: 'Pintura', base: 'wall', tint: 0x9fb4c4, swatch: 'linear-gradient(#5b6b75 0 58%,#1f2428 58% 62%,#33414a 62%)' },
  { id: 'h', name: 'Gesso manchado', group: 'Pintura', base: 'ceil', tint: 0xc9bd9c, swatch: 'radial-gradient(circle at 62% 42%,#5a4a2e 0 12%,transparent 16%),#9a8f78' },
  { id: 'd', name: 'Azulejo encardido', group: 'Azulejos', base: 'ceil', tint: 0xf2eee2, swatch: 'repeating-linear-gradient(0deg,#3a372f 0 2px,transparent 2px 14px),repeating-linear-gradient(90deg,#3a372f 0 2px,transparent 2px 14px),#a8a69c' },
  { id: 'b', name: 'Concreto', group: 'Alvenaria', base: 'concrete', tint: 0xe0dcd4, swatch: 'radial-gradient(circle at 20% 30%,#3f3d39 0 6%,transparent 8%),#5e5b55' },
  { id: 'e', name: 'Tijolo', group: 'Alvenaria', base: 'concrete', tint: 0xc0704f, swatch: 'repeating-linear-gradient(0deg,#2a1a14 0 2px,transparent 2px 13px),repeating-linear-gradient(90deg,#2a1a14 0 2px,transparent 2px 26px),#6e3b2a' },
  { id: 'c', name: 'Lambri de madeira', group: 'Madeira', base: 'wood', tint: 0xffffff, swatch: 'repeating-linear-gradient(0deg,#2a1a0e 0 2px,#5b3f29 2px 16px)' },
  { id: 'g', name: 'Chapa de metal', group: 'Alvenaria', base: 'metal', tint: 0xd0d0d0, swatch: 'repeating-linear-gradient(90deg,#3a423c 0 4px,#566158 4px 10px)' },
];
export const FLOOR_FINISHES: Finish[] = [
  { id: 'a', name: 'Ladrilho xadrez', group: 'Ladrilhos', base: 'floor', tint: 0xffffff, swatch: 'repeating-conic-gradient(#6a5a48 0 25%,#7d6f58 0 50%) 0 0/20px 20px' },
  { id: 'e', name: 'Azulejo hospitalar', group: 'Ladrilhos', base: 'ceil', tint: 0xeef0ea, swatch: 'repeating-linear-gradient(0deg,#3a3a36 0 2px,transparent 2px 12px),repeating-linear-gradient(90deg,#3a3a36 0 2px,transparent 2px 12px),#a6a8a2' },
  { id: 'c', name: 'Taco de madeira', group: 'Madeira', base: 'wood', tint: 0xffffff, swatch: 'repeating-linear-gradient(90deg,#3d2a1b 0 2px,#5b3f29 2px 12px)' },
  { id: 'b', name: 'Cimento queimado', group: 'Cimento', base: 'concrete', tint: 0xffffff, swatch: 'radial-gradient(circle at 30% 60%,#4a4844 0 10%,transparent 14%),#5e5b55' },
  { id: 'f', name: 'Linóleo verde', group: 'Cimento', base: 'concrete', tint: 0x86a690, swatch: 'radial-gradient(circle at 40% 30%,#2c3a30 0 10%,transparent 14%),#4c5f51' },
  { id: 'h', name: 'Carpete gasto', group: 'Cimento', base: 'cloth', tint: 0x9a5048, swatch: 'radial-gradient(circle at 40% 40%,#3a1c18 0 18%,transparent 24%),#5c322c' },
  { id: 'g', name: 'Grade metálica', group: 'Externos', base: 'metal', tint: 0xa0a0a0, swatch: 'repeating-linear-gradient(45deg,#2a2f2c 0 3px,#4a524c 3px 8px)' },
  { id: 'd', name: 'Terra do pátio', group: 'Externos', base: 'yard', tint: 0xffffff, swatch: 'radial-gradient(circle at 30% 30%,#2a3220 0 10%,transparent 14%),radial-gradient(circle at 70% 70%,#3a3e2c 0 8%,transparent 12%),#4a4b45' },
];
export const DEFAULT_WALL = 'a', DEFAULT_FLOOR = 'a', DEFAULT_YARD = 'd';
export const wallFinish = (id: string) => WALL_FINISHES.find((f) => f.id === id) ?? WALL_FINISHES[0];
export const floorFinish = (id: string) => FLOOR_FINISHES.find((f) => f.id === id) ?? FLOOR_FINISHES[0];
