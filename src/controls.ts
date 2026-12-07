import type { Input } from './sim/game';

/** Keyboard + mouse look. Edges (E, Space, F) are consumed by read(). */
export class Controls {
  keys = new Set<string>(); yaw = 0; pitch = 0; locked = false; flashlight = true; noLock = false;
  /** how much of the mouse's turn is taken (1: all of it; the Zelador with his blade down turns heavily) */
  sens = 1;
  /** PS2-style filter (P) */
  ps2 = new URLSearchParams(location.search).get('ps2') !== '0';
  private ePressed = false; private spacePressed = false; private firePressed = false; private rPressed = false; private el: HTMLElement | null = null;
  onLock: (locked: boolean) => void = () => {};

  private kd = (e: KeyboardEvent) => {
    if (!this.locked) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'KeyE') this.ePressed = true;
    if (e.code === 'Space') this.spacePressed = true;
    if (e.code === 'KeyF') this.flashlight = !this.flashlight;
    if (e.code === 'KeyP') this.ps2 = !this.ps2;
    if (e.code === 'KeyR') this.rPressed = true;
  };
  private ku = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  private mm = (e: MouseEvent) => {
    if (!this.locked || this.noLock) return;
    const k = 0.0022 * this.sens;
    this.yaw -= e.movementX * k; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * k));
  };
  private md = (e: MouseEvent) => { if (this.locked && e.button === 2) this.keys.add('Mouse2'); if (this.locked && e.button === 0) { this.firePressed = true; this.keys.add('Mouse0'); } };
  private mu = (e: MouseEvent) => { if (e.button === 2) this.keys.delete('Mouse2'); if (e.button === 0) this.keys.delete('Mouse0'); };
  private ctx = (e: Event) => e.preventDefault();
  private plc = () => { if (this.noLock) return; this.setLocked(document.pointerLockElement === this.el); };
  private blur = () => { this.keys.clear(); };
  setLocked(v: boolean) { if (this.locked === v) return; this.locked = v; this.keys.clear(); this.ePressed = this.spacePressed = this.firePressed = this.rPressed = false; this.onLock(v); }

  attach(el: HTMLElement) {
    this.el = el;
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku); window.addEventListener('blur', this.blur);
    document.addEventListener('mousemove', this.mm); document.addEventListener('mousedown', this.md); document.addEventListener('mouseup', this.mu);
    document.addEventListener('contextmenu', this.ctx); document.addEventListener('pointerlockchange', this.plc);
  }
  detach() {
    window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku); window.removeEventListener('blur', this.blur);
    document.removeEventListener('mousemove', this.mm); document.removeEventListener('mousedown', this.md); document.removeEventListener('mouseup', this.mu);
    document.removeEventListener('contextmenu', this.ctx); document.removeEventListener('pointerlockchange', this.plc);
  }
  requestLock() {
    if (this.noLock) { this.setLocked(true); return; }
    try { const r = this.el?.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } catch { /* sem pointer lock */ }
  }
  read(): Input {
    const k = this.keys, d = (a: string, b: string) => (k.has(a) || k.has(b) ? 1 : 0);
    const inp: Input = {
      mx: d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), mz: d('KeyW', 'ArrowUp') - d('KeyS', 'ArrowDown'), yaw: this.yaw,
      run: k.has('ShiftLeft') || k.has('ShiftRight'), sneak: k.has('KeyC'), interact: k.has('KeyE'), interactPressed: this.ePressed,
      heal: k.has('KeyQ') || k.has('Mouse2'), skillPressed: this.spacePressed, light: this.flashlight, firePressed: this.firePressed, reloadPressed: this.rPressed,
      fire: k.has('Mouse0'), skillId: 0, skillOk: false, aim: -1,
    };
    this.ePressed = false; this.spacePressed = false; this.firePressed = false; this.rPressed = false;
    return inp;
  }
}
