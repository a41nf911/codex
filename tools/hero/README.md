# The detailed soldier

Builds `public/assets/models/hero.json` and the `hero_c` / `hero_n` textures used for soldiers of look 0 in Tunnel Front. Runs offline with Blender as a Python module (`bpy`), numpy and Pillow; nothing here ships with the game.

Work folder (here `W`, outside the repository):

1. `node tools/hero/body.mjs` writes `W/body.json`, the bare body, from the MakeHuman CC0 base mesh.
2. `cloth.py` drapes jacket and trousers with the cloth solver (about 7 minutes): `W/s1.blend`.
3. `gear.py` adds vest, pack, helmet, gloves and boots: `W/s2.blend`.
4. `bake.py` paints everything, makes the light copies and bakes relief, colour, roughness and shade into `W/bake`.
5. `export.py body.json bake <fighters.json> <public/assets> 2048` packs the mesh, a far copy and the textures, with half-size textures for phones.

`gait.py` turns the CMU motion recordings into `src/sim/gait.ts`; `bvh.py` reads them. Uniform, camouflage and gear are invented.
