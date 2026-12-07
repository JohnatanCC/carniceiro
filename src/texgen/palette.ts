/**
 * The closed palette every texture PNG is drawn with: desaturated, leaning to olive and brown.
 * Ramps run dark → light. `PALETTE_WEAR` are the colours only wear decals may use (blood, mould, leaks).
 */
const RAMPS = {
  shade: [0x0f0f0d, 0x1b1a17, 0x2a2824],                 // near-black shadows, grout, gaps
  stone: [0x3b3934, 0x4e4b45, 0x625f57, 0x787469],       // concrete, cement, terrazzo base
  plaster: [0x8c877a, 0xa29c8c, 0xb8b2a0, 0xcdc7b4, 0xe0dbc8], // neutral plaster (tinted in game), tiles, paper
  olive: [0x2f3a2c, 0x3f4c3a, 0x51604a, 0x65755b],       // the green dado, linoleum
  slate: [0x2c3640, 0x3d4a55, 0x52616c],                 // blue paint, metal sheet
  brick: [0x4a2a20, 0x63382a, 0x7d4a36, 0x956048],       // bricks
  wood: [0x2e1e14, 0x45301f, 0x5e432b, 0x78583a, 0x92704c], // parquet, panelling, furniture
  rust: [0x5a3a22, 0x7a5232],                             // rust on metal
  earth: [0x33301f, 0x48432b, 0x5d573a],                  // yard soil
  grass: [0x2b3a1e, 0x3c5128, 0x506834],                  // sparse grass
  cloth: [0x4a2522, 0x6b3a33],                            // worn carpet / fabric
  cork: [0x8a6440],
};
/** wear-only colours: blood, mould, water stains */
const WEAR = { blood: [0x2a0605, 0x4a0c09, 0x6e1610], mould: [0x24291c, 0x384028], leak: [0x5a4f38, 0x6e6246] };

export const PALETTE: readonly number[] = [...Object.values(RAMPS).flat(), ...Object.values(WEAR).flat()];
export const PALETTE_WEAR: readonly number[] = Object.values(WEAR).flat();
export const P = { ...RAMPS, ...WEAR };

const SET = new Set(PALETTE);
export const inPalette = (r: number, g: number, b: number) => SET.has((r << 16) | (g << 8) | b);
