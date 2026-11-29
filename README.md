# Tumble Yard — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/khususcrypto0000-coder/tumble-yard-makefun/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/khususcrypto0000-coder/tumble-yard-makefun/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A 2D physics sandbox you play in the browser: build structures out of
crates, steel beams, balls and wheels, then knock them down with a
wrecking ball, a bomb, or a car launched off a ramp. The physics engine
is hand-written from scratch — gravity, circle/box collisions with
impulse and friction, and distance joints for wheels and chains — in
plain canvas JavaScript, fully offline, no libraries, no network.

## What you can do

- **Build** — place wooden crates, steel beams, bouncy balls and heavy
  wheels from the toolbar, or hold the mouse down to paint parts.
- **Grab & drag** — pick any part up with a springy drag that makes heavy
  pieces feel heavy.
- **Wreck it** — swing the crane's wrecking ball (Space), drop a bomb (B),
  or launch the car off the ramp and watch everything tumble.
- **Score** — the HUD tracks how much of the tower is still standing, so
  every collapse has a number to beat: knock it to 0%, then rebuild it
  taller and try again.

## Scenes

Open the game with a scene query — every scene is deterministic, so the
same link always shows the same yard:

- `?shot=tower` — the crate tower with its flag ball, wrecker ready
- `?shot=play` — the tower mid-collapse after the wrecking ball hits
- `?shot=vehicle` — the car mid-jump off the ramp
- `?shot=build` — an open yard with the build toolbar front and centre

## Controls

| Input | Action |
| --- | --- |
| Mouse click / drag | Place parts, or grab and drag them (Grab tool) |
| `1` / `2` / `3` / `4` | Box / Beam / Ball / Grab tool |
| `Space` | Swing the wrecking ball |
| `B` | Bomb at the pointer |
| `R` | Rebuild the scene |
| `P` | Pause |
| `C` | Clear all parts |

## Run it

No build step, no dependencies, no network requests at all — the game is
plain static files under `game/`. Serve that folder with any static
server and open `game/index.html` in desktop Chrome:

```sh
node serve.ts
# open http://localhost:8080
```

Or serve `game/` with any static file server of your choice.

## Hand in (make.fun)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library.

## Layout

- `game/index.html` — page, toolbar and HUD
- `game/src/physics.js` — rigid-body engine (bodies, collisions, joints)
- `game/src/scenes.js` — tower, wrecker, vehicle and ramp builders
- `game/src/render.js` — canvas art: sky, yard, materials, particles
- `game/src/input.js` — mouse drag/spring, spawning, bombs, keyboard
- `game/src/main.js` — scene picker, game loop, scoring, toolbar wiring
- `screenshots/` — real renders of the game in the browser
- `main.ts` — hand-in program (Node 22, stdlib only)
- `vendor/makefun-game.ts` — make.fun kit library, unchanged

## License

MIT — see `LICENSE`.
