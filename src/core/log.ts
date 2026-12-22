type Level = 'debug' | 'info' | 'warn' | 'error';
const history: { t: number; level: Level; msg: string }[] = [];
function write(level: Level, args: unknown[]) {
  const msg = args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  history.push({ t: performance.now(), level, msg });
  if (history.length > 200) history.shift();
  if (level !== 'debug' || import.meta.env.DEV) console[level](`[prx] ${msg}`);
}
/** Local logging only. Nothing is ever sent anywhere. */
export const log = {
  debug: (...a: unknown[]) => write('debug', a),
  info: (...a: unknown[]) => write('info', a),
  warn: (...a: unknown[]) => write('warn', a),
  error: (...a: unknown[]) => write('error', a),
  history: () => history.slice(),
};
