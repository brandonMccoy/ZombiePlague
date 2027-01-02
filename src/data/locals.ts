/** The dead that Brandon made, brought in by art/tripo.py, who wear what they died in. By their files in src/assets/models. */
export const LOCALS = {
  walker: ['townsman', 'townswoman', 'waitress', 'hoodie', 'office', 'mechanic'],
  runner: ['marathoner', 'jogger', 'paramedic', 'basketballer', 'guard'],
  brute: ['biker', 'butcher', 'firefighter', 'footballer', 'hick'],
} as const;
export type Local = (typeof LOCALS)[keyof typeof LOCALS][number];
/** Who walks the streets of a level that names nobody, unless it has a crew of its own. */
export const EVERYWHERE: readonly Local[] = ['marathoner', 'butcher', 'firefighter', 'footballer', 'hick'];
export const isLocal = (kind: string): kind is keyof typeof LOCALS => kind in LOCALS;
