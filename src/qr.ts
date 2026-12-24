import qrcode from 'qrcode-generator';
qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s)); // UTF-8, not Latin-1

export type Ecc = 'L' | 'M' | 'Q' | 'H';

/** QR matrix plus the centered box we leave empty for the logo. Level H survives the logo. */
export function makeQr(data: string, ecc: Ecc = 'H', holeFrac = 0.24) {
	const q = qrcode(0, ecc);
	q.addData(data);
	q.make();
	const n = q.getModuleCount();
	let hole = holeFrac > 0 ? Math.round(n * holeFrac) : 0;
	if (hole && hole % 2 !== n % 2) hole++; // keep the logo box centered on the grid
	const h0 = (n - hole) / 2;
	const inHole = (r: number, c: number) => r >= h0 && r < h0 + hole && c >= h0 && c < h0 + hole;
	const inFinder = (r: number, c: number) =>
		(r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
	return { n, hole, h0, inHole, inFinder, isDark: (r: number, c: number) => q.isDark(r, c) };
}

