import { useEffect, useState } from 'react';
import { Game, MAX_HP, KEYS_NEEDED, BARRELS } from './sim/game';

function useTick(ms = 50) { const [, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]); }
const ACTION: Record<string, string> = { search: 'Procurando…', heal: 'Curando…', lock: 'Trancando…', exit: 'Abrindo a saída…' };
const arc = (a0: number, a1: number, r: number) => {
  const pt = (a: number) => [50 + r * Math.sin(a * 2 * Math.PI), 50 - r * Math.cos(a * 2 * Math.PI)];
  const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 0.5 ? 1 : 0} 1 ${x1} ${y1}`;
};

export function Hud({ game }: { game: Game }) {
  useTick();
  const p = game.player, a = p.action, s = game.skill, hurt = p.hp <= 2 && p.hp > 0, live = game.status === 'playing';
  return (
    <div className="hud">
      <div className="shade" />
      <div className="grain" />
      <div className={'vignette' + (hurt ? ' hurt' : '')} style={{ opacity: live ? Math.min(1, (hurt ? 0.55 : 0) + p.invuln * 0.7) : game.status === 'dead' ? 0.9 : 0 }} />
      <div className="cross" />
      {game.message && <div className="toast">{game.message.text}</div>}
      <div className="center">
        {live && p.held > 0 ? <div className="label held">Preso!</div> : a ? (<><div className="label">{ACTION[a.kind]}</div><div className="bar"><i style={{ width: `${Math.min(100, a.progress * 100)}%` }} /></div></>)
          : !live ? null : game.prompt ? <div className="label">{game.prompt}</div>
          : p.medkit > 0 && p.hp < MAX_HP ? <div className="label dim">[Q] Segure para curar</div> : null}
      </div>
      {s && (
        <div className="skill">
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" className="ring" />
            <path d={arc(s.zone, s.zone + s.len, 42)} className="zone" />
            {s.phase === 'run' && <line x1="50" y1="50" x2={50 + 46 * Math.sin(s.angle * 2 * Math.PI)} y2={50 - 46 * Math.cos(s.angle * 2 * Math.PI)} className="needle" />}
          </svg>
          <span>ESPAÇO</span>
        </div>
      )}
      <div className="health">
        <div className="bars">{Array.from({ length: MAX_HP }, (_, i) => <i key={i} className={i < p.hp ? (hurt ? 'on low' : 'on') : ''} />)}</div>
        <div className="state">{hurt ? 'FERIDO' : ' '}</div>
      </div>
      <div className="ammo">
        <div className="shells">{Array.from({ length: BARRELS }, (_, i) => <i key={i} className={i < game.gun.loaded ? 'on' : ''} />)}</div>
        <div><b>{game.gun.reserve}</b> cartuchos</div>
        {game.gun.reloading > 0 && <div className="dim">Recarregando…</div>}
        {game.gun.loaded === 0 && game.gun.reserve === 0 && game.gun.reloading === 0 && <div className="dim">Sem munição</div>}
      </div>
      <div className="items">
        <div><b>{p.keys}/{KEYS_NEEDED}</b> chaves</div>
        <div><b>{p.locks}</b> trancas</div>
        <div><b>{p.medkit > 0 ? `${p.medkit}/4` : '—'}</b> kit médico</div>
      </div>
    </div>
  );
}
