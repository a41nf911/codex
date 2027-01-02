# The Effekseer explosion

[Effekseer](https://github.com/effekseer/Effekseer) (MIT, Copyright (c) Effekseer Project) plays one explosion in Tunnel Front: the rocket launcher's. `src/world/Boom.ts` loads the WebGL runtime 1.80.8 from `public/assets/effekseer/` (taken unchanged from the official release, with its licence) and draws it into the scene. WebGPU, a failed download, and "reduce motion" all fall back to the older explosion.

`Program.cs` is our own effect, written with the editor's own library instead of its window, so it can be rebuilt without a screen. It uses the film strips made for the game (`fx_smoke`, `fx_blast`) and one small glow (`fx_spark`).

1. Build `Dev/Editor/EffekseerCore` from the Effekseer sources with `dotnet build -c Release -o <core>`.
2. `dotnet build -p:CoreDir=<core> -o /tmp/effects` here.
3. `dotnet /tmp/effects/effects.dll public/assets/effekseer/blast.json`

Keep "flipbook interpolation" and the other advanced options off: with them every dot runs a far heavier shader.
