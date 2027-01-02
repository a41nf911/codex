// Our own explosion for the Effekseer runtime, written out as two small files: what glows, and what smokes.
// Sizes are for a blast of one metre; the game scales them. Time is in frames of 1/60 s.
using Effekseer;
using Effekseer.Data;
using V = Effekseer.Data.Value;
using RC = Effekseer.Data.RendererCommonValues;
using RV = Effekseer.Data.RendererValues;

// effects.dll <file to write>
// The tool only needs to know how large the pictures are, so it gets empty ones: the game brings its own (fx_*.webp).
string dir = Path.Combine(Path.GetTempPath(), "fx"); Directory.CreateDirectory(dir);
foreach (var (n, side) in new[] { ("fx_smoke", 1024), ("fx_blast", 1024), ("fx_spark", 64) }) { byte[] b = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, (byte)(side >> 8), (byte)side, 0, 0, (byte)(side >> 8), (byte)side, 8, 6, 0, 0, 0, 0, 0, 0, 0]; File.WriteAllBytes(Path.Combine(dir, n + ".png"), b); }
var made = new Dictionary<string, string>();
Core.Initialize("en");

void R(V.FloatWithRandom v, double a, double b) { v.SetMin((float)Math.Min(a, b)); v.SetMax((float)Math.Max(a, b)); v.SetMin((float)Math.Min(a, b)); }
void I(V.IntWithRandom v, int a, int b) { v.SetMin(a); v.SetMax(b); v.SetMin(a); }

Node Layer(NodeBase to, string name, int count, (int a, int b) life, double every = 0.00001, double delayA = 0, double delayB = 0) {
  var n = to.AddChild(); n.Name.SetValue(name); var c = n.CommonValues;
  c.MaxGeneration.Value.SetValue(count); I(c.Life, life.a, life.b); R(c.Generation.GenerationTime, every, every); R(c.Generation.GenerationTimeOffset, delayA, delayB);
  return n;
}
// A moving picture from one of the sheets, sixteen moments each. Blending one moment into the next looks the same
// here and made a frame with two blasts almost three times as slow, so it stays off.
void Sheet(Node n, string file, int frames, int last, AlphaBlendType how, double glow = 1) {
  var r = n.RendererCommonValues; r.ColorTexture.SetAbsolutePath(Path.Combine(dir, file)); r.AlphaBlend.SetValue(how); r.EmissiveScaling.SetValue((float)glow); r.Wrap.SetValue(RC.WrapType.Clamp);
  if (frames > 0) { r.UV.SetValue(RC.UVType.Animation); var a = r.UVAnimation.AnimationParams; a.Start.X.SetValue(0); a.Start.Y.SetValue(0); a.Size.X.SetValue(256); a.Size.Y.SetValue(256); a.FrameLength.Value.SetValue(frames); a.FrameLength.Infinite.SetValue(false); a.FrameCountX.SetValue(4); a.FrameCountY.SetValue(4); a.LoopType.SetValue(RC.LoopType.Once); I(a.StartSheet, 0, last); r.UVAnimation.FlipbookInterpolationType.SetValue(RC.FlipbookInterpolationType.None); }
  r.UVFlipHorizontalProbability.SetValue(frames > 0 ? 50 : 0);
}
void Colour(Node n, (double t, int r, int g, int b)[] c, (double t, double a)[] al) {
  var g = new V.Gradient.State { ColorMarkers = c.Select(k => new V.Gradient.ColorMarker { Position = (float)k.t, ColorR = k.r / 255f, ColorG = k.g / 255f, ColorB = k.b / 255f, Intensity = 1 }).ToArray(), AlphaMarkers = al.Select(k => new V.Gradient.AlphaMarker { Position = (float)k.t, Alpha = (float)k.a }).ToArray() };
  n.DrawingValues.ColorAll.Type.SetValue(StandardColorType.Gradient); n.DrawingValues.ColorAll.Gradient.SetValue(g);
}
void Grow(Node n, (double a, double b) from, (double a, double b) to, EasingType e = EasingType.EaseOutCubic) {
  var s = n.ScalingValues; s.Type.SetValue(ScaleValues.ParamaterType.SingleEasing); R(s.SingleEasing.Start, from.a, from.b); R(s.SingleEasing.End, to.a, to.b); s.SingleEasing.Type.SetValue(e);
}
void Spin(Node n, double speed) { var r = n.RotationValues; r.Type.SetValue(RotationValues.ParamaterType.PVA); R(r.PVA.Rotation.Z, -180, 180); R(r.PVA.Velocity.Z, -speed, speed); n.DrawingValues.Sprite.Billboard.SetValue(RV.BillboardType.RotatedBillboard); }
// Out of a ball or along a ring, fast at first and then hanging in the air.
void Fly(Node n, (double a, double b) x, (double a, double b) y, (double a, double b) z, EasingType e = EasingType.EaseOutCubic) {
  var l = n.LocationValues; l.Type.SetValue(LocationValues.ParamaterType.Easing); R(l.Easing.End.X, x.a, x.b); R(l.Easing.End.Y, y.a, y.b); R(l.Easing.End.Z, z.a, z.b); l.Easing.Type.SetValue(e);
}
void Throw(Node n, double flat, double upA, double upB, double fall) {
  var l = n.LocationValues; l.Type.SetValue(LocationValues.ParamaterType.PVA); R(l.PVA.Velocity.X, -flat, flat); R(l.PVA.Velocity.Z, -flat, flat); R(l.PVA.Velocity.Y, upA, upB); R(l.PVA.Acceleration.Y, -fall, -fall);
}
void Save(string name) {
  // The tool puts an empty node first in every new effect.
  Core.Root.RemoveChild(Core.Root.Children[0]); var b = new Effekseer.Binary.Exporter().Export(Core.Root, 1); made[name] = Convert.ToBase64String(b); Console.WriteLine($"{name} {b.Length} bytes");
}

// ---- smoke and dust, drawn first -------------------------------------------------
Core.New();
{
  // Dust that runs out along the ground.
  var n = Layer(Core.Root, "skirt", 16, (110, 190)); var g = n.GenerationLocationValues; g.Type.SetValue(GenerationLocationValues.ParameterType.Circle); g.EffectsRotation.SetValue(true); R(g.Circle.Radius, 0.1, 0.5); g.Circle.Division.SetValue(16); g.Circle.Type.SetValue(GenerationLocationValues.CircleType.Order); R(g.Circle.AngleNoize, -14, 14);
  Fly(n, (1.2, 2.9), (0.35, 0.75), (0, 0), EasingType.EaseOutQuartic); Spin(n, 0.35); Grow(n, (0.5, 0.8), (1.5, 2.4)); Sheet(n, "fx_smoke.png", 12, 4, AlphaBlendType.Blend);
  Colour(n, [(0, 205, 172, 132), (1, 178, 156, 130)], [(0, 0), (0.06, 0.5), (0.35, 0.34), (1, 0)]);
  // The body of the cloud: lit by the fire from inside, then soot, then grey.
  n = Layer(Core.Root, "cloud", 11, (170, 290), 0.5, 2, 2); g = n.GenerationLocationValues; g.Type.SetValue(GenerationLocationValues.ParameterType.Sphere); R(g.Sphere.Radius, 0.1, 0.6); R(g.Sphere.RotationX, -180, 180); R(g.Sphere.RotationY, -180, 180);
  Fly(n, (-1.15, 1.2), (0.6, 2.7), (-1.15, 1.15)); Spin(n, 0.3); Grow(n, (0.9, 1.3), (2.3, 3.5)); Sheet(n, "fx_smoke.png", 17, 3, AlphaBlendType.Blend);
  Colour(n, [(0, 255, 138, 52), (0.07, 150, 66, 28), (0.17, 40, 35, 30), (0.6, 74, 69, 61), (1, 122, 116, 105)], [(0, 0), (0.05, 0.85), (0.4, 0.72), (1, 0)]);
  // The column that keeps climbing and leans with the wind.
  n = Layer(Core.Root, "column", 9, (280, 430), 4.5, 8, 8); Fly(n, (-0.2, 2.2), (2.6, 6.0), (-0.4, 1.2), EasingType.EaseOutQuadratic); g = n.GenerationLocationValues; g.Type.SetValue(GenerationLocationValues.ParameterType.Sphere); R(g.Sphere.Radius, 0, 0.5);
  Spin(n, 0.25); Grow(n, (0.8, 1.2), (2.5, 3.9), EasingType.EaseOutQuadratic); Sheet(n, "fx_smoke.png", 26, 3, AlphaBlendType.Blend);
  Colour(n, [(0, 52, 40, 30), (0.3, 58, 54, 47), (1, 128, 122, 110)], [(0, 0), (0.1, 0.72), (0.5, 0.5), (1, 0)]);
  // Burning pieces thrown out in arcs: each draws a line of smoke behind it.
  var p = Layer(Core.Root, "pieces", 7, (55, 95)); p.DrawingValues.Type.SetValue(RV.ParamaterType.None); Throw(p, 0.085, 0.05, 0.125, 0.0022);
  n = Layer(p, "trails", 70, (26, 54), 1.6); n.CommonValues.LocationEffectType.SetValue(TranslationParentEffectType.WhenCreating); n.CommonValues.ScaleEffectType.SetValue(ParentEffectType.WhenCreating); n.CommonValues.Generation.ToStopGeneration.SetValue(TriggerType.ParentRemoved);
  g = n.GenerationLocationValues; g.Type.SetValue(GenerationLocationValues.ParameterType.Sphere); R(g.Sphere.Radius, 0, 0.13); R(g.Sphere.RotationX, -180, 180); R(g.Sphere.RotationY, -180, 180);
  Spin(n, 0.5); Grow(n, (0.12, 0.3), (0.35, 0.95), EasingType.EaseOutQuadratic); Sheet(n, "fx_smoke.png", 4, 4, AlphaBlendType.Blend);
  Colour(n, [(0, 255, 150, 60), (0.08, 96, 60, 38), (0.25, 58, 52, 45), (1, 120, 114, 104)], [(0, 0.1), (0.14, 0.4), (1, 0)]);
}
Save("smoke");

// ---- light and fire, drawn over it -------------------------------------------------
Core.New();
{
  // Rolling fire: several balls, one after another.
  var n = Layer(Core.Root, "fire", 7, (34, 54), 1.4); var g = n.GenerationLocationValues; g.Type.SetValue(GenerationLocationValues.ParameterType.Sphere); R(g.Sphere.Radius, 0, 0.45); R(g.Sphere.RotationX, -180, 180); R(g.Sphere.RotationY, -180, 180);
  Fly(n, (-0.95, 0.95), (0.45, 1.75), (-0.95, 0.95)); Spin(n, 0.5); Grow(n, (1.5, 2.1), (2.4, 3.5)); Sheet(n, "fx_blast.png", 4, 2, AlphaBlendType.Blend, 1.12);
  Colour(n, [(0, 255, 236, 200), (0.2, 255, 190, 128), (0.5, 226, 128, 72), (1, 120, 52, 26)], [(0, 1), (0.6, 0.95), (1, 0)]);
  // Fire at the head of the thrown pieces is part of the sparks: long streaks that follow their own flight.
  n = Layer(Core.Root, "sparks", 44, (22, 66)); Throw(n, 0.16, 0.04, 0.24, 0.0042); n.DrawingValues.Sprite.Billboard.SetValue(RV.BillboardType.DirectionalBillboard); Sheet(n, "fx_spark.png", 0, 0, AlphaBlendType.Add, 1.7);
  n.ScalingValues.Type.SetValue(ScaleValues.ParamaterType.Easing); var s = n.ScalingValues.Easing; R(s.Start.X, 0.03, 0.055); R(s.Start.Y, 0.5, 1.15); R(s.Start.Z, 1, 1); R(s.End.X, 0.01, 0.02); R(s.End.Y, 0.08, 0.2); R(s.End.Z, 1, 1);
  Colour(n, [(0, 255, 206, 130), (0.3, 255, 132, 44), (1, 210, 46, 8)], [(0, 1), (0.7, 0.9), (1, 0)]);
  // Glowing flakes that stay in the air for a while.
  n = Layer(Core.Root, "embers", 26, (80, 170), 0.6, 6, 6); g = n.GenerationLocationValues; g.Type.SetValue(GenerationLocationValues.ParameterType.Sphere); R(g.Sphere.Radius, 0.2, 1.0); R(g.Sphere.RotationX, -180, 180); R(g.Sphere.RotationY, -180, 180);
  Fly(n, (-1.9, 2.5), (0.6, 4.4), (-1.9, 2.1), EasingType.EaseOutQuadratic); Grow(n, (0.05, 0.09), (0.02, 0.04), EasingType.Linear); Sheet(n, "fx_spark.png", 0, 0, AlphaBlendType.Add, 3); var f = n.LocationAbsValues.LocalForceField1; f.Type.SetValue(LocalForceFieldType.Turbulence); f.Power.SetValue(0.6f);
  Colour(n, [(0, 255, 190, 100), (1, 255, 70, 16)], [(0, 1), (0.6, 0.8), (1, 0)]);
  // The first instant.
  n = Layer(Core.Root, "flash", 1, (7, 7)); Grow(n, (4.5, 4.5), (7, 7)); Sheet(n, "fx_spark.png", 0, 0, AlphaBlendType.Add, 1.5); Colour(n, [(0, 255, 214, 150), (1, 255, 140, 60)], [(0, 1), (1, 0)]);
}
Save("fire");
File.WriteAllText(args[0], System.Text.Json.JsonSerializer.Serialize(made));
