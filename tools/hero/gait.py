"""Averages one walking and one running cycle out of recorded motion (CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, free for any use).
Usage: python gait.py walk.bvh run.bvh out.ts"""
import sys, numpy as np
from bvh import load, fk
N = 24
def rotvec(r):
    a = np.arccos(np.clip((np.trace(r) - 1) / 2, -1, 1)); v = np.array([r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1]]); return v * (0.5 if a < 1e-5 else a / (2 * np.sin(a)))
def cycle(f):
    J, M, dt = load(f); n = [j['n'] for j in J]; ix = n.index; rest = fk(J, M[:1] * 0)[0]; G = fk(J, M[1:]); T = len(G)
    at = lambda b: np.array([g[ix(b)][1] for g in G]); rot = lambda b: np.array([g[ix(b)][0] for g in G]); leg = sum(np.linalg.norm(J[ix(b)]['o']) for b in ('LeftLeg', 'LeftFoot'))
    hip = at('Hips'); d = hip[-1] - hip[0]; yaw = np.arctan2(d[0], d[2]); c, s = np.cos(-yaw), np.sin(-yaw); H = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    hip = hip @ H.T; feet = [at(b) @ H.T for b in ('LeftFoot', 'RightFoot')]; toes = [at(b) @ H.T for b in ('LeftToeBase', 'RightToeBase')]; knees = [at(b) @ H.T for b in ('LeftLeg', 'RightLeg')]; ups = [at(b) @ H.T for b in ('LeftUpLeg', 'RightUpLeg')]
    R = {b: H @ rot(b) for b in ('Hips', 'Spine1', 'Head')}; ground = min(f[:, 1].min() for f in feet); z = feet[0][:, 2] - hip[:, 2]; w = max(8, int(0.2 / dt)); hits = [i for i in range(w, T - w) if z[i] == z[i - w:i + w + 1].max()]
    hits = [h for i, h in enumerate(hits) if i == 0 or h - hits[i - 1] > w]; print(f, 'strikes', hits, 'dt', dt); a, b = hits[0], hits[1]; stride = (hip[b, 2] - hip[a, 2]) / leg; u = a + (b - a) * np.arange(N) / N; half = N // 2
    S = lambda x: np.stack([np.interp(u, np.arange(T), x[:, k]) for k in range(x.shape[1])], 1); lin = hip.copy(); t = (np.arange(T) - a) / (b - a); lin[:, 2] -= hip[a, 2] + t * (hip[b, 2] - hip[a, 2]); lin[:, 0] -= np.interp(t, [0, 1], [hip[a, 0], hip[b, 0]]); lin[:, 1] -= ground
    mir = lambda x, s: (x + np.roll(x, half, 0) * s) / 2; root = S(lin) / leg; root[:, 0] -= root[:, 0].mean(); root[:, 2] -= root[:, 2].mean(); root = mir(root, np.array([-1, 1, 1]))
    rv = {b: mir(S(np.array([rotvec(r) for r in R[b]])), np.array([1, -1, -1])) for b in R}
    def one(k):
        q = np.stack([(feet[k][:, 0] - ups[k][:, 0]) * (1 if k == 0 else -1), feet[k][:, 1] - ground, feet[k][:, 2] - hip[:, 2]], 1) / leg; to = toes[k] - feet[k]; r0 = rest[ix('LeftToeBase' if k == 0 else 'RightToeBase')][1] - rest[ix('LeftFoot' if k == 0 else 'RightFoot')][1]; pitch = np.arctan2(-to[:, 1], np.hypot(to[:, 0], to[:, 2])); mid = (ups[k] + feet[k]) / 2; kn = (knees[k] - mid)[:, 0] * (1 if k == 0 else -1) / leg
        return np.concatenate([S(q), S(pitch[:, None]), S(kn[:, None])], 1)
    L = (one(0) + np.roll(one(1), half, 0)) / 2; flat = np.median(L[L[:, 1] < L[:, 1].min() + 0.03, 3]); L[:, 3] -= flat; L[:, 1] -= L[:, 1].min()
    return stride, root, rv, L
out = []
for name, f in (('WALK', sys.argv[1]), ('RUN', sys.argv[2])):
    st, root, rv, L = cycle(f); print(name, 'stride', st, 'hip y', root[:, 1].min(), root[:, 1].max()); print(np.round(L[:, :4], 2).tolist())
    r = lambda a: '[' + ','.join(f'{x:.3f}'.replace('-0.', '-.').replace('0.', '.', 1) if abs(x) < 1 else f'{x:.3f}' for x in a.flatten()) + ']'
    out.append(f"export const {name}: Gait = {{ stride: {st:.3f}, root: {r(root)}, hips: {r(rv['Hips'])}, chest: {r(rv['Spine1'])}, head: {r(rv['Head'])}, leg: {r(L[:, :4])} }};")
open(sys.argv[3], 'w').write("""/**
 * One walking and one running cycle, averaged from recorded people (tools/hero/gait.py). Lengths are in legs, turns in radians about x, y and z, 24 moments from the strike of the left foot.
 * The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
 */
export interface Gait { /** Ground covered in a cycle. */ stride: number; root: number[]; hips: number[]; chest: number[]; head: number[]; /** Ankle: sideways from the hip, above the ground, ahead of the hips; and the pitch of the foot. */ leg: number[] }
""" + '\n'.join(out) + '\n')
