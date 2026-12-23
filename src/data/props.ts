/**
 * Street furniture. `size` is the footprint [x, z] in metres before rotation.
 * `low` props stop bodies but bullets fly over them.
 */
export interface PropDef { size: [number, number]; round?: boolean; low?: boolean; solid?: false }

export const PROPS = {
  sedan: { size: [4.3, 1.9] },
  taxi: { size: [4.3, 1.9] },
  police: { size: [4.5, 1.9] },
  burntcar: { size: [4.3, 1.9] },
  ambulance: { size: [5.8, 2.3] },
  bus: { size: [10.5, 2.7] },
  container: { size: [6, 2.5] },
  barrier: { size: [2.4, 0.6], low: true },
  sandbags: { size: [2.4, 0.8], low: true },
  dumpster: { size: [2.2, 1.3] },
  bench: { size: [2, 0.6], low: true },
  crate: { size: [1.2, 1.2] },
  lamp: { size: [0.36, 0.36], round: true },
  hydrant: { size: [0.5, 0.5], round: true, low: true },
  tree: { size: [0.7, 0.7], round: true },
  firebarrel: { size: [0.8, 0.8], round: true, low: true },
  fence: { size: [6, 0.2], low: true },
  trash: { size: [1, 1], solid: false },
} satisfies Record<string, PropDef>;

export type PropId = keyof typeof PROPS;
