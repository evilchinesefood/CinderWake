# Cinderwake

A real-time strategy game you play with your thumbs. Three original factions, 5 to 10 minute matches, one computer opponent, and no install. Eight maps, music that follows the fight, medals, and a match that waits for you if you close it. It runs in a phone browser, works offline once loaded, and can be added to the home screen.

## Run it

Needs Node 22.18 or newer.

```
npm install
npm run dev        # prints a network address you can open on your phone
npm test           # rules, maps, pathing, replay checks
npm run build      # production files in dist/
npm run smoke      # plays the built game on emulated phones, about a minute (needs Playwright)
                   # add `-- some/folder` to also save full quality pictures, which is slower
npm run balance -- 4 hard   # AI against AI, prints win rates. Add map names to test only those: `-- 6 hard hollow,yards`
npm run build:single        # the whole game as one HTML file
node scripts/icons.mjs      # redraws the app icons, the logo and the website menu tile
scripts/deploy.sh           # tests, builds and uploads to dev.jdayers.com/cinderwake/ (needs the server's SSH key)
                            # add `--check` to only list what would be uploaded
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
| `src/ui/music.ts` | The music, written note by note while you play |
| `src/ui/keep.ts`, `src/ui/record.ts` | The match you left, and the matches you finished. Both stay on the phone. |
| `docs/DESIGN.md` | Design decisions and roadmap |
