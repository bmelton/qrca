// 2D outlines for every body: SVG path data in, clean polygons out. Coordinates are module units until meshing.
import ClipperLib from 'clipper-lib';
import earcut from 'earcut';
import { contours } from 'd3-contour';

const S = 1e4; // Clipper works in whole numbers; 1/10000 of a module is far below what prints
const TOL = 0.006; // how far a flattened curve may stray, in modules

type Pt = { X: number; Y: number };
/** A set of closed rings in Clipper units. */
export type Shape = Pt[][];
/** One solid outline with its holes. */
export type Island = { outer: Pt[]; holes: Pt[][] };
/** x' = a·x + e, y' = d·y + f */
export type Move = { a: number; d: number; e: number; f: number };
const still: Move = { a: 1, d: 1, e: 0, f: 0 };

const { ClipType, PolyType, PolyFillType, JoinType, EndType } = ClipperLib;
const NZ = PolyFillType.pftNonZero, EO = PolyFillType.pftEvenOdd;

// ---- SVG path data to polylines ----

function arc(out: number[][], x0: number, y0: number, rx: number, ry: number, rot: number, large: number, sweep: number, x: number, y: number, tol: number) {
	if (!rx || !ry || (x0 === x && y0 === y)) { out.push([x, y]); return; }
	const p = (rot * Math.PI) / 180, c = Math.cos(p), s = Math.sin(p);
	const dx = (x0 - x) / 2, dy = (y0 - y) / 2;
	const u = c * dx + s * dy, v = -s * dx + c * dy;
	let a = Math.abs(rx), b = Math.abs(ry);
	const grow = Math.sqrt((u * u) / (a * a) + (v * v) / (b * b));
	if (grow > 1) { a *= grow; b *= grow; }
	const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (a * a * b * b - a * a * v * v - b * b * u * u) / (a * a * v * v + b * b * u * u)));
	const cu = (k * a * v) / b, cv = (-k * b * u) / a;
	const cx = c * cu - s * cv + (x0 + x) / 2, cy = s * cu + c * cv + (y0 + y) / 2;
	const t0 = Math.atan2((v - cv) / b, (u - cu) / a);
	let dt = Math.atan2((-v - cv) / b, (-u - cu) / a) - t0;
	if (sweep && dt < 0) dt += 2 * Math.PI;
	if (!sweep && dt > 0) dt -= 2 * Math.PI;
	const step = 2 * Math.acos(Math.max(0, 1 - tol / Math.max(a, b, tol)));
	const n = Math.max(2, Math.ceil(Math.abs(dt) / step));
	for (let i = 1; i < n; i++) {
		const t = t0 + (dt * i) / n, px = a * Math.cos(t), py = b * Math.sin(t);
		out.push([cx + c * px - s * py, cy + s * px + c * py]);
	}
	out.push([x, y]);
}

/** Splits path data into polylines; `closed` tells which ones ended in z. */
function flatten(d: string, tol: number) {
	const subs: { pts: number[][]; closed: boolean }[] = [];
	const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
	let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur: number[][] = [], hx = 0, hy = 0, last = '';
	const n = () => Number(tokens[i++]);
	const end = (closed: boolean) => { if (cur.length > 1) subs.push({ pts: cur, closed }); cur = []; };
	const curve = (p: number[][]) => {
		const span = p.slice(1).reduce((m, q, j) => m + Math.hypot(q[0] - p[j][0], q[1] - p[j][1]), 0);
		const steps = Math.min(48, Math.max(3, Math.ceil(Math.sqrt(span / tol) * 0.55)));
		for (let s = 1; s <= steps; s++) {
			const t = s / steps;
			let q = p;
			while (q.length > 1) q = q.slice(1).map((b, j) => [q[j][0] + (b[0] - q[j][0]) * t, q[j][1] + (b[1] - q[j][1]) * t]);
			cur.push(q[0]);
		}
	};
	while (i < tokens.length) {
		if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
		const r = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
		if (C !== 'M' && C !== 'Z' && !cur.length) cur.push([x, y]);
		if (C === 'M') {
			end(false);
			x = n() + (r ? x : 0); y = n() + (r ? y : 0); sx = x; sy = y; cur = [[x, y]];
			cmd = r ? 'l' : 'L';
		} else if (C === 'L') { x = n() + (r ? x : 0); y = n() + (r ? y : 0); cur.push([x, y]); }
		else if (C === 'H') { x = n() + (r ? x : 0); cur.push([x, y]); }
		else if (C === 'V') { y = n() + (r ? y : 0); cur.push([x, y]); }
		else if (C === 'C' || C === 'S') {
			const ox = r ? x : 0, oy = r ? y : 0;
			const c1 = C === 'C' ? [n() + ox, n() + oy] : /[CS]/.test(last) ? [2 * x - hx, 2 * y - hy] : [x, y];
			hx = n() + ox; hy = n() + oy;
			const e = [n() + ox, n() + oy];
			curve([[x, y], c1, [hx, hy], e]); [x, y] = e;
		} else if (C === 'Q') {
			const ox = r ? x : 0, oy = r ? y : 0;
			hx = n() + ox; hy = n() + oy;
			const e = [n() + ox, n() + oy];
			curve([[x, y], [hx, hy], e]); [x, y] = e;
		} else if (C === 'A') {
			const a = [n(), n(), n(), n(), n()], ex = n() + (r ? x : 0), ey = n() + (r ? y : 0);
			arc(cur, x, y, a[0], a[1], a[2], a[3], a[4], ex, ey, tol); x = ex; y = ey;
		} else if (C === 'Z') { end(true); x = sx; y = sy; }
		else throw new Error(`Path command ${cmd} is not supported`);
		last = C;
	}
	end(false);
	return subs;
}

const toInt = (pts: number[][], m: Move): Pt[] => pts.map(([x, y]) => ({ X: Math.round((x * m.a + m.e) * S), Y: Math.round((y * m.d + m.f) * S) }));

// ---- outlines ----

function clip(type: number, a: Shape, b: Shape, fill = NZ): Shape {
	const c = new ClipperLib.Clipper(0);
	const out: Shape = [];
	if (a.length) c.AddPaths(a, PolyType.ptSubject, true);
	if (b.length) c.AddPaths(b, PolyType.ptClip, true);
	c.Execute(type, out, fill, NZ);
	return out;
}
export const union = (...s: Shape[]) => clip(ClipType.ctUnion, s.flat(), []);
export const minus = (a: Shape, b: Shape) => (b.length ? clip(ClipType.ctDifference, a, b) : a);
export const both = (a: Shape, b: Shape) => clip(ClipType.ctIntersection, a, b);

/** The filled area of path data. */
export function fill(d: string, m = still, evenOdd = false): Shape {
	const rings = flatten(d, TOL / Math.max(Math.abs(m.a), Math.abs(m.d))).map((s) => toInt(s.pts, m));
	return clip(ClipType.ctUnion, rings, [], evenOdd ? EO : NZ);
}

/** The area a round pen of width `w` (in the path's own units) leaves along path data. */
export function stroke(d: string, w: number, m = still): Shape {
	const o = new ClipperLib.ClipperOffset(2, TOL * S);
	for (const s of flatten(d, TOL / Math.abs(m.a))) {
		const pts = toInt(s.pts, m);
		// An icon dot is a line with no length: give it a hair, so it still leaves a round mark.
		if (!s.closed && pts.every((p) => p.X === pts[0].X && p.Y === pts[0].Y)) pts.splice(1, pts.length, { X: pts[0].X + 2, Y: pts[0].Y });
		o.AddPath(pts, JoinType.jtRound, s.closed ? EndType.etClosedLine : EndType.etOpenRound);
	}
	const out: Shape = [];
	o.Execute(out, (w * Math.abs(m.a) * S) / 2);
	return union(out);
}

const rectD = (x: number, y: number, w: number, h: number, r = 0) =>
	r ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`
		: `M${x} ${y}h${w}v${h}h${-w}z`;
export const rect = (x: number, y: number, w: number, h: number, r = 0) => fill(rectD(x, y, w, h, r));
export const rectLine = (x: number, y: number, w: number, h: number, r: number, pen: number) => stroke(rectD(x, y, w, h, r), pen);

/** Draws a small icon (path, rect and circle tags) with a round pen. */
export function icon(tags: string, m: Move, pen = 2.2): Shape {
	const num = (t: string, k: string) => Number(t.match(new RegExp(`\\b${k}="([^"]+)"`))?.[1] ?? 0);
	return union(...(tags.match(/<\w+[^>]*>/g) ?? []).map((t) => {
		if (t.startsWith('<path')) return stroke(t.match(/ d="([^"]+)"/)![1], pen, m);
		if (t.startsWith('<rect')) return stroke(rectD(num(t, 'x'), num(t, 'y'), num(t, 'width'), num(t, 'height'), num(t, 'rx')), pen, m);
		const x = num(t, 'cx'), y = num(t, 'cy'), r = num(t, 'r');
		return stroke(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`, pen, m);
	}));
}

/** Outlines of a w×h picture of ink (0 to 1), scaled to fit. */
export function trace(ink: Float32Array | number[], w: number, h: number, m: Move): Shape {
	const [c] = contours().size([w, h]).smooth(true).thresholds([0.5])(ink as number[]);
	const rings = c.coordinates.flat().map((r) => toInt(r.slice(0, -1), m));
	// A third of a pixel of wobble comes from the picture, not the design.
	return clip(ClipType.ctUnion, rings.map((r) => thin(r, 0.3 * Math.abs(m.a) * S)).filter((r) => r.length > 2), [], EO);
}

/** Drops the points of a ring that stray less than `tol` from the line through their neighbors. */
function thin(r: Pt[], tol: number): Pt[] {
	if (r.length < 5) return r;
	const keep = new Uint8Array(r.length + 1), pts = [...r, r[0]], half = r.length >> 1;
	keep[0] = keep[half] = keep[r.length] = 1;
	const todo = [[0, half], [half, r.length]];
	while (todo.length) {
		const [a, b] = todo.pop()!, p = pts[a], q = pts[b], len = Math.hypot(q.X - p.X, q.Y - p.Y);
		let far = tol, at = -1;
		for (let i = a + 1; i < b; i++) {
			const v = pts[i], off = len ? Math.abs((q.X - p.X) * (p.Y - v.Y) - (p.X - v.X) * (q.Y - p.Y)) / len : Math.hypot(v.X - p.X, v.Y - p.Y);
			if (off > far) { far = off; at = i; }
		}
		if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
	}
	return r.filter((_, i) => keep[i]);
}

function nest(s: Shape): Island[] {
	const c = new ClipperLib.Clipper(0), tree = new ClipperLib.PolyTree();
	if (s.length) c.AddPaths(s, PolyType.ptSubject, true);
	c.Execute(ClipType.ctUnion, tree, EO, EO);
	return ClipperLib.JS.PolyTreeToExPolygons(tree);
}
/** The separate outlines of a shape. */
export const islands = (s: Shape): Island[] =>
	nest(s).flatMap(({ outer, holes }) => {
		// Dots that meet corner to corner would share an edge between two solids. Pulling every outline
		// in by a hair (about a micron) keeps them properly apart.
		const o = new ClipperLib.ClipperOffset(4), apart: Shape = [];
		o.AddPaths([outer, ...holes], JoinType.jtMiter, EndType.etClosedPolygon);
		o.Execute(apart, -6);
		// Specks shorter than that hair can fold back on themselves and trip the triangulation.
		return nest(ClipperLib.Clipper.CleanPolygons(apart, 6).filter((r: Pt[]) => r.length > 2));
	});

/** SVG path data (even-odd) for drawing a shape. */
export const toPath = (s: Shape) => s.map((r) => 'M' + r.map((p) => `${+(p.X / S).toFixed(3)} ${+(p.Y / S).toFixed(3)}`).join('L') + 'z').join('');
export const areaOf = (s: Shape) => s.reduce((t, r) => t + ClipperLib.Clipper.Area(r), 0) / S / S;
export function boundsOf(s: Shape) {
	const xs = s.flat().map((p) => p.X / S), ys = s.flat().map((p) => p.Y / S);
	return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// ---- bodies ----

/** x, y, z triples and triangle corner indexes, in mm. */
export type Mesh = { xyz: number[]; tri: number[] };

/** Triangles over an outline with holes, all turning left, that use every one of its corners. */
function cap(flat: number[], starts: number[]) {
	const turn = (a: number, b: number, c: number) =>
		(flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * c] - flat[2 * a]) * (flat[2 * b + 1] - flat[2 * a + 1]);
	const raw = earcut(flat, starts), out: number[][] = [], n = flat.length / 2;
	for (let i = 0; i < raw.length; i += 3) {
		const [a, b, c] = raw.slice(i, i + 3), t = turn(a, b, c);
		if (t) out.push(t > 0 ? [a, b, c] : [a, c, b]);
	}
	// Earcut skips corners that sit on a straight line with others, which would leave hairline cracks
	// against the walls. Split the triangles along any edge that passes over such a corner.
	const edges = new Set<number>(), key = (a: number, b: number) => a * n + b;
	const each = (t: number[], f: (k: number) => void) => t.forEach((a, i) => f(key(a, t[(i + 1) % 3])));
	out.forEach((t) => each(t, (k) => edges.add(k)));
	const ring = new Set<number>();
	[0, ...starts].forEach((from, i) => { const to = starts[i] ?? n; for (let j = from; j < to; j++) { const b = j + 1 < to ? j + 1 : from; ring.add(key(j, b)); ring.add(key(b, j)); } });
	for (let i = 0; i < out.length; i++) {
		const t = out[i];
		for (let e = 0; e < 3; e++) {
			const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3];
			if (edges.has(key(b, a)) || ring.has(key(a, b))) continue;
			const dx = flat[2 * b] - flat[2 * a], dy = flat[2 * b + 1] - flat[2 * a + 1], len = dx * dx + dy * dy;
			let best = -1, near = Infinity;
			for (let v = 0; v < n; v++) {
				if (v === a || v === b) continue;
				const along = (flat[2 * v] - flat[2 * a]) * dx + (flat[2 * v + 1] - flat[2 * a + 1]) * dy;
				if (along > 0 && along < len && along < near && turn(a, b, v) === 0) { best = v; near = along; }
			}
			if (best < 0) continue;
			each(t, (k) => edges.delete(k));
			out[i] = [a, best, c];
			out.push([best, b, c]);
			each(out[i], (k) => edges.add(k)); each(out[out.length - 1], (k) => edges.add(k));
			i--;
			break;
		}
	}
	return out;
}

/** Extrudes a shape from z0 to z1. `k` is mm per module; (left, bottom) in modules becomes the plate corner; `whole` keeps the exact size. */
export function extrude(s: Shape, z0: number, z1: number, k: number, left: number, bottom: number, whole = false): Mesh {
	const xyz: number[] = [], tri: number[] = [];
	for (const { outer, holes } of whole ? nest(s) : islands(s)) {
		const rings = [outer, ...holes], flat: number[] = [], starts: number[] = [];
		rings.forEach((r, i) => { if (i) starts.push(flat.length / 2); for (const p of r) flat.push(p.X, -p.Y); });
		const n = flat.length / 2, at = xyz.length / 3;
		for (const z of [z0, z1]) for (let i = 0; i < n; i++) xyz.push((flat[2 * i] / S - left) * k, (flat[2 * i + 1] / S + bottom) * k, z);
		for (const [a, b, c] of cap(flat, starts)) {
			tri.push(at + a, at + c, at + b, at + n + a, at + n + b, at + n + c);
		}
		let from = 0;
		rings.forEach((r, i) => {
			let area = 0;
			for (let j = 0; j < r.length; j++) { const p = r[j], q = r[(j + 1) % r.length]; area += p.X * -q.Y - q.X * -p.Y; }
			const flip = area > 0 !== (i === 0); // the solid must be on the left of every wall
			for (let j = 0; j < r.length; j++) {
				let a = at + from + j, b = at + from + ((j + 1) % r.length);
				if (flip) [a, b] = [b, a];
				tri.push(a, b, b + n, a, b + n, a + n);
			}
			from += r.length;
		});
	}
	return { xyz, tri };
}
