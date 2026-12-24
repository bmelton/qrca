// Dot and corner shapes, as SVG path data in module units, so the same functions draw a 1×1 module or a 3×3 corner center.

export const dotShapes = ['square', 'dots', 'rounded', 'fluid', 'leaf', 'diamond', 'star', 'hearts', 'vbars', 'hbars', 'tiny'] as const;
export const eyeOuters = ['square', 'rounded', 'circle', 'leaf', 'dots'] as const;
export const eyeInners = ['square', 'rounded', 'circle', 'leaf', 'diamond', 'star', 'hearts'] as const;
export type DotShape = (typeof dotShapes)[number];
export type EyeOuter = (typeof eyeOuters)[number];
export type EyeInner = (typeof eyeInners)[number];
const f = (v: number) => +v.toFixed(3);

/** Rounded rect with its own radius per corner: tl, tr, br, bl. */
export function rr(x: number, y: number, w: number, h: number, [tl, tr, br, bl]: number[]) {
	const a = (r: number, dx: number, dy: number) => (r ? `a${f(r)} ${f(r)} 0 0 1 ${f(dx)} ${f(dy)}` : '');
	return `M${f(x + tl)} ${f(y)}h${f(w - tl - tr)}${a(tr, tr, tr)}v${f(h - tr - br)}${a(br, -br, br)}h${f(-(w - br - bl))}${a(bl, -bl, -bl)}v${f(-(h - bl - tl))}${a(tl, tl, -tl)}z`;
}
export const circle = (cx: number, cy: number, r: number) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0z`;
function star(x: number, y: number, s: number) {
	let d = '';
	for (let i = 0; i < 10; i++) {
		const t = -Math.PI / 2 + (i * Math.PI) / 5, r = (i % 2 ? 0.3 : 0.6) * s;
		d += `${i ? 'L' : 'M'}${f(x + s / 2 + r * Math.cos(t))} ${f(y + s * 0.54 + r * Math.sin(t))}`;
	}
	return d + 'z';
}
const heart = (x: number, y: number, s: number) => {
	const p = (u: number, v: number) => `${f(x + u * s)} ${f(y + v * s)}`;
	return `M${p(0.5, 0.98)}C${p(0.16, 0.76)} ${p(0, 0.56)} ${p(0.02, 0.32)}A${f(0.245 * s)} ${f(0.245 * s)} 0 0 1 ${p(0.5, 0.16)}A${f(0.245 * s)} ${f(0.245 * s)} 0 0 1 ${p(0.98, 0.32)}C${p(1, 0.56)} ${p(0.84, 0.76)} ${p(0.5, 0.98)}z`;
};
const diamond = (x: number, y: number, s: number) => `M${f(x + s / 2)} ${f(y)}l${f(s / 2)} ${f(s / 2)}l${f(-s / 2)} ${f(s / 2)}l${f(-s / 2)} ${f(-s / 2)}z`;

/** A filled s×s shape at (x, y); shared by modules and eye centers. */
export function solid(kind: EyeInner | 'dots' | 'tiny', x: number, y: number, s: number) {
	switch (kind) {
		case 'square': return `M${x} ${y}h${s}v${s}h${-s}z`;
		case 'rounded': return rr(x, y, s, s, Array(4).fill(s * 0.3));
		case 'circle': case 'dots': return circle(x + s / 2, y + s / 2, s * 0.47);
		case 'tiny': return circle(x + s / 2, y + s / 2, s * 0.38);
		case 'leaf': return rr(x, y, s, s, [s / 2, 0, s / 2, 0]);
		case 'diamond': return diamond(x, y, s);
		case 'star': return star(x, y, s);
		case 'hearts': return heart(x, y, s);
	}
}

/** Module path; shapes that join their neighbors read the matrix around them. */
export function moduleD(shape: DotShape, c: number, r: number, on: (r: number, c: number) => boolean) {
	const up = on(r - 1, c), dn = on(r + 1, c), lt = on(r, c - 1), rt = on(r, c + 1);
	switch (shape) {
		case 'fluid': // round only the corners with nothing next to them
			return rr(c, r, 1, 1, [!up && !lt, !up && !rt, !dn && !rt, !dn && !lt].map((b) => (b ? 0.5 : 0)));
		case 'vbars': return rr(c + 0.1, r, 0.8, 1, [up ? 0 : 0.4, up ? 0 : 0.4, dn ? 0 : 0.4, dn ? 0 : 0.4]);
		case 'hbars': return rr(c, r + 0.1, 1, 0.8, [lt ? 0 : 0.4, rt ? 0 : 0.4, rt ? 0 : 0.4, lt ? 0 : 0.4]);
		case 'rounded': return rr(c + 0.05, r + 0.05, 0.9, 0.9, Array(4).fill(0.28));
		case 'leaf': return rr(c + 0.04, r + 0.04, 0.92, 0.92, [0.46, 0, 0.46, 0]);
		case 'diamond': return diamond(c - 0.08, r - 0.08, 1.16);
		default: return solid(shape, c, r, 1);
	}
}

/** The 7×7 ring of a finder eye at (x, y), drawn even-odd so the middle stays open. */
export function ringD(kind: EyeOuter, x: number, y: number) {
	if (kind === 'dots') {
		let d = '';
		for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if (i === 0 || j === 0 || i === 6 || j === 6) d += circle(x + j + 0.5, y + i + 0.5, 0.45);
		return d;
	}
	if (kind === 'circle') return circle(x + 3.5, y + 3.5, 3.5) + circle(x + 3.5, y + 3.5, 2.5);
	const R = { square: [0, 0, 0, 0], rounded: [2.2, 2.2, 2.2, 2.2], leaf: [2.6, 0, 2.6, 0] }[kind];
	return rr(x, y, 7, 7, R) + rr(x + 1, y + 1, 5, 5, R.map((r) => Math.max(0, r - 1)));
}

const hex = (c: string) => c.replace('#', '').padEnd(6, '0');
/** WCAG relative luminance of #rrggbb. */
export function luminance(c: string) {
	const [r, g, b] = [0, 2, 4].map((i) => {
		const v = parseInt(hex(c).slice(i, i + 2), 16) / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
};

/** Little sample pictures for the option tiles; they draw in currentColor. */
export function dotSample(shape: DotShape) {
	const g = ['11010', '10011', '01110', '11001', '01011'];
	const on = (r: number, c: number) => g[r]?.[c] === '1';
	let d = '';
	for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (on(r, c)) d += moduleD(shape, c, r, on);
	return `<svg viewBox="-.25 -.25 5.5 5.5" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
}
export function eyeSample(outer: EyeOuter, inner: EyeInner) {
	return `<svg viewBox="-.25 -.25 7.5 7.5" aria-hidden="true"><path d="${ringD(outer, 0, 0)}" fill="currentColor" fill-rule="evenodd"/><path d="${solid(inner, 2, 2, 3)}" fill="currentColor"/></svg>`;
}
