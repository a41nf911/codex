/** True on phones and tablets, including iPads that report themselves as a Mac. `?lite` forces it for checks. */
export const mobile = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent)) || new URLSearchParams(globalThis.location?.search).has('lite');
/** Phones load copies with half-size textures and only the lighter shapes, to stay well inside the memory a browser tab is given. */
export const modelUrl = (file: string) => `assets/models/${mobile ? 'lite/' : ''}${file}.glb`;
export const textureUrl = (file: string) => `assets/textures/${mobile ? 'lite/' : ''}${file}.webp`;
/** Connected controllers. Some embedded pages are not allowed to ask, and throw instead of answering. */
let padsAllowed = true;
export function pads(): Gamepad[] { if (!padsAllowed || !navigator.getGamepads) return []; try { return [...navigator.getGamepads()].filter((p): p is Gamepad => !!p && p.connected); } catch { padsAllowed = false; return []; } }
