# Architecture

`src/engine/Game.ts` is the application manager. It owns one Babylon.js scene and calls each manager once per frame. React draws only the interface, over the canvas, and talks to the game through two small stores (`core/state.ts`, `core/settings.ts`).

| Folder | Role |
|---|---|
| `sim` | Pure rules with no rendering: projectile, target shapes, weather, terrain height. Unit tested. |
| `world` | Terrain, plants and rocks (instanced), shelter and flags, sky and light, rain and dust. `ShadePlugin` gives every prop the same baked mountain shade as the ground. The mountain surface blends the scanned rock at three sizes with bedding ledges, scree and haze; `noiseTexture` is the one small map behind its variation, the rock tint and the wear on equipment (`equipment/finishPlugin`). |
| `equipment`, `optics` | Fifteen procedural pieces of equipment, poses, heat and mechanics. `ScopeRenderer` draws the scene again from a second camera into a texture shown on the eyepiece. |
| `instruments` | Weather meter, rangefinder and chronograph: 3D bodies, drawn LCDs, pressable keys. |
| `targets`, `modes` | Targets that react and fly off, breakable props, clay thrower, Havok wooden blocks, challenge rules, replay from stored flight paths. |
| `graphics` | Quality presets, post-processing (edge smoothing and sharpening share one pass), automatic resolution and preset reduction. |
| `audio` | All sound is synthesised with Web Audio: effect, environment, interface and music buses with a limiter. |
| `data` | Session history in IndexedDB, statistics, CSV. |
| `ui`, `i18n`, `pwa` | React screens, strings in both languages, service worker client. |

**Projectile rule.** Fixed 1/240 s steps with a constant downward pull, linear slow-down and a push from the simulated wind. The constants are chosen for play and match no real equipment.

**Energy beams.** `Game.beam` walks the sight line in short steps against the same targets, rocks and ground as a projectile, then bursts where it stops. `BeamManager` draws the beam, flash and rings and has no effect on play.

**Rounds.** A target that was hit stays down until `standUp` runs, which only a new round does. When `targetsLeft` reaches zero, a challenge ends early with a bonus for unused shots or seconds, and practice, which has no clock, waits for the New round button. Clay discs are launched continuously and are not counted.

**Fort.** `sim/castle.ts` is one plan used by the ground height, the shot test, the drawing (`CastleManager`) and the painted wooden thief cutouts (`ThiefCrew`), so what is seen is what stops a shot. The cutouts are boards, never people.

**Aim helper.** Practice only. `sim/aim.ts` flies the current equipment's own fictional path again and again until it meets the target, then the HUD draws a ring there. It reads the simulated wind and weather and has no meaning outside the game.

**Renderers.** WebGPU is tried first on desktop and WebGL 2 is used otherwise. Phones start on WebGL 2. Custom shaders are written in GLSL and translated for WebGPU in the browser by self-hosted compilers in `vendor/`.

**Security and privacy.** No accounts, analytics, API keys or third-party requests. A content security policy limits the page to its own files. Motion access is requested only when the player turns on motion aiming. History, settings and the display name stay in the browser and can be deleted in Profile.
