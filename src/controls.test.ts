import { describe, it, expect } from 'vitest';
import { noInput } from './sim/game';

(globalThis as unknown as { location: { search: string } }).location ??= { search: '' };
const { Controls } = await import('./controls');
type Handlers = { mm: (e: Partial<MouseEvent>) => void; md: (e: Partial<MouseEvent>) => void; mu: (e: Partial<MouseEvent>) => void };

describe('Controls', () => {
  it('fire is held between mousedown and mouseup and cleared on unlock', () => {
    const c = new Controls(), h = c as unknown as Handlers;
    c.noLock = true; c.setLocked(true);
    h.md({ button: 0 });
    let i = c.read();
    expect(i.fire).toBe(true); expect(i.firePressed).toBe(true);
    i = c.read();
    expect(i.fire).toBe(true); expect(i.firePressed).toBe(false); // still held, the press counted once
    h.mu({ button: 0 });
    expect(c.read().fire).toBe(false);
    h.md({ button: 0 }); c.setLocked(false); c.setLocked(true);
    expect(c.read().fire).toBe(false);
    expect(c.read().aim).toBe(-1); // the scene fills the aimed locker
  });
  it('the mouse turns less while something makes it heavy (sens)', () => {
    const c = new Controls(), h = c as unknown as Handlers;
    c.setLocked(true);
    h.mm({ movementX: 100, movementY: 0 }); const full = -c.yaw;
    c.yaw = 0; c.sens = 0.45; h.mm({ movementX: 100, movementY: 0 });
    expect(-c.yaw).toBeCloseTo(full * 0.45);
  });
  it('noInput has fire off and no skill answer', () => {
    const i = noInput();
    expect(i.fire).toBe(false); expect(i.skillId).toBe(0); expect(i.skillOk).toBe(false);
    expect(i.aim).toBe(-1);
  });
});
