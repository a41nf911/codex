"""Packs plates rendered with Bloodshot into the game's sheets. Usage: python3 pack.py <plates> <textures>"""
import sys, os
import numpy as np, OpenEXR
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out + '/lite', exist_ok=True)

def plate(folder, i):
    with OpenEXR.File(f'{src}/{folder}/f{i}.exr') as f:
        c = f.channels()
        a = c['RGB'].pixels if 'RGB' in c else c['RGBA'].pixels[..., :3] if 'RGBA' in c else np.stack([c[k].pixels for k in 'RGB'], -1)
        return np.nan_to_num(np.asarray(a, np.float32)).clip(0)

srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.clip(x, 0, None) ** (1 / 2.4) - 0.055).clip(0, 1)

def spread(rgb, a, times=48):
    """Runs the colour out under the clear part, so that a small copy has no dark rim."""
    w = (a > 0.02).astype(np.float32)[..., None]; c = rgb * w
    for _ in range(times):
        s = sum(np.roll(c, d, (0, 1)) for d in ((1, 0), (-1, 0), (0, 1), (0, -1))); n = sum(np.roll(w, d, (0, 1)) for d in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        grow = (w == 0) & (n > 0); c = np.where(grow, s / np.maximum(n, 1), c); w = np.where(grow, 1, w)
    return c

def rim(a, k=0.05):
    """Nothing may touch the side of its frame."""
    h, w = a.shape; x = np.linspace(0, 1, w)[None]; y = np.linspace(0, 1, h)[:, None]; f = lambda t: np.clip(np.minimum(t, 1 - t) / k, 0, 1)
    return a * f(x) * np.clip(y / k, 0, 1)

def save(name, frames, across, cell):
    down = len(frames) // across
    for lite, (cw, ch) in ((False, cell), (True, (cell[0] // 2, cell[1] // 2))):
        sheet = Image.new('RGBA', (cw * across, ch * down))
        for i, (rgb, a) in enumerate(frames):
            im = np.concatenate([spread(rgb, a), a[..., None]], -1); im = Image.fromarray((im.clip(0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
            # Colour and cover are made smaller one by one, or the clear part would darken the rim.
            sheet.paste(Image.merge('RGBA', [c.resize((cw, ch), Image.LANCZOS) for c in im.split()]), ((i % across) * cw, (i // across) * ch))
        p = f'{out}/{"lite/" if lite else ""}fx_{name}.webp'; sheet.save(p, quality=86, alpha_quality=90, method=6, exact=True); print(p, os.path.getsize(p) // 1024, 'KB')

def burning(name, i, glow):
    """Emission over black, and how much of a grey ground still shows through."""
    e = plate(f'{name}_0', i); t = ((plate(f'{name}_0.5', i) - e) / 0.5).mean(-1).clip(0, 1); return e * glow, t

def flames(n, glow, grey, crop=None, soot=1):
    out = []
    for i in range(n[1]):
        e, t = burning(n[0], i, glow)
        if crop: x0, x1, y0, y1 = crop; e, t = e[y0:y1, x0:x1], t[y0:y1, x0:x1]
        hot = 1 - np.exp(-e * np.array([1.0, 0.8, 0.62])); l = e.max(-1); a = np.maximum((1 - t) * soot, 1 - np.exp(-l * 1.6)); out.append((hot, a, t, grey))
    return out

# A blast: rolling fire that burns out into dark smoke.
frames = []
for hot, a, t, grey in flames(('blast', 16), 0.7, 0.13, (12, 244, 8, 240)):
    m = (a[..., None] + 1e-4); smoke = (1 - t)[..., None] * grey; frames.append((srgb((hot + smoke) / m), rim(a)))
save('blast', frames, 4, (256, 256))
# A fire that goes round: the last frames fade into the first.
f = flames(('fire', 22), 1.0, 0.06, (48, 184, 72, 252), 0.12); frames = []
for i in range(16):
    k = 0 if i >= 6 else 1 - i / 6; j = i + 16
    hot, a = (f[i][0] * (1 - k) + f[j][0] * k, f[i][1] * (1 - k) + f[j][1] * k) if k else f[i][:2]
    a = np.maximum(a - 0.05, 0) / 0.95; top = np.clip(np.linspace(0, 1, a.shape[0])[:, None] / 0.3, 0, 1); frames.append((srgb(hot / (a[..., None] + 0.03)), rim(a * top)))
save('fire', frames, 4, (256, 256))

def lit(name, i, sky):
    t = plate(f'{name}_m', i).mean(-1).clip(0, 1); c = plate(f'{name}_c', i).mean(-1) - sky * t; return c.clip(0), 1 - t

def soft(x):
    """Takes out the last grain of the samples."""
    im = Image.fromarray(x.astype(np.float32), 'F'); from PIL import ImageFilter
    p = np.pad(x, 1, 'edge'); return (p[1:-1, 1:-1] * 4 + (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * 2 + p[:-2, :-2] + p[2:, 2:] + p[:-2, 2:] + p[2:, :-2]) / 16

for name, n, cell, box in (('smoke', 16, (256, 256), (0, 1)), ('earth', 16, (256, 256), (0, 1)), ('cloud', 8, (512, 256), (0.25, 0.75))):
    if not os.path.isdir(f'{src}/{name}_m'): continue
    raw = []
    for i in range(n):
        c, a = lit(name, i, 0.12); h = c.shape[0]; c, a = c[int(h * box[0]):int(h * box[1])], a[int(h * box[0]):int(h * box[1])]; c, a = soft(soft(c)), soft(a); raw.append((c / np.maximum(a, 0.04), a))
    top = np.percentile(np.concatenate([c[a > 0.3] for c, a in raw]), 97)
    save(name, [(np.repeat(srgb((c / top).clip(0, 1))[..., None], 3, -1), rim(np.clip((a - 0.015) / 0.985, 0, 1) * (np.clip(np.linspace(0, 1, a.shape[0])[:, None] / 0.3, 0, 1) ** 1.5 if name == 'earth' else 1), 0.04)) for c, a in raw], 4 if n == 16 else 2, cell)

# Fur, weave and cast grain go into one picture, a channel each, stretched to the full range.
if os.path.exists(f'{src}/skin0.png'):
    ch = []
    for k in range(3):
        x = np.asarray(Image.open(f'{src}/skin{k}.png').convert('L'), np.float32); lo, hi = np.percentile(x, (1, 99)); ch.append(Image.fromarray((((x - lo) / (hi - lo)).clip(0, 1) * 255).astype(np.uint8)))
    im = Image.merge('RGB', ch)
    for d, s in (('', 1024), ('lite/', 512)): im.resize((s, s), Image.LANCZOS).save(f'{out}/{d}skins.webp', quality=88, method=6); print('skins', s, os.path.getsize(f'{out}/{d}skins.webp') // 1024, 'KB')
