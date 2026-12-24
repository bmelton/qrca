// Run: node test/check.ts, or node test/check.ts 0/4 for the first quarter. Builds many designs and checks every body is closed, faces outward and overlaps nothing.
// @ts-nocheck
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { kinds, signFor } from '../src/payload.ts';
import { dotShapes, eyeOuters, eyeInners } from '../src/shapes.ts';
import { build, defaultStyle } from '../src/design.ts';
import { icons } from '../src/frames.ts';
import { both, areaOf } from '../src/geo.ts';
import { loadFonts } from '../src/type.ts';
import { bodies, to3mf, toStl, toSvg, drawing } from '../src/out.ts';

loadFonts(['latin', 'latin-ext'].map((s) => { const b = readFileSync(new URL(`../node_modules/@fontsource/fredoka/files/fredoka-${s}-600-normal.woff`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }));

const enc = (id, v) => kinds.find((k) => k.id === id).encode(v);
assert.equal(enc('url', { url: 'orcaslicer.com' }), 'https://orcaslicer.com');
assert.equal(enc('wifi', { ssid: 'Luna;guests', password: 'a:b', security: 'WPA', hidden: 'true' }), String.raw`WIFI:T:WPA;S:Luna\;guests;P:a\:b;H:true;;`);
assert.equal(enc('wifi', { ssid: 'Open', password: '' }), 'WIFI:T:nopass;S:Open;;');
assert.equal(enc('pay', { via: 'cashapp', handle: '$luna', amount: '12.50', note: '' }), 'https://cash.app/$luna/12.50');
assert.equal(enc('pay', { via: 'venmo', handle: '@luna', amount: '5', note: 'hi there' }), 'https://venmo.com/luna?txn=pay&amount=5&note=hi%20there');
assert.match(enc('vcard', { first: 'Luna', last: 'Park', org: 'A, B' }), /^BEGIN:VCARD\r\nVERSION:3.0\r\nN:Park;Luna;;;\r\nFN:Luna Park\r\nORG:A\\, B\r\nEND:VCARD$/);
assert.match(enc('event', { title: 'Open', start: '2026-12-09T15:30', end: '' }), /DTSTART:20261209T153000/);
assert.ok(build('x'.repeat(5000), defaultStyle, null).error);

function solid({ xyz, tri }, label) {
	const n = xyz.length / 3, seen = new Set();
	let vol = 0;
	for (let i = 0; i < tri.length; i += 3) {
		for (let j = 0; j < 3; j++) { const k = tri[i + j] * n + tri[i + ((j + 1) % 3)]; if (seen.has(k)) assert.fail(`${label}: doubled edge`); seen.add(k); }
		const [a, b, c] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3], v = xyz;
		vol += (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6;
	}
	let open = 0;
	for (const k of seen) if (!seen.has((k % n) * n + Math.floor(k / n))) open++;
	return { vol, open };
}
const where = ({ xyz, tri }) => {
	const e = new Map();
	for (let i = 0; i < tri.length; i += 3) for (let j = 0; j < 3; j++) e.set(`${tri[i + j]},${tri[i + ((j + 1) % 3)]}`, 1);
	return [...e.keys()].filter((k) => { const [a, b] = k.split(','); return !e.has(`${b},${a}`); }).slice(0, 6).map((k) => k.split(',').map((v) => xyz.slice(v * 3, v * 3 + 3).map((n) => n.toFixed(4)).join('/')).join(' to ')).join('; ');
};
// A picture with soft edges, a hole and a see-through ground, like an uploaded logo.
const pic = { w: 128, h: 96, rgba: new Uint8ClampedArray(128 * 96 * 4) };
for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) {
	const r = Math.hypot(x - 64, y - 48), i = (y * 128 + x) * 4;
	pic.rgba.set([200, 40, 60, 255 * Math.max(0, Math.min(1, 44 - r)) * Math.max(0, Math.min(1, r - 18))], i);
}
const [shard, shards] = (process.argv[2] ?? '0/1').split('/').map(Number);
let seq = 0;
let count = 0, times = [], bad = [];
function check(label, data, style, p = null, keep = false) {
	if (process.env.LOUD) console.error(label);
	if (!keep && seq++ % shards !== shard) return null;
	const s = { ...structuredClone(defaultStyle), ...style }, t = performance.now(), d = build(data, s, p);
	assert.equal(d.error, null);
	const list = bodies(d, s);
	const ms = performance.now() - t; times.push([ms, label]);
	for (const b of list) {
		const { vol, open } = solid(b.mesh, `${label} ${b.name}`);
		const shape = d.parts.find((q) => q.id === b.id).shape, h = b.id === 'base' ? s.baseH : s.raiseH;
		const want = Math.abs(areaOf(shape)) * d.k ** 2 * h;
		if (open) bad.push(`${label} ${b.name}: ${open} open edges near ${where(b.mesh)}`);
		if (Math.abs(vol - want) > 0.006 * want + 0.01) bad.push(`${label} ${b.name}: volume ${vol.toFixed(2)}, wanted ${want.toFixed(2)}`);
	}
	const top = d.parts.slice(1);
	for (let i = 0; i < top.length; i++) {
		const out = Math.abs(areaOf(top[i].shape)) - Math.abs(areaOf(both(top[i].shape, d.parts[0].shape)));
		if (out > 0.02) bad.push(`${label}: ${top[i].name} hangs over the base by ${out.toFixed(3)}`);
		for (let j = i + 1; j < top.length; j++) { const a = Math.abs(areaOf(both(top[i].shape, top[j].shape))); if (a > 0.002) bad.push(`${label}: ${top[i].name} overlaps ${top[j].name} by ${a.toFixed(4)}`); }
	}
	count++;
	return { d, s, list };
}
const url = 'https://www.orcaslicer.com', long = 'https://example.com/' + 'abc123/'.repeat(30);
for (const dots of dotShapes) for (const data of [url, long]) check(`dots ${dots}`, data, { dots });
for (const eyeOuter of eyeOuters) for (const eyeInner of eyeInners) check(`eyes ${eyeOuter}/${eyeInner}`, url, { eyeOuter, eyeInner });
for (const src of ['orca', 'pic']) for (const clear of [true, false]) for (const plate of [true, false]) for (const dots of ['square', 'diamond', 'fluid'])
	check(`logo ${src} clear=${clear} plate=${plate} ${dots}`, url, { dots, ecc: 'H', logo: { src, size: 0.24, clear, plate, detail: 0.7, flip: false } }, src === 'pic' ? pic : null);
for (const kind of ['label', 'outline']) for (const text of ['Scan me!', 'Crème brûlée & Żubrówka', '']) for (const dots of ['#070908', '#F8FAF8'])
	check(`${kind} "${text}"`, url, { frame: { kind, text }, colors: { ...defaultStyle.colors, art: { hex: '#DC5D8C' }, dots: { hex: dots } } });
const vals = { wifi: { ssid: 'Home guests', password: 'correct horse battery' }, url: { url: 'orcaslicer.com' }, pay: { handle: 'luna' }, vcard: { first: 'Luna', last: 'Park', phone: '+1 555 010 0199', email: 'luna@example.com', title: 'Chef', org: 'Cafe' }, place: { where: '123 Main St' }, event: { title: 'Open house', start: '2026-12-09T15:30', where: 'Here' }, email: { to: 'a@example.com' }, phone: { tel: '+1 555 010 0199' }, sms: { tel: '+1 555 010 0199' }, text: { text: 'Hello' } };
let shown;
for (const k of kinds) for (const nfc of [true, false]) { const v = Object.fromEntries(k.fields.map((f) => [f.key, vals[k.id][f.key] ?? ''])); const r = check(`sign ${k.id}`, k.encode(v), { frame: { kind: 'sign', ...signFor(k.id, v), nfc } }); }
const wifi = Object.fromEntries(kinds.find((k) => k.id === 'wifi').fields.map((f) => [f.key, vals.wifi[f.key] ?? '']));
shown = check('sign shown', enc('wifi', wifi), { frame: { kind: 'sign', ...signFor('wifi', wifi), nfc: true } }, null, true);
const out = (f) => new URL('../out/' + f, import.meta.url);
mkdirSync(out(''), { recursive: true });
const slots = { base: 1, dots: 2, frames: 3, centers: 4, art: 2, words: 2, logo: 3 };
writeFileSync(out('sign.svg'), toSvg(drawing(shown.d), 1200));
writeFileSync(out('sign.3mf'), to3mf('Sign', shown.list, (id) => slots[id]));
// Lots of lettering and codes of every size: the rare slivers turn up here.
const words = 'the quick brown fox jumps over a lazy dog QUARTZ sphinx of black vow 0123456789 &@#%?!'.split(' ');
for (let i = 0; i < 160; i++) {
	const w = (n) => Array.from({ length: n }, (_, j) => words[(i * 7 + j * 5 + n) % words.length]).join(' ');
	const frame = i % 3 ? { kind: 'sign', icon: Object.keys(icons)[i % 14], title: w(2), subtitle: w(3), rows: [{ icon: Object.keys(icons)[(i + 5) % 14], label: w(1), value: w(3) }], caption: w(2), nfc: i % 2 === 0, nfcText: w(2) } : { kind: i % 2 ? 'label' : 'outline', text: w(2) };
	check(`mix ${i}`, 'x'.repeat(5 + ((i * 13) % 400)), { frame, dots: dotShapes[i % 11], eyeOuter: eyeOuters[i % 5], eyeInner: eyeInners[i % 7], margin: i % 5, width: 40 + i, signWidth: 90 + i, ecc: 'LMQH'[i % 4] });
}
const l = check('shown', url, { frame: { kind: 'label', text: 'Scan me!' }, ecc: 'H', logo: { src: 'pic', size: 0.24, clear: true, plate: true, detail: 0.7, flip: false } }, pic, true);
writeFileSync(out('label.svg'), toSvg(drawing(l.d), 900));
writeFileSync(out('label.stl'), toStl(l.list));
times.sort((a, b) => b[0] - a[0]);
console.log(times.slice(0, 5).map(([t, l]) => `${t.toFixed(0)} ms ${l}`).join('\n'));
console.log(`${count} designs in ${(performance.now() / 1000).toFixed(0)} s, median ${times[count >> 1][0].toFixed(0)} ms, sign ${shown.list.reduce((n, b) => n + b.mesh.tri.length / 3, 0)} triangles`);
console.log(bad.length ? `${bad.length} problems\n${bad.slice(0, 30).join('\n')}` : 'all bodies closed, none overlap');
process.exitCode = bad.length ? 1 : 0;
