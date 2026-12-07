import { GameMap, buildMap, surface, levelOf, idx, H, Container, Locker, Pallet, WindowV } from './map';
import { type Body, type Vault, RADIUS, stepBody, startVault as bodyVault, vaultWindow as bodyVaultWindow } from './body';
import { Nav } from './nav';
import type { LayoutDef } from './layout';
import { rng, Rng } from './rng';
import {
  type Gun, type Skill, BARRELS, START_SHELLS, SHOT_NOISE, newSkill, stepSkill, stepGun, fireGun, shotDamageAt,
  searchContainer, takeMedkit as takeMedkitRule, dropPallet as dropPalletRule, breakPallet as breakPalletRule,
  pushOffPallet, underPallet, palletVaultTarget, mapCandidates, palletCandidates, pickFocus, type Cand,
} from './rules';
import { Monster } from './monster';
import { type Dificuldade, apagarLuzes, GOLPE, PESADELO_GOLPE } from './dificuldade';
import { type SonKind, DENIS_SALTO, EMY_RECARGA, DOUGLAS_EXTRA, DOUGLAS_BUSCA } from './sonhadores';
import { MEDKIT_CHARGES } from './rules';
import { Hands } from './hands';
import { TwistedPack } from './twisted';
import type { Arena, Target } from './arena';
import { Wires, type PesKind, WIRE_SLOW, WIRE_SLOW_TIME, WIRE_GAP, WIRE_NOISE } from './zelador';

export interface Input { mx: number; mz: number; yaw: number; run: boolean; sneak: boolean; interact: boolean; interactPressed: boolean; heal: boolean; skillPressed: boolean; light: boolean; firePressed: boolean; reloadPressed: boolean;
  /** left button held now (the nightmare's lunge) */
  fire: boolean;
  /** answer to a skill check the client ran itself (multiplayer): which check (0 = none) and whether it was hit */
  skillId: number; skillOk: boolean;
  /** multiplayer nightmare: the locker aimed at while holding the right button (-1 = not aiming); the scene fills it */
  aim: number }
export const noInput = (): Input => ({ mx: 0, mz: 0, yaw: 0, run: false, sneak: false, interact: false, interactPressed: false, heal: false, skillPressed: false, light: false, firePressed: false, reloadPressed: false, fire: false, skillId: 0, skillOk: false, aim: -1 });
export interface GameEvent { type: string; x?: number; y?: number; z?: number; id?: number; kind?: string }
export interface Action { kind: 'search' | 'heal' | 'lock' | 'exit'; progress: number; target: number }
export type { Skill, Gun };
export interface Focus { type: 'container' | 'locker' | 'pallet' | 'window' | 'exit'; id: number; x: number; z: number }
export type { Vault };
export interface Player extends Body {
  hp: number; keys: number; locks: number; medkit: number;
  action: Action | null; boost: number; invuln: number;
  /** seconds left held by A Mão */
  held: number;
}
export interface GameOpts {
  skillChecks?: boolean; hands?: boolean; twisted?: boolean;
  /** which nightmare hunts (the Carniceiro when absent) */
  pesadelo?: PesKind;
  /** a map made in the editor (the school when absent) */
  layout?: LayoutDef;
  /** normal when absent; the Pesadelo: dificuldade.ts */
  dificuldade?: Dificuldade;
  /** who the player is (Denis when absent): sonhadores.ts */
  sonhador?: SonKind;
}
export { BARRELS, START_SHELLS, RELOAD_TIME, FIRE_GAP, SHOT_NOISE, SHOT_CONE, SHOT_RANGE, SHOT_NEAR, DMG_NEAR, DMG_FAR } from './rules';
export { RADIUS };
export const MAX_HP = 4, KEYS_NEEDED = 3;
export const SEARCH_TIME = 2.5, LOCK_TIME = 1.5, EXIT_TIME = 3, HEAL_TIME = 4;
/** Largest corner overlap the player slides around instead of snagging (m). */

export class Game implements Arena {
  /** which nightmare hunts; the Zelador's wire (none ever with the Carniceiro); seconds the player is still slowed by it */
  kind: PesKind; wires: Wires; slow = 0; private wireCd = 0;
  dificuldade: Dificuldade;
  /** who the player is, and (Emy) the seconds until her vaults and the glass are silent again */
  sonhador: SonKind; emyRecarga = 0;
  /** what a blow of the nightmare takes (bars): 2, or all 4 in the Pesadelo */
  get golpe() { return this.dificuldade === 'pesadelo' ? PESADELO_GOLPE : GOLPE; }
  map: GameMap; nav: Nav; R: Rng; player: Player; monster: Monster; hands: Hands; twisted: TwistedPack;
  gun: Gun = { loaded: BARRELS, reserve: START_SHELLS - BARRELS, reloading: 0, cooldown: 0 };
  /** called on every shot with the damage function (0 = missed) so enemies can take hits; set by TwistedPack */
  onShot: ((hit: (x: number, z: number, y: number) => number) => void) | null = null;
  time = 0; status: 'playing' | 'dead' | 'escaped' = 'playing'; events: GameEvent[] = [];
  focus: Focus | null = null; prompt: string | null = null; skill: Skill | null = null;
  message: { text: string; t: number } | null = null;
  /** the flashlight in the last input (A Mão backs off from it) */
  private light = false;
  private stepAcc = 0; private glassCd = 0; private skillTimer = 0; private actionPause = 0; private opts: Required<Omit<GameOpts, 'layout' | 'pesadelo' | 'dificuldade' | 'sonhador'>>;

  constructor(seed = 1, opts: GameOpts = {}) {
    this.opts = { skillChecks: opts.skillChecks ?? true, hands: opts.hands ?? true, twisted: opts.twisted ?? true };
    this.map = buildMap(seed, opts.layout); this.nav = new Nav(this.map); this.R = rng(seed * 7919 + 13);
    this.kind = opts.pesadelo ?? 'carniceiro'; this.dificuldade = opts.dificuldade ?? 'normal'; this.sonhador = opts.sonhador ?? 'denis'; if (this.dificuldade === 'pesadelo') apagarLuzes(this.map.lamps); this.wires = new Wires(this.map);
    const s = this.map.spawn;
    this.player = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, hp: MAX_HP, keys: 0, locks: 0, medkit: 0, action: null, vault: null, boost: 0, invuln: 0, moving: false, sneaking: false, running: false, held: 0 };
    if (this.sonhador === 'bianca') this.player.medkit = MEDKIT_CHARGES;
    if (this.sonhador === 'douglas') this.gun.reserve += DOUGLAS_EXTRA;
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
    this.light = input.light;
    this.updatePlayer(dt, input);
    if (this.status === 'playing') this.hands.update(dt);
    if (this.status === 'playing') this.updateGun(dt, input);
    if (this.status === 'playing') this.twisted.update(dt);
    if (this.status === 'playing') this.monster.update(dt);
    if (this.status === 'playing' && this.kind === 'zelador') this.wires.update(dt, (level, cx, cz, _owner, centre) => this.wireErupts(level, cx, cz, centre), [this.player, this.monster], [{ id: 'zelador', x: this.monster.x, y: this.monster.y, z: this.monster.z }]);
  }
  /** Red wire comes up in a cell: the player standing there is cut (a bar) and slowed. */
  private wireErupts(level: number, cx: number, cz: number, centre: boolean) {
    const p = this.player;
    if (centre) this.emit('wireUp', { x: cx + 0.5, y: level * H, z: cz + 0.5 });   // one sound per metre, not per cell
    if (levelOf(p.y) !== level || Math.abs(p.y - level * H) > 1 || Math.floor(p.x) !== cx || Math.floor(p.z) !== cz) return;
    const hp = p.hp; this.damagePlayer(1, this.monster);
    if (this.status === 'playing' && p.hp < hp) this.slow = WIRE_SLOW_TIME;
  }

  private updatePlayer(dt: number, input: Input) {
    const p = this.player;
    p.boost = Math.max(0, p.boost - dt); p.invuln = Math.max(0, p.invuln - dt); this.glassCd = Math.max(0, this.glassCd - dt); this.emyRecarga = Math.max(0, this.emyRecarga - dt);
    this.slow = Math.max(0, this.slow - dt); this.wireCd = Math.max(0, this.wireCd - dt);
    p.yaw = input.yaw;
    if (p.held > 0) {
      p.held = Math.max(0, p.held - dt); p.moving = false; p.running = false;
      this.focus = null; this.prompt = null; return;
    }
    if (p.vault) { stepBody(this.map, p, input, dt); this.focus = null; this.prompt = null; return; }
    if (p.action && Math.hypot(input.mx, input.mz) > 0.1) this.cancelAction();
    const walked = stepBody(this.map, p, input, dt, (p.boost > 0 ? 1.5 : 1) * (this.slow > 0 ? WIRE_SLOW : 1));
    if (p.moving) {
      this.stepAcc += walked;
      if (this.stepAcc > (p.running ? 1.05 : 0.8)) {
        this.stepAcc = 0;
        const kind = input.sneak ? 'sneak' : p.running ? 'run' : 'walk';
        this.emit('step', { kind });
        if (kind !== 'sneak') this.noise(p.x, p.z, p.y, kind === 'run' ? 11 : 4, 'step');
      }
      const lvl = levelOf(p.y);
      if (!input.sneak && this.glassCd <= 0 && this.map.glass[lvl][idx(Math.floor(p.x), Math.floor(p.z))] && !this.map.ramp[idx(Math.floor(p.x), Math.floor(p.z))]) {
        this.glassCd = 1.2; if (!this.silent()) { this.emit('glass', { x: p.x, y: p.y, z: p.z }); this.noise(p.x, p.z, p.y, 28, 'glass'); }
      }
      // the Zelador's wire: as the glass, and it catches at the legs
      if (!input.sneak && this.wireCd <= 0 && this.wires.at(lvl, Math.floor(p.x), Math.floor(p.z))) {
        this.wireCd = WIRE_GAP; this.slow = WIRE_SLOW_TIME; this.emit('wire', { x: p.x, y: p.y, z: p.z }); this.noise(p.x, p.z, p.y, WIRE_NOISE, 'wire');
      }
    }
    this.computeFocus();
    this.interact(dt, input);
    this.updateSkill(dt, input);
  }
  /** A Mão grabbed the player: no walking for `secs`, any action is dropped. */
  // ---- the arena the school's enemies see: one target, the player ----
  targets(): Target[] {
    const p = this.player;
    return [{ id: 'p', x: p.x, y: p.y, z: p.z, yaw: p.yaw, moving: p.moving, running: p.running, sneaking: p.sneaking, vault: p.vault, held: p.held, light: this.light, gun: this.gun }];
  }
  hold(_id: string, secs: number) { this.holdPlayer(secs); }
  damage(_id: string, n: number, from?: { x: number; z: number }) { this.damagePlayer(n, from); }
  playing() { return this.status === 'playing'; }
  holdPlayer(secs: number) { const p = this.player; this.cancelAction(); p.held = secs; p.moving = false; p.running = false; }
  private updateGun(dt: number, input: Input) {
    const gun = this.gun, p = this.player;
    const r = stepGun(gun, dt, input.reloadPressed);
    if (r === 'reloaded') this.emit('reloaded'); else if (r === 'reloadStart') this.emit('reloadStart');
    if (r) return;
    if (!input.firePressed || p.vault) return;
    const f = fireGun(gun);
    if (f === 'reload') this.emit('reloadStart'); else if (f === 'dry') this.emit('dryFire');
    if (f !== 'shot') return;
    this.emit('shot', { x: p.x, y: p.y, z: p.z }); this.noise(p.x, p.z, p.y, SHOT_NOISE, 'shot');
    const hit = (x: number, z: number, y: number) => this.shotDamage(x, z, y);
    this.onShot?.(hit);
    for (const at of this.wires.shoot(hit)) this.emit('fenceDown', at);   // the Zelador's fences come down under fire
    const m = this.monster, dm = hit(m.x, m.z, m.y);
    if (dm > 0 && Math.hypot(m.x - p.x, m.z - p.z) <= 8 && !['inLocker', 'exitLocker', 'ceiling', 'dropping'].includes(m.state)) m.stun(0.8);
  }
  /** Damage a shot fired now does to a target at (x,z,y): 0 outside the cone, out of range or behind a wall. */
  shotDamage(x: number, z: number, y: number): number {
    return shotDamageAt(this.nav, this.player, x, z, y);
  }
  private cancelAction() { this.player.action = null; this.skill = null; this.skillTimer = 0; }

  private computeFocus() {
    const p = this.player, m = this.map, lvl = levelOf(p.y);
    const cands: Cand[] = [...mapCandidates(m, p), ...palletCandidates(m, p)];
    // the exit door is in the wall cell (cx, cz); (x, z) is the floor cell in front of it
    if (lvl === 0) cands.push({ type: 'exit', id: 0, x: m.exit.x + (m.exit.cx + 0.5 - m.exit.x) * 0.4, z: m.exit.z + (m.exit.cz + 0.5 - m.exit.z) * 0.4, range: 1.8 });
    const best = pickFocus(p, cands);
    this.focus = best && { type: best.type as Focus['type'], id: best.id as number, x: best.x, z: best.z };
    this.prompt = this.promptFor(this.focus);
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
    const got = searchContainer(c, this.inventory());
    if (this.sonhador === 'douglas') this.gun.reserve += this.R.int(DOUGLAS_BUSCA);   // 1 to 3 shells in all
    this.emit('shell');
    if (got === 'key') { this.emit('pickup', { kind: 'key' }); this.say(p.keys >= KEYS_NEEDED ? `Você achou a última chave (${p.keys}/${KEYS_NEEDED}). Corra para a saída do saguão!` : `Você achou uma chave (${p.keys}/${KEYS_NEEDED})`); this.monster.onKeyPicked(); }
    else if (got === 'lock') { this.emit('pickup', { kind: 'lock' }); this.say('Você achou uma tranca'); }
    else if (got === 'medkit') this.saidMedkit(true);
    else if (got === 'full-medkit') this.saidMedkit(false);
    else { this.emit('pickup', { kind: 'empty' }); this.say('Vazio'); }
  }
  private takeMedkit(c: Container) { this.saidMedkit(takeMedkitRule(c, this.inventory())); }
  private saidMedkit(took: boolean) {
    if (!took) { this.say('Você já carrega um kit médico cheio'); return; }
    this.emit('pickup', { kind: 'medkit' }); this.say('Você pegou um kit médico (4 cargas)');
  }
  /** The player's keys, locks, medkit and gun, as the shared rules see them (writes go back to the player and the gun). */
  private inventory() {
    const p = this.player, gun = this.gun;
    return {
      get keys() { return p.keys; }, set keys(v: number) { p.keys = v; },
      get locks() { return p.locks; }, set locks(v: number) { p.locks = v; },
      get medkit() { return p.medkit; }, set medkit(v: number) { p.medkit = v; },
      gun,
    };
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
      const r = stepSkill(s, dt, input.skillPressed);
      if (r) this.resolveSkill(r === 'good');
      return;
    }
    if (!this.opts.skillChecks || this.actionPause > 0) return;
    this.skillTimer += dt;
    if (this.skillTimer >= 1) {
      this.skillTimer = 0;
      if (this.R.next() < (a.kind === 'heal' ? 0.3 : 0.22)) { this.skill = newSkill(this.R); this.emit('skillWarn'); }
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
    dropPalletRule(m, pl);
    const [c0x, c0z] = pl.cells[0];
    const push = (e: { x: number; z: number }, margin: number) => {
      if (pl.alongX) { if (Math.floor(e.z) === c0z) e.z = e.z < c0z + 0.5 ? c0z - margin : c0z + 1 + margin; }
      else if (Math.floor(e.x) === c0x) e.x = e.x < c0x + 0.5 ? c0x - margin : c0x + 1 + margin;
    };
    // the player's body (not only its centre) overlapping the fallen barricade is pushed to the nearer side
    pushOffPallet(pl, p, RADIUS);
    const mo = this.monster;
    if (underPallet(pl, mo)) { push(mo, 0.5); mo.stun(2); }
    const mid = pl.cells[1] ?? pl.cells[0];
    this.emit('palletDrop', { id: pl.id, x: mid[0] + 0.5, y: pl.level * H, z: mid[1] + 0.5 });
    this.noise(p.x, p.z, p.y, 18, 'pallet');
  }
  private get vaultMul() { return this.sonhador === 'denis' ? DENIS_SALTO : 1; }
  /** Emy's silence, spent on a noise it covers: true (then EMY_RECARGA s until it is back) when it is there to spend. */
  private silent(): boolean { if (this.sonhador !== 'emy' || this.emyRecarga > 0) return false; this.emyRecarga = EMY_RECARGA; return true; }
  private startVault(tx: number, tz: number, fast: boolean) { this.vaulted(bodyVault(this.map, this.player, tx, tz, fast, undefined, this.vaultMul), fast); }
  private vaulted(ok: boolean, fast: boolean) {
    const p = this.player;
    if (!ok) return;
    this.cancelAction(); this.emit('vault');
    if (fast && !this.silent()) this.noise(p.x, p.z, p.y, 10, 'vault');
  }
  private vaultPallet(pl: Pallet, fast: boolean) {
    const t = palletVaultTarget(pl, this.player);
    this.startVault(t.x, t.z, fast);
  }
  private vaultWindow(w: WindowV, fast: boolean) { this.vaulted(bodyVaultWindow(this.map, this.player, w, fast, undefined, this.vaultMul), fast); }
  breakPallet(pl: Pallet) {
    breakPalletRule(this.map, pl);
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

