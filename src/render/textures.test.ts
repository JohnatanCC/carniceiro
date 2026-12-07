import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readdirSync } from 'node:fs';
import { textureFiles } from './textureSet';
import { texConfig, TEXTURE_URLS } from './textures';

describe('texture files', () => {
  it('every listed texture has its PNG, and no PNG is left over', () => {
    const files = readdirSync('src/assets/textures').filter((f) => f.endsWith('.png')).sort();
    expect(files).toEqual([...textureFiles()].sort());
  });
  it('Vite sees every PNG', () => {
    expect(Object.keys(TEXTURE_URLS).sort()).toEqual(textureFiles().map((f) => f.replace('.png', '')).sort());
  });
});

describe('texConfig', () => {
  it('shows pixels sharp up close and uses mipmaps far away', () => {
    const t = texConfig(new THREE.Texture());
    expect(t.magFilter).toBe(THREE.NearestFilter);
    expect(t.minFilter).toBe(THREE.NearestMipmapLinearFilter);
    expect(t.generateMipmaps).toBe(true);
    expect(t.wrapS).toBe(THREE.RepeatWrapping);
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
  });
  it('decals do not repeat', () => {
    expect(texConfig(new THREE.Texture(), false).wrapS).toBe(THREE.ClampToEdgeWrapping);
  });
});
