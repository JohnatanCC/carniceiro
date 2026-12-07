import { useEffect, useRef, useState } from 'react';

export interface Item { label: string; act: () => void }

/** PS2-style menu list: the chosen line sits on a red bar; ↑/↓ (or W/S) move, Enter/Space choose, the mouse works too. */
export function MenuList({ items, onKey = true }: { items: Item[]; onKey?: boolean }) {
  const [sel, setSel] = useState(0);
  const ref = useRef({ items, sel }); ref.current = { items, sel };
  useEffect(() => {
    if (!onKey) return;
    const kd = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return; // typing in a field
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
