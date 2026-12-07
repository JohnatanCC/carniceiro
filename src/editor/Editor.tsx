import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './editor.css';
import { W, idx, isSpiral } from '../sim/map';
import { WALL_FINISHES, FLOOR_FINISHES, wallFinish, floorFinish, type Finish } from '../sim/finishes';
import {
  type EditMap, type Cell, type Region, History, fromMiddle, cell, rectCells, lineCells, roomOutline, drawRoom, drawWall, eraseWalls, paintWalls,
  paintFloor, fillRegion, removeFloor, place, canPlace, erase, setSpawn, setExit, setMonster, exitFront, detectRegions, setRegionMeta,
  validate, validateSizes, rampAt, rampCells, setLampPower, inLot, ROOM_TYPES, KIND_NAMES, type Problem, aimDecal, placeDecal, eraseDecal, decalAt, decalIndex, setWear,
  sized, closeArea, openAreaAt, exportJson,
} from './model';
import { SIZE_NAME, type SchoolSize } from '../sim/layout';
import { DECALS, decalById, decalKey } from '../render/textureSet';
import { TEXTURE_URLS } from '../render/textures';
import type { DecalDef, Wear } from '../sim/visual';
import { TABS, WALL_TOOLS, FLOOR_TOOLS, ITEMS, itemByCh, cellName, type TabId, type ToolId, type Item } from './catalog';
import { Swatch } from './swatch';
import { Icon, ItemArt } from './icons';
import type { WallMode, Preview, PointerInfo, ViewMode } from './EditorView';
import type { ZoneKind } from '../sim/map';

const EditorView = lazy(() => import('./EditorView'));

export interface Session { history: History; id: string | null; saved: EditMap | null }
interface Props { session: Session; onSave(map: EditMap): void; onTest(map: EditMap): void; onExit(): void }

const SPAWN_DIRS: [string, number][] = [['Norte', 0], ['Leste', -Math.PI / 2], ['Sul', Math.PI], ['Oeste', Math.PI / 2]];
const WEARS: [string, Wear][] = [['Nenhum', 'nenhum'], ['Pouco', 'pouco'], ['Muito', 'muito']];
const WHERE_NAMES: Record<string, string> = { topo: 'No alto da parede', meio: 'No meio da parede', rodape: 'Junto do rodapé', chao: 'No chão', teto: 'No teto' };
const FACE_NAMES: Record<string, string> = { chao: 'chão', teto: 'teto', n: 'parede norte', s: 'parede sul', l: 'parede leste', o: 'parede oeste' };
const FLOORISH_ITEMS = new Set(['k', 't', 'b', 's', 'a', 'v', 'n', 'B', 'z', 'p', 'i', 'L', 'c', 'C', '*', '+', 'y', 'q', 'f', 'x', 'h', 'e', 'g', 'o', 'R', '~', 'D', 'W']);

export default function Editor({ session, onSave, onTest, onExit }: Props) {
  const h = session.history;
  const [map, setMap] = useState<EditMap>(h.now);
  const commit = useCallback((next: EditMap) => { if (next !== h.now) { h.push(next); setMap(h.now); } }, [h]);
  const undo = () => { h.undo(); setMap(h.now); };
  const redo = () => { h.redo(); setMap(h.now); };

  const [tab, setTab] = useState<TabId>('paredes');
  const [tool, setTool] = useState<ToolId>('room');
  const [item, setItem] = useState<string | null>(null);
  const [wallFin, setWallFin] = useState('a');
  const [floorFin, setFloorFin] = useState('c');
  const [sub, setSub] = useState('Todos');
  const [level, setLevel] = useState(0);
  const [wallMode, setWallMode] = useState<WallMode>('cortada');
  const [rot, setRot] = useState(0);
  // Planta (straight down, north up) is the default: easiest to build in; 3D is for checking how it looks
  const [mode, setModeState] = useState<ViewMode>(() => (localStorage.getItem('carniceiro.editorVista') === '3d' ? '3d' : 'planta'));
  const setMode = (m: ViewMode) => { setModeState(m); setRot(0); try { localStorage.setItem('carniceiro.editorVista', m); } catch { /* private mode */ } };
  const [grid, setGrid] = useState(true);
  // which size of the map is shown and checked: its closed wings are shaded, the rubble that closes them marked
  const [size, setSize] = useState<SchoolSize>('grande');
  const [alongX, setAlongX] = useState(true);
  const [rise, setRise] = useState<1 | -1>(1);
  const [hover, setHover] = useState<Cell | null>(null);
  const [drag, setDragState] = useState<{ a: Cell; b: Cell; path: Cell[] } | null>(null);
  // the ref is read by the pointer handlers: a fast click sends down and up before React re-renders
  const dragRef = useRef<typeof drag>(null);
  const setDrag = (d: typeof drag) => { dragRef.current = d; setDragState(d); };
  const [selected, setSelected] = useState<Cell | null>(null);
  // wear decals: the one chosen to stick on clicks, and the place of the hand-placed one selected on the map
  // (kept by place, not list index: undo, redo and edits reorder the list; another floor hides it)
  const [decalId, setDecalId] = useState<string | null>(null);
  const [decalPick, setDecalPick] = useState<DecalDef | null>(null);
  const decalSel = decalPick && decalPick.level === level ? decalIndex(map, decalPick) : -1;
  const selDecal: DecalDef | null = map.decals[decalSel] ?? null;
  const setDecalSel = (k: number, m = map) => setDecalPick(m.decals[k] ?? null);
  const [regionSel, setRegionSel] = useState<number | null>(null);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast((x) => (x === t ? null : x)), 2600); };

  const dirty = map !== session.saved;
  const regions = useMemo(() => detectRegions(map, level), [map, level]);
  const regionAt = (x: number, z: number) => regions.find((r) => r.cells.includes(idx(x, z))) ?? null;
  const problems = useMemo(() => validate(map, size), [map, size]);
  const closedView = useMemo(() => {
    if (size === 'grande') return null;
    const shut: Cell[] = [], rubble: Cell[] = [];
    for (const a of map.keep?.closed?.[size] ?? []) if (a.level === level) shut.push(...rectCells([a.x0, a.z0], [a.x1, a.z1]));
    let s: EditMap | null = null; try { s = sized(map, size); } catch { /* the problem list says why */ }
    if (s) for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) if (s.grid[level][z][x] === 'R' && map.grid[level][z][x] !== 'R') rubble.push([x, z]);
    return { shut, rubble };
  }, [map, size, level]);
  const exportFile = () => {
    // the game builds every size from this file: refuse it while any size would not start
    const bad = validateSizes(map).filter((p) => p.level === 'erro');
    if (bad.length) { say(`Não exportei: ${bad[0].msg}${bad.length > 1 ? ` (e mais ${bad.length - 1})` : ''}`); return; }
    const url = URL.createObjectURL(new Blob([exportJson(map)], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = 'escola.json'; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Baixado como escola.json: ponha em src/sim/ no lugar do arquivo da escola.');
  };
  const errors = problems.filter((p) => p.level === 'erro');
  // debug handle for checking the editor from the console (like window.__dbg in the game)
  useEffect(() => { (window as unknown as { __ed: unknown }).__ed = { map, h, regions, problems, setLevel, setTab: chooseTab, setTool, setItem, commit }; });
  if (level === 1 && map.floors === 1) setLevel(0);

  // ── what a drag or click would do ──
  const dragCells = (d: { a: Cell; b: Cell; path: Cell[] }): Cell[] => {
    if (tool === 'wall') return lineCells(d.a, d.b);
    if (tool === 'room') return roomOutline(map, d.a, d.b).wall;
    if (tool === 'tile' || tool === 'erase') return d.path;
    if (tool === 'close') return rectCells(d.a, d.b);
    if (tool === 'place' && item && !['^', 'P', 'spawn', 'exit', 'monster'].includes(item)) return lineCells(d.a, d.b);
    return rectCells(d.a, d.b);
  };
  const apply = (m: EditMap, cells: Cell[], d: { a: Cell; b: Cell }): EditMap => {
    switch (tool) {
      case 'room': return drawRoom(m, level, d.a, d.b);
      case 'wall': return drawWall(m, level, d.a, d.b);
      case 'unwall': return eraseWalls(m, level, cells);
      case 'paintwall': return paintWalls(m, level, cells, wallFin);
      case 'tile': case 'area': return paintFloor(m, level, cells, floorFin);
      case 'unfloor': return removeFloor(m, level, cells);
      case 'bucket': return fillRegion(m, level, d.b[0], d.b[1], floorFin);
      case 'erase': return cells.reduce((acc, [x, z]) => erase(acc, level, x, z), m);
      // a click on a closed wing opens it; a drag closes a rectangle
      case 'close': return d.a[0] === d.b[0] && d.a[1] === d.b[1] && openAreaAt(m, size, level, d.a[0], d.a[1]) !== m
        ? openAreaAt(m, size, level, d.a[0], d.a[1]) : closeArea(m, size, { level, x0: d.a[0], z0: d.a[1], x1: d.b[0], z1: d.b[1] });
      case 'place': {
        if (!item) return m;
        const [x, z] = d.b;
        if (item === 'spawn') return level === 0 ? setSpawn(m, x, z) : m;
        if (item === 'exit') return level === 0 ? setExit(m, x, z) : m;
        if (item === 'monster') return setMonster(m, level, x, z);
        if (item === '^' || item === 'P') return place(m, level, x, z, item, { alongX, rise });
        return cells.reduce((acc, [cx, cz]) => place(acc, level, cx, cz, item), m);
      }
      default: return m;
    }
  };
  const ghostOk = (x: number, z: number): boolean => {
    if (tool !== 'place' || !item) return true;
    if (item === 'spawn') return level === 0 && canPlace(map, 0, x, z, 'k');
    if (item === 'exit') return level === 0 && exitFront(map, x, z) !== null;
    if (item === 'monster') return canPlace(map, level, x, z, 'k');
    return canPlace(map, level, x, z, item, { alongX, rise });
  };
  const preview: Preview | null = useMemo(() => {
    if (drag && tool !== 'select' && tool !== 'pick') {
      const cells = tool === 'bucket' ? (regionAt(drag.b[0], drag.b[1])?.cells.map((i) => [i % W, Math.floor(i / W)] as Cell) ?? []) : dragCells(drag);
      return { cells: cells.filter(([x, z]) => inLot(map, x, z)), ok: true, h: tool === 'room' || tool === 'wall' ? 1 : 0.06 };
    }
    if (!hover || tool !== 'place' || !item) return null;
    const [x, z] = hover;
    const cells: Cell[] = item === '^' ? rampCells(x, z) : item === 'P' ? [[x, z], alongX ? [x + 1, z] : [x, z + 1]] : [[x, z]];
    return { cells, ok: ghostOk(x, z), h: item === '^' ? 0.4 : 0.9 };
  }, [drag, hover, tool, item, map, level, alongX, rise]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointer = (kind: 'down' | 'move' | 'up' | 'leave', c: Cell | null, e: PointerInfo) => {
    if (kind === 'leave') { setHover(null); return; }
    const drag = dragRef.current;
    if (!c) return;
    if (kind === 'move') {
      setHover((old) => (old && old[0] === c[0] && old[1] === c[1] ? old : c));
      if (drag && (drag.b[0] !== c[0] || drag.b[1] !== c[1])) setDrag({ ...drag, b: c, path: drag.path.some(([x, z]) => x === c[0] && z === c[1]) ? drag.path : [...drag.path, c] });
      return;
    }
    if (kind === 'down') {
      if (tool === 'decal') {
        const d = decalId ? aimDecal(map, level, c[0], c[1], e.fx, e.fz, decalId) : null, next = d ? placeDecal(map, d) : map;
        if (next === map) say(decalHint(decalId)); else { commit(next); setDecalSel(next.decals.length - 1, next); }
        return;
      }
      if (tool === 'select') { setSelected(inLot(map, c[0], c[1]) ? c : null); setRegionSel(null); setDecalSel(tab === 'decoracao' ? decalAt(map, level, c[0], c[1]) : -1); return; }
      if (tool === 'pick') { pick(c); return; }
      setDrag({ a: c, b: c, path: [c] });
      return;
    }
    if (kind === 'up' && drag) {
      const d = { ...drag, b: c };
      const next = apply(map, dragCells(d), d);
      if (next === map && tool === 'place' && item) say(placeHint(item));
      commit(next);
      if (tool === 'place' && item && ['spawn', 'exit', 'monster'].includes(item)) setSelected(item === 'exit' ? c : c);
      setDrag(null);
      void e;
    }
  };
  const decalHint = (id: string | null) => { const w = id ? decalById(id)?.where : null; return w === 'chao' ? 'Esse vai no chão livre, sem móvel nem escada.' : w === 'teto' ? 'Esse vai no teto, fora do pátio.' : 'Clique numa parede, ou no chão bem junto dela. Não passa de canto, porta nem janela.'; };
  /** Changes the selected decal (turn, mirror), keeping it only if it still fits. */
  const editDecal = (patch: Partial<DecalDef>) => {
    if (!selDecal) return;
    const rest = { ...map, decals: map.decals.filter((_, i) => i !== decalSel) }, next = placeDecal(rest, { ...selDecal, ...patch });
    if (next === rest) { say('Girado assim não cabe aqui.'); return; }
    commit(next); setDecalSel(next.decals.length - 1, next);
  };
  const turnDecal = () => { if (selDecal && (selDecal.face === 'chao' || selDecal.face === 'teto')) editDecal({ rot: ((selDecal.rot + 1) % 4) as DecalDef['rot'] }); };
  const delDecal = () => { if (selDecal) { commit({ ...map, decals: map.decals.filter((_, i) => i !== decalSel) }); setDecalSel(-1); } };
  const placeHint = (ch: string) => ch === 'exit' ? 'A saída vai numa parede do térreo com chão de um lado só.' : ch === 'D' || ch === 'W' ? 'Portas e janelas vão numa parede.' : ch === '^' ? 'A escada precisa de 8 × 2 células de chão no térreo e de 2 andares.' : ch === '~' ? 'O vão aberto é só para o 2º andar.' : 'Isso vai no chão livre, dentro do terreno.';
  const pick = ([x, z]: Cell) => {
    const ch = cell(map, level, x, z), pt = map.paint[level][z][x];
    if (ch === '#') { setTab('paredes'); setTool('paintwall'); if (pt !== ' ') setWallFin(pt); return; }
    const it = itemByCh(ch);
    if (it) { setTab(it.tab); setItem(it.ch); setTool('place'); return; }
    setTab('pisos'); setTool('tile'); if (pt !== ' ') setFloorFin(pt);
  };

  // ── keyboard ──
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const a = document.activeElement;
    if (a instanceof HTMLInputElement || a instanceof HTMLSelectElement || a instanceof HTMLTextAreaElement) { if (e.code === 'Escape') a.blur(); return; }
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (ctrl && e.code === 'KeyY') { e.preventDefault(); redo(); return; }
    if (ctrl && e.code === 'KeyS') { e.preventDefault(); onSave(map); return; }
    if (e.code === 'Escape') { if (drag) setDrag(null); else if (decalId) { setDecalId(null); setTool('select'); } else if (item) { setItem(null); setTool('select'); } else { setSelected(null); setRegionSel(null); } return; }
    if (e.code === 'KeyV') setMode(mode === 'planta' ? '3d' : 'planta');
    if (e.code === 'KeyG') setGrid((g) => !g);
    if (e.code === 'KeyQ') setRot((r) => r - 1);
    if (e.code === 'KeyE') setRot((r) => r + 1);
    if (e.code === 'KeyF' && selDecal) editDecal({ flip: !selDecal.flip });
    if (e.code === 'KeyR' && selDecal && !item) { turnDecal(); return; }
    if (e.code === 'KeyR') { if (item === 'P') setAlongX((v) => !v); else if (item === '^') setRise((v) => (v === 1 ? -1 : 1)); else if (selected && level === 0 && map.spawn && map.spawn.x === selected[0] && map.spawn.z === selected[1]) commit({ ...map, spawn: { ...map.spawn, yaw: map.spawn.yaw - Math.PI / 2 } }); }
    if ((e.code === 'Delete' || e.code === 'Backspace') && selDecal) { delDecal(); return; }
    if ((e.code === 'Delete' || e.code === 'Backspace') && selected) { commit(erase(map, level, selected[0], selected[1])); }
    if (e.code === 'PageUp' && map.floors === 2) setLevel(1);
    if (e.code === 'PageDown') setLevel(0);
  };
  useEffect(() => { const kd = (e: KeyboardEvent) => keyRef.current(e); window.addEventListener('keydown', kd); return () => window.removeEventListener('keydown', kd); }, []);

  const chooseTab = (t: TabId) => {
    setTab(t); setSub('Todos'); setItem(null); setDrag(null); setDecalId(null); setDecalSel(-1);
    setTool(t === 'paredes' ? 'room' : t === 'pisos' ? 'bucket' : 'select');
  };
  const chooseItem = (it: Item) => { setDecalId(null); setDecalSel(-1); if (item === it.ch) { setItem(null); setTool('select'); return; } setItem(it.ch); setTool('place'); setSelected(null); };
  const chooseDecal = (id: string) => { setItem(null); setSelected(null); setDecalSel(-1); if (decalId === id) { setDecalId(null); setTool('select'); return; } setDecalId(id); setTool('decal'); };
  const tryTest = () => {
    if (errors.length) { say('Ainda há problemas: veja a lista à direita.'); return; }
    onTest(sized(map, size));
  };

  const tools = tab === 'paredes' ? WALL_TOOLS : tab === 'pisos' ? FLOOR_TOOLS : null;
  const finishes: Finish[] | null = tab === 'paredes' ? WALL_FINISHES : tab === 'pisos' ? FLOOR_FINISHES : null;
  const tabItems = ITEMS.filter((i) => i.tab === tab);
  const subs = ['Todos', ...new Set(finishes ? finishes.map((f) => f.group) : tabItems.map((i) => i.sub)), ...(tab === 'decoracao' ? ['Desgaste'] : [])];
  const curTool = [...WALL_TOOLS, ...FLOOR_TOOLS].find((t) => t.id === tool);
  const hint = drag ? dragHint() : tool === 'select' ? 'Selecionar: clique numa célula · arraste com o botão direito para mover a vista · Q/E giram · roda dá zoom'
    : tool === 'pick' ? 'Conta-gotas: clique em algo do mapa para pegar o mesmo item ou acabamento'
    : tool === 'close' ? `Fechar ala (${SIZE_NAME[size]}): arraste um retângulo para fechar · clique numa ala fechada para abrir · as portas dela viram entulho`
    : tool === 'erase' ? 'Apagar: clique ou arraste sobre objetos, portas, escadas e marcadores'
    : tool === 'decal' && decalId ? `${decalById(decalId)?.name}: clique para colar · numa parede, a face é a do lado do ponteiro · Esc solta`
    : tool === 'place' && item ? `${itemByCh(item)?.name}: clique para colocar${['^', 'P'].includes(item) ? ' · R gira' : ' · arraste para colocar vários'} · Esc solta` : curTool?.hint ?? '';
  function dragHint() {
    if (!drag) return '';
    const w = Math.abs(drag.b[0] - drag.a[0]) + 1, d = Math.abs(drag.b[1] - drag.a[1]) + 1;
    if (tool === 'room') return `Cômodo ${w} × ${d} m · ${Math.max(0, w - 2) * Math.max(0, d - 2)} m² de chão`;
    if (tool === 'wall') return `Parede de ${Math.max(w, d)} m`;
    return `${w} × ${d} m`;
  }

  // inspector target
  const sel = selected ? { x: selected[0], z: selected[1], ch: cell(map, level, selected[0], selected[1]) } : null;
  const selRegion: Region | null = regionSel !== null ? regions.find((r) => r.id === regionSel) ?? null : sel ? regionAt(sel.x, sel.z) : null;

  return (
    <div className="ed">
      <header className="ed-top">
        <button className="ed-ib" title="Voltar ao menu" onClick={onExit}><Icon name="back" /></button>
        <div className="ed-title">
          <span className="cap">EDITOR DE MAPA</span>
          <input className="ed-name" value={map.name} aria-label="Nome do mapa" onChange={(e) => { const next = { ...h.now, name: e.target.value }; h.push(next); setMap(next); }} />
          <span className="ed-dim">{dirty ? 'não salvo' : 'salvo'} · {map.size} × {map.size} m</span>
        </div>
        <div className="ed-group">
          {([['select', 'cursor', 'Selecionar (Esc)'], ['pick', 'drop', 'Conta-gotas'], ['erase', 'erase', 'Apagar']] as [ToolId, string, string][]).map(([id, icon, name]) => (
            <button key={id} className={'ed-ib' + (tool === id ? ' on' : '')} title={name} onClick={() => { setTool(id); setItem(null); }}><Icon name={icon} /></button>
          ))}
          <span className="ed-sep" />
          <button className="ed-ib" title="Desfazer (Ctrl+Z)" disabled={!h.canUndo} onClick={undo}><Icon name="undo" /></button>
          <button className="ed-ib" title="Refazer (Ctrl+Y)" disabled={!h.canRedo} onClick={redo}><Icon name="redo" /></button>
        </div>
        <div className="ed-group">
          <span className="cap">ANDAR</span>
          <button className={'ed-chip' + (level === 0 ? ' on' : '')} onClick={() => setLevel(0)}>Térreo</button>
          <button className={'ed-chip' + (level === 1 ? ' on' : '')} disabled={map.floors === 1} onClick={() => setLevel(1)}>2º andar</button>
        </div>
        <div className="ed-group">
          <span className="cap">TAMANHO</span>
          {(['grande', 'medio', 'pequeno'] as SchoolSize[]).map((s) => <button key={s} className={'ed-chip' + (size === s ? ' on' : '')} title={s === 'grande' ? 'O mapa inteiro (4 sonhadores)' : s === 'medio' ? 'Com as alas do médio fechadas (2 ou 3 sonhadores)' : 'Com as alas do pequeno fechadas (1 sonhador)'}
            onClick={() => { setSize(s); if (s === 'grande' && tool === 'close') setTool('select'); }}>{SIZE_NAME[s][0].toUpperCase() + SIZE_NAME[s].slice(1)}</button>)}
          <button className={'ed-chip' + (tool === 'close' ? ' on' : '')} disabled={size === 'grande'} title="Fechar ou abrir alas neste tamanho" onClick={() => { setTool(tool === 'close' ? 'select' : 'close'); setItem(null); }}>Fechar ala</button>
        </div>
        <div className="ed-group">
          <span className="cap">VISTA</span>
          <button className={'ed-chip' + (mode === 'planta' ? ' on' : '')} title="De cima, norte para cima (V)" onClick={() => setMode('planta')}>Planta</button>
          <button className={'ed-chip' + (mode === '3d' ? ' on' : '')} title="Em perspectiva (V)" onClick={() => setMode('3d')}>3D</button>
          <button className={'ed-chip' + (grid ? ' on' : '')} title="Grade de 1 m, linhas fortes a cada 5 m, meio em vermelho (G)" onClick={() => setGrid((g) => !g)}>Grade</button>
        </div>
        <div className="ed-group">
          <span className="cap">PAREDES</span>
          {(['alta', 'cortada', 'baixa'] as WallMode[]).map((m) => <button key={m} className={'ed-chip' + (wallMode === m ? ' on' : '')} onClick={() => setWallMode(m)}>{m === 'alta' ? 'Altas' : m === 'cortada' ? 'Cortadas' : 'Baixas'}</button>)}
        </div>
        <div className="ed-group">
          <button className="ed-ib" title="Girar a vista (Q)" onClick={() => setRot((r) => r - 1)}><Icon name="rot-l" /></button>
          <button className="ed-ib" title="Girar a vista (E)" onClick={() => setRot((r) => r + 1)}><Icon name="rot-r" /></button>
        </div>
        <span className="ed-flex" />
        <button className={'ed-btn' + (errors.length ? ' off' : '')} onClick={tryTest} title={errors.length ? 'Resolva os problemas da lista primeiro' : 'Jogar este mapa agora'}><Icon name="play" size={16} />TESTAR</button>
        <button className="ed-btn" onClick={exportFile} title="Baixar o mapa como arquivo do jogo (escola.json)"><Icon name="save" size={16} />EXPORTAR</button>
        <button className="ed-btn red" onClick={() => onSave(map)}><Icon name="save" size={16} />SALVAR</button>
      </header>

      <div className="ed-mid">
        <main className="ed-view">
          <Suspense fallback={<div className="ed-loading">CARREGANDO…</div>}>
            <EditorView map={map} level={level} wallMode={wallMode} rot={rot} mode={mode} grid={grid} measure={drag && tool !== 'select' && tool !== 'pick' ? { at: drag.b, text: dragHint() } : null} preview={preview} hover={hover} selected={selected}
              regionCells={selRegion && (regionSel !== null || tool === 'select') ? selRegion.cells : null} closed={closedView} onPointer={onPointer} />
          </Suspense>
          <div className="ed-hint">{hint}</div>
          <div className="ed-status">{hover ? `X ${hover[0]} · Z ${hover[1]} · ${fromMiddle(hover, map.size)} · ${level === 0 ? 'térreo' : '2º andar'}${regionAt(hover[0], hover[1]) ? ' · ' + regionAt(hover[0], hover[1])!.name : ''}` : 'WASD move a vista · roda dá zoom'}</div>
          {toast && <div className="ed-toast">{toast}</div>}
        </main>
        <Outliner map={map} level={level} regions={regions} problems={problems} filter={filter} setFilter={setFilter} open={open} setOpen={setOpen}
          regionSel={regionSel} onRegion={(id) => { setRegionSel(id); setSelected(null); setTool('select'); setItem(null); }}
          onCell={(c, lv) => { if (lv !== undefined) setLevel(lv); setSelected(c); setRegionSel(null); setTool('select'); setItem(null); }} />
      </div>

      <section className="ed-dock">
        <div className="ed-dock-main">
          <nav className="ed-tabs">
            {TABS.map((t) => <button key={t.id} className={'ed-tab' + (tab === t.id ? ' on' : '')} onClick={() => chooseTab(t.id)}><Icon name={t.icon} size={22} />{t.name}</button>)}
          </nav>
          <div className="ed-dock-body">
            {tools && (
              <div className="ed-tools">
                <span className="cap small">FERRAMENTAS</span>
                {tools.map((t) => <button key={t.id} className={'ed-tool' + (tool === t.id ? ' on' : '')} onClick={() => { setTool(t.id); setItem(null); }}><Icon name={t.icon} size={18} />{t.name}</button>)}
              </div>
            )}
            <div className="ed-cat">
              <div className="ed-cat-head">
                {subs.map((s) => <button key={s} className={'ed-chip' + (sub === s ? ' on' : '')} onClick={() => setSub(s)}>{s}</button>)}
              </div>
              <div className="ed-cards">
                {finishes
                  ? finishes.filter((f) => sub === 'Todos' || f.group === sub).map((f) => {
                    const on = (tab === 'paredes' ? wallFin : floorFin) === f.id;
                    return (
                      <button key={f.id} className={'ed-card' + (on ? ' on' : '')} onClick={() => {
                        if (tab === 'paredes') { setWallFin(f.id); if (tool !== 'paintwall') setTool('paintwall'); } else { setFloorFin(f.id); if (!['tile', 'area', 'bucket'].includes(tool)) setTool('bucket'); }
                      }}><Swatch f={f} /><span>{f.name}</span></button>
                    );
                  })
                  : tabItems.filter((i) => sub === 'Todos' || i.sub === sub).map((it) => (
                    <button key={it.ch} className={'ed-card' + (item === it.ch ? ' on' : '')} title={it.hint} onClick={() => chooseItem(it)}><ItemArt ch={it.ch} /><span>{it.name}</span></button>
                  ))}
                {tab === 'decoracao' && (sub === 'Todos' || sub === 'Desgaste') && DECALS.map((d) => (
                  <button key={d.id} className={'ed-card' + (decalId === d.id ? ' on' : '')} title={WHERE_NAMES[d.where]} onClick={() => chooseDecal(d.id)}><img className="ed-decal" src={TEXTURE_URLS[decalKey(d.id)]} alt="" /><span>{d.name}</span></button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <Inspector map={map} level={level} tool={tool} tab={tab} item={item} alongX={alongX} rise={rise} wallFin={wallFin} floorFin={floorFin}
          sel={selDecal ? null : sel} region={selDecal ? null : selRegion} commit={commit} setAlongX={setAlongX} setRise={setRise} onErase={() => sel && commit(erase(map, level, sel.x, sel.z))}
          decalId={tool === 'decal' ? decalId : null} decal={selDecal} onTurn={turnDecal} onFlip={() => selDecal && editDecal({ flip: !selDecal.flip })} onDelDecal={delDecal} />
      </section>
    </div>
  );
}

function Outliner(p: {
  map: EditMap; level: number; regions: Region[]; problems: Problem[]; filter: string; setFilter(s: string): void; open: Record<number, boolean>; setOpen(o: Record<number, boolean>): void;
  regionSel: number | null; onRegion(id: number): void; onCell(c: Cell, level?: number): void;
}) {
  const { map, level } = p;
  const errs = p.problems.filter((x) => x.level === 'erro'), warns = p.problems.filter((x) => x.level === 'aviso');
  const objectsIn = (r: Region) => r.cells.map((i) => ({ x: i % W, z: Math.floor(i / W), ch: cell(map, level, i % W, Math.floor(i / W)) })).filter((o) => FLOORISH_ITEMS.has(o.ch) || o.ch === '^');
  const f = p.filter.trim().toLowerCase();
  const markers: { name: string; c: Cell; level: number }[] = [];
  if (map.spawn) markers.push({ name: 'Início do jogador', c: [map.spawn.x, map.spawn.z], level: 0 });
  if (map.exit) markers.push({ name: 'Saída', c: [map.exit.cx, map.exit.cz], level: 0 });
  if (map.monster) markers.push({ name: 'Carniceiro', c: [map.monster.x, map.monster.z], level: map.monster.level });
  return (
    <aside className="ed-out">
      <div className="ed-out-head"><span className="ed-h">PRONTO PARA TESTAR?</span></div>
      <div className="ed-checks">
        {!p.problems.length && <div className="ed-check ok"><Icon name="ok" size={16} />Tudo certo. Aperte TESTAR.</div>}
        {[...errs, ...warns].map((x, k) => (
          <button key={k} className={'ed-check ' + (x.level === 'erro' ? 'err' : 'warn')} onClick={() => x.at && p.onCell([x.at.x, x.at.z], x.at.level)}>
            <Icon name="warn" size={16} /><span>{x.msg}</span>
          </button>
        ))}
      </div>
      <div className="ed-out-head"><span className="ed-h">CÔMODOS · {level === 0 ? 'TÉRREO' : '2º ANDAR'}</span></div>
      <label className="ed-search"><Icon name="search" size={15} /><input placeholder="Buscar objeto…" value={p.filter} onChange={(e) => p.setFilter(e.target.value)} /></label>
      <div className="ed-tree">
        {markers.filter((mk) => !f || mk.name.toLowerCase().includes(f)).map((mk) => (
          <button key={mk.name} className="ed-row marker" onClick={() => p.onCell(mk.c, mk.level)}><Icon name="flag" size={15} /><span>{mk.name}</span><em>{mk.level === 0 ? 'térreo' : '2º'}</em></button>
        ))}
        {p.regions.map((r) => {
          const objs = objectsIn(r).filter((o) => !f || cellName(o.ch).toLowerCase().includes(f));
          if (f && !objs.length) return null;
          const isOpen = p.open[r.id] || !!f;
          return (
            <div key={r.id}>
              <button className={'ed-row region' + (p.regionSel === r.id ? ' on' : '')} onClick={() => { p.onRegion(r.id); p.setOpen({ ...p.open, [r.id]: !p.open[r.id] }); }}>
                <span className="ed-caret">{isOpen ? '▾' : '▸'}</span><span>{r.name}</span><em>{KIND_NAMES[r.kind]} · {r.cells.length} m²</em>
              </button>
              {isOpen && objs.map((o) => (
                <button key={`${o.x},${o.z}`} className="ed-row obj" onClick={() => p.onCell([o.x, o.z])}><span>{cellName(o.ch)}</span><em>{o.x}, {o.z}</em></button>
              ))}
            </div>
          );
        })}
        {!p.regions.length && <div className="ed-empty">Nenhum cômodo neste andar ainda. Use a aba Paredes → Cômodo.</div>}
      </div>
    </aside>
  );
}

function Inspector(p: {
  map: EditMap; level: number; tool: ToolId; tab: TabId; item: string | null; alongX: boolean; rise: 1 | -1; wallFin: string; floorFin: string;
  sel: { x: number; z: number; ch: string } | null; region: Region | null; commit(m: EditMap): void; setAlongX(v: boolean): void; setRise(v: 1 | -1): void; onErase(): void;
  decalId: string | null; decal: DecalDef | null; onTurn(): void; onFlip(): void; onDelDecal(): void;
}) {
  const { map, level, sel, region } = p;
  const body = (() => {
    // a wear decal: the one being stuck, or the one selected on the map
    const dc = p.decal ? decalById(p.decal.id) : p.decalId ? decalById(p.decalId) : null;
    if (dc) {
      const d = p.decal, onWall = dc.where !== 'chao' && dc.where !== 'teto';
      return (
        <>
          <div className="ed-ins-item"><img className="ed-decal big" src={TEXTURE_URLS[decalKey(dc.id)]} alt="" /><div><b>{dc.name}</b><span>{d ? `X ${d.x} · Z ${d.z} · ${FACE_NAMES[d.face]}` : WHERE_NAMES[dc.where]}</span></div></div>
          {d && (
            <div className="ed-chips">
              <button className="ed-chip" disabled={onWall} title={onWall ? 'Na parede o adesivo fica sempre de pé' : 'Girar (R)'} onClick={p.onTurn}>Girar (R)</button>
              <button className={'ed-chip' + (d.flip ? ' on' : '')} title="Espelhar (F)" onClick={p.onFlip}>Espelhar (F)</button>
            </div>
          )}
        </>
      );
    }
    // placing an item: what it is
    if (p.tool === 'place' && p.item) {
      const it = itemByCh(p.item)!;
      return (
        <>
          <div className="ed-ins-item"><div className="ed-ins-art"><ItemArt ch={it.ch} size={44} /></div><div><b>{it.name}</b><span>{it.hint}</span></div></div>
          {it.ch === 'P' && <Chips label="Direção" items={[['Ao longo de X', true], ['Ao longo de Z', false]]} value={p.alongX} set={p.setAlongX} />}
          {it.ch === '^' && <Chips label="Sobe para" items={[['Leste', 1], ['Oeste', -1]]} value={p.rise} set={(v) => p.setRise(v as 1 | -1)} />}
        </>
      );
    }
    if (!sel && !region) {
      if (p.tab === 'paredes' || p.tab === 'pisos') {
        const f = p.tab === 'paredes' ? wallFinish(p.wallFin) : floorFinish(p.floorFin);
        return <div className="ed-ins-item"><Swatch f={f} big /><div><b>{f.name}</b><span>{p.tab === 'paredes' ? 'Acabamento escolhido para a ferramenta Pintar parede.' : 'Piso escolhido para Preencher, Ladrilho e Área.'}</span></div></div>;
      }
      const empty = <p key="e" className="ed-empty">Escolha um item no catálogo para colocar, ou use Selecionar para ver e mudar o que já está no mapa.</p>;
      if (p.tab !== 'decoracao') return empty;
      return [
        <Chips key="wear" label="Desgaste automático" items={WEARS} value={map.wear} set={(w) => p.commit(setWear(map, w))} />,
        <p key="wn" className="ed-note">Rachaduras, mofo e manchas espalhados pelo mapa. Os colados à mão ficam por cima.</p>,
        empty,
      ];
    }
    const parts: JSX.Element[] = [];
    if (sel) {
      const { x, z, ch } = sel, pt = map.paint[level][z][x];
      const isSpawn = level === 0 && map.spawn?.x === x && map.spawn?.z === z, isExit = level === 0 && map.exit?.cx === x && map.exit?.cz === z;
      const isMonster = map.monster?.level === level && map.monster.x === x && map.monster.z === z;
      const name = isSpawn ? 'Início do jogador' : isExit ? 'Saída' : isMonster ? 'Carniceiro' : cellName(ch);
      const art = isSpawn ? 'spawn' : isExit ? 'exit' : isMonster ? 'monster' : itemByCh(ch) || ch === '^' ? ch : null;
      parts.push(
        <div key="head" className="ed-ins-item">
          {art ? <div className="ed-ins-art"><ItemArt ch={art} size={44} /></div> : <Swatch f={ch === '#' ? wallFinish(pt === ' ' ? 'a' : pt) : floorFinish(pt === ' ' ? 'a' : pt)} big />}
          <div><b>{name}</b><span>X {x} · Z {z} · {level === 0 ? 'Térreo' : '2º andar'}{ch === '#' ? ` · ${wallFinish(pt === ' ' ? 'a' : pt).name}` : !art || ch === '.' ? ` · ${floorFinish(pt === ' ' ? 'a' : pt).name}` : ''}</span></div>
        </div>,
      );
      if (isSpawn) parts.push(<Chips key="dir" label="Olha para" items={SPAWN_DIRS} value={SPAWN_DIRS.find(([, y]) => Math.abs(Math.atan2(Math.sin(y - map.spawn!.yaw), Math.cos(y - map.spawn!.yaw))) < 0.1)?.[1] ?? 0} set={(yaw) => p.commit({ ...map, spawn: { ...map.spawn!, yaw } })} />);
      if (ch === '*' || ch === '+') {
        const k = `${level},${x},${z}`, pw = map.lampPower[k] ?? 0.7;
        parts.push(<Chips key="cor" label="Cor" items={[['Quente', '*'], ['Fria', '+']]} value={ch} set={(c) => p.commit(place(map, level, x, z, c))} />);
        parts.push(<label key="pw" className="ed-range"><span className="cap small">Força</span><input type="range" min={0.1} max={1.5} step={0.05} value={pw} onChange={(e) => p.commit(setLampPower(map, level, x, z, +e.target.value))} /><span>{Math.round(pw * 100)}%</span></label>);
      }
      const r = rampAt(map, x, z);
      const rr0 = r >= 0 ? map.ramps[r] : null;
      if (rr0 && !isSpiral(rr0)) parts.push(<Chips key="rise" label="Sobe para" items={[['Leste', 1], ['Oeste', -1]]} value={rr0.rise} set={(v) => p.commit({ ...map, ramps: map.ramps.map((rr, k) => (k === r ? { ...rr, rise: v as 1 | -1 } : rr)) })} />);
      if (ch !== '#' && ch !== '.') parts.push(<p key="hint" className="ed-note">{itemByCh(ch)?.hint ?? ''}</p>);
    }
    if (region) {
      parts.push(
        <div key="reg" className="ed-ins-reg">
          <label className="cap small">Cômodo<input className="ed-fld" value={region.name} onChange={(e) => p.commit(setRegionMeta(map, region, { name: e.target.value }))} /></label>
          <Chips label="Tipo" items={(Object.keys(KIND_NAMES) as ZoneKind[]).map((k) => [KIND_NAMES[k], k])} value={region.kind} set={(k) => p.commit(setRegionMeta(map, region, { kind: k as ZoneKind }))} />
          {region.kind === 'room' && (
            <label className="ed-range"><span className="cap small">Uso</span>
              <select className="ed-fld" value={region.type} onChange={(e) => p.commit(setRegionMeta(map, region, { type: e.target.value }))}>{ROOM_TYPES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
            </label>
          )}
          <span className="ed-note">{region.cells.length} m² · o uso escolhe a decoração das paredes e onde o Retorcido dorme.</span>
        </div>,
      );
    }
    return parts;
  })();
  const canErase = !!p.sel && (p.sel.ch !== '#' && p.sel.ch !== '.' || (map.spawn?.x === p.sel.x && map.spawn?.z === p.sel.z) || (map.exit?.cx === p.sel.x && map.exit?.cz === p.sel.z) || (map.monster?.x === p.sel.x && map.monster?.z === p.sel.z));
  return (
    <aside className="ed-ins">
      <div className="ed-ins-top"><span className="ed-h">INSPETOR</span><span className="ed-dim">{p.decal ? 'adesivo' : p.decalId ? 'colando' : p.tool === 'place' && p.item ? 'colocando' : p.sel ? 'célula escolhida' : p.region ? 'cômodo' : ''}</span></div>
      <div className="ed-ins-body">{body}</div>
      {p.decal && (
        <div className="ed-ins-foot">
          <button className="ed-btn ghost danger" onClick={p.onDelDecal}><Icon name="trash" size={15} />APAGAR</button>
        </div>
      )}
      {p.sel && (
        <div className="ed-ins-foot">
          <button className="ed-btn ghost danger" disabled={!canErase} onClick={p.onErase}><Icon name="trash" size={15} />APAGAR</button>
        </div>
      )}
    </aside>
  );
}

function Chips<T extends string | number | boolean>({ label, items, value, set }: { label: string; items: [string, T][]; value: T; set(v: T): void }) {
  return (
    <div className="ed-chips"><span className="cap small">{label}</span>{items.map(([n, v]) => <button key={n} className={'ed-chip' + (v === value ? ' on' : '')} onClick={() => set(v)}>{n}</button>)}</div>
  );
}
