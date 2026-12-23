# Known limitations

- **No real devices tested.** Checks ran in Chromium with a software graphics processor, including an emulated iPhone 14. Safari, Android browsers, real frame rates, heat, battery use, touch feel, haptics, motion aiming and physical controllers are unverified. Controller support passed a test with a simulated controller only.
- **WebGPU** was checked by eye on a software adapter only. Phones use WebGL 2.
- **Seven environments, one lane.** They share one lane and the same targets; the land, plants, light and weather differ.
- **Equipment and flight are fictional.** Launcher sights solve their own arc for still air; no value matches a real product.
- **No hands or body** are shown holding the equipment. There is no swimming or free climbing; movement stays inside the range.
- **Textures are WebP and JPEG, not KTX2**, so they use more graphics memory than compressed textures would.
- **The richer mountain surface costs more to draw**: about 1.4 times the frame work of the version before it, measured on a software graphics processor. Its cost on a real phone is unmeasured; automatic resolution lowers the picture size if frames run slow.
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
