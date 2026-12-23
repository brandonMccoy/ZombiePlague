# ZombiePlague

A 3/4 view twin stick zombie shooter that runs in the browser. Everything you see and hear is made in code, with no asset files.

## Play

```
npm install
npm run dev
```

Open the address it prints. `npm run build` writes the whole game to one file, `dist/index.html`, which opens with a double click.

| | Controller | Keyboard and mouse |
|---|---|---|
| Move | Left stick | W A S D |
| Aim | Right stick | Mouse |
| Shoot | Right trigger | Left button |
| Reload | X | R |
| Change weapon | LB / RB | 1 to 4, or wheel |
| Choose an upgrade | Left stick or D-pad, then A | Click, or 1 to 3 |
| Pause | Menu | Esc |
| Show or hide the frame rate | View | F3 |

Press a button on the controller once so the browser notices it. Pages that embed the game can block controllers, so play it in its own tab.

## Where things are

| Folder | Holds |
|---|---|
| `src/data` | All numbers: weapons, zombies, items, XP curve, player stats, and the street layout |
| `src/sim` | Game rules. No graphics, so tests run it directly |
| `src/assets` | Models, ground and signs, built in code |
| `src/view` | Camera, lighting, effects, sound and the on-screen display |
| `src/input` | Controller, keyboard and mouse |
| `tests` | Rule tests, plus checks that the street can be walked |

## Level up choices

Each level up freezes the street and offers three cards. `src/data/upgrades.json` holds the XP per zombie, the level curve, every upgrade, its rarity and limit, and the rules for which cards are offered.

- A stat upgrade is a list of `modifiers` on the stats in `src/data/player.ts`. Adding one needs only the JSON and an icon.
- A performance upgrade has an `effect`. Its numbers are in the JSON, and `src/sim/world.ts` does the work. `adds` names the number that grows with each repeat pick.
- Icons are SVG drawings in `src/assets/icons.ts`, keyed by upgrade id. A test fails if one is missing.
