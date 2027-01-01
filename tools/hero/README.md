# The detailed figures of Tunnel Front

Builds the soldiers, the city's defenders and the player's own arms: `hero.json`, `fighter.json`, `hands.json` in `public/assets/models`, each with one colour and one relief picture (`*_c`, `*_n`). Runs offline with Blender as a Python module (`bpy`), numpy and Pillow; nothing here ships with the game.

Two looks share each picture: soldier with bare face and pack, or with a knitted mask; defender with the keffiyeh over the face, or wound round the head.

In a work folder outside the repository, with the MakeHuman skin picture in `src/`:

1. `node tools/hero/body.mjs body.json 4` writes the bare body from the MakeHuman CC0 base mesh (4 for the soldiers, 6 for the defenders and the arms).
2. `cloth.py body.json s1.blend` drapes jacket and trousers with the cloth solver (about 7 minutes).
3. `gear.py`, `front.py` or `hands.py` `body.json s1.blend src s2.blend` adds everything worn over them. `kit.py`, `rig.py` and `lower.py` hold what they share.
4. `bake.py body.json s2.blend src 2048 bake army|front|hands` paints (`paint.py`), makes the light copies and bakes relief, colour, roughness and shade. The arms use 1024.
5. `export.py body.json bake army|front|hands <public/assets> 2048` packs the looks, their far copies and the pictures, with half-size pictures for phones.

`gait.py` turns the CMU motion recordings into `src/sim/gait.ts`; `bvh.py` reads them. Uniform, camouflage, weave and gear are invented.
