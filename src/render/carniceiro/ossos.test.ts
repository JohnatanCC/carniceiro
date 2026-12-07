import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import raw from '../../assets/modelos/carniceiro.bbmodel?raw';
import { parseBB } from '../bbmodel';
import { OSSOS, PREFIXOS, ossosFaltando } from './ossos';

const FILE = 'src/assets/modelos/carniceiro.bbmodel';
const model = parseBB(JSON.parse(raw)), names = model.bones.map((b) => b.name);

describe('o modelo do Carniceiro', () => {
  it('tem todos os ossos do contrato', () => {
    expect(ossosFaltando(names)).toEqual([]);
  });
  it('ossosFaltando diz os nomes', () => {
    expect(ossosFaltando(OSSOS.filter((n) => n !== 'queixo_esq' && n !== 'morte_lamina_2'))).toEqual(['queixo_esq', 'morte_lamina_2']);
    expect(OSSOS).toContain('base'); expect(OSSOS).toContain('mao_dir_4'); expect(OSSOS).not.toContain('mao_dir_5'); expect(OSSOS).not.toContain('mao_topo_3');
    expect(OSSOS).toContain('morte_ferramenta_6'); expect(OSSOS).not.toContain('morte_lamina_4');
  });
  it('fica dentro dos limites: cubos, altura, duas texturas iguais em tamanho', () => {
    expect(model.cubes.length).toBeLessThanOrEqual(900);
    expect(model.cubes.length).toBeGreaterThan(300);
    expect(Math.max(...model.cubes.map((c) => Math.max(c.from[1], c.to[1])))).toBeLessThanOrEqual(35.2);
    expect(model.textures.map((t) => t.name)).toEqual(['carniceiro.png', 'carniceiro_brilho.png']);
    expect(model.cubes.every((c) => Object.values(c.faces).every((f) => f!.texture === 0))).toBe(true);
    for (const c of model.cubes) for (const f of Object.values(c.faces)) for (const [k, v] of f!.uv.entries()) expect(v >= 0 && v <= (k % 2 ? model.height : model.width), c.name).toBe(true);
  });
  it('tem 3 rostos, mechas e tiras, cada uma com a sua ponta', () => {
    for (const c of ['topo', 'esq', 'dir']) expect(names).toContain(`cabeca_${c}`);
    const fam = (p: string) => names.filter((n) => n.startsWith(p) && !n.endsWith('_ponta'));
    expect(fam(PREFIXOS.mecha).length).toBeGreaterThanOrEqual(10);
    expect(fam(PREFIXOS.tira).length).toBeGreaterThanOrEqual(8);
    for (const n of [...fam(PREFIXOS.mecha), ...fam(PREFIXOS.tira)]) expect(names, n).toContain(`${n}_ponta`);
    expect(names.filter((n) => n.startsWith(PREFIXOS.dedo)).length).toBeGreaterThan(100);
  });
  it('tudo pende do osso base', () => {
    expect(model.bones.filter((b) => b.parent < 0).map((b) => b.name)).toEqual(['base']);
  });
  it('o gerador não escreve por cima sem --force', () => {
    const before = readFileSync(FILE, 'utf8');
    const r = spawnSync('node', ['scripts/modelos/carniceiro.mjs'], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(String(r.stderr) + String(r.stdout)).toMatch(/--force/);
    expect(readFileSync(FILE, 'utf8')).toBe(before);
  });
});
