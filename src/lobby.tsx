import { useEffect, useReducer, useRef, useState } from 'react';
import { MenuList } from './menuList';
import { createRoom, joinRoom } from './net/webrtc';
import { Session } from './net/session';
import { valid, resolveKeys, resolveSize, MAX_KEYS, type MapSize, type RoomState } from './net/room';
import { LobbyCanvas } from './render/lobbyScene';
import { PES_NAMES } from './sim/zelador';
import { SON_NAMES, SON_PERKS, sonDe } from './sim/sonhadores';
import { DIFICULDADES, DIF_NAMES } from './sim/dificuldade';
import './lobby.css';

/** what the Pesadelo changes in a match */
const DIF_NOTE = 'Um golpe do pesadelo derruba o sonhador; a maioria das luzes está apagada; só se ouve a música da perseguição';

const NAME_KEY = 'carniceiro.nome', NAME_MAX = 16, NAME_DEFAULT = 'Sonhador';
const savedName = () => (localStorage.getItem(NAME_KEY) || NAME_DEFAULT).slice(0, NAME_MAX);
const SIZE_LABEL: Record<MapSize, string> = { dinamico: 'Dinâmico', pequeno: 'Pequeno', medio: 'Médio', grande: 'Grande' };
const SIZES: MapSize[] = ['dinamico', 'pequeno', 'medio', 'grande'];

/** MULTIPLAYER: your name, then create a room or join one by its code. */
export function MultiplayerScreen({ onRoom, onBack, notice }: { onRoom: (s: Session) => void; onBack: () => void; notice?: string | null }) {
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(notice ?? null);
  const who = () => { const n = name.trim().slice(0, NAME_MAX) || NAME_DEFAULT; localStorage.setItem(NAME_KEY, n); return n; };
  const create = async () => {
    if (busy) return;
    setBusy('CRIANDO A SALA…'); setErr(null);
    try { const r = await createRoom(); onRoom(Session.host(r.t, r.code, who())); }
    catch (e) { setErr((e as Error).message || 'Não deu para criar a sala'); setBusy(null); }
  };
  const join = async () => {
    if (busy) return;
    const c = code.trim().toUpperCase();
    if (c.length < 4) { setErr('Digite o código da sala'); return; }
    setBusy('ENTRANDO…'); setErr(null);
    try { onRoom(Session.guest(await joinRoom(c), who())); }
    catch (e) { setErr((e as Error).message || 'Não deu para entrar'); setBusy(null); }
  };
  return (
    <div className="ps2-screen">
      <header className="ps2-title small"><h1>MULTIPLAYER</h1><p>Sonhadores fogem. Pesadelos caçam.</p></header>
      <div className="ps2-panel mp-panel">
        <label className="mp-field">SEU NOME
          <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} spellCheck={false} />
        </label>
        <MenuList onKey={!busy} items={[{ label: 'CRIAR SALA', act: create }]} />
        <label className="mp-field">CÓDIGO DA SALA
          <span className="mp-row">
            <input className="mp-code" value={code} maxLength={6} placeholder="K7Q2" spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') void join(); }} />
            <button className="mp-btn" onClick={() => void join()} disabled={!!busy}>ENTRAR</button>
          </span>
        </label>
        <MenuList onKey={false} items={[{ label: 'VOLTAR', act: onBack }]} />
        {busy && <p className="mp-note">{busy}</p>}
        {err && <p className="mp-err">{err}</p>}
      </div>
    </div>
  );
}

const sideLabel = (s: string) => (s === 'pesadelo' ? 'PESADELO' : 'SONHADOR');
function settingsText(r: RoomState) {
  const d = r.members.filter((m) => m.side === 'sonhador').length;
  const size = r.settings.size === 'dinamico' ? `Dinâmico (${SIZE_LABEL[resolveSize(r.settings, d)].toLowerCase()})` : SIZE_LABEL[r.settings.size];
  const keys = r.settings.keys === 'dinamico' ? `Dinâmico (${resolveKeys(r.settings, d)})` : String(r.settings.keys);
  return { size, keys };
}

/** The room: the yard behind, the members, sides, ready, the host's settings and the countdown. */
export function RoomScreen({ session, onLeave, ps2 = true }: { session: Session; onLeave: () => void; ps2?: boolean }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => session.onChange(redraw), [session]);
  const [toast, setToast] = useState<string | null>(null);
  // a refusal shows for a moment; the same refusal again shows again
  const seen = useRef(session.errorSeq);
  useEffect(() => session.onChange(() => { if (session.errorSeq !== seen.current) { seen.current = session.errorSeq; setToast(session.error); } }), [session]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 2600); return () => clearTimeout(id); }, [toast]);
  const r = session.room;
  if (!r) return <div className="ps2-screen"><p className="ps2-note">ENTRANDO NA SALA…</p><MenuList items={[{ label: 'SAIR', act: onLeave }]} /></div>;
  const me = r.members.find((m) => m.id === session.myId), host = session.isHost, s = settingsText(r);
  const keysN = r.settings.keys === 'dinamico' ? null : r.settings.keys;
  return (
    <>
      <LobbyCanvas members={r.members} myId={session.myId} ps2={ps2} />
      <div className="lobby">
        <header className="lobby-code"><span>SALA</span> {r.code}</header>
        <div className="lobby-side">
        <ul className="lobby-members">
          {r.members.map((m) => (
            <li key={m.id} className={(m.id === session.myId ? 'me' : '') + (m.bot ? ' bot' : '')}>
              <b className={'side ' + m.side}>{sideLabel(m.side)}{m.side === 'pesadelo' ? ` · ${PES_NAMES[m.kind ?? 'carniceiro'].toUpperCase()}` : ` · ${SON_NAMES[sonDe(r.members, m.id)].toUpperCase()}`}</b>
              <span className="name">{m.name}{m.id === r.host ? ' ♛' : ''}</span>
              <i className={m.ready ? 'ok on' : 'ok'}>✔</i>
              {host && m.bot && <button className="chip" title={m.side === 'pesadelo' ? 'Trocar o pesadelo do bot' : 'Trocar o sonhador do bot'} onClick={() => session.botKind(m.id)}>⇄</button>}
              {host && m.bot && <button className="chip" title="Tirar o bot" onClick={() => session.removeBot(m.id)}>✕</button>}
            </li>
          ))}
        </ul>
        <div className="lobby-settings">
          {host ? (
            <>
              <div className="set"><span>MAPA</span>{SIZES.map((z) => <button key={z} className={r.settings.size === z ? 'chip on' : 'chip'} onClick={() => session.setSettings({ size: z })}>{SIZE_LABEL[z]}</button>)}<em>{r.settings.size === 'dinamico' ? s.size : ''}</em></div>
              <div className="set"><span>CHAVES</span>
                <button className={keysN === null ? 'chip on' : 'chip'} onClick={() => session.setSettings({ keys: 'dinamico' })}>Dinâmico</button>
                <button className="chip" onClick={() => session.setSettings({ keys: Math.max(1, (keysN ?? resolveKeys(r.settings, r.members.filter((m) => m.side === 'sonhador').length)) - 1) })}>−</button>
                <b className="num">{keysN ?? resolveKeys(r.settings, r.members.filter((m) => m.side === 'sonhador').length)}</b>
                <button className="chip" onClick={() => session.setSettings({ keys: Math.min(MAX_KEYS, (keysN ?? resolveKeys(r.settings, r.members.filter((m) => m.side === 'sonhador').length)) + 1) })}>+</button>
              </div>
              <div className="set"><span>FOGO AMIGO</span><button className={r.settings.friendlyFire ? 'chip on' : 'chip'} onClick={() => session.setSettings({ friendlyFire: !r.settings.friendlyFire })}>{r.settings.friendlyFire ? 'LIGADO' : 'DESLIGADO'}</button></div>
              <div className="set"><span>INIMIGOS DA ESCOLA</span><button className={r.settings.enemies ? 'chip on' : 'chip'} onClick={() => session.setSettings({ enemies: !r.settings.enemies })}>{r.settings.enemies ? 'LIGADO' : 'DESLIGADO'}</button></div>
              <div className="set"><span>BOTS</span><button className="chip" title="Um pesadelo jogado pelo seu computador" onClick={() => session.addBot('pesadelo')}>+ PESADELO</button><button className="chip" title="Um sonhador jogado pelo seu computador" onClick={() => session.addBot('sonhador')}>+ SONHADOR</button></div>
              <div className="set"><span>DIFICULDADE</span>{DIFICULDADES.map((d) => <button key={d} className={r.settings.dificuldade === d ? 'chip on' : 'chip'} title={d === 'pesadelo' ? DIF_NOTE : undefined} onClick={() => session.setSettings({ dificuldade: d })}>{DIF_NAMES[d]}</button>)}</div>
            </>
          ) : (
            <><div className="set"><span>MAPA</span>{s.size}</div><div className="set"><span>CHAVES</span>{s.keys}</div><div className="set"><span>FOGO AMIGO</span>{r.settings.friendlyFire ? 'Ligado' : 'Desligado'}</div><div className="set"><span>INIMIGOS DA ESCOLA</span>{r.settings.enemies ? 'Ligado' : 'Desligado'}</div><div className="set"><span>DIFICULDADE</span>{DIF_NAMES[r.settings.dificuldade ?? 'normal']}</div></>
          )}
        </div>
        </div>
        <div className="lobby-actions">
          <button className="mp-btn swap" title="Trocar de lado" onClick={() => session.toggleSide()}>⇄ {me ? (me.side === 'sonhador' ? 'VIRAR PESADELO' : 'VIRAR SONHADOR') : ''}</button>
          {me?.side === 'sonhador' && <button className="mp-btn" title={SON_PERKS[sonDe(r.members, me.id)]} onClick={() => session.toggleKind()}>SONHADOR: {SON_NAMES[sonDe(r.members, me.id)].toUpperCase()}</button>}
          {me?.side === 'sonhador' && <p className="mp-note perk">{SON_PERKS[sonDe(r.members, me.id)]}</p>}
          {me?.side === 'pesadelo' && <button className="mp-btn" title="Trocar de pesadelo" onClick={() => session.toggleKind()}>PESADELO: {PES_NAMES[me.kind ?? 'carniceiro'].toUpperCase()}</button>}
          <button className={'mp-btn ready' + (me?.ready ? ' on' : '')} onClick={() => session.setReady(!me?.ready)}>{me?.ready ? '✔ PRONTO' : 'PRONTO'}</button>
          <button className="mp-btn" onClick={onLeave}>SAIR</button>
          {!valid(r) && <p className="mp-note">Precisa de 1 a 2 pesadelos e 1 a 4 sonhadores</p>}
        </div>
        {r.countdown !== null && <div className="lobby-count">Começando em {Math.max(1, Math.ceil(r.countdown))}…</div>}
        {toast && <div className="toast">{toast}</div>}
      </div>
    </>
  );
}
