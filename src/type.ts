// Lettering for frames: Fredoka SemiBold (SIL Open Font License), as outlines.
import opentype, { type Font } from 'opentype.js';

let fonts: Font[] = [];
export const loadFonts = (files: ArrayBuffer[]) => { fonts = files.map((f) => opentype.parse(f)); };

const known = new Map<string, { font: Font; index: number } | null>();
function glyphFor(ch: string) {
	if (!known.has(ch)) {
		const font = fonts.find((f) => f.charToGlyphIndex(ch) > 0);
		known.set(ch, font ? { font, index: font.charToGlyphIndex(ch) } : null);
	}
	return known.get(ch);
}

/** Path data for one line of text with its baseline at y = 0. */
export function textPath(text: string, size: number, spacing: number) {
	let x = 0, d = '', prev: { font: Font; index: number } | null = null;
	const missing: string[] = [];
	for (const ch of text.normalize('NFC').replace(/[\u2010\u2011]/g, '-')) {
		const g = glyphFor(ch) ?? (/\s/.test(ch) ? glyphFor(' ') : null);
		if (!g) { missing.push(ch); prev = null; continue; }
		const k = size / g.font.unitsPerEm, glyph = g.font.glyphs.get(g.index);
		if (prev && prev.font === g.font) x += g.font.getKerningValue(g.font.glyphs.get(prev.index), glyph) * k;
		d += glyph.getPath(x, 0, size).toPathData(3);
		x += (glyph.advanceWidth ?? 0) * k + spacing;
		prev = g;
	}
	return { d, width: Math.max(0.001, x - spacing), cap: size * 0.7, missing };
}
