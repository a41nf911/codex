import { useSyncExternalStore } from 'react';

/** Minimal observable state container shared by the game and the interface. */
export class Store<T extends object> {
  private listeners = new Set<() => void>();
  constructor(private state: T) {}
  get = (): T => this.state;
  set = (patch: Partial<T>): void => {
    let changed = false;
    for (const k in patch) if (!Object.is(patch[k], this.state[k])) { changed = true; break; }
    if (!changed) return;
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  };
  subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
}
export function useStore<T extends object, R>(store: Store<T>, pick: (s: T) => R): R {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()));
}
