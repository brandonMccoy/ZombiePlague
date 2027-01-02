/** The dead that Brandon made, brought in by art/tripo.py, who wear what they died in. By their files in src/assets/models. */
export const LOCALS = {
  walker: ['townsman', 'townswoman', 'waitress', 'hoodie', 'office', 'mechanic', 'camper', 'hiker', 'hunter', 'ranger', 'coalminer', 'burgercook', 'barfly', 'bathrobe'],
  runner: ['marathoner', 'jogger', 'paramedic', 'basketballer', 'guard', 'robber', 'softballer', 'crewman', 'smokejumper'],
  brute: ['biker', 'butcher', 'firefighter', 'footballer', 'hick'],
} as const;
export type Local = (typeof LOCALS)[keyof typeof LOCALS][number];
/** Who walks the streets of a level that names nobody, unless it has a crew of its own. */
export const EVERYWHERE: readonly Local[] = ['marathoner', 'butcher', 'firefighter', 'footballer', 'hick'];
/** Others that Brandon made, each in the place of an older one: in the amusement park, under the docks, in the sewers, in the city center, in the mining town, and behind the hot dog cart. */
export const GUISES = {
  clown: ['clowna', 'clownb', 'clownc', 'clownd'], stilts: ['stiltman'], knives: ['knifer'], strongman: ['strongman'], folded: ['contortionist'],
  diver: ['deepdiver'], balloons: ['balloonman'], docker: ['cargo', 'craneman', 'dockwelder', 'deckhand'], vendor: ['frank'], sewerman: ['pipeman', 'hazmat', 'foreman'], sewerhand: ['electrician', 'trainee'],
  cackler: ['laugher'],
  citizen: ['tourist', 'clerk', 'cabbie', 'theatergoer'], cityrunner: ['cityjogger', 'dancer'], citybrute: ['builder', 'bouncer'],
} as const;
export type Guise = (typeof GUISES)[keyof typeof GUISES][number];
const DOWNTOWN = { walker: 'citizen', runner: 'cityrunner', brute: 'citybrute' } as const;
/** Who plays a kind. Those who walk about the docks and the sewers worked there, those of the city center were out for the evening. */
export const guisesOf = (kind: string, crew?: string): readonly Guise[] => {
  const who = crew === 'docks' && kind === 'walker' ? 'docker' : crew === 'sewer' && kind === 'walker' ? 'sewerman' : crew === 'sewer' && kind === 'runner' ? 'sewerhand'
    : crew === 'city' && kind in DOWNTOWN ? DOWNTOWN[kind as keyof typeof DOWNTOWN] : kind;
  return who in GUISES ? GUISES[who as keyof typeof GUISES] : [];
};
export const isLocal = (kind: string): kind is keyof typeof LOCALS => kind in LOCALS;
