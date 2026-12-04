import { useEffect, useMemo, useRef, useState } from 'react';
import { Game } from './sim/game';
import { Controls } from './controls';
import { AudioEngine } from './audio';
import { GameCanvas } from './render/scene';
import { Hud } from './hud';

type Screen = 'menu' | 'playing' | 'paused' | 'dead' | 'escaped';
const params = new URLSearchParams(location.search);

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [game, setGame] = useState<Game | null>(null);
  const [gid, setGid] = useState(0);
  const controls = useMemo(() => new Controls(), []);
  const audio = useMemo(() => new AudioEngine(), []);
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

  const start = () => {
    const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9) + 1;
    setGame(new Game(seed)); setGid((n) => n + 1); setScreen('playing');
    void audio.init(); audio.resume(); controls.requestLock();
    window.setTimeout(() => { if (!controls.locked && ref.current === 'playing') { setScreen('paused'); audio.suspend(); } }, 700);
  };
  const end = (r: 'dead' | 'escaped') => { setScreen(r); if (!controls.noLock) document.exitPointerLock?.(); controls.locked = false; controls.keys.clear(); };
  const time = game ? `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}` : '';

  return (
    <div className="app">
      {game && <GameCanvas key={gid} game={game} controls={controls} audio={audio} paused={screen !== 'playing'} onEnd={end} />}
      {game && (screen === 'playing' || screen === 'paused') && <Hud game={game} />}
      {screen === 'menu' && (
        <div className="screen menu">
          <h1>O CARNICEIRO</h1>
          <p className="sub">A escola está vazia. Os armários, não.</p>
          <p className="goal">Ache as 3 chaves e abra a saída do saguão.</p>
          <ul>
            <li><b>W A S D</b> andar · <b>Shift</b> correr · <b>C</b> andar agachado (silencioso)</li>
            <li><b>E</b> procurar, trancar armário, derrubar ou pular barricada, pular janela</li>
            <li><b>Q</b> ou botão direito: curar com o kit médico · <b>Espaço</b> teste de perícia</li>
            <li><b>Clique esquerdo</b> atirar com a escopeta · <b>R</b> recarregar · cada busca dá 1 cartucho</li>
            <li><b>F</b> lanterna · <b>P</b> filtro PS2 · <b>Esc</b> pausar</li>
            <li>Mãos nas paredes e no chão: passe agachado ou segure a lanterna nelas</li>
            <li>Corpos dormindo nas salas: passe agachado. O tiro não mata, só derruba por 2 minutos</li>
          </ul>
          <p className="tip">Armário que treme: ele entrou. Névoa e rosnado: ele está lá dentro. Use fones de ouvido.</p>
          <button onClick={start}>Entrar na escola</button>
        </div>
      )}
      {screen === 'paused' && (<div className="screen pause" onClick={() => controls.requestLock()}><h2>Pausado</h2><p>Clique para continuar</p></div>)}
      {screen === 'dead' && (<div className="screen dead"><h1>VOCÊ FOI PEGO</h1><p>Sobreviveu por {time} · chaves {game?.player.keys}/3</p><button onClick={start}>Tentar de novo</button></div>)}
      {screen === 'escaped' && (<div className="screen win"><h1>VOCÊ ESCAPOU</h1><p>Tempo: {time}</p><button onClick={start}>Jogar de novo</button></div>)}
    </div>
  );
}
