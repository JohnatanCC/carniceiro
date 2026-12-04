/** Desenha a planta dos dois andares em docs/mapa-v2.svg. Rodar: npx vite-node tools/mapa.ts */
import { writeFileSync } from 'fs';
import { parseLayout } from '../src/sim/layout';
import { ESCOLA } from '../src/sim/layoutData';
import { W, idx, FLOOR, VOID } from '../src/sim/map';

const map = parseLayout(ESCOLA), S = 10, GAP = 40, TOP = 40, LEG = 150;
const COL: Record<string, string> = {
  wall: '#26262a', floor: '#8d8f93', room: '#a49a86', corridor: '#7f8a95', stairs: '#8e88a3', yard: '#6f8467', void: '#121416',
  rubble: '#5b4a3a', glass: '#bfe6ff', locker: '#9b2d2d', gaveta: '#d9b44a', armario: '#c9802e', pallet: '#e86a1a', window: '#4fb0d8',
  prop: '#5e5246', tall: '#3e342c', ramp: '#b6aee0', door: '#c8c2b0', lamp: '#ffe9a8',
};
const LEGEND: [string, string][] = [
  ['room', 'Sala'], ['corridor', 'Corredor'], ['stairs', 'Escada'], ['ramp', 'Rampa'], ['yard', 'Pátio'], ['void', 'Vazio'], ['door', 'Porta'],
  ['locker', 'Armário do Carniceiro'], ['gaveta', 'Gaveta'], ['armario', 'Armário de busca'], ['pallet', 'Barricada'], ['window', 'Janela'],
  ['rubble', 'Entulho'], ['glass', 'Vidro quebrado'], ['prop', 'Móvel'], ['tall', 'Estante / pilastra'], ['lamp', 'Lâmpada'],
];
const doorSet = new Set(map.doorways.map((d) => `${d.level},${d.cx},${d.cz}`));
const parts: string[] = [];
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') => parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`);
const text = (x: number, y: number, t: string, size = 11, fill = '#eee', anchor = 'middle') =>
  parts.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-family="sans-serif" paint-order="stroke" stroke="#000" stroke-width="2.5">${t}</text>`);

for (const level of [0, 1]) {
  const ox = level * (W * S + GAP) + 10;
  text(ox + (W * S) / 2, 24, level === 0 ? 'TÉRREO' : '2º ANDAR', 16);
  for (let cz = 0; cz < W; cz++) for (let cx = 0; cx < W; cx++) {
    const i = idx(cx, cz), zid = map.zoneOf[level][i], kind = zid >= 0 ? map.zones[zid].kind : '';
    let c = COL.wall;
    if (map.ramp[i]) c = COL.ramp;
    else if (map.cells[level][i] === VOID) c = COL.void;
    else if (map.cells[level][i] === FLOOR) c = doorSet.has(`${level},${cx},${cz}`) ? COL.door : COL[kind] ?? COL.floor;
    rect(ox + cx * S, TOP + cz * S, S, S, c);
    if (map.glass[level][i]) rect(ox + cx * S + 2, TOP + cz * S + 2, S - 4, S - 4, COL.glass, ' opacity="0.8"');
  }
  for (const l of map.lamps) if (l.level === level) parts.push(`<circle cx="${ox + l.x * S}" cy="${TOP + l.z * S}" r="${S * 2.2 * l.power}" fill="${COL.lamp}" opacity="0.22"/>`);
  for (const p of map.props) if (p.level === level) rect(ox + p.cx * S + 1, TOP + p.cz * S + 1, S - 2, S - 2, p.kind === 'rubble' ? COL.rubble : p.kind === 'shelf' || p.kind === 'pillar' ? COL.tall : COL.prop);
  for (const l of map.lockers) if (l.level === level) {
    rect(ox + l.cx * S + 1, TOP + l.cz * S + 1, S - 2, S - 2, COL.locker);
    parts.push(`<line x1="${ox + (l.cx + 0.5) * S}" y1="${TOP + (l.cz + 0.5) * S}" x2="${ox + (l.cx + 0.5 + l.dx * 0.7) * S}" y2="${TOP + (l.cz + 0.5 + l.dz * 0.7) * S}" stroke="#ff9a9a" stroke-width="1.5"/>`);
  }
  for (const c of map.containers) if (c.level === level) rect(ox + c.cx * S + 2, TOP + c.cz * S + 2, S - 4, S - 4, c.kind === 'gaveta' ? COL.gaveta : COL.armario);
  for (const p of map.pallets) if (p.level === level) for (const [cx, cz] of p.cells) rect(ox + cx * S + (p.alongX ? 0 : 3), TOP + cz * S + (p.alongX ? 3 : 0), p.alongX ? S : S - 6, p.alongX ? S - 6 : S, COL.pallet);
  for (const w of map.windows) if (w.level === level) rect(ox + w.cx * S + 1, TOP + w.cz * S + 1, S - 2, S - 2, COL.window);
  for (const z of map.zones) if (z.level === level && (z.kind === 'room' || z.kind === 'yard' || z.kind === 'stairs')) {
    text(ox + ((z.x0 + z.x1 + 1) / 2) * S, TOP + ((z.z0 + z.z1 + 1) / 2) * S + 4, z.name.replace(' (2º andar)', ''), 11);
  }
  const icon = (m: { x: number; y: number; z: number } | undefined, label: string, fill: string) => {
    if (!m || Math.round(m.y / 3.5) !== level) return;
    parts.push(`<circle cx="${ox + m.x * S}" cy="${TOP + m.z * S}" r="5" fill="${fill}" stroke="#000"/>`);
    text(ox + m.x * S + 8, TOP + m.z * S + 4, label, 10, fill, 'start');
  };
  icon(map.marks.spawn, 'início', '#7dff8a');
  icon(map.marks.monsterSpawn, 'Carniceiro', '#ff5050');
  if (level === 0) { rect(ox + map.exit.cx * S - S / 2, TOP + map.exit.cz * S, S * 2, S, '#3cff6e'); text(ox + map.exit.x * S, TOP + map.exit.cz * S - 4, 'SAÍDA', 10, '#3cff6e'); }
}
const legX = 2 * (W * S + GAP) + 10;
LEGEND.forEach(([k, label], n) => { rect(legX, TOP + n * 18, 12, 12, COL[k]); text(legX + 18, TOP + n * 18 + 10, label, 11, '#ddd', 'start'); });
text(legX, TOP + LEGEND.length * 18 + 20, 'grade: 1 quadrado = 1 m', 10, '#999', 'start');
const width = legX + LEG, height = TOP + W * S + 20;
writeFileSync('docs/mapa-v2.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#0c0d10"/>${parts.join('')}</svg>\n`);
console.log('docs/mapa-v2.svg');
