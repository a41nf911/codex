import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../core/store';
import { EXITS, HOUSES, LINKS, NODES, ROOMS, tunnelWay } from '../../front/plan';
import { BELOW } from '../../front/Guide';
import { front } from '../../front/state';
import { useWords } from '../../front/words';
import { num } from '../../i18n/strings';
import { Button, Icon, useT } from '../kit';
import { useFront } from './use';

const LABEL: Record<string, [number, number]> = { bakery: [0, 5.6], pharmacy: [-1, 6.2], school: [0, 6], cinema: [0, 6], library: [0, -4.4], tailor: [0, 6.2], yard: [3, 5.8], garage: [6, -4], depot: [-2, -4.4] };
/** The tunnels seen from above: north is up, exits show how safe they are, and a tapped exit becomes the way to follow. */
export function TunnelMap() {
  const g = useFront(), w = useWords(), t = useT(), exits = useStore(front, (f) => f.exits), route = useStore(front, (f) => f.route), trip = useStore(front, (f) => f.trip), under = useStore(front, (f) => f.under), me = useRef<SVGGElement>(null), mates = useRef<SVGGElement>(null), [at, setAt] = useState({ x: 0, z: 0 });
  useEffect(() => { if (!g) return; const f = () => { const p = g.walker.pos; me.current?.setAttribute('transform', `translate(${p.x} ${-p.z}) rotate(${(g.yaw * 180) / Math.PI})`); const c = mates.current?.children, l = g.war.men.filter((s) => s.side === 'ours' && !s.down && !s.away); if (c) for (let i = 0; i < c.length; i++) c[i]!.setAttribute('transform', l[i] ? `translate(${l[i]!.p.x} ${-l[i]!.p.z})` : 'translate(999 999)'); setAt((q) => (Math.hypot(q.x - p.x, q.z - p.z) > 1 ? { x: p.x, z: p.z } : q)); }; f(); const h = setInterval(f, 100); return () => clearInterval(h); }, [g]);
  const way = trip && g?.guide.to ? { way: g.guide.line, m: g.guide.left(g.walker.pos) } : route && under ? tunnelWay(at.x, at.z, route) : null, on = trip ?? route;
  const spot = (e: React.MouseEvent<SVGSVGElement>) => { const s = e.currentTarget, m = s.getScreenCTM(); if (!m) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), x = p.x, z = -p.y; if (Math.abs(x) < 59 && Math.abs(z) < 44) g?.travel({ id: null, x, z }); };
  return <section className="tmap" role="dialog" aria-label={w('map')}><header><h2>{w('map')}</h2><p>{way ? <>{w(on!)} · <span dir="ltr">{num(way.m)}</span> {t('units_m')}</> : w('map_hint')}</p>{on && <Button onClick={() => { g?.halt(); front.set({ route: null }); }}>{w('map_clear')}</Button>}<Button kind="quiet" label={t('close')} onClick={() => g?.toggleMap()}><Icon n="x" /></Button></header>
    <svg viewBox="-64 -48 128 96" direction="ltr" onClick={spot}>
      {HOUSES.map((h) => <rect key={h.name} className="hs" x={h.x0} y={-h.z1} width={h.x1 - h.x0} height={h.z1 - h.z0} rx=".6" />)}
      {LINKS.map(([a, b]) => <line key={a + b} className="tn" x1={NODES[a]![0]} y1={-NODES[a]![1]} x2={NODES[b]![0]} y2={-NODES[b]![1]} />)}<path className="tn" d={`M${NODES.yard1![0]} ${-NODES.yard1![1]}L-23 38M${NODES.garage1![0]} ${-NODES.garage1![1]}L-53 -39`} />
      {ROOMS.map((r) => <rect key={r.id} className="rm" x={r.x - r.w} y={-r.z - r.d} width={r.w * 2} height={r.d * 2} rx="1" />)}
      {way && <polyline className="wy" points={[[at.x, at.z], ...way.way].map(([x, z]) => `${x},${-z!}`).join(' ')} />}
      {Object.entries(BELOW).map(([id, [x, z]]) => { const pick = () => g?.travel({ id, x, z }); return <g key={id} role="button" tabIndex={0} aria-label={w(id)} className="room" onClick={(e) => { e.stopPropagation(); pick(); }} onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); pick(); } }}><rect className="hit" x={x - 7} y={-z - 5} width="14" height="14" /><text className="rl" x={x} y={id === 'base' ? 21.5 : 21}>{w(id)}</text></g>; })}{trip && g?.guide.to && <circle className="wt" cx={g.guide.to.x} cy={-g.guide.to.z} r="2.6" />}
      {EXITS.map((e) => { const st = exits[e.id] ?? 'safe', [dx, dy] = LABEL[e.id] ?? [0, 6]; const pick = () => { if (st !== 'blocked') g?.travel({ id: e.id, x: e.x, z: e.z }); };
        return <g key={e.id} role="button" tabIndex={0} aria-pressed={route === e.id} aria-label={`${w(e.id)}: ${w(st === 'blocked' ? 'shut' : st)}`} className={`ex ${st}${route === e.id ? ' on' : ''}`} transform={`translate(${e.x} ${-e.z})`} onClick={(k) => { k.stopPropagation(); pick(); }} onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); pick(); } }}><circle className="hit" r="6.5" />{st === 'safe' ? <circle className="pt" r="2.1" /> : st === 'watched' ? <path className="pt" d="M0-2.9L2.8 2H-2.800z" /> : <path className="pt" d="M-1.900-1.900L1.900 1.900M1.900-1.900L-1.900 1.900" />}<text x={dx} y={dy}>{w(e.id)}</text></g>; })}
      <g ref={mates}>{[0, 1, 2, 3].map((i) => <circle key={i} className="mt" r="1.3" />)}</g><g ref={me}><path className="me" d="M0-3.200L2.300 2.200L0 1L-2.300 2.200z" /></g>
    </svg>
    <ul className="legend"><li className="safe">{w('safe')}</li><li className="watched">{w('watched')}</li><li className="blocked">{w('shut')}</li><li className="you">{w('you')}</li><li className="mates">{w('team_map')}</li></ul></section>;
}
