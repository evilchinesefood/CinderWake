# Design

## Decisions

| Question | Choice |
| --- | --- |
| Platform | Phone browser first. The same code can be wrapped for the App Store later. |
| Opponent | AI skirmish. Three difficulty levels, no resource cheating, same fog as the player. |
| Match | 5 to 10 minutes, streamlined economy, five building types |
| Look | Landscape, tilted 3D battlefield in the Blacksite style, dark tone |
| Controls | Tap plus squad buttons |
| Roster | Five fighters and a worker per faction |
| Vision | Fog of war. Enemy buildings you have seen stay marked. |

The world, names, units, art, maps and sound are original to this game.

## Factions

- **The Compact.** Human salvage crews. *Dig In*: units standing still take 25% less damage, and Haulers repair.
- **The Bloom.** A walking reef. *Mire*: buildings spread ground that heals Bloom units and speeds them up. Most units come in batches.
- **The Choir.** Beings made of sound. *Resonance*: nearby allies strengthen each other. Few and costly.

## Counters

A unit deals 50% more damage to the roles it is strong against.

| Role | Strong against | Notes |
| --- | --- | --- |
| Frontline | Raider | Toughest for its cost |
| Ranged | Frontline, Flyer | Can hit flyers |
| Raider | Ranged, Siege, Worker | Fastest |
| Siege | Frontline | Double damage to buildings, splash, cannot hit flyers or anything close |
| Flyer | Siege, Frontline | Ignores terrain, can hit flyers |

The Train cards apply this table to what you have scouted. Up to two cards get a green edge and a small red portrait of the enemy they beat.

## Controls that save taps

- **Repeat.** Every building that can make the unit keeps making it. With several units on repeat they take turns. Repeat waits for cinder and for room under the army cap, skips a unit that lacks ichor, and pauses workers once every nearby cinder patch has two. The computer opponent does not use it.
- **Drag to send.** Dragging from Army or a squad number sends that group to the ground, an enemy or a spot on the minimap. Going back to the buttons cancels.

- **Tap twice for all of a kind.** On a unit it takes every unit of that type on the map, also out of a larger group. On a building it takes every building of that type, and the next tap on the ground sets one gather point for all of them. A gather point can also be set while a building is still going up.
- **Save a squad.** With a new group selected, one Save button appears. After that the slot shows its number and how many units are left. Holding a number replaces the squad.

## Saying what things mean

- **Play starts at once.** The card beside it shows the match it will start, with the last choices. Change opens the full setup.
- **Locked cards.** A card that cannot be used yet shows a lock and the building it needs. Tapping it opens Build and marks that building.
- **Prices.** Cinder is an orange shard and ichor a blue drop everywhere. The part of a price you cannot pay is red, and a refused order shakes the number that is too low.
- **Progress.** A bar along the bottom of a card shows how far the next unit or building is.
- **Resources.** Tapping the numbers at the top says what each one is for and how to get more.
- **How to play.** Pictures for every gesture, and what beats what in the player's own units. It opens from the home screen and from the pause panel.
- **Settings.** The same switches on the home screen and in the pause panel. Leaving a match saves it, so it takes one tap. If the phone refuses to store it, leaving asks first.

## Coming back

- **Resume.** The whole match is written down every ten seconds, on pause, and when the page is hidden or closed (`src/ui/keep.ts`, about 40 KB). The home screen then offers Resume first. Starting a new match asks before dropping it. A save the current version cannot read is thrown away, never half opened.
- **Record.** Wins by faction, fastest wins, the last few matches and twelve medals (`src/ui/record.ts`). A match counts once, when it ends. New medals show on the result screen. Nothing leaves the phone.

The interface must leave at least 85% of the screen to the battlefield with no drawer open, and the smoke test checks it.

## Economy

Cinder is gathered by workers automatically. Ichor comes from a tap building on a well and needs no workers. Cores, halls and forges raise the army cap, so there is no separate supply building. Losing your last core loses the match. A core with no cinder left in reach sifts 2 a second from the ash, so a drained map can still be won. The computer saves that trickle for siege and flyers, which also use up its ichor. It never spends the ichor its forge needs on raiders.

## Technical choices

- **No game engine.** three.js draws the battlefield and everything else is ours. Models, textures, icons and effects are all generated in code, so there are no art files to download.
- **Built for phones.** All units share one material and each model is drawn in a single call however many copies are on screen. Three quality levels exist: the game starts high and steps down by itself if frames run late, or the player can pick one in Settings.
- **The simulation is separate and repeatable.** Fixed 20 steps a second, seeded randomness, and every action is a plain command. That allows headless tests, AI against AI balance runs, and an exact copy of a match that can be put away and opened again.
- **Flow-field pathing.** One path calculation serves every unit going to the same place.

## How it looks

- **Reading a fight.** Units are lit more than the ground, with a bright edge from behind. Paint on the armor itself is blue for you and red for the enemy, whatever the faction. Rings only back that up.
- **Eight places.** `src/render/biome.ts` gives each map its ground, light, air and scenery. The Throat is black rock over live fire, Ossuary Flats is pale silt and giant ribs, The Sump is rust and standing water, Pale Hollow is living ground under giant fungi, Whitefall is snow over blue ice, Breaker Yards is torn ship deck in red dust, The Long Span is violet slate split by a chasm, and The Black Ring is gold sand with black stone rings set into it. Big scenery stands only where nobody can walk.
- **Light that lands.** Crystals, wells, vents, lamps, shots, shells, fire and explosions light the ground and everything near them. Every source is a soft spot in one small picture of the map seen from above (`src/render/glow.ts`), and each surface reads that picture once, so a hundred lights cost no more than one. The biggest three flashes also light things from their real height.
- **Dusk to night.** A match starts in warm late light and is fully dark after seven minutes, while lamps, headlights and gunfire take over. Units keep their bright edges, so a fight reads as well at night. The Nightfall switch in Settings keeps it light. The time comes from the match clock, so a resumed match picks up where it was.
- **Camera.** From afar the view looks steeply down, like a map. Zooming in lowers it toward the horizon, from 54 to 35 degrees. A match opens before any of that starts, so the first view of the base is the same as ever.
- **Damage and wreckage.** Units leave burnt bodies and pieces that bounce and settle. Buildings char, buckle and burn as they lose health, then collapse in stages. All of it is only drawing: the match rules never see it.
- **Marks of battle.** Tracks, footprints, burns and craters are stamped into one texture over the whole map (`src/render/prints.ts`), so they last all match and cost nothing once made. Enemies leave tracks only where you can see them.
- **Upgrades.** Fighters wear their level: extra plates and longer guns first, then lit crests and more parts. Workers do not change.
- **The ending.** The view flies to the last core, slows down while it collapses, and the losing side goes dark from the middle outward. A tap skips it. People whose device asks for less motion get a cut instead of the flight.
- **Bases.** Compact ground is plated, Choir ground is laid with carved stone, Bloom ground is mire. Cranes run and lamps brighten while a building works, and its door opens when a unit comes out. As the base grows it fills in: lamps and crates in the corners of buildings, and pipes, roots or stone links from one building to the next (`src/render/dress.ts`). Anything tall stands inside a building's own square, where nobody can walk, so it never gets in the way. Enemy bases show only what you have scouted.
- **Weather.** Embers, dust or drizzle, low mist, slow cloud shadows and heat shimmer. Mist, cloud shadows and shimmer are skipped on the light setting.
- **Rough weather.** Each map has a second version, picked under the map: an eruption, a dust storm, a night downpour, a spore bloom, a blizzard, a rust storm, a gale or a sandstorm. It changes light, ground, sky, air and sound, never the rules. Lightning is soft and at least nine seconds apart, and is off for people whose device asks for less motion.
- **Menus.** The home screen is a live camp of the faction and map you picked last. A device too slow for it gets a still picture. Browsers without 3D get a painted one.
- **App icon.** A burning cinder shard in front of the eclipse. `scripts/icons.mjs` draws one picture and cuts every size from it: a full square for iPhone, a rounded one for desktop, one with a safe margin for Android shapes, a flat one for tinted icons, and a small mark for the browser tab and the home screen.
- **Shake.** Big blasts shake the view a little. It can be turned off in Settings, and starts off for people whose device asks for less motion.

## Maps

| Map | Size | Plays like |
| --- | --- | --- |
| The Throat | Medium | Two wide lanes, good first map |
| Ossuary Flats | Medium | Open ground |
| The Sump | Medium | Broken up by water and wreckage |
| Pale Hollow | Small | Close quarters, early fights |
| Whitefall | Medium | A broken ridge with gaps to hold |
| Breaker Yards | Large | Five cinder fields a side, longer matches |
| The Long Span | Medium | A chasm down the middle. One wide bridge, a thin ledge at each end, and flyers cross anywhere |
| The Black Ring | Medium | One huge open field in the middle, with thin paths around it |

Chasms and bridges are part of the map format (`gaps` and `decks` in `src/sim/map.ts`). Nothing can be built on a bridge, so it can never be walled off.

## Music

Written while you play (`src/ui/music.ts`), so there is nothing to download. It has three levels: calm while you build, tense when enemies are close, and full once shots are traded. Changes land on a beat and it cools down a few seconds after the last shot. Each faction leads with its own voice. It has its own switch in Settings.

## Art direction samples

Blacksite was chosen and is what the game now looks like. These are the original mockups, each showing the same battle built from the same original 3D models. Render them again with `node art/shoot.mjs`.

1. [Forged Neon](art/1-forged-neon.jpg): night, dark metal, glowing edges
2. [Ember Dusk](art/2-ember-dusk.jpg): low sun, worn paint, real shadows
3. [Ash and Ink](art/3-ash-and-ink.jpg): flat color, ink outlines, graphic novel feel

Second round, reworking sample 1 with a closer, lower camera:

4. [Blacksite](art/4-blacksite.jpg): no neon outlines, worn metal, cold floodlight, light only from engines, weapons and fire
5. [Signal](art/5-signal.jpg): keeps the glowing edges, with richer color and calmer ground

## Balance method

`npm run balance` plays every pairing on every map from both sides. Targets: each faction wins 45 to 55% overall, no single pairing beyond 60%, no side of a map favored, no unfinished matches, and each difficulty beating the one below. A dozen matches per faction says very little: the same map can read 25% one time and 42% the next. Judge a map on at least 100 matches per faction, with new seeds after every change. If one faction does well on some maps and badly on others, look at the computer player first. For a long time it spent the ichor meant for its forge on raiders, and tiny differences in a layout decided which faction got its forge half a minute late. Once every opening ran the same everywhere, one small change to unit health evened out all eight maps. Bases must sit on half tiles (9.5, not 9), or the two sides do not mirror exactly. This measures AI play only. Human play will need its own adjustments.

## Roadmap

1. Playtest on real phones, then adjust controls and Easy difficulty
2. App Store build through Capacitor (needs a Mac with Xcode and an Apple developer account)
