import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { movingMaterial, movingPicture } from '../src/assets/moving';

describe('a picture that is drawn anew all the time', () => {
  it('goes over as plain numbers, which its material turns into light', () => {
    const map = movingPicture({ width: 4, height: 4 } as HTMLCanvasElement), material = movingMaterial(map, { fog: false });
    expect(map.colorSpace).toBe(THREE.NoColorSpace);
    expect(map.generateMipmaps).toBe(false);
    expect(material.fog).toBe(false);
    // The switch must still be in the shader of three.js, or the colors would come out pale.
    for (const name of Object.keys(material.defines!)) expect(THREE.ShaderChunk.map_fragment).toContain(`#ifdef ${name}`);
  });
});
