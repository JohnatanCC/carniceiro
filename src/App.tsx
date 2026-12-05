import { useEffect, useMemo, useRef, useState } from 'react';
import { Game } from './sim/game';
import { Controls } from './controls';
import { AudioEngine } from './audio';
import { GameCanvas } from './render/scene';
import { MenuBackground } from './render/menuScene';
import { MenuMusic } from './menuMusic';
import { Hud } from './hud';

type Screen = 'menu' | 'playing' | 'paused' | 'dead' | 'escaped';
const params = new URLSearchParams(location.search);
interface Item { label: string; act: () => void }

/** PS2-style menu list: the chosen line sits on a red bar; ↑/↓ (or W/S) move, Enter/Space choose, the mouse works too. */
function MenuList({ items, onKey = true }: { items: Item[]; onKey?: boolean }) {
  const [sel, setSel] = useState(0);
  const ref = useRef({ items, sel }); ref.current = { items, sel };
  useEffect(() => {
    if (!onKey) return;
    const kd = (e: KeyboardEvent) => {
      const { items: it, sel: s } = ref.current;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') { setSel((s + 1) % it.length); e.preventDefault(); }
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') { setSel((s - 1 + it.length) % it.length); e.preventDefault(); }
      else if (e.code === 'Enter' || e.code === 'Space') { it[s]?.act(); e.preventDefault(); }
    };
    window.addEventListener('keydown', kd); return () => window.removeEventListener('keydown', kd);
  }, [onKey]);
  return (
    <nav className="ps2-list">
      {items.map((it, i) => (
        <button key={it.label} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={it.act}>{it.label}</button>
      ))}
    </nav>
  );
}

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
    if (screen !== 'menu') { music.stop(); return; }
    const prep = window.setTimeout(() => music.prepare(), 800);
    if (sound) music.start();
    const go = () => { music.start(); setSound(true); };
    window.addEventListener('pointerdown', go); window.addEventListener('keydown', go);
    return () => { window.clearTimeout(prep); window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
  }, [screen, music, sound]);

  const start = () => {
    const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9) + 1;
    setPanel('none'); setGame(new Game(seed)); setGid((n) => n + 1); setScreen('playing');
    void audio.init(); audio.resume(); controls.requestLock();
    window.setTimeout(() => { if (!controls.locked && ref.current === 'playing') { setScreen('paused'); audio.suspend(); } }, 700);
  };
  const toMenu = () => {
    if (!controls.noLock) document.exitPointerLock?.();
    controls.locked = false; controls.keys.clear(); audio.suspend(); setGame(null); setPanel('none'); setScreen('menu');
  };
  const end = (r: 'dead' | 'escaped') => { setScreen(r); if (!controls.noLock) document.exitPointerLock?.(); controls.locked = false; controls.keys.clear(); };
  const togglePs2 = () => { controls.ps2 = !controls.ps2; setPs2(controls.ps2); };
  const time = game ? `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}` : '';
  const ps2Item = { label: `FILTRO PS2: ${ps2 ? 'LIGADO' : 'DESLIGADO'}`, act: togglePs2 };

  return (
    <div className={'app' + (screen === 'playing' ? '' : ' in-menu')}>
      {screen === 'menu' && <MenuBackground ps2={ps2} music={music} />}
      {game && screen !== 'menu' && <GameCanvas key={gid} game={game} controls={controls} audio={audio} paused={screen !== 'playing'} onEnd={end} />}
      {game && (screen === 'playing' || screen === 'paused') && <Hud game={game} />}
      {screen === 'menu' && (
        <div className="ps2-screen">
          <header className="ps2-title">
            <h1>O CARNICEIRO</h1>
            <p>A escola está vazia. Os armários, não.</p>
          </header>
          {panel === 'none' ? (
            <MenuList items={[{ label: 'NOVO JOGO', act: start }, { label: 'CONTROLES', act: () => setPanel('controls') }, ps2Item]} />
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
          <MenuList items={[{ label: 'CONTINUAR', act: () => controls.requestLock() }, ps2Item, { label: 'MENU PRINCIPAL', act: toMenu }]} />
        </div>
      )}
      {screen === 'dead' && (
        <div className="ps2-screen dead">
          <header className="ps2-title"><h1>VOCÊ FOI PEGO</h1><p>Sobreviveu por {time} · chaves {game?.player.keys}/3</p></header>
          <MenuList items={[{ label: 'TENTAR DE NOVO', act: start }, { label: 'MENU PRINCIPAL', act: toMenu }]} />
        </div>
      )}
      {screen === 'escaped' && (
        <div className="ps2-screen win">
          <header className="ps2-title"><h1>VOCÊ ESCAPOU</h1><p>Tempo: {time}</p></header>
          <MenuList items={[{ label: 'JOGAR DE NOVO', act: start }, { label: 'MENU PRINCIPAL', act: toMenu }]} />
        </div>
      )}
      {screen !== 'playing' && <div className="crt" />}
    </div>
  );
}
