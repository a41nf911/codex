/**
 * Browsers only turn the first finger on the screen into a click. A round often ends with a thumb still on
 * the stick or the fire button, and then "Restart" would ignore every tap. This gives other fingers a click too.
 */
export function installTaps(root: Document = document): void {
  const downs = new Map<number, { el: HTMLElement; x: number; y: number }>(); let sent: { el: HTMLElement; at: number } | null = null;
  const button = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('.ui button:not(.tb):not(:disabled)') : null);
  root.addEventListener('pointerdown', (e) => { const el = e.pointerType === 'touch' && !e.isPrimary ? button(e.target) : null; if (el) downs.set(e.pointerId, { el, x: e.clientX, y: e.clientY }); }, true);
  root.addEventListener('pointercancel', (e) => downs.delete(e.pointerId), true);
  root.addEventListener('pointerup', (e) => {
    const d = downs.get(e.pointerId); downs.delete(e.pointerId); if (!d || !d.el.isConnected || button(e.target) !== d.el || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 24) return;
    sent = { el: d.el, at: performance.now() }; d.el.click();
  }, true);
  // Should a browser send its own click as well, only the first one counts.
  root.addEventListener('click', (e) => { if (e.isTrusted && sent && performance.now() - sent.at < 500 && button(e.target) === sent.el) { e.stopPropagation(); e.preventDefault(); } }, true);
}
