# ZombiePlague

A 3/4 view twin stick zombie shooter that runs in the browser. It is set at night. The 3D models and textures are made in Blender by scripts. Everything else you see and hear is made in code.

## Play

```
npm install
npm run dev
```

Open the address it prints. `npm run build` writes the game to the folder `dist`. Open `dist/index.html` with a double click. The folder `dist/packs` beside it holds the models, pictures and sounds, so move or copy `dist` as a whole.

| | Controller | Keyboard and mouse |
|---|---|---|
| Move | Left stick | W A S D |
| Aim | Right stick | Mouse |
| Dodge roll, the way you move, or backward when standing still | B | Space |
| Shoot | Right trigger | Left button |
| Aim a throwable | Hold left trigger, right stick moves the marker | Hold right button, mouse moves the marker |
| Throw it, or let go of the aim to put it away | Right trigger | Left button |
| Change throwable | Y | G |
| Reload | X | R |
| Change weapon | LB / RB | 1 to 6, or wheel |
| Choose an upgrade | Left stick or D-pad, then A | Click, or 1 to 3 |
| Pause | Menu | Esc |
| Menus | Left stick or D-pad, A to choose, B to go back | Mouse, or arrow keys, Enter and Esc |
| Settings, from the main menu or pause screen | Y | O, or click |
| Large map: opens it and stops the game | View | M |
| On the large map: move, zoom, back to the player | Left stick, right stick, A | Drag or W A S D, wheel, Space |
| On the large map: change floor | LB / RB | Q / E |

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

That makes `city.glb` (streets, cars, guns, the matron and the crawlers). The realistic people, scanned props and surfaces need free CC0 downloads first:

| Script | Makes | Needs |
|---|---|---|
| `art/fetch.py` | Nothing itself. It downloads the CC0 scans from Poly Haven and ambientCG into `art/library` | Internet |
| `art/people.py` | `people.glb` and `people/`: the player, walkers, runners, brutes and bloaters | The MPFB add-on for Blender and its CC0 asset packs in `art/library/humans` |
| `art/hero/`: `split`, `sheet`, `fit`, `press`, `export`, in this order | `hero.glb` and `hero/`: the player, from the model Brandon made in Tripo3D (`art/library/hero/tripo/model.glb`). `split` cuts his sunglasses and bandolier free and puts real eyes behind the lenses, `sheet` makes one picture sheet, `fit` places him on the game's skeleton, and `press` makes room for the guns where `art/hero/press.js` found that he reaches into them. About three minutes. `export -- hand-made` brings back the hero before him, whose files are in `art/library/hero-hand-made/` | Brandon's own model; the eyes are from the hand-made hero |
| `art/hero/`: `body`, `gear -- boots`, `cloth -- shirt`, `cloth -- jeans`, `gear`, `details`, `hair`, `assemble`, `paint`, `export`, in this order | The hand-made hero: the player before that, with his bandolier and sunglasses as models of their own. `show.py` takes pictures of him. Without these files the older player of `art/people.py` stands in. About ten minutes | The same as `art/people.py` |
| `art/tripo.py` | `gasbag.glb` and `gasbag/`: the bloater, and `townsman.glb` and `townsman/`: the walker of the first two levels (`crew: 'town'`), `mother.glb` and `mother/`: the matron, `townswoman`: the woman who walks beside him, the twelve of `src/data/locals.ts` that came later (`butcher`, `firefighter`, `footballer`, `hick`, `jogger`, `paramedic`, `basketballer`, `guard`, `waitress`, `hoodie`, `office`, `mechanic`), which `locals` of a level names, the dead of Mercy Gap (`coalminer`, `burgercook`, `barfly`, `bathrobe`, `robber`, `softballer`), the runners of the woods (`crewman`, `smokejumper`) and the sewer workers (`pipeman`, `hazmat`, `foreman`, `electrician`, `trainee`), of the city center (`tourist`, `clerk`, `cabbie`, `theatergoer`, `cityjogger`, `dancer`, `builder`, `bouncer`), `laugher`: the laughing woman of Mercy Gap, `marathoner`: a runner wherever runners have no trade, `tarman`: the stalker nobody can kill, `biker`: the brute of the first two levels, `baby`: the crawlers a matron bursts into, and `jumper`, `courier`, `riotcop` and `teddy` (the mascot) of the city center, from models Brandon made in Tripo3D (`art/library/bloater/tripo/` and `walker/tripo/`). It gives them the game's skeleton. About half a minute each. Without these files the older ones of `art/people.py` stand in | Brandon's own models |
| `art/tripo_beasts.py` | `dog/`, `policedog/` (the city center), `deer/` and `deergreen/`, `gator/`, `hyena/`, `hyenabones/`, `rat/` and `rhino/`, from models Brandon made in Tripo3D (`art/library/<name>/tripo/`). It straightens the head and tail, cuts closed mouths open and gives them bones. Name the ones to make: `-- dog deer`. About ten seconds each. The older ones, made by the scripts below, are kept in `art/library/<name>/hand-made/` | Brandon's own models |
| `art/tripo_chimp.py` | `chimp/`, from the model Brandon made in Tripo3D (`art/library/chimp/tripo/`), which stands upright with its arms spread. It turns its hands over, sets it down on its knuckles and shuts its mouth. The chimp of `art/zoo.py` is kept in `art/library/chimp/hand-made/`. Some twenty seconds | Brandon's own models |
| `art/tripo_birds.py` | `vulture/` and `penguin/`, from models Brandon made in Tripo3D (`art/library/<name>/tripo/`). It lays the vulture flat as it flies, puts the penguin's flippers to its sides and shuts their beaks. Name the ones to make: `-- vulture`. The birds of `art/zoo.py` are kept in `art/library/<name>/hand-made/`. Some twenty seconds each | Brandon's own models |
| `art/tripo_polar.py` | `polar/`, Snowflake, from the model Brandon made in Tripo3D (`art/library/polar/tripo/`). It gives him the boss's bones, shuts his mouth and makes room for the heart behind his ribs. A file that gltfpack compressed goes through `node tools/unglb.mjs` first. The bear of `art/polar.py` is kept in `art/library/polar/hand-made/`. About a minute | Brandon's own models |
| `art/tripo_attendant.py` | `attendant_man/`, `attendant_body/`, `attendant_open/` and `attendant_host/`: The Attendant from four models Brandon made in Tripo3D (`art/library/attendant/<part>/tripo/`), as a man, as what he turns into, that with its chest open, and who slides out of it. Those of `art/attendant.py` are kept in `art/library/attendant/hand-made/`. About two minutes | Brandon's own models |
| `art/crew.py` | `crew.glb` and `people/se*`: the sewer maintenance crew, the former walkers and runners of the sewers; the game no longer reads it since Brandon's own (`sewerman`, `sewerhand` in `src/data/locals.ts`) took over. Uses `art/people.py`. About a minute | The same as `art/people.py` |
| `art/gator.py`, `art/deer.py` | `gator/` and `deer/`: the older alligator and deer, with the tools in `art/dog.py`. About a minute each | Only Blender |
| `art/tripo_glutton.py` | `glutton_whole/` and `glutton_burst/`: the fat man of the sewers Brandon made in Tripo3D (`art/library/glutton/tripo/`), with his lips cut apart so that he can scream, and torn open for the tentacles. One minute. The two that `art/glutton.py` makes are kept in `art/library/glutton/hand-made/` | Brandon's own model |
| `art/rat.py`, `art/ghoul.py`, `art/glutton.py` | The hand-made `rat/`, `ghoul/`, `glutton_whole/`, `glutton_burst/` and `tentacle/`: the creatures of the sewers, with the tools in `art/dog.py`. Running them puts these in the place of Brandon's own rat, ghoul and glutton. `PART=whole`, `burst` or `tentacle` picks the part of the glutton. One to two minutes each, and `QUICK=1` makes a rough one | Only Blender |
| `art/rat.py`, `art/ratking.py` | `ratling/` (`PART=small art/rat.py`), `ratking_core/` (`PART=core art/ratking.py`) and `ratking_tail/` (`PART=tail`): a lighter rat, the lump of flesh and the cable of tails that the Rat King is put together from. One to two minutes each | Only Blender |
| `art/boss.py` | `boss_body/`, `boss_top/`, `boss_middle/`, `boss_bottom/` and `boss_stump/`: the first three-headed alligator, built by hand. The game now has the one from `art/tripo_boss.py`; running this brings the old body back, and then `src/assets/boss.ts` no longer fits it. Name parts after `--` to build only those. A head takes about 15 minutes, the body 30. `DRAFT=1` is much faster and coarser | Only Blender |
| `art/tripo_boss.py` | `boss_body/`, `boss_trunk/` (longer necks and the back that goes on out of sight), `boss_top/`, `boss_middle/`, `boss_bottom/`, `boss_ruff_*/` and `boss_stump*/`: the Colossus, from the five models Brandon made in Tripo3D (`art/library/colossus/tripo/`). About four minutes | Only Blender |
| `art/tripo_things.py` | `barbell/`, `dagger/`, `stilt/`, `clowncar/` and `hotdogcart/`, from models Brandon made in Tripo3D (`art/library/<name>/tripo/`). Cuts off what moves by itself: wheels, doors, the lid and the gas tank. Ten seconds each. `src/assets/things.ts` puts them together | Only Blender |
| `art/tripo_ring.py` | `ringmaster_body/`, `ringmaster_hat/` and `elephant/`, from models Brandon made in Tripo3D (`art/library/<ringmaster, tophat or elephant>/tripo/`). Name the ones to make: `-- man hat elephant`. The older ones of `art/ringmaster.py` and `art/elephant.py` are kept in `art/library/ringmaster/hand-made/` | Only Blender |
| `art/tripo_orca.py` | `orca/`, from the model Brandon made in Tripo3D (`art/library/orca/tripo/`), and `orca2/`, the same one mirrored and healed, with a bitten flank, a stump for a flipper and a fallen fin. Without them `src/view/orca.ts` builds one in code | Only Blender |
| `art/tripo_hauler.py` | `hauler_body/`, `hauler_arm/`, `hauler_gaunt/` and `hauler_leg/`: The Long Hauler Brandon made in Tripo3D (`art/library/hauler/tripo/`). Cuts off his eight extra arms, closes the stumps with raw flesh (`art/tripo_gore.py`, which the next two share), and lays three of the arms out straight as the limbs he tears off and throws. The limbs share the pictures of the body. One minute. The word `parts` saves only the cut, to look at it | Brandon's own model |
| `art/hauler_base.py`, then `art/hauler.py` | An older trucker, which `art/tripo_hauler.py` replaces (kept in `art/library/hauler/hand-made/`). `hauler_body/`, `hauler_arm/`, `hauler_gaunt/` and `hauler_leg/`: The Long Hauler and the three kinds of limbs that grow on him. The first dresses the man and is needed only once. Name parts after `--` to build only those. The body takes about 15 minutes. `DRAFT=1` is faster and coarser | Blender with MPFB, like `art/people.py` |
| `art/attendant_base.py`, then `art/attendant.py` | `attendant_man/`, `attendant_body/` and `attendant_cage/`: the parking attendant, what he turns into, and the inside of his chest for his death. The first dresses the man and is needed only once. `PART=man`, `body` or `cage` builds one of them, `DRAFT=1` a quick coarse one. The file of the big one also holds what every bone was on the man, so that the game can grow him bone by bone |
| `art/tripo_captain.py` | `captain_body/`, `captain_anchor/`, `captain_horn/` and `captain_lantern/`: the Captain, his anchor, his foghorn and his lantern, which Brandon made in Tripo3D (`art/library/captain/tripo/`, `captain_anchor/tripo/`, `captain_horn/tripo/` and `captain_lantern/tripo/`). Also `captain_shell/`, a clump of the barnacles on his shoulder, and `captain_net/`, the net of `art/captain.py` laid over him (from `art/library/captain/hand-made/`, where the older model is kept) |
| `art/tripo_pumper.py` | `pumper_body/` and `pumper_char/`: the gas station attendant Brandon made in Tripo3D (`art/library/pumper/tripo/`), and what the fire leaves of him. Cuts the nozzle out of his fist and puts it on a bone of its own (`nozzle`), so the hose and the fire start where it is. One minute. The word `parts` saves only the cut, to look at it |
| `art/pumper_base.py`, then `art/pumper.py` | An older gas station attendant, which `art/tripo_pumper.py` replaces (kept in `art/library/pumper/hand-made/`; copying its two folders back brings him back). The first dresses him and is needed only once. `PART=body` or `char` builds one of them, in 3 to 5 minutes |
| `art/dog.py` | `dog/`: the older dog, which the splash film shows, its two coats and its bones. About a minute | Only Blender |
| `art/scans.py` | `scans.glb` and `scans/`: scanned street furniture and litter | The downloads |
| `art/explosives.py` | `explosives.glb` and `explosives/`: the barrel, propane tank, fuel drum and power unit, whole and blown open. Seconds | The downloads |
| `art/blockers.py` | `blockers.glb` and `blockers/`: what closes a street, such as rubble, burning garbage, a pile of bodies and razor wire. About a minute; `-- --drop` lets the bodies fall again, which takes minutes more | The downloads, `people.blend` |
| `art/forest.py` | `forest.glb` and `forest/`: the trees, undergrowth, rocks, burning wood of level 3. About a minute | The downloads |
| `art/town.py` | `town.glb` and `town/`: the homes, shops, fences, poles and yard things of the mountain town in level 4. About 3 minutes; names after `--` build only those, for a quick look, and leave the rest out of the file | The downloads |
| `art/towncars.py` | `towncars.glb`: pickups, the car on blocks, the semi and the overturned coal truck. About 3 minutes | The downloads |
| `art/pumps.py` | `pumps.glb`: the pumps, nozzle, gas can and doors of the gas station. Seconds. Its store and the hole into the sewer are in `art/station.py`, which `art/town.py` builds along with the town | The downloads |
| `art/sewer.py` | `sewer.glb` and the pictures in `sewer/`: walls, floor, blockades, machines, filth and cockroach nests of the sewers. Half a minute. `src/assets/sewer.ts` puts them together, and draws the sewage. It also makes the parts of the round chamber of the Rat King: `src/data/ratden.ts` holds its sizes, `src/assets/ratden.ts` builds it and moves its gate, water, grate, slabs and ladder. |
| `art/city.py` | `midtown.glb` and the pictures in `midtown/`: everything of the city center in level 6, out of three files. `city.py` has the buildings, `citythings.py` the things in the streets, `cityplaza.py` the plaza of the news network. About 6 minutes. `src/assets/city.ts` adds signs, screens, skyscrapers and the fair beyond the park, and `src/assets/plaza.ts` puts the plaza together | The downloads |
| `art/funfair.py` | `funfair.glb` and the pictures in `funfair/`: everything of the amusement park in level 7, out of three files. `funfair.py` has the booths and fronts, `fairrides.py` the rides, `bigtop.py` the circus tent with its crowd. About 4 to 15 minutes. |
| `art/cityvans.py` | `cityvans.glb`: the news van, the riot van and the concrete mixer. Half a minute | Only Blender |
| `art/ads.py` | `ads/`: photos of the made-up products that `src/assets/ads.ts` turns into ads | The downloads |
| `art/anchorman.py` | `news/anchor-*.webp`: the news anchor on the big screen, before the plague gets him. The `street*.webp` beside them are pictures of the game itself | MakeHuman, see `art/anchor_base.py` |
| `art/ride_voice.ps1`, `art/ride_sounds.py` | `sounds/rides/`: the rides of level 7 out of CC0 recordings, and the voice of its loudspeakers, which Windows' own speech reads and the script then wears out like an old tape. About a minute and a half. |
| `art/citizens.py`, `art/citygear.py` | `citizens.glb`, `people/ci*.webp` and `citygear.glb`: the first tourists, office workers, joggers and construction workers (since replaced by models Brandon made, see `art/tripo.py`), the riot cop, the bike courier, the hot dog vendor and the mascot of level 6, and their bike, shield, cart and bags. `src/view/citizens.ts` moves them | MakeHuman, see `art/anchor_base.py` |
| `art/tripo_anchor.py` | `anchor_body/`, `anchor_hair/` and `anchor_stump/`: the news anchor Brandon made in Tripo3D (`art/library/anchor/tripo/`). His jaw closes to a thin line and opens far wider than in the file, his hair is copied for the end of the fight, and his json says where the cables leave his jacket. One minute | Brandon's own model |
| `art/anchor.py` | An older news anchor, which `art/tripo_anchor.py` replaces (kept in `art/library/anchor/hand-made/`). `anchor_body/`, `anchor_hair/` and `anchor_stump/` (`PART=body`, `hair` or `stump`): the news anchor as the plague left him, his hair, which outlives his head, and what is left on his collar. `src/view/anchor.ts` moves him and `src/view/cables.ts` the cables on his back | MakeHuman, see `art/anchor_base.py` |
| `art/park.py` | `park.glb`: the dead of the amusement park in level 7: families in face paint, ride operators, the strongman, clowns, the stilt walker, the knife thrower, the balloon seller and the contortionist. What they hold is built by `src/assets/parkgear.ts` | MakeHuman, see `art/people.py` |
| `art/ringmaster_base.py`, `art/ringmaster.py` | `ringmaster_body/` and `ringmaster_hat/` (`PART=body` or `hat`): the boss of level 7, with the small face in his crown. The first script makes the bare man once. About 15 minutes | MakeHuman, see `art/people.py` |
| `art/tripo_ghoul.py` | `ghoul/`: the sewer ghoul Brandon made in Tripo3D (`art/library/ghoul/tripo/`), with the bones of `art/ghoul.py`, whose files it replaces (kept in `art/library/ghoul/hand-made/`). Half a minute. `art/tripo_kit.py` is what it shares with the next one | Only Blender |
| `art/tripo_lion.py` | `lion/`: the dead lion Brandon made in Tripo3D (`art/library/lion/tripo/`), with the bones of `art/lion.py`, looking ahead with its mouth shut. `glow.webp` says where its painted eyes are. Half a minute | Only Blender |
| `art/elephant.py`, `art/lion.py` | `elephant/` and `lion/`: the Ringmaster's elephant, and an older lion, which `art/tripo_lion.py` replaces (kept in `art/library/lion/hand-made/`). 5 to 10 minutes each | Only Blender |
| `art/zoo.py` | `hyena/` (the older one), `chimp/` (the older one), `rhino/`, `python/`, `vulture/` and `penguin/`: the dead animals of level 8. `KIND=rhino` picks one, and `QUICK=1` makes a rough one. 2 to 6 minutes each. Their eyes are set in by `src/assets/zooanimals.ts` | Only Blender |
| `art/zoofolk.py` | `zoofolk.glb`: the dead people of the zoo: keepers, visitors, field trip chaperones and animal handlers in padding | MakeHuman, see `art/people.py` |
| `art/bridge.py` | `bridge.glb` and `bridge/`: the pieces of the highway bridge, and the undersides of cars. About a minute | The downloads |
| `art/surfaces.py` | `surface/`: brick, asphalt, metal and the other surfaces | The downloads |
| `tools/moves.mjs` | `moves.json`: how people and zombies move. Run it with Node | The recordings, by `art/fetch.py mocap` |

Run `art/fetch.py` with Python, and the others with the same Blender command as `art/build.py`.

Without these files the game still runs, and uses simpler models built in code. Every build packs the models into `dist/packs`, see "The build".

| File | Holds |
|---|---|
| `art/characters.py` | The player, 6 walkers, 3 runners, 3 brutes, 3 bloaters, 2 matrons and 3 crawlers, each one mesh with joints that `src/assets/body.ts` bends |
| `art/weapons.py` | Plain guns for when `pistol/` or `gun-*/` are missing |
| `art/pistol.py` | `pistol/`: the pistol, after the 92FS, with its own textures. `CARD=none` renders on the processor, `KEEP=file.npz` reuses the slow step. Drawn by `src/assets/guns.ts` |
| `src/assets/casings.ts` | Not a script: draws the empty case each gun throws out, and says where the ejection ports are |
| `art/guns.py` | `gun-shotgun/`, `gun-smg/`, `gun-rifle/`, `gun-minigun/` and `gun-flamethrower/`: the other guns, after a Remington 870, MP5, SCAR 20S, M134 and a gas torch, each with its own textures. Name one gun at a time. The word `clay` shows only the shape, and `shape` exports it again in another size without painting. The tools are in `art/gunsmith.py`. Drawn by `src/assets/guns.ts`, which needs the numbers the script prints and says how far slides, bolts and the pump travel at a shot. `action` in a glb is the part that slides |
| `art/fingers.py` | `player/fingers.json`: the joints of the player's fingers. `src/view/holds.ts` says how the hands close on each gun, where stocks lean and how guns are held in a roll, and `tools/clip.js` measures how far they reach into it |
| `art/minigun.py` | The older minigun, a stand-in, with barrels that turn. Makes `minigun.glb` by itself |
| `art/flamethrower.py` | The flamethrower. Makes `flamethrower.glb` by itself |
| `art/throwables.py` | Frag grenade, molotov and ice grenade. Makes `throwables.glb` by itself |
| `art/vehicles.py` | Cars, ambulance, bus and shipping container, lofted from cross-sections |
| `art/props.py` | Street furniture, trees, pickups and the pieces buildings are made from |
| `art/textures.py` | 16 tiling surfaces, such as asphalt, brick, rust, cloth and skin. `src/assets/surface.ts` has the same list |
| `art/lib.py` | Shapes, colours and the shadows baked into them |
| `art/icons.py` | The pictures on the level up cards |
| `art/preview.py` | Test renders |

## Movement

Walks, runs and blows are recordings of real people, cut into loops and laid on the game's bodies by `tools/moves.mjs`. `src/assets/moves.ts` plays them and `src/view/acting.ts` blends them. Brutes, and those who move like them, walk by `src/view/stalk.ts` instead: nobody recorded was heavy enough. Without them, bodies move by the sums in `src/view/motion.ts`. Both sets may be used in a game that is sold, but these credits have to stay with it (they are also on the main menu):

- [100STYLE](https://zenodo.org/records/8127870) by Ian Mason, Sebastian Starke and Taku Komura, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed for this game.
- [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), created with funding from NSF EIA-0196217, in the BVH version by Bruce Hahne. The recordings themselves may not be resold.

## Gunshots

The gunshots in `src/assets/sounds` are real guns: a Walther PPQ, a PPSh, a Winchester Model 12 and an AR-15. They come from [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney, released under CC0. `art/gunshots.py` cuts them out of the library, which is a 194 MB download and not kept here. `src/view/gunfire.ts` adds the echo of the street.

The reloads and the shotgun pump in `src/assets/sounds/reload` are real guns too: a Glock 17, a Remington 870, a Weatherby PA-08 and an AR-15. The SMG is put together from an M&P 40 and an AK-47. They are CC0 recordings from freesound.org, and `art/reloads.py` lists each one and cuts them. `src/view/handling.ts` sets when each step is heard.

The minigun is two recordings of real M134 miniguns, and its barrels wind up and down with the motor of a large drill. All three are CC0 recordings from freesound.org, listed in `art/minigun_sounds.py`, which cuts them. The flamethrower's roar, hiss and whoosh as it catches are three more, listed in `art/flamethrower_sounds.py`. The throwables' pin, bottle, campfire and ice are too, in `art/throwables_sounds.py`.

## Zombies and impacts

The voices and impacts in `src/assets/sounds/street` are CC0 recordings from freesound.org. `art/street.py` lists each one and cuts them. `art/hound.py` does the same for the dog in `src/assets/sounds/dog`, `art/beast_sounds.py` for the alligator and the deer in `src/assets/sounds/beasts`, `art/boss_sounds.py` mixes several slowed ones into each sound of the boss in `src/assets/sounds/boss`, `art/hauler_sounds.py` does so for The Long Hauler in `src/assets/sounds/hauler`, and `art/effects.py` for pickups, blasts, menus, wind and the player in `src/assets/sounds/effects`. `art/bloater.py` cuts the bursts and acid in `src/assets/sounds/bloater`, and `art/matron.py` the blood and the crawlers' cries in `src/assets/sounds/matron`. `art/attendant_sounds.py` mixes those of The Attendant in `src/assets/sounds/attendant`. `art/pumper_sounds.py` mixes the gas station attendant in `src/assets/sounds/pumper`. `art/ratking_sounds.py` mixes the Rat King, and the player who leaps, wades and climbs, in `src/assets/sounds/ratking`.

- `src/view/horde.ts` decides which zombies are heard: how many at once, who cuts off whom, how long they rest, and the pitch of each kind.
- `src/view/street.ts` plays each sound from where it happens. `surface` in `src/data/props.ts` says what a prop sounds like when shot.

## Music

The music is written for this game by `art/music.py`, so it needs no licence. It is three layers of two minutes on the same beat and chords: `calm`, `tension` and `fight`. All three always run, and `src/view/music.ts` decides how much of each is heard. `threat` adds up the zombies that are awake and near and the last few kills and wounds, drums and guitars come in on the next bar once that is high enough, and the music dips while guns or zombies are loud. `MIX`, `FIGHT` and `DUCK` there set the balance.

The main menu has a piece of its own, `menu`, also two minutes long. `python art/music.py "folder" menu` composes only that one.

Each level has its own music. The piece above belongs to the first level and to the waves. `art/level_music.py` composes the others, also as `calm`, `tension` and `fight`, for the levels named in their files: `garage-`, `forest-`, `town-`, `sewer-`, `city-`, `park-` and `zoo-`. `SCORES` in `src/view/music.ts` finds them by the `id` of the level and holds their tempo. A level without an entry there plays the first piece, and a test fails if two levels share one.

Boss fights have their own piece from `art/boss_music.py`, run the same way. `boss-stalk` plays when the boss appears, `boss-hunt` joins for the fight, and `boss-rage` joins when a head dies or it charges. `boss-head` plays once for each lost head and `boss-end` for the last one. The music reads all of that from `world.boss`; `COLOSSUS` in `src/view/music.ts` sets the balance.

The Long Hauler has another piece, from `art/hauler_music.py`: `hauler-land` as it jumps in, `hauler-stomp`, `hauler-grind` and `hauler-frenzy` as it gets angrier, `hauler-spasm` while limbs burst out of it, `hauler-launch` when they fly and `hauler-end`. It follows `world.hauler`, and `HAULER` sets the balance. The landing and the collapse are composed to the seconds in `src/data/hauler.ts`.

The attendant on the garage roof has a third, from `art/attendant_music.py`. The roof's loudspeakers play `attendant-tune` until he is bitten, and `tapeSpeed` drags it down as he changes under `attendant-scene`. `attendant-pound`, `attendant-siege` and `attendant-fury` stack up as he gets angrier, `attendant-swarm` plays while the zombies he called are about, `attendant-air` while he is in the air, `attendant-slam` as he lands and `attendant-end` as he dies. It follows `world.attendant`, and `ATTENDANT` sets the balance. The scene and the end are composed to the seconds in the last lines of that script.

The one at the gas station has a fourth, a western showdown from `art/pumper_music.py`. After `pumper-scene`, `pumper-duel`, `pumper-gallop` and `pumper-inferno` stack up as he gets angrier. `pumper-draw` plays alone during his warnings, `pumper-ignite` as the flame catches, `pumper-blaze` while it is out and `pumper-end` as the hose winds round him. It follows `world.pumper`, and `PUMPER` sets the balance.

The Rat King has a fifth, a rotten court dance from `art/ratking_music.py`. After `ratking-scene` come `ratking-court` and `ratking-flood`, then `ratking-canon` once it has split in three, and `ratking-deep` when it swims. `ratking-head` marks each of these changes. `ratking-pipes` plays alone while it is out of sight, `ratking-burst` as it strikes and `ratking-end` as the whirlpool takes it. It follows `world.ratking`, and `RAT_KING` sets the balance.

The news anchor has a sixth, from `art/anchor_music.py`: the theme of a news programme that goes more and more wrong. After `anchor-scene` come `anchor-bulletin` and `anchor-headlines`, then `anchor-weather`, then `anchor-static`, with `anchor-head` at each change. `anchor-live` is the audience while he stands in the spotlight, `anchor-advert` plays alone in a commercial break, `anchor-perch` while he hides on a light tower, `anchor-back` as either is over and `anchor-end` as he dies. It follows `world.anchor`, and `ANCHOR` sets the balance. `anchor-sting` and `anchor-card` are the sound of the big screen in the opening of the level, by the seconds of `world.opening`.

The Ringmaster has a seventh, a circus march that is much too fast, from `art/ringmaster_music.py`. `ringmaster-parade` is always there, and each act has its own band on top: `ringmaster-whip`, `ringmaster-cannon`, `ringmaster-elephant`, and `ringmaster-mad` once he fights on alone. `ringmaster-roll` plays alone while he sits in the cannon or in a box, and `ringmaster-boom` as he comes out. It follows `world.ringmaster`, and `RINGMASTER` sets the balance.

The amusement park has more pieces from `art/level_music.py`: `wheel-bolts`, `wheel-rolls` and `wheel-end` for the runaway Ferris wheel (`WHEEL`, by the state in `world.fair.wheel`), and `park-inside` for the fun house and the dark ride (`INSIDE`).

The polar bear has an eighth, a lullaby in C sharp minor blown by very low brass, from `art/polar_music.py`: `polar-hunt` on solid ice, `polar-broken` between the slabs, `polar-rage` with `polar-heart` at the end, and `polar-under` while he glides below, until `polar-burst`. `polar-train` comes nearer until `polar-head`, the crash. It follows `world.bear`, and `POLAR` sets the balance.

The zoo has more pieces from `art/level_music.py`: `lion-stalks` joins the level's own music while the lion is near, `lion-hunts` takes its place when he attacks, and `lion-end` sees him off (`STALKS` and `LION`, by `world.zoo.lion.mood`). `zoo-reptiles` is for the reptile house (`REPTILES`).

Two films have a score of their own, composed to their seconds, which they play themselves: `rescue-score` and `rescue-wakes` from `art/rescue_music.py`, by `src/data/rescue.ts`, and `tent-score` from `art/tent_music.py`, by `src/data/escape.ts`.

## The build

`dist/index.html` is small and holds all code. Everything heavy lies in `dist/packs`, one file for each part of the game, and a level reads only the parts it needs. So a new level makes `dist` larger, but not the start of the game or the other levels.

A page opened from disk may not fetch files, but it may run scripts. So each pack is a script that hands over its files as text.

- The graphics card takes up to two seconds for the first thing it draws with a new shader. So while a level loads, its boss is fought, fast and unseen (`src/view/rehearsal.ts`). `tools/hitches.js`, run by `tools/shoot.mjs`, plays the entrance and death of every boss and lists each moment the picture stood still.
- `tools/packs.ts` makes the packs. `packOf` says which file goes into which pack. A pack's name ends in a code made from its contents, so a build writes only the packs that changed, and removes the old ones.
- `src/assets/packs.ts` reads them. Import a file with `?url&pack`, then `open` it. `npm run dev` reads the files straight from `src/assets`.
- `src/assets/supplies.ts` says what a level needs. It works out the enemies, bosses, people and sounds from the level itself.
- `scenery` in `src/data/levels.ts` lists the sets of scenery a level uses. If a level uses a set it does not list, the console names it.
- A level's pictures leave the graphics card when a level without them starts. Models stay, so coming back to a level is quicker.

To add a level, list its `scenery`. To add a set of scenery, put it at the end of `SETS` in `src/assets/models.ts` and its name in `SceneryId` in `src/data/level.ts`. To add a boss or creature with a file of its own, add a line to `src/assets/supplies.ts`.

If a pack is missing, the game says so on the screen.

## Version

The version stands at the bottom left of the main menu and comes from `package.json`. The first number stays 0 while the game is in beta.

- A new feature raises the second number: run `npm run feature` once for each.
- `npm run build` raises the last number by itself. Commit the changed `package.json` and `package-lock.json`.

## Menus, levels and saving

`src/main.ts` fills the menus and moves between screens, and `src/view/menu.ts` is the list they all share. The first press starts the sound, then comes the splash screen, then the main menu.

While the game loads, blood flows along a bar. `src/main.ts` says how far each step of loading takes it, and `src/view/loading.ts` moves it by CSS alone, so it keeps flowing while the page is busy. `vite.config.ts` puts the script below the page in a build, or nothing would show until all of it was read. `blender --background --python art/bloodbar.py -- src/assets/loading` paints the blood.

`src/view/splash.ts` plays the splash film, `src/assets/models/splash.mp4`. The scripts in `tools/splash` film it in Blender. Like the models it is not in this repository, and without it only its sound and the title are left.

- `src/data/levels.ts` lists the levels in order, and sets the picture behind the main menu. To add a level, add it there.
- `goal` in `src/data/level.ts` says what beats a level: `{ reach }`, a place to get to. `{ waves }` is the endless mode. `World.beatLevel()` ends it, and `World.won` says whether the level counts as beaten yet, which in a level with a `boss` is as soon as that is dead.
- `src/data/wayout.ts` is the first level, The Way Out. `ROUTE` is the way through, and `shut()` closes a street from wall to wall, 19 m. `tests/wayout.test.ts` checks that there is no shortcut, that nothing lies inside a wall, and that zombies get everywhere.
- `src/data/garage.ts` is the second level, Parking Garage: a street, four parking floors and the roof of one building, joined by straight ramps in its middle. The rules know no height, so floors that stand on top of each other lie in a row on the map, `pitch` apart, each with the same streets round it. A ramp is listed on both floors it joins, and halfway up `World.changeFloors` takes the player and all that is on the ramp from one to the other. Nobody sees that, because from a ramp both floors are shown: `SceneView.renderBeyond` draws the other one from the same place on its copy, and `join` in `src/view/post.ts` puts the two pictures together along a cut across the ramp, which comes into view and leaves it as the player walks. New things that can lie or stand on a ramp have to be carried along there, and in `changeFloors` in `src/view/scene.ts`. Height is only for the picture: `heightAt`, `footingAt` and `slopeAt` in `src/data/level.ts` give it. `src/assets/garage.ts` builds the concrete. `tests/garage.test.ts` checks that the floors really stack, the length against level 1, that there is one way up and room to walk it, that zombies follow up and down the ramps, and that nothing on the ground shuts an aisle.
- `src/data/forest.ts` is the third level, The Burning Woods: out of a burning field, along a trail over three creeks, to the entrance of a highway bridge. `TRAIL` is the way through, `ENDS` are dead ends, and most things are placed by metres along the trail and to the right of it. Everything outside the open ground is one solid shape (`woods` in `src/sim/collision.ts`), so the trees need no colliders. Alligators notice the player from 14 m, so place them within about 11 m of a crossing, in water that stays open for 16 m to both sides. `tests/forest.test.ts` checks the length, that there is one way through, and that nothing is out of reach or wedged against the trees. All plants of one shape are drawn at once (`src/view/plants.ts`): it fills in the patches that the camera or a shadow can see. A mesh of plants made elsewhere joins in when it goes through `asPlants()`, stands still, and hangs unmoved from its parent. The dead that are people are drawn at once as well, everyone from the same file together with wounds, frost and gas (`src/view/throng.ts`, its shader in `src/assets/people.ts`). Whoever goes through `Person` joins in by himself, unless he wears models of his own.
- `src/data/mercygap.ts` is the fourth level, Mercy Gap: off the highway behind the bridge, up a hollow of trailers and run-down homes, over the railway, down Main Street and out along the strip to the gas station. `ROUTE` holds its corners. Every piece of ground people can walk on is listed, and `shutIn` fills all the rest with woods, so a new yard or lot has to be added to that list. Its buildings come from `town()` in `src/data/town.ts`. `tests/mercygap.test.ts` finds shortcuts, things inside walls and spots where zombies get stuck, and `tests/townrun.ts` plays any level by itself. It ends at the gas station with the fight against the Pump Jockey, see below.
- `src/data/undercity.ts` is the fifth level, The Undercity: the sewers under the gas station, from the hole its boss left to the round chamber of the Rat King in the east. `ROUTE` holds its corners. `sewer.tunnels` is all the ground there is, on whole metres, and everything else becomes earth behind brick (`src/assets/sewer.ts`). Its walkers and runners are a maintenance `crew`, a ghoul takes the brute's place, and alligators walk on dry floor. A `roachnest` (see `nests` in `src/data/props.ts`) sends a swarm of cockroaches every 6 seconds while the player is near, up to 3 at a time, until it is shot to pieces. A glutton never moves: his belly splits at 7.5 m and his tentacles reach 6 m, so every one in the main tunnel leaves a way past. The Rat King's death beats the level, and the ladder behind it leaves it. `tests/undercity.test.ts` checks all of this, and `playThrough` in `tests/townrun.ts` plays it.
- `src/data/midtown.ts` is the sixth level, Prime Time: the center of a big city at night, from a manhole on its square along the avenue, through a building site, a police barricade and theater row to the plaza of a news network. It opens with a look up at the news (`OPENING` has the times, `src/view/opening.ts` the camera; the dodge button skips it). Its own zombies are a bike courier, a riot cop whose shield stops bullets from the front, a mascot that hugs, a hot dog vendor behind his cart, and people who fall off buildings where their shadow shows. Their numbers are `COURIER`, `SHIELD`, `HUG`, `CART` and `FALL` in `src/data/zombies.ts`, and `tests/citizens.test.ts` checks how each can be beaten. `wide` in a level makes the camera stand back in part of it.
- `src/data/fairground.ts` is the seventh level, The Happiest Night: an amusement park at night, from a dark city park through the gate, along the midway to the carousel, through the fun house, the coaster yard and the haunted house to the promenade and the big top. `src/data/park.ts` holds the sizes and times of everything that moves there and the lines of the loudspeakers, `src/sim/fair.ts` has the rules of the rides (carousel, swing ride, bumper cars, high striker, shooting gallery, trains and the runaway Ferris wheel), and `src/sim/carnies.ts` those of the park's own zombies. `src/view/fairview.ts` moves the rides and draws the live mirrors. `tests/park.test.ts` checks that the way is open and that the rides do what they should.
- `wake` is how near the player has to be before placed zombies appear, for levels too long to hold them all at once. `headStart` makes the street send as many zombies as it would after that many seconds.
- Open `index.html#all-levels` to try any level without beating the ones before it.
- `src/data/save.ts` is the save, which the browser keeps. It is written when a level is beaten and when a boss is reached, and holds weapons, ammo, throwables, armor, XP and upgrades. Continue starts the first level the saved game has not beaten, at its boss if the player got that far.
- Every level with a `boss` has a checkpoint right before it. `World` sends `checkpoint` when the player gets there, `new World(level, seed, carried, true)` starts there, and dying to the boss or level selection leads back to it.
- Replaying a level uses the saved gear and changes nothing in the save.
- A beaten level goes straight on to the next one, or to the film between them. `onward` in `src/data/save.ts` says what comes next: a replay goes on as a replay until it gets to the level the saved game is at. After the last level comes the main menu.
- `src/data/records.ts` holds the records, which the browser keeps apart from the save: for each level the fastest time and the most zombies killed in one go, for each boss the fastest time. Time stands still while a boss comes in and once it is dead (`runTime` and `fightTime` in `World`). Every lost fight with the boss still counts for the time of the level. A start at the boss of a level that was already beaten counts only for the boss.
- Level selection shows the picture and records of what is selected (`src/view/dossier.ts`). `tools/posters.js` makes the pictures in `src/assets/posters` with the game's own models. A new level needs a line in its `PLACES` and `BOSSES`.
- `FIRST_FOUND` in `src/data/levels.ts` is the level in which each gun can first be found. Every later level lists it in its `weapons` too, for a player who has not picked it up. The minigun is a special find: only some levels from its first one on have it, no box holds rounds for it, and it is thrown away once empty (`discard` in `src/data/weapons.ts`). `tests/ownedguns.test.ts` checks this for every level.
- `ammo` in the `items` of a level is a box for one gun. `World.stock()` settles which one when the player comes within 45 m: the gun they have that needs it most. Without a gun that takes ammo the box does not appear. `allammo` holds a box for every gun but the minigun, and belongs where a boss is fought. `caches` are further places that get ammo or a medkit by themselves.
- Changing guns skips those without ammo.
- A gun the player already has is never offered. `addPickup` puts ammo or a medkit where it would lie, and `swapOwned` does the same with guns still lying around when the player gets the same one elsewhere.

## Gallery

The Gallery in the main menu has every character to look at from all sides, all the music, and concept art. `src/view/gallery/gallery.ts` is the page, and `src/data/gallery.ts` works out from the levels who and what is in it and when it opens. A level's dead and music open once the player gets into that level, a boss once it is met, and a film's music once the film was reached. The dead of the wave mode are always open. `index.html#all-levels` opens everything.

- **Concept art:** put pictures (PNG, JPG, WebP or AVIF) in `src/assets/concept-art` and build. Nothing has to be listed. The README in there says how names become titles. Git ignores the pictures.
- **Characters:** `viewer.ts` draws them with the street's own scene, lights and picture while the street is hidden. `dead.ts`, `bosses.ts` and `hero.ts` move them by the same states as in the game. A new kind of zombie appears by itself with the usual moves, and `movesOf` in `src/data/gallery.ts` gives it others. A new boss needs a line in `BOSSES` there and a row in `KEEPERS` in `bosses.ts`.
- **Music:** `tracks.ts` lists it and `jukebox.ts` plays it, mixed by the same rules as in the game. A new level's music appears by itself. A new boss needs a line in `FIGHTS`, and any other piece one in `tracks`.

`npm test` names a character or a piece of music that the Gallery leaves out.

## Zombie Waves

The endless mode is played in the street of `src/data/level.ts`, starts with a pistol every time and never touches the save.

- `src/data/waves.ts` holds when each kind of zombie joins, how many come and how fast, how much tougher they get, and which gun each wave brings. `World.runWaves()` sends them.
- Each wave's gun lies in a random place the player can walk to, and one nobody took stays there. One the player carries never comes again, but another minigun may come `again` waves after the last. Once all are out, a wave hides a box of ammo instead. The game says neither which gun it is nor which zombies are new.
- `src/data/scores.ts` is the top ten, which the browser keeps apart from the save. `src/view/scores.ts` draws it, and the letters to enter a name with a controller.

## Settings

`src/data/settings.ts` holds the choices and their defaults, and the browser remembers them. `src/view/settings.ts` is the menu, and `src/view/display.ts` handles full screen. `src/view/bars.ts` draws the health and ailments above enemies. Diagnostics (`src/view/perf.ts`: frame rate, resolution, graphics card) sit under the minimap and are switched on and off here. The same file holds `ResolutionGovernor`, which lowers the resolution when the graphics card cannot keep up and raises it again when it can. It starts afresh with every level.

## VHS tape and CRT television

Two switches in the settings, both off at first. While the tape is on, a slider below it sets how worn it is, and the picture follows at once. They work alone or together, in play, menus and films.

- `src/view/tv.ts` plays the finished picture from a tape, on a tube, or both. With both off the picture goes straight to the page.
- `src/view/glass.ts` draws the lines, the shine and the frame of the set over everything, once for each window size.
- `src/view/curve.ts` lays the words on the screen along the curve, and `#tape` in `index.html` smears them.
- `src/view/tube.ts` holds the shape of the curve. The mouse goes through it too, so shots land where the crosshair is.

A copy of the game with `trial` in its `package.json` shows that text beside the version, and keeps its saves, records and settings apart from the real game's (`src/data/shelf.ts`).

## Map

The minimap and the large map are drawn by `src/view/map.ts` as outlines of the ground the player can walk to. `src/sim/outline.ts` measures them on a half metre grid from `World.colliders`, so a new level or wall shows up by itself. The line runs where the player's middle stops, and gaps or yards nobody gets into are left out. Things less than 1.6 m across get no line.

`src/sim/discovery.ts` remembers where the player's light has been: a circle of `LIGHT` metres round them, 20 in the open and 16 in tunnels, which passes through walls. Nothing outside it is ever drawn. It is made anew in `stage()` in `src/main.ts` with every start and is not saved. On a level with floors each floor is a map of its own. The green mark is the way out, once it has been discovered.

`src/view/spatial.ts` decides how distance and direction change a sound. Speakers only place it left or right. Headphones place it all around: up the screen is ahead of the player and down the screen is behind. `AHEAD`, `BEHIND`, `MUFFLED` and `ECHOES` there set how strong that is.

## The zoo

Level 8, `zoo`, starts where the film after level 7 ends: in front of the lion, in his enclosure. `src/data/zoolevel.ts` says what lies where, `src/data/zoogear.ts` holds everything that does something, `src/data/zootrack.ts` the railway and `src/data/zoobeasts.ts` the numbers of the animals. The rules are in `src/sim/zoo.ts` and `src/sim/zoobeasts.ts`, and `tests/zoo.test.ts` checks them.

- The lion comes three times (`VISITS`). Enough damage drives him off, and he never dies here.
- Cages (`PENS`) open when their switch box is shot. What was inside goes for whoever is nearest, the dead as well as the player.
- Live fences (`FENCES`) strike whoever touches them. The dead walk straight into one to reach a player behind it. After 12 strikes a fence rests for 11 seconds. Shooting the generator sends everything through all of them at once.
- A rhino runs in a straight line and breaks the two cracked walls (`WEAK`) if one is in the way. Supplies lie behind them.
- The train goes round all night and runs over whatever is on the track. `trackAt(metres)` gives the place of the rails, `CROSSINGS` where the player crosses them.
- A python holds the player for a moment, and nobody else can hurt them meanwhile. Pushing the stick back and forth shakes it off.

Everything that stands about is built by `blender --background --python art/zooground.py`. `src/assets/zooworld.ts` puts walls, fences, track, dome and signs together and grows the tall grass, which bends round whoever is in it. `src/view/zoostage.ts` moves the train, gates and sparks. `blender --background --python art/zoopark_sounds.py` makes the sounds of the train, fences, gates and grass, mostly from noise and tones.

## The shipping docks

Level 9, `docks`, begins where the flood at the end of level 8 leaves the player: in the mud under a pier. Bank, container yard, quay with cranes, fish market, jetty, and then a trawler that sails up the river while the dead climb over its rails. `src/data/dockslevel.ts` says what lies where, `src/data/docksgear.ts` holds everything that does something and the whole course of the boat, `src/sim/docks.ts` has the rules on land and `src/sim/voyage.ts` those of the boat and the orca.

- A load on a crane (`LOADS`) falls when its hook release is shot, and crushes whoever is below. One of them breaks the gate of the fish market.
- Something bangs in the shut containers (`SHUT`) as the player comes near, and then it is out.
- The boat waits until the player is clear of the gangway. In the fight it stays at `COURSE.holds` and the river runs on under it. `BOARDINGS` says who climbs over which rail and when.
- Crates slide with the tilt of the deck. The lamp on the lever of the net turns green when it can be swung, and it sweeps the deck.
- The orca rams the hull, and sometimes lies down on one side of it and snaps left and right. It eats the dead as well, and shots make it let go early.
- Once `voyage.phase` is `landed` the boat belongs to `src/sim/captain.ts`.
- A crab trap is a nest, as those of the cockroaches are: it lets crabs out until it is destroyed.
- The chainsaw (`cuts` in `src/data/weapons.ts`) hits everybody in an arc before the player, slows them down in large ones, and burns gas for as long as the trigger is held. It lies at the end of the market.

Everything that stands about is built by `blender --background --python art/dockground.py`, the people by `art/dockfolk.py`, the chainsaw and its gas can by `art/chainsaw.py`. `src/assets/trawler.ts` is the boat, `src/assets/river.ts` the water, `src/view/orca.ts` the orca, `src/assets/crab.ts` the crabs, `src/view/dockers.ts` how the new dead move, and `src/view/docksstage.ts` puts all of it in motion. The sounds are mixed by `art/docks_sounds.py` and `art/chainsaw_sounds.py`, which need numpy and soundfile, and the music by `art/level_music.py`.

## The Captain

The boss of level 9 waits on an old timber pier. `src/data/pier.ts` says where its pieces, containers, crane, ramp and lights are, in metres from the pier's own middle, `src/data/captain.ts` holds every number of the fight, and `src/sim/captain.ts` has its rules. The fight starts at the shore and ends on the last piece at the river end.

- `CAPTAIN.parts` is how much health he has left when each part ends: the containers, the trawler he drags through them, the part under the deck, and the fog. No hit can skip a part.
- `CRATES` are the containers he pulls down, throws and sinks. They stop shots, him and the player. Keep the side towards the ramp clear between x -14 and 0, or they hide his entrance.
- `FUEL` runs out of the wreck, and the dragged anchor lights it. When the pier breaks up, the river puts most of it out.
- The orcas belong to him alone and never hurt the player. `CAPTAIN_DEATH` times how they take him, and the music follows the same times.
- Defeating him beats the level. The crane's arm then falls across the gap and leads to the exit.

`art/tripo_captain.py` makes him, his anchor, his foghorn and his lantern out of the models Brandon made, and hangs the net of the older Captain over him (`art/captain.py`, on the shapes in `art/captain_base.py`), `src/view/captain.ts` moves him, `src/assets/pier.ts` builds the pier, and `src/view/captainstage.ts` puts it all in motion. `art/captain_sounds.py` mixes his sounds out of CC0 recordings and `art/captain_music.py` writes his music.

## The laughing woman

Three of her wait in Mercy Gap: behind the church, on the railway, and at the end of the alley beside the gun store. She hangs in the air and laughs, and is heard 34 m away. She only minds whoever comes within 9.5 m or wounds her. Then she falls silent, rears up, and flies at the player with a shriek, drifts off and comes again.

- `cackler` in `src/data/zombies.ts` holds her numbers. `haunts` is what sets her apart in `src/sim/world.ts`.
- `src/view/cackler.ts` moves her, and `Person.blow` in `src/assets/people.ts` lets the wind into her hair and her gown. Her body is `laugher` in `art/tripo.py`.
- `art/cackler_sounds.py` cuts her voice out of one CC0 recording. `CACKLE` in `src/view/street.ts` says how far it carries. `tests/cackler.test.ts` checks it all.

## The Pump Jockey

The boss at the end of Mercy Gap, at the gas station. He still works there, and his flamethrower is a pump and a road flare.

- `src/data/pumper.ts` has every number: how he moves, each attack and its warning, his gas cans, the seconds of the opening and of his death, and the arena (`station()`: its gate, the pumps, where he sweeps from, where the player is walked to as he dies, the hole). `src/data/station.ts` says where everything of the station stands. The seconds of the opening and the death are also in his music, so the two must change together.
- `src/sim/pumper.ts` is what he does. His fire does only heat, so it goes by resistance to fire. His main attack is a wide cone (`line`) at the player in any direction, and `spin` goes once all the way round from wherever he stands. Only his pose gives an attack away. A dodge roll passes through the fire. At 70, 40 and 10% health (`PUMPER_DRINKS`) he drinks from the nozzle and gets 20% back, and the first two drinks make him angrier. The cards of a level up wait until any boss has finished dying (`World.cardsWait`). A gas can on the ground is an ordinary `gascan` in `World.objects`, so the player can shoot it as well.
- When he dies the game is saved (`pumperDied` in `src/main.ts`) and the player is walked to the other side of the lot (`guide()`). The pump leaves a hole. Whoever comes to its rim jumps in (`Player.plunge`), and that ends the level.
- `src/view/pumperstage.ts` draws the station, the gate, the fire, the cans and the explosion, and holds the camera. `Effects.stream` is the fire that crosses the lot. `src/view/pumper.ts` is his body, `src/view/hose.ts` the hose, `src/view/fuel.ts` the fuel he drinks, `src/view/flare.ts` the flare, `src/view/jumping.ts` the jump.
- `tests/pumperfight.ts` plays the whole fight, to see how hard it is after changing a number.

## The Attendant

The boss at the end of the parking garage, on the roof. A parking attendant is still on duty there until a runner bites him.

- `src/data/attendant.ts` has every number: how he moves, each attack, the swarm, the seconds of the opening and of his death. The arena (`roof`: its gate, cars, the places the dead climb over and the stairs) is in `src/data/garage.ts`.
- `src/sim/attendant.ts` is what he does, and what happens to the cars. He is an ordinary entry in `World.zombies`, so shots, blasts, ailments, his bar and boss cards work on him. A thrown car stays as something to hide behind, unless it was thrown before or would leave a gap to get stuck in: then it is crushed flat and can be walked over. Broken ground is only drawn.
- The roof shuts behind the player, and no other zombie is there but the ones he calls. Those climb over the wall (`climb` of a zombie, 0 to 1). The stairs open when he is dead. The game is saved when he dies (`attendantDied` in `src/main.ts`).
- `src/view/attendantstage.ts` draws the gate, the cars, the shadow under a leap, the broken ground and the way out, and holds the camera. The outer line of the shadow is the ground that will break. The inner one grows as he comes down, and meets it as he lands. The body is `src/view/attendant.ts`. Without its models a stand-in made of boxes takes its place.
- `src/view/attendant.ts` is his body: the man, the runner that bites him, the big one, and what comes out of him at the end. Capital names (`STAND`, `SMASH`, `BALL`) are shapes, and `doing()` says which of them each part of an attack goes through. `FITS` is how far each limb has grown after each fit. `src/view/climbing.ts` brings the dead over the wall.
- A dodge skips the opening, up to where he has finished changing.
- `tests/attendantfight.ts` plays the whole fight, to see how hard it is after changing a number.

## The flight between levels 2 and 3

Five seconds after the stairs of the roof open, the dead come over its walls in a film of 97 seconds that the game draws itself. A helicopter saves the player, crows bring it down, and level 3 begins beside its wreck. Dodge or confirm skips it. A replay of level 2 shows it as well and goes back to the menu. Without the models of helicopter, crows and people there is no film, and the stairs lead out as before.

- `src/data/rescue.ts` holds the shots, the seconds of everything that sound and picture share, and where the wreck lies. Whoever changes a time has to mix `art/rescue_sounds.py` and compose `art/rescue_music.py` again.
- `src/view/film/reel.ts` plays picture and sound together. The sound is the clock. `rescue.ts` beside it cuts from shot to shot, `roof.ts` stages the first thirteen and `flight.ts` the rest. `lens.ts` gives focus and motion blur.
- `src/main.ts` starts it in `fly()` and lets the player come to in `wake()`. `rehearse()` draws every shot once while level 2 loads, or the film would halt at each cut.
- `art/helicopter.py`, `art/soldiers.py` and `art/crow.py` build the models with Blender. Like the others they are not in this repository.

## The film after level 7

Four seconds after the Ringmaster takes off his hat, the big top comes down on him in a film of 102 seconds that the game draws itself. The player leaves through the roof, out of the cannon, and comes down among the lions of the zoo next door, where level 8 is to begin. Until there is one the usual menu follows. Dodge or confirm skips it. Without the simulated canvas or the models of people there is no film.

- `src/data/escape.ts` holds the shots and the seconds of everything that sound and picture share. Whoever changes a time has to mix `art/escape_sounds.py` and compose `art/tent_music.py` again.
- `src/view/film/escape/escape.ts` cuts from shot to shot, `tent.ts` stages all up to the fence and `zoo.ts` the rest. `cast.ts` borrows the Ringmaster, the big top, the lights of the park and the lion from where they live, and puts something plain in place of what is missing. `reel.ts` plays it, as it does the flight.
- `art/canvas_fall.py` simulates the canvas ahead of time with Blender's Python: the whole roof, the piece that covers the Ringmaster and the strips that fall behind the player. `src/assets/canvas.ts` plays that back and burns it. The three `.fall` files are not in this repository. How the pole falls stands in both that script and `tipAt` in `tent.ts`, and has to be the same.
- `src/assets/zoo.ts` builds the enclosure in code.
- A level shows it with `finale: 'escape'`.

## The Long Hauler

The boss of the first level: a trucker who keeps growing arms and legs, in the parking lot at the end of The Way Out.

- `src/data/hauler.ts` has every number: how it walks and charges, each attack, how long acid stays, the leap into the lot and how long dying takes. The lot itself (`lot`) is in `src/data/wayout.ts`.
- `src/sim/hauler.ts` is what it does. It is an ordinary entry in `World.zombies`, so shots, blasts, ailments, its bar and boss cards work on it. The limbs of a burst leave a gap to stand in between any two of them, which `tests/hauler.test.ts` checks.
- The lot shuts behind the player, and no other zombie is in it until the boss is dead. Then an alley opens in the west. The game is saved when the boss dies (`haulerDied` in `src/main.ts`).
- `src/view/haulerstage.ts` draws the gates, the shadow of the leap, flying limbs and their glow, and holds the camera. The body is `src/view/hauler.ts`. Without its models a stand-in made of boxes takes its place.
- In `src/view/hauler.ts` the capital names (`GRAB`, `RIPPED`, `COCKED` and so on) are shapes of his body, and `doing()` says which of them each part of an attack goes through. Legs, arms and back follow. `grow()` decides which limbs are on him, `fly()` draws every limb, also those in the air and on the ground, and `pour()` the acid. `src/assets/hauler.ts` holds the skeleton, how loose limbs bend, their glow, and what ice, fire, current and blood do to him.
- `tests/haulerfight.ts` plays the whole fight, to see how hard it is after changing a number.

## The Colossus

The boss of the third level: a three-headed alligator that follows the player over the highway bridge.

- `src/data/boss.ts` has every number: how it walks, each attack, what stands on the bridge, and how long dying takes. `ZOMBIES.colossus` is one head, with its health.
- `src/sim/boss.ts` is what it does. Each head is an ordinary entry in `World.zombies`, so shots, blasts, ailments, arcs, bars and cards work on it like on anything else. The body is a wall that moves. A frozen or electrocuted head does nothing, and leaves its lane safe. The lane of a dead head goes to the nearest living one.
- `src/sim/span.ts` is the bridge: sections, cars and breakables come ahead of the player and go behind the boss. The far end is added once the boss is dead, out of sight.
- `src/view/bossstage.ts` draws all of it, holds the camera and shakes it. The body itself is `src/view/colossus.ts`: `think()` says where a head goes in each part of an attack, `neck()` bends the neck to get it there, `die()` is the end, and `burst()` throws the pieces of a head. `src/assets/boss.ts` holds the skeleton, with the same numbers as `art/boss.py`, and what ice, fire, current, acid and blood do to the skin.
- Its voice comes from `art/boss_sounds.py`, where `heave()` turns recordings into something that size: an octave lower, with more chest and less treble. `boss-rumble` is the long growl that `src/view/street.ts` keeps going for as long as it lives.
- The game is saved when the last head goes (`bossDied` in `src/main.ts`), and again on leaving the bridge.
- `tests/bossfight.ts` plays the whole fight, to see how hard it is after changing a number.

## Dogs

Dogs come in packs of three and outrun the player. One crouches, then leaps in a straight line, so stepping aside makes it miss. Their numbers are under `dog` in `src/data/zombies.ts`, and `src/view/hound.ts` moves them.

## The Rat King

The boss of the sewers, in a round chamber behind the last tunnel. He is hundreds of rats knotted together by their tails.

- `src/data/ratking.ts` holds his numbers and the seconds of his opening and his death. The music (`art/ratking_music.py`) is recorded to those seconds. `src/data/ratden.ts` holds the chamber's sizes.
- `src/sim/ratking.ts` holds his rules. Whole on the wet floor; from 65% as three masses with one health in water to the knees, where loose rats fall off him; from 30% whole again in deep water, where he smashes the slabs one by one, but never the last.
- Water only slows. A dodge at the edge of a slab becomes a leap to the next slab, as long as that one still stands (`leapFrom` in `src/sim/world.ts`). Electricity hurts everybody who stands in the water, the player too: from electric guns, or from the three power units on the wall, which mend after a while.
- A flood comes out of the hole: `floodAt` in `src/data/ratden.ts` gives its height at every distance from it, `level` in `src/sim/ratking.ts` uses it for the rules, and `tide` in `src/assets/ratden.ts` draws the same. The whirlpool of his death is in the same two files (`sag`, `spin`).
- The grate he tears out at 65% leaves a hole (`hole` in `src/sim/world.ts`) that nobody can walk over any more, also after the fight. Only he swims over it.
- `src/view/ratstage.ts` draws the fight: camera, water, rings, the ladder. `src/view/ratking.ts` draws his body (what it is asked to do is in `ratkinglook.ts`), `src/view/wading.ts` the player's leap, wading and climb.
- His death saves the level as beaten. The ladder comes down after it, and climbing it leaves the level.
- His body is 72 real rats, drawn in one go (`src/assets/ratking.ts`). Each holds on to a spot of the lump, or runs, falls or leaps on its own. Without the models stand-ins take their place. In his death the whirlpool carries him (`src/data/ratwhirl.ts` has his way round to the hole, clear of the player, and the seconds).
- His sounds are played by `src/view/street.ts` from the events of the fight. `LOOPS` there are the ones that go on for as long as he rolls, swims, is inside the walls or drags the player.
- `tests/ratkingbody.test.ts` checks the body and the sounds. `tests/ratfight.ts` plays the fight with simulated players of any skill, `tests/ratking.test.ts` checks each rule.

## Creatures of the sewers

- `src/view/ghoul.ts` moves the white ghoul, `src/view/rat.ts` the rats. Their skeletons are in `src/assets/ghoul.ts` and `src/assets/beast.ts`.
- `src/view/glutton.ts` is the fat man. He has two bodies on one skeleton, whole and burst, and six tentacles that are bent along a curve each frame. His body stays where he sat.
- `src/view/roaches.ts` draws every cockroach of every swarm in one go. The world only knows the middle of a swarm and how much of it is left. The cockroach itself is made in code, in `src/assets/roach.ts`.
- `art/sewer_creature_sounds.py` mixes their sounds into `src/assets/sounds/sewerfolk`. `tests/sewercreatures.test.ts` checks the reach of the tentacles, the swarms and the sounds.
- `art/anchor_sounds.py` and `art/city_sounds.py` mix the sounds of the news anchor and of the special zombies around him. `tests/citysounds.test.ts` checks that none is missing.
- `art/park_sounds.py` mixes the sounds of the dead of level 7, `art/ringmaster_sounds.py` those of the Ringmaster, his elephant and his crowd. His lines are read by Windows' own speech (`art/ringmaster_voice.ps1`), and `art/ringmaster_voice.py` turns them into two voices: his own, and the whisper of the small face, which says everything first. `tests/parksounds.test.ts` checks that no sound is missing.
- `art/brute_sounds.py` mixes the steps of the brutes, into `src/assets/sounds/brute`. `src/view/scene.ts` notes where each foot lands (`footfall`), and raises a little dust there. `TREAD` in `src/view/street.ts` sets how loud the steps are: softer than a cry, and no louder for a pack.
- `art/zoo_sounds.py` mixes the sounds of the animals of level 8, into `src/assets/sounds/zoo`. `src/view/street.ts` plays them. `src/view/zoo.ts` moves the animals.
- The boss of level 8 is Snowflake, a polar bear. He is Brandon's own model, which `art/tripo_polar.py` brings in (not in this repository, like all models). `art/polar.py` builds the older one, and `art/polar_sounds.py` mixes his sounds out of CC0 recordings from freesound.org, each listed there. `src/sim/polar.ts` is the fight, `src/data/polar.ts` its numbers and `src/data/rink.ts` the ice, slab by slab. `src/view/polarstage.ts` and `src/assets/rink.ts` draw it all.

## Alligators and deer

Both live in the forest level. Their numbers are under `gator` and `deer` in `src/data/zombies.ts`.

- An alligator that starts in a creek (`lurks`) is under water: nothing can hurt it, and only the wake on the surface gives it away. It comes up 6.8 m from the player and does not bite until a plain pistol has had time to kill it. They come up one at a time. After that it hunts on land like any other zombie.
- A deer (`charges`) that is 5 to 10.5 m away lowers its antlers, paws the ground and runs in a nearly straight line. Right next to the player it rears up and strikes with its hooves. In between it only stalks. Running into something solid stuns it.

`src/view/reptile.ts` and `src/view/stag.ts` move them, `src/assets/beast.ts` holds their skeletons, and `tests/beasts.test.ts` checks the timing.

## Bloaters

A bloater walks up, spasms, bursts and leaves acid. It bursts the same way when shot dead, so distance is the answer. `BURST` and `PUDDLE` in `src/data/zombies.ts` hold the numbers. `src/view/acid.ts` draws each puddle exactly as wide as it is dangerous. The first two levels have none, and Mercy Gap has only those that are placed, where there is room to walk round the acid.

## Matrons and crawlers

A matron bursts about 4 metres short of the player, or wherever she is shot dead, and throws out a brood of crawlers. They die to one bullet, and nothing can hurt them until they land. Her numbers are in `ZOMBIES.matron` and `BROOD` in `src/data/zombies.ts`, which also limits how many crawlers are out at once. The first two levels have none of them, see `without` in their files. `gush` in `src/view/effects.ts` is the blood.

## Elemental damage

Fire, ice, acid and electricity come on top of physical damage. `src/data/elements.ts` lists them, and each `name` there can be changed freely.

- A weapon or zombie deals it with `elemental`, such as `{ fire: 3 }`, next to its `damage`.
- A zombie's `affinity` in `src/data/zombies.ts` is the share of each element that gets through: 1.5 is a weakness, 0.6 a resistance, 0 immunity.
- The player's shares are the stats `fireTaken`, `iceTaken`, `acidTaken` and `electricTaken`, so an upgrade can change them.

### Ailments

Elemental damage also builds up. Once it reaches the target's `tolerance`, its ailment sets in: burning, frozen, corroded or electrocuted. The ailment keeps hurting until its countdown ends.

- `AILMENTS`, `BUILDUP` and `CHILL` in `src/data/elements.ts` hold the damage, seconds, drain and slowness. `src/sim/ailments.ts` runs them.
- Buildup counts damage after `affinity`, so weaknesses fill it faster and resistances slower.
- Ice slows a target more with each bit of buildup, and then freezes it solid.
- Whoever is electrocuted is paralyzed: no walking, turning, attacking, shooting or rolling. It breaks off a blow and drops a leaping dog. Electricity cannot build up again until it lets go. `src/view/seizure.ts` holds the convulsions, and `shootThrough` in `src/view/scene.ts` the bolts that run through the body.
- Props with `harm` in `src/data/props.ts` can catch ailments too. Only elemental damage harms them, except for power units and what explodes, and at 0 health they are left charred. Standing beside a burning one heats up the player and zombies.

## Barrels, propane tanks and fuel drums

`explodes` in `src/data/props.ts` holds the damage, reach and push of each, the share the player takes (`own`), and the burning ground a fuel drum leaves. Where they stand is in `src/data/level.ts`.

- One bullet sets one off, and so does the blast of a grenade, of Chain Reaction or of another barrel. Neighbours follow a moment later (`CHAIN`).
- Fire heats one up first, so it burns briefly before it goes. Ice and acid do nothing.
- On a controller, aim assist helps with a barrel when no zombie is in line and the player is out of its reach.
- `src/view/wrecks.ts` throws the torn shell into the air. Shells are only for show, and nobody bumps into them.

## Power units

A `powerunit` takes many bullets (`harm.health`). `shocks` in `src/data/props.ts` holds the share of its health at which it breaks open, and the reach, pace and damage of its bolts. `explodes` is the blast once its health is gone.

- Broken, it strikes the player and every zombie in reach and in sight until they are electrocuted, and again once that wears off. A dodge roll passes through unharmed.
- Grenades and exploding barrels damage it. The one in ruins still blocks the way, but bullets fly over it.
- Its bolts, and all others, are drawn by `src/view/bolts.ts`. `art/electric_sounds.py` makes the sounds from numbers, without a recording.

## Throwables

`src/data/throwables.ts` holds the damage, reach and burning or frozen ground of each throwable, how many can be carried, and how throws fly.

- The blast and the ground both build up ailments. `buildup` makes elemental damage count more toward its ailment without hurting more.
- Burning ground hurts the player too. Frozen ground does not slow them.
- They lie where `throwables` in `src/data/level.ts` says, and zombies sometimes drop one.

## Level up choices

Each level up freezes the street and offers three cards. `src/data/upgrades.json` holds the XP per zombie, the level curve, every upgrade, its rarity and limit, and the rules for which cards are offered.

- A stat upgrade is a list of `modifiers` on the stats in `src/data/player.ts`. Adding one needs only the JSON and an icon.
- A performance upgrade has an `effect`. Its numbers are in the JSON, and `src/sim/world.ts` does the work. `adds` names the number that grows with each repeat pick.
- Resistances multiply, so no pile of cards makes the player immune: Hazmat Suit halves elemental damage and buildup, and Rubber Boots slow the buildup alone.
- A card with `boss` helps only against bosses, and its rules are in `src/sim/bosscards.ts`. In a level with a `boss` the last of the three cards is always one of these. No other level offers them.
- Bullet Time counts a roll when a blow, bite or burst would have hurt the player within its `window` had they stood still. A zombie that Bowling Ball knocks down lies there for `KNOCKED_DOWN` seconds, in `src/data/zombies.ts`.
- The picture on each card is `src/assets/icons/<upgrade id>.webp`, about 20 KB each and kept in the repository. `art/icons.py` builds and renders them in Blender: `blender --background --python art/icons.py -- <upgrade id>` redoes one. A test fails if one is missing.
