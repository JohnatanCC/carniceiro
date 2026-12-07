// Gera src/sim/escola.json: a escola nova (plantas em docs/superpowers/specs/mapa/), com os fechamentos de cada
// tamanho. Rode com `node scripts/escola/gerar.mjs` (e `--ver` para imprimir a planta em texto).
// Norte = z 0. Faixas: salas 1–11 | parede 12 | corredor 13–16 | pátio 17–46 (paredes 17 e 46) | corredor 47–50 |
// parede 51 | salas 52–62. O mesmo nas duas direções. O usuário decora as salas depois, no editor.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const W = 64;
const g = [0, 1].map(() => Array.from({ length: W }, () => Array(W).fill('#')));
const fill = (l, x0, z0, x1, z1, c = '.') => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) g[l][z][x] = c; };
const put = (l, c, ...cells) => { for (const [x, z] of cells) g[l][z][x] = c; };
const both = (f) => { f(0); f(1); };
const zones = [];
const zone = (level, name, kind, type, x0, z0, x1, z1) => zones.push({ level, name, kind, type, x0, z0, x1, z1 });
const up = (n) => `${n} (2º andar)`;

// ── corredores (os dois andares) ──
both((l) => {
  fill(l, 13, 1, 16, 62);   // oeste, de ponta a ponta
  fill(l, 13, 13, 50, 16);  // norte
  fill(l, 47, 13, 50, 62);  // leste
  fill(l, 13, 47, 50, 50);  // sul
});

// ── escada noroeste (reta, sobe para oeste; o topo sai para o sul) ──
both((l) => {
  fill(l, 1, 4, 11, 11);
  fill(l, 2, 2, 9, 3, '^');
  put(l, 'D', [12, 8], [12, 9]);
});
fill(0, 10, 1, 11, 3);          // patamar de baixo (em cima é laje)
// ── escada sudeste (reta, sobe para leste; o topo sai para o norte) ──
both((l) => {
  fill(l, 52, 52, 62, 59);
  fill(l, 54, 60, 61, 61, '^');
  put(l, 'D', [51, 56], [51, 57]);
});
fill(0, 52, 60, 53, 62);         // patamar de baixo
// a escada verde (3º andar): o lance desabado, entulho no patamar de cima
fill(1, 55, 52, 60, 53, 'R');

// ── térreo ──
// norte: Depósito, Entrada Norte (saída 2), Salão
fill(0, 18, 1, 27, 11); put(0, 'D', [22, 12], [23, 12]);
fill(0, 29, 1, 35, 11); put(0, 'D', [31, 12], [32, 12], [33, 12]);
fill(0, 37, 1, 62, 11); put(0, 'D', [40, 12], [41, 12], [48, 12], [49, 12]);
// oeste: Sala dos Professores ×2, Banheiro ×2
fill(0, 1, 13, 11, 31); put(0, 'D', [12, 21], [12, 22]);
fill(0, 1, 33, 11, 50); put(0, 'D', [12, 41], [12, 42]);
fill(0, 1, 52, 11, 56); put(0, 'D', [12, 54], [12, 55]);
fill(0, 1, 58, 11, 62); put(0, 'D', [12, 60], [12, 61]);
// leste: Sala 1, Sala 2
fill(0, 52, 13, 62, 31); put(0, 'D', [51, 21], [51, 22]);
fill(0, 52, 33, 62, 50); put(0, 'D', [51, 41], [51, 42]);
// sul: Recepção, Saguão (saída), Enfermaria
fill(0, 18, 52, 27, 62); put(0, 'D', [22, 51], [23, 51], [28, 57], [28, 58]);
fill(0, 29, 52, 35, 62); put(0, 'D', [31, 51], [32, 51], [33, 51]);
fill(0, 37, 52, 46, 62); put(0, 'D', [41, 51], [42, 51]);
// a parede entre a Enfermaria (e o Vestiário, em cima) e o fim do corredor leste
both((l) => fill(l, 47, 52, 47, 62, '#'));
// pátio, com entradas ao norte e ao sul e janelas nas paredes
fill(0, 18, 18, 45, 45);
fill(0, 31, 17, 33, 17, 'D'); fill(0, 31, 46, 33, 46, 'D');
put(0, 'W', [21, 17], [26, 17], [38, 17], [43, 17], [21, 46], [26, 46], [38, 46], [17, 22], [17, 28], [17, 35], [17, 41], [46, 22], [46, 28], [46, 35]);
// torre CT: paredes 39–44, miolo 41–42, patamar a sudoeste, porta ao sul
const STEPS = [[40, 41], [40, 40], [41, 40], [42, 40], [43, 40], [43, 41], [43, 42], [43, 43], [42, 43]];
fill(0, 39, 39, 44, 44, '#');
put(0, '.', [40, 42], [40, 43], [41, 43]); put(0, 'D', [41, 44]);
both((l) => put(l, '^', ...STEPS));

// ── andar de cima ──
// norte: Equipamentos do Laboratório, Laboratório de Química, Reserva da Biblioteca, Biblioteca
fill(1, 18, 1, 22, 11); put(1, 'D', [20, 12], [21, 12], [23, 6], [23, 7]);
fill(1, 24, 1, 35, 11); put(1, 'D', [29, 12], [30, 12]);
fill(1, 37, 1, 46, 11); put(1, 'D', [41, 12], [42, 12], [47, 6], [47, 7]);
fill(1, 48, 1, 62, 11); put(1, 'D', [48, 12], [49, 12]);
// oeste: Sala 3, Sala 4, Banheiro ×2
fill(1, 1, 13, 11, 31); put(1, 'D', [12, 21], [12, 22]);
fill(1, 1, 33, 11, 50); put(1, 'D', [12, 41], [12, 42]);
fill(1, 1, 52, 11, 56); put(1, 'D', [12, 54], [12, 55]);
fill(1, 1, 58, 11, 62); put(1, 'D', [12, 60], [12, 61]);
// leste: Sala 5, Sala 6
fill(1, 52, 13, 62, 31); put(1, 'D', [51, 21], [51, 22]);
fill(1, 52, 33, 62, 50); put(1, 'D', [51, 41], [51, 42]);
// sul: Sala de Música, vão sobre o Saguão, Vestiário
fill(1, 18, 52, 27, 62); put(1, 'D', [22, 51], [23, 51]);
fill(1, 29, 51, 35, 62, '~');
fill(1, 37, 52, 46, 62); put(1, 'D', [41, 51], [42, 51]);
// o pátio é vazado; a passarela liga o topo da torre ao corredor sul
fill(1, 18, 18, 45, 45, '~');
fill(1, 39, 39, 44, 44, '#'); put(1, '^', ...STEPS);
fill(1, 42, 44, 43, 45); put(1, 'D', [42, 46], [43, 46]);

// ── peças de jogo ──
// lâmpadas: quentes nas salas, frias nos corredores, postes no pátio
put(0, '*', [6, 7], [22, 6], [32, 6], [49, 6], [6, 22], [6, 42], [6, 54], [6, 60], [57, 22], [57, 42], [57, 56], [22, 57], [32, 57], [41, 57]);
put(1, '*', [6, 7], [20, 6], [29, 6], [41, 6], [55, 6], [6, 22], [6, 42], [6, 54], [6, 60], [57, 22], [57, 42], [57, 56], [22, 57], [41, 57]);
both((l) => put(l, '+', [14, 6], [14, 24], [14, 40], [14, 56], [24, 14], [38, 14], [49, 24], [49, 40], [49, 56], [24, 49], [38, 49]));
put(0, 'y', [24, 24], [38, 24], [24, 38]);
// armários do Carniceiro
put(0, 'L', [13, 28], [13, 45], [26, 13], [44, 16], [50, 26], [50, 45], [20, 50], [44, 47],
  [1, 15], [1, 40], [18, 1], [62, 5], [62, 20], [62, 45], [46, 62], [18, 62], [1, 53]);
put(1, 'L', [13, 28], [13, 45], [26, 13], [44, 16], [50, 26], [50, 45], [20, 50], [44, 47],
  [1, 15], [1, 40], [24, 1], [62, 5], [62, 20], [62, 45], [18, 62], [46, 54], [46, 56], [46, 58]);
// gavetas (c) e armários de busca (C)
put(0, 'c', [1, 10], [18, 11], [37, 1], [1, 30], [1, 50], [11, 52], [11, 62], [27, 52], [29, 62], [37, 62], [37, 52], [52, 13], [52, 33], [62, 52]);
put(0, 'C', [27, 1], [27, 11], [62, 11], [11, 13], [11, 33], [18, 57], [45, 53], [52, 31], [52, 50]);
put(1, 'c', [22, 11], [35, 1], [46, 11], [62, 1], [1, 30], [1, 50], [11, 52], [11, 62], [52, 13], [52, 33], [27, 52], [37, 52], [1, 11], [52, 54]);
put(1, 'C', [18, 1], [24, 11], [37, 1], [52, 11], [11, 13], [11, 33], [52, 31], [52, 50], [18, 52], [37, 62]);
// barricadas (2 células em linha) e vidro quebrado
both((l) => { put(l, 'P', [14, 36], [15, 36], [31, 14], [31, 15], [48, 36], [49, 36], [24, 48], [24, 49]); });
put(0, 'P', [25, 30], [26, 30]);
put(0, 'g', [20, 15], [45, 49], [15, 33]); put(1, 'g', [30, 49], [15, 20]);

// ── zonas ──
zone(0, 'Escada Noroeste', 'stairs', 'stairs', 1, 1, 11, 11);
zone(0, 'Escada Sudeste', 'stairs', 'stairs', 52, 52, 62, 62);
zone(0, 'Torre CT', 'stairs', 'stairs', 40, 40, 43, 43);
zone(0, 'Entrada Norte', 'corridor', 'corridor', 29, 1, 35, 11);
zone(0, 'Corredor Oeste', 'corridor', 'corridor', 13, 1, 16, 62);
zone(0, 'Corredor Norte', 'corridor', 'corridor', 17, 13, 46, 16);
zone(0, 'Corredor Leste', 'corridor', 'corridor', 47, 13, 50, 62);
zone(0, 'Corredor Sul', 'corridor', 'corridor', 17, 47, 46, 50);
zone(0, 'Pátio', 'yard', 'yard', 18, 18, 45, 45);
zone(0, 'Depósito', 'room', 'storage', 18, 1, 27, 11);
zone(0, 'Salão', 'room', 'hall', 37, 1, 62, 11);
zone(0, 'Sala dos Professores 1', 'room', 'office', 1, 13, 11, 31);
zone(0, 'Sala dos Professores 2', 'room', 'office', 1, 33, 11, 50);
zone(0, 'Banheiro 1', 'room', 'toilet', 1, 52, 11, 56);
zone(0, 'Banheiro 2', 'room', 'toilet', 1, 58, 11, 62);
zone(0, 'Sala 1', 'room', 'class', 52, 13, 62, 31);
zone(0, 'Sala 2', 'room', 'class', 52, 33, 62, 50);
zone(0, 'Recepção', 'room', 'reception', 18, 52, 27, 62);
zone(0, 'Saguão', 'room', 'lobby', 29, 52, 35, 62);
zone(0, 'Enfermaria', 'room', 'infirmary', 37, 52, 46, 62);
zone(1, up('Escada Noroeste'), 'stairs', 'stairs', 1, 1, 11, 11);
zone(1, up('Escada Sudeste'), 'stairs', 'stairs', 52, 52, 62, 62);
zone(1, up('Corredor Oeste'), 'corridor', 'corridor', 13, 1, 16, 62);
zone(1, up('Corredor Norte'), 'corridor', 'corridor', 17, 13, 46, 16);
zone(1, up('Corredor Leste'), 'corridor', 'corridor', 47, 13, 50, 62);
zone(1, up('Corredor Sul'), 'corridor', 'corridor', 17, 47, 46, 50);
zone(1, 'Passarela', 'corridor', 'corridor', 42, 44, 43, 45);
zone(1, 'Equipamentos do Laboratório', 'room', 'lab', 18, 1, 22, 11);
zone(1, 'Laboratório de Química', 'room', 'lab', 24, 1, 35, 11);
zone(1, 'Reserva da Biblioteca', 'room', 'library', 37, 1, 46, 11);
zone(1, 'Biblioteca', 'room', 'library', 48, 1, 62, 11);
zone(1, 'Sala 3', 'room', 'class', 1, 13, 11, 31);
zone(1, 'Sala 4', 'room', 'class', 1, 33, 11, 50);
zone(1, 'Banheiro 3', 'room', 'toilet', 1, 52, 11, 56);
zone(1, 'Banheiro 4', 'room', 'toilet', 1, 58, 11, 62);
zone(1, 'Sala 5', 'room', 'class', 52, 13, 62, 31);
zone(1, 'Sala 6', 'room', 'class', 52, 33, 62, 50);
zone(1, 'Sala de Música', 'room', 'music', 18, 52, 27, 62);
zone(1, 'Vestiário', 'room', 'locker', 37, 52, 46, 62);

const A = (level, x0, z0, x1, z1) => ({ level, x0, z0, x1, z1 });
const def = {
  floors: g.map((rows) => rows.map((r) => r.join(''))),
  zones,
  ramps: [
    { x0: 2, z0: 2, x1: 9, z1: 3, rise: -1, closeZ: 4 },
    { x0: 54, z0: 60, x1: 61, z1: 61, rise: 1, closeZ: 60 },
    { kind: 'spiral', x0: 40, z0: 40, x1: 43, z1: 43, cx: 42, cz: 42, a0: Math.PI, turn: 1.5 * Math.PI },
  ],
  marks: {
    spawn: [0, 32, 57], exit: [0, 32, 62], exit2: [0, 32, 1], monsterSpawn: [0, 24, 14],
    escadaNO_pe: [0, 10, 2], escadaNO_topo: [1, 2, 5], escadaSE_pe: [0, 53, 60], escadaSE_topo: [1, 61, 58],
    torre_porta: [0, 41, 45], torre_topo: [1, 42, 46], patio: [0, 30, 30],
    corr_oeste: [0, 14, 30], corr_norte: [0, 30, 14], corr_leste: [0, 48, 30], corr_sul: [0, 30, 48],
    corr_oeste2: [1, 14, 30], corr_sul2: [1, 30, 48], corr_leste2: [1, 48, 30], corr_norte2: [1, 30, 14],
  },
  spawn: { x: 32.5, z: 57.5, yaw: 0 },
  monsterSpawn: { level: 0, x: 24.5, z: 14.5 },
  exit: { x: 32.5, z: 62.5, cx: 32, cz: 63 },
  exit2: { x: 32.5, z: 1.5, cx: 32, cz: 0 },
  infirmaryMedkit: [0, 45, 53],
  closed: {
    // médio: em cima, só as alas oeste e sul (e o corredor norte até o fim da ala norte); a escada noroeste fica aberta
    medio: [A(1, 17, 1, 62, 12), A(1, 47, 13, 62, 62), A(0, 39, 39, 44, 44), A(1, 39, 39, 44, 46)],
    // pequeno: só o térreo, sem o Salão, as salas do leste, a escada sudeste e a torre
    pequeno: [A(1, 0, 0, W - 1, W - 1), A(0, 36, 1, 62, 12), A(0, 51, 13, 62, 50), A(0, 51, 51, 62, 62), A(0, 39, 39, 44, 44)],
  },
};

const here = path.dirname(fileURLToPath(import.meta.url));
/** JSON with one row of the plan per line and one zone/ramp per line (the editor exports the same shape) */
function pretty(d) {
  const J = JSON.stringify, out = [];
  for (const [k, v] of Object.entries(d)) {
    if (k === 'floors' || k === 'paint') out.push(` ${J(k)}: [\n` + v.map((rows) => '  [\n' + rows.map((r) => '   ' + J(r)).join(',\n') + '\n  ]').join(',\n') + '\n ]');
    else if (Array.isArray(v) && v.length && typeof v[0] === 'object' && !Array.isArray(v[0])) out.push(` ${J(k)}: [\n` + v.map((x) => '  ' + J(x)).join(',\n') + '\n ]');
    else out.push(` ${J(k)}: ${J(v)}`);
  }
  return '{\n' + out.join(',\n') + '\n}\n';
}
fs.writeFileSync(path.join(here, '../../src/sim/escola.json'), pretty(def));
if (process.argv.includes('--ver')) for (let z = 0; z < W; z++) console.log(String(z).padStart(2), def.floors[0][z], ' ', def.floors[1][z]);
console.log('escola.json gerado');
