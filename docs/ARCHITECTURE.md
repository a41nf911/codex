# Architecture

`src/engine/Game.ts` is the application manager. It owns one Babylon.js scene and calls each manager once per frame. React draws only the interface, over the canvas, and talks to the game through two small stores (`core/state.ts`, `core/settings.ts`).

| Folder | Role |
|---|---|
| `sim` | Pure rules with no rendering: projectile, target shapes, weather, terrain height. Unit tested. |
| `world` | Terrain, plants and rocks (instanced), shelter and flags, sky and light, rain and dust. `ShadePlugin` gives every prop the same baked mountain shade as the ground. The mountain surface blends the scanned rock at three sizes with bedding ledges, scree and haze; `noiseTexture` is the one small map behind its variation, the rock tint and the wear on equipment (`equipment/finishPlugin`). |
| `equipment`, `optics` | Twenty procedural pieces of equipment, poses, heat and mechanics. `ScopeRenderer` draws the scene again from a second camera into a texture shown on the eyepiece. |
| `instruments` | Weather meter, rangefinder and chronograph: 3D bodies, drawn LCDs, pressable keys. |
| `targets`, `modes` | Targets that react and fly off, breakable props, clay thrower, Havok wooden blocks, challenge rules, replay from stored flight paths. |
| `graphics` | Quality presets, post-processing (edge smoothing and sharpening share one pass), automatic resolution and preset reduction. |
| `audio` | All sound is synthesised with Web Audio: effect, environment, interface and music buses with a limiter. |
| `data` | Session history in IndexedDB, statistics, CSV. |
| `ui`, `i18n`, `pwa` | React screens, strings in both languages, service worker client. |

**Projectile rule.** Fixed 1/240 s steps with a constant downward pull, linear slow-down and a push from the simulated wind. The constants are chosen for play and match no real equipment.

**Energy beams.** `Game.beam` walks the sight line in short steps against the same targets, rocks and ground as a projectile, then bursts where it stops. `BeamManager` draws the beam, flash and rings and has no effect on play.

**Rounds.** A target that was hit stays down until `standUp` runs, which only a new round does. When `targetsLeft` reaches zero, a challenge ends early with a bonus for unused shots or seconds, and practice, which has no clock, waits for the New round button. Clay discs are launched continuously and are not counted.

**Fort.** `sim/castle.ts` is one plan used by the ground height, the shot test, the drawing (`CastleManager`) and the bandits (`ThiefCrew`), so what is seen is what stops a shot. The bandits are invented characters. A hit makes one fall loose; there is no blood and nothing comes off.

**Fort coming apart.** `sim/breach.ts` cuts the fort's walls into pieces about a metre wide. A burst or enough rounds remove pieces, `settle` lets go of what nothing carries, and the towers lose height in steps. `CastleManager` swaps the one large mesh for six parts at the first break and redraws only parts that changed. A bandit whose footing goes falls with it. `freshRound` restores everything.

**Gangs of the far peaks.** `Raiders` wears the bodies of `ThiefCrew` and walks the places `spots` finds. Each gang follows a leader who picks a nearer place every time, hides between moves and runs when `Game.alarm` reports a strike close by. No blood, and nobody returns in the same round. They stay away from challenges that do not count bandits.

**Airburst cannon.** `barad` lays each shell above and just short of whatever the sight rests on (`Game.arc`, `Arsenal.rise`), so it bursts in the air. `world/Hail` draws the splinters in one call and then asks for a single sweep of the whole circle, which keeps rapid fire cheap. The circle is twice the area of the widest other weapon; `arms.spec` measures both. In Tunnel Front a roof or a wall protects, and the player's own side is spared (`War.shower`). One splinter in three tears the ground: `world/Craters` keeps every crater of the round in one mesh (90 on phones, 160 elsewhere), and a strike on an old crater widens it. The drawn ground itself is not cut, so the bowl is a low rim round a dark floor, higher on the far side; it does not change where shots land or feet stand. `world/Pyres` keeps a fire in every crater for the round: a loop of flame drawn once at start, shown on upright cards in five meshes and one of smoke, with no particles. These fires are for show and harm nobody; those of the fire cannon do.

**Hurricane launcher.** `isar` fires a fast rocket. `world/Cyclone` draws the turning wind behind it and the whirlwind where it lands, both worked out from the time alone. The wind throws down what stands within a few metres of the path (`Game.brush`, `War.gust`), and the whirlwind asks for three sweeps (`onPull`). In Tunnel Front walls protect from the wind and the player's own side is spared by it, though not by the blast itself.

**One explosion by Effekseer.** In Tunnel Front on WebGL 2 the rocket launcher's explosion is played by `world/Boom`, which draws the Effekseer runtime into the scene after the solid and see-through meshes, then tells the engine to forget its cached state. Everything else uses the engine's own particles. See `tools/effekseer`.

**Pictures traced ahead of time.** `world/plates` loads small film strips of fire, a blast, smoke and thrown-up earth, a sheet of clouds, and a repeating close-up of fur, weave and cast grain, all made with `tools/bloodshot`. Particles play the strips, `skyModel` sets the clouds round the horizon, and `Puppet`, `finishPlugin` and `FrontLight` bend light with the relief or weather the walls. Nothing is simulated or traced while playing.

**Flame stream.** `tinnin` sends ordinary projectiles, many a second; `world/FlameJet` draws ribbons through them, and `Wildfire` or `Blaze` keep the ground burning where they land.

**Sound under load.** An explosion is mixed once with `OfflineAudioContext` and then played as one source. `AudioManager.most` caps live sources (84 on phones), only a few use HRTF, finished ones are disconnected in `tend`, and a stopped or broken audio context is started again or rebuilt.

**Far peaks.** Land 6 in `sim/terrain.ts` has a shelf, a gorge and long slopes, and no lane. Fixtures of the lane are built once with `onLane` and hidden by `Game.laneShown`. `peakPlaces` finds visible ledges for the drums; `spots` does the same for the animals. Sights set themselves for the distance (`Game.ranged`), scopes magnify 3.4 times more and rounds fly faster (`haste`); all of it is a game rule. Challenges that need the lane move back to the mountain valley.

**Weapons shared with Tunnel Front.** `lahab`, `haddad` and `wabil` reuse shapes already in the catalogue (`base`). `Wildfire` keeps their burning ground, and `Game.scatter` and `rain` let cluster charges go off one after another. With `endless`, reloads take 0.28 s and a challenge result is marked `eased` and not kept as a best.

**Living targets.** `tools/creatures` sculpts the animals from distance fields and dresses a public-domain body for the bandits, then packs them into `public/assets/models/beasts.json` and `people.json`. `sim/pose.ts` works out every joint from speed, stride and mood with plain numbers, so feet can be tested without drawing. `world/Puppet.ts` writes the result into bones and adds the coat in the shader without new textures. `sim/beasts.ts` finds ground that is level enough, in clear sight and out of the lane; `targets/BeastPack.ts` makes the animals roam, flee, fall and, with the setting on, come apart. Far things stand on `shownHeight`, the surface actually drawn, because distant triangles are wide.

**Launchers.** The rocket flies almost flat. The mortar takes the higher of the two arcs (`highLift`) under the game's own invented pull. Rounds go off when they pass close to a drum or an animal.

**Aim helper.** Practice only. `sim/aim.ts` flies the current equipment's own fictional path again and again until it meets the target, then the HUD draws a ring there. It reads the simulated wind and weather and has no meaning outside the game.

**Renderers.** WebGPU is tried first on desktop and WebGL 2 is used otherwise. Phones start on WebGL 2. Custom shaders are written in GLSL and translated for WebGPU in the browser by self-hosted compilers in `vendor/`.

**Security and privacy.** No accounts, analytics, API keys or third-party requests. A content security policy limits the page to its own files. Motion access is requested only when the player turns on motion aiming. History, settings and the display name stay in the browser and can be deleted in Profile.

## Tunnel Front (`src/front/`)

`game.world` says which of the two games is alive. `main.tsx` disposes of one before it starts the other, so a phone never holds both. `FrontGame` owns the frame; the screens are in `src/ui/front/` and load on demand.

- **Plan.** `plan.ts` is the one description of the district: walls, floors, tunnels, exits, props. Drawing (`TownView`, `build`), collisions, sight lines, shots and the map all read it, so a wall that is opened is open for everyone.
- **Going to a place on the map.** `Guide` plans legs over the street grid, the shafts and slopes, the tunnels, and the stairs of the houses, then only says which way to walk: `Walker` still does the moving, so nothing is cut. Without progress it plans again, and gives up after a few tries. The movement stick takes over at once.
- **Cluster shell.** `Arsenal.scatter` throws small charges, capped in number, and `rain` lets one go off at a time, 0.05 s apart.
- **Reinforcements.** `War.arrive` sends up to twelve at once in groups through different `GATES`, spread round the player and out of sight. However many there are, `War.shoot` lets only a few fire at the player together.
- **Helicopters.** `Campaign.bring` queues them and `Machines.lift` picks an open street the player can see. `Machines.carry` flies them in, lowers the crew on ropes (`War.lower`) and flies them out. One shot down takes whoever is still aboard with it (`Machines.lost`). They carry no weapons.
- **Stealth.** `war.player.hidden` keeps the player out of every search, by foot, vehicle or drone, and out of the line of fire. Shots send soldiers looking in the wrong places. `War.vanish` applies it in the middle of a round. The hidden sniper always plays this way. Unseen rounds also set `gear.quick`, which shortens reloads and stops overheating, and keep the spare rounds full.
- **Destruction.** Walls and floors are sheets of cells. `Town.strike` and `Town.breach` open them, `Town.settle` lets go of what nothing carries any more, and `Ruin` turns that into falling blocks, dust, heaps and harm. A broken wall is drawn by itself (`TownView`) until it has been left alone, so its whole block is not made anew for every shot. Stairs and the sniper's hide never fall. `Ruin.raze` sets charges along the ground floor for the house breaker, spread over about two seconds so that no frame carries the whole fall.
- **Fire.** `Blaze` keeps a small, capped set of burning places that creep over open ground, wear crates and harm those standing in them. `Fires` draws them all with one particle system.
- **Rules without drawing.** `War` (soldiers, senses, exits), `Machines` (vehicles), `Walker` (the player's body) and `Campaign` (missions) run in unit tests without a scene.
- **Drawing.** `Troops` and `hold` pose the people, `Self` the player's own arms, `MachineView` the vehicles, `Arsenal` what happens after the trigger, `Fires` smoke and flame.
- **Light.** `light.ts` replaces the range's shading plugin: light baked per corner, plus a probe that opens and closes the eye between tunnel and daylight.
- **Words.** `words.ts` holds every line in English and Arabic; a unit test fails if a mission uses one that is missing.

### Detailed people and recorded gait

`Troops` loads two sets, `hero.json` (soldiers) and `fighter.json` (defenders), of two looks each; the looks of a set share one colour picture (sheen in alpha) and one relief picture, and differ in what they wear and in vertex tints. About 13,000 to 16,000 triangles near by, 3,000 to 3,800 beyond 16 m (further through a scope). Loose pieces are cut from the far copy. `Self` uses `hands.json` for the player's arms, one side mirrored in the picture, and a defender's legs. `pose.ts` plays the recorded cycles in `gait.ts` when `ManMove.stride` is set, blending walk and run by speed. The tools are in `tools/hero`.

### Surface of the automatic rifle

`equipment/shade.ts` fills a small 3D grid with the finished model once, when it is first held. `FinishPlugin` reads it to darken creases, rub true corners bright and leave dust where it settles. It changes the surface only, never the shape.
