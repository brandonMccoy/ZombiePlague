import { describe, expect, it } from 'vitest';
import { bridgeCar, bridgeEnd, bridgeSection } from '../src/assets/bridge';
import { CAR_LOOKS, END, LANES, LANE_WIDTH, SECTION, SECTION_KINDS } from '../src/data/bridge';
import { PROPS } from '../src/data/props';
import * as THREE from 'three';

describe('the bridge', () => {
  it('has three lanes side by side that fill the way between its rails', () => {
    expect(LANES[1] - LANES[0]).toBeCloseTo(LANE_WIDTH); expect(LANES[2] - LANES[1]).toBeCloseTo(LANE_WIDTH);
    expect(LANES[2] + LANE_WIDTH / 2).toBeCloseTo(8.4);
  });
  it('has pieces that begin and end where they should', () => {
    for (const kind of SECTION_KINDS) {
      const box = new THREE.Box3().setFromObject(bridgeSection(kind, 900, -229));
      expect(box.min.x).toBeCloseTo(900, 0); expect(box.max.x).toBeCloseTo(900 + SECTION, 0);
    }
    expect(END.leave).toBeGreaterThan(END.land);
    expect(new THREE.Box3().setFromObject(bridgeEnd(900, -229)).max.x).toBeGreaterThan(900 + END.leave + 20);
  });
  it('has cars that fit in a lane', () => {
    for (const look of CAR_LOOKS) { expect(look.width).toBeLessThan(LANE_WIDTH - 2); expect(bridgeCar(look.id)).toBeInstanceOf(THREE.Object3D); }
    expect(PROPS.ambulance.size).toEqual([5.8, 2.3]);
  });
});
