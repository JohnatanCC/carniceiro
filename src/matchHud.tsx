import { useEffect, useState } from 'react';
import type { Session } from './net/session';
import type { Member } from './net/room';
import type { SnapPlayer, Doors, Result } from './sim/match';
import { SON_HP, CHANCES, POWER_CD } from './sim/mrules';
import { BURST_CHARGES, BURST_RECHARGE, type WireState } from './sim/zelador';
import { BARRELS, MEDKIT_CHARGES, stepSkill, type Skill } from './sim/rules';

type Icon = 'vivo' | 'morto' | 'fugiu' | 'fora' | 'saiu';
export interface TeamRow { id: string; name: string; icon: Icon; hp: number; chances: number; respawn: number | null }

/** The dreamers of the match, in the room's order: how each is doing (one who left the match is 'saiu'). */
export function teamRows(players: SnapPlayer[], members: Member[]): TeamRow[] {
  return members.filter((m) => m.side === 'sonhador').map((m) => {
    const s = players.find((p) => p.id === m.id)?.son;
    if (!s) return { id: m.id, name: m.name, icon: 'saiu', hp: 0, chances: 0, respawn: null };
    return { id: m.id, name: m.name, icon: s.life, hp: s.hp, chances: s.chances, respawn: s.life === 'morto' ? Math.ceil(s.respawn) : null };
  });
}
export const keysText = (d: Doors) => `CHAVES ${d.keys} / ${d.need}`;
const clock = (t: number) => { const s = Math.ceil(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** The doors' line: the time left while open, closed for good with spikes, nothing before. */
export function exitText(d: Doors): string | null {
  if (d.spikes) return 'PORTAS FECHADAS';
  if (d.open && d.timer !== null) return `SAÍDA ABERTA ${clock(d.timer)}`;
  return null;
}
/** The end: a dreamer escaped or fell; the nightmare won or lost. One row per dreamer. */
export function resultText(r: Result, myId: string, mySide: 'sonhador' | 'pesadelo', members: Member[]) {
  const mine = r.dreamers.find((d) => d.id === myId);
  const title = mySide === 'pesadelo' ? (r.nightmareWins ? 'VITÓRIA' : 'DERROTA') : mine?.outcome === 'fugiu' ? 'VOCÊ FUGIU' : 'VOCÊ CAIU';
  return { title, rows: r.dreamers.map((d) => ({ name: members.find((m) => m.id === d.id)?.name ?? '?', outcome: d.outcome })) };
}

/** The needle this screen turns for a skill check the host started; `done` once answered (the answer goes once). */
export type LocalSkill = Skill & { id: number; done: boolean };
export function followSkill(local: LocalSkill | null, host: (Skill & { id: number }) | null, dt: number, pressed: boolean): { local: LocalSkill | null; answer: { id: number; ok: boolean } | null } {
  if (!host) return { local: null, answer: null };
  if (!local || local.id !== host.id) local = { phase: 'warn', t: 0, angle: 0, zone: host.zone, len: host.len, id: host.id, done: false };
  if (local.done) return { local, answer: null };
  const r = stepSkill(local, dt, pressed);
  if (!r) return { local, answer: null };
  local.done = true;
  return { local, answer: { id: local.id, ok: r === 'good' } };
}

function useTick(ms = 50) { const [, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]); }
const ACTION: Record<string, string> = { search: 'Procurando…', heal: 'Curando…', deposit: 'Colocando a chave…', revive: 'Ajudando a renascer…' };
const OUTCOME: Record<string, string> = { fugiu: 'fugiu', caiu: 'caiu', saiu: 'saiu' };
const arc = (a0: number, a1: number, r: number) => {
  const pt = (a: number) => [50 + r * Math.sin(a * 2 * Math.PI), 50 - r * Math.cos(a * 2 * Math.PI)];
  const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 0.5 ? 1 : 0} 1 ${x1} ${y1}`;
};

function Team({ rows, full, me }: { rows: TeamRow[]; full: boolean; me: string }) {
  return (
    <ul className={'mh-team' + (full ? '' : ' low')}>
      {rows.map((r) => (
        <li key={r.id} className={r.icon + (r.id === me ? ' me' : '')}>
          <b className="ico">{r.icon === 'vivo' ? '●' : r.icon === 'morto' ? '✕' : r.icon === 'fugiu' ? '➜' : r.icon === 'fora' ? '✝' : '—'}</b>
          <span className="name">{r.name}</span>
          {full && r.icon === 'vivo' && <span className="hp">{Array.from({ length: SON_HP }, (_, i) => <i key={i} className={i < r.hp ? 'on' : ''} />)}</span>}
          {r.icon === 'morto' && r.respawn !== null && <span className="cd">{r.respawn}s</span>}
          {full && (r.icon === 'vivo' || r.icon === 'morto') && <span className="ch">{Array.from({ length: CHANCES }, (_, i) => <i key={i} className={i < r.chances ? 'on' : ''} />)}</span>}
        </li>
      ))}
    </ul>
  );
}
function Top({ doors }: { doors: Doors }) {
  const ex = exitText(doors);
  return <div className="mh-top"><div>{keysText(doors)}</div>{ex && <div className={doors.spikes ? 'spk' : 'open'}>{ex}</div>}</div>;
}

export function SonhadorHud({ session, skill }: { session: Session; skill: { current: LocalSkill | null } }) {
  useTick();
  const v = session.view(), me = v.meState, s = me?.son;
  if (!v.world || !s) return null;
  const a = s.action, sk = skill.current, alive = s.life === 'vivo';
  return (
    <div className="hud">
      {alive && s.hide && <div className="mh-slats" />}
      <div className="cross" />
      <Team rows={teamRows(v.players, session.roster)} full me={session.myId} />
      <Top doors={v.world.doors} />
      <div className="center">
        {!alive ? <div className="label">{s.life === 'morto' ? `Renascendo em ${Math.ceil(s.respawn)}s · clique para ver outro` : s.life === 'fugiu' ? 'Você fugiu · clique para ver outro' : 'Você caiu · clique para ver outro'}</div>
          : a ? (<><div className="label">{ACTION[a.kind]}</div><div className="bar"><i style={{ width: `${Math.min(100, a.progress * 100)}%` }} /></div></>)
          : hideText(s) ? <div className={'label' + (s.hide?.exposed ? ' warn' : '')}>{hideText(s)}</div>
          : me.prompt ? <div className="label">{me.prompt}</div>
          : s.medkit > 0 && s.hp < SON_HP ? <div className="label dim">[Q] Segure para curar</div> : null}
      </div>
      {alive && sk && !sk.done && (
        <div className="skill">
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" className="ring" />
            <path d={arc(sk.zone, sk.zone + sk.len, 42)} className="zone" />
            {sk.phase === 'run' && <line x1="50" y1="50" x2={50 + 46 * Math.sin(sk.angle * 2 * Math.PI)} y2={50 - 46 * Math.cos(sk.angle * 2 * Math.PI)} className="needle" />}
          </svg>
          <span>ESPAÇO</span>
        </div>
      )}
      {alive && (
        <div className="mh-slots">
          <div className="slot"><span className="k">ESPINGARDA</span>
            <div className="shells">{Array.from({ length: BARRELS }, (_, i) => <i key={i} className={i < s.loaded ? 'on' : ''} />)}</div>
            <div><b>{s.reserve}</b> cartuchos{s.reloading > 0 ? ' · recarregando…' : ''}</div>
          </div>
          <div className={'slot' + (s.medkit > 0 ? '' : ' empty')}><span className="k">KIT MÉDICO</span>
            <div><b>{s.medkit > 0 ? `${s.medkit}/${MEDKIT_CHARGES}` : '—'}</b></div>
          </div>
          <div className="slot"><span className="k">CHAVES</span><div><b>{s.keys}</b></div></div>
          {s.quem === 'emy' && <div className={'slot' + (s.quiet > 0 ? ' empty' : '')}><span className="k">SILÊNCIO</span><div><b>{s.quiet > 0 ? `${Math.ceil(s.quiet)} s` : 'pronto'}</b></div></div>}
        </div>
      )}
    </div>
  );
}

export function PesadeloHud({ session, aim }: { session: Session; aim: { current: number } }) {
  useTick();
  const v = session.view();
  if (!v.world) return null;
  const pes = v.meState?.pes, pw = powerHud(pes, aim.current >= 0), zw = wireHud(pes?.wire);
  return (
    <div className="hud">
      <div className="cross" />
      {pes?.kind === 'zelador' ? (
        <div className="mh-power">
          <span className="k">RAJADA FARPADA</span>
          <div className="pips">{Array.from({ length: zw.max }, (_, i) => <i key={i} className={i < zw.charges ? 'on' : ''} />)}</div>
          <div className={'bar' + (zw.bar >= 1 ? ' full' : '')}><i style={{ width: `${zw.bar * 100}%` }} /></div>
          {zw.hints.map((h) => <div key={h} className="hint">{h}</div>)}
        </div>
      ) : (
      <div className="mh-power">
        <span className="k">TELEPORTE</span>
        <div className={'bar' + (pw.bar >= 1 ? ' full' : '')}><i style={{ width: `${pw.bar * 100}%` }} /></div>
        {pw.hints.map((h) => <div key={h} className="hint">{h}</div>)}
      </div>
      )}
      <Top doors={v.world.doors} />
      <Team rows={teamRows(v.players, session.roster)} full={false} me={session.myId} />
    </div>
  );
}

export function ResultScreen({ session }: { session: Session }) {
  const v = session.view(), r = v.world?.result;
  if (!r) return null;
  const mySide = session.roster.find((m) => m.id === session.myId)?.side ?? 'sonhador';
  const t = resultText(r, session.myId, mySide, session.roster);
  const won = mySide === 'pesadelo' ? r.nightmareWins : r.dreamers.find((d) => d.id === session.myId)?.outcome === 'fugiu';
  return (
    <div className={'ps2-screen ' + (won ? 'win' : 'dead')}>
      <header className="ps2-title"><h1>{t.title}</h1><p>{r.nightmareWins ? `O pesadelo venceu · ${r.kills} abatidos` : `Os pesadelos não venceram · ${r.kills} abatidos`}</p></header>
      <ul className="mh-result">{t.rows.map((x, i) => <li key={i}><span>{x.name}</span><b className={x.outcome}>{OUTCOME[x.outcome]}</b></li>)}</ul>
      <p className="ps2-note">Voltando para a sala…</p>
    </div>
  );
}

/** The nightmare's power on its HUD: the TELEPORTE bar (1 ready) and what it can do now. */
export function powerHud(pes: SnapPlayer['pes'] | undefined, aiming: boolean): { bar: number; hints: string[] } {
  const w = pes?.power;
  if (!w) return { bar: 0, hints: [] };
  const bar = w.cooldown > 0 ? Math.max(0, 1 - w.cooldown / POWER_CD) : 1, click = aiming ? ['[CLIQUE] teleportar'] : [];
  if (w.mode === 'armario') return { bar, hints: ['[BOTÃO DIREITO] armários', '[ESPAÇO] sair do armário', ...click] };
  if (w.mode !== 'livre' || w.cooldown > 0) return { bar, hints: [] };
  return { bar, hints: ['[BOTÃO DIREITO] armários', ...click] };
}
/** The Zelador's power on his HUD: the charges he has, the bar of the one coming back (1 with all of them) and what he can do now. */
export function wireHud(w: WireState | undefined): { charges: number; max: number; bar: number; hints: string[] } {
  if (!w) return { charges: 0, max: BURST_CHARGES, bar: 0, hints: [] };
  const bar = w.charges >= BURST_CHARGES ? 1 : Math.min(1, w.recharge / BURST_RECHARGE);
  const hints = !w.down ? ['[BOTÃO DIREITO] espada no chão'] : w.charges <= 0 ? ['sem cargas'] : w.gap > 0 ? [`aguarde ${Math.ceil(w.gap)}s`] : ['[CLIQUE] rajada farpada'];
  return { charges: w.charges, max: BURST_CHARGES, bar, hints };
}
/** A dreamer in a locker: hidden or exposed (null outside one, or getting out). */
export function hideText(son: Pick<NonNullable<SnapPlayer['son']>, 'hide'>): string | null {
  const h = son.hide;
  if (!h || h.mode === 'saindo') return null;
  return h.exposed ? 'EXPOSTO · [E] sair' : 'Escondido · [E] sair';
}
