// Talks to the Python side of the plugin through OrcaSlicer's page bridge.
type Bridge = { postMessage(d: unknown): void; onMessage(f: (d: any) => void): void };
const orca = (globalThis as { orca?: Bridge }).orca;
export const inOrca = !!orca;
export const send = (d: unknown) => orca?.postMessage(d);
export const listen = (f: (d: any) => void) => orca?.onMessage(f);

export function toBase64(b: Uint8Array) {
	let s = '';
	for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
	return btoa(s);
}
export const fromBase64 = (s: string) => Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0));
/** A file packed into the page at build time. */
export const packed = (id: string) => fromBase64(document.getElementById(id)!.textContent!);
