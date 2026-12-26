# Cinderwake

A real-time strategy game you play with your thumbs. Three original factions, 5 to 10 minute matches, one computer opponent, and no install. It runs in a phone browser, works offline once loaded, and can be added to the home screen.

## Run it

Needs Node 22.18 or newer.

```
npm install
npm run dev        # prints a network address you can open on your phone
npm test           # rules, maps, pathing, replay checks
npm run build      # production files in dist/
npm run smoke      # plays the built game on emulated phones, about a minute (needs Playwright)
                   # add `-- some/folder` to also save full quality pictures, which is slower
npm run balance -- 4 hard   # AI against AI, prints win rates
npm run build:single        # the whole game as one HTML file
node scripts/icons.mjs      # redraws the app icons and the logo
```

To put it on an iPhone home screen, open the hosted page in Safari, tap Share, then Add to Home Screen. On Android and desktop the game shows an Add to phone button when the browser allows it. `dist/` is plain static files, so any static host works.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/sim/data.ts` | Every unit, building, cost and counter. Balance changes happen here. |
| `src/sim/world.ts` | The match itself: orders, combat, economy, fog |
| `src/sim/ai.ts` | The computer opponent |
| `src/sim/map.ts` | Maps, written for one side and rotated for the other |
| `src/render/` | 3D models, ground, effects, camera and drawing, all generated in code |
| `src/ui/` | Touch input, HUD, menus, sound |
| `docs/DESIGN.md` | Design decisions and roadmap |
