// Turns a style and a payload into the bodies of a plaque. The preview, the scan check and the
// printed meshes all come from the same outlines, so what you see is what prints.
import { makeQr, type Ecc } from './qr.ts';
import { moduleD, ringD, solid, rr, contrast, type DotShape, type EyeOuter, type EyeInner } from './shapes.ts';
import { icons, tapMark, type Frame, type Icon, type SignFrame } from './frames.ts';
import { fill, stroke, rect, rectLine, icon, union, minus, both, trace, type Shape } from './geo.ts';
import { textPath } from './type.ts';
import { mark } from './mark.ts';

/** A color, and the loaded filament it was picked from (1 is the first). */
export type Ink = { hex: string; slot?: number };
export type PartId = 'base' | 'dots' | 'frames' | 'centers' | 'art' | 'words' | 'logo';
export const partNames: Record<PartId, string> = {
	base: 'Base', dots: 'QR dots', frames: 'Corner frames', centers: 'Corner centers', art: 'Frame', words: 'Frame text', logo: 'Logo'
};
export type Trace = { w: number; h: number; rgba: Uint8ClampedArray };
export type Style = {
	ecc: Ecc;
	margin: number; // quiet zone, in modules
	dots: DotShape;
	eyeOuter: EyeOuter;
	eyeInner: EyeInner;
	/** null: same as the dots */
	colors: { base: Ink; dots: Ink; frames: Ink | null; centers: Ink | null; art: Ink | null; logo: Ink | null };
	logo: { src: string; size: number; clear: boolean; plate: boolean; detail: number; flip: boolean } | null; // size: share of code width
	frame: Frame | null;
	swap: boolean; // one nozzle: everything raised is one color, changed by hand
	width: number; // mm, whole plaque
	signWidth: number;
	baseH: number;
	raiseH: number;
};
export const defaultStyle: Style = {
	ecc: 'M', margin: 2, dots: 'rounded', eyeOuter: 'rounded', eyeInner: 'rounded',
	colors: { base: { hex: '#F8FAF8' }, dots: { hex: '#070908' }, frames: { hex: '#009688' }, centers: null, art: null, logo: null },
	logo: null, frame: null, swap: false, width: 60, signWidth: 160, baseH: 2, raiseH: 1.2
};

export type Part = { id: PartId; name: string; ink: Ink; shape: Shape };
export type Design = {
	parts: Part[]; // the base first, then everything raised; no two overlap
	box: { x: number; y: number; w: number; h: number }; // modules
	n: number;
	k: number; // mm per module
	textMm: number; // the smallest lettering's capital height, 0 without any
	missing: string; // characters the sign font can't draw
	logoBox: { x: number; y: number; s: number } | null;
	error: string | null;
};

/** What a logo picture raises: opaque pixels that stand apart from the base color. */
function logoInk(t: Trace, base: string, detail: number, flip: boolean) {
	const b = [1, 3, 5].map((i) => parseInt(base.slice(i, i + 2), 16));
	const out = new Float32Array(t.w * t.h);
	const reach = 30 + (1 - detail) * 260; // how different from the base a pixel must be
	for (let i = 0; i < out.length; i++) {
		const p = i * 4, a = t.rgba[p + 3] / 255;
		const far = Math.hypot(t.rgba[p] - b[0], t.rgba[p + 1] - b[1], t.rgba[p + 2] - b[2]);
		const on = Math.min(1, far / (2 * reach));
		out[i] = a * (flip ? 1 - on : on);
	}
	return out;
}

export const inkOf = (s: Style, id: PartId): Ink => {
	const c = s.colors;
	if (id === 'base') return c.base;
	if (s.swap || id === 'dots' || id === 'words') return c.dots;
	return c[id] ?? c.dots;
};

export function build(data: string, s: Style, picture: Trace | null): Design {
	const none = { parts: [], box: { x: 0, y: 0, w: 1, h: 1 }, n: 0, k: 1, textMm: 0, missing: '', logoBox: null };
	let qr;
	try {
		qr = makeQr(data, s.ecc, s.logo?.clear ? s.logo.size : 0);
	} catch {
		return { ...none, error: "That's more than one QR code can hold. Shorten it, or lower the error correction under Fine tuning." };
	}
	const { n, hole, inHole, inFinder, isDark } = qr;
	const m = s.margin, side = n + 2 * m;

	// ---- the code ----
	// Big codes lean on 5×5 alignment squares; fancy dots blur them, so they draw as solid mini corners.
	const aligns: [number, number][] = [];
	const inAlign = (r: number, c: number) => aligns.some(([y, x]) => Math.abs(r - y) <= 2 && Math.abs(c - x) <= 2);
	for (let r = 2; r < n - 2; r++)
		for (let c = 2; c < n - 2; c++) {
			if (inFinder(r, c) || inAlign(r, c)) continue;
			let hit = true;
			for (let i = -2; i <= 2 && hit; i++) for (let j = -2; j <= 2 && hit; j++) hit = isDark(r + i, c + j) === (Math.max(Math.abs(i), Math.abs(j)) !== 1);
			if (hit && !inHole(r, c)) aligns.push([r, c]);
		}
	const on = (r: number, c: number) =>
		r >= 0 && c >= 0 && r < n && c < n && isDark(r, c) && !inFinder(r, c) && !inHole(r, c) && !inAlign(r, c);
	let d = '';
	for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (on(r, c)) d += moduleD(s.dots, c, r, on);
	const round = s.eyeOuter === 'square' ? 0 : s.eyeOuter === 'circle' || s.eyeOuter === 'dots' ? 2.5 : 1.5;
	let dots = union(fill(d), ...aligns.map(([y, x]) => fill(
		rr(x - 2, y - 2, 5, 5, Array(4).fill(round)) + rr(x - 1, y - 1, 3, 3, Array(4).fill(Math.max(0, round - 1))) + solid(round ? 'circle' : 'square', x, y, 1), undefined, true)));
	if (!m) dots = both(dots, rect(0, 0, n, n)); // diamonds poke a little past their module
	const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
	const frames = union(...eyes.map(([x, y]) => fill(ringD(s.eyeOuter, x, y), undefined, true)));
	const centers = union(...eyes.map(([x, y]) => fill(solid(s.eyeInner, x + 2, y + 2, 3))));

	// ---- the logo ----
	let logo: Shape = [], logoBox: Design['logoBox'] = null;
	if (s.logo) {
		const size = Math.max(hole, n * s.logo.size), o = (n - size) / 2;
		const inner = s.logo.plate ? size * 0.8 : size, at = (n - inner) / 2;
		logoBox = { x: at, y: at, s: inner };
		if (s.logo.src === 'orca') logo = fill(mark, { a: inner / 100, d: inner / 100, e: at, f: at }, true);
		else if (picture) {
			const q = inner / Math.max(picture.w, picture.h);
			const ink = logoInk(picture, s.colors.base.hex, s.logo.detail, s.logo.flip);
			logo = both(trace(ink, picture.w, picture.h, { a: q, d: q, e: (n - q * picture.w) / 2, f: (n - q * picture.h) / 2 }), rect(o, o, size, size));
		}
		if (s.logo.plate) dots = minus(dots, rect(o, o, size, size, size * 0.22));
		// Even with no gap asked for, dots and logo stay two bodies, never one inside the other.
		dots = minus(dots, logo);
	}

	// ---- the frame ----
	const pen = lettering();
	let base: Shape, art: Shape = [], words: Shape = [], box = { x: -m, y: -m, w: side, h: side };
	const fr = s.frame;
	if (!fr) base = rect(-m, -m, side, side);
	else if (fr.kind === 'sign') ({ base, art, box } = sign(fr, side, m, pen));
	else {
		const pad = side * 0.05, bar = side * 0.22, r = Math.min(side * 0.05, m * 3); // a corner that never cuts into the code
		box = { x: -m - pad, y: -m - pad, w: side + 2 * pad, h: side + 2 * pad + bar };
		base = rect(box.x, box.y, box.w, box.h, side * 0.08);
		const outline = fr.kind === 'outline';
		const text = pen.text(box.x + box.w / 2, box.y + box.h - bar / 2 - (outline ? pad * 0.4 : 0), bar * 0.48, fr.text, { anchor: 'middle', max: box.w - 4 * pad });
		if (outline) art = union(rectLine(box.x + pad * 0.35, box.y + pad * 0.35, box.w - pad * 0.7, box.h - pad * 0.7, side * 0.065, side * 0.025), text);
		else {
			art = minus(minus(base, rect(-m, -m, side, side, r)), text);
			// The words are cut out so the base shows through, unless the dots' color reads better on this frame.
			const paint = inkOf(s, 'art').hex;
			if (!s.swap && contrast(paint, s.colors.dots.hex) > contrast(paint, s.colors.base.hex)) words = text;
		}
	}

	const shapes: [PartId, Shape][] = [['base', base], ['dots', dots], ['frames', frames], ['centers', centers], ['art', art], ['words', words], ['logo', logo]];
	const k = (fr?.kind === 'sign' ? s.signWidth : s.width) / box.w;
	return {
		parts: shapes.filter(([, sh]) => sh.length).map(([id, shape]) => ({ id, name: partNames[id], ink: inkOf(s, id), shape })),
		box, n, k, textMm: pen.smallest() * k, missing: pen.missing(), logoBox, error: null
	};
}

type TextOpts = { anchor?: 'start' | 'middle'; max: number; spacing?: number };
/** Sets text as outlines, squeezed to fit, and remembers the smallest size and any missing characters. */
function lettering() {
	let small = Infinity;
	const gone = new Set<string>();
	return {
		text(x: number, y: number, size: number, words: string, o: TextOpts): Shape {
			const t = textPath(words, size, o.spacing ?? 0);
			t.missing.forEach((c) => gone.add(c));
			if (!t.d) return [];
			const fit = Math.min(1, o.max / t.width);
			small = Math.min(small, t.cap * fit);
			return fill(t.d, { a: fit, d: Math.max(fit, 0.75), e: x - (o.anchor === 'middle' ? (t.width * fit) / 2 : 0), f: y + (t.cap / 2) * Math.max(fit, 0.75) });
		},
		smallest: () => (small === Infinity ? 0 : small),
		missing: () => [...gone].join(' ')
	};
}

/** Info on the left, a divider, and the code with its captions on the right, like a Wi‑Fi wall sign. */
function sign(fr: SignFrame, S: number, m: number, pen: ReturnType<typeof lettering>) {
	const pad = S * 0.14, gap = S * 0.1, leftW = S * 1.3, rowH = S * 0.27;
	const capH = fr.caption ? S * 0.14 : 0;
	const nfcH = fr.nfc ? S * 0.34 + (fr.nfcText ? S * 0.12 : 0) : 0;
	const leftH = (fr.icon !== 'none' ? S * 0.3 : 0) + (fr.title ? S * 0.22 : 0) + (fr.subtitle ? S * 0.12 : 0) + S * 0.08 + fr.rows.length * rowH;
	const rightH = S + capH + nfcH, H = Math.max(leftH, rightH);
	const w = pad + leftW + 2 * gap + S + pad, h = pad + H + pad;
	const x = -m - 2 * gap - leftW - pad, y0 = -m - pad - (H - rightH) / 2, bi = S * 0.045;
	const draw = (name: Icon, cx: number, cy: number, size: number) => (icons[name] ? icon(icons[name], { a: size / 24, d: size / 24, e: cx - size / 2, f: cy - size / 2 }) : []);

	const art: Shape[] = [
		rectLine(x + bi, y0 + bi, w - 2 * bi, h - 2 * bi, S * 0.09, S * 0.022),
		stroke(`M${-m - gap} ${y0 + pad}V${y0 + h - pad}`, S * 0.02)
	];
	const lx = x + pad, cx = lx + leftW / 2;
	let y = y0 + pad + (H - leftH) / 2;
	if (fr.icon !== 'none') { art.push(draw(fr.icon, cx, y + S * 0.13, S * 0.26)); y += S * 0.3; }
	if (fr.title) { art.push(pen.text(cx, y + S * 0.1, S * 0.16, fr.title, { anchor: 'middle', max: leftW })); y += S * 0.22; }
	if (fr.subtitle) { art.push(pen.text(cx, y + S * 0.05, S * 0.085, fr.subtitle, { anchor: 'middle', max: leftW })); y += S * 0.12; }
	y += S * 0.08;
	for (const r of fr.rows) {
		const ic = S * 0.16, ix = lx + S * 0.1, bare = r.icon === 'none';
		if (!bare) art.push(stroke(`M${ix - ic * 0.62} ${y + rowH / 2}a${ic * 0.62} ${ic * 0.62} 0 1 0 ${ic * 1.24} 0a${ic * 0.62} ${ic * 0.62} 0 1 0 ${-ic * 1.24} 0z`, S * 0.016), draw(r.icon, ix, y + rowH / 2, ic * 0.72));
		const tx = bare ? lx : ix + ic, tw = leftW - (tx - lx);
		art.push(pen.text(tx, y + rowH * 0.3, S * 0.07, r.label.toUpperCase(), { max: tw, spacing: S * 0.004 }));
		art.push(pen.text(tx, y + rowH * 0.68, S * 0.1, r.value, { max: tw }));
		y += rowH;
	}
	const rx = -m + S / 2;
	let ry = -m + S;
	if (fr.caption) { art.push(pen.text(rx, ry + capH * 0.5, S * 0.075, fr.caption.toUpperCase(), { anchor: 'middle', max: S, spacing: S * 0.004 })); ry += capH; }
	if (fr.nfc) {
		const q = (S * 0.2) / 24;
		art.push(icon(tapMark, { a: q, d: q, e: rx - 24 * q, f: ry + S * 0.17 - 12 * q }));
		if (fr.nfcText) art.push(pen.text(rx, ry + S * 0.4, S * 0.075, fr.nfcText.toUpperCase(), { anchor: 'middle', max: S, spacing: S * 0.004 }));
	}
	return { base: rect(x, y0, w, h, S * 0.12), art: union(...art), box: { x, y: y0, w, h } };
}
