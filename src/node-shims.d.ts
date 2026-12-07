// Just the bits of Node used by tests and scripts (the project has no @types/node, by choice: no new dependencies).
declare module 'node:zlib' {
  export function deflateSync(b: Uint8Array): Uint8Array;
  export function inflateSync(b: Uint8Array): Uint8Array;
}
declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, enc: 'utf8'): string;
  export function writeFileSync(path: string, data: Uint8Array): void;
  export function mkdirSync(path: string, opts?: { recursive?: boolean }): void;
}
declare module 'node:child_process' {
  export function spawnSync(cmd: string, args: string[], opts?: { encoding?: 'utf8' }): { status: number | null; stdout: unknown; stderr: unknown };
}
