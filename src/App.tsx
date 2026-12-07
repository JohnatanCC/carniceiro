import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Game } from './sim/game';
import { Controls } from './controls';
import { AudioEngine } from './audio';
import { GameCanvas } from './render/scene';
import { MenuBackground } from './render/menuScene';
import { MenuMusic } from './menuMusic';
import { Hud } from './hud';
import type { LayoutDef } from './sim/layout';
import { MenuList } from './menuList';
import { MultiplayerScreen, RoomScreen } from './lobby';
import type { Session as NetSession } from './net/session';
import { startClock } from './net/clock';
import { MatchScene } from './render/matchScene';
import { EditorHome } from './editor/EditorHome';
import { History, toLayout, validate, type EditMap } from './editor/model';
import { listMaps, saveMap, playMapId, setPlayMap, type Saved } from './editor/storage';
import type { Session } from './editor/Editor';
import { PES_KINDS, PES_NAMES, type PesKind } from './sim/zelador';
import { DIFICULDADES, DIF_NAMES, type Dificuldade } from './sim/dificuldade';
import { SON_KINDS, SON_NAMES, type SonKind } from './sim/sonhadores';

const Editor = lazy(() => import('./editor/Editor'));
type Screen = 'menu' | 'playing' | 'paused' | 'dead' | 'escaped' | 'editorHome' | 'editor' | 'multi' | 'room';
const params = new URLSearchParams(location.search);
const CONTROLS: [string, string][] = [
  ['W A S D', 'andar'], ['SHIFT', 'correr'], ['C', 'andar agachado (silencioso)'],
  ['E', 'procurar, trancar armário, derrubar ou pular barricada, pular janela'],
  ['Q / BOTÃO DIREITO', 'curar com o kit médico'], ['ESPAÇO', 'teste de perícia'],
  ['CLIQUE', 'atirar com a escopeta'], ['R', 'recarregar · cada busca dá 1 cartucho'],
  ['F', 'lanterna'], ['P', 'filtro PS2'], ['ESC', 'pausar'],
];

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [game, setGame] = useState<Game | null>(null);
  const [gid, setGid] = useState(0);
  const [panel, setPanel] = useState<'none' | 'controls'>('none');
  const controls = useMemo(() => new Controls(), []);
  const audio = useMemo(() => new AudioEngine(), []);
  const [ps2, setPs2] = useState(controls.ps2);
  const music = useMemo(() => new MenuMusic(), []);
  const [sound, setSound] = useState(false);
  const ref = useRef<Screen>('menu'); ref.current = screen;

  useEffect(() => {
    controls.noLock = params.has('nolock');
    controls.attach(document.body);
    controls.onLock = (locked) => {
      if (!locked && ref.current === 'playing') { setScreen('paused'); audio.suspend(); }
      if (locked && ref.current === 'paused') { setScreen('playing'); audio.resume(); }
    };
    return () => controls.detach();
  }, [controls, audio]);
  useEffect(() => { if (screen !== 'playing') setPs2(controls.ps2); }, [screen, controls]);
  // menu music: only on the main menu; the browser lets it start on the first click or key press
  useEffect(() => {
    if (screen !== 'menu' && screen !== 'editorHome' && screen !== 'multi') { music.stop(); return; }
    const prep = window.setTimeout(() => music.prepare(), 800);
    if (sound) music.start();
    const go = () => { music.start(); setSound(true); };
    window.addEventListener('pointerdown', go); window.addEventListener('keydown', go);
    return () => { window.clearTimeout(prep); window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
  }, [screen, music, sound]);

  // maps made in the editor: which one NOVO JOGO plays, the open editing session, and whether a match is a test
  const [playId, setPlayId] = useState(playMapId);
  const [saves, setSaves] = useState(listMaps);
  const session = useRef<Session | null>(null);
  const [testing, setTesting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const lastLayout = useRef<LayoutDef | undefined>(undefined), lastError = useRef('');
  const [, setTick] = useState(0);
  const playMap = saves.find((s) => s.id === playId) ?? null;
  // which nightmare hunts in NOVO JOGO (kept between visits; ?pesadelo=zelador picks it for one)
  const [pes, setPes] = useState<PesKind>(() => { const v = params.get('pesadelo') ?? (() => { try { return localStorage.getItem('carniceiro.pesadelo'); } catch { return null; } })(); return PES_KINDS.includes(v as PesKind) ? (v as PesKind) : 'carniceiro'; });
  // the difficulty of NOVO JOGO, kept the same way (?dificuldade=pesadelo for one game)
  const [dif, setDif] = useState<Dificuldade>(() => { const v = params.get('dificuldade') ?? (() => { try { return localStorage.getItem('carniceiro.dificuldade'); } catch { return null; } })(); return DIFICULDADES.includes(v as Dificuldade) ? (v as Dificuldade) : 'normal'; });
  const cycleDif = () => { const next = DIFICULDADES[(DIFICULDADES.indexOf(dif) + 1) % DIFICULDADES.length]; setDif(next); try { localStorage.setItem('carniceiro.dificuldade', next); } catch { /* sem armazenamento: vale só agora */ } };
  // who the player is in NOVO JOGO, kept the same way (?sonhador=emy for one game)
  const [son, setSon] = useState<SonKind>(() => { const v = params.get('sonhador') ?? (() => { try { return localStorage.getItem('carniceiro.sonhador'); } catch { return null; } })(); return SON_KINDS.includes(v as SonKind) ? (v as SonKind) : 'denis'; });
  const cycleSon = () => { const next = SON_KINDS[(SON_KINDS.indexOf(son) + 1) % SON_KINDS.length]; setSon(next); try { localStorage.setItem('carniceiro.sonhador', next); } catch { /* sem armazenamento: vale só agora */ } };
  const cyclePes = () => { const next = PES_KINDS[(PES_KINDS.indexOf(pes) + 1) % PES_KINDS.length]; setPes(next); try { localStorage.setItem('carniceiro.pesadelo', next); } catch { /* sem armazenamento: vale só agora */ } };

  // multiplayer: the room (and later the match) this browser is in; its clock runs from a worker
  const [net, setNet] = useState<NetSession | null>(null);
  const [netNote, setNetNote] = useState<string | null>(null);
  useEffect(() => {
    if (!net) return;
    const stop = startClock((dt) => net.advance(dt));
    const off = net.onChange(() => { if (net.phase === 'fim') { setNetNote(net.error); setNet(null); setScreen('multi'); } else setTick((n) => n + 1); });
    // closing the tab says goodbye at once, instead of the others noticing the silence seconds later
    const bye = () => net.leave();
    window.addEventListener('pagehide', bye);
    return () => { stop(); off(); window.removeEventListener('pagehide', bye); };
  }, [net]);
  const leaveRoom = () => { net?.leave(); setNet(null); setNetNote(null); setScreen('multi'); };
  const enterRoom = (s: NetSession) => { setNetNote(null); setNet(s); setScreen('room'); };

  const start = (layout: LayoutDef | undefined = lastLayout.current) => {
    const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9) + 1;
    let g: Game;
    try { g = new Game(seed, { layout, pesadelo: pes, dificuldade: dif, sonhador: son }); } catch (e) { lastError.current = `Não deu para abrir o mapa: ${(e as Error).message}`; setNote(lastError.current); return false; }
    lastLayout.current = layout;
    setPanel('none'); setNote(null); setGame(g); setGid((n) => n + 1); setScreen('playing');
    void audio.init(); audio.resume(); controls.requestLock();
    window.setTimeout(() => { if (!controls.locked && ref.current === 'playing') { setScreen('paused'); audio.suspend(); } }, 700);
    return true;
  };
  const newGame = () => {
    setTesting(false);
    if (!playMap) { start(undefined); return; }
    const errs = validate(playMap.map).filter((p) => p.level === 'erro');
    if (errs.length) { setNote(`"${playMap.name}" ainda não está pronto: ${errs[0].msg} Abra no editor.`); return; }
    start(toLayout(playMap.map));
  };
  const cycleMap = () => {
    const ids = ['', ...saves.map((s) => s.id)], next = ids[(ids.indexOf(playId) + 1) % ids.length];
    setPlayId(next); setPlayMap(next); setNote(null);
  };
  const leaveGame = () => {
    if (!controls.noLock) document.exitPointerLock?.();
    controls.locked = false; controls.keys.clear(); audio.suspend(); setGame(null); setPanel('none');
  };
  const toMenu = () => { leaveGame(); setTesting(false); setSaves(listMaps()); setScreen('menu'); };
  const toEditor = () => { leaveGame(); setTesting(false); setScreen('editor'); };
  const openEditor = (map: EditMap, saved: Saved | null) => {
    session.current = { history: new History(map), id: saved?.id ?? null, saved: saved ? map : null };
    setScreen('editor');
  };
  const saveEditing = (map: EditMap) => {
    const s = session.current; if (!s) return;
    const saved = saveMap(s.id, map); s.id = saved.id; s.saved = map; setSaves(listMaps()); setTick((n) => n + 1);
  };
  const testEditing = (map: EditMap) => { setTesting(true); if (!start(toLayout(map))) { setTesting(false); window.alert(lastError.current); } };
  const exitEditor = () => {
    const s = session.current;
    if (s && s.history.now !== s.saved && !window.confirm('Sair sem salvar? As mudanças deste mapa serão perdidas.')) return;
    session.current = null; setSaves(listMaps()); setScreen('editorHome');
  };
  const end = (r: 'dead' | 'escaped') => { setScreen(r); if (!controls.noLock) document.exitPointerLock?.(); controls.locked = false; controls.keys.clear(); };
  const togglePs2 = () => { controls.ps2 = !controls.ps2; setPs2(controls.ps2); };
  const time = game ? `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}` : '';
  const ps2Item = { label: `FILTRO PS2: ${ps2 ? 'LIGADO' : 'DESLIGADO'}`, act: togglePs2 };
  const back = testing ? { label: 'VOLTAR AO EDITOR', act: toEditor } : { label: 'MENU PRINCIPAL', act: toMenu };

  return (
    <div className={'app' + (screen === 'playing' ? '' : screen === 'editor' ? ' in-editor' : ' in-menu')}>
      {(screen === 'menu' || screen === 'editorHome' || screen === 'multi') && <MenuBackground ps2={ps2} music={music} />}
      {screen === 'multi' && <MultiplayerScreen onRoom={enterRoom} onBack={() => { setNetNote(null); setScreen('menu'); }} notice={netNote} />}
      {screen === 'room' && net && ((net.phase === 'partida' || net.phase === 'resultado')
        ? <MatchScene session={net} controls={controls} audio={audio} onLeave={leaveRoom} />
        : <RoomScreen session={net} onLeave={leaveRoom} ps2={ps2} />)}
      {screen === 'editorHome' && <EditorHome onOpen={openEditor} onBack={toMenu} />}
      {screen === 'editor' && session.current && <Suspense fallback={<div className="ps2-screen"><p className="ps2-note">CARREGANDO O EDITOR…</p></div>}><Editor session={session.current} onSave={saveEditing} onTest={testEditing} onExit={exitEditor} /></Suspense>}
      {game && screen !== 'menu' && <GameCanvas key={gid} game={game} controls={controls} audio={audio} paused={screen !== 'playing'} onEnd={end} />}
      {game && (screen === 'playing' || screen === 'paused') && <Hud game={game} />}
      {screen === 'menu' && (
        <div className="ps2-screen">
          <header className="ps2-title">
            <h1>O CARNICEIRO</h1>
            <p>A escola está vazia. Os armários, não.</p>
          </header>
          {panel === 'none' ? (
            <>
              <MenuList items={[
                { label: 'NOVO JOGO', act: newGame },
                { label: `PESADELO: ${PES_NAMES[pes].toUpperCase()}`, act: cyclePes },
                { label: `DIFICULDADE: ${DIF_NAMES[dif].toUpperCase()}`, act: cycleDif },
                { label: `SONHADOR: ${SON_NAMES[son].toUpperCase()}`, act: cycleSon },
                ...(saves.length ? [{ label: `MAPA: ${playMap ? playMap.name.toUpperCase() : 'ESCOLA'}`, act: cycleMap }] : []),
                { label: 'MULTIPLAYER', act: () => { setNote(null); setScreen('multi'); } },
                { label: 'EDITOR DE MAPA', act: () => { setNote(null); setSaves(listMaps()); setScreen('editorHome'); } },
                { label: 'CONTROLES', act: () => setPanel('controls') }, ps2Item,
              ]} />
              {note && <p className="ps2-note">{note}</p>}
            </>
          ) : (
            <div className="ps2-panel">
              <h2>CONTROLES</h2>
              <p className="goal">Ache as 3 chaves e abra a saída do saguão.</p>
              <dl>{CONTROLS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              <p className="tip">Mãos nas paredes e no chão: passe agachado ou segure a lanterna nelas. Corpos dormindo nas salas: passe agachado — o tiro não mata, só derruba por 2 minutos.</p>
              <p className="tip">Armário que treme: ele entrou. Névoa e rosnado: ele está lá dentro. Use fones de ouvido.</p>
              <MenuList items={[{ label: 'VOLTAR', act: () => setPanel('none') }]} />
            </div>
          )}
          <footer className="ps2-foot">{sound ? '' : 'CLIQUE OU APERTE UMA TECLA PARA O SOM · '}↑↓ ESCOLHER · ENTER CONFIRMAR</footer>
        </div>
      )}
      {screen === 'paused' && (
        <div className="ps2-screen dim">
          <header className="ps2-title small"><h1>PAUSA</h1></header>
          <MenuList items={[{ label: 'CONTINUAR', act: () => controls.requestLock() }, ps2Item, back]} />
        </div>
      )}
      {screen === 'dead' && (
        <div className="ps2-screen dead">
          <header className="ps2-title"><h1>VOCÊ FOI PEGO</h1><p>Sobreviveu por {time} · chaves {game?.player.keys}/3</p></header>
          <MenuList items={[{ label: 'TENTAR DE NOVO', act: () => start() }, back]} />
        </div>
      )}
      {screen === 'escaped' && (
        <div className="ps2-screen win">
          <header className="ps2-title"><h1>VOCÊ ESCAPOU</h1><p>Tempo: {time}</p></header>
          <MenuList items={[{ label: 'JOGAR DE NOVO', act: () => start() }, back]} />
        </div>
      )}
      {screen !== 'playing' && screen !== 'editor' && <div className="crt" />}
    </div>
  );
}
