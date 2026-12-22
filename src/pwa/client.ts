import { game } from '../core/state';
import { log } from '../core/log';

let reg: ServiceWorkerRegistration | null = null;
export const offlineSupported = () => 'serviceWorker' in navigator && window.isSecureContext && import.meta.env.PROD && !__PREVIEW__;
/** Registers the worker and reports waiting updates. Quietly does nothing where the browser refuses it. */
export async function startPwa(): Promise<boolean> {
  if (!offlineSupported()) return false;
  try {
    reg = await navigator.serviceWorker.register('./sw.js');
    const watch = (w: ServiceWorker | null) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) game.set({ updateReady: true }); });
    if (reg.waiting && navigator.serviceWorker.controller) game.set({ updateReady: true });
    watch(reg.installing); reg.addEventListener('updatefound', () => watch(reg!.installing)); return true;
  } catch (e) { log.info('offline support unavailable', e); return false; }
}
export function applyUpdate() { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); reg?.waiting?.postMessage('skip'); }
function ask(msg: 'cache' | 'clear', progress?: (p: number) => void): Promise<void> {
  return navigator.serviceWorker.ready.then((r) => new Promise((ok, no) => { const c = new MessageChannel(); c.port1.onmessage = (e: MessageEvent<{ progress?: number; done?: boolean; error?: string }>) => { if (e.data.progress !== undefined) progress?.(e.data.progress); if (e.data.done) ok(); if (e.data.error) no(new Error(e.data.error)); }; r.active!.postMessage(msg, [c.port2]); }));
}
export const saveOffline = (p: (v: number) => void) => ask('cache', p);
export const clearOffline = () => ask('clear');
export const hasOffline = async () => { try { return await caches.has('prx-offline-choice'); } catch { return false; } };
export const registered = () => reg !== null;

interface InstallEvent extends Event { prompt(): Promise<void> }
let installer: InstallEvent | null = null; const waiting = new Set<() => void>();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e as InstallEvent; waiting.forEach((f) => f()); });
export const canInstall = () => installer !== null;
export const onInstallable = (f: () => void) => { waiting.add(f); return () => { waiting.delete(f); }; };
export async function install() { await installer?.prompt(); installer = null; waiting.forEach((f) => f()); }
