# Flight Frenzy

A sprite-stacked, 16-bit style stunt flying game for the browser. Fly a tired little trainer through
rings, chain tricks for score, cash in at the hangar, and see how many random courses you survive.

No engine, no image files, no audio files: art, sound and levels are all generated in code.
The whole game is one HTML file of about 93 KB (40 KB gzipped).

## Play

Open `dist/index.html` in a desktop browser (WebGL 2: any current Chrome, Edge, Firefox or Safari).

**Normal mode** gives you the whole plane:

| Key | Does |
| --- | --- |
| W / S | Pitch: nose up / nose down. "W key" in the menu swaps them |
| A / D | Yaw: turn left / right |
| Left / Right arrows | Roll. Hold to go all the way round. Up / Down also pitch |
| Shift / Space | Boost / air brake |
| Mouse | Look around. Wheel zooms, C puts the view back behind the plane |
| P / Esc, M | Pause, mute |

The view drifts back by itself after a moment; hold a mouse button to keep it. "Camera" in
the pause menu makes it stay put. Gamepads work too: left stick is pitch and yaw, right stick looks, LB/RB roll, RT boost, LT brake.

**Easy mode** ("Mode" in the main menu) flies the plane for you. It takes off and levels out by itself, cannot hit
the ground or leave the course, and the camera stays locked on behind. Courses, scoring and planes are the same;
the best score is kept separately.

| Key | Does |
| --- | --- |
| W A S D | Steer |
| Left / Right arrows | Tap: barrel roll. Hold: knife edge |
| Space | Loop. With the nose down: outside loop |
| F (hold) | Fly inverted |
| Shift | Boost |

"Roll with", in the main and pause menus, changes what rolls the plane:

| Roll with | Rolls the plane | Looks around |
| --- | --- | --- |
| Arrows (default) | Left / Right arrows | Mouse |
| Mouse | Swiping left / right: the further you swipe, the further it rolls | Arrow keys |
| Q / E | Q and E | Mouse |

**Flying (normal mode).** Pitch, yaw and roll are separate: each pair of keys turns the plane about one axis and nothing else.
A full roll has some friction at the end: let go anywhere near level and the wings catch there.
There are no trick buttons. The game watches the path you actually fly and names what it sees: aileron, barrel
and multiple rolls, loops, outside and corkscrew loops, Immelmann, split-S, knife edge, inverted, low pass, touch
and go, near misses.

**Crashing.** Shallow ground and water contact bounces, trees brush past, and a wingtip clip only costs speed.
A steep dive into the ground or flying squarely into something costs a heart and the chain. Two hearts come back
after each level.

**Matching rings.** About a third of the rings are purple (or blue, in narrow gates) and show the outline of a plane: on
its left or right side, or upside down from level 2. Fly through at that angle and you get the big points. The outline turns green
when your angle counts, and the dial at the bottom right shows the same target. Within about 40 degrees is enough,
within 15 is a PERFECT. The wings have to be held there: spinning through does not count.

**Scoring.** Rings and tricks build a chain, `points x multiplier`. The bar under it runs down only while you are not
doing a trick, and waits while one is in progress. When it runs out the chain is banked. A missed ring does
not end it; a crash loses it. Free tricks are a bonus, not a living: each repeat of the same kind pays half as much, and
from the third on it no longer feeds the bar or the multiplier. Matching a ring or entering a stunt zone freshens them up again.
Medals depend on how many rings and outlines the course has. Green rings refill boost, pink rings move.

## Develop

```bash
npm install
npm run dev     # http://localhost:8000, plain ES modules, no build step needed
npm test        # control and trick checks, then keyboard-only pilots fly 1,920 random courses
npm run build   # writes dist/index.html (generated: do not edit by hand)
```

Open the page with `#dev` on the URL to get a `dev` object in the console (`dev.load(12); dev.takeOff()`).

| File | What it holds |
| --- | --- |
| `src/voxel.js` | Sprite stacking: voxel grids cut into slices on three axes, packed into one atlas |
| `src/models.js` | Palette and every model |
| `src/render.js` | WebGL 2 renderer: instanced stacks, ground, sky, outline + dither pass, UI quads |
| `src/level.js` | Course generator and the difficulty curve (`tuning`) |
| `src/sim.js` | Flight model, trick spotting, scoring, collisions. No DOM or GL |
| `src/easy.js` | Easy mode: replaces only how the plane moves, on top of `sim.js` |
| `src/attitude.js` | Rotation maths shared by the simulation and the renderer |
| `src/planes.js` | Plane stats and prices |
| `src/main.js` | Game states, cameras, menus, HUD |
| `src/input.js` | Keyboard, mouse and gamepad all write to one `inp` object |
| `src/audio.js`, `src/fx.js`, `src/ui.js`, `src/font.js`, `src/save.js` | Synth, particles, pixel UI, font, save data |

**Going mobile later:** add a touch source in `src/input.js` that fills the same `inp` fields. The simulation
and renderer do not care where input comes from, and the picture is drawn at about 270 lines on any screen.
