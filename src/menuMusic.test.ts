import { describe, expect, it } from 'vitest';
import { composeMenuMusic, distortionAmount, MUSIC_SECONDS } from './menuMusic';

const SR = 8000;
const song = composeMenuMusic(SR);
const rms = (a: Float32Array, from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return Math.sqrt(s / (to - from)); };

describe('música do menu', () => {
  it('lasts exactly one minute, in stereo', () => {
    expect(MUSIC_SECONDS).toBe(60);
    expect(song.left.length).toBe(60 * SR); expect(song.right.length).toBe(60 * SR);
  });

  it('is loud enough but never clips', () => {
    let peak = 0;
    for (const ch of [song.left, song.right]) for (const v of ch) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(0.9); expect(peak).toBeGreaterThan(0.4);
  });

  it('never goes silent: every 5 s has sound', () => {
    for (let s = 0; s < 60; s += 5) expect(rms(song.left, s * SR, (s + 5) * SR)).toBeGreaterThan(0.02);
  });

  it('loops without a click: the end runs into the start', () => {
    for (const ch of [song.left, song.right]) {
      // the step across the wrap must look like any other step between neighbouring samples, not a click
      const n = ch.length, jump = Math.abs(ch[0] - ch[n - 1]), steps: number[] = [];
      for (let i = 1; i < n; i += 3) steps.push(Math.abs(ch[i] - ch[i - 1]));
      steps.sort((x, y) => x - y);
      expect(jump).toBeLessThan(steps[Math.floor(steps.length * 0.95)] * 1.5);
    }
  });

  it('builds up: the second half is fuller than the first', () => {
    expect(rms(song.left, 32 * SR, 58 * SR)).toBeGreaterThan(rms(song.left, 2 * SR, 28 * SR) * 1.1);
  });

  it('is wide: left and right are not the same', () => {
    let d = 0; for (let i = 0; i < song.left.length; i += 7) d += Math.abs(song.left[i] - song.right[i]);
    expect(d / (song.left.length / 7)).toBeGreaterThan(0.01);
  });

  it('is the same every time (no randomness between runs)', () => {
    const again = composeMenuMusic(SR);
    expect(again.left[12345]).toBe(song.left[12345]); expect(again.right[54321]).toBe(song.right[54321]);
  });
});

describe('distortionAmount (armário do menu → música)', () => {
  it('is clean while the locker is shut', () => { expect(distortionAmount(0, 0)).toBe(0); });
  it('starts to warp as the door creaks and is full while he shows', () => {
    expect(distortionAmount(0.4, 0)).toBeGreaterThan(0.1); expect(distortionAmount(0.4, 0)).toBeLessThan(0.6);
    expect(distortionAmount(0.8, 1)).toBeGreaterThan(0.95);
  });
});
