# Pictures made with Bloodshot

[Bloodshot](https://github.com/anomalyco/bloodshot) (MIT, Copyright (c) 2026 Anomaly) is an offline film tool. These are our own scenes for it; the game only ships the pictures.

1. Copy `game_art.blood` and `game_skins.blood` into `src/examples/studies/` of a Bloodshot checkout and build both with `./scripts/bloodshot build <name>`. On Linux set `BLOOD_CC=clang-19` and `BLOODSHOT_TRACE=cpu`.
2. Render into one folder, here `/tmp/art`, always with `--scale 1 --negative --stills /tmp/art/<folder>`:

| Folder | Settings |
| --- | --- |
| `fire_0`, `fire_0.5` | 256x256, frames f0 to f21, `kind=0 start=1.2 step=0.05 spp=8 ground=0` (then `0.5`) |
| `blast_0`, `blast_0.5` | 256x256, f0 to f15, `kind=1 step=0.05 spp=8 ground=0` (then `0.5`) |
| `smoke_c`, `earth_c` | 256x256, f0 to f15, `kind=2` or `kind=3 seed=12 step=0.075`, with `spp=96 ground=0.12 sun=2` |
| `cloud_c` | 512x512, f0 to f7, `kind=4 spp=64 ground=0.12 sun=2` |
| `smoke_m`, `earth_m`, `cloud_m` | as above with `mask=1 sun=0 ground=1` and half the `spp` |

   Relief: `game_skins --set kind=0|1|2 --set spp=24 --size 1024x1024 --scale 1 --still /tmp/art/skin0|1|2.png`.
3. `python3 -I tools/bloodshot/pack.py /tmp/art public/assets/textures` (needs numpy, Pillow and OpenEXR).
