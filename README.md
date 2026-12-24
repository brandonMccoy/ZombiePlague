# ZombiePlague

A 3/4 view twin stick zombie shooter that runs in the browser. It is set at night. The 3D models and textures are made in Blender by scripts. Everything else you see and hear is made in code.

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
| `src/assets` | Loads the Blender models, places them, and builds the ground, signs and stand-in models |
| `src/view` | Camera, lighting, effects, sound and the on-screen display |
| `src/input` | Controller, keyboard and mouse |
| `tests` | Rule tests, plus checks that the street can be walked |

## 3D models and textures

The models and textures are not in this repository, because of their size. `.gitignore` leaves out the Blender file, the exported files in `src/assets/models`, the renders and `dist`. The scripts in `art` that make them are here, so anyone with Blender 5.2 can rebuild them:

```
blender --background --python art/build.py
npm run build
```

That makes `city.glb` (models), `surface.jpg` (colours) and `relief.jpg` (bumps and shine). The two pictures are only painted when missing. Add `-- --textures` to the end of the Blender command after changing `art/textures.py`.

Without these files the game still runs, and uses simpler models built in code. Every build packs the models into `dist/index.html`, so it opens with a double click.

| File | Holds |
|---|---|
| `art/characters.py` | The player, 6 walkers, 3 runners, 3 brutes, 3 bloaters, 2 matrons and 3 crawlers, each one mesh with joints that `src/assets/body.ts` bends |
| `art/weapons.py` | The four guns |
| `art/vehicles.py` | Cars, ambulance, bus and shipping container, lofted from cross-sections |
| `art/props.py` | Street furniture, trees, pickups and the pieces buildings are made from |
| `art/textures.py` | 16 tiling surfaces, such as asphalt, brick, rust, cloth and skin. `src/assets/surface.ts` has the same list |
| `art/lib.py` | Shapes, colours and the shadows baked into them |
| `art/icons.py` | The pictures on the level up cards |
| `art/preview.py` | Test renders |

## Gunshots

The gunshots in `src/assets/sounds` are real guns: a Walther PPQ, a PPSh, a Winchester Model 12 and an AR-15. They come from [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney, released under CC0. `art/gunshots.py` cuts them out of the library, which is a 194 MB download and not kept here. `src/view/gunfire.ts` adds the echo of the street.

The reloads and the shotgun pump in `src/assets/sounds/reload` are real guns too: a Glock 17, a Remington 870, a Weatherby PA-08 and an AR-15. The SMG is put together from an M&P 40 and an AK-47. They are CC0 recordings from freesound.org, and `art/reloads.py` lists each one and cuts them. `src/view/handling.ts` sets when each step is heard.

## Zombies and impacts

The voices and impacts in `src/assets/sounds/street` are CC0 recordings from freesound.org. `art/street.py` lists each one and cuts them. `art/effects.py` does the same for pickups, blasts, menus, wind and the player in `src/assets/sounds/effects`. `art/bloater.py` cuts the bursts and acid in `src/assets/sounds/bloater`, and `art/matron.py` the blood and the crawlers' cries in `src/assets/sounds/matron`.

- `src/view/horde.ts` decides which zombies are heard: how many at once, who cuts off whom, how long they rest, and the pitch of each kind.
- `src/view/street.ts` plays each sound from where it happens. `surface` in `src/data/props.ts` says what a prop sounds like when shot.

## Bloaters

A bloater walks up, spasms, bursts and leaves acid. It bursts the same way when shot dead, so distance is the answer. `BURST` and `PUDDLE` in `src/data/zombies.ts` hold the numbers. `src/view/acid.ts` draws each puddle exactly as wide as it is dangerous.

## Matrons and crawlers

A matron bursts about 4 metres short of the player, or wherever she is shot dead, and throws out a brood of crawlers. They die to one bullet, and nothing can hurt them until they land. Her numbers are in `ZOMBIES.matron` and `BROOD` in `src/data/zombies.ts`, which also limits how many crawlers are out at once. `gush` in `src/view/effects.ts` is the blood.

## Level up choices

Each level up freezes the street and offers three cards. `src/data/upgrades.json` holds the XP per zombie, the level curve, every upgrade, its rarity and limit, and the rules for which cards are offered.

- A stat upgrade is a list of `modifiers` on the stats in `src/data/player.ts`. Adding one needs only the JSON and an icon.
- A performance upgrade has an `effect`. Its numbers are in the JSON, and `src/sim/world.ts` does the work. `adds` names the number that grows with each repeat pick.
- The picture on each card is `src/assets/icons/<upgrade id>.webp`, about 20 KB each and kept in the repository. `art/icons.py` builds and renders them in Blender: `blender --background --python art/icons.py -- <upgrade id>` redoes one. A test fails if one is missing.
