import { useState } from 'react';
import './editor.css';
import { blankMap, fromSchool, type EditMap } from './model';
import { listMaps, deleteMap, type Saved } from './storage';
import { Icon } from './icons';

type Start = 'vazio' | 'planta' | 'copia';
const STARTS: { id: Start; name: string; note: string; rooms: [number, number, number, number, string?][] }[] = [
  { id: 'vazio', name: 'Terreno vazio', note: 'só o chão e a grade', rooms: [] },
  { id: 'planta', name: 'Planta da escola', note: 'só as paredes, portas e escadas, sem objetos', rooms: [[8, 8, 60, 28], [68, 8, 74, 28], [8, 36, 134, 12, '#3a3d40'], [8, 48, 50, 18], [84, 48, 58, 18]] },
  { id: 'copia', name: 'Cópia completa', note: 'a escola inteira para reorganizar', rooms: [[8, 8, 60, 28, '#3b2e24'], [68, 8, 74, 28], [8, 36, 134, 12, '#3a3d40'], [8, 48, 50, 18], [84, 48, 58, 18, '#2a1a17']] },
];
const SIZES: [string, number, string][] = [['Pequeno', 32, '32 × 32 m · uma casa ou um andar pequeno'], ['Médio', 48, '48 × 48 m · um prédio com pátio'], ['Grande', 64, '64 × 64 m · o tamanho da escola']];

/** Editor start screen: saved maps, and the "Novo mapa" dialog of the approved concept. */
export function EditorHome({ onOpen, onBack }: { onOpen(map: EditMap, saved: Saved | null): void; onBack(): void }) {
  const [maps, setMaps] = useState(listMaps);
  const [creating, setCreating] = useState(maps.length === 0);
  const [name, setName] = useState('Escola — layout novo');
  const [start, setStart] = useState<Start>('planta');
  const [size, setSize] = useState(1);
  const [floors, setFloors] = useState<1 | 2>(2);
  const fromSchoolStart = start !== 'vazio';
  const create = () => {
    const n = name.trim() || 'Mapa sem nome';
    const m = start === 'vazio' ? blankMap(n, SIZES[size][1], floors) : { ...fromSchool(start === 'copia' ? 'full' : 'walls'), name: n };
    onOpen(m, null);
  };
  const ago = (t: number) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'agora' : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : new Date(t).toLocaleDateString('pt-BR'); };

  return (
    <div className="ps2-screen edh">
      <header className="ps2-title small"><h1>EDITOR DE MAPA</h1><p>Monte o seu próprio prédio. O mapa original nunca é alterado.</p></header>
      {!creating ? (
        <div className="edh-list">
          <button className="edh-new" onClick={() => setCreating(true)}><Icon name="plus" size={18} />NOVO MAPA</button>
          {maps.map((s) => (
            <div key={s.id} className="edh-item">
              <button className="edh-open" onClick={() => onOpen(s.map, s)}><b>{s.name}</b><span>{s.map.size} × {s.map.size} m · {s.map.floors} andar{s.map.floors > 1 ? 'es' : ''} · salvo {ago(s.updated)}</span></button>
              <button className="ed-ib" title="Apagar este mapa" onClick={() => { if (window.confirm(`Apagar "${s.name}"? Não dá para desfazer.`)) { deleteMap(s.id); setMaps(listMaps()); } }}><Icon name="trash" size={17} /></button>
            </div>
          ))}
          <button className="edh-back" onClick={onBack}>VOLTAR</button>
        </div>
      ) : (
        <div className="edh-dialog">
          <label className="cap small">Nome do mapa<input className="ed-fld big" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <div className="edh-field"><span className="cap small">Começar de</span>
            <div className="edh-tpls">
              {STARTS.map((t) => (
                <button key={t.id} className={'edh-tpl' + (start === t.id ? ' on' : '')} onClick={() => { setStart(t.id); if (t.id !== 'vazio') setFloors(2); }}>
                  <svg width="150" height="74" viewBox="0 0 150 74">{t.rooms.map(([x, y, w, hh, f], k) => <rect key={k} x={x} y={y} width={w} height={hh} fill={f ?? '#26282b'} stroke="#cfc8b8" strokeWidth="1.2" />)}
                    {t.id === 'copia' && <><circle cx="20" cy="42" r="3" fill="#9bd17a" /><circle cx="134" cy="42" r="3" fill="#e0473a" /></>}</svg>
                  <b>{t.name}</b><span>{t.note}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="edh-row">
            <div className="edh-field"><span className="cap small">Tamanho do terreno</span>
              <div className="ed-chips">{SIZES.map(([n], k) => <button key={n} disabled={fromSchoolStart} className={'ed-chip' + ((fromSchoolStart ? 2 : size) === k ? ' on' : '')} onClick={() => setSize(k)}>{n}</button>)}</div>
              <span className="ed-dim">{fromSchoolStart ? 'a escola ocupa o terreno grande' : SIZES[size][2]}</span>
            </div>
            <div className="edh-field"><span className="cap small">Andares</span>
              <div className="ed-chips">{([1, 2] as const).map((n) => <button key={n} disabled={fromSchoolStart} className={'ed-chip' + (floors === n ? ' on' : '')} onClick={() => setFloors(n)}>{n}</button>)}</div>
              <span className="ed-dim">{floors === 2 ? 'escadas ligam os dois' : 'só o térreo'}</span>
            </div>
          </div>
          <div className="edh-actions">
            <button className="ed-btn ghost" onClick={() => (maps.length ? setCreating(false) : onBack())}>CANCELAR</button>
            <button className="ed-btn red wide" onClick={create}>CRIAR MAPA</button>
          </div>
          <p className="edh-tip">O TESTAR confere o básico antes de jogar: ponto de início, saída, 3 gavetas para as chaves e o Carniceiro.</p>
        </div>
      )}
    </div>
  );
}
