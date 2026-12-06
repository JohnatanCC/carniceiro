import { GameMap, buildMap, surface, levelOf, idx, H, STEP, FLOOR, B_NONE, B_PALLET, Container, Locker, Pallet, WindowV } from './map';
import { Nav } from './nav';
import type { LayoutDef } from './layout';
import { rng, Rng } from './rng';
import { Monster } from './monster';
import { Hands } from './hands';
import { TwistedPack } from './twisted';

export interface Input { mx: number; mz: number; yaw: number; run: boolean; sneak: boolean; interact: boolean; interactPressed: boolean; heal: boolean; skillPressed: boolean; light: boolean; firePressed: boolean; reloadPressed: boolean }
export const noInput = (): Input => ({ mx: 0, mz: 0, yaw: 0, run: false, sneak: false, interact: false, interactPressed: false, heal: false, skillPressed: false, light: false, firePressed: false, reloadPressed: false });
export interface GameEvent { type: string; x?: number; y?: number; z?: number; id?: number; kind?: string }
export interface Action { kind: 'search' | 'heal' | 'lock' | 'exit'; progress: number; target: number }
export interface Skill { phase: 'warn' | 'run'; t: number; angle: number; zone: number; len: number }
export interface Focus { type: 'container' | 'locker' | 'pallet' | 'window' | 'exit'; id: number; x: number; z: number }
export interface Vault { fx: number; fz: number; tx: number; tz: number; t: number; dur: number }
export interface Player {
  x: number; y: number; z: number; yaw: number; hp: number; keys: number; locks: number; medkit: number;
  action: Action | null; vault: Vault | null; boost: number; invuln: number; moving: boolean; sneaking: boolean; running: boolean;
  /** seconds left held by A Mão */
  held: number;
}
export interface GameOpts {
  skillChecks?: boolean; hands?: boolean; twisted?: boolean;
  /** a map made in the editor (the school when absent) */
  layout?: LayoutDef;
}
/** Double-barrelled shotgun: shells in the barrels, spare shells, seconds left of a reload, seconds before it can fire again. */
export interface Gun { loaded: number; reserve: number; reloading: number; cooldown: number }
export const BARRELS = 2, START_SHELLS = 12, RELOAD_TIME = 1, FIRE_GAP = 0.25, SHOT_NOISE = 35;
/** cone half-angle (rad) and range (m) of a shot; damage up close and at the far end */
export const SHOT_CONE = 0.12, SHOT_RANGE = 15, SHOT_NEAR = 4, DMG_NEAR = 24, DMG_FAR = 8;
export const MAX_HP = 4, KEYS_NEEDED = 3, RADIUS = 0.3;
export const SEARCH_TIME = 2.5, LOCK_TIME = 1.5, EXIT_TIME = 3, HEAL_TIME = 4;
const SP_SNEAK = 1.4, SP_WALK = 2.9, SP_RUN = 4.6;
/** Largest corner overlap the player slides around instead of snagging (m). */
const CORNER_SLIDE = 0.25;

export class Game {
  map: GameMap; nav: Nav; R: Rng; player: Player; monster: Monster; hands: Hands; twisted: TwistedPack;
  gun: Gun = { loaded: BARRELS, reserve: START_SHELLS - BARRELS, reloading: 0, cooldown: 0 };
  /** called on every shot with the damage function (0 = missed) so enemies can take hits; set by TwistedPack */
  onShot: ((hit: (x: number, z: number, y: number) => number) => void) | null = null;
  time = 0; status: 'playing' | 'dead' | 'escaped' = 'playing'; events: GameEvent[] = [];
  focus: Focus | null = null; prompt: string | null = null; skill: Skill | null = null;
  message: { text: string; t: number } | null = null;
  private stepAcc = 0; private glassCd = 0; private skillTimer = 0; private actionPause = 0; private opts: Required<Omit<GameOpts, 'layout'>>;

  constructor(seed = 1, opts: GameOpts = {}) {
    this.opts = { skillChecks: opts.skillChecks ?? true, hands: opts.hands ?? true, twisted: opts.twisted ?? true };
    this.map = buildMap(seed, opts.layout); this.nav = new Nav(this.map); this.R = rng(seed * 7919 + 13);
    const s = this.map.spawn;
    this.player = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, hp: MAX_HP, keys: 0, locks: 0, medkit: 0, action: null, vault: null, boost: 0, invuln: 0, moving: false, sneaking: false, running: false, held: 0 };
    this.monster = new Monster(this);
    this.hands = new Hands(this, rng(seed * 104729 + 71));
    if (!this.opts.hands) this.hands.list = [];
    this.twisted = new TwistedPack(this, rng(seed * 15485863 + 29));
    if (!this.opts.twisted) this.twisted.list = [];
  }
  emit(type: string, e: Omit<GameEvent, 'type'> = {}) { this.events.push({ type, ...e }); if (this.events.length > 400) this.events.splice(0, 200); }
  say(text: string) { this.message = { text, t: 3.5 }; }
  noise(x: number, z: number, y: number, radius: number, kind: string) { this.monster.hear({ x, y, z, radius, kind }); this.twisted?.hear({ x, y, z, radius, kind }); }

  update(dt: number, input: Input) {
    if (this.status !== 'playing') return;
    this.time += dt;
    if (this.message && (this.message.t -= dt) <= 0) this.message = null;
    this.updatePlayer(dt, input);
    if (this.status === 'playing') this.hands.update(dt, input);
    if (this.status === 'playing') this.updateGun(dt, input);
    if (this.status === 'playing') this.twisted.update(dt, input);
    if (this.status === 'playing') this.monster.update(dt);
  }

  /**
   * The centre has ground at the player's height, and so does each corner of his body, except that on a stair
   * ramp a corner may hang over the lower floor beside it (else hugging the side of a ramp traps him once he is
   * higher than one step above that floor).
   */
  private canStand(x: number, z: number): boolean {
    const y = this.player.y, m = this.map;
    if (surface(m, x, z, y) === null) return false;
    const onRamp = m.ramp[idx(Math.floor(x), Math.floor(z))] !== 0;
    const corner = (cx: number, cz: number) => surface(m, cx, cz, y) !== null || (onRamp && overhangs(m, cx, cz, y));
    return corner(x - RADIUS, z - RADIUS) && corner(x + RADIUS, z - RADIUS) && corner(x - RADIUS, z + RADIUS) && corner(x + RADIUS, z + RADIUS);
  }
  private updatePlayer(dt: number, input: Input) {
    const p = this.player;
    p.boost = Math.max(0, p.boost - dt); p.invuln = Math.max(0, p.invuln - dt); this.glassCd = Math.max(0, this.glassCd - dt);
    p.yaw = input.yaw;
    if (p.held > 0) {
      p.held = Math.max(0, p.held - dt); p.moving = false; p.running = false;
      this.focus = null; this.prompt = null; return;
    }
    if (p.vault) {
      const v = p.vault; v.t += dt; const k = Math.min(1, v.t / v.dur);
      p.x = v.fx + (v.tx - v.fx) * k; p.z = v.fz + (v.tz - v.fz) * k;
      if (k >= 1) { p.vault = null; p.moving = false; p.running = false; }
      this.focus = null; this.prompt = null; return;
    }
    const len = Math.hypot(input.mx, input.mz);
    p.moving = len > 0.1; p.sneaking = input.sneak; p.running = p.moving && !input.sneak && (input.run || p.boost > 0);
    if (p.moving) {
      if (p.action) this.cancelAction();
      let sp = input.sneak ? SP_SNEAK : p.running ? SP_RUN : SP_WALK;
      if (p.boost > 0) sp *= 1.5;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const dx = ((fx * input.mz + rx * input.mx) / len) * sp * dt, dz = ((fz * input.mz + rz * input.mx) / len) * sp * dt;
      const ox = p.x, oz = p.z;
      const speedDt = sp * dt;
      if (this.canStand(p.x + dx, p.z)) p.x += dx; else if (Math.abs(dx) > 1e-4) this.slideCorner('x', dx, speedDt);
      if (this.canStand(p.x, p.z + dz)) p.z += dz; else if (Math.abs(dz) > 1e-4) this.slideCorner('z', dz, speedDt);
      const s = surface(this.map, p.x, p.z, p.y); if (s !== null) p.y = s;
      this.stepAcc += Math.hypot(p.x - ox, p.z - oz);
      if (this.stepAcc > (p.running ? 1.05 : 0.8)) {
        this.stepAcc = 0;
        const kind = input.sneak ? 'sneak' : p.running ? 'run' : 'walk';
        this.emit('step', { kind });
        if (kind !== 'sneak') this.noise(p.x, p.z, p.y, kind === 'run' ? 11 : 4, 'step');
      }
      const lvl = levelOf(p.y);
      if (!input.sneak && this.glassCd <= 0 && this.map.glass[lvl][idx(Math.floor(p.x), Math.floor(p.z))] && !this.map.ramp[idx(Math.floor(p.x), Math.floor(p.z))]) {
        this.glassCd = 1.2; this.emit('glass', { x: p.x, y: p.y, z: p.z }); this.noise(p.x, p.z, p.y, 28, 'glass');
      }
    }
    this.computeFocus();
    this.interact(dt, input);
    this.updateSkill(dt, input);
  }
  /**
   * The move of d along `axis` hit something. If it is only a corner grazed by at most CORNER_SLIDE,
   * shift sideways (at most speedDt) toward the free side, then take the move if it now fits.
   */
  private slideCorner(axis: 'x' | 'z', d: number, speedDt: number): boolean {
    const p = this.player, step = Math.min(CORNER_SLIDE, speedDt);
    const at = (along: number, side: number) => (axis === 'x' ? this.canStand(p.x + along, p.z + side) : this.canStand(p.x + side, p.z + along));
    for (const sign of [1, -1]) {
      if (!at(d, sign * CORNER_SLIDE) || !at(0, sign * step)) continue;
      if (axis === 'x') p.z += sign * step; else p.x += sign * step;
      if (at(d, 0)) { if (axis === 'x') p.x += d; else p.z += d; }
      return true;
    }
    return false;
  }
  /** A Mão grabbed the player: no walking for `secs`, any action is dropped. */
  holdPlayer(secs: number) { const p = this.player; this.cancelAction(); p.held = secs; p.moving = false; p.running = false; }
  private updateGun(dt: number, input: Input) {
    const gun = this.gun, p = this.player;
    gun.cooldown = Math.max(0, gun.cooldown - dt);
    if (gun.reloading > 0) {
      gun.reloading -= dt;
      if (gun.reloading <= 0) { gun.reloading = 0; const n = Math.min(BARRELS - gun.loaded, gun.reserve); gun.loaded += n; gun.reserve -= n; this.emit('reloaded'); }
      return;
    }
    if (input.reloadPressed) { this.startReload(); return; }
    if (!input.firePressed || p.vault || gun.cooldown > 0) return;
    if (gun.loaded <= 0) { if (gun.reserve > 0) this.startReload(); else this.emit('dryFire'); return; }
    gun.loaded--; gun.cooldown = FIRE_GAP;
    this.emit('shot', { x: p.x, y: p.y, z: p.z }); this.noise(p.x, p.z, p.y, SHOT_NOISE, 'shot');
    const hit = (x: number, z: number, y: number) => this.shotDamage(x, z, y);
    this.onShot?.(hit);
    const m = this.monster, dm = hit(m.x, m.z, m.y);
    if (dm > 0 && Math.hypot(m.x - p.x, m.z - p.z) <= 8 && !['inLocker', 'exitLocker', 'ceiling', 'dropping'].includes(m.state)) m.stun(0.8);
  }
  private startReload() {
    const gun = this.gun;
    if (gun.loaded >= BARRELS || gun.reserve <= 0 || gun.reloading > 0) return;
    gun.reloading = RELOAD_TIME; this.emit('reloadStart');
  }
  /** Damage a shot fired now does to a target at (x,z,y): 0 outside the cone, out of range or behind a wall. */
  shotDamage(x: number, z: number, y: number): number {
    const p = this.player, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d > SHOT_RANGE || Math.abs(y - p.y) > 1.3) return 0;
    if (d > 1e-3) { const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), cos = (dx * fx + dz * fz) / d; if (cos < (d > 0.6 ? Math.cos(SHOT_CONE + Math.atan2(0.35, d)) : 0.2)) return 0; }
    if (!this.nav.los({ x: p.x, y: p.y, z: p.z }, { x, y, z })) return 0;
    return d <= SHOT_NEAR ? DMG_NEAR : DMG_NEAR + ((DMG_FAR - DMG_NEAR) * (d - SHOT_NEAR)) / (SHOT_RANGE - SHOT_NEAR);
  }
  private cancelAction() { this.player.action = null; this.skill = null; this.skillTimer = 0; }

  private computeFocus() {
    const p = this.player, m = this.map, lvl = levelOf(p.y), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let best: Focus | null = null, bs = Infinity;
    const consider = (type: Focus['type'], id: number, x: number, z: number, range: number) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d > range) return;
      const dot = d > 1e-3 ? (dx * fx + dz * fz) / d : 1;
      if (dot < 0.45 && d > 0.8) return;
      const s = d - dot * 0.6;
      if (s < bs) { bs = s; best = { type, id, x, z }; }
    };
    if (Math.abs(p.y - lvl * H) < 0.3) {
      for (const c of m.containers) if (c.level === lvl && (!c.searched || c.loot === 'medkit')) consider('container', c.id, c.cx + 0.5, c.cz + 0.5, 1.7);
      for (const l of m.lockers) if (l.level === lvl) consider('locker', l.id, l.cx + 0.5, l.cz + 0.5, 1.7);
      for (const w of m.windows) if (w.level === lvl) consider('window', w.id, w.cx + 0.5, w.cz + 0.5, 1.6);
      for (const pl of m.pallets) if (pl.level === lvl && pl.state !== 'broken') {
        let bx = 0, bz = 0, bd = Infinity;
        for (const [cx, cz] of pl.cells) { const d = Math.hypot(cx + 0.5 - p.x, cz + 0.5 - p.z); if (d < bd) { bd = d; bx = cx + 0.5; bz = cz + 0.5; } }
        consider('pallet', pl.id, bx, bz, 1.6);
      }
      // the exit door is in the wall cell (cx, cz); (x, z) is the floor cell in front of it
      if (lvl === 0) consider('exit', 0, m.exit.x + (m.exit.cx + 0.5 - m.exit.x) * 0.4, m.exit.z + (m.exit.cz + 0.5 - m.exit.z) * 0.4, 1.8);
    }
    this.focus = best;
    this.prompt = this.promptFor(best);
  }
  private promptFor(f: Focus | null): string | null {
    const p = this.player, m = this.map;
    if (!f) return null;
    switch (f.type) {
      case 'container': { const c = m.containers[f.id]; return c.searched ? '[E] Pegar kit médico' : c.kind === 'gaveta' ? '[E] Procurar na gaveta' : '[E] Procurar no armário'; }
      case 'locker': { const l = m.lockers[f.id]; return l.locked ? 'Armário trancado' : l.lockUsed ? 'Tranca destruída' : p.locks > 0 ? '[E] Trancar armário' : 'Armário (sem trancas)'; }
      case 'pallet': return m.pallets[f.id].state === 'up' ? '[E] Derrubar barricada' : '[E] Pular barricada';
      case 'window': return '[E] Pular janela';
      case 'exit': return p.keys >= KEYS_NEEDED ? '[E] Abrir a saída' : `Saída trancada — chaves ${p.keys}/${KEYS_NEEDED}`;
    }
  }

  private interact(dt: number, input: Input) {
    const p = this.player, m = this.map, f = this.focus;
    this.actionPause = Math.max(0, this.actionPause - dt);
    if (f && input.interactPressed) {
      if (f.type === 'pallet') { const pl = m.pallets[f.id]; if (pl.state === 'up') this.dropPallet(pl); else this.vaultPallet(pl, input.run); return; }
      if (f.type === 'window') { this.vaultWindow(m.windows[f.id], input.run); return; }
      if (f.type === 'locker' && this.monster.insideLocker(f.id)) { this.monster.grabFromLocker(); return; }
      if (f.type === 'container') { const c = m.containers[f.id]; if (c.searched && c.loot === 'medkit') { this.takeMedkit(c); return; } }
    }
    const holdKind: Action['kind'] | null = !f || !input.interact ? null
      : f.type === 'container' && !m.containers[f.id].searched ? 'search'
      : f.type === 'locker' && p.locks > 0 && !m.lockers[f.id].lockUsed ? 'lock'
      : f.type === 'exit' && p.keys >= KEYS_NEEDED ? 'exit' : null;
    if (holdKind && f) {
      if (!p.action || p.action.kind !== holdKind || p.action.target !== f.id) {
        p.action = { kind: holdKind, progress: 0, target: f.id }; this.skill = null; this.skillTimer = 0;
        if (holdKind === 'search') { this.emit('search', { x: f.x, y: p.y, z: f.z }); this.noise(p.x, p.z, p.y, 5, 'search'); }
      }
      const a = p.action;
      if (this.actionPause <= 0) a.progress += dt / (holdKind === 'search' ? SEARCH_TIME : holdKind === 'lock' ? LOCK_TIME : EXIT_TIME);
      if (a.progress >= 1) {
        this.cancelAction();
        if (holdKind === 'search') this.finishSearch(m.containers[f.id]);
        else if (holdKind === 'lock') this.finishLock(m.lockers[f.id]);
        else { this.status = 'escaped'; this.emit('exitOpen'); }
      }
      return;
    }
    if (p.action && p.action.kind !== 'heal') this.cancelAction();
    // healing
    if (input.heal && !p.moving && p.medkit > 0 && p.hp < MAX_HP) {
      if (!p.action) { p.action = { kind: 'heal', progress: 0, target: 0 }; this.emit('healStart'); }
      if (this.actionPause <= 0) p.action.progress += dt / HEAL_TIME;
      if (p.action.progress >= 1) {
        p.hp++; p.medkit--; p.action.progress = 0; this.emit('healed');
        if (p.hp >= MAX_HP || p.medkit <= 0) { this.cancelAction(); if (p.medkit <= 0) this.say('O kit médico acabou'); }
      }
    } else if (p.action && p.action.kind === 'heal') { this.cancelAction(); this.emit('healStop'); }
  }
  private finishSearch(c: Container) {
    const p = this.player;
    c.searched = true;
    this.gun.reserve++; this.emit('shell');
    if (c.loot === 'key') { c.loot = null; p.keys++; this.emit('pickup', { kind: 'key' }); this.say(p.keys >= KEYS_NEEDED ? `Você achou a última chave (${p.keys}/${KEYS_NEEDED}). Corra para a saída do saguão!` : `Você achou uma chave (${p.keys}/${KEYS_NEEDED})`); this.monster.onKeyPicked(); }
    else if (c.loot === 'lock') { c.loot = null; p.locks++; this.emit('pickup', { kind: 'lock' }); this.say('Você achou uma tranca'); }
    else if (c.loot === 'medkit') this.takeMedkit(c);
    else { this.emit('pickup', { kind: 'empty' }); this.say('Vazio'); }
  }
  private takeMedkit(c: Container) {
    const p = this.player;
    if (p.medkit >= 4) { this.say('Você já carrega um kit médico cheio'); return; }
    c.loot = null; p.medkit = 4; this.emit('pickup', { kind: 'medkit' }); this.say('Você pegou um kit médico (4 cargas)');
  }
  private finishLock(l: Locker) {
    const p = this.player;
    l.locked = true; l.lockUsed = true; p.locks--; this.emit('lockPlace', { id: l.id, x: l.cx + 0.5, y: l.level * H, z: l.cz + 0.5 });
    this.noise(p.x, p.z, p.y, 6, 'lock');
  }

  private updateSkill(dt: number, input: Input) {
    const p = this.player, a = p.action;
    if (!a || (a.kind !== 'search' && a.kind !== 'heal')) { this.skill = null; return; }
    const s = this.skill;
    if (s) {
      s.t += dt;
      if (s.phase === 'warn') { if (s.t >= 0.6) { s.phase = 'run'; s.t = 0; } return; }
      s.angle = s.t / 1.1;
      if (input.skillPressed) this.resolveSkill(s.angle >= s.zone && s.angle <= s.zone + s.len);
      else if (s.angle >= 1) this.resolveSkill(false);
      return;
    }
    if (!this.opts.skillChecks || this.actionPause > 0) return;
    this.skillTimer += dt;
    if (this.skillTimer >= 1) {
      this.skillTimer = 0;
      if (this.R.next() < (a.kind === 'heal' ? 0.3 : 0.22)) { this.skill = { phase: 'warn', t: 0, angle: 0, zone: this.R.range(0.35, 0.82), len: 0.13 }; this.emit('skillWarn'); }
    }
  }
  /** Public so tests can force an outcome. */
  resolveSkill(ok: boolean) {
    const p = this.player; this.skill = null; this.skillTimer = 0;
    if (!p.action) return;
    if (ok) { p.action.progress = Math.min(0.999, p.action.progress + 0.05); this.emit('skillGood'); return; }
    p.action.progress = Math.max(0, p.action.progress - 0.3); this.actionPause = 1;
    this.emit('skillFail', { x: p.x, y: p.y, z: p.z }); this.noise(p.x, p.z, p.y, 40, 'skill');
  }

  private dropPallet(pl: Pallet) {
    const p = this.player, m = this.map;
    pl.state = 'down';
    for (const [cx, cz] of pl.cells) m.block[pl.level][idx(cx, cz)] = B_PALLET;
    const [c0x, c0z] = pl.cells[0];
    const push = (e: { x: number; z: number }, margin: number) => {
      if (pl.alongX) { if (Math.floor(e.z) === c0z) e.z = e.z < c0z + 0.5 ? c0z - margin : c0z + 1 + margin; }
      else if (Math.floor(e.x) === c0x) e.x = e.x < c0x + 0.5 ? c0x - margin : c0x + 1 + margin;
    };
    // the player's body (not only its centre) overlapping the fallen barricade is pushed to the nearer side
    const xs = pl.cells.map(([cx]) => cx), zs = pl.cells.map(([, cz]) => cz);
    const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, z0 = Math.min(...zs), z1 = Math.max(...zs) + 1;
    if (p.x > x0 - RADIUS && p.x < x1 + RADIUS && p.z > z0 - RADIUS && p.z < z1 + RADIUS) {
      if (pl.alongX) p.z = p.z < c0z + 0.5 ? c0z - RADIUS - 0.02 : c0z + 1 + RADIUS + 0.02;
      else p.x = p.x < c0x + 0.5 ? c0x - RADIUS - 0.02 : c0x + 1 + RADIUS + 0.02;
    }
    const mo = this.monster;
    if (levelOf(mo.y) === pl.level && pl.cells.some(([cx, cz]) => Math.hypot(cx + 0.5 - mo.x, cz + 0.5 - mo.z) < 1.2)) { push(mo, 0.5); mo.stun(2); }
    const mid = pl.cells[1] ?? pl.cells[0];
    this.emit('palletDrop', { id: pl.id, x: mid[0] + 0.5, y: pl.level * H, z: mid[1] + 0.5 });
    this.noise(p.x, p.z, p.y, 18, 'pallet');
  }
  private startVault(tx: number, tz: number, fast: boolean) {
    const p = this.player;
    if (surface(this.map, tx, tz, p.y) === null) return;
    p.vault = { fx: p.x, fz: p.z, tx, tz, t: 0, dur: fast ? 0.5 : 0.85 };
    this.cancelAction(); this.emit('vault');
    if (fast) this.noise(p.x, p.z, p.y, 10, 'vault');
  }
  private vaultPallet(pl: Pallet, fast: boolean) {
    const p = this.player, [c0x, c0z] = pl.cells[0];
    if (pl.alongX) this.startVault(p.x, p.z < c0z + 0.5 ? c0z + 1.5 : c0z - 0.5, fast);
    else this.startVault(p.x < c0x + 0.5 ? c0x + 1.5 : c0x - 0.5, p.z, fast);
  }
  private vaultWindow(w: WindowV, fast: boolean) {
    const p = this.player;
    if (w.passX) this.startVault(p.x < w.cx + 0.5 ? w.cx + 1.5 : w.cx - 0.5, w.cz + 0.5, fast);
    else this.startVault(w.cx + 0.5, p.z < w.cz + 0.5 ? w.cz + 1.5 : w.cz - 0.5, fast);
  }
  breakPallet(pl: Pallet) {
    pl.state = 'broken';
    for (const [cx, cz] of pl.cells) if (this.map.block[pl.level][idx(cx, cz)] === B_PALLET) this.map.block[pl.level][idx(cx, cz)] = B_NONE;
    const mid = pl.cells[1] ?? pl.cells[0];
    this.emit('palletBreak', { id: pl.id, x: mid[0] + 0.5, y: pl.level * H, z: mid[1] + 0.5 });
  }

  /** Carniceiro hit = 2 bars; at 2 bars or fewer it is a kill. `from` is where the attacker stands (the camera is knocked away from it). */
  damagePlayer(n: number, from?: { x: number; z: number }) {
    const p = this.player;
    if (this.status !== 'playing' || p.invuln > 0) return;
    this.cancelAction(); p.vault = null;
    if ((n >= 2 && p.hp <= 2) || p.hp - n <= 0) { p.hp = 0; this.status = 'dead'; this.emit('death', from && { x: from.x, z: from.z }); return; }
    p.hp -= n; p.boost = 1.8; p.invuln = 1.2; this.emit('hit', from && { x: from.x, z: from.z });
  }
}

/** (x,z) is clear flat floor lower than y by more than a step: a body standing higher may hang over it. */
function overhangs(m: GameMap, x: number, z: number, y: number): boolean {
  const i = idx(Math.floor(x), Math.floor(z));
  if (m.ramp[i]) return false;
  for (const l of [0, 1]) if (m.cells[l][i] === FLOOR && m.block[l][i] === B_NONE && l * H < y - STEP) return true;
  return false;
}
