// Which filament prints which part: colors matched to the filaments loaded in OrcaSlicer.
import { contrast, luminance } from './shapes.ts';
import { inkOf, type Ink, type PartId, type Style } from './design.ts';

export type Filament = { hex: string; name: string };
export type Printer = { filaments: Filament[]; nozzles: number; bed: [number, number] | null };

export const palette = [
	['Black', '#070908'], ['Dark grey', '#363D40'], ['Grey', '#A7AEB2'], ['White', '#F8FAF8'], ['Pink', '#F5BEE9'],
	['Magenta', '#DC5D8C'], ['Red', '#C23320'], ['Orange', '#DC7C40'], ['Yellow', '#FBE95C'], ['Lime', '#F8FF6B'],
	['Green', '#38B837'], ['Dark green', '#223622'], ['Teal', '#009688'], ['Sky', '#74CABF'], ['Bright blue', '#3E8CE4'],
	['Blue', '#1B3B99'], ['Dark blue', '#081B36'], ['Purple', '#6947B8'], ['Dark purple', '#352A3B'], ['Brown', '#5A3A22']
].map(([name, hex]) => ({ name, hex }));

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const apart = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

/** Follows the loaded filaments: a part picked from slot 2 takes whatever color slot 2 has now. */
export function follow(s: Style, loaded: Filament[]): Style {
	const live = (i: Ink | null) => (i?.slot && loaded[i.slot - 1] ? { hex: loaded[i.slot - 1].hex, slot: i.slot } : i && { hex: i.hex });
	const c = s.colors;
	return { ...s, colors: { base: live(c.base)!, dots: live(c.dots)!, frames: live(c.frames), centers: live(c.centers), art: live(c.art), logo: live(c.logo) } };
}

export type Plan = {
	slot: (id: PartId) => number;
	/** Slots whose color in OrcaSlicer isn't the one in the design. `was` is null for slots it has to add. */
	changes: { slot: number; hex: string; was: string | null }[];
	total: number;
};
/** Gives every part a filament number: a loaded one of its color, else a loaded one nothing uses, else a new one. */
export function plan(s: Style, parts: PartId[], loaded: Filament[]): Plan {
	const byColor = new Map<string, number>(), got = new Map<PartId, number>(), changes: Plan['changes'] = [];
	const inks = parts.map((id) => ({ id, ink: inkOf(s, s.swap ? 'base' : id) }));
	for (const { id, ink } of inks) {
		const slot = ink.slot ?? loaded.findIndex((f) => same(f.hex, ink.hex)) + 1;
		if (slot) got.set(id, slot);
	}
	for (const { id, ink } of inks) {
		if (got.has(id)) continue;
		const key = ink.hex.toLowerCase();
		if (!byColor.has(key)) {
			const used = new Set([...got.values(), ...byColor.values()]);
			let slot = 1;
			while (used.has(slot)) slot++;
			byColor.set(key, slot);
			changes.push({ slot, hex: ink.hex, was: loaded[slot - 1]?.hex ?? null });
		}
		got.set(id, byColor.get(key)!);
	}
	return { slot: (id) => got.get(id) ?? 1, changes, total: new Set(got.values()).size };
}

/** Moves every color to its closest loaded filament, keeping the code readable. Needs two that contrast. */
export function matchLoaded(s: Style, loaded: Filament[]): Style['colors'] | null {
	if (loaded.length < 2) return null;
	const pick = (hex: string, not?: number): Ink => {
		let best = -1;
		loaded.forEach((f, i) => { if (i + 1 !== not && (best < 0 || apart(f.hex, hex) < apart(loaded[best].hex, hex))) best = i; });
		return { hex: loaded[best].hex, slot: best + 1 };
	};
	const c = s.colors;
	let base = pick(c.base.hex), dots = pick(c.dots.hex, base.slot);
	if (contrast(base.hex, dots.hex) < 3 || luminance(dots.hex) > luminance(base.hex)) {
		const order = loaded.map((f, i) => ({ hex: f.hex, slot: i + 1 })).sort((a, b) => luminance(a.hex) - luminance(b.hex));
		dots = order[0]; base = order[order.length - 1];
		if (contrast(base.hex, dots.hex) < 3) return null;
	}
	const near = (i: Ink | null) => {
		if (!i) return null;
		const p = pick(i.hex, base.slot);
		return contrast(p.hex, base.hex) < 3 || p.slot === dots.slot ? null : p;
	};
	return { base, dots, frames: near(c.frames), centers: near(c.centers), art: near(c.art), logo: near(c.logo) };
}
