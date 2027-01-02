import { BOSS } from '../data/boss';
import type { AnchorAct } from '../data/anchor';
import type { BearAct } from '../data/polar';
import type { CaptainAct } from '../data/captain';
import type { ElephantAct, RingAct } from '../data/ringmaster';
import type { RatAct } from '../data/ratking';
import { CAROUSEL, COASTER, SWINGS, WHEEL } from '../data/park';
import { RIVER } from '../data/docksgear';
import { inGrass } from '../data/zoogear';
import { CROSSINGS, TRAIN, trackAt } from '../data/zootrack';
import { clamp } from '../sim/math';
import type { Surface } from '../data/props';
import { WHIRL } from '../data/ratwhirl';
import { ZOMBIES, type ZombieDef, type ZombieId } from '../data/zombies';
import { burns, live, type GameEvent, type World } from '../sim/world';
import { Horde, PITCH, VOICES, type Voice } from './horde';
import { Place, type Output } from './spatial';
import { WRECK_FALLS } from './wrecks';
import type { Footfall } from './stalk';

/** Recordings cut by art/street.py, art/effects.py, art/bloater.py, art/matron.py, art/hound.py, art/beast_sounds.py, art/boss_sounds.py, art/hauler_sounds.py, art/attendant_sounds.py, art/pumper_sounds.py, art/sewer_creature_sounds.py, art/cackler_sounds.py, art/ratking_sounds.py, art/throwables_sounds.py, art/dodge_sounds.py and art/electric_sounds.py. */
const files = import.meta.glob<string>(['../assets/sounds/{docks,street,brute,effects,bloater,matron,dog,beasts,boss,hauler,attendant,pumper,sewerfolk,ratking,anchor,city,ringmaster,park,rides,zoopark,zoo,polar,captain,cackler}/*.ogg', '../assets/sounds/{throw,player,electric}/*.wav'], { query: '?url&pack', import: 'default', eager: true });

export type Impact =
  | 'docks-bang' | 'docks-doors' | 'docks-hook' | 'docks-load' | 'docks-horn' | 'docks-creak' | 'docks-crate' | 'docks-ready' | 'docks-net' | 'docks-splash' | 'docks-orca-blow' | 'docks-orca-bump' | 'docks-orca-beach' | 'docks-orca-bite' | 'docks-orca-hurt' | 'docks-orca-slide' | 'docks-engine' | 'docks-lap' | 'docks-wake' | 'docks-winch' | 'drowned-moan' | 'drowned-cry' | 'drowned-hurt' | 'drowned-die' | 'drowned-rise' | 'diver-breath' | 'diver-cry' | 'diver-hurt' | 'diver-die' | 'cleaver-throw' | 'cleaver-lands' | 'crab-click' | 'crab-snap' | 'crab-crack' | 'crab-die'
  | 'zoo-lion-roar' | 'zoo-lion-growl' | 'zoo-lion-attack' | 'zoo-lion-hurt' | 'zoo-lion-spring' | 'zoo-hyena-laugh' | 'zoo-hyena-growl' | 'zoo-hyena-bite' | 'zoo-hyena-hurt' | 'zoo-hyena-die' | 'zoo-chimp-hoot' | 'zoo-chimp-scream' | 'zoo-chimp-hurt' | 'zoo-chimp-die' | 'zoo-chimp-lands' | 'zoo-chimp-throws' | 'zoo-rhino-snort' | 'zoo-rhino-grunt' | 'zoo-rhino-bellow' | 'zoo-rhino-hurt' | 'zoo-rhino-steps' | 'zoo-rhino-crash' | 'zoo-rhino-die' | 'zoo-python-hiss' | 'zoo-python-breath' | 'zoo-python-strike' | 'zoo-python-coils' | 'zoo-python-loose' | 'zoo-python-die' | 'zoo-vulture-scream' | 'zoo-vulture-croak' | 'zoo-vulture-dive' | 'zoo-vulture-flap' | 'zoo-vulture-die' | 'zoo-penguin-bray' | 'zoo-penguin-squawk' | 'zoo-penguin-slide' | 'zoo-penguin-die' | 'zoo-maul'
  | 'zoo-whistle' | 'zoo-train' | 'zoo-hum' | 'zoo-rustle' | 'zoo-gate'
  | 'boat-hauled' | 'boat-lies' | 'boat-rams' | 'captain-breath' | 'captain-chain' | 'captain-crash' | 'captain-dives' | 'captain-dying' | 'captain-grunt' | 'captain-hook' | 'captain-horn' | 'captain-horn-far' | 'captain-hurt' | 'captain-lands' | 'captain-leaps' | 'captain-roar' | 'captain-scrape' | 'captain-slam' | 'captain-steps' | 'captain-swing' | 'crane-falls' | 'crane-groans' | 'crane-turns' | 'crate-lands' | 'crate-pulled' | 'crate-sinks' | 'deck-breaks' | 'deck-creaks' | 'deck-punched' | 'deck-shakes' | 'deck-tears' | 'fuel-burns' | 'lamps-burst' | 'nets-tear' | 'orca-breath' | 'orca-killed' | 'orca-lunges' | 'shell-breaks'
  | 'bear-roar' | 'bear-growl' | 'bear-attack' | 'bear-hurt' | 'bear-inhale' | 'bear-frost' | 'bear-steps' | 'bear-slam' | 'bear-crash' | 'bear-slide' | 'bear-dive' | 'bear-burst' | 'bear-dying' | 'ice-groan' | 'ice-crack' | 'ice-plate' | 'ice-berg' | 'ice-slab' | 'bridge-crack' | 'bridge-falls' | 'train-whistle' | 'train-comes' | 'train-crash' | 'glass-crack' | 'glass-flood'
  | 'ring-steps' | 'ring-limp' | 'ring-whisper' | 'ring-shout' | 'ring-laugh' | 'ring-hurt' | 'ring-breath' | 'ring-speech' | 'ring-whip-wind' | 'ring-whip-crack' | 'ring-hoop-light' | 'ring-hoop-roll' | 'ring-hat-throw' | 'ring-hat-saw' | 'ring-hat-catch' | 'ring-box-rise' | 'ring-box-door' | 'ring-box-shuffle' | 'ring-rocket' | 'ring-firework' | 'ring-fuse' | 'ring-cannon' | 'ring-backfire' | 'ring-land' | 'ring-whistle' | 'ring-dying' | 'ring-trumpet' | 'ring-elephant-steps' | 'ring-elephant-paw' | 'ring-elephant-charge' | 'ring-stomp' | 'ring-trunk' | 'ring-elephant-hurt' | 'ring-elephant-crash' | 'ring-elephant-fall' | 'ring-pole-crack' | 'ring-canvas-fall' | 'ring-canvas-burn' | 'ring-spot' | 'ring-lights' | 'crowd-murmur' | 'crowd-cheer' | 'crowd-boo' | 'crowd-gasp' | 'crowd-wild' | 'crowd-hush'
  | 'park-bar-throw' | 'park-bar-lands' | 'park-bar-taken' | 'park-slam' | 'park-clown' | 'park-horn' | 'park-car-stops' | 'park-clown-out' | 'park-stilt' | 'park-topples' | 'park-toppled' | 'park-knives' | 'park-knife-sticks' | 'park-balloon' | 'park-balloon-pop' | 'park-unfolds' | 'ring-opening'
  | 'carousel' | 'ride-lamps' | 'ride-chime' | 'ride-lever' | 'ride-swing' | 'ride-bumpers' | 'ride-bell' | 'ride-target' | 'ride-prize' | 'ride-crossing' | 'ride-train' | 'ride-hit' | 'ride-wheel-breaks' | 'ride-wheel-rolls' | 'ride-wheel-crush' | 'ride-wheel-falls' | 'ride-mirror' | 'ride-late' | 'ride-figure'
  | 'voice-welcome' | 'voice-midway' | 'voice-carousel' | 'voice-mirrors' | 'voice-coaster' | 'voice-haunted' | 'voice-leaving' | 'voice-bigtop'
  | 'city-bell' | 'city-bike-crash' | 'city-skid' | 'city-shield' | 'city-hug' | 'city-falls' | 'city-lands' | 'city-jet' | 'city-cart' | 'city-ram' | 'city-blast'
  | 'anchor-steps' | 'anchor-glass' | 'anchor-land' | 'anchor-cables' | 'anchor-jaw' | 'anchor-scream' | 'anchor-hurt' | 'anchor-breath' | 'anchor-whirl' | 'anchor-swish' | 'anchor-slam' | 'anchor-sonic' | 'anchor-hook' | 'anchor-drag' | 'anchor-van-hit' | 'anchor-desk-throw' | 'anchor-desk-land' | 'anchor-desk-smash' | 'anchor-tower-creak' | 'anchor-tower-fall' | 'anchor-light-pop' | 'anchor-camera-pop' | 'anchor-camera-on' | 'anchor-jingle' | 'anchor-forecast' | 'anchor-thunder' | 'anchor-hail' | 'anchor-heat' | 'anchor-wire' | 'anchor-shock' | 'anchor-power-down' | 'anchor-mumble' | 'anchor-stops' | 'anchor-tie' | 'anchor-signoff' | 'anchor-burst' | 'anchor-fall' | 'anchor-gate' | 'anchor-laugh'
  | 'ratking-patter' | 'ratking-knot' | 'ratking-scream' | 'ratking-breath' | 'ratking-hurt' | 'ratking-snarl' | 'ratking-roll' | 'ratking-wall' | 'ratking-whip' | 'ratking-pour' | 'ratking-walls' | 'ratking-drips' | 'ratking-bursts' | 'ratking-climb' | 'ratking-rubble' | 'ratking-lands' | 'ratking-rip' | 'ratking-throw' | 'ratking-splat' | 'ratking-tail' | 'ratking-reel' | 'ratking-snap' | 'ratking-bite' | 'ratking-grate' | 'ratking-flood' | 'ratking-drain' | 'ratking-split' | 'ratking-stream' | 'ratking-joins' | 'ratking-swim' | 'ratking-splash' | 'ratking-slab' | 'ratking-slam' | 'ratking-breach' | 'ratking-current' | 'ratking-whirl' | 'ratking-grips' | 'ratking-pulled' | 'ratking-swirl' | 'ratking-sinks' | 'ratking-gone' | 'ratking-ladder' | 'player-leap' | 'player-lands' | 'player-wade' | 'player-climb'
  | 'glutton-split' | 'glutton-lash' | 'glutton-writhe' | 'roach-crunch' | 'roach-pour' | 'flesh' | 'gore' | 'fall' | 'brute-step' | 'metal' | 'pole' | 'wood' | 'brick' | 'ricochet' | 'glass' | 'swing' | 'shove' | 'explosion' | 'gurgle' | 'burst' | 'sizzle' | 'scorch' | 'gush' | 'tear'
  | 'pin' | 'bottle' | 'whoosh' | 'crackle' | 'icebreak' | 'freeze' | 'tumble' | 'footing' | 'zap' | 'arcing' | 'electrocute' | 'snap' | 'hoofs' | 'splash' | 'wade' | 'gator-hiss' | 'deer-snort'
  | 'boss-roar' | 'boss-rumble' | 'boss-growl' | 'boss-lunge' | 'boss-bite' | 'boss-step' | 'boss-slam' | 'boss-retch' | 'boss-spew' | 'boss-burst' | 'boss-dying' | 'boss-fall' | 'boss-car'
  | 'hauler-roar' | 'hauler-groan' | 'hauler-swing' | 'hauler-strain' | 'hauler-tear' | 'hauler-spasm' | 'hauler-burst' | 'hauler-step' | 'hauler-land' | 'hauler-limb' | 'hauler-dying' | 'hauler-heap'
  | 'attendant-hey' | 'attendant-bitten' | 'attendant-shove' | 'attendant-skull' | 'attendant-knees' | 'attendant-grow' | 'attendant-roar' | 'attendant-breath' | 'attendant-grunt' | 'attendant-swing' | 'attendant-lift' | 'attendant-car' | 'attendant-crush' | 'attendant-step' | 'attendant-fists' | 'attendant-land' | 'attendant-roll' | 'attendant-bounce' | 'attendant-climb' | 'attendant-dying' | 'attendant-fall' | 'attendant-torn'
  | 'pumper-kick' | 'pumper-doors' | 'pumper-nozzle' | 'pumper-cap' | 'pumper-light' | 'pumper-scream' | 'pumper-roar' | 'pumper-laugh' | 'pumper-grunt' | 'pumper-breath' | 'pumper-line' | 'pumper-sweep' | 'pumper-burst' | 'pumper-shot' | 'pumper-toss' | 'pumper-can' | 'pumper-step' | 'pumper-dying' | 'pumper-pull' | 'pumper-snap' | 'pumper-lit' | 'pumper-pump' | 'pumper-burns' | 'pumper-falls' | 'pumper-out' | 'pumper-spin' | 'pumper-drink' | 'pumper-gulp' | 'pumper-belch' | 'sewer-jump';
/**
 * The steps of brutes are felt more than heard: softer than any cry or blow, and no louder for a whole pack than for one or two.
 * `gap` is the least seconds between two of them, and `tires` the share of what was heard that the ear gets over in a second.
 */
export const TREAD = { gain: 0.22, gap: 0.09, tires: 1.6 };
/** How loud the next step is after those just heard, whose weight has added up to `heard`. */
export const treadGain = (heard: number): number => 1 / (1 + heard * 0.3);
const IMPACT_GAIN: Record<Impact, number> = {
  'docks-bang': 0.6, 'docks-doors': 1.05, 'docks-hook': 0.7, 'docks-load': 1.3, 'docks-horn': 0.8, 'docks-creak': 0.3, 'docks-crate': 0.55, 'docks-ready': 0.5, 'docks-net': 0.75, 'docks-splash': 0.7, 'docks-orca-blow': 0.55, 'docks-orca-bump': 1.15, 'docks-orca-beach': 1.3, 'docks-orca-bite': 1.1, 'docks-orca-hurt': 0.8, 'docks-orca-slide': 0.95, 'docks-engine': 0.34, 'docks-lap': 0.2, 'docks-wake': 0.26, 'docks-winch': 0.3, 'drowned-moan': 1, 'drowned-cry': 1, 'drowned-hurt': 1, 'drowned-die': 1, 'drowned-rise': 0.6, 'diver-breath': 1, 'diver-cry': 1, 'diver-hurt': 1, 'diver-die': 1, 'cleaver-throw': 0.5, 'cleaver-lands': 0.45, 'crab-click': 0.7, 'crab-snap': 0.9, 'crab-crack': 0.8, 'crab-die': 0.9,
  'zoo-lion-roar': 1.3, 'zoo-lion-growl': 0.9, 'zoo-lion-attack': 1, 'zoo-lion-hurt': 0.55, 'zoo-lion-spring': 1.1, 'zoo-hyena-laugh': 0.6, 'zoo-hyena-growl': 0.5, 'zoo-hyena-bite': 0.6, 'zoo-hyena-hurt': 0.4, 'zoo-hyena-die': 0.6, 'zoo-chimp-hoot': 0.5, 'zoo-chimp-scream': 0.75, 'zoo-chimp-hurt': 0.4, 'zoo-chimp-die': 0.7, 'zoo-chimp-lands': 0.8, 'zoo-chimp-throws': 0.55, 'zoo-rhino-snort': 0.95, 'zoo-rhino-grunt': 0.7, 'zoo-rhino-bellow': 1.05, 'zoo-rhino-hurt': 0.5, 'zoo-rhino-steps': 0.75, 'zoo-rhino-crash': 1.25, 'zoo-rhino-die': 1.15, 'zoo-python-hiss': 0.6, 'zoo-python-breath': 0.3, 'zoo-python-strike': 0.75, 'zoo-python-coils': 1, 'zoo-python-loose': 0.8, 'zoo-python-die': 0.7, 'zoo-vulture-scream': 0.75, 'zoo-vulture-croak': 0.35, 'zoo-vulture-dive': 0.6, 'zoo-vulture-flap': 0.35, 'zoo-vulture-die': 0.6, 'zoo-penguin-bray': 0.5, 'zoo-penguin-squawk': 0.4, 'zoo-penguin-slide': 0.45, 'zoo-penguin-die': 0.5, 'zoo-maul': 0.55,
  'zoo-whistle': 0.8, 'zoo-train': 0.85, 'zoo-hum': 0.2, 'zoo-rustle': 0.3, 'zoo-gate': 0.8,
  'boat-hauled': 1.1, 'boat-lies': 1.35, 'boat-rams': 1.5, 'captain-breath': 0.6, 'captain-chain': 0.7, 'captain-crash': 1.3, 'captain-dives': 1.1, 'captain-dying': 1.3, 'captain-grunt': 0.95, 'captain-hook': 0.9, 'captain-horn': 1.4, 'captain-horn-far': 0.8, 'captain-hurt': 0.5, 'captain-lands': 1.3, 'captain-leaps': 1.1, 'captain-roar': 1.35, 'captain-scrape': 0.75, 'captain-slam': 1.25, 'captain-steps': 0.65, 'captain-swing': 1, 'crane-falls': 1.5, 'crane-groans': 1.1, 'crane-turns': 0.9, 'crate-lands': 1.35, 'crate-pulled': 1, 'crate-sinks': 1.1, 'deck-breaks': 1.5, 'deck-creaks': 0.95, 'deck-punched': 1.25, 'deck-shakes': 0.95, 'deck-tears': 1.25, 'fuel-burns': 0.9, 'lamps-burst': 0.9, 'nets-tear': 1.1, 'orca-breath': 0.5, 'orca-killed': 1.2, 'orca-lunges': 1.2, 'shell-breaks': 0.55,
  'bear-roar': 1.35, 'bear-growl': 0.6, 'bear-attack': 1, 'bear-hurt': 0.5, 'bear-inhale': 0.9, 'bear-frost': 1.1, 'bear-steps': 0.6, 'bear-slam': 1.25, 'bear-crash': 1.3, 'bear-slide': 0.8, 'bear-dive': 1, 'bear-burst': 1.4, 'bear-dying': 1.2, 'ice-groan': 0.75, 'ice-crack': 0.9, 'ice-plate': 0.8, 'ice-berg': 1.15, 'ice-slab': 1.2, 'bridge-crack': 1.1, 'bridge-falls': 1.3, 'train-whistle': 0.8, 'train-comes': 1, 'train-crash': 1.5, 'glass-crack': 1, 'glass-flood': 1.5,
  'ring-steps': 0.4, 'ring-limp': 0.45, 'ring-whisper': 0.8, 'ring-shout': 1.1, 'ring-laugh': 0.95, 'ring-hurt': 0.42, 'ring-breath': 0.3, 'ring-speech': 1.1, 'ring-whip-wind': 0.6, 'ring-whip-crack': 1.05, 'ring-hoop-light': 0.7, 'ring-hoop-roll': 0.4, 'ring-hat-throw': 0.75, 'ring-hat-saw': 0.55, 'ring-hat-catch': 0.6, 'ring-box-rise': 0.8, 'ring-box-door': 0.6, 'ring-box-shuffle': 0.55, 'ring-rocket': 0.55, 'ring-firework': 0.8, 'ring-fuse': 0.5, 'ring-cannon': 1.3, 'ring-backfire': 1.3, 'ring-land': 1, 'ring-whistle': 0.7, 'ring-dying': 1.1, 'ring-trumpet': 1.25, 'ring-elephant-steps': 0.8, 'ring-elephant-paw': 0.7, 'ring-elephant-charge': 0.8, 'ring-stomp': 1.2, 'ring-trunk': 0.8, 'ring-elephant-hurt': 0.55, 'ring-elephant-crash': 1.1, 'ring-elephant-fall': 1.3, 'ring-pole-crack': 1, 'ring-canvas-fall': 0.9, 'ring-canvas-burn': 0.5, 'ring-spot': 0.8, 'ring-lights': 1, 'crowd-murmur': 0.3, 'crowd-cheer': 0.7, 'crowd-boo': 0.6, 'crowd-gasp': 0.65, 'crowd-wild': 0.85, 'crowd-hush': 0.6,
  'park-bar-throw': 0.8, 'park-bar-lands': 1.0, 'park-bar-taken': 0.6, 'park-slam': 1.2, 'park-clown': 0.75, 'park-horn': 0.9, 'park-car-stops': 0.8, 'park-clown-out': 0.7, 'park-stilt': 0.8, 'park-topples': 0.9, 'park-toppled': 1.0, 'park-knives': 0.6, 'park-knife-sticks': 0.55, 'park-balloon': 0.45, 'park-balloon-pop': 0.8, 'park-unfolds': 0.9, 'ring-opening': 0.8,
  carousel: 0.32, 'ride-lamps': 0.8, 'ride-chime': 0.55, 'ride-lever': 0.8, 'ride-swing': 0.55, 'ride-bumpers': 0.6, 'ride-bell': 0.95, 'ride-target': 0.5, 'ride-prize': 0.7, 'ride-crossing': 0.5, 'ride-train': 1.1, 'ride-hit': 1.0, 'ride-wheel-breaks': 1.2, 'ride-wheel-rolls': 1.15, 'ride-wheel-crush': 0.9, 'ride-wheel-falls': 1.3, 'ride-mirror': 0.9, 'ride-late': 0.6, 'ride-figure': 0.9,
  'voice-welcome': 0.95, 'voice-midway': 0.95, 'voice-carousel': 0.95, 'voice-mirrors': 0.95, 'voice-coaster': 0.95, 'voice-haunted': 0.95, 'voice-leaving': 0.95, 'voice-bigtop': 0.95,
  'city-bell': 0.34, 'city-bike-crash': 0.8, 'city-skid': 0.5, 'city-shield': 0.42, 'city-hug': 0.7, 'city-falls': 0.6, 'city-lands': 0.85, 'city-jet': 0.55, 'city-cart': 0.3, 'city-ram': 0.7, 'city-blast': 1.1,
  'anchor-steps': 0.4, 'anchor-glass': 1.1, 'anchor-land': 0.9, 'anchor-cables': 0.8, 'anchor-jaw': 0.9, 'anchor-scream': 1.2, 'anchor-hurt': 0.42, 'anchor-breath': 0.32, 'anchor-whirl': 0.8, 'anchor-swish': 0.7, 'anchor-slam': 1, 'anchor-sonic': 1.15, 'anchor-hook': 0.7, 'anchor-drag': 0.9, 'anchor-van-hit': 1.1, 'anchor-desk-throw': 0.8, 'anchor-desk-land': 1, 'anchor-desk-smash': 1, 'anchor-tower-creak': 0.9, 'anchor-tower-fall': 1.25, 'anchor-light-pop': 0.7, 'anchor-camera-pop': 0.7, 'anchor-camera-on': 0.5, 'anchor-jingle': 0.6, 'anchor-forecast': 0.6, 'anchor-thunder': 1.2, 'anchor-hail': 0.7, 'anchor-heat': 0.7, 'anchor-wire': 0.45, 'anchor-shock': 0.9, 'anchor-power-down': 1, 'anchor-mumble': 0.4, 'anchor-stops': 0.5, 'anchor-tie': 0.4, 'anchor-signoff': 0.9, 'anchor-burst': 1.1, 'anchor-fall': 0.8, 'anchor-gate': 0.8, 'anchor-laugh': 0.6,
  'ratking-patter': 0.6, 'ratking-knot': 0.8, 'ratking-scream': 1.3, 'ratking-breath': 1, 'ratking-hurt': 0.42, 'ratking-snarl': 0.8, 'ratking-roll': 1, 'ratking-wall': 1.15, 'ratking-whip': 0.95, 'ratking-pour': 0.75, 'ratking-walls': 0.7, 'ratking-drips': 0.5, 'ratking-bursts': 1.15, 'ratking-climb': 0.7, 'ratking-rubble': 0.4, 'ratking-lands': 1.3, 'ratking-rip': 0.75, 'ratking-throw': 0.6, 'ratking-splat': 0.6, 'ratking-tail': 0.7, 'ratking-reel': 0.7, 'ratking-snap': 0.95, 'ratking-bite': 0.85, 'ratking-grate': 1.05, 'ratking-flood': 1.05, 'ratking-drain': 0.8, 'ratking-split': 1.05, 'ratking-stream': 0.85, 'ratking-joins': 0.95, 'ratking-swim': 0.6, 'ratking-splash': 0.8, 'ratking-slab': 1.25, 'ratking-slam': 0.95, 'ratking-breach': 1.2, 'ratking-current': 0.55, 'ratking-whirl': 1, 'ratking-grips': 0.85, 'ratking-pulled': 1.15, 'ratking-swirl': 0.85, 'ratking-sinks': 1.2, 'ratking-gone': 1.3, 'ratking-ladder': 0.8, 'player-leap': 0.26, 'player-lands': 0.36, 'player-wade': 0.24, 'player-climb': 0.5,
  'glutton-split': 0.95, 'glutton-lash': 0.6, 'glutton-writhe': 0.24, 'roach-crunch': 0.22, 'roach-pour': 0.42,
  flesh: 0.34, gore: 0.26, fall: 0.3, 'brute-step': TREAD.gain, metal: 0.26, pole: 0.22, wood: 0.34, brick: 0.34, ricochet: 0.16, glass: 0.14,
  swing: 0.12, shove: 0.35, explosion: 0.75,
  gurgle: 0.34, burst: 0.62, sizzle: 0.24, scorch: 0.2, gush: 0.6, tear: 0.42,
  pin: 0.3, bottle: 0.5, whoosh: 0.6, crackle: 0.3, icebreak: 0.55, freeze: 0.4, tumble: 0.3, footing: 0.24, zap: 0.34, arcing: 0.26, electrocute: 0.3,
  snap: 0.5, hoofs: 0.3, splash: 0.5, wade: 0.2, 'gator-hiss': 0.2, 'deer-snort': 0.26,
  'boss-roar': 1.25, 'boss-rumble': 1.3, 'boss-growl': 0.75, 'boss-lunge': 0.85, 'boss-bite': 0.75, 'boss-step': 0.62, 'boss-slam': 0.95, 'boss-retch': 0.7, 'boss-spew': 0.7, 'boss-burst': 1, 'boss-dying': 1, 'boss-fall': 1.15, 'boss-car': 0.7,
  'hauler-roar': 1.15, 'hauler-groan': 0.8, 'hauler-swing': 0.8, 'hauler-strain': 0.7, 'hauler-tear': 0.75, 'hauler-spasm': 0.95, 'hauler-burst': 1.05, 'hauler-step': 0.5, 'hauler-land': 1.2, 'hauler-limb': 0.5, 'hauler-dying': 1.1, 'hauler-heap': 1,
  'attendant-hey': 0.55, 'attendant-bitten': 0.7, 'attendant-shove': 0.55, 'attendant-skull': 0.7, 'attendant-knees': 0.6, 'attendant-grow': 1, 'attendant-roar': 1.3, 'attendant-breath': 1.05, 'attendant-grunt': 0.7, 'attendant-swing': 0.95, 'attendant-lift': 0.9, 'attendant-car': 0.95, 'attendant-crush': 0.9, 'attendant-step': 0.62, 'attendant-fists': 1.1, 'attendant-land': 1.35, 'attendant-roll': 0.8, 'attendant-bounce': 1.1, 'attendant-climb': 0.3, 'attendant-dying': 1.2, 'attendant-fall': 1.15, 'attendant-torn': 1.15,
  'pumper-kick': 0.7, 'pumper-doors': 0.95, 'pumper-nozzle': 0.55, 'pumper-cap': 0.4, 'pumper-light': 0.55, 'pumper-scream': 0.85, 'pumper-roar': 0.95, 'pumper-laugh': 0.6, 'pumper-grunt': 0.42, 'pumper-breath': 0.32, 'pumper-line': 1, 'pumper-sweep': 1, 'pumper-burst': 0.85, 'pumper-shot': 0.5, 'pumper-toss': 0.45, 'pumper-can': 0.45, 'pumper-step': 0.22, 'pumper-dying': 0.75, 'pumper-pull': 0.7, 'pumper-snap': 0.9, 'pumper-lit': 0.7, 'pumper-pump': 1.4, 'pumper-burns': 0.95, 'pumper-falls': 0.65, 'pumper-out': 0.45, 'pumper-spin': 1, 'pumper-drink': 0.6, 'pumper-gulp': 0.95, 'pumper-belch': 0.95, 'sewer-jump': 0.6,
};

/** Kind, file and folder of every take, such as `roam` for street/roam3.ogg. The file is for open(). */
export const streetClips = (): [kind: string, note: string, folder: string][] =>
  Object.entries(files).map(([path, note]) => [path.slice(path.lastIndexOf('/') + 1).replace(/\d+\.(ogg|wav)$/, ''), note, path.split('/').at(-2)!]);

/** What a bullet striking this sounds like. Cars and shop fronts now and then lose some glass. */
export const HITS: Record<Surface, { impact: Impact; ricochet: number; glass: number }> = {
  brick: { impact: 'brick', ricochet: 0.12, glass: 0.04 },
  car: { impact: 'metal', ricochet: 0.12, glass: 0.12 },
  metal: { impact: 'metal', ricochet: 0.2, glass: 0 },
  pole: { impact: 'pole', ricochet: 0.35, glass: 0 },
  wood: { impact: 'wood', ricochet: 0, glass: 0 },
  flesh: { impact: 'flesh', ricochet: 0, glass: 0 },
};

/** Metres a bullet covers per second, slow enough to tell the hit from the shot. */
const BULLET = 280;
/** Most hits of one sort from a single trigger pull. A shotgun has eight pellets. */
const MAX_HITS = 3;
/** Seconds until a dying zombie reaches the ground. */
const FALL = 0.27;
/** A push this strong tears the body open. The shotgun and explosions manage it. */
const TEARS = 4.5;

/** Crawlers and beasts have cries of their own. */
const CRAWLER_VOICES: Record<Voice, string> = {
  roam: 'crawler-chase', chase: 'crawler-chase', alert: 'crawler-chase', pain: 'crawler-chase', attack: 'crawler-attack', die: 'crawler-die',
};

const DOG_VOICES: Record<Voice, string> = {
  roam: 'dog-growl', chase: 'dog-snarl', alert: 'dog-bark', pain: 'dog-yelp', attack: 'dog-attack', die: 'dog-die',
};

const GATOR_VOICES: Record<Voice, string> = {
  roam: 'gator-growl', chase: 'gator-growl', alert: 'gator-bellow', pain: 'gator-growl', attack: 'gator-attack', die: 'gator-die',
};

const DEER_VOICES: Record<Voice, string> = {
  roam: 'deer-groan', chase: 'deer-groan', alert: 'deer-roar', pain: 'deer-scream', attack: 'deer-scream', die: 'deer-die',
};

/** Each head of the boss growls and cries for itself. What it does is heard through the events of the fight. */
const BOSS_VOICES: Record<Voice, string> = {
  roam: 'boss-growl', chase: 'boss-growl', alert: 'boss-growl', pain: 'boss-lunge', attack: 'boss-lunge', die: 'boss-growl',
};

/** Shots only make him grunt. */
const ATTENDANT_VOICES: Record<Voice, string> = {
  roam: 'attendant-grunt', chase: 'attendant-grunt', alert: 'attendant-grunt', pain: 'attendant-grunt', attack: 'attendant-swing', die: 'attendant-grunt',
};

/** The Pump Jockey only grunts at a bullet. His laugh and his screams belong to what he does. */
const PUMPER_VOICES: Record<Voice, string> = {
  roam: 'pumper-grunt', chase: 'pumper-grunt', alert: 'pumper-grunt', pain: 'pumper-grunt', attack: 'pumper-grunt', die: 'pumper-grunt',
};
const GHOUL_VOICES: Record<Voice, string> = {
  roam: 'ghoul-breath', chase: 'ghoul-breath', alert: 'ghoul-scream', pain: 'ghoul-pain', attack: 'ghoul-attack', die: 'ghoul-die',
};

const GLUTTON_VOICES: Record<Voice, string> = {
  roam: 'glutton-breath', chase: 'glutton-writhe', alert: 'glutton-pain', pain: 'glutton-pain', attack: 'glutton-rear', die: 'glutton-die',
};

const RAT_VOICES: Record<Voice, string> = {
  roam: 'rat-squeak', chase: 'rat-chase', alert: 'rat-chase', pain: 'rat-pain', attack: 'rat-attack', die: 'rat-die',
};

/** A swarm has no throat. It rustles, and crunches when it is hit. */
const ROACH_VOICES: Record<Voice, string> = {
  roam: 'roach-chitter', chase: 'roach-chitter', alert: 'roach-hiss', pain: 'roach-crunch', attack: 'roach-hiss', die: 'roach-die',
};

/** It squeals at every bullet. What else it cries belongs to what it does. */
const RATKING_VOICES: Record<Voice, string> = {
  roam: 'ratking-hurt', chase: 'ratking-hurt', alert: 'ratking-snarl', pain: 'ratking-hurt', attack: 'ratking-snarl', die: 'ratking-snarl',
};
const ANCHOR_VOICES: Record<Voice, string> = {
  roam: 'anchor-hurt', chase: 'anchor-hurt', alert: 'anchor-laugh', pain: 'anchor-hurt', attack: 'anchor-hurt', die: 'anchor-hurt',
};
const BEAR_VOICES: Record<Voice, string> = {
  roam: 'bear-growl', chase: 'bear-growl', alert: 'bear-roar', pain: 'bear-hurt', attack: 'bear-attack', die: 'bear-hurt',
};
const RING_VOICES: Record<Voice, string> = {
  roam: 'ring-hurt', chase: 'ring-hurt', alert: 'ring-laugh', pain: 'ring-hurt', attack: 'ring-shout', die: 'ring-hurt',
};
const ELEPHANT_VOICES: Record<Voice, string> = {
  roam: 'ring-elephant-hurt', chase: 'ring-elephant-hurt', alert: 'ring-trumpet', pain: 'ring-elephant-hurt', attack: 'ring-trumpet', die: 'ring-elephant-hurt',
};
/** Whoever is in there, foam and fur lie over their voice. */
const MASCOT_VOICES: Record<Voice, string> = {
  roam: 'city-mascot-breath', chase: 'city-mascot-breath', alert: 'city-mascot-scream', pain: 'city-mascot-pain', attack: 'city-mascot-scream', die: 'city-mascot-scream',
};
// The animals of the zoo. What else they do is heard through its own events.
const LION_VOICES: Record<Voice, string> = {
  roam: 'zoo-lion-growl', chase: 'zoo-lion-growl', alert: 'zoo-lion-growl', pain: 'zoo-lion-hurt', attack: 'zoo-lion-attack', die: 'zoo-lion-hurt',
};
const HYENA_VOICES: Record<Voice, string> = {
  roam: 'zoo-hyena-growl', chase: 'zoo-hyena-growl', alert: 'zoo-hyena-laugh', pain: 'zoo-hyena-hurt', attack: 'zoo-hyena-bite', die: 'zoo-hyena-die',
};
const CHIMP_VOICES: Record<Voice, string> = {
  roam: 'zoo-chimp-hoot', chase: 'zoo-chimp-hoot', alert: 'zoo-chimp-scream', pain: 'zoo-chimp-hurt', attack: 'zoo-chimp-scream', die: 'zoo-chimp-die',
};
const RHINO_VOICES: Record<Voice, string> = {
  roam: 'zoo-rhino-grunt', chase: 'zoo-rhino-grunt', alert: 'zoo-rhino-bellow', pain: 'zoo-rhino-hurt', attack: 'zoo-rhino-bellow', die: 'zoo-rhino-die',
};
const PYTHON_VOICES: Record<Voice, string> = {
  roam: 'zoo-python-breath', chase: 'zoo-python-breath', alert: 'zoo-python-hiss', pain: 'zoo-python-hiss', attack: 'zoo-python-strike', die: 'zoo-python-die',
};
const VULTURE_VOICES: Record<Voice, string> = {
  roam: 'zoo-vulture-croak', chase: 'zoo-vulture-croak', alert: 'zoo-vulture-scream', pain: 'zoo-vulture-croak', attack: 'zoo-vulture-croak', die: 'zoo-vulture-die',
};
const PENGUIN_VOICES: Record<Voice, string> = {
  roam: 'zoo-penguin-bray', chase: 'zoo-penguin-bray', alert: 'zoo-penguin-bray', pain: 'zoo-penguin-squawk', attack: 'zoo-penguin-squawk', die: 'zoo-penguin-die',
};
const CAPTAIN_VOICES: Record<Voice, string> = {
  roam: 'captain-breath', chase: 'captain-breath', alert: 'captain-roar', pain: 'captain-hurt', attack: 'captain-grunt', die: 'captain-hurt',
};
/** The docks. The drowned have the river in their lungs, the diver is heard through copper, and crabs only have their shells. */
const DROWNED_VOICES: Record<Voice, string> = {
  roam: 'drowned-moan', chase: 'drowned-moan', alert: 'drowned-cry', pain: 'drowned-hurt', attack: 'drowned-cry', die: 'drowned-die',
};
const DIVER_VOICES: Record<Voice, string> = {
  roam: 'diver-breath', chase: 'diver-breath', alert: 'diver-cry', pain: 'diver-hurt', attack: 'diver-cry', die: 'diver-die',
};
const CRAB_VOICES: Record<Voice, string> = {
  roam: 'crab-click', chase: 'crab-click', alert: 'crab-snap', pain: 'crab-crack', attack: 'crab-snap', die: 'crab-die',
};
const CACKLER_VOICES: Record<Voice, string> = {
  roam: 'cackler-giggle', chase: 'cackler-giggle', alert: 'cackler-shriek', pain: 'cackler-hurt', attack: 'cackler-giggle', die: 'cackler-die',
};
/** Her laugh while she waits: how far it carries, how loud it is, and the least and the most further seconds between two. */
const CACKLE = { far: 34, loud: 0.34, least: 0.7, more: 2.6 };
const OWN_VOICES: Partial<Record<ZombieId, Record<Voice, string>>> = { cackler: CACKLER_VOICES, drowned: DROWNED_VOICES, diver: DIVER_VOICES, crab: CRAB_VOICES, lion: LION_VOICES, hyena: HYENA_VOICES, chimp: CHIMP_VOICES, rhino: RHINO_VOICES, python: PYTHON_VOICES, vulture: VULTURE_VOICES, penguin: PENGUIN_VOICES, crawler: CRAWLER_VOICES, dog: DOG_VOICES, gator: GATOR_VOICES, deer: DEER_VOICES, colossus: BOSS_VOICES, attendant: ATTENDANT_VOICES, pumper: PUMPER_VOICES, ghoul: GHOUL_VOICES, glutton: GLUTTON_VOICES, rat: RAT_VOICES, roaches: ROACH_VOICES, anchor: ANCHOR_VOICES, polar: BEAR_VOICES, captain: CAPTAIN_VOICES, ringmaster: RING_VOICES, elephant: ELEPHANT_VOICES, mascot: MASCOT_VOICES, ratking: RATKING_VOICES, ratmass: RATKING_VOICES, rattail: RATKING_VOICES };
/** How much louder than a zombie's its throats are. Cries of pain come with nearly every shot, so they stay lower. */
const HUGE: Partial<Record<Voice, number>> = { roam: 2.6, chase: 2.6, alert: 2.6, pain: 1.5 };
/** Seconds the boss draws breath between two long growls: the least, and up to how much more. */
const BREATH = { least: 0.9, more: 2.4 };
/** Sounds in which somebody says something. */
const SPOKEN = /^voice-|^ring-(whisper|opening|speech|shout)$/;
/** Seconds after which a sound that goes on is played again over its own end. */
const LOOPS: Partial<Record<Impact, number>> = { 'docks-engine': 4, 'docks-lap': 7, 'docks-wake': 5, 'docks-winch': 3, 'zoo-train': 4.3, 'zoo-hum': 2.6, 'zoo-rustle': 0.85, 'park-stilt': 0.72, carousel: 24, 'ride-swing': 2.7, 'ride-bumpers': 2.1, 'ride-crossing': 1.3, 'ride-wheel-rolls': 2.5, 'ring-hoop-roll': 1.2, 'ring-hat-saw': 0.8, 'ring-fuse': 1, 'ring-elephant-charge': 1.2, 'ring-trunk': 1, 'ring-canvas-burn': 2, 'crowd-murmur': 6, 'city-jet': 1.2, 'city-cart': 1.2, 'anchor-whirl': 0.72, 'anchor-drag': 1, 'anchor-hail': 1.4, 'anchor-heat': 1.4, 'anchor-wire': 1.1, 'anchor-mumble': 3, 'ratking-roll': 1.35, 'ratking-walls': 1.5, 'ratking-swim': 2.2, 'ratking-reel': 1.9, 'ratking-whirl': 2.3, 'ratking-swirl': 2.1 };
/** What the anchor lets out as he winds up, and as it lands. */
const ANCHOR_WINDUPS: Partial<Record<AnchorAct, Impact>> = { slam: 'anchor-swish', scream: 'anchor-jaw', desk: 'anchor-hook', smash: 'anchor-swish', forecast: 'anchor-forecast', van: 'anchor-hook', break: 'anchor-laugh', leap: 'anchor-cables', drop: 'anchor-swish', dark: 'anchor-scream' };
const ANCHOR_HITS: Partial<Record<AnchorAct, Impact>> = { scream: 'anchor-sonic', desk: 'anchor-desk-throw', break: 'anchor-land' };
/** What the Ringmaster and his elephant let out as they wind up, and as it lands. */
const CAPTAIN_WINDUPS: Partial<Record<CaptainAct, Impact[]>> = {
  swing: ['captain-chain', 'captain-grunt'], slam: ['captain-chain', 'captain-roar'], pull: ['captain-chain'], throw: ['captain-grunt', 'crate-pulled'], topple: ['captain-grunt', 'captain-chain'], crane: ['captain-roar', 'crane-turns'], haul: ['captain-roar', 'captain-chain'],
  drag: ['captain-roar', 'captain-scrape'], plunge: ['captain-roar'], hang: ['captain-grunt', 'deck-creaks'], tear: ['deck-creaks'], board: ['captain-chain'], rush: ['captain-roar', 'captain-scrape'], horn: ['captain-breath'],
};
const CAPTAIN_HITS: Partial<Record<CaptainAct, Impact>> = { swing: 'captain-swing', slam: 'captain-swing', throw: 'swing', topple: 'captain-hook', crane: 'crane-turns', haul: 'boat-hauled', hang: 'captain-swing' };
const BEAR_WINDUPS: Partial<Record<BearAct, Impact>> = { maul: 'bear-attack', club: 'bear-growl', hurl: 'bear-attack', breath: 'bear-inhale', smash: 'bear-roar', slam: 'bear-attack', ram: 'bear-roar', slide: 'bear-growl', pounce: 'bear-attack', board: 'bear-growl', hang: 'bear-growl' };
const BEAR_HITS: Partial<Record<BearAct, Impact>> = { maul: 'swing', club: 'swing', hurl: 'swing', breath: 'bear-frost', smash: 'bear-crash', ram: 'bear-crash', slam: 'bear-slam', slide: 'bear-slide', hang: 'bear-slam' };
const RING_WINDUPS: Partial<Record<RingAct, Impact>> = { whip: 'ring-whip-wind', hoops: 'ring-hoop-light', hat: 'ring-laugh', cannon: 'ring-laugh', flight: 'ring-whistle', box: 'ring-box-rise', call: 'ring-shout', thrown: 'ring-shout', stunned: 'ring-hurt' };
const RING_HITS: Partial<Record<RingAct, Impact>> = { hoops: 'ring-shout', hat: 'ring-hat-throw' };
const ELEPHANT_WINDUPS: Partial<Record<ElephantAct, Impact>> = { charge: 'ring-elephant-paw', stomp: 'ring-trumpet', spray: 'ring-elephant-hurt', stunned: 'ring-elephant-crash' };
const ELEPHANT_HITS: Partial<Record<ElephantAct, Impact>> = { charge: 'ring-trumpet', stomp: 'ring-stomp', halt: 'ring-elephant-steps' };
/** What the Rat King lets out as it winds up. */
const RAT_WINDUPS: Partial<Record<RatAct, Impact>> = { roll: 'ratking-snarl', whip: 'ratking-snarl', bite: 'ratking-snarl', pipe: 'ratking-pour', drop: 'ratking-climb', toss: 'ratking-rip', grab: 'ratking-snarl', tear: 'ratking-snarl', stream: 'ratking-knot', smash: 'ratking-splash', reach: 'ratking-snarl' };
const RAT_HITS: Partial<Record<RatAct, Impact>> = { whip: 'ratking-whip', bite: 'ratking-bite', stream: 'ratking-stream', breach: 'ratking-breach' };
/** Seconds between two strides of a wading player, and the least metres a second for it to be heard. */
const WADES = { every: 0.42, least: 0.6 };
/** Seconds between two strides of a charging deer. */
const STRIDE = 0.3;

interface Playing {
  source: AudioBufferSourceNode; gain: GainNode; length: number; place: Place;
  /** Where it is in the street, or null when it happens to the player. */
  at: { x: number; z: number } | null;
}

/** Plays the zombies and everything bullets hit, each from where it happens. */
export class Street {
  private readonly horde = new Horde();
  private readonly voices = new Map<number, Playing>();
  private readonly playing = new Set<Playing>();
  private readonly turns = new Map<string, number>();
  private ear = { x: 0, z: 0 };
  private lastRicochet = -9;
  private lastGlass = -9;
  private aiming = false;
  /** Seconds until burning ground crackles again. */
  private crackle = 0;
  /** The same for a broken power unit. */
  private arcing = 0;
  /** The same for the hooves of deer that charge, and for beasts that wade. */
  private hoofs = 0;
  private wading = 0;
  /** The long growl from deep in the boss, which goes with it, and the seconds until the next. */
  private rumble: Playing | null = null;
  /** How many fits of growing The Attendant has had. */
  private grown = 0;
  /** The parking attendant has called out to the player. */
  private called = false;
  private breath = 0;
  /** Sounds that go on for as long as the Rat King does something, and the seconds until each must be played again. */
  private readonly loops = new Map<string, { playing: Playing | null; left: number }>();
  /** Seconds until crumbs of the ceiling are heard again, and until the next stride through water. */
  private crumbs = 0;
  private giggle = 0;
  private creaks = 3;
  /** The cleavers in the air, to hear them land. */
  private blades = new Map<number, { x: number; z: number }>();
  private stride = 0;
  /** How much of brutes' steps is still in the ear, and the seconds until another may be heard. */
  private trod = 0;
  private quiet = 0;
  private last = { x: 0, z: 0 };

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly takes: ReadonlyMap<string, AudioBuffer[]>, private readonly output: () => Output) {}

  /** Heavy feet that came down. Those close by go first, and a crowd does not add up. */
  treads(steps: readonly Footfall[], dt: number): void {
    this.trod *= Math.exp(-dt * TREAD.tires); this.quiet -= dt;
    if (!steps.length || this.quiet > 0) return;
    const far = (f: Footfall) => Math.hypot(f.x - this.ear.x, f.z - this.ear.z), near = steps.reduce((a, b) => (far(b) < far(a) ? b : a));
    this.impact('brute-step', near.x - this.ear.x, near.z - this.ear.z, 0, 1.06 - 0.06 * near.heavy, near.heavy ** 0.5 * treadGain(this.trod));
    this.trod += 1; this.quiet = TREAD.gap;
  }

  /** Call once per frame of play, with what just happened. */
  update(world: World, events: readonly GameEvent[], dt: number): void {
    const ear = world.player, find = (id: number) => world.zombies.find((z) => z.id === id);
    let wounds = 0, blasts = 0, bolts = 0, limbs = 0;
    this.ear = { x: ear.x, z: ear.z };
    this.growl(world, dt);
    const man = world.attendant, waves = !!man && man.scene >= 0 && man.scene < 1;
    if (waves && !this.called) this.impact('attendant-hey', man.x - ear.x, man.z - ear.z, 0.15);
    this.called = waves;
    this.follow(find);
    for (const e of events) {
      switch (e.type) {
        case 'shot': this.hits(e, ear); break;
        case 'zombieHit': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.bullet && wounds < MAX_HITS) this.impact('flesh', dx, dz, Math.hypot(dx, dz) / BULLET + wounds++ * 0.014);
          const z = find(e.id);
          if (z && Math.random() < 0.55) this.voice(z.id, z.kind, 'pain', dx, dz);
          break;
        }
        case 'zombieCharge': { const z = find(e.id); if (z?.kind === 'cackler') { this.voice(z.id, z.kind, 'alert', z.x - ear.x, z.z - ear.z); this.impact('whoosh', z.x - ear.x, z.z - ear.z, 0.1, 0.8, 0.6); } break; }
        case 'zombieKneels': this.voice(e.id, 'tarman', 'die', e.x - ear.x, e.z - ear.z); this.impact('gore', e.x - ear.x, e.z - ear.z, 0.03, 0.7); this.impact('fall', e.x - ear.x, e.z - ear.z, 0.5, 0.8); break;
        case 'zombieRises': this.impact('gore', e.x - ear.x, e.z - ear.z, 0, 0.6); this.voice(e.id, 'tarman', 'alert', e.x - ear.x, e.z - ear.z); break;
        case 'zombieDied': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.kind === 'colossus') { this.hush(e.id); break; } // Heard as a bursting head.
          if (e.shatters) this.impact('icebreak', dx, dz, 0, 1.1);
          if ((ZOMBIES[e.kind] as ZombieDef).bursts) break; // Heard as a burst.
          if (e.shatters) { this.hush(e.id); this.impact('gore', dx, dz, 0.03); break; }
          this.voice(e.id, e.kind, 'die', dx, dz);
          if (e.push > TEARS || Math.random() < 0.2) this.impact('gore', dx, dz, 0.03);
          if (e.kind === 'crawler') this.impact('flesh', dx, dz, 0.05, 1.3);
          else if (e.kind === 'rhino' || e.kind === 'vulture' || e.kind === 'penguin' || e.kind === 'crab') break; // Their fall is part of their last cry.
          else if (e.kind === 'roaches' || e.kind === 'glutton') break; // One lies there already, the other never gets up.
          else this.impact('fall', dx, dz, e.kind === 'ghoul' ? 1.7 : FALL, e.kind === 'ghoul' ? 0.75 : e.kind === 'rat' ? 1.4 : e.kind === 'brute' ? 0.8 : e.kind === 'dog' ? 1.2 : 1);
          break;
        }
        case 'lionRoars': this.hush(e.id); this.impact('zoo-lion-roar', e.x - ear.x, e.z - ear.z, 0); break;
        case 'lionGrowls': this.impact('zoo-lion-growl', e.x - ear.x, e.z - ear.z, 0, 1.1); this.impact('zoo-lion-spring', e.x - ear.x, e.z - ear.z, ZOMBIES.lion.windup); break;
        case 'lionFlees': this.impact('zoo-lion-hurt', e.x - ear.x, e.z - ear.z, 0, 0.85, 1.6); break;
        case 'laughs': this.impact('zoo-hyena-laugh', e.x - ear.x, e.z - ear.z, 0); break;
        case 'chimpDrops': this.impact('zoo-chimp-scream', e.x - ear.x, e.z - ear.z, 0); break;
        case 'chimpLands': this.impact('zoo-chimp-lands', e.x - ear.x, e.z - ear.z, 0); break;
        case 'rhinoSnorts': this.impact('zoo-rhino-snort', e.x - ear.x, e.z - ear.z, 0); this.impact('zoo-rhino-bellow', e.x - ear.x, e.z - ear.z, ZOMBIES.rhino.windup); break;
        case 'rhinoCrash': this.impact('zoo-rhino-crash', e.x - ear.x, e.z - ear.z, 0); this.impact('zoo-rhino-grunt', e.x - ear.x, e.z - ear.z, 0.5, 0.9); break;
        case 'hisses': this.impact('zoo-python-hiss', e.x - ear.x, e.z - ear.z, 0); this.impact('zoo-python-strike', e.x - ear.x, e.z - ear.z, ZOMBIES.python.windup); break;
        case 'coils': this.impact('zoo-python-coils', 0, 0, 0); break;
        case 'shakenOff': this.impact('zoo-python-loose', e.x - ear.x, e.z - ear.z, 0); break;
        case 'vultureScreams': this.impact('zoo-vulture-scream', e.x - ear.x, e.z - ear.z, 0); break;
        case 'vultureDives': this.impact('zoo-vulture-dive', e.x - ear.x, e.z - ear.z, 0); break;
        case 'penguinSlides': this.impact('zoo-penguin-slide', e.x - ear.x, e.z - ear.z, 0.12); break;
        case 'mauls': this.impact('zoo-maul', e.x - ear.x, e.z - ear.z, 0); break;
        case 'zombieAlert':
        case 'zombieSwing': {
          const z = find(e.id);
          // She falls silent. What comes next is her shriek.
          if (z?.kind === 'cackler' && (e.type === 'zombieAlert' || z.charging)) { this.hush(z.id); break; }
          if (z && e.type === 'zombieSwing' && (ZOMBIES[z.kind] as ZombieDef).bursts) {
            this.voice(z.id, z.kind, 'attack', z.x - ear.x, z.z - ear.z);
            this.impact('gurgle', z.x - ear.x, z.z - ear.z, 0);
            break;
          }
          if (z) this.voice(z.id, z.kind, e.type === 'zombieAlert' || z.charging ? 'alert' : 'attack', z.x - ear.x, z.z - ear.z);
          // It snorts and paws the ground, a warning before it runs.
          if (z?.charging && e.type === 'zombieSwing' && z.kind !== 'hyena' && z.kind !== 'penguin') { this.impact('deer-snort', z.x - ear.x, z.z - ear.z, 0.25); break; }
          if (z?.kind === 'gator' && e.type === 'zombieSwing') {
            this.impact('gator-hiss', z.x - ear.x, z.z - ear.z, 0);
            // The jaws close as the lunge ends.
            this.impact('snap', z.x - ear.x, z.z - ear.z, ZOMBIES.gator.windup + ZOMBIES.gator.leaps.seconds, 0.75);
            break;
          }
          // Both fists come down as the windup ends.
          if (z?.kind === 'ghoul' && e.type === 'zombieSwing') this.impact('attendant-fists', z.x - ear.x, z.z - ear.z, ZOMBIES.ghoul.windup, 1.15, 0.6);
          if (z?.gut) break;
          if (z && e.type === 'zombieSwing') this.impact('swing', z.x - ear.x, z.z - ear.z, ZOMBIES[z.kind].windup * 0.6);
          break;
        }
        case 'surfaced': {
          const z = find(e.id);
          this.impact('splash', e.x - ear.x, e.z - ear.z, 0);
          if (z) this.voice(z.id, z.kind, 'alert', e.x - ear.x, e.z - ear.z);
          break;
        }
        // One kill can set off a chain, so the blasts follow each other.
        case 'explosion': if (blasts < 3) this.impact('explosion', e.x - ear.x, e.z - ear.z, blasts++ * 0.09); break;
        case 'burst': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          this.hush(e.id);
          this.impact('burst', dx, dz, 0);
          this.impact('gore', dx, dz, 0.05, 0.8);
          if (e.kind === 'matron') { this.impact('tear', dx, dz, 0); this.impact('gush', dx, dz, 0.04); }
          else this.impact('sizzle', dx, dz, 0.15);
          break;
        }
        case 'thrown': this.impact('swing', 0, 0, 0, 0.8); break;
        // The leap, then hands and shoulder on the street, then both feet.
        case 'dodge': this.impact('swing', 0, 0, 0, 0.9); this.impact('tumble', 0, 0, 0.17); this.impact('footing', 0, 0, 0.52); break;
        case 'blast': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.kind === 'frag') this.impact('explosion', dx, dz, 0);
          else if (e.kind === 'molotov') { this.impact('bottle', dx, dz, 0); this.impact('whoosh', dx, dz, 0.03, 0.85); }
          else { this.impact('icebreak', dx, dz, 0); this.impact('freeze', dx, dz, 0.05); }
          break;
        }
        case 'shorted': this.impact('zap', e.x - ear.x, e.z - ear.z, 0, 0.8); this.impact('metal', e.x - ear.x, e.z - ear.z, 0, 0.6); this.arcing = 0; break;
        case 'zapped': if (bolts++ < 2) this.impact('zap', e.tx - ear.x, e.tz - ear.z, bolts * 0.03); break;
        case 'afflicted': if (e.element === 'electric' && e.who !== 'object') this.impact('electrocute', e.who === 'player' ? 0 : e.x - ear.x, e.who === 'player' ? 0 : e.z - ear.z, 0); break;
        case 'detonated': {
          const dx = e.x - ear.x, dz = e.z - ear.z, late = blasts * 0.05;
          if (blasts++ < 3) this.impact('explosion', dx, dz, late, e.prop === 'propane' ? 1.15 : e.prop === 'fueldrum' ? 0.86 : 1);
          if (e.prop === 'fueldrum') this.impact('whoosh', dx, dz, late + 0.05, 0.7);
          if (e.prop === 'powerunit') this.impact('zap', dx, dz, late + 0.04, 0.6);
          // Its shell comes back down.
          this.impact('metal', dx, dz, WRECK_FALLS[e.prop], 0.55);
          break;
        }
        case 'bossRoar': this.impact('boss-roar', e.x - ear.x, e.z - ear.z, 0, e.why === 'enter' ? 0.9 : e.why === 'charge' ? 1 : 1.08); break;
        case 'bossStep': this.impact('boss-step', e.x - ear.x, e.z - ear.z, 0, 1.08 - e.force * 0.16, 0.45 + e.force * 0.55); break;
        case 'bossWindup': {
          const h = world.boss?.heads.find((o) => o.id === e.head)?.zombie;
          if (h) this.impact(e.act === 'vomit' ? 'boss-retch' : e.act === 'flip' ? 'boss-growl' : 'boss-lunge', h.x - ear.x, h.z - ear.z, 0, e.act === 'chomp' ? 1.15 : 1);
          break;
        }
        case 'bossHit': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          // Its jaws shut just as they get there, and with a strike its whole weight lands on the bridge.
          if (e.act === 'strike') { this.impact('boss-bite', dx, dz, 0.13); this.impact('boss-slam', dx, dz, 0.15); }
          else if (e.act === 'chomp') this.impact('boss-bite', dx, dz, 0.07, 1.1);
          else if (e.act === 'flip') this.impact('boss-lunge', dx, dz, 0, 0.85);
          else if (e.act === 'vomit') { const h = world.boss?.heads.find((o) => o.id === e.head)?.zombie; this.impact('boss-spew', (h?.x ?? e.x) - ear.x, (h?.z ?? e.z) - ear.z, 0); }
          break;
        }
        case 'acidLands': this.impact('sizzle', e.x - ear.x, e.z - ear.z, 0.05, 0.75, 1.5); this.impact('gush', e.x - ear.x, e.z - ear.z, 0, 0.7); break;
        case 'carFlipped': this.impact('boss-car', e.x - ear.x, e.z - ear.z, 0); break;
        case 'carBounced': this.impact('boss-car', e.x - ear.x, e.z - ear.z, 0, 1.12, 0.7); break;
        case 'carCrushed': this.impact('boss-car', e.x - ear.x, e.z - ear.z, 0, 0.85); this.impact('boss-slam', e.x - ear.x, e.z - ear.z, 0, 1, 0.6); break;
        case 'nestSpawns': this.impact(world.docks ? 'crab-click' : 'roach-pour', e.x - ear.x, e.z - ear.z, 0); break;
        case 'gutOpens': this.hush(e.id); this.impact('glutton-split', e.x - ear.x, e.z - ear.z, 0); break;
        case 'gutLash': this.impact('glutton-lash', e.x - ear.x, e.z - ear.z, 0); this.impact('whoosh', e.x - ear.x, e.z - ear.z, 0, 0.9, 0.6); break;
        case 'nestDestroyed': if (world.docks) { this.impact('docks-doors', e.x - ear.x, e.z - ear.z, 0, 1.5, 0.6); this.impact('crab-die', e.x - ear.x, e.z - ear.z, 0.05); break; } this.impact('wood', e.x - ear.x, e.z - ear.z, 0, 0.7, 1.3); this.impact('gore', e.x - ear.x, e.z - ear.z, 0.03, 0.75); break;
        case 'smashed': this.impact('wood', e.x - ear.x, e.z - ear.z, 0, 0.75, 1.6); break;
        case 'headBurst': this.impact('boss-burst', e.x - ear.x, e.z - ear.z, 0); this.impact('gore', e.x - ear.x, e.z - ear.z, 0.35, 0.7); break;
        case 'bossDied': this.impact('boss-dying', e.x - ear.x, e.z - ear.z, 0.3); break;
        case 'bossFell': this.impact('boss-fall', e.x - ear.x, e.z - ear.z, 0); break;
        case 'haulerLeap': this.impact('hauler-roar', e.x - ear.x, e.z - ear.z, 0, 1.1, 0.5); break;
        case 'haulerLands': this.impact('hauler-land', e.x - ear.x, e.z - ear.z, 0); break;
        case 'haulerRoar': this.impact('hauler-roar', e.x - ear.x, e.z - ear.z, 0, e.why === 'charge' ? 1.12 : e.why === 'enter' ? 0.92 : 1); break;
        case 'haulerStep': this.impact('hauler-step', e.x - ear.x, e.z - ear.z, 0, 1.1 - e.force * 0.16, 0.45 + e.force * 0.6); break;
        case 'haulerWindup': {
          const cry = ({ swing: 'hauler-swing', throw: 'hauler-strain', burst: 'hauler-spasm' } as const)[e.act as 'swing' | 'throw' | 'burst'];
          if (cry) this.impact(cry, e.x - ear.x, e.z - ear.z, 0);
          break;
        }
        case 'haulerHit': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.act === 'swing') this.impact('whoosh', dx, dz, 0, 0.6, 1.1);
          if (e.act === 'charge') this.impact('hauler-limb', dx, dz, 0, 0.75, 1.5);
          if (e.act === 'reel') { this.impact('hauler-land', dx, dz, 0, 1.25, 0.7); this.impact('hauler-swing', dx, dz, 0.1, 0.9); }
          break;
        }
        case 'limbTorn': this.impact('hauler-tear', e.x - ear.x, e.z - ear.z, 0); break;
        case 'limbThrown': this.impact('whoosh', e.x - ear.x, e.z - ear.z, 0, 0.85); break;
        // A dozen of them come down at the same time.
        case 'limbLands': if (limbs++ < 3) this.impact('hauler-limb', e.x - ear.x, e.z - ear.z, limbs * 0.03); break;
        case 'limbStrikes': this.impact('hauler-limb', 0, 0, 0, 0.9, 1.4); break;
        case 'burstLaunch': this.impact('hauler-burst', e.x - ear.x, e.z - ear.z, 0); break;
        case 'haulerDied': this.impact('hauler-dying', e.x - ear.x, e.z - ear.z, 0); break;
        case 'haulerFell': this.impact('hauler-heap', e.x - ear.x, e.z - ear.z, 0); break;
        case 'attendantScene': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.beat === 'bite') { this.impact('attendant-bitten', dx, dz, 0); this.impact('flesh', dx, dz, 0); }
          else if (e.beat === 'shove') this.impact('attendant-shove', dx, dz, 0);
          else if (e.beat === 'skull') { this.impact('attendant-skull', dx, dz, 0); this.impact('fall', dx, dz, 0.02); this.grown = 0; }
          else if (e.beat === 'knees') this.impact('attendant-knees', dx, dz, 0);
          // Every fit leaves him with a deeper voice.
          else if (e.beat === 'grow') this.impact('attendant-grow', dx, dz, 0, 1.32 - 0.16 * this.grown++, 0.7 + 0.12 * this.grown);
          else this.impact('attendant-fists', dx, dz, 0, 1, 0.7);
          break;
        }
        case 'attendantRoar': this.impact('attendant-roar', e.x - ear.x, e.z - ear.z, 0, e.why === 'enter' ? 0.9 : e.why === 'call' ? 0.96 : 1.08); break;
        case 'attendantStep': this.impact('attendant-step', e.x - ear.x, e.z - ear.z, 0, 1.08 - e.force * 0.14, 0.45 + e.force * 0.6); break;
        case 'attendantWindup': {
          const cry = ({ swipe: 'attendant-swing', slam: 'attendant-swing', leap: 'attendant-grunt', throw: 'attendant-lift', roll: 'attendant-grunt' } as Partial<Record<typeof e.act, Impact>>)[e.act];
          if (cry) this.impact(cry, e.x - ear.x, e.z - ear.z, e.act === 'slam' ? 0.3 : 0.1, e.act === 'slam' ? 0.88 : 1);
          break;
        }
        case 'attendantHit': {
          const dx = e.x - ear.x, dz = e.z - ear.z;
          if (e.act === 'swipe') this.impact('whoosh', dx, dz, 0, 0.55, 1.3);
          if (e.act === 'slam') this.impact('attendant-fists', dx, dz, 0);
          if (e.act === 'leap') this.impact('attendant-land', dx, dz, 0);
          break;
        }
        case 'attendantLeap': this.impact('attendant-swing', e.x - ear.x, e.z - ear.z, 0, 0.92); this.impact('attendant-fists', e.x - ear.x, e.z - ear.z, 0, 1.15, 0.6); break;
        case 'attendantRolls': this.impact(e.bounce ? 'attendant-bounce' : 'attendant-roll', e.x - ear.x, e.z - ear.z, 0); break;
        case 'carThrown': this.impact('attendant-swing', e.x - ear.x, e.z - ear.z, 0, 1.05); this.impact('whoosh', e.x - ear.x, e.z - ear.z, 0.05, 0.5, 1.4); break;
        case 'carLands': this.impact('attendant-car', e.x - ear.x, e.z - ear.z, 0, e.again ? 0.9 : 1); break;
        case 'carFlattened': this.impact('attendant-crush', e.x - ear.x, e.z - ear.z, 0); break;
        // Up to nine of them come over the walls together.
        case 'swarmClimbs': if (limbs++ < 4) this.impact('attendant-climb', e.x - ear.x, e.z - ear.z, limbs * 0.12); break;
        case 'attendantDied': this.impact('attendant-dying', e.x - ear.x, e.z - ear.z, 0); break;
        case 'attendantFell': this.impact('attendant-fall', e.x - ear.x, e.z - ear.z, 0); break;
        case 'attendantTears': this.impact('attendant-torn', e.x - ear.x, e.z - ear.z, 0); break;
        case 'pumperScene': this.impact(({ kick: 'pumper-kick', open: 'pumper-doors', nozzle: 'pumper-nozzle', flare: 'pumper-cap', light: 'pumper-light', scream: 'pumper-scream' } as const)[e.beat], e.x - ear.x, e.z - ear.z, 0); break;
        case 'pumperRoar': if (e.why === 'anger') this.impact('pumper-roar', e.x - ear.x, e.z - ear.z, 0.75); break;
        case 'pumperStep': this.impact('pumper-step', e.x - ear.x, e.z - ear.z, 0, 1.05 - e.force * 0.1, 0.6 + e.force * 0.6); break;
        // He enjoys the big ones.
        case 'pumperWindup': if (e.act === 'drink') this.impact('pumper-drink', e.x - ear.x, e.z - ear.z, 0.1); else if (e.act === 'spin') this.impact('pumper-grunt', e.x - ear.x, e.z - ear.z, 0, 0.9, 1.5); else if (e.act === 'sweep' || (e.act === 'toss' && Math.random() < 0.6)) this.impact('pumper-laugh', e.x - ear.x, e.z - ear.z, 0.1); break;
        case 'pumperGulp': this.impact('pumper-gulp', e.x - ear.x, e.z - ear.z, 0, 1.06 - e.n * 0.04); break;
        case 'pumperHeals': this.impact('pumper-belch', e.x - ear.x, e.z - ear.z, 0.1); break;
        case 'pumperFire': this.impact(({ line: 'pumper-line', sweep: 'pumper-sweep', spin: 'pumper-spin', burst: 'pumper-burst', shot: 'pumper-shot' } as Partial<Record<typeof e.act, Impact>>)[e.act] ?? 'pumper-shot', e.x - ear.x, e.z - ear.z, 0); break;
        case 'pumperToss': this.impact('pumper-toss', e.x - ear.x, e.z - ear.z, 0); this.impact('whoosh', e.x - ear.x, e.z - ear.z, 0.05, 0.8, 0.6); break;
        case 'canLands': this.impact('pumper-can', e.x - ear.x, e.z - ear.z, 0); break;
        case 'pumperDied': this.impact('pumper-dying', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratScene': {
          const kind = ({ first: 'rat-squeak', few: 'ratking-patter', flood: 'ratking-stream', pile: 'ratking-pour', knot: 'ratking-knot', rears: 'ratking-snarl' } as Partial<Record<typeof e.beat, Impact | 'rat-squeak'>>)[e.beat];
          if (kind === 'rat-squeak') this.play(kind, 0.4, 1, e.x - ear.x, e.z - ear.z, 0); else if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0);
          break;
        }
        case 'ratRoar': this.impact('ratking-scream', e.x - ear.x, e.z - ear.z, 0); if (e.why === 'split') this.impact('ratking-split', e.x - ear.x, e.z - ear.z, 0); break;
        // A mass is a third of it, and sounds smaller.
        case 'ratWindup': { const kind = RAT_WINDUPS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0, e.form === 'mass' ? 1.18 : 1, e.form === 'mass' ? 0.75 : 1); break; }
        case 'ratHit': { const kind = RAT_HITS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0, e.form === 'mass' ? 1.18 : 1, e.form === 'mass' ? 0.75 : 1); break; }
        case 'ratWall': this.impact('ratking-wall', e.x - ear.x, e.z - ear.z, 0, e.form === 'mass' ? 1.2 : 1, e.form === 'mass' ? 0.75 : 1); break;
        case 'ratDrips': this.impact('ratking-drips', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratBursts': this.impact('ratking-bursts', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratRubble': if (this.crumbs <= 0) { this.crumbs = 0.45; this.impact('ratking-rubble', e.x - ear.x, e.z - ear.z, 0); } break;
        case 'ratLands': this.impact('ratking-lands', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratTossed': this.impact('ratking-throw', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratSplat': this.impact('ratking-splat', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratTail': if (e.beat !== 'holds') this.impact(({ out: 'ratking-tail', cut: 'ratking-snap', bite: 'ratking-bite' } as const)[e.beat], e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratTears': this.impact('ratking-grate', e.x - ear.x, e.z - ear.z, 0); break;
        case 'floodRises': this.impact('ratking-flood', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratJoins': this.impact('ratking-joins', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ratSplashes': this.impact('ratking-splash', e.x - ear.x, e.z - ear.z, 0, 1.1 - e.force * 0.12, 0.5 + e.force * 0.5); break;
        case 'slabBreaks': this.impact('ratking-slab', e.x - ear.x, e.z - ear.z, 0, e.whole ? 1.15 : 1, e.whole ? 0.7 : 1); break;
        case 'ratSlams': this.impact('ratking-slam', e.x - ear.x, e.z - ear.z, 0); break;
        case 'currentRuns': this.impact('ratking-current', e.x - ear.x, e.z - ear.z, 0); this.impact('zap', e.x - ear.x, e.z - ear.z, 0, 0.8); break;
        case 'ratDied': this.impact('ratking-snarl', e.x - ear.x, e.z - ear.z, 0, 0.85, 1.3); break;
        case 'ratBeat': this.impact(({ spins: 'ratking-grips', pulls: 'ratking-pulled', drains: 'ratking-drain', sinks: 'ratking-sinks', gone: 'ratking-gone' } as const)[e.beat], e.x - ear.x, e.z - ear.z, 0); break;
        case 'ladderDrops': this.impact('ratking-ladder', e.x - ear.x, e.z - ear.z, 0); break;
        case 'playerLeaps': this.impact('player-leap', 0, 0, 0); this.impact('player-lands', 0, 0, ear.roll?.leap?.seconds ?? 0.5); break;
        case 'playerClimbs': this.impact('player-climb', 0, 0, 0); break;
        case 'pumperBeat': this.impact(`pumper-${e.beat}`, e.x - ear.x, e.z - ear.z, 0); break;
        case 'anchorScene': {
          const kind = ({ stops: 'anchor-stops', leaps: 'anchor-swish', glass: 'anchor-glass', lands: 'anchor-land', cables: 'anchor-cables', jaw: 'anchor-jaw', scream: 'anchor-scream' } as Partial<Record<typeof e.beat, Impact>>)[e.beat];
          if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0);
          break;
        }
        case 'bell': this.impact('city-bell', e.x - ear.x, e.z - ear.z, 0); break;
        case 'bikeCrash': case 'bikeTips': this.impact('city-bike-crash', e.x - ear.x, e.z - ear.z, e.type === 'bikeTips' ? 0.3 : 0); break;
        case 'bikeSkid': this.impact('city-skid', e.x - ear.x, e.z - ear.z, 0); break;
        case 'playerFelled': this.impact('city-ram', 0, 0, 0); this.impact('fall', 0, 0, 0.32); break;
        case 'shieldHit': this.impact('city-shield', e.x - ear.x, e.z - ear.z, 0); break;
        case 'hugs': this.impact('city-hug', 0, 0, 0); break;
        case 'jumperFalls': this.impact('city-falls', e.x - ear.x, e.z - ear.z, 0); break;
        case 'jumperLands': this.impact('city-lands', e.x - ear.x, e.z - ear.z, 0); break;
        case 'cartHit': this.impact('metal', e.x - ear.x, e.z - ear.z, 0); break;
        case 'cartBlows': this.impact('city-blast', e.x - ear.x, e.z - ear.z, 0); break;
        // ---- the amusement park
        case 'strongThrows': this.impact('park-bar-throw', e.x - ear.x, e.z - ear.z, 0); break;
        case 'barbellLands': this.impact('park-bar-lands', e.x - ear.x, e.z - ear.z, 0); break;
        case 'barbellTaken': this.impact('park-bar-taken', e.x - ear.x, e.z - ear.z, 0); break;
        case 'strongSlams': this.impact('park-slam', e.x - ear.x, e.z - ear.z, 0); break;
        case 'clownCar': if (e.beat !== 'blows') this.impact(({ horn: 'park-horn', stops: 'park-car-stops', out: 'park-clown-out' } as const)[e.beat], e.x - ear.x, e.z - ear.z, 0); break;
        case 'stomps': this.impact('park-stilt', e.x - ear.x, e.z - ear.z, 0); break;
        case 'topples': this.impact('park-topples', e.x - ear.x, e.z - ear.z, 0); break;
        case 'toppled': this.impact('park-toppled', e.x - ear.x, e.z - ear.z, 0); break;
        case 'knivesThrown': this.impact('park-knives', e.x - ear.x, e.z - ear.z, 0); break;
        case 'knifeSticks': this.impact('park-knife-sticks', e.x - ear.x, e.z - ear.z, 0); break;
        case 'balloonGoes': this.impact('park-balloon', e.x - ear.x, e.z - ear.z, 0); break;
        case 'balloonPops': this.impact('park-balloon-pop', e.x - ear.x, e.z - ear.z, 0); break;
        case 'unfolds': this.impact('park-unfolds', e.x - ear.x, e.z - ear.z, 0); break;
        // From the loudspeakers, which stand everywhere.
        case 'parkSays': this.impact('ride-chime', 0, -7, 0); this.impact(`voice-${e.line}`, 0, -7, 0.9); break;
        case 'lampsOn': this.impact('ride-lamps', e.x - ear.x, e.z - ear.z, 0, 1 - e.row * 0.03); break;
        case 'rideStarts': this.impact(e.ride === 'striker' ? 'ride-bell' : 'ride-lever', e.x - ear.x, e.z - ear.z, e.ride === 'striker' ? 0.28 : 0); if (e.ride === 'bumpers') this.impact('zap', e.x - ear.x, e.z - ear.z, 0.1); break;
        case 'targetFalls': this.impact('ride-target', e.x - ear.x, e.z - ear.z, 0); break;
        case 'galleryOpens': this.impact('ride-chime', e.x - ear.x, e.z - ear.z, 0, 1.4, 0.7); break;
        case 'galleryShuts': this.impact('ride-lever', e.x - ear.x, e.z - ear.z, 0, 0.8, 0.6); break;
        case 'prize': this.impact('ride-prize', e.x - ear.x, e.z - ear.z, 0.2); break;
        case 'trainComes': this.impact('ride-train', e.x - ear.x, e.z - ear.z, 1.2); break;
        // ---- the zoo
        case 'trainWhistles': this.impact('zoo-whistle', e.x - ear.x, e.z - ear.z, 0); break;
        case 'penOpens': this.impact('zoo-gate', e.x - ear.x, e.z - ear.z, 0); this.impact('zap', e.x - ear.x, e.z - ear.z, 0, 0.8); break;
        case 'fenceZaps': this.impact('zap', e.x - ear.x, e.z - ear.z, 0, 1.6, 0.85); break;
        case 'fenceDies': this.impact('arcing', e.x - ear.x, e.z - ear.z, 0, 1.3, 0.6); break;
        case 'surge': this.impact('electrocute', e.x - ear.x, e.z - ear.z, 0, 2.2, 0.6); this.impact('zap', e.x - ear.x, e.z - ear.z, 0, 2.4, 0.5); this.impact('explosion', e.x - ear.x, e.z - ear.z, 0.05, 0.4, 1.5); break;
        case 'wallBreaks': this.impact('ride-wheel-crush', e.x - ear.x, e.z - ear.z, 0, 1.2, 0.8); this.impact('brick', e.x - ear.x, e.z - ear.z, 0.1, 2.4, 0.6); break;
        case 'denBursts': this.impact('ride-wheel-breaks', e.x - ear.x, e.z - ear.z, 0, 0.9, 1.2); this.impact('zoo-gate', e.x - ear.x, e.z - ear.z, 0.1, 1.2, 0.7); break;
        case 'lionStalks': this.impact('zoo-rustle', e.x - ear.x, e.z - ear.z, 0, 2.2, 0.85); break;
        case 'chimpThrows': this.impact('zoo-chimp-throws', e.x - ear.x, e.z - ear.z, 0); this.impact('swing', e.x - ear.x, e.z - ear.z, 0, 1.4); break;
        case 'trainHits': this.impact('ride-hit', 0, 0, 0); this.impact('flesh', 0, 0, 0); break;
        case 'wheelBreaks': this.impact('ride-wheel-breaks', (e.x - ear.x) * 0.4, e.z - ear.z, 0); break;
        case 'wheelCrushes': this.impact('ride-wheel-crush', e.x - ear.x, e.z - ear.z, 0); break;
        case 'wheelHits': this.impact('ride-hit', 0, 0, 0, 0.8); break;
        case 'loadFalls': this.impact('docks-hook', e.x - ear.x, e.z - ear.z, 0); break;
        case 'loadLands': this.impact('docks-load', e.x - ear.x, e.z - ear.z, 0); if (e.gate) this.impact('docks-doors', e.x - ear.x, e.z - ear.z, 0.12, 0.85); break;
        case 'bangs': this.impact('docks-bang', e.x - ear.x, e.z - ear.z, 0, 1, e.hard ? 1.3 : 0.8); break;
        case 'doorsBurst': this.impact('docks-doors', e.x - ear.x, e.z - ear.z, 0); break;
        case 'climbsOut': if (e.kind === 'crab') this.impact('crab-click', e.x - ear.x, e.z - ear.z, 0); else this.impact('drowned-rise', e.x - ear.x, e.z - ear.z, 0); break;
        case 'cleaverThrown': this.impact('cleaver-throw', e.x - ear.x, e.z - ear.z, 0); break;
        case 'voyage':
          if (e.phase === 'castoff') { this.impact('docks-horn', e.x - ear.x - 6, e.z - ear.z, 0.5); this.impact('docks-creak', e.x - ear.x, e.z - ear.z, 0.2, 1, 1.8); }
          if (e.phase === 'approach') this.impact('docks-horn', e.x - ear.x - 6, e.z - ear.z, 0, 1.12, 1.2);
          break;
        case 'crateSlams': if (e.hard > 0.15) this.impact('docks-crate', e.x - ear.x, e.z - ear.z, 0, 1.1 - e.hard * 0.2, 0.35 + e.hard * 0.7); break;
        case 'overboard': this.hush(e.id); this.impact('docks-splash', e.x - ear.x, e.z - ear.z, 0.35); break;
        case 'netReady': this.impact('docks-ready', e.x - ear.x, e.z - ear.z, 0); break;
        case 'netSwings': this.impact('docks-net', e.x - ear.x, e.z - ear.z, 0); break;
        // It blows before it comes, on the side that it comes from.
        case 'orcaComes': this.impact('docks-orca-blow', e.x - ear.x, e.z - ear.z + e.side * 3, 0, 1, 1.6); break;
        case 'orcaBumps': this.impact('docks-orca-bump', e.x - ear.x, e.z - ear.z, 0); break;
        case 'orcaBeaches': this.impact('docks-orca-beach', e.x - ear.x, e.z - ear.z, 0); break;
        case 'orcaBites': this.impact('docks-orca-bite', e.x - ear.x, e.z - ear.z, 0); break;
        case 'orcaEats': this.hush(e.id); this.impact('gore', e.x - ear.x, e.z - ear.z, 0, 0.7, 1.8); this.impact('gush', e.x - ear.x, e.z - ear.z, 0.05); break;
        case 'orcaHurt': this.impact('docks-orca-hurt', e.x - ear.x, e.z - ear.z, 0); break;
        case 'orcaSlides': this.impact('docks-orca-slide', e.x - ear.x, e.z - ear.z, 0); break;
        case 'fenceBursts': this.impact('ride-wheel-crush', e.x - ear.x, e.z - ear.z, 0, 0.8, 1.3); break;
        case 'wheelFalls': this.impact('ride-wheel-falls', e.x - ear.x, e.z - ear.z, 0); break;
        case 'startles': this.impact('ride-figure', e.x - ear.x, e.z - ear.z, 0); break;
        case 'mirrorLags': this.impact('ride-late', e.x - ear.x, e.z - ear.z, 0); break;
        case 'doubleSteps': this.impact('ride-mirror', e.x - ear.x, e.z - ear.z, 0); break;
        case 'rinkShuts': this.impact('zoo-gate', 0, 0, 0); break;
        case 'bearScene': {
          const x = e.x - ear.x, z = e.z - ear.z;
          if (e.beat === 'stalks') this.impact('zoo-lion-growl', x, z, 0.3, 0.9);
          if (e.beat === 'roars') this.impact('zoo-lion-roar', x, z, 0);
          if (e.beat === 'leaps') this.impact('zoo-lion-spring', x, z, 0);
          if (e.beat === 'paw') { this.impact('bear-burst', x, z, 0); this.impact('zoo-lion-hurt', x, z, 0.12); }
          if (e.beat === 'slams') { this.impact('bear-slam', x, z, 0); this.impact('zoo-lion-hurt', x, z, 0.1, 0.85); }
          if (e.beat === 'bites') { this.impact('bear-growl', x, z, 0, 0.85); this.impact('zoo-maul', x, z, 0.05); }
          if (e.beat === 'under') this.impact('bear-dive', x, z, 0);
          if (e.beat === 'quiet') this.impact('ice-groan', x, z, 1.2, 0.8, 0.6);
          if (e.beat === 'cracks') { this.impact('ice-crack', x * 0.6, z * 0.6, 0); this.impact('ice-crack', x * 0.3, z * 0.3, 0.7, 0.9); this.impact('ice-groan', 0, 0, 1.2); }
          break;
        }
        case 'captainScene': {
          const kind = ({ rams: 'boat-rams', lunges: 'orca-lunges', anchor: 'orca-killed', tight: 'captain-chain', hand: 'captain-slam', stands: 'captain-lands', frees: 'captain-hook', shuts: 'fuel-burns', roars: 'captain-roar' } as Partial<Record<typeof e.beat, Impact>>)[e.beat];
          if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0);
          if (e.beat === 'still') this.impact('deck-creaks', e.x - ear.x, e.z - ear.z, 0.2, 0.8, 0.6);
          if (e.beat === 'hand') this.impact('captain-breath', e.x - ear.x, e.z - ear.z, 0.5, 0.9, 1.4);
          break;
        }
        case 'captainStep': this.impact('captain-steps', e.x - ear.x, e.z - ear.z, 0, 1, 0.4 + e.force * 0.6); break;
        case 'captainWindup': for (const kind of CAPTAIN_WINDUPS[e.act] ?? []) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break;
        case 'captainHit': { const kind = CAPTAIN_HITS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'flukeSlams': this.impact('captain-slam', e.x - ear.x, e.z - ear.z, 0); break;
        case 'chainHooks': this.impact('captain-hook', e.x - ear.x, e.z - ear.z, 0); break;
        case 'crateFalls': case 'crateFlies': this.impact('crate-pulled', e.x - ear.x, e.z - ear.z, 0); break;
        case 'crateLands': this.impact('crate-lands', e.x - ear.x, e.z - ear.z, 0, e.thrown ? 0.94 : 1); break;
        case 'crateSinks': this.impact('crate-sinks', e.x - ear.x, e.z - ear.z, 0); break;
        case 'boatLies': this.impact('boat-lies', e.x - ear.x, e.z - ear.z, 0); break;
        case 'fuelBurns': this.impact('fuel-burns', e.x - ear.x, e.z - ear.z, 0); break;
        case 'captainCrashes': this.impact('captain-crash', e.x - ear.x, e.z - ear.z, 0); break;
        case 'captainStunned': this.impact('captain-grunt', e.x - ear.x, e.z - ear.z, 0.3, 0.8, 1.4); break;
        case 'captainDives': this.impact('captain-dives', e.x - ear.x, e.z - ear.z, 0); break;
        case 'captainLeaps': this.impact('captain-leaps', e.x - ear.x, e.z - ear.z, 0); this.impact('captain-roar', e.x - ear.x, e.z - ear.z, 0.1, 1.05); break;
        case 'captainLands': this.impact('captain-lands', e.x - ear.x, e.z - ear.z, 0); break;
        case 'deckShakes': this.impact('deck-shakes', e.x - ear.x, e.z - ear.z, 0); break;
        case 'anchorPunches': this.impact('deck-punched', e.x - ear.x, e.z - ear.z, 0); break;
        case 'deckCreaks': this.impact('deck-creaks', e.x - ear.x, e.z - ear.z, 0); break;
        case 'deckTears': this.impact('deck-tears', e.x - ear.x, e.z - ear.z, 0); break;
        case 'deckBreaks': this.impact('deck-breaks', e.x - ear.x, e.z - ear.z, 0); break;
        case 'hornBlows': this.impact('captain-horn', e.x - ear.x, e.z - ear.z, 0, e.first ? 1 : 1.04); this.impact('captain-horn-far', 0, -9, 1.6); if (e.first) this.impact('lamps-burst', 6, -4, 0.45); break;
        case 'netsTear': this.impact('nets-tear', e.x - ear.x, e.z - ear.z, 0); this.impact('captain-roar', e.x - ear.x, e.z - ear.z, 0.5, 1.1); break;
        case 'shellBreaks': this.impact('shell-breaks', e.x - ear.x, e.z - ear.z, 0); break;
        case 'captainDied': this.impact('captain-dying', e.x - ear.x, e.z - ear.z, 0); break;
        case 'captainBeat': {
          const kind = ({ tips: 'deck-tears', first: 'orca-lunges', third: 'orca-lunges', quiet: 'orca-breath', groans: 'crane-groans' } as Partial<Record<typeof e.beat, Impact>>)[e.beat];
          if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0, 1, 0.8);
          // The recording has the arm give way 1.3 seconds before it comes down.
          if (e.beat === 'falls') this.impact('crane-falls', e.x - ear.x, e.z - ear.z, 0);
          break;
        }
        case 'bearStep': this.impact('bear-steps', e.x - ear.x, e.z - ear.z, 0, 1, 0.4 + e.force * 0.6); break;
        case 'bearWindup': { const kind = BEAR_WINDUPS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'bearHit': { const kind = BEAR_HITS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'bearRoar': this.impact('bear-roar', e.x - ear.x, e.z - ear.z, 0, e.why === 'rage' ? 0.9 : 1, e.why === 'rage' ? 1.2 : 1); break;
        case 'bearDives': this.impact('bear-dive', e.x - ear.x, e.z - ear.z, 0); break;
        case 'iceBulges': this.impact('ice-groan', e.x - ear.x, e.z - ear.z, 0); break;
        case 'bearBursts': this.impact('bear-burst', e.x - ear.x, e.z - ear.z, 0); break;
        case 'bearLands': case 'iceRing': this.impact(e.type === 'iceRing' ? 'ice-crack' : 'bear-slam', e.x - ear.x, e.z - ear.z, 0); break;
        case 'bearCrashes': this.impact('bear-crash', e.x - ear.x, e.z - ear.z, 0); if (e.what === 'wall') this.impact('ice-crack', e.x - ear.x, e.z - ear.z, 0.1); break;
        case 'bearStunned': this.impact('bear-hurt', e.x - ear.x, e.z - ear.z, 0.35, 0.85, 1.6); break;
        case 'lionLands': this.impact('flesh', e.x - ear.x, e.z - ear.z, 0, 0.6, 1.5); if (e.radius) this.impact('ice-crack', e.x - ear.x, e.z - ear.z, 0); break;
        case 'bergBreaks': this.impact('ice-berg', e.x - ear.x, e.z - ear.z, 0); break;
        case 'trestleCracks': this.impact('bridge-crack', e.x - ear.x, e.z - ear.z, 0); break;
        case 'plateBreaks': this.impact('ice-plate', e.x - ear.x, e.z - ear.z, 0); this.impact('bear-hurt', e.x - ear.x, e.z - ear.z, 0.1); break;
        case 'floeCracks': this.impact('ice-crack', e.x - ear.x, e.z - ear.z, 0); break;
        case 'floeBreaks': this.impact('ice-slab', e.x - ear.x, e.z - ear.z, 0); break;
        case 'crashBeat': {
          const kind = ({ gives: 'bridge-falls', whistle: 'train-whistle', comes: 'train-comes', meets: 'train-crash', cracks: 'ice-groan', breaks: 'ice-slab' } as Partial<Record<typeof e.beat, Impact>>)[e.beat];
          if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0);
          if (e.beat === 'meets' && e.caught) this.impact('bear-roar', e.x - ear.x, e.z - ear.z, 0.15, 1.15);
          break;
        }
        case 'bearDied': this.impact('bear-dying', e.x - ear.x, e.z - ear.z, 0); break;
        case 'bearBeat':
          if (e.beat === 'falls') this.impact('glass-crack', e.x - ear.x, e.z - ear.z, 0.72);
          if (e.beat === 'still') { this.impact('glass-crack', e.x - ear.x, e.z - ear.z, 0.5, 0.9); this.impact('ice-groan', e.x - ear.x, e.z - ear.z, 0.9); this.impact('glass-crack', e.x - ear.x, e.z - ear.z, 1.5, 1.1); }
          if (e.beat === 'bursts') this.impact('glass-flood', 0, -3, 0);
          break;
        case 'ringShuts': this.impact('ring-box-door', 0, 0, 0, 0.7); break;
        case 'ringScene': {
          const kind = ({ spot: 'ring-spot', hat: 'ring-hat-catch', whispers: 'ring-opening', speaks: 'ring-speech', lights: 'ring-lights' } as Partial<Record<typeof e.beat, Impact>>)[e.beat];
          if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0);
          break;
        }
        case 'ringStep': this.impact(e.limps ? 'ring-limp' : 'ring-steps', e.x - ear.x, e.z - ear.z, 0, 1, 0.5 + e.force * 0.6); break;
        case 'ringWindup': { const kind = RING_WINDUPS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'ringHits': { const kind = RING_HITS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'whipCracks': this.impact('ring-whip-crack', e.x - ear.x, e.z - ear.z, 0); break;
        case 'hoopBounces': case 'hoopOut': this.impact('metal', e.x - ear.x, e.z - ear.z, 0, 0.8); break;
        case 'hatCaught': this.impact('ring-hat-catch', e.x - ear.x, e.z - ear.z, 0); break;
        case 'cannonFires': this.impact('ring-cannon', e.x - ear.x, e.z - ear.z, 0); break;
        case 'cannonBackfires': this.impact('ring-backfire', e.x - ear.x, e.z - ear.z, 0); break;
        case 'ringLands': this.impact('ring-land', e.x - ear.x, e.z - ear.z, 0); break;
        case 'boxesSwap': this.impact('ring-box-shuffle', e.x - ear.x, e.z - ear.z, 0); break;
        case 'boxFound': case 'boxOpens': this.impact('ring-box-door', e.x - ear.x, e.z - ear.z, 0); break;
        case 'boxBursts': case 'rocketBursts': this.impact('ring-firework', e.x - ear.x, e.z - ear.z, 0); break;
        case 'rocketFlies': this.impact('ring-rocket', e.x - ear.x, e.z - ear.z, 0); break;
        case 'elephantComes': this.impact('ring-trumpet', e.x - ear.x, e.z - ear.z, 0); break;
        case 'elephantStep': this.impact('ring-elephant-steps', e.x - ear.x, e.z - ear.z, 0, 1, 0.5 + e.force * 0.6); break;
        case 'elephantWindup': { const kind = ELEPHANT_WINDUPS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'elephantHits': { const kind = ELEPHANT_HITS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'elephantFalls': this.impact('ring-trumpet', e.x - ear.x, e.z - ear.z, 0, 0.8); break;
        case 'elephantDown': this.impact('ring-elephant-fall', e.x - ear.x, e.z - ear.z, 0); break;
        case 'poleCracks': this.impact('ring-pole-crack', e.x - ear.x, e.z - ear.z, 0); break;
        case 'canvasLands': this.impact('ring-canvas-fall', e.x - ear.x, e.z - ear.z, 0); break;
        case 'crowd': this.impact(`crowd-${e.mood}`, 0, -6, 0); break;
        case 'ringDied': this.impact('ring-dying', e.x - ear.x, e.z - ear.z, 0); break;
        case 'plazaShuts': case 'plazaOpens': this.impact('anchor-gate', 0, 0, 0); break;
        case 'anchorStep': this.impact('anchor-steps', e.x - ear.x, e.z - ear.z, 0, 1.05 - e.force * 0.1, 0.5 + e.force * 0.6); break;
        case 'anchorWindup': { const kind = ANCHOR_WINDUPS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'anchorHits': { const kind = ANCHOR_HITS[e.act]; if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0); break; }
        case 'anchorSlams': this.impact(e.act === 'drop' ? 'anchor-land' : 'anchor-slam', e.x - ear.x, e.z - ear.z, 0); break;
        case 'deskLands': this.impact('anchor-desk-land', e.x - ear.x, e.z - ear.z, 0); break;
        case 'deskBreaks': this.impact('anchor-desk-smash', e.x - ear.x, e.z - ear.z, 0); break;
        case 'vanHits': case 'vanStops': this.impact('anchor-van-hit', e.x - ear.x, e.z - ear.z, 0); break;
        case 'weatherHits': if (e.kind === 'lightning') for (const s of e.spots.slice(0, 3)) this.impact('anchor-thunder', s.x - ear.x, s.z - ear.z, Math.random() * 0.1); break;
        case 'gearBreaks': this.impact(e.gear === 'tower' ? 'anchor-tower-creak' : e.gear === 'camera' ? 'anchor-camera-pop' : 'anchor-light-pop', e.x - ear.x, e.z - ear.z, 0); break;
        case 'cameraOn': this.impact('anchor-camera-on', e.x - ear.x, e.z - ear.z, 0); break;
        case 'towerLands': this.impact('anchor-tower-fall', e.x - ear.x, e.z - ear.z, 0); break;
        case 'adStarts': this.impact('anchor-jingle', 0, 0, 0); break;
        case 'lightsOut': this.impact('anchor-power-down', 0, 0, 0); break;
        case 'wireShocks': this.impact('anchor-shock', e.x - ear.x, e.z - ear.z, 0); break;
        case 'anchorBeat': {
          const kind = ({ tie: 'anchor-tie', speaks: 'anchor-signoff', bursts: 'anchor-burst', falls: 'anchor-swish', down: 'anchor-fall' } as Partial<Record<typeof e.beat, Impact>>)[e.beat];
          if (kind) this.impact(kind, e.x - ear.x, e.z - ear.z, 0);
          break;
        }
        case 'playerJumps': this.impact('sewer-jump', 0, 0, 0); break;
        case 'bowled': this.impact('flesh', e.x - ear.x, e.z - ear.z, 0, 0.75); this.impact('fall', e.x - ear.x, e.z - ear.z, FALL, 1.05); break;
        case 'shove': this.impact('shove', 0, 0, 0); break;
        case 'playerHurt':
          if (e.slow) { if (e.slow === 'fire' || e.slow === 'acid') this.impact('scorch', 0, 0, 0); break; }
          this.impact('flesh', 0, 0, 0, 0.85); this.impact('gore', 0, 0, 0.02, 1.15); break;
      }
    }
    // The pin comes out as the arm goes back.
    if (ear.aiming && !this.aiming && ear.throwable !== 'molotov') this.impact('pin', 0, 0, 0);
    this.aiming = !!ear.aiming;
    if ((this.crackle -= dt) <= 0) {
      const fires = world.patches.filter(burns);
      if (fires.length) this.crackle = 1.1;
      // The two nearest are enough to hear.
      for (const f of fires.sort((a, b) => Math.hypot(a.x - ear.x, a.z - ear.z) - Math.hypot(b.x - ear.x, b.z - ear.z)).slice(0, 2)) this.impact('crackle', f.x - ear.x, f.z - ear.z, 0);
    }
    if ((this.arcing -= dt) <= 0) {
      const near = world.objects.filter(live).sort((a, b) => Math.hypot(a.x - ear.x, a.z - ear.z) - Math.hypot(b.x - ear.x, b.z - ear.z))[0];
      if (near) { this.arcing = 1.05; this.impact('arcing', near.x - ear.x, near.z - ear.z, 0); }
    }
    if ((this.hoofs -= dt) <= 0) {
      this.hoofs = STRIDE;
      for (const z of world.zombies.filter((o) => o.state === 'charge' && o.kind !== 'penguin' && o.kind !== 'cackler').slice(0, 3)) this.impact(z.kind === 'rhino' ? 'zoo-rhino-steps' : 'hoofs', z.x - ear.x, z.z - ear.z, Math.random() * 0.05);
    }
    if ((this.wading -= dt) <= 0) {
      this.wading = 0.5;
      const near = world.zombies.find((o) => (o.kind === 'gator' || o.kind === 'deer') && !o.under && o.state !== 'idle' && Math.hypot(o.x - ear.x, o.z - ear.z) < 14 && world.wet(o.x, o.z) > 0.3);
      if (near) this.impact('wade', near.x - ear.x, near.z - ear.z, 0);
    }
    this.crumbs -= dt;
    this.goOn(world, dt);
    const pace = dt > 0 ? Math.hypot(ear.x - this.last.x, ear.z - this.last.z) / dt : 0;
    this.last = { x: ear.x, z: ear.z };
    if ((this.stride -= dt) <= 0 && pace > WADES.least && !ear.roll && !ear.climb) {
      const depth = world.depthAt(ear.x, ear.z);
      if (depth > 0.2) { this.stride = WADES.every * (1 + depth * 0.5); this.impact('player-wade', 0, 0, 0, 1.1 - depth * 0.3, 0.6 + depth); }
    }
    this.cackle(world, dt);
    // She giggles between two swoops, and is quiet before the first.
    const cry = this.horde.step(dt, world.zombies.filter((z) => z.kind !== 'cackler' || (z.state !== 'idle' && z.wait > 0)), ear), z = cry && find(cry.id);
    if (cry && z) this.voice(z.id, z.kind, cry.voice, z.x - ear.x, z.z - ear.z);
  }

  /** The nearest woman who still waits laughs, again and again. It is heard from farther away than any other voice, and louder with every step toward her. */
  private cackle(world: World, dt: number): void {
    const { ear } = this, far = (z: { x: number; z: number }) => Math.hypot(z.x - ear.x, z.z - ear.z);
    if ((this.cackles -= dt) > 0) return;
    const z = world.zombies.filter((o) => o.kind === 'cackler' && o.state === 'idle' && far(o) < CACKLE.far).sort((a, b) => far(a) - far(b))[0];
    if (!z) return;
    // A voice that fades like all others would be gone before anyone wonders where it comes from.
    const playing = this.play('cackler-laugh', CACKLE.loud * Math.sqrt(1 + (far(z) / 7) ** 2), 0.97 + Math.random() * 0.06, z.x - ear.x, z.z - ear.z, 0);
    if (!playing) return;
    this.voices.set(z.id, playing);
    playing.source.addEventListener('ended', () => { if (this.voices.get(z.id) === playing) this.voices.delete(z.id); });
    this.cackles = playing.length + CACKLE.least + Math.random() * CACKLE.more;
  }

  /** What goes on for as long as it does: rolling, rattling through the walls, swimming, dragging the player in. */
  private cackles = 1;
  private goOn(world: World, dt: number): void {
    const king = world.ratking, going = new Set<string>();
    const keep = (key: string, kind: Impact, at: { x: number; z: number }, louder = 1, speed = 1) => {
      going.add(key);
      const loop = this.loops.get(key) ?? { playing: null, left: 0 };
      this.loops.set(key, loop);
      if (loop.playing) loop.playing.at = { x: at.x, z: at.z };
      if ((loop.left -= dt) > 0) return;
      loop.playing = this.play(kind, IMPACT_GAIN[kind] * louder, speed, at.x - this.ear.x, at.z - this.ear.z, 0);
      loop.left = LOOPS[kind] ?? 1;
    };
    if (king?.phase === 'fight') {
      king.bodies.forEach((b, i) => {
        const small = b.form === 'mass';
        if (b.act === 'roll' && b.phase === 'hit') keep(`roll${i}`, 'ratking-roll', b, small ? 0.7 : 1, small ? 1.2 : 1);
        // Inside the wall, and over the ceiling.
        if ((b.act === 'pipe' || b.act === 'drop') && b.phase === 'hit') keep(`walls${i}`, 'ratking-walls', b);
        if (b.act === 'dive') keep(`swim${i}`, 'ratking-swim', b);
      });
      if (king.holder) keep('reel', 'ratking-reel', king.holder);
    }
    // The two carts nearest to the player rattle along, and gas roars out of the tanks that were hit.
    const carts = world.zombies.filter((z) => z.cart !== undefined && z.health > 0).map((z) => ({ z, far: Math.hypot(z.x - this.ear.x, z.z - this.ear.z) })).filter((c) => c.far < 22).sort((a, b) => a.far - b.far).slice(0, 2);
    for (const { z } of carts) {
      if (z.cart! < 1) keep(`jet${z.id}`, 'city-jet', z, 0.6 + (1 - z.cart!) * 0.5, 0.95 + (1 - z.cart!) * 0.25);
      if (z.state === 'charge' || z.state === 'chase') keep(`cart${z.id}`, 'city-cart', z, z.state === 'charge' ? 1.8 : 1, z.state === 'charge' ? 1.25 : 1);
    }
    const { anchor, ringmaster: ring } = world;
    const { fair, zoo } = world;
    if (zoo) {
      const { x, z } = this.ear, wheels = trackAt(zoo.train.at - TRAIN.long / 3), far = Math.hypot(wheels.x - x, wheels.z - z);
      if (far < 40 && !zoo.train.held) keep('train', 'zoo-train', wheels, 1, 1);
      const live = zoo.fences.filter((o) => !o.dead).map((o) => ({ x: o.x0, z: clamp(z, o.z0, o.z1) })).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (live && Math.hypot(live.x - x, live.z - z) < 12) keep('hum', 'zoo-hum', live);
      CROSSINGS.forEach((c, i) => { const at = { x: c.x, z: clamp(z, c.z0, c.z1) }; if (zoo.warns[i] && Math.hypot(at.x - x, at.z - z) < 24) keep(`bell${i}`, 'ride-crossing', at); });
      // Whoever moves in the high grass is heard, the player and the nearest of the others.
      if (inGrass(x, z) && Math.hypot(world.player.vx, world.player.vz) > 0.8) keep('grass', 'zoo-rustle', this.ear, 0.7);
      const other = world.zombies.filter((o) => o.state !== 'idle' && Math.hypot(o.x - x, o.z - z) < 11 && inGrass(o.x, o.z)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (other) keep('brush', 'zoo-rustle', other, 1.3, 0.92);
    }
    const { voyage: boat } = world;
    if (world.docks) {
      for (const [id, o] of this.blades) if (!world.flying.some((f) => f.id === id)) { this.blades.delete(id); this.impact('cleaver-lands', o.x - this.ear.x, o.z - this.ear.z, 0); }
      for (const o of world.flying) if (o.kind === 'cleaver') this.blades.set(o.id, { x: o.x, z: o.z });
    }
    // On the pier the river is under the boards.
    if (world.captain) keep('lap', 'docks-lap', { x: this.ear.x + 1, z: this.ear.z + 3 }, 0.75);
    if (boat && !world.captain) {
      const { x, z } = this.ear, far = Math.hypot(boat.x - x, boat.z - z), under = boat.phase !== 'moored';
      // The engine sits under the wheelhouse, and the water runs along whichever side is nearer.
      if (far < 34) keep('engine', 'docks-engine', { x: boat.x - 6, z: boat.z }, under ? 1 : 0.55, under ? 0.8 + boat.speed * 0.05 : 0.72);
      if (under && far < 30) keep('wake', 'docks-wake', { x: x + 2, z: boat.z + (z > boat.z ? 4 : -4) }, 0.4 + boat.speed * 0.1);
      if (boat.winch.swing !== null) keep('winch', 'docks-winch', { x: boat.x - 3, z: boat.z });
      if (!under) { const edge = Math.min(...RIVER.map((o) => Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.z0 - z, 0, z - o.z1)))); if (edge < 14) keep('lap', 'docks-lap', { x: x + 1, z: z + 3 }, 1 - edge / 14); }
      if (under && (this.creaks -= dt * (1 + Math.abs(boat.roll) * 12)) <= 0) { this.creaks = 4 + Math.random() * 5; this.impact('docks-creak', boat.x - x + Math.random() * 10 - 6, boat.z - z, 0); }
    }
    if (fair) {
      const near = (o: { x: number; z: number }, far: number) => Math.hypot(o.x - this.ear.x, o.z - this.ear.z) < far;
      const about = world.zombies.filter((z) => (z.kind === 'stilts' || z.kind === 'clown') && z.state === 'chase' && near(z, 20)), clowns = about.filter((z) => z.kind === 'clown');
      for (const z of about) if (z.kind === 'stilts' && !z.crawls) keep(`stilts${z.id}`, 'park-stilt', z, 0.35);
      // One clown after the other laughs, never all of them at once.
      if ((this.giggle -= dt) <= 0 && clowns.length) { const z = clowns[Math.floor(Math.random() * clowns.length)]; this.giggle = 0.7 + Math.random() * 2.4; this.impact('park-clown', z.x - this.ear.x, z.z - this.ear.z, 0); }
      if (near(CAROUSEL, 34) && !ring) keep('carousel', 'carousel', CAROUSEL);
      if (fair.swing.left > 0) keep('swing', 'ride-swing', SWINGS, 0.4 + fair.swing.speed * 0.6, 0.75 + fair.swing.speed * 0.25);
      if (fair.bumpers.left > 0) keep('bumpers', 'ride-bumpers', { x: 71, z: -132 });
      COASTER.crossings.forEach((x, i) => { const at = { x, z: this.ear.z }; if (fair.warns[i] && near(at, 22) && this.ear.z < -98 && this.ear.z > -142) keep(`crossing${i}`, 'ride-crossing', at); });
      if (fair.wheel.state === 'rolls') keep('wheel', 'ride-wheel-rolls', { x: fair.wheel.x, z: WHEEL.z }, 1, 0.8 + fair.wheel.speed * 0.03);
    }
    if (ring && ring.hush < 0.9) keep('crowd', 'crowd-murmur', { x: this.ear.x, z: this.ear.z - 6 }, 1 - ring.hush);
    if (ring?.alive) {
      ring.hoops.slice(0, 2).forEach((h, i) => keep(`hoop${i}`, 'ring-hoop-roll', h));
      if (ring.hat.state !== 'worn') keep('saw', 'ring-hat-saw', ring.hat);
      if (ring.fuse >= 0) keep('fuse', 'ring-fuse', ring.cannonAt, 1, 0.9 + (1 - ring.fuse) * 0.3);
      if (ring.elephant?.act === 'charge' && ring.elephant.actPhase === 'hit') keep('charge', 'ring-elephant-charge', ring.elephant);
      if (ring.elephant?.act === 'spray' && ring.elephant.actPhase === 'hit') keep('trunk', 'ring-trunk', ring.elephant);
      const fire = [...ring.canvases].sort((a, b) => Math.hypot(a.x - this.ear.x, a.z - this.ear.z) - Math.hypot(b.x - this.ear.x, b.z - this.ear.z))[0];
      if (fire) keep('canvas', 'ring-canvas-burn', fire);
    }
    if (anchor?.alive) {
      const w = anchor.weather;
      if (anchor.scene >= 0 && anchor.scene < 2) keep('mumble', 'anchor-mumble', anchor);
      if (anchor.act === 'swing' && anchor.actPhase !== 'recover') keep('whirl', 'anchor-whirl', anchor, anchor.actPhase === 'hit' ? 1 : 0.6, anchor.actPhase === 'hit' ? 1.1 : 0.85);
      for (const [i, v] of anchor.vans.entries()) if (v.slid >= 0) keep(`van${i}`, 'anchor-drag', v);
      if (w && w.kind !== 'lightning' && (anchor.strikes ?? 1) <= 0) {
        const near = w.squares.flatMap((on, i) => (on ? [anchor.square(i)] : [])).sort((a, b) => Math.hypot(a.x - this.ear.x, a.z - this.ear.z) - Math.hypot(b.x - this.ear.x, b.z - this.ear.z))[0];
        if (near) keep('weather', w.kind === 'hail' ? 'anchor-hail' : 'anchor-heat', near);
      }
      if (anchor.dark >= 1) for (const [i, wire] of anchor.wires.entries()) if (wire.live === 2) keep(`wire${i}`, 'anchor-wire', wire.tip);
    }
    // The whirlpool that takes it, and it, on its way round.
    if (king?.phase === 'dying' && king.spin > 0.05) {
      keep('whirl', 'ratking-whirl', king.den, 0.35 + king.spin * 0.65, 0.85 + king.spin * 0.25);
      if (king.winds > WHIRL.pulls + 0.4 && king.winds < WHIRL.sinks) keep('swirl', 'ratking-swirl', king.main);
    }
    for (const [key, { playing }] of this.loops) {
      if (going.has(key)) continue;
      if (playing) { const now = this.ctx.currentTime; playing.gain.gain.setTargetAtTime(0, now, 0.07); playing.source.stop(now + 0.4); }
      this.loops.delete(key);
    }
  }

  /** It growls all the while it lives, one breath after another. */
  private growl(world: World, dt: number): void {
    const { boss, hauler, attendant, pumper, ratking, anchor, ringmaster, bear, captain } = world, rats = ratking?.phase === 'fight' ? [...ratking.bodies].sort((a, b) => Math.hypot(a.x - this.ear.x, a.z - this.ear.z) - Math.hypot(b.x - this.ear.x, b.z - this.ear.z))[0] : undefined;
    const big = boss?.alive.length ? { x: boss.x + BOSS.chest, z: boss.z, kind: 'boss-rumble', lost: boss.heads.length - boss.alive.length } as const
      : hauler?.phase === 'fight' ? { x: hauler.x, z: hauler.z, kind: 'hauler-groan', lost: hauler.anger } as const
        : attendant?.alive && attendant.phase === 'fight' ? { x: attendant.x, z: attendant.z, kind: 'attendant-breath', lost: attendant.anger } as const
          : pumper?.alive && pumper.phase === 'fight' ? { x: pumper.x, z: pumper.z, kind: 'pumper-breath', lost: pumper.anger } as const
            : ratking && rats ? { x: rats.x, z: rats.z, kind: 'ratking-breath', lost: ratking.anger } as const
              : anchor?.alive && anchor.phase === 'fight' ? { x: anchor.x, z: anchor.z, kind: 'anchor-breath', lost: anchor.anger } as const
                : ringmaster?.alive && ringmaster.phase === 'fight' && !ringmaster.hidden ? { x: ringmaster.x, z: ringmaster.z, kind: 'ring-breath', lost: ringmaster.anger } as const
                  : bear?.alive && bear.phase === 'fight' && !bear.under ? { x: bear.x, z: bear.z, kind: 'bear-growl', lost: bear.anger } as const
                    : captain?.alive && captain.phase === 'fight' && !captain.zombie.under ? { x: captain.x, z: captain.z, kind: 'captain-breath', lost: captain.anger } as const : null;
    if (!big) {
      if (this.rumble) { const { gain, source } = this.rumble, now = this.ctx.currentTime; gain.gain.setTargetAtTime(0, now, 0.08); source.stop(now + 0.5); this.rumble = null; }
      this.breath = 0;
      return;
    }
    const { x, z, kind, lost } = big;
    if (this.rumble) this.rumble.at = { x, z };
    if ((this.breath -= dt) > 0) return;
    // Hurt, or down to its last heads, it breathes faster.
    const speed = (0.95 + Math.random() * 0.1) * (1 + lost * 0.04);
    this.rumble = this.play(kind, IMPACT_GAIN[kind], speed, x - this.ear.x, z - this.ear.z, 0);
    this.breath = (this.rumble?.length ?? 1) + (BREATH.least + Math.random() * BREATH.more) / (1 + lost * 0.5);
  }

  /** Keeps every sound where it belongs while the player and the zombies move. */
  private follow(find: (id: number) => { x: number; z: number } | undefined): void {
    for (const [id, voice] of this.voices) {
      const z = find(id);
      if (z) voice.at = { x: z.x, z: z.z };
    }
    for (const { at, place } of this.playing) if (at) place.move(at.x - this.ear.x, at.z - this.ear.z);
  }

  /** For a new game. */
  clear(): void {
    if (this.rumble) { this.rumble.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); this.rumble.source.stop(this.ctx.currentTime + 0.12); this.rumble = null; }
    this.breath = 0;
    for (const { playing } of this.loops.values()) if (playing) { playing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); playing.source.stop(this.ctx.currentTime + 0.12); }
    this.loops.clear();
    for (const id of [...this.voices.keys()]) this.hush(id);
    this.horde.clear();
  }

  private hits(shot: Extract<GameEvent, { type: 'shot' }>, ear: { x: number; z: number }): void {
    const now = this.ctx.currentTime;
    let count = 0;
    for (const ray of shot.rays) {
      if (!ray.surface || count >= MAX_HITS) continue;
      const dx = shot.x + Math.sin(ray.heading) * ray.length - ear.x, dz = shot.z + Math.cos(ray.heading) * ray.length - ear.z;
      const { impact, ricochet, glass } = HITS[ray.surface], delay = ray.length / BULLET + count++ * 0.014;
      this.impact(impact, dx, dz, delay);
      if (Math.random() < ricochet && now - this.lastRicochet > 0.7) { this.lastRicochet = now; this.impact('ricochet', dx, dz, delay + 0.01); }
      if (Math.random() < glass && now - this.lastGlass > 4) { this.lastGlass = now; this.impact('glass', dx, dz, delay + 0.02); }
    }
  }

  private impact(kind: Impact, dx: number, dz: number, delay: number, speed = 1, louder = 1): void {
    // Words keep their pitch, or nobody would understand them.
    const spread = SPOKEN.test(kind) ? 0.03 : 0.16;
    this.play(kind, IMPACT_GAIN[kind] * louder, speed * (1 - spread / 2 + Math.random() * spread), dx, dz, delay);
  }

  private voice(id: number, kind: ZombieId, voice: Voice, dx: number, dz: number): void {
    const cut = this.horde.ask(id, voice);
    if (!cut) return;
    // Every zombie keeps its own pitch for life.
    const own = 0.93 + ((id * 0.618034) % 1) * 0.14;
    const playing = this.play(OWN_VOICES[kind]?.[voice] ?? voice, VOICES[voice].gain * (kind === 'colossus' ? HUGE[voice] ?? 1 : 1), PITCH[kind] * own * (0.98 + Math.random() * 0.04), dx, dz, 0);
    if (!playing) return;
    cut.forEach((other) => this.hush(other));
    this.horde.speak(id, voice, playing.length, cut);
    this.voices.set(id, playing);
    playing.source.addEventListener('ended', () => { if (this.voices.get(id) === playing) this.voices.delete(id); });
  }

  /** Fades a voice out fast, without a click. */
  private hush(id: number): void {
    const playing = this.voices.get(id), now = this.ctx.currentTime;
    if (!playing) return;
    playing.gain.gain.setTargetAtTime(0, now, 0.02);
    playing.source.stop(now + 0.12);
    this.voices.delete(id);
  }

  private play(kind: string, loudness: number, speed: number, dx: number, dz: number, delay: number): Playing | null {
    const takes = this.takes.get(kind);
    if (!takes?.length) return null;
    // Any take but the last one.
    let take = Math.floor(Math.random() * takes.length);
    if (take === this.turns.get(kind)) take = (take + 1) % takes.length;
    this.turns.set(kind, take);
    const { ctx } = this, place = new Place(ctx, this.out, this.output(), dx, dz);
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = takes[take];
    source.playbackRate.value = speed;
    gain.gain.value = loudness * (0.85 + Math.random() * 0.3);
    source.connect(gain).connect(place.input);
    source.start(ctx.currentTime + delay);
    const playing: Playing = { source, gain, length: takes[take].duration / speed, place, at: dx || dz ? { x: this.ear.x + dx, z: this.ear.z + dz } : null };
    this.playing.add(playing);
    source.addEventListener('ended', () => this.playing.delete(playing));
    return playing;
  }
}
