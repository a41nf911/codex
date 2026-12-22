import { useEffect, useMemo, useState } from 'react';
import { applyFilter, sessions, stats, summarize, toCsv, type Filter, type SessionRecord } from '../data/analytics';
import { EQUIPMENT } from '../equipment/catalog';
import { clock, num, type Key } from '../i18n/strings';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { Button, Choice, Sheet, useT } from './kit';
import { Bars, Impacts, Line } from './Charts';
import type { ModeId } from '../modes/modes';

const MODE_IDS: ModeId[] = ['free', 'precision', 'moving', 'environment', 'timed', 'gallery', 'storm', 'siege', 'sandbox'];
export async function download(name: string, text: string, type = 'text/csv'): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
export function StatsPanel({ onClose }: { onClose: () => void }) {
  const t = useT(), lang = useStore(settings, (s) => s.lang), [list, setList] = useState<SessionRecord[] | null>(null), [f, setF] = useState<Filter>({ days: 0, mode: 'all', equipment: 'all' }), [pick, setPick] = useState<string | null>(null), [msg, setMsg] = useState(''), [sure, setSure] = useState(false);
  useEffect(() => { void sessions.all().then(setList); }, []); const v = useMemo(() => applyFilter(list ?? [], f), [list, f]); const sum = summarize(v), day = (n: number) => new Date(n).toLocaleDateString(lang === 'ar' ? 'ar-OM-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' }), acc = (s: SessionRecord) => (s.shots.filter((x) => x.hit).length / Math.max(1, s.shots.length)) * 100;
  const shots = v.flatMap((s) => s.shots), rings = shots.filter((s) => s.hit && s.ring > 0), bands = [[0, 30], [30, 60], [60, 110], [110, 1e9]] as const; const r90 = Math.max(0.1, ...rings.map((s) => Math.hypot(s.x, s.y))), sp = stats(shots.map((s) => s.speed).filter((x) => x > 0));
  const cur = v.find((s) => s.id === pick) ?? v[v.length - 1], prev = cur ? v[v.indexOf(cur) - 1] : undefined; const row = (s: SessionRecord) => [num(s.score), `${s.shots.filter((x) => x.hit).length}/${s.shots.length}`, `${num(acc(s))}%`, clock(s.seconds), `${num(s.env.wind, 1)} ${t('units_ms')}`];
  return <Sheet title={t('statistics')} onClose={onClose} wide>{list && !list.length ? <p className="empty">{t('empty')}</p> : <>
    <div className="filters"><Choice label={t('date')} value={f.days} options={[[0, t('all')], [7, t('d7')], [30, t('d30')]]} onChange={(days) => setF({ ...f, days })} /><label>{t('mode')}<select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as Filter['mode'] })}><option value="all">{t('all')}</option>{MODE_IDS.map((m) => <option key={m} value={m}>{t(`m_${m}` as Key)}</option>)}</select></label><label>{t('equipment')}<select value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })}><option value="all">{t('all')}</option>{EQUIPMENT.map((q) => <option key={q.id} value={q.id}>{t(q.id)}</option>)}</select></label></div>
    <dl className="tiles">{([['accuracy', `${num(sum.accuracy * 100)}%`], ['shots', num(sum.shots)], ['records', num(sum.bestScore)], ['sessions', num(sum.sessions)], ['duration', clock(sum.seconds)], ['completed', num(sum.challenges)]] as [Key, string][]).map(([k, x]) => <div key={k}><dt>{t(k)}</dt><dd dir="ltr">{x}</dd></div>)}</dl>
    {v.length > 0 && <><div className="charts"><Line title={t('trend')} data={v.map((s) => ({ label: day(s.start), value: acc(s), note: t(`m_${s.mode}` as Key) }))} max={100} unit="%" /><Line title={t('scores')} data={v.map((s) => ({ label: day(s.start), value: s.score, note: t(`m_${s.mode}` as Key) }))} />
      {rings.length > 0 && <Impacts title={t('spreadmap')} pts={rings} radius={r90} />}
      <div><Bars title={t('by_distance')} max={100} unit="%" data={bands.map(([a, b]) => { const n = shots.filter((s) => s.dist >= a && s.dist < b); return { label: b > 1e8 ? `${a}+ ${t('units_m')}` : `${a}–${b} ${t('units_m')}`, value: n.length ? (n.filter((s) => s.hit).length / n.length) * 100 : 0, note: `${n.length}` }; }).filter((p) => p.note !== '0')} /><Bars title={t('by_gear')} data={EQUIPMENT.map((q) => ({ label: t(q.id), value: v.reduce((n, s) => n + s.shots.filter((x) => (x.gear ?? s.equipment) === q.id).length, 0) })).filter((p) => p.value)} /></div>
      {sp.n > 1 && <Line title={t('speeds')} data={shots.filter((s) => s.speed > 0).slice(-60).map((s, i) => ({ label: `#${i + 1}`, value: s.speed }))} min={Math.floor(sp.min / 10) * 10} max={Math.ceil((sp.max + 1) / 10) * 10} unit={` ${t('units_ms')}`} d={1} />}</div>
      <h3>{t('recent')}</h3><div className="scroll"><table><thead><tr><th>{t('date')}</th><th>{t('mode')}</th><th>{t('score')}</th><th>{t('hits')}</th><th>{t('accuracy')}</th><th>{t('time')}</th><th>{t('wind')}</th></tr></thead><tbody>{[...v].reverse().slice(0, 40).map((s) => <tr key={s.id} aria-selected={s === cur} onClick={() => setPick(s.id)}><td><button type="button" onClick={() => setPick(s.id)}>{day(s.start)}</button></td><td>{t(`m_${s.mode}` as Key)}</td>{row(s).map((c, i) => <td key={i} dir="ltr">{c}</td>)}</tr>)}</tbody>{prev && cur && <tfoot><tr><td>{t('compare')}</td><td>{t(`m_${prev.mode}` as Key)}</td>{row(prev).map((c, i) => <td key={i} dir="ltr">{c}</td>)}</tr></tfoot>}</table></div></>}
    <div className="row"><Button onClick={() => { void download('precision-range-x.csv', toCsv(v)).then((ok) => ok && setMsg(t('copied'))); }}>{t('export')}</Button><Button kind="danger" onClick={() => { if (!sure) { setSure(true); return; } void sessions.clear().then(() => { setList([]); setSure(false); }); }}>{sure ? t('confirm_clear') : t('clear_data')}</Button><span role="status">{msg}</span></div></>}
    <p className="fine">{t('local_only')} {t('fictional')}</p></Sheet>;
}
