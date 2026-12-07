import { describe, expect, it } from 'vitest';
import { BASE_FOV, CameraRig, type CamInput } from './cameraFx';

const base = (o: Partial<CamInput> = {}): CamInput => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, moving: false, running: false, sneaking: false, vault: null, held: false, dead: false, hp: 4, maxHp: 4, tension: 0, ...o });
const DT = 1 / 60;
/** walks forward (-z) at `speed` for `secs`, returning every output */
function walk(rig: CameraRig, secs: number, speed: number, o: Partial<CamInput> = {}, side = 0) {
  const out = []; let x = 0, z = 0;
  for (let t = 0; t < secs; t += DT) {
    z -= speed * DT * (side ? 0 : 1); x += speed * DT * side;
    out.push({ ...rig.update(DT, base({ x, z, moving: speed > 0, ...o })), px: x, pz: z });
  }
  return out;
}

describe('CameraRig', () => {
  it('breathes a little while standing still, without drifting', () => {
    const rig = new CameraRig(), ys: number[] = [], ps: number[] = [];
    for (let t = 0; t < 6; t += DT) { const o = rig.update(DT, base()); ys.push(o.y); ps.push(o.pitch); }
    const late = ys.slice(120);
    expect(Math.max(...late) - Math.min(...late)).toBeGreaterThan(0.003);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.03);
    expect(Math.abs(late.reduce((a, b) => a + b, 0) / late.length - 1.62)).toBeLessThan(0.02);
    expect(Math.max(...ps.map(Math.abs))).toBeLessThan(0.02);
  });

  it('bobs once per step while walking, with a clear dip at each footfall', () => {
    const rig = new CameraRig(), out = walk(rig, 6, 2.9).slice(120); // past the ramp-up
    const ys = out.map((o) => o.y), amp = Math.max(...ys) - Math.min(...ys);
    expect(amp).toBeGreaterThan(0.025); expect(amp).toBeLessThan(0.09);
    let dips = 0;
    for (let i = 1; i < ys.length - 1; i++) if (ys[i] < ys[i - 1] && ys[i] <= ys[i + 1]) dips++;
    const dist = 2.9 * (out.length * DT), steps = dist / 0.8;
    expect(dips).toBeGreaterThan(steps * 0.75); expect(dips).toBeLessThan(steps * 1.3);
    // the head also sways side to side
    const xs = out.map((o) => o.x - o.px);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.01);
  });

  it('bobs harder when running than when sneaking', () => {
    const range = (o: Partial<CamInput>, sp: number) => { const ys = walk(new CameraRig(), 5, sp, o).slice(120).map((v) => v.y); return Math.max(...ys) - Math.min(...ys); };
    expect(range({ running: true }, 4.6)).toBeGreaterThan(range({ sneaking: true }, 1.4) * 1.8);
  });

  it('leans into a sidestep to the right (roll negative) and to the left (positive)', () => {
    const right = walk(new CameraRig(), 1.5, 2.9, {}, 1).slice(-30), left = walk(new CameraRig(), 1.5, 2.9, {}, -1).slice(-30);
    const avg = (a: { roll: number }[]) => a.reduce((s, o) => s + o.roll, 0) / a.length;
    expect(avg(right)).toBeLessThan(-0.01); expect(avg(left)).toBeGreaterThan(0.01);
  });

  it('never jumps between frames when the gait changes', () => {
    const rig = new CameraRig(); let z = 0, last = rig.update(DT, base());
    for (let i = 0; i < 600; i++) {
      const run = i > 200 && i < 400, sneak = i >= 400, sp = run ? 4.6 : sneak ? 1.4 : 2.9; z -= sp * DT;
      const o = rig.update(DT, base({ z, moving: i < 500, running: run, sneaking: sneak }));
      expect(Math.abs(o.y - last.y)).toBeLessThan(0.02);
      expect(Math.abs(o.roll - last.roll)).toBeLessThan(0.01);
      expect(Math.abs(o.fov - last.fov)).toBeLessThan(0.6);
      last = o;
    }
  });

  it('widens the view when running and narrows it with fear', () => {
    const run = walk(new CameraRig(), 2, 4.6, { running: true }).slice(-1)[0];
    expect(run.fov).toBeGreaterThan(BASE_FOV + 4);
    const rig = new CameraRig(); let o = rig.update(DT, base());
    for (let t = 0; t < 2; t += DT) o = rig.update(DT, base({ tension: 1 }));
    expect(o.fov).toBeLessThan(BASE_FOV - 2);
  });

  it('shakes after a hit and settles back within two seconds', () => {
    const rig = new CameraRig();
    for (let t = 0; t < 1; t += DT) rig.update(DT, base());
    rig.hit(3, 0); // attacker to the right
    let peak = 0, o = rig.update(DT, base());
    for (let t = 0; t < 0.5; t += DT) { o = rig.update(DT, base()); peak = Math.max(peak, Math.abs(o.roll), Math.abs(o.yaw)); }
    expect(peak).toBeGreaterThan(0.04);
    for (let t = 0; t < 2; t += DT) o = rig.update(DT, base());
    expect(Math.abs(o.roll)).toBeLessThan(0.01); expect(Math.abs(o.yaw)).toBeLessThan(0.01);
  });

  it('a hit from the right knocks the head to the left', () => {
    const rig = new CameraRig(); let minRoll = 0, maxRoll = 0;
    rig.hit(3, 0);
    for (let t = 0; t < 0.25; t += DT) { const o = rig.update(DT, base()); minRoll = Math.min(minRoll, o.roll); maxRoll = Math.max(maxRoll, o.roll); }
    expect(maxRoll).toBeGreaterThan(-minRoll); // rolls left (positive) more than right
  });

  it('kicks the view up when firing', () => {
    const rig = new CameraRig(); rig.update(DT, base()); rig.recoil(); let peak = 0;
    for (let t = 0; t < 0.3; t += DT) peak = Math.max(peak, rig.update(DT, base()).pitch);
    expect(peak).toBeGreaterThan(0.04); expect(peak).toBeLessThan(0.2);
  });

  it("a nightmare's own blow throws the view after the hands: wider, dipping, swept to the side, then back", () => {
    const rig = new CameraRig(); rig.update(DT, base()); rig.golpe(1); let fov = 0, pitch = 0, yaw = 0, o = rig.update(DT, base());
    for (let t = 0; t < 0.3; t += DT) { o = rig.update(DT, base()); fov = Math.max(fov, o.fov); pitch = Math.min(pitch, o.pitch); yaw = Math.max(yaw, o.yaw); }
    expect(fov).toBeGreaterThan(BASE_FOV + 2); expect(pitch).toBeLessThan(-0.02); expect(yaw).toBeGreaterThan(0.03);
    for (let t = 0; t < 1.5; t += DT) o = rig.update(DT, base());
    expect(o.fov).toBeCloseTo(BASE_FOV, 0); expect(Math.abs(o.yaw)).toBeLessThan(0.01);
  });

  it('falls to the floor on its side when the player dies', () => {
    const rig = new CameraRig(); let o = rig.update(DT, base());
    for (let t = 0; t < 2.5; t += DT) { o = rig.update(DT, base({ dead: true })); expect(o.y).toBeGreaterThan(0.05); }
    expect(o.y).toBeLessThan(0.5); expect(Math.abs(o.roll)).toBeGreaterThan(1);
  });

  it('is pulled down while held by A Mão', () => {
    const rig = new CameraRig(); let o = rig.update(DT, base());
    for (let t = 0; t < 1; t += DT) o = rig.update(DT, base({ held: true }));
    expect(o.y).toBeLessThan(1.45); expect(o.pitch).toBeLessThan(-0.15);
  });

  it('dips forward over a vault and lifts off the ground', () => {
    const rig = new CameraRig(); let o = rig.update(DT, base()), lift = 0, dip = 0;
    for (let v = 0; v <= 1; v += 0.05) { o = rig.update(DT, base({ vault: v })); lift = Math.max(lift, o.y - 1.62); dip = Math.min(dip, o.pitch); }
    expect(lift).toBeGreaterThan(0.2); expect(dip).toBeLessThan(-0.05);
  });

  it('holds still while paused (dt = 0)', () => {
    const rig = new CameraRig(); walk(rig, 1, 2.9); rig.hit(1, 0);
    const a = rig.update(0, base({ moving: true })), b = rig.update(0, base({ moving: true }));
    expect(b).toEqual(a);
  });
  it('kill: olha para o rosto durante o grito e termina no chão olhando para cima', () => {
    const rig = new CameraRig(), face = { x: 0.6, y: 1.9, z: -0.9 }; let o = rig.update(DT, base()), t = 0;
    const step = () => { t += DT; rig.kill(t, face); o = rig.update(DT, base({ dead: true })); };
    while (t < 0.8) step();
    expect(o.y).toBeGreaterThan(1.3);                          // ainda de pé
    expect(o.yaw).toBeCloseTo(Math.atan2(-0.6, 0.9), 0);       // virou para o rosto, à direita
    expect(Math.abs(o.roll)).toBeLessThan(0.3);                // não tomba de lado como na morte comum
    while (t < 3) { step(); expect(o.y).toBeGreaterThan(0.05); }
    expect(o.y).toBeLessThan(0.5); expect(o.pitch).toBeGreaterThan(0.6);
    expect(Math.hypot(o.x, o.z)).toBeGreaterThan(0.15);       // caiu de costas, para longe dele
    expect(o.x * 0.6 + o.z * -0.9).toBeLessThan(0);
  });
  it('kill: cada golpe sacode a câmera e ela volta', () => {
    const rig = new CameraRig(), face = { x: 0, y: 1.9, z: -0.9 }; let o = rig.update(DT, base()), t = 0;
    const step = () => { t += DT; rig.kill(t, face); o = rig.update(DT, base({ dead: true })); return o; };
    while (t < 3) step();
    const calm = { ...o }; rig.jolt(); let max = 0;
    for (let k = 0; k < 12; k++) { const n = step(); max = Math.max(max, Math.abs(n.pitch - calm.pitch) + Math.abs(n.roll - calm.roll)); }
    expect(max).toBeGreaterThan(0.03);
    while (t < 6) step();
    expect(Math.abs(o.pitch - calm.pitch)).toBeLessThan(0.05);
  });
  it('depois da cena de morte (endKill), quem renasce olha para a frente de novo, de pé e no lugar', () => {
    const rig = new CameraRig(), face = { x: 0, y: 2.4, z: -0.8 };
    for (let t = 0; t < 4; t += DT) { rig.kill(t, face); rig.update(DT, base({ dead: true })); }
    rig.endKill();
    let o = rig.update(DT, base());
    for (let t = 0; t < 2; t += DT) o = rig.update(DT, base());
    expect(Math.abs(o.pitch)).toBeLessThan(0.03); expect(Math.abs(o.yaw)).toBeLessThan(0.03);
    expect(Math.abs(o.x) + Math.abs(o.z)).toBeLessThan(0.05); expect(Math.abs(o.y - 1.62)).toBeLessThan(0.05);
  });
});
