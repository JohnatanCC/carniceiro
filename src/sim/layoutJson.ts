import type { LayoutDef } from './layout';

/** A layout as JSON for src/sim/escola.json: one row of the plan per line, one zone or stairway per line (as scripts/escola/gerar.mjs writes it). */
export function layoutJson(d: LayoutDef): string {
  const J = JSON.stringify, out: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue;
    if (k === 'floors' || k === 'paint') out.push(` ${J(k)}: [\n` + (v as string[][]).map((rows) => '  [\n' + rows.map((r) => '   ' + J(r)).join(',\n') + '\n  ]').join(',\n') + '\n ]');
    else if (Array.isArray(v) && v.length && typeof v[0] === 'object' && !Array.isArray(v[0])) out.push(` ${J(k)}: [\n` + v.map((x) => '  ' + J(x)).join(',\n') + '\n ]');
    else out.push(` ${J(k)}: ${J(v)}`);
  }
  return '{\n' + out.join(',\n') + '\n}\n';
}
