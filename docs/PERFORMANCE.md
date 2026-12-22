# Performance report

Measured on 2026-12-22 in headless Chromium with **SwiftShader, a software graphics processor**, so there are no frame-rate figures that apply to real devices. The targets of 60 frames per second on desktop and 30 or more on phones have not been verified.

| Measure | Result |
|---|---|
| Triangles in view at 844 x 390 (low / medium / high) | 737k / 1.49M / 3.09M |
| Game update per frame, excluding rendering | about 0.4 ms |
| Main scripts and styles, gzip | about 0.9 MB |
| Models / textures | 7.8 MB / 3.3 MB |
| Whole build folder (includes offline shader compilers) | 20.7 MB |
| Time to menu, local server, software graphics | about 7 s |
| JavaScript heap at the menu after loading | about 49 MB (excludes graphics memory) |

## What keeps it light

- Plants and rocks are instanced, use distance levels and thin out with distance.
- The scope camera has its own resolution and refresh rate per preset, and renders only while aiming.
- Phones start on Low or Medium, with a capped pixel ratio. Ultra is never chosen automatically.
- Automatic quality lowers render resolution, then the preset, when frames are slow.
- Rendering stops when the page is hidden.

Turn on the performance display in Settings > Graphics to read the frame rate on a real device. An automatic benchmark is not built yet.
