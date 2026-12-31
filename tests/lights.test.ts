import * as THREE from 'three';
import { expect, it } from 'vitest';
import '../src/view/lights';

it('writes each kind of light out once', () => {
  const s = THREE.ShaderChunk.lights_fragment_begin;
  expect(s.match(/i < min\( NUM_POINT_LIGHTS/g)).toHaveLength(1);
  expect(s.match(/int i = NUM_SPOT_LIGHT_SHADOWS; i < min\( NUM_SPOT_LIGHTS/g)).toHaveLength(1);
  // Only the ones with a shadow, and kinds the game has none of, are still written out light by light.
  expect(s.match(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHTS/)).toBeNull();
  expect(s.match(/^\s*#(if|ifdef)/gm)!.length).toBe(s.match(/^\s*#endif/gm)!.length);
});
