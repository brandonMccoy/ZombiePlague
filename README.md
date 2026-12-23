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

## Adding the level up choices

Each level gained adds one to `world.progression.pendingChoices`. An upgrade screen should offer three upgrades while that is above zero, then call `world.progression.takeUpgrade([...])` with a list of stat changes such as `{ stat: 'damage', op: 'mul', value: 1.15 }`. The stats are listed in `src/data/player.ts`.
