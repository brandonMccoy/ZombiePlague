import type { WeaponId } from '../data/weapons';
import { WEAPON_ORDER } from '../data/weapons';
import { NO_INPUT, type PlayerInput } from '../sim/world';

export type Device = 'gamepad' | 'keyboard';

/** Button numbers of the browser's "standard" layout, which Xbox and PlayStation pads use. */
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;
const MOVE_DEADZONE = 0.18;
const AIM_DEADZONE = 0.28;
/** Keys that belong to the browser or change another key. Esc is one, because browsers do not let it start sound. */
const NOT_ANY = /^(F\d+|Escape|Tab|Shift|Control|Alt|Meta|ContextMenu|CapsLock)/;

/** Round deadzone, rescaled so movement starts smoothly from zero at its edge. */
export function deadzone(x: number, y: number, dead: number): [number, number] {
  const len = Math.hypot(x, y);
  if (len <= dead) return [0, 0];
  const scale = Math.min(1, (len - dead) / (0.95 - dead)) / len;
  return [x * scale, y * scale];
}

export interface FrameInput {
  player: PlayerInput; confirm: boolean;
  /** Any key, mouse button or controller button at all. */
  any: boolean;
  pause: boolean;
  /** Opens and closes the large map. The rest is for moving it, besides the player's own `moveX` and `moveZ`. */
  map: boolean; recenter: boolean;
  /** From -1, smaller, to 1, for as long as it is held, and single notches of the wheel. */
  zoom: number; zoomStep: number;
  /** Whether the mouse holds on to the map. */
  grab: boolean;
  /** A floor up or down. */
  floorStep: number;
  /** Choosing between cards: a step left or right, and a card picked by its number key, from 0. */
  menuStep: number; menuPick: number | null;
  /** Moving through a list: a step up or down, and whether left or right is still held. */
  menuRow: number; menuHeld: number;
  settings: boolean; back: boolean;
  /** What was typed on a keyboard, for entering a name: single characters, `Enter` and `Backspace`. */
  typed: string[];
}

/** Merges controller, keyboard and mouse. The device used last decides aiming and button prompts. */
export class Input {
  device: Device = 'keyboard';
  /** Set when the page that embeds the game blocks controllers. */
  gamepadBlocked = false;
  padName = '';
  /** Pointer in clip space, -1 to 1. */
  readonly pointer = { x: 0, y: 0 };
  private readonly keys = new Set<string>();
  private readonly tapped = new Set<string>();
  private readonly padHeld = new Map<number, boolean[]>();
  private padIndex = -1;
  private wheel = 0;
  private typed: string[] = [];
  /** Which way the sticks lean, so one push moves one card. */
  private lean = 0;
  private leanRow = 0;

  constructor(target: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.tapped.add(e.code);
      if (e.key === 'Backspace' || (!e.repeat && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === 'Enter'))) this.typed.push(e.key);
      this.keys.add(e.code);
      this.device = 'keyboard';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('pointermove', (e) => {
      this.pointer.x = (e.clientX / innerWidth) * 2 - 1;
      this.pointer.y = 1 - (e.clientY / innerHeight) * 2;
      // Ignore tiny bumps of the desk while a controller is in use.
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.device = 'keyboard';
    });
    target.addEventListener('pointerdown', (e) => {
      this.keys.add(`Mouse${e.button}`); this.tapped.add(`Mouse${e.button}`);
      this.device = 'keyboard';
    });
    addEventListener('pointerup', (e) => this.keys.delete(`Mouse${e.button}`));
    addEventListener('wheel', (e) => { this.wheel = Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** `mouseAim` turns the pointer into a direction from the player on the ground, and `mouseSpot` into the very spot under it. */
  poll(mouseAim: () => { x: number; z: number }, mouseSpot = mouseAim): FrameInput {
    const pad = this.readPad();
    const down = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const tap = (...codes: string[]) => codes.some((c) => this.tapped.has(c));
    const player: PlayerInput = { ...NO_INPUT };
    const out: FrameInput = {
      player,
      confirm: tap('Enter', 'Space', 'Mouse0') || !!pad?.tapped(PAD.a),
      any: [...this.tapped].some((code) => !NOT_ANY.test(code)) || !!pad?.tappedAny,
      pause: tap('Escape', 'KeyP') || !!pad?.tapped(PAD.start),
      map: tap('KeyM') || !!pad?.tapped(PAD.view),
      recenter: tap('Space') || !!pad?.tapped(PAD.a),
      zoom: Number(down('Equal', 'NumpadAdd')) - Number(down('Minus', 'NumpadSubtract')) - (pad?.aim[1] ?? 0),
      zoomStep: -this.wheel,
      grab: down('Mouse0'),
      floorStep: Number(tap('KeyE') || !!pad?.tapped(PAD.rb)) - Number(tap('KeyQ') || !!pad?.tapped(PAD.lb)),
      menuStep: Number(tap('KeyD', 'ArrowRight') || !!pad?.tapped(PAD.right)) - Number(tap('KeyA', 'ArrowLeft') || !!pad?.tapped(PAD.left)),
      menuPick: null,
      menuRow: Number(tap('KeyS', 'ArrowDown') || !!pad?.tapped(PAD.down)) - Number(tap('KeyW', 'ArrowUp') || !!pad?.tapped(PAD.up)),
      menuHeld: 0,
      settings: tap('KeyO') || !!pad?.tapped(PAD.y),
      back: tap('Escape', 'Backspace') || !!pad?.tapped(PAD.b) || !!pad?.tapped(PAD.start),
      typed: this.typed,
    };
    const digit = [1, 2, 3].find((n) => tap(`Digit${n}`, `Numpad${n}`));
    if (digit) out.menuPick = digit - 1;
    // A slanted push counts only for the direction it leans to most.
    const sticks = pad ? [pad.move, pad.aim] : [];
    const push = sticks.find(([x, y]) => Math.abs(x) > 0.5 && Math.abs(x) >= Math.abs(y))?.[0] ?? 0;
    const pushRow = sticks.find(([x, y]) => Math.abs(y) > 0.5 && Math.abs(y) > Math.abs(x))?.[1] ?? 0;
    const settled = !pad || Math.max(Math.abs(pad.move[0]), Math.abs(pad.aim[0])) < 0.3;
    if (push && Math.sign(push) !== this.lean) out.menuStep = this.lean = Math.sign(push);
    else if (settled) this.lean = 0;
    if (pushRow && Math.sign(pushRow) !== this.leanRow) out.menuRow = this.leanRow = Math.sign(pushRow);
    else if (!pad || Math.max(Math.abs(pad.move[1]), Math.abs(pad.aim[1])) < 0.3) this.leanRow = 0;
    out.menuHeld = Math.sign(push) || Number(down('KeyD', 'ArrowRight') || !!pad?.held(PAD.right)) - Number(down('KeyA', 'ArrowLeft') || !!pad?.held(PAD.left));

    if (this.device === 'gamepad' && pad) {
      [player.moveX, player.moveZ] = pad.move;
      [player.aimX, player.aimZ] = pad.aim;
      player.aimAssist = true;
      player.fire = pad.held(PAD.rt);
      player.reload = pad.tapped(PAD.x);
      player.dodge = pad.tapped(PAD.b);
      player.aimThrow = pad.held(PAD.lt);
      player.cycleThrowable = pad.tapped(PAD.y);
      player.cycleWeapon = pad.tapped(PAD.rb) || pad.tapped(PAD.right) ? 1
        : pad.tapped(PAD.lb) || pad.tapped(PAD.left) ? -1 : 0;
    } else {
      player.moveX = Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft'));
      player.moveZ = Number(down('KeyS', 'ArrowDown')) - Number(down('KeyW', 'ArrowUp'));
      const aim = mouseAim();
      player.aimX = aim.x; player.aimZ = aim.z;
      player.fire = down('Mouse0');
      player.reload = tap('KeyR');
      player.dodge = tap('Space');
      player.aimThrow = down('Mouse2');
      if (player.aimThrow) player.throwAt = mouseSpot();
      player.cycleThrowable = tap('KeyG');
      player.cycleWeapon = this.wheel || (tap('KeyE') ? 1 : tap('KeyQ') ? -1 : 0);
      const slot = WEAPON_ORDER.findIndex((_, i) => tap(`Digit${i + 1}`));
      player.selectWeapon = slot >= 0 ? (WEAPON_ORDER[slot] as WeaponId) : null;
    }
    this.tapped.clear();
    this.typed = [];
    this.wheel = 0;
    return out;
  }

  rumble(strength: number, ms: number): void {
    if (this.device !== 'gamepad') return;
    const pad = this.pads()[this.padIndex];
    pad?.vibrationActuator?.playEffect?.('dual-rumble', {
      duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.7),
    }).catch(() => {});
  }

  private pads(): (Gamepad | null)[] {
    if (this.gamepadBlocked) return [];
    try {
      return navigator.getGamepads?.() ?? [];
    } catch {
      this.gamepadBlocked = true;
      return [];
    }
  }

  private readPad() {
    let active: Gamepad | null = null;
    const pads = this.pads();
    const before = new Map(this.padHeld);
    for (const pad of pads) {
      if (!pad?.connected) continue;
      const held = pad.buttons.map((b) => b.pressed || b.value > 0.35);
      this.padHeld.set(pad.index, held);
      const moved = Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.35 || Math.hypot(pad.axes[2] ?? 0, pad.axes[3] ?? 0) > 0.35;
      // Windows can list several pads, some of them virtual. Use the one being touched.
      if (moved || held.some(Boolean)) {
        this.padIndex = pad.index;
        this.device = 'gamepad';
      }
      if (pad.index === this.padIndex) active = pad;
    }
    this.padName = active?.id ?? '';
    if (!active) {
      if (this.device === 'gamepad') this.device = 'keyboard';
      return null;
    }
    const held = this.padHeld.get(active.index)!, prev = before.get(active.index) ?? [];
    const [lx = 0, ly = 0, rx = 0, ry = 0] = active.axes;
    return {
      move: deadzone(lx, ly, MOVE_DEADZONE),
      aim: deadzone(rx, ry, AIM_DEADZONE),
      held: (b: number) => !!held[b],
      tapped: (b: number) => !!held[b] && !prev[b],
      tappedAny: held.some((on, b) => on && !prev[b]),
    };
  }
}
