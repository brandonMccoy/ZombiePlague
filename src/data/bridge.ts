/** The highway bridge that the first boss fight takes place on. It runs along +x in pieces that fit together in any order. */

/** Metres from where one piece begins to where the next does. The entrance is as long. */
export const SECTION = 30;
/** Middles of the three lanes, in metres across from the middle of the bridge: the top of the screen first. All traffic went toward +x. */
export const LANES = [-5.6, 0, 5.6] as const;
/** Metres. */
export const LANE_WIDTH = 5.6;

export const SECTION_KINDS = ['plain', 'tower', 'broken', 'burnt'] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

/** The far end: the last stretch of bridge, then land with the road running on between trees. Metres from where it begins. */
export const END = { land: SECTION, leave: 45, length: 90 } as const;

export interface CarLook { id: string; length: number; width: number; height: number }
/** Cars that stand in the lanes, front toward +x. Metres. */
export const CAR_LOOKS: readonly CarLook[] = [
  { id: 'blue', length: 4.3, width: 1.9, height: 1.45 },
  { id: 'red', length: 4.3, width: 1.9, height: 1.45 },
  { id: 'pale', length: 4.3, width: 1.9, height: 1.45 },
  { id: 'taxi', length: 4.3, width: 1.9, height: 1.62 },
  { id: 'police', length: 4.5, width: 1.9, height: 1.62 },
  { id: 'ambulance', length: 5.8, width: 2.3, height: 2.64 },
];
