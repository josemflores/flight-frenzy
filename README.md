# Flight Frenzy

A sprite-stacked, 16-bit style stunt flying game for the browser. Fly a tired little trainer through
rings, chain tricks for score, cash in at the hangar, and see how many random courses you survive.

No engine, no image files, no audio files: art, sound and levels are all generated in code.
The whole game is one HTML file of about 75 KB (33 KB gzipped).

## Play

Open `dist/index.html` in a desktop browser (WebGL 2: any current Chrome, Edge, Firefox or Safari).

| Key | Does |
| --- | --- |
| Arrows / WASD | Steer |
| Q / E | Tap: barrel roll. Hold: knife edge (narrow enough for tight gates) |
| Space | Loop. With down held: outside loop |
| F (hold) | Fly inverted |
| Shift | Boost |
| P / Esc, M | Pause, mute |

Gamepads work too: stick, A loop, X inverted, LB/RB roll, RT boost.

**Scoring.** Rings and tricks build a chain, `points x multiplier`. It banks when you pause or miss a ring,
and it is lost if you crash. Speed raises trick value, repeats lower it, and variety grows the multiplier.
Green rings refill boost, blue rings sit in narrow gates, pink rings move.

## Develop

```bash
npm install
npm run dev     # http://localhost:8000, plain ES modules, no build step needed
npm test        # trick checks, then a bot flies 480 random courses
npm run build   # writes dist/index.html (generated: do not edit by hand)
```

Open the page with `#dev` on the URL to get a `dev` object in the console (`dev.load(12); dev.takeOff()`).

| File | What it holds |
| --- | --- |
| `src/voxel.js` | Sprite stacking: voxel grids cut into slices on three axes, packed into one atlas |
| `src/models.js` | Palette and every model |
| `src/render.js` | WebGL 2 renderer: instanced stacks, ground, sky, outline + dither pass, UI quads |
| `src/level.js` | Course generator and the difficulty curve (`tuning`) |
| `src/sim.js` | Flight, tricks, scoring, collisions. No DOM or GL |
| `src/planes.js` | Plane stats and prices |
| `src/main.js` | Game states, cameras, menus, HUD |
| `src/input.js` | Keyboard, mouse and gamepad all write to one `inp` object |
| `src/audio.js`, `src/fx.js`, `src/ui.js`, `src/font.js`, `src/save.js` | Synth, particles, pixel UI, font, save data |

**Going mobile later:** add a touch source in `src/input.js` that fills the same `inp` fields. The simulation
and renderer do not care where input comes from, and the picture is drawn at about 270 lines on any screen.
