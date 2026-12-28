import { describe, expect, it } from 'vitest';
import people from '../src/assets/people.ts?raw';

// The horde of the helicopter film rewrites the shader of people by these lines. Nothing complains when one is gone:
// the shader then fails on the graphics card and the horde is only shadows.
describe('the shader of people', () => {
  it.each(['uniform float look, rot, seed, mess, swell;', 'uniform vec3 dye, mouth, hand;', 'uniform vec4 wounds[', 'float roughnessFactor = mix(clamp(relief.b'])('still has the line the horde replaces: %s', (line) => {
    expect(people).toContain(line);
  });
});
