// Reads the drawn code the way a phone would, with ZXing.
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { gunzipSync } from 'fflate';
import { packed } from './host.ts';

let ready = false;
export async function scans(c: HTMLCanvasElement, want: string): Promise<boolean> {
	if (!ready) { prepareZXingModule({ overrides: { wasmBinary: gunzipSync(packed('zxing')).buffer as ArrayBuffer } }); ready = true; }
	const img = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
	const found = await readBarcodes(img, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 });
	return found.some((r) => r.isValid && r.text === want);
}
