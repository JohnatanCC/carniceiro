# O Carniceiro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A complete, playable first-person horror game in the browser: escape a two-storey abandoned school with 3 keys while the Carniceiro hunts you through lockers.

**Architecture:** A pure-TypeScript simulation (`src/sim`, no rendering imports, unit-tested) owns all rules: grid map, navigation, player, Carniceiro AI. A thin React Three Fiber layer (`src/render`) builds the world from the same grid, bakes lamp light into vertices, and mirrors sim state each frame. The sim emits events; audio and HUD consume them.

**Tech Stack:** Vite, React 18, TypeScript, three + @react-three/fiber, Vitest, Web Audio API. Sounds synthesized offline with Python (numpy/scipy) into `public/audio/*.ogg`.

**Spec:** `docs/superpowers/specs/2026-12-04-carniceiro-design.md`

## Global Constraints

- Single-player, first person, runs in a desktop browser with pointer lock.
- Player: 4 health bars; Carniceiro hit removes 2; a hit at 2 or 1 bars kills with a special jumpscare.
- Medkit: 4 charges, 4 s per bar (16 s for a full heal); one equipment at a time; unlimited lock items.
- Locker: shakes when the Carniceiro enters; he stays at most 10 s; from 5 s dark fog and a loud growl; if the player is near he bursts out and chases. A locked locker costs him +2.5 s and the lock is destroyed; each locker can be locked once.
- Picking up a key teleports the Carniceiro near the player (locker or ceiling ambush).
- Every attack has an audible or visible tell; the Carniceiro never knows the player's exact position without perceiving it.
- Escape: one exit door that needs 3 keys found in searchable containers.
- Map: 2 floors, square ring of corridors around a central courtyard, original layout, about 12 enterable rooms, collapsed sections forcing detours.
- A Mão (second enemy) and multiplayer are out of scope.
- All UI text in Brazilian Portuguese.

## Review Focus

- Long frame (tab in background) → sim must not tunnel through walls or skip timers: clamp dt and sub-step.
- Pointer lock lost mid-chase → game pauses, input state is cleared (no stuck keys).
- Interact/heal input while dead, escaped or vaulting → ignored.
- Random loot/patrol on any seed → all 3 keys reachable from spawn (test over several seeds).
- Audio blocked until user gesture, or a sound file missing → game still runs silently.

---

### Task 1: Project scaffold + map + navigation

**Files:** `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/sim/rng.ts`, `src/sim/map.ts`, `src/sim/nav.ts`, `src/sim/map.test.ts`

**Interfaces — Produces:**
- `rng(seed): Rng` with `next(): number`, `range(a,b)`, `int(n)`, `pick(arr)`, `shuffle(arr)`.
- `buildMap(seed): GameMap` — 46×46 cells of 1 m per level, `H = 3.5`; fields `cells`, `block`, `ramp`, `glass`, `zoneOf`, `zones`, `lockers`, `containers`, `pallets`, `windows`, `lamps`, `props`, `spawn`, `monsterSpawn`, `exit`.
- `surface(map, x, z, y): number | null` (ground height reachable from height `y`, step tolerance 0.7), `levelOf(y)`, `zoneAt(map, x, z, y)`.
- `class Nav { findPath(from, to): P3[] | null; los(a, b): boolean }`.

- [ ] Tests: every container's neighbour cell, every locker front, the exit and both stair tops are reachable from spawn; each collapsed corridor has a detour; over seeds 1–20 the three keys are in three different rooms with at least one per floor; a medkit is always in the infirmary.
- [ ] Implement, run `npx vitest run`, expect PASS.

### Task 2: Player rules

**Files:** `src/sim/game.ts`, `src/sim/game.test.ts`

**Interfaces — Produces:** `class Game { constructor(seed, opts?: {skillChecks?: boolean}); update(dt, input: Input); player; monster; map; nav; events: GameEvent[]; status: 'playing'|'dead'|'escaped'; prompt; skill; noise(x,z,y,radius,kind); damagePlayer(n) }`.

- [ ] Tests: hit at 4 bars → 2 bars alive; hit at 2 → dead; healing 2→4 bars takes 8 s and 2 charges; search takes 2.5 s and grants loot; lock uses one lock item and a locker cannot be locked twice; exit refuses with fewer than 3 keys and escapes with 3 after 3 s; failed skill check emits a 40 m noise; input ignored when dead.
- [ ] Implement movement with grid collision, footsteps/glass noise, focus/prompt, search, lock, heal, skill checks, pallets, window vaults, exit.

### Task 3: Carniceiro AI

**Files:** `src/sim/monster.ts`, `src/sim/monster.test.ts`

**Interfaces — Produces:** `class Monster { state; x; y; z; yaw; lockerId; onCeiling; fog; update(dt); hear(noise); onKeyPicked(); }`.

- [ ] Tests: sees player in line of sight → `chase` within 1 s; chase ends after 5 s without sight; in a locker: shake event on entry, fog at 5 s, out by 10 s; player near → exits in 0.5 s, locked → 3.0 s and lock destroyed; key pickup → `ceiling` or `inLocker` within 14 m of the player; noise within radius → `investigate`; interest of a zone grows while the player is seen there and biases patrol; director moves him closer after 75 s without tension but never into line of sight.
- [ ] Implement states: patrol, wait, investigate, chase, windup, recover, breaking, stunned, search, toLocker, inLocker, exitLocker, ceiling, dropping.

### Task 4: Sounds

**Files:** `tools/gen_sfx.py`, `public/audio/*.ogg`, `src/audio.ts`

- [ ] Generate all effects; copy `ambiente_B_pulso_v2.ogg` and `perseguicao_B_galope_v2.ogg`.
- [ ] `AudioEngine`: positional one-shots and loops, ambient loop driven by Carniceiro distance (gain + low-pass), chase track with 10 s intro then 60 s loop; missing files are skipped.

### Task 5: Rendering, HUD, screens

**Files:** `src/render/{textures,builder,world,props,monsterView,fogView}.ts`, `src/render/scene.tsx`, `src/controls.ts`, `src/hud.tsx`, `src/App.tsx`, `src/main.tsx`, `src/styles.css`

- [ ] World mesh from the grid with baked lamp light, procedural textures, short-range fog plus drifting fog sprites, flashlight.
- [ ] Lockers (shake, fog, lock), pallets, windows, containers, glass, rubble, furniture, exit door; Carniceiro view (smoke body, faces, limbs; locker/ceiling states).
- [ ] HUD: health, keys, locks, medkit, prompt + progress, skill check dial, damage vignette, messages; menu, pause, death (jumpscare) and escape screens.

### Task 6: Verification and delivery

- [ ] `npx tsc --noEmit`, `npx vitest run`, `npx vite build` all clean.
- [ ] Headless Chrome run: start the game, no console errors, screenshots of lobby, corridor, courtyard, Carniceiro; drive the sim through a key pickup, a hit, a death and an escape.
- [ ] Zip the project without `node_modules` and deliver with run instructions.
