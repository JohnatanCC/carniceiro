import { LOWER_H, type Finish } from '../sim/finishes';

/** One horizontal band of a wall: its texture (variant a), tint, and heights above the floor in metres. */
export interface Band { map: string; tint: number; y0: number; y1: number }
/** The bands of a wall of a finish, from the floor up to `height`: the dado up to LOWER_H (when it has one), the rest above. */
export function wallBands(f: Finish, height: number): Band[] {
  const cut = f.lower ? Math.min(height, LOWER_H) : 0, out: Band[] = [];
  if (f.lower) out.push({ map: `${f.lower.tex}_a`, tint: f.lower.tint ?? 0xffffff, y0: 0, y1: cut });
  if (height > cut) out.push({ map: `${f.tex}_a`, tint: f.tint ?? 0xffffff, y0: cut, y1: height });
  return out;
}
