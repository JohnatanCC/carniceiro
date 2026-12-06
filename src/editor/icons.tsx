/** Editor icons, drawn as one-colour 24×24 strokes (the approved concept), and the dark silhouettes of the catalog cards. */
const P: Record<string, string> = {
  back: 'M15 5l-7 7 7 7', cursor: 'M6 3l12 9-6 1-3 6z', undo: 'M8 9H4V5M4.5 9A8 8 0 1 1 5 16', redo: 'M16 9h4V5M19.5 9A8 8 0 1 0 19 16',
  play: 'M7 4l13 8-13 8z', save: 'M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-6h8v6', search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20',
  wall: 'M3 5h18v14H3zM3 9.7h18M3 14.3h18M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19',
  floor: 'M12 4l9 5-9 5-9-5zM7.5 6.5l9 5M16.5 6.5l-9 5M3 9v4l9 5 9-5V9',
  struct: 'M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6', open: 'M4 21V3h9v18M13 5l6 2v14l-6-2M3 21h18',
  chair: 'M7 3v18M7 12h10v9M7 8h7', locker: 'M6 3h12v18H6zM12 3v18M8.5 6h2M13.5 6h2M8.5 8.5h2M13.5 8.5h2M10.5 13v2M13.5 13v2',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9V16h-7v-2.1A6 6 0 0 1 12 3z', deco: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5h.5',
  flag: 'M5 21V4h12l-2 4 2 4H5', drop: 'M14 4l6 6-2 2-6-6zM13 7l-8 8-1 5 5-1 8-8', erase: 'M4 15l9-9 6 6-7 7H8zM11 19h9',
  rotate: 'M19 12a7 7 0 1 1-2.1-5M19 4v4h-4', dup: 'M8 8h12v12H8zM4 16V4h12', trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  'rot-l': 'M5 12a7 7 0 1 0 2.1-5M5 4v4h4', 'rot-r': 'M19 12a7 7 0 1 1-2.1-5M19 4v4h-4',
  't-line': 'M4 18L20 6', 't-room': 'M4 5h16v14H4z', 't-gap': 'M3 12h6M15 12h6M9 8v8M15 8v8', 't-brush': 'M14 4l6 6-8 8-6-6zM6 12l-3 8 8-3',
  't-tile': 'M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7h-7zM4 13h7v7H4z', 't-area': 'M4 4h16v16H4z', 't-bucket': 'M4 11l7-7 7 7-7 7zM19 15s2 2.5 2 3.5a2 2 0 0 1-4 0c0-1 2-3.5 2-3.5',
  't-erase': 'M4 15l9-9 6 6-7 7H8zM11 19h9', warn: 'M12 3l10 18H2zM12 10v5M12 17.5v.5', ok: 'M4 12l5 5L20 6', layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
};
const THICK = new Set(['t-line', 't-room']);
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={P[name] ?? P.deco} fill="none" stroke="currentColor" strokeWidth={THICK.has(name) ? 2.4 : 1.6} strokeLinejoin="round" strokeDasharray={name === 't-area' ? '3 2' : undefined} />
    </svg>
  );
}

/** Card art: dark objects on the cream card, 60 × 54. */
const D = '#2a2522', M = '#4a433d', L = '#8a8070';
const ART: Record<string, JSX.Element> = {
  '^': <g><path d="M8 46h8v-7h8v-7h8v-7h8v-7h8v-7h4v35H8z" fill={M} stroke={D} strokeWidth="1.5" /><path d="M8 34l44-26" stroke={D} strokeWidth="2" /></g>,
  o: <g><rect x="22" y="6" width="16" height="42" fill={M} stroke={D} strokeWidth="1.5" /><rect x="19" y="4" width="22" height="5" fill={D} /><rect x="19" y="45" width="22" height="5" fill={D} /></g>,
  '~': <g><rect x="8" y="12" width="44" height="30" fill="none" stroke={D} strokeWidth="1.5" strokeDasharray="4 3" /><path d="M14 36l10-14 8 9 6-6 8 11z" fill={L} /></g>,
  R: <g><path d="M6 48l6-14 10 4 6-12 12 6 6-8 8 24z" fill={M} stroke={D} strokeWidth="1.5" /><path d="M14 20l14-8" stroke={D} strokeWidth="3" /></g>,
  D: <g><path d="M14 50V6h32v44" fill="none" stroke={D} strokeWidth="3" /><rect x="14" y="6" width="32" height="8" fill={M} /><path d="M6 50h48" stroke={D} strokeWidth="2" /></g>,
  W: <g><rect x="10" y="10" width="40" height="30" fill={L} stroke={D} strokeWidth="2.5" /><path d="M30 10v30M10 25h40" stroke={D} strokeWidth="2" /><rect x="8" y="40" width="44" height="5" fill={M} /></g>,
  k: <g><rect x="10" y="18" width="40" height="7" fill={M} stroke={D} strokeWidth="1.5" /><path d="M14 25v22M46 25v22" stroke={D} strokeWidth="3" /><rect x="16" y="25" width="28" height="9" fill={D} /></g>,
  t: <g><rect x="6" y="18" width="48" height="6" fill={M} stroke={D} strokeWidth="1.5" /><path d="M10 24v24M50 24v24" stroke={D} strokeWidth="3.5" /></g>,
  b: <g><rect x="6" y="26" width="48" height="6" fill={M} stroke={D} strokeWidth="1.5" /><path d="M10 32v14M50 32v14" stroke={D} strokeWidth="3.5" /></g>,
  s: <g><rect x="12" y="4" width="36" height="46" fill={M} stroke={D} strokeWidth="1.5" /><path d="M12 16h36M12 28h36M12 40h36" stroke={D} strokeWidth="2" /><path d="M16 15V7M20 15V8M25 15V6M34 27v-8M38 27v-7" stroke={L} strokeWidth="2.5" /></g>,
  a: <g><rect x="12" y="20" width="36" height="30" fill={M} stroke={D} strokeWidth="1.5" /><path d="M12 35h36M26 27h8M26 42h8" stroke={D} strokeWidth="2" /></g>,
  v: <g><rect x="14" y="4" width="32" height="46" fill={L} stroke={D} strokeWidth="2" /><path d="M14 20h32M14 34h32" stroke={D} strokeWidth="1.5" /><rect x="14" y="40" width="32" height="10" fill={M} /></g>,
  n: <g><rect x="4" y="22" width="52" height="26" fill={M} stroke={D} strokeWidth="1.5" /><rect x="2" y="18" width="56" height="5" fill={D} /></g>,
  B: <g><rect x="6" y="28" width="48" height="10" fill={L} stroke={D} strokeWidth="1.5" /><rect x="6" y="18" width="5" height="30" fill={D} /><rect x="49" y="24" width="5" height="24" fill={D} /><rect x="12" y="24" width="12" height="5" fill="#d8d0bf" stroke={D} /></g>,
  z: <g><rect x="6" y="18" width="48" height="16" fill={M} stroke={D} strokeWidth="1.5" /><rect x="4" y="30" width="52" height="12" fill={M} stroke={D} strokeWidth="1.5" /><path d="M8 42v6M52 42v6" stroke={D} strokeWidth="3" /></g>,
  p: <g><rect x="6" y="12" width="48" height="24" fill={D} /><path d="M6 30h48" stroke={L} strokeWidth="4" /><path d="M12 30v4M18 30v4M24 30v4M30 30v4M36 30v4M42 30v4M48 30v4" stroke={D} strokeWidth="1.5" /><path d="M10 36v12M50 36v12" stroke={D} strokeWidth="3" /></g>,
  i: <g><path d="M30 20v28M20 48h20" stroke={D} strokeWidth="2.5" /><path d="M16 8h28l-4 12H20z" fill={M} stroke={D} strokeWidth="1.5" /></g>,
  L: <g><rect x="18" y="4" width="24" height="46" fill={M} stroke={D} strokeWidth="1.5" /><path d="M30 4v46" stroke={D} strokeWidth="1.2" /><path d="M21 9h6M33 9h6M21 12h6M33 12h6M21 15h6M33 15h6" stroke={L} strokeWidth="1.2" /><path d="M27 27v4M33 27v4" stroke={L} strokeWidth="1.6" /></g>,
  c: <g><rect x="12" y="16" width="36" height="34" fill={M} stroke={D} strokeWidth="1.5" /><path d="M12 27h36M12 38h36" stroke={D} strokeWidth="2" /><path d="M27 21h6M27 32h6M27 43h6" stroke={L} strokeWidth="2.5" /></g>,
  C: <g><rect x="14" y="4" width="32" height="46" fill={M} stroke={D} strokeWidth="1.5" /><path d="M30 4v46" stroke={D} strokeWidth="1.5" /><path d="M27 24v6M33 24v6" stroke={L} strokeWidth="2" /></g>,
  P: <g><path d="M8 6h6v44H8zM16 8h6v42h-6zM24 5h6v45h-6zM32 8h6v42h-6zM40 6h6v44h-6zM48 7h5v43h-5z" fill={M} stroke={D} strokeWidth="1" /><path d="M8 16h45M8 40h45M10 44L50 12" stroke={D} strokeWidth="3" /></g>,
  '*': <g><rect x="10" y="8" width="40" height="7" fill={D} /><rect x="14" y="15" width="32" height="5" fill="#e0b45a" stroke={D} /><path d="M18 26l-4 10M30 26v12M42 26l4 10" stroke="#b08a3a" strokeWidth="2" /></g>,
  '+': <g><rect x="10" y="8" width="40" height="7" fill={D} /><rect x="14" y="15" width="32" height="5" fill="#9fc0d0" stroke={D} /><path d="M18 26l-4 10M30 26v12M42 26l4 10" stroke="#6f93a3" strokeWidth="2" /></g>,
  y: <g><path d="M30 12v38M22 50h16" stroke={D} strokeWidth="3" /><rect x="22" y="6" width="16" height="7" fill="#9fc0d0" stroke={D} /></g>,
  q: <g><path d="M22 34h16l-3 16H25z" fill={M} stroke={D} strokeWidth="1.5" /><path d="M30 34C26 22 18 20 14 14M30 34c2-12 8-18 14-22M30 34V8" fill="none" stroke={D} strokeWidth="2.5" /></g>,
  f: <g><rect x="8" y="38" width="44" height="10" fill={M} stroke={D} strokeWidth="1.5" /><path d="M30 38V22" stroke={D} strokeWidth="3" /><circle cx="30" cy="16" r="12" fill={M} stroke={D} strokeWidth="1.5" /></g>,
  x: <g><path d="M18 14h24l-3 36H21z" fill={M} stroke={D} strokeWidth="1.5" /><rect x="16" y="10" width="28" height="5" fill={D} /><path d="M26 20v24M34 20v24" stroke={D} strokeWidth="1.2" /></g>,
  h: <g><rect x="20" y="20" width="20" height="30" fill={L} stroke={D} strokeWidth="1.5" /><rect x="16" y="14" width="28" height="8" fill={M} stroke={D} strokeWidth="1.5" /><path d="M30 14c0-4 4-6 6-4" fill="none" stroke={D} strokeWidth="1.5" /></g>,
  e: <g><circle cx="30" cy="10" r="6" fill="#d8d0bf" stroke={D} strokeWidth="1.5" /><path d="M30 16v20M22 22h16M23 26h14M24 30h12M30 36l-6 14M30 36l6 14M22 22l-6 12M38 22l6 12" stroke={D} strokeWidth="2" /></g>,
  g: <g><path d="M10 40l12-6 6 8 10-10 12 8M16 30l6 4M36 24l2 8" fill="none" stroke={D} strokeWidth="1.5" /><path d="M20 44l6-4 2 6zM38 36l6 2-4 4zM14 34l4-2v5z" fill={L} stroke={D} /></g>,
  spawn: <g><circle cx="30" cy="30" r="16" fill="none" stroke="#3d6b2e" strokeWidth="3" /><path d="M30 18l8 16h-16z" fill="#3d6b2e" /></g>,
  exit: <g><rect x="16" y="8" width="28" height="42" fill={M} stroke={D} strokeWidth="2" /><rect x="20" y="2" width="20" height="7" fill="#3d9b4a" stroke={D} /><path d="M36 30h3" stroke={L} strokeWidth="3" /></g>,
  monster: <g><path d="M30 6c-8 0-12 6-12 14 0 6 3 9 3 12h18c0-3 3-6 3-12 0-8-4-14-12-14z" fill={D} /><path d="M24 20l4 3M36 20l-4 3" stroke="#c9473b" strokeWidth="2.5" /><path d="M21 32l-5 18M39 32l5 18M24 34h12v16H24z" fill={M} stroke={D} strokeWidth="1.5" /><path d="M46 8l6 16-3 1-6-16z" fill="#7a7670" stroke={D} /></g>,
};
export function ItemArt({ ch, size = 60 }: { ch: string; size?: number }) {
  return <svg width={size} height={size * 0.9} viewBox="0 0 60 54" aria-hidden="true">{ART[ch] ?? <rect x="14" y="10" width="32" height="34" fill={M} />}</svg>;
}
