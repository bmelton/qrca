// Reads the drawn code the way a phone would, with ZXing.
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { gunzipSync } from 'fflate';
import { fromBase64, listen, send } from './host.ts';

/** The reader is half the size of the page, and WebView2 on Windows refuses pages over 2 MB, so it comes on its own. */
let reader: Promise<void> | null = null;
const loadReader = () => new Promise<void>((done) => {
	listen((m) => {
		if (m?.cmd !== 'reader') return;
		prepareZXingModule({ overrides: { wasmBinary: gunzipSync(fromBase64(m.file)).buffer as ArrayBuffer } });
		done();
	});
	send({ cmd: 'reader' });
});

export async function scans(c: HTMLCanvasElement, want: string): Promise<boolean> {
	await (reader ??= loadReader());
	const img = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
	const found = await readBarcodes(img, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 });
	return found.some((r) => r.isValid && r.text === want);
}
