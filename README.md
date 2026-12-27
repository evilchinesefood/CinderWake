# Cinderwake

**[Play Cinderwake in your browser](https://dev.jdayers.com/cinderwake/)** · [Run locally](#run-locally) · [Game design](docs/DESIGN.md)

Cinderwake is a real-time strategy game you can play with your thumbs. Lead a salvage crew, a walking reef or a living choir against the computer. Matches are designed to last 5–10 minutes. Win by destroying every enemy core before you lose your last one.

![Compact vehicles exchange fire with a wave of Bloom fighters on the volcanic ground of The Throat](docs/screenshots/the-throat.webp)

## Your first match

Tap **Play** to jump in, or **Change** to pick from three factions, eight maps and three difficulty levels. For a first match, try **The Compact** on **The Throat** against an **Easy** opponent.

1. **Gather cinder.** Your Haulers gather orange cinder automatically. Open **Train** to add a few more.
2. **Build a Muster Yard.** Train fighters, then tap the yard and tap the ground to set a meeting point. A Bleeder Pump on a blue well supplies ichor for stronger units and upgrades.
3. **Send the army.** Drag **Army** onto the battlefield or the minimap. Your fighters attack along the way. To run past a fight, select them and double-tap open ground.

Drag with one finger to look around and pinch to zoom. Open **How to play** from the pause menu for illustrated controls and a guide to unit counters.

| The Bloom in Pale Hollow | The Choir attacks on The Long Span |
| --- | --- |
| ![Bloom workers carry cinder to a flowering base as more buildings grow on the mire](docs/screenshots/pale-hollow.webp) | ![The Choir fires on a Compact base as night falls](docs/screenshots/the-long-span.webp) |
| Bloom units heal and move faster on the living ground their buildings spread. | Choir units hit harder and take less damage when they stay together. |

## Play offline

Open the [game](https://dev.jdayers.com/cinderwake/) in a browser with WebGL 2. After the first load, it can run offline. On iPhone, use **Share → Add to Home Screen** in Safari. On other devices, choose **Add to phone** when available.

Use **Pause → Save and leave** to put a match away. Return to the same browser and select **Resume**. Your match, medals and record stay in that browser on that device.

## Run locally

Use Node.js 22.18 or newer and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the local address Vite prints, or use the network address on a phone connected to the same network.

| Command | Purpose |
| --- | --- |
| `npm test` | Check game rules, maps, pathfinding and replays. |
| `npm run build` | Type-check and build the static site in `dist/`. |
| `npm run preview` | Serve the production build locally. |
| `npm run build:single` | Bundle the game in `dist-single/index.html`. |
| `npm run balance -- 4 hard` | Run AI matchups across every map. Append `hollow,yards` to limit the run to two maps. |

### Browser checks and screenshots

The optional browser checks and icon generator use Playwright. After `npm ci`, install it locally and run the checks against a fresh build.

```sh
npm install --no-save playwright
npx playwright install chromium
npm run build
npm run smoke
```

Use `npm run smoke -- dist/shots` to capture full-quality screenshots on emulated phones. Run `node scripts/icons.mjs` to regenerate the app icons, logo and menu tile.

### Hosting

Serve the contents of `dist/` over HTTPS for offline support. The build uses relative paths, so it can live in a subdirectory.

For the optional [deployment script](scripts/deploy.sh), set `CINDERWAKE_TARGET` to your rsync destination (`user@host:/path/to/game/`) and configure SSH key access. Set `CINDERWAKE_URL` to your public game URL for verification. It defaults to [the Cinderwake site](https://dev.jdayers.com/cinderwake/). Run `scripts/deploy.sh --check` to preview the transfer, then `scripts/deploy.sh` to publish.

## Code guide

The TypeScript simulation runs at 20 steps per second. Three.js draws the battlefield separately, so tests and balance runs can play full matches without a browser.

| Area | Start here |
| --- | --- |
| Unit costs, buildings and counters | [Game data](src/sim/data.ts) |
| Orders, combat, resources and fog of war | [World](src/sim/world.ts) · [Opponent AI](src/sim/ai.ts) · [Maps](src/sim/map.ts) |
| Models, terrain, lighting and effects | [Renderer](src/render/) |
| Touch controls, menus and sound | [Interface](src/ui/) · [Adaptive music](src/ui/music.ts) |
| Saved matches and medals | [Resume a match](src/ui/keep.ts) · [Player record](src/ui/record.ts) |
