# Known limitations

- **No real devices tested.** Checks ran in Chromium with a software graphics processor, including an emulated iPhone 14. Safari, Android browsers, real frame rates, heat, battery use, touch feel, haptics, motion aiming and physical controllers are unverified. Controller support passed a test with a simulated controller only.
- **WebGPU** was checked by eye on a software adapter only. Phones use WebGL 2.
- **Seven environments, one lane.** They share one lane and the same targets; the land, plants, light and weather differ.
- **Equipment and flight are fictional.** Launcher sights solve their own arc for still air; no value matches a real product.
- **Far peaks** has practice, sandbox, Predators and Siege; the other challenges need the lane and switch place by themselves.
- **On the range only the fort breaks apart**, not the shelter, the hall or the land. The first break costs one frame of about 50 ms on the test machine; real phones are not measured.
- **No hands or body** are shown holding the equipment on the range (Tunnel Front shows them). There is no swimming or free climbing; movement stays inside the range.
- **Textures are WebP and JPEG, not KTX2**, so they use more graphics memory than compressed textures would.
- **The richer mountain surface costs more to draw**: about 1.4 times the frame work of the version before it, measured on a software graphics processor. Its cost on a real phone is unmeasured; automatic resolution lowers the picture size if frames run slow.
- **Fire, blasts, smoke and clouds are flat pictures** made ahead of time that face the player. They do not flow round walls or cast light on each other. In Tunnel Front the finer surfaces cost about 5% more to draw, measured on a software graphics processor.
- **Colour-vision options** change interface and reticle colours, not target paint.
- **Sound is synthesised**, not recorded.
- Photo saving uses the browser download, which some embedded viewers block. Press and hold the picture there.
- The game renders on the player's device and uses its memory, graphics processor and battery.
- There is no built-in benchmark, only a live performance display.
- The animals and bandits have no cast shadow beyond the shadow distance of the graphics preset, no separate fur strands and no finger or face movement. Animals pass through bushes. They are absent from the indoor hall and the arena.
- Fallen bodies follow a simple scripted fall, not a full joint simulation.
- Multiplayer does not exist yet.
- The aim helper assumes the wind holds while the shot flies, so a gust can still move it. It is not offered in challenges.
- The fort stands in the four outdoor mountain and desert places and the night place, not in the indoor hall or arena.

## Tunnel Front

- Never run on a real phone. Checks used a software graphics processor and an emulated iPhone, so its smoothness there is unknown.
- One district so far. All people, forces, places and vehicles are invented; weapon and vehicle behaviour are simple game rules.
- Sounds, including voices, are synthesised. They were checked to play without errors, not judged by ear.
- Walls come down by a simple rule about what carries what, not by real structure. Heaps of rubble are for the eye only: they do not block the way or stop shots, and the oldest disappear.
- Soldiers fall by a scripted motion, not a full joint simulation. Loose parts come only from explosions and very heavy hits, and the blood switch turns them off.
- Teammates travel underground out of sight: they leave by one exit and appear at another.
- No replay or photo mode in this mode, and health, ammunition and mission state are not saved when leaving.
- Far buildings are a plain backdrop, and small gaps can be seen along broken roof edges.
- People in this mode come in four looks, two a side; the range's bandits keep the older bodies. Only the automatic rifle has the richer surface. On phones this mode holds about 120 MB of pictures in graphics memory; on a software graphics processor a frame with eight people close by took about as long as with the single detailed soldier before. Not measured on a real phone.
- The Effekseer explosion is used by one weapon only. With two of them in view a frame took about 36% longer than with the older ones on a software graphics processor (408 against 300 ms), its download is about 0.5 MB compressed, and its memory starts at 34 MB. It has no soft edge where smoke meets the ground. Not measured on a real phone.
