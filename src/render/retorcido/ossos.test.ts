import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import raw from '../../assets/modelos/retorcido.bbmodel?raw';
import { parseBB } from '../bbmodel';
import { OSSOS, PREFIXO_DEDO, ossosFaltando, ossosGirados } from './ossos';

const FILE = 'src/assets/modelos/retorcido.bbmodel';
const model = parseBB(JSON.parse(raw)), names = model.bones.map((b) => b.name), B = (n: string) => model.bones.find((b) => b.name === n)!;

describe('o modelo do Retorcido', () => {
  it('tem todos os ossos do contrato, pendurados do quadril', () => {
    expect(ossosFaltando(names)).toEqual([]);
    expect(model.bones.filter((b) => b.parent < 0).map((b) => b.name)).toEqual(['quadril']);
    expect(ossosFaltando(OSSOS.filter((n) => n !== 'lamina' && n !== 'pe_dir'))).toEqual(['lamina', 'pe_dir']);
  });
  it('nenhum osso animado vem girado no arquivo; ossosGirados acusa os que forem (a lâmina pode)', () => {
    expect(ossosGirados(model.bones)).toEqual([]);
    const turned = model.bones.map((b) => (['braco_esq', 'lamina', 'dedo_dir_2', 'lamina_ponta'].includes(b.name) ? { ...b, rotation: [0, 0, 12] as [number, number, number] } : b));
    expect(ossosGirados(turned).sort()).toEqual(['braco_esq', 'dedo_dir_2']);
  });
  it('tem 4 dedos em cada mão', () => {
    for (const s of ['esq', 'dir']) expect(names.filter((n) => n.startsWith(`${PREFIXO_DEDO}${s}_`)).length).toBe(4);
  });
  it('a lâmina sai da cabeça para a frente (−z), fina, com 0,6 a 0,95 m até a ponta', () => {
    const head = B('cabeca').origin, tip = B('lamina_ponta').origin, reach = Math.hypot(tip[1] - head[1], tip[2] - head[2]) / 16;
    expect(tip[2]).toBeLessThan(head[2] - 8); expect(reach).toBeGreaterThan(0.6); expect(reach).toBeLessThan(0.95);
    const blade = model.cubes.filter((c) => model.bones[c.bone].name === 'lamina');
    expect(blade.length).toBeGreaterThanOrEqual(5);
    for (const c of blade) expect(c.to[0] - c.from[0], c.name).toBeLessThanOrEqual(0.7);
  });
  it('o lado esq fica em +x (como no Carniceiro) e as pernas têm as medidas da IK: 0,5 m e 0,48 m', () => {
    expect(B('braco_esq').origin[0]).toBeGreaterThan(0); expect(B('braco_dir').origin[0]).toBeLessThan(0);
    for (const s of ['esq', 'dir']) {
      expect((B(`perna_${s}`).origin[1] - B(`canela_${s}`).origin[1]) / 16).toBeCloseTo(0.5, 3);
      expect((B(`canela_${s}`).origin[1] - B(`pe_${s}`).origin[1]) / 16).toBeCloseTo(0.48, 3);
    }
  });
  it('fica dentro dos limites: cubos, altura, uma textura, UV dentro dela', () => {
    expect(model.cubes.length).toBeGreaterThan(50); expect(model.cubes.length).toBeLessThanOrEqual(200);
    expect(Math.max(...model.cubes.map((c) => Math.max(c.from[1], c.to[1])))).toBeLessThanOrEqual(40);
    expect(Math.min(...model.cubes.map((c) => Math.min(c.from[1], c.to[1])))).toBeGreaterThanOrEqual(0);
    expect(model.textures.map((t) => t.name)).toEqual(['retorcido.png']);
    for (const c of model.cubes) for (const f of Object.values(c.faces)) { expect(f!.texture).toBe(0); for (const [k, v] of f!.uv.entries()) expect(v >= 0 && v <= (k % 2 ? model.height : model.width), c.name).toBe(true); }
  });
  it('o gerador não escreve por cima sem --force', () => {
    const before = readFileSync(FILE, 'utf8');
    const r = spawnSync('node', ['scripts/modelos/retorcido.mjs'], { encoding: 'utf8' });
    expect(r.status).toBe(1); expect(String(r.stderr) + String(r.stdout)).toMatch(/--force/);
    expect(readFileSync(FILE, 'utf8')).toBe(before);
  });
});
