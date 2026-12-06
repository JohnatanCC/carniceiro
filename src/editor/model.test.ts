import { describe, it, expect } from 'vitest';
import { fromMiddle,
  blankMap, fromSchool, cell, drawWall, drawRoom, eraseWalls, paintWalls, paintFloor, fillRegion, removeFloor,
  place, erase, setSpawn, setExit, setMonster, detectRegions, setRegionMeta, toLayout, validate, rectCells, lineCells, History,
} from './model';
import { buildMap, idx, W } from '../sim/map';
import { Game, noInput } from '../sim/game';

/** A small playable map: a room with 3 drawers and a locker, a door to a corridor, spawn, exit and the Carniceiro. */
const playable = () => {
  let m = blankMap('Teste', 32, 1);
  m = drawRoom(m, 0, [2, 2], [12, 9]);      // room interior 3..11 × 3..8
  m = drawRoom(m, 0, [2, 9], [20, 13]);     // corridor interior 3..19 × 10..12 (shares the wall z=9)
  m = place(m, 0, 6, 9, 'D'); m = place(m, 0, 7, 9, 'D');
  for (const [x, z] of [[3, 3], [6, 3], [10, 8]]) m = place(m, 0, x, z, 'c');
  m = place(m, 0, 11, 3, 'L');
  m = setSpawn(m, 4, 11); m = setExit(m, 20, 11); m = setMonster(m, 0, 8, 5);
  return m;
};

describe('mapa novo', () => {
  it('terreno vazio: tudo sólido, sem início nem saída', () => {
    const m = blankMap('Vazio', 48, 2);
    expect(m.grid[0].length).toBe(W); expect(m.grid[0][0].length).toBe(W);
    expect(cell(m, 0, 10, 10)).toBe('#'); expect(m.spawn).toBeNull(); expect(m.floors).toBe(2);
  });
  it('planta da escola: paredes e portas ficam, objetos somem', () => {
    const m = fromSchool('walls');
    expect(cell(m, 0, 0, 0)).toBe('#');
    expect(cell(m, 0, 10, 15)).toBe('D');
    expect(m.grid[0].join('')).not.toMatch(/[LcCkt*]/);
    expect(m.ramps.length).toBe(2);
  });
  it('cópia completa da escola é jogável', () => {
    const m = fromSchool('full');
    expect(validate(m).filter((p) => p.level === 'erro')).toEqual([]);
    expect(() => buildMap(1, toLayout(m))).not.toThrow();
  });
});

describe('ferramentas de parede e piso', () => {
  it('linha de parede segue o eixo mais longo', () => {
    expect(lineCells([2, 2], [6, 3])).toEqual([[2, 2], [3, 2], [4, 2], [5, 2], [6, 2]]);
    expect(lineCells([2, 2], [3, 5]).length).toBe(4);
    const m = drawWall(drawRoom(blankMap('a', 32, 1), 0, [1, 1], [10, 10]), 0, [5, 2], [5, 9]);
    expect(cell(m, 0, 5, 4)).toBe('#');
  });
  it('cômodo: contorno de parede, chão dentro, e vira uma sala', () => {
    const m = drawRoom(blankMap('a', 32, 1), 0, [2, 2], [8, 6]);
    expect(cell(m, 0, 2, 4)).toBe('#'); expect(cell(m, 0, 5, 4)).toBe('.');
    const regions = detectRegions(m, 0);
    expect(regions.length).toBe(1);
    expect(regions[0].cells.length).toBe(5 * 3);
    expect(regions[0].kind).toBe('room');
  });
  it('cômodo fica dentro do terreno escolhido', () => {
    const m = drawRoom(blankMap('a', 32, 1), 0, [20, 20], [50, 50]);
    expect(cell(m, 0, 31, 25)).toBe('#'); expect(cell(m, 0, 32, 25)).toBe('#');
    expect(cell(m, 0, 30, 25)).toBe('.');
  });
  it('tirar parede abre o chão; pintar parede só pinta parede', () => {
    let m = drawRoom(blankMap('a', 32, 1), 0, [2, 2], [8, 6]);
    m = paintWalls(m, 0, rectCells([2, 2], [8, 2]).concat([[5, 4]]), 'e');
    expect(m.paint[0][2][4]).toBe('e'); expect(m.paint[0][4][5]).toBe(' ');
    m = eraseWalls(m, 0, [[2, 4]]);
    expect(cell(m, 0, 2, 4)).toBe('.');
  });
  it('preencher cômodo pinta o piso só daquela sala', () => {
    const m = fillRegion(playable(), 0, 5, 5, 'c');
    expect(m.paint[0][5][5]).toBe('c'); expect(m.paint[0][8][10]).toBe('c');
    expect(m.paint[0][11][5]).toBe(' ');
  });
  it('pintar piso e tirar piso', () => {
    let m = paintFloor(playable(), 0, [[5, 5], [2, 2]], 'b');
    expect(m.paint[0][5][5]).toBe('b'); expect(m.paint[0][2][2]).toBe(' ');
    m = removeFloor(m, 0, [[5, 5]]); expect(cell(m, 0, 5, 5)).toBe('#');
  });
});

describe('objetos', () => {
  it('objeto de chão só vai no chão; porta e janela só na parede', () => {
    const m = playable();
    expect(cell(place(m, 0, 5, 5, 'k'), 0, 5, 5)).toBe('k');
    expect(cell(place(m, 0, 2, 5, 'k'), 0, 2, 5)).toBe('#');
    expect(cell(place(m, 0, 2, 5, 'W'), 0, 2, 5)).toBe('W');
    expect(cell(place(m, 0, 5, 5, 'W'), 0, 5, 5)).toBe('.');
  });
  it('barricada ocupa 2 células na direção escolhida', () => {
    const m = place(playable(), 0, 8, 11, 'P', { alongX: false });
    expect(cell(m, 0, 8, 11)).toBe('P'); expect(cell(m, 0, 8, 12)).toBe('P');
  });
  it('escada ocupa 8 × 2 nos dois andares; apagar tira a escada inteira', () => {
    let m = drawRoom(blankMap('a', 32, 2), 0, [1, 1], [14, 8]);
    m = drawRoom(m, 1, [1, 1], [14, 8]);
    m = place(m, 0, 3, 3, '^', { rise: 1 });
    expect(m.ramps).toEqual([{ x0: 3, z0: 3, x1: 10, z1: 4, rise: 1, closeZ: 5 }]);
    expect(cell(m, 0, 10, 4)).toBe('^'); expect(cell(m, 1, 3, 3)).toBe('^');
    m = erase(m, 0, 7, 4);
    expect(m.ramps).toEqual([]); expect(cell(m, 0, 7, 4)).toBe('.'); expect(cell(m, 1, 7, 4)).toBe('.');
  });
  it('apagar objeto deixa chão; apagar o início tira o início', () => {
    let m = erase(playable(), 0, 3, 3);
    expect(cell(m, 0, 3, 3)).toBe('.');
    m = erase(m, 0, 4, 11); expect(m.spawn).toBeNull();
  });
  it('saída precisa ser parede do térreo com chão de um lado', () => {
    const m = playable();
    expect(setExit(m, 20, 11).exit).toEqual({ cx: 20, cz: 11 });
    expect(setExit(m, 25, 25).exit).toEqual(m.exit);
  });
});

describe('cômodos detectados', () => {
  it('porta separa a sala do corredor', () => {
    const r = detectRegions(playable(), 0);
    expect(r.length).toBe(2);
    expect(r.map((x) => x.kind).sort()).toEqual(['corridor', 'room']);
  });
  it('nome e tipo dados pelo autor ficam presos ao cômodo', () => {
    let m = playable();
    const sala = detectRegions(m, 0).find((x) => x.kind === 'room')!;
    m = setRegionMeta(m, sala, { name: 'Enfermaria', type: 'infirmary' });
    m = place(m, 0, 5, 5, 'k');
    const again = detectRegions(m, 0).find((x) => x.cells.includes(idx(5, 4)))!;
    expect(again.name).toBe('Enfermaria'); expect(again.type).toBe('infirmary'); expect(again.kind).toBe('room');
  });
});

describe('checagem do TESTAR', () => {
  it('mapa completo passa e roda no jogo', () => {
    const m = playable();
    expect(validate(m).filter((p) => p.level === 'erro')).toEqual([]);
    const g = new Game(3, { layout: toLayout(m) });
    for (let t = 0; t < 10; t += 0.05) g.update(0.05, { ...noInput(), mz: 1, yaw: t });
    expect(['playing', 'dead']).toContain(g.status);
  });
  it('aponta o que falta', () => {
    const msgs = validate(blankMap('x', 32, 1)).map((p) => p.msg).join(' | ');
    expect(msgs).toMatch(/início/); expect(msgs).toMatch(/saída/); expect(msgs).toMatch(/Carniceiro/); expect(msgs).toMatch(/gavetas/);
  });
  it('saída que não se alcança do início é erro', () => {
    let m = playable();
    m = drawWall(m, 0, [8, 10], [8, 12]);
    expect(validate(m).some((p) => p.level === 'erro' && /saída/.test(p.msg))).toBe(true);
  });
  it('barricada torta vira erro, não quebra', () => {
    let m = playable();
    m = { ...m, grid: [m.grid[0].map((r, z) => (z === 11 ? r.slice(0, 9) + 'PPP' + r.slice(12) : r)) as string[], m.grid[1]] as [string[], string[]] };
    expect(validate(m).some((p) => p.level === 'erro' && /barricada/i.test(p.msg))).toBe(true);
  });
});

describe('desfazer', () => {
  it('desfaz e refaz', () => {
    const h = new History(blankMap('a', 32, 1));
    h.push(drawRoom(h.now, 0, [1, 1], [5, 5]));
    h.push(place(h.now, 0, 3, 3, 'k'));
    expect(cell(h.now, 0, 3, 3)).toBe('k');
    h.undo(); expect(cell(h.now, 0, 3, 3)).toBe('.');
    h.undo(); expect(cell(h.now, 0, 3, 3)).toBe('#');
    h.redo(); h.redo(); expect(cell(h.now, 0, 3, 3)).toBe('k');
    h.undo(); h.push(place(h.now, 0, 2, 2, 't')); expect(h.canRedo).toBe(false);
  });
});

describe('escola copiada', () => {
  it('acha o pátio, as escadas nos dois andares e as salas com seus nomes', () => {
    const m = fromSchool('full'), r0 = detectRegions(m, 0), r1 = detectRegions(m, 1);
    expect(r0.filter((r) => r.kind === 'yard').map((r) => r.name)).toEqual(['Pátio']);
    expect(r0.filter((r) => r.kind === 'stairs').length).toBe(2);
    expect(r1.filter((r) => r.kind === 'stairs').length).toBe(2);
    expect(r0.find((r) => r.name === 'Enfermaria')?.type).toBe('infirmary');
    expect(r1.find((r) => r.name === 'Biblioteca')?.kind).toBe('room');
  });
});

describe('fromMiddle', () => {
  it('says where a cell is from the middle of the lot, north being -Z', () => {
    expect(fromMiddle([31, 32], 64)).toBe('no meio');
    expect(fromMiddle([37, 28], 64)).toBe('3 m ao norte, 5 m a leste do meio');
    expect(fromMiddle([10, 40], 64)).toBe('8 m ao sul, 21 m a oeste do meio');
  });
});
