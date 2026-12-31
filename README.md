# Precision Range X

A first-person recreational target range set in an Omani mountain valley, for desktop and mobile browsers. English and Arabic. All targets are paper, steel, clay or wood, and all equipment, projectile movement and readings are fictional game values that must not be used as guidance for real equipment.

Twenty-three invented pieces of equipment (precision, heavy, automatic, scatter, sidearm, launchers, four energy beams, a fire cannon, a house breaker, a cluster shell, a flame stream, an airburst cannon and a hurricane launcher), eleven modes, and eight places: mountain valley, far peaks (only targets 400 m to over 1 km away, across a gorge), desert dunes, Dhofar in Khareef, Jabal Akhdar, a night range, an indoor hall and an arena. Hold fire for automatic equipment. Jars, bottles and drums break, precise hits send targets flying, rocks ricochet, and the best long shots are followed by a slow camera (this can be turned off in Settings). Fictional bandits hold a fort beside the lane, and wolves, hyenas, leopards and lions roam the far slopes; blood and loose parts apply to the animals only and can be turned off in Settings. While aiming, the distance to whatever is under the reticle is shown inside the scope.

**Tunnel Front** is a second, larger mode: an invented resistance fights an invented occupying army in an invented ruined city, moving through tunnels in one unbroken first-person view. Four missions, a free battle, survival waves, a hidden sniper mode fired from one of three hides that nobody ever finds, and a training mode where the player cannot fall. Any round can be played in stealth, where nobody finds or fires at the player, ammunition never ends and reloads take a blink. Eighteen invented weapons can be carried in all of them, and houses break: bullets chip and hole the walls, heavy rounds open gaps, and explosives bring down walls and floors, exposing the soldiers inside. A long-range fire cannon leaves ground that burns and spreads, and the heaviest shell brings down a whole house. A cluster shell scatters charges over a wide area. Tapping any place on the tunnel map makes the fighter run there. It shows combat and has its own content notice.

## Run it

```sh
npm ci
npm run dev            # development server
npm test               # unit tests
npm run build          # type check and release build in dist/
npm run test:e2e       # browser tests (npx playwright install chromium first)
npm run build:preview  # dist-preview/, for hosts without service workers or .glb support
```

Add `?gl` to the address to force WebGL 2. `?test` stops the automatic loop and exposes the game to the browser tests.

## Controls

| | Keyboard and mouse | Controller (Xbox / PlayStation) | Touch |
|---|---|---|---|
| Move, look | WASD, mouse | Sticks | Drag left side, drag right side |
| Aim, fire | Right button, left button | LT, RT / L2, R2 | Eye, target button |
| Zoom | Q, E or wheel | RB / R1 in, D-pad down out | Pinch or plus |
| Hold breath | Shift | LB / L1 | Breath button while aiming |
| Change equipment | G | R3 or menu | Name at the top |
| Reload, stance | R, C | X, B / □, ○ | Buttons |
| Weather meter, rangefinder, chronograph | 1, 2, 3 | D-pad left, up, right | Device button |
| Pause, photo, hide display | Esc, P, H | Menu | Pause button |

Keys can be changed, and touch buttons moved and resized, in Settings. On a phone the movement stick can be moved too, and it steps aside while aiming unless told to stay.

Tunnel Front adds: `1`-`9` and `0` weapons, `F` climb in or out of a tunnel, `M` tunnel map, `T` team orders, `Shift` run (steady the breath while aiming), `C` crouch.

## Documents

[Architecture](docs/ARCHITECTURE.md) · [Assets and licences](docs/ASSETS.md) · [Performance](docs/PERFORMANCE.md) · [Known limitations](docs/LIMITATIONS.md) · [Roadmap](docs/ROADMAP.md) · [Deployment](docs/DEPLOYMENT.md)
