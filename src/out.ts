// Files made from a design: 3MF for OrcaSlicer, plus STL and SVG to save.
import { zipSync, strToU8 } from 'fflate';
import { extrude, toPath, type Mesh } from './geo.ts';
import type { Design, Part, PartId, Style } from './design.ts';

export type Body = { id: PartId; name: string; mesh: Mesh };
export const bodies = (d: Design, s: Style): Body[] =>
	d.parts.map((p) => {
		const [z0, z1] = p.id === 'base' ? [0, s.baseH] : [s.baseH, s.baseH + s.raiseH];
		return { id: p.id, name: p.name, mesh: extrude(p.shape, z0, z1, d.k, d.box.x, d.box.y + d.box.h, p.id === 'base') };
	});

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const mm = (v: number) => String(+v.toFixed(4));

/** One object made of named parts, each with its own filament. */
export function to3mf(name: string, list: Body[], slot: (id: PartId) => number): Uint8Array {
	const whole = list.length + 1;
	const head = '<?xml version="1.0" encoding="UTF-8"?>\n';
	const objects = list.map(({ mesh }, i) => {
		const v: string[] = [], t: string[] = [];
		for (let j = 0; j < mesh.xyz.length; j += 3) v.push(`<vertex x="${mm(mesh.xyz[j])}" y="${mm(mesh.xyz[j + 1])}" z="${mm(mesh.xyz[j + 2])}"/>`);
		for (let j = 0; j < mesh.tri.length; j += 3) t.push(`<triangle v1="${mesh.tri[j]}" v2="${mesh.tri[j + 1]}" v3="${mesh.tri[j + 2]}"/>`);
		return `<object id="${i + 1}" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`;
	});
	const model = `${head}<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.join('')}`
		+ `<object id="${whole}" type="model"><components>${list.map((_, i) => `<component objectid="${i + 1}"/>`).join('')}</components></object>`
		+ `</resources><build><item objectid="${whole}"/></build></model>`;
	const meta = (k: string, v: string | number) => `<metadata key="${k}" value="${esc(String(v))}"/>`;
	const config = `${head}<config><object id="${whole}">${meta('name', name)}${meta('extruder', slot('base'))}`
		+ list.map((b, i) => `<part id="${i + 1}" subtype="normal_part">${meta('name', b.name)}${meta('extruder', slot(b.id))}</part>`).join('')
		+ '</object></config>';
	return zipSync({
		'[Content_Types].xml': strToU8(`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
		'_rels/.rels': strToU8(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
		'3D/3dmodel.model': strToU8(model),
		'Metadata/model_settings.config': strToU8(config)
	});
}

/** Every body in one binary STL. STL has no names or colors. */
export function toStl(list: Body[]): Uint8Array {
	const count = list.reduce((n, b) => n + b.mesh.tri.length / 3, 0);
	const v = new DataView(new ArrayBuffer(84 + count * 50));
	v.setUint32(80, count, true);
	let o = 84;
	for (const { mesh } of list)
		for (let i = 0; i < mesh.tri.length; i += 3) {
			const p = [0, 1, 2].map((j) => mesh.xyz.slice(mesh.tri[i + j] * 3, mesh.tri[i + j] * 3 + 3));
			const [a, b] = [1, 2].map((j) => p[j].map((c, x) => c - p[0][x]));
			const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = Math.hypot(...c) || 1;
			[...c.map((x) => x / len), ...p.flat()].forEach((x, j) => v.setFloat32(o + j * 4, x, true));
			o += 50;
		}
	return new Uint8Array(v.buffer);
}

export type Drawn = { box: Design['box']; paths: { id: PartId; d: string; hex: string }[] };
export const drawing = (d: Design): Drawn => ({ box: d.box, paths: d.parts.map((p: Part) => ({ id: p.id, d: toPath(p.shape), hex: p.ink.hex })) });

/** `picture` swaps the one-color logo for the original image; `clear` leaves the base out. */
export function toSvg(w: Drawn, px: number, o: { picture?: { src: string; x: number; y: number; s: number }; clear?: boolean } = {}) {
	const { x, y, w: W, h: H } = w.box, f = (v: number) => +v.toFixed(3);
	const body = w.paths
		.filter((p) => !(o.clear && p.id === 'base') && !(o.picture && p.id === 'logo'))
		.map((p) => `<path d="${p.d}" fill="${p.hex}" fill-rule="evenodd"/>`).join('');
	const pic = o.picture ? `<image href="${esc(o.picture.src)}" x="${f(o.picture.x)}" y="${f(o.picture.y)}" width="${f(o.picture.s)}" height="${f(o.picture.s)}"/>` : '';
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x)} ${f(y)} ${f(W)} ${f(H)}" width="${px}" height="${Math.round((px * H) / W)}" role="img" aria-label="QR code">${body}${pic}</svg>`;
}
