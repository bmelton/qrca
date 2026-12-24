<script lang="ts">
	import { untrack } from 'svelte';
	import { kinds, missing, signFor } from './payload.ts';
	import { icons, iconNames, type Icon } from './frames.ts';
	import type { Ecc } from './qr.ts';
	import { dotShapes, eyeOuters, eyeInners, dotSample, eyeSample, contrast, luminance, type DotShape, type EyeOuter, type EyeInner } from './shapes.ts';
	import { build, defaultStyle, inkOf, partNames, type Ink, type Style, type Trace } from './design.ts';
	import { bodies, drawing, to3mf, toStl, toSvg } from './out.ts';
	import { follow, matchLoaded, palette, plan, type Printer } from './colors.ts';
	import { inOrca, listen, send, toBase64 } from './host.ts';
	import { scans } from './scan.ts';
	import { mark } from './mark.ts';

	const dotNames: Record<DotShape, string> = {
		square: 'Square', dots: 'Dots', rounded: 'Soft', fluid: 'Fluid', leaf: 'Leaf', diamond: 'Diamond',
		star: 'Stars', hearts: 'Hearts', vbars: 'Columns', hbars: 'Rows', tiny: 'Tiny dots'
	};
	const outerNames: Record<EyeOuter, string> = { square: 'Square', rounded: 'Soft', circle: 'Circle', leaf: 'Leaf', dots: 'Dotted' };
	const innerNames: Record<EyeInner, string> = { square: 'Square', rounded: 'Soft', circle: 'Circle', leaf: 'Leaf', diamond: 'Diamond', star: 'Star', hearts: 'Heart' };
	const eccs: [Ecc, string, string][] = [
		['L', 'Low', 'Recovers 7%. Smallest code.'], ['M', 'Medium', 'Recovers 15%. A good default.'],
		['Q', 'Quartile', 'Recovers 25%.'], ['H', 'High', 'Recovers 30%. Best with a logo.']
	];
	const looks = [
		{ name: 'Classic', a: '#070908', eye: null, bg: '#F8FAF8' }, { name: 'Orca', a: '#070908', eye: '#009688', bg: '#F8FAF8' },
		{ name: 'Navy', a: '#081B36', eye: '#1B3B99', bg: '#F8FAF8' }, { name: 'Party', a: '#070908', eye: '#DC5D8C', bg: '#F8FAF8' },
		{ name: 'Fire', a: '#070908', eye: '#C23320', bg: '#F8FAF8' }, { name: 'Grape', a: '#352A3B', eye: '#6947B8', bg: '#F8FAF8' },
		{ name: 'Forest', a: '#223622', eye: '#070908', bg: '#F8FAF8' }, { name: 'Bee', a: '#070908', eye: null, bg: '#FBE95C' },
		{ name: 'Blush', a: '#070908', eye: null, bg: '#F5BEE9' }
	];
	const frameKinds = [['none', 'None'], ['label', 'Label'], ['outline', 'Outline'], ['sign', 'Sign']] as const;
	const iconList = Object.keys(icons) as Icon[];
	const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

	// ---- state, remembered by the plugin between visits ----
	let kindId = $state('url');
	let values = $state<Record<string, Record<string, string>>>({});
	let style = $state<Style>(clone(defaultStyle));
	let signAuto = $state(true);
	let printer = $state<Printer>({ filaments: [], nozzles: 1, bed: null });
	let version = $state('');
	let loaded = $state(!inOrca);
	let busy = $state(false);
	let note = $state<{ ok: boolean; text: string } | null>(null);

	listen((m) => {
		if (m?.printer) printer = m.printer;
		if (m?.cmd === 'init') {
			version = m.version;
			const s = m.state;
			if (s?.style) {
				kindId = s.kindId ?? 'url'; values = s.values ?? {}; signAuto = s.signAuto ?? true;
				style = { ...clone(defaultStyle), ...s.style, colors: { ...clone(defaultStyle.colors), ...s.style.colors } };
			} else {
				const c = matchLoaded(style, printer.filaments);
				if (c) style.colors = c;
			}
			loaded = true;
		} else if (m?.cmd === 'done') { busy = false; note = { ok: m.ok, text: m.text }; }
	});
	send({ cmd: 'hello' });
	const refresh = () => send({ cmd: 'printer' });

	let saveTimer = 0;
	$effect(() => {
		const state = $state.snapshot({ kindId, values, style, signAuto });
		if (!loaded) return;
		clearTimeout(saveTimer);
		saveTimer = window.setTimeout(() => send({ cmd: 'state', state }), 600);
	});

	// ---- the design ----
	const kind = $derived(kinds.find((k) => k.id === kindId) ?? kinds[0]);
	const v = $derived.by(() => {
		const cur = values[kind.id] ?? {};
		return Object.fromEntries(kind.fields.map((f) => [f.key, cur[f.key] ?? ''])) as Record<string, string>;
	});
	function setField(key: string, value: string) {
		values[kind.id] = { ...(values[kind.id] ?? {}), [key]: value };
		fieldError = null;
	}
	const gap = $derived(missing(kind, v));
	const payload = $derived(gap ? 'https://www.orcaslicer.com' : kind.encode(v));
	let picture = $state.raw<Trace | null>(null);
	const live = $derived(follow($state.snapshot(style) as Style, printer.filaments));
	const design = $derived(build(payload, live, picture));
	const drawn = $derived(drawing(design));
	const has = (id: string) => design.parts.some((p) => p.id === id);
	const fils = $derived(plan(live, design.parts.map((p) => p.id), printer.filaments));
	const size = $derived({ w: design.box.w * design.k, h: design.box.h * design.k });
	const round = (n: number, d = 1) => String(+n.toFixed(d));

	const ground = $derived(live.colors.base.hex);
	const codeInks = $derived((['dots', 'frames', 'centers'] as const).map((id) => inkOf(live, id).hex));
	const worst = $derived(Math.min(...codeInks.map((c) => contrast(c, ground))));
	const warnings = $derived(
		[
			worst < 3 && `Low contrast (${worst.toFixed(1)}:1). Darken the dots or lighten the base; aim for 4:1 or more.`,
			codeInks.some((c) => luminance(c) > luminance(ground)) && 'Light dots on a darker base. Some phone cameras can’t read flipped codes, so dark on light is safest.',
			style.logo?.clear && (style.ecc === 'L' || style.ecc === 'M') && 'The logo covers dots. Set error correction to High under Fine tuning so the code still reads.',
			style.logo && !has('logo') && 'Nothing in this picture stands apart from the base color. Move Detail to the right, or flip it.',
			style.margin < 2 && 'A thin quiet border can make codes hard to read. 2 or more is safer.',
			design.k < 0.8 && !design.error && `Each dot is only ${round(design.k, 2)} mm wide, close to what a 0.4 mm nozzle can draw. Make it wider, or shorten what it opens.`,
			design.textMm > 0 && design.textMm < 2.5 && `The smallest words are ${round(design.textMm)} mm tall and may not print cleanly. Make the plaque wider.`,
			design.missing && `The lettering has no shape for ${design.missing}, so it is left out.`,
			printer.bed && (size.w > Math.max(...printer.bed) || size.h > Math.max(...printer.bed) || Math.min(size.w, size.h) > Math.min(...printer.bed)) && `That’s larger than your ${printer.bed.map((b) => round(b, 0)).join(' × ')} mm bed.`,
			!style.swap && printer.nozzles > 1 && fils.total > printer.nozzles && `That’s ${fils.total} filaments, and your printer holds ${printer.nozzles}.`
		].filter(Boolean) as string[]
	);

	// ---- scan check: read the drawn picture, the way a phone would ----
	let scan = $state<'checking' | 'yes' | 'no'>('checking');
	const scanText = { checking: 'Checking that it scans…', yes: 'Scans', no: 'This might not scan. Try simpler corners, a smaller logo or darker dots.' };
	function paint(w: number, o: { under?: string; clear?: boolean; pic?: HTMLImageElement | null } = {}) {
		const c = document.createElement('canvas'), { box } = drawn, k = w / box.w;
		c.width = w; c.height = Math.round(box.h * k);
		const x = c.getContext('2d')!;
		if (o.under) { x.fillStyle = o.under; x.fillRect(0, 0, c.width, c.height); }
		x.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
		for (const p of drawn.paths) {
			if ((o.clear && p.id === 'base') || (o.pic && p.id === 'logo')) continue;
			x.fillStyle = p.hex; x.fill(new Path2D(p.d), 'evenodd');
		}
		if (o.pic && design.logoBox) {
			const b = design.logoBox, q = b.s / Math.max(o.pic.naturalWidth, o.pic.naturalHeight), pw = o.pic.naturalWidth * q, ph = o.pic.naturalHeight * q;
			x.drawImage(o.pic, b.x + (b.s - pw) / 2, b.y + (b.s - ph) / 2, pw, ph);
		}
		return c;
	}
	$effect(() => {
		const want = payload;
		void drawn;
		if (design.error) return;
		scan = 'checking';
		const t = setTimeout(async () => {
			let ok = false;
			try { ok = await scans(paint(Math.round(Math.max(480, design.box.w * 8)), { under: '#FFFFFF' }), want); } catch (e) { console.error(e); }
			if (want === payload) scan = ok ? 'yes' : 'no';
		}, 250);
		return () => clearTimeout(t);
	});

	// ---- out to the plate, or to a file ----
	let fieldError = $state<string | null>(null);
	let form: HTMLElement;
	function ready() {
		if (design.error) { form.querySelector<HTMLElement>('input, textarea')?.focus(); return false; }
		if (!gap) return true;
		fieldError = 'Fill this in first.';
		document.getElementById(`f-${gap.key}`)?.focus();
		return false;
	}
	const title = $derived(`QR ${kind.name.replace('\u2011', '-')}`);
	function add() {
		if (!ready() || busy) return;
		busy = true; note = null;
		setTimeout(() => { // let the button change first; big signs take a moment
			try {
				const zip = to3mf(title, bodies(design, live), fils.slot);
				send({ cmd: 'add', name: title, w: size.w, h: size.h, file: toBase64(zip), swapAt: style.swap ? style.baseH : null });
				if (!inOrca) { busy = false; note = { ok: false, text: 'Open this page inside OrcaSlicer to add it to the plate.' }; }
			} catch (e) { busy = false; note = { ok: false, text: `Could not build the model. ${e}` }; }
		}, 30);
	}
	let seeThrough = $state(false);
	let pngSize = $state(1024);
	const image = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
	async function save(type: 'png' | 'svg' | 'stl' | '3mf') {
		if (!ready() || busy) return;
		note = null;
		const own = style.logo && style.logo.src !== 'orca' ? style.logo.src : null;
		let file: Uint8Array;
		if (type === 'png') {
			const url = paint(pngSize, { clear: seeThrough, pic: own ? await image(own) : null }).toDataURL('image/png');
			file = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
		} else if (type === 'svg') file = new TextEncoder().encode(toSvg(drawn, 1024, { clear: seeThrough, picture: own && design.logoBox ? { src: own, ...design.logoBox } : undefined }));
		else if (type === 'stl') file = toStl(bodies(design, live));
		else file = to3mf(title, bodies(design, live), fils.slot);
		busy = true;
		send({ cmd: 'save', name: `${title}.${type}`, file: toBase64(file) });
		if (!inOrca) busy = false;
	}

	// ---- logo ----
	let logoError = $state('');
	function setLogo(src: string | null) {
		logoError = '';
		if (!src) { style.logo = null; return; }
		style.logo = { src, size: style.logo?.size ?? 0.24, clear: style.logo?.clear ?? true, plate: style.logo?.plate ?? true, detail: 0.7, flip: false };
		style.ecc = 'H';
	}
	async function upload(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		if (file.size > 10_000_000) { logoError = 'That picture is over 10 MB. Try a smaller one.'; return; }
		const url = URL.createObjectURL(file);
		try {
			const img = await image(url), w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512, k = 512 / Math.max(w0, h0);
			const c = document.createElement('canvas');
			c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
			c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
			setLogo(c.toDataURL('image/png'));
		} catch { logoError = 'That picture didn’t open. Try a PNG, JPG or SVG.'; }
		URL.revokeObjectURL(url);
	}
	const logoSrc = $derived(style.logo?.src ?? null);
	$effect(() => {
		const src = logoSrc;
		if (!src || src === 'orca') { picture = null; return; }
		image(src).then((img) => {
			if (src !== logoSrc) return;
			const k = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(2, Math.round(img.naturalWidth * k)), h = Math.max(2, Math.round(img.naturalHeight * k));
			// A clear pixel all around, so outlines at the picture's edge close.
			const c = document.createElement('canvas');
			c.width = w + 2; c.height = h + 2;
			const x = c.getContext('2d')!;
			x.drawImage(img, 1, 1, w, h);
			picture = { w: w + 2, h: h + 2, rgba: x.getImageData(0, 0, w + 2, h + 2).data };
		}, () => (logoError = 'That picture didn’t open. Try a PNG, JPG or SVG.'));
	});
	const logoMode = $derived(!style.logo ? 'none' : style.logo.src === 'orca' ? 'orca' : 'mine');

	// ---- frame ----
	const frameKind = $derived(style.frame?.kind ?? 'none');
	function setFrame(id: (typeof frameKinds)[number][0]) {
		if (id === 'none') style.frame = null;
		else if (id === 'sign') { signAuto = true; style.frame = { kind: 'sign', ...signFor(kind.id, v) }; }
		else style.frame = { kind: id, text: style.frame && 'text' in style.frame ? style.frame.text : 'Scan me!' };
	}
	// While the sign hasn't been edited, its words follow what the code opens.
	$effect(() => {
		const words = signFor(kind.id, v);
		if (!signAuto) return;
		untrack(() => {
			if (style.frame?.kind !== 'sign') return;
			const next = { kind: 'sign' as const, ...words, nfc: style.frame.nfc };
			if (JSON.stringify(next) !== JSON.stringify(style.frame)) style.frame = next;
		});
	});

	// ---- colors ----
	type Colored = keyof Style['colors'];
	const rows = $derived((['base', 'dots', 'frames', 'centers', 'art', 'logo'] as Colored[]).filter((id) => (id === 'art' ? !!style.frame : id === 'logo' ? !!style.logo : true)));
	const nameOf = (id: Colored) => (id === 'art' && style.frame?.kind === 'sign' ? 'Sign words and border' : partNames[id]);
	const canMatch = $derived(!!matchLoaded(live, printer.filaments));
	function matchMine() { const c = matchLoaded(live, printer.filaments); if (c) style.colors = c; }
	function setLook(p: (typeof looks)[number]) {
		style.colors = { base: { hex: p.bg }, dots: { hex: p.a }, frames: p.eye ? { hex: p.eye } : null, centers: null, art: null, logo: null };
	}
	const colorName = (hex: string) => palette.find((p) => p.hex.toLowerCase() === hex.toLowerCase())?.name ?? hex.toUpperCase();
	function describe(id: Colored) {
		const slot = fils.slot(id), f = printer.filaments[slot - 1];
		if (id !== 'base' && id !== 'dots' && !style.colors[id]) return `Same as the dots`;
		if (f && !fils.changes.some((c) => c.slot === slot)) return `Filament ${slot}`;
		return `${colorName(inkOf(live, id).hex)} in filament ${slot}`;
	}
	const joined = (l: (string | number)[]) => (l.length < 2 ? String(l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
	const lighter = (hex: string) => (contrast(hex, '#000000') > contrast(hex, '#FFFFFF') ? '#000' : '#fff');

	let moreDots = $state(false);
	const wide = $derived(style.frame?.kind === 'sign' ? 'signWidth' : 'width');
	function setNumber(key: 'width' | 'signWidth' | 'baseH' | 'raiseH', raw: string, lo: number, hi: number) {
		const n = Number(raw);
		if (Number.isFinite(n) && n > 0) style[key] = Math.min(hi, Math.max(lo, n));
	}
	function reset() { style = clone(defaultStyle); signAuto = true; const c = matchLoaded(style, printer.filaments); if (c) style.colors = c; }
	const closeOthers = (e: Event) => document.querySelectorAll<HTMLDetailsElement>('details.picker[open]').forEach((d) => { if (!d.contains(e.target as Node)) d.open = false; });
</script>

<svelte:window onfocus={refresh} onpointerdown={closeOthers} />
<svelte:document onvisibilitychange={refresh} />

{#snippet picker(id: Colored)}
	{@const ink = inkOf(live, id)}
	{@const own = style.colors[id]}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape closes the panel; the summary is the control) -->
	<details class="picker" onkeydown={(e) => { if (e.key === 'Escape') { const d = e.currentTarget; d.open = false; d.querySelector('summary')?.focus(); } }}>
		<summary>
			<span class="chosen" style="--c:{ink.hex}; color:{lighter(ink.hex)}" aria-hidden="true">{fils.slot(id)}</span>
			<span class="what"><b>{nameOf(id)}</b><span>{describe(id)}</span></span>
		</summary>
		<div class="panel">
			{#if id !== 'base' && id !== 'dots'}
				<label class="check"><input type="checkbox" checked={!own} onchange={(e) => (style.colors[id] = e.currentTarget.checked ? null : { ...inkOf(live, 'dots') })} />Same as the dots</label>
			{/if}
			{#if printer.filaments.length}
				<fieldset>
					<legend>Loaded in OrcaSlicer</legend>
					<div class="swatches">
						{#each printer.filaments as f, i (i)}
							<button type="button" class="swatch num" style="--c:{f.hex}; color:{lighter(f.hex)}" aria-pressed={!!own && fils.slot(id) === i + 1} title="Filament {i + 1}: {f.name}" aria-label="Filament {i + 1}, {f.name}, {f.hex}" onclick={() => (style.colors[id] = { hex: f.hex, slot: i + 1 })}>{i + 1}</button>
						{/each}
					</div>
				</fieldset>
			{/if}
			<fieldset>
				<legend>Another color</legend>
				<div class="swatches">
					{#each palette as p (p.name)}
						<button type="button" class="swatch" style="--c:{p.hex}" aria-pressed={!!own && !own.slot && own.hex === p.hex} title={p.name} aria-label={p.name} onclick={() => (style.colors[id] = { hex: p.hex })}></button>
					{/each}
					<label class="swatch any" title="Any color"><input type="color" value={ink.hex} aria-label="Any color" oninput={(e) => (style.colors[id] = { hex: e.currentTarget.value.toUpperCase() })} /></label>
				</div>
			</fieldset>
		</div>
	</details>
{/snippet}

{#snippet number(id: string, label: string, key: 'width' | 'signWidth' | 'baseH' | 'raiseH', lo: number, hi: number, step: number)}
	<div class="field third">
		<label for={id}>{label}</label>
		<span class="unit"><input {id} type="number" min={lo} max={hi} {step} value={style[key]} onchange={(e) => { setNumber(key, e.currentTarget.value, lo, hi); e.currentTarget.value = String(style[key]); }} />mm</span>
	</div>
{/snippet}

<main>
	<div class="controls" bind:this={form}>
		<header>
			<svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><path d={mark} fill="currentColor" fill-rule="evenodd" /></svg>
			<h1>Qrca</h1>
			{#if version}<span class="quiet">{version}</span>{/if}
		</header>

		<section aria-labelledby="s-what">
			<h2 id="s-what">What it opens</h2>
			<div class="chips" role="radiogroup" aria-labelledby="s-what">
				{#each kinds as k (k.id)}
					<label class="chip"><input class="sr" type="radio" name="kind" value={k.id} bind:group={kindId} />{k.name}</label>
				{/each}
			</div>
			<div class="fields">
				{#each kind.fields as fld (kind.id + fld.key)}
					{@const id = `f-${fld.key}`}
					{@const wrong = fieldError && gap?.key === fld.key}
					{#if fld.type === 'checkbox'}
						<label class="check half"><input {id} type="checkbox" checked={v[fld.key] === 'true'} onchange={(e) => setField(fld.key, String(e.currentTarget.checked))} />{fld.label}</label>
					{:else}
						<div class="field" class:half={fld.half}>
							<label for={id}>{fld.label}{#if !fld.required && fld.type !== 'select'}<span class="quiet">{' (optional)'}</span>{/if}</label>
							{#if fld.type === 'select'}
								<select {id} value={v[fld.key] || fld.options![0][0]} onchange={(e) => setField(fld.key, e.currentTarget.value)}>
									{#each fld.options! as [val, text] (val)}<option value={val}>{text}</option>{/each}
								</select>
							{:else if fld.type === 'textarea'}
								<textarea {id} rows="3" placeholder={fld.ph} value={v[fld.key]} aria-invalid={wrong ? 'true' : undefined} oninput={(e) => setField(fld.key, e.currentTarget.value)}></textarea>
							{:else}
								<input {id} type={fld.type === 'datetime-local' ? 'datetime-local' : 'text'} inputmode={fld.type === 'number' ? 'decimal' : undefined} placeholder={fld.ph} autocomplete="off" autocapitalize="off" spellcheck="false" aria-invalid={wrong ? 'true' : undefined} value={v[fld.key]} oninput={(e) => setField(fld.key, e.currentTarget.value)} />
							{/if}
							{#if wrong}<p class="error" role="alert">{fieldError}</p>{/if}
							{#if fld.hint}<p class="quiet">{fld.hint}</p>{/if}
						</div>
					{/if}
				{/each}
			</div>
		</section>

		<section aria-labelledby="s-dots">
			<h2 id="s-dots">Dots</h2>
			<div class="tiles" role="radiogroup" aria-labelledby="s-dots">
				{#each dotShapes.filter((d, i) => moreDots || i < 5 || d === style.dots) as d (d)}
					<label class="tile"><input class="sr" type="radio" name="dots" value={d} bind:group={style.dots} />{@html dotSample(d)}{dotNames[d]}</label>
				{/each}
				<button type="button" class="tile more" aria-expanded={moreDots} onclick={() => (moreDots = !moreDots)}>{moreDots ? 'Show fewer' : 'Show all'}</button>
			</div>
		</section>

		<section aria-labelledby="s-eyes">
			<h2 id="s-eyes">Corners</h2>
			<h3 id="s-outer">Frame</h3>
			<div class="tiles" role="radiogroup" aria-labelledby="s-eyes s-outer">
				{#each eyeOuters as o (o)}
					<label class="tile"><input class="sr" type="radio" name="outer" value={o} bind:group={style.eyeOuter} />{@html eyeSample(o, style.eyeInner)}{outerNames[o]}</label>
				{/each}
			</div>
			<h3 id="s-inner">Center</h3>
			<div class="tiles" role="radiogroup" aria-labelledby="s-eyes s-inner">
				{#each eyeInners as i (i)}
					<label class="tile"><input class="sr" type="radio" name="inner" value={i} bind:group={style.eyeInner} />{@html eyeSample(style.eyeOuter, i)}{innerNames[i]}</label>
				{/each}
			</div>
		</section>

		<section aria-labelledby="s-color">
			<h2 id="s-color">Colors</h2>
			<div class="chips" role="radiogroup" aria-label="How it changes color">
				<label class="chip"><input class="sr" type="radio" name="swap" checked={!style.swap} onchange={() => (style.swap = false)} />A filament for each part</label>
				<label class="chip"><input class="sr" type="radio" name="swap" checked={style.swap} onchange={() => (style.swap = true)} />One nozzle, swap by hand</label>
			</div>
			{#if style.swap}
				<p class="quiet">Every part prints from filament {fils.slot('base')}. After slicing, add a pause at the layer where the dots begin, just above {round(style.baseH, 2)} mm, and load the second color there.</p>
			{/if}
			<div class="pickers">
				{#each rows as id (id)}{#if !style.swap || id === 'base' || id === 'dots'}{@render picker(id)}{/if}{/each}
			</div>
			<h3 id="s-looks">Quick picks</h3>
			<div class="chips">
				{#if canMatch}<button type="button" class="chip" onclick={matchMine}>Match my filaments</button>{/if}
				{#each looks as p (p.name)}
					<button type="button" class="chip" onclick={() => setLook(p)}>
						<span class="pair" aria-hidden="true"><i style="background:{p.bg}"></i><i style="background:{p.a}"></i>{#if p.eye}<i style="background:{p.eye}"></i>{/if}</span>{p.name}
					</button>
				{/each}
			</div>
		</section>

		<section aria-labelledby="s-logo">
			<h2 id="s-logo">Logo</h2>
			<div class="chips">
				<label class="chip"><input class="sr" type="radio" name="logo" checked={logoMode === 'none'} onchange={() => setLogo(null)} />None</label>
				<label class="chip"><input class="sr" type="radio" name="logo" checked={logoMode === 'orca'} onchange={() => setLogo('orca')} />Orca</label>
				<label class="chip" class:on={logoMode === 'mine'}><input class="sr" type="file" accept="image/*" onchange={upload} />{logoMode === 'mine' ? 'Change your picture' : 'Your picture'}</label>
			</div>
			{#if logoError}<p class="error" role="alert">{logoError}</p>{/if}
			{#if style.logo}
				<div class="fields">
					<label class="range half"><span>Size <output>{Math.round(style.logo.size * 100)}%</output></span><input type="range" min="0.1" max="0.3" step="0.01" bind:value={style.logo.size} /></label>
					{#if logoMode === 'mine'}
						<label class="range half"><span>Detail <output>{Math.round(style.logo.detail * 100)}%</output></span><input type="range" min="0" max="1" step="0.05" bind:value={style.logo.detail} /></label>
					{/if}
					<label class="check half"><input type="checkbox" bind:checked={style.logo.clear} />Clear the dots behind it</label>
					<label class="check half"><input type="checkbox" bind:checked={style.logo.plate} />Leave a border around it</label>
					{#if logoMode === 'mine'}<label class="check half"><input type="checkbox" bind:checked={style.logo.flip} />Flip raised and flat</label>{/if}
				</div>
				{#if logoMode === 'mine'}<p class="quiet">Pictures print in one color: whatever stands apart from the base color is raised.</p>{/if}
			{/if}
		</section>

		<section aria-labelledby="s-frame">
			<h2 id="s-frame">Frame</h2>
			<div class="chips" role="radiogroup" aria-labelledby="s-frame">
				{#each frameKinds as [id, name] (id)}
					<label class="chip"><input class="sr" type="radio" name="frame" checked={frameKind === id} onchange={() => setFrame(id)} />{name}</label>
				{/each}
			</div>
			{#if style.frame && style.frame.kind !== 'sign'}
				<div class="field"><label for="frame-text">Words</label><input id="frame-text" maxlength="24" bind:value={style.frame.text} /></div>
			{:else if style.frame?.kind === 'sign'}
				{@const sg = style.frame}
				<!-- svelte-ignore a11y_no_static_element_interactions (only listens for edits in the fields inside) -->
				<div class="fields" oninput={() => (signAuto = false)}>
					<div class="field half">
						<label for="sign-icon">Icon</label>
						<select id="sign-icon" bind:value={sg.icon}>{#each iconList as ic (ic)}<option value={ic}>{iconNames[ic]}</option>{/each}</select>
					</div>
					<div class="field half"><label for="sign-title">Title</label><input id="sign-title" maxlength="28" bind:value={sg.title} /></div>
					<div class="field"><label for="sign-sub">Subtitle<span class="quiet">{' (optional)'}</span></label><input id="sign-sub" maxlength="40" bind:value={sg.subtitle} /></div>
					{#each sg.rows as row, i (i)}
						<fieldset class="row">
							<legend class="sr">Line {i + 1}</legend>
							<select aria-label="Line {i + 1} icon" bind:value={row.icon}>{#each iconList as ic (ic)}<option value={ic}>{iconNames[ic]}</option>{/each}</select>
							<input aria-label="Line {i + 1} heading" placeholder="Heading" maxlength="20" bind:value={row.label} />
							<input aria-label="Line {i + 1} text" placeholder="Text" maxlength="36" bind:value={row.value} />
							<button type="button" class="plain" onclick={() => { sg.rows.splice(i, 1); signAuto = false; }}>Remove</button>
						</fieldset>
					{/each}
					{#if sg.rows.length < 3}
						<div class="field"><button type="button" class="line" onclick={() => { sg.rows.push({ icon: 'none', label: '', value: '' }); signAuto = false; }}>Add a line</button></div>
					{/if}
					<div class="field half"><label for="sign-cap">Under the code</label><input id="sign-cap" maxlength="28" bind:value={sg.caption} /></div>
				</div>
				<div class="fields">
					<label class="check"><input type="checkbox" bind:checked={sg.nfc} />Show a tap mark for an NFC tag</label>
					{#if sg.nfc}<div class="field half"><label for="sign-nfc">Under the tap mark</label><input id="sign-nfc" maxlength="28" value={sg.nfcText} oninput={(e) => { sg.nfcText = e.currentTarget.value; signAuto = false; }} /></div>{/if}
				</div>
				{#if signAuto}<p class="quiet">The words follow what the code opens. Edit any of them to make them your own.</p>
				{:else}<button type="button" class="line" onclick={() => (signAuto = true)}>Refill from my code</button>{/if}
			{/if}
		</section>

		<section aria-labelledby="s-size">
			<h2 id="s-size">Size</h2>
			<div class="fields">
				{#key wide}{@render number('n-width', 'Width', wide, 20, 500, 1)}{/key}
				{@render number('n-base', 'Base thickness', 'baseH', 0.4, 20, 0.2)}
				{@render number('n-raise', 'Raised height', 'raiseH', 0.2, 10, 0.2)}
			</div>
		</section>

		<section aria-labelledby="s-fine">
			<h2 id="s-fine">Fine tuning</h2>
			<label class="range"><span>Quiet border <output>{style.margin} {style.margin === 1 ? 'dot' : 'dots'}</output></span><input type="range" min="0" max="8" step="1" bind:value={style.margin} /></label>
			<h3 id="s-ecc">Error correction</h3>
			<div class="eccs" role="radiogroup" aria-labelledby="s-ecc">
				{#each eccs as [id, name, desc] (id)}
					<label class="chip tall"><input class="sr" type="radio" name="ecc" value={id} bind:group={style.ecc} /><b>{name}</b><span>{desc}</span></label>
				{/each}
			</div>
			<button type="button" class="line" onclick={reset}>Reset the style</button>
		</section>

		<section aria-labelledby="s-save">
			<h2 id="s-save">Save a copy</h2>
			<div class="saves">
				<button type="button" class="line" onclick={() => save('png')}>PNG</button>
				<select aria-label="PNG width" bind:value={pngSize}>{#each [512, 1024, 2048, 4096] as s (s)}<option value={s}>{s} px</option>{/each}</select>
				<button type="button" class="line" onclick={() => save('svg')}>SVG</button>
				<button type="button" class="line" onclick={() => save('stl')}>STL</button>
				<button type="button" class="line" onclick={() => save('3mf')}>3MF</button>
			</div>
			<label class="check"><input type="checkbox" bind:checked={seeThrough} />See-through background in PNG and SVG</label>
			<p class="quiet">Files go to your Downloads folder.</p>
		</section>
	</div>

	<aside aria-label="Preview">
		<div class="stage">
			{#if design.error}<p class="error" role="alert">{design.error}</p>
			{:else}
				<svg class="view" viewBox="{design.box.x} {design.box.y} {design.box.w} {design.box.h}" role="img" aria-label="Preview of your plaque">
					{#each drawn.paths as p (p.id)}<path d={p.d} fill={p.hex} fill-rule="evenodd" />{/each}
				</svg>
			{/if}
		</div>
		<div class="foot">
			{#if !design.error}
				<p class="facts">
					<span class="status {scan}">{scanText[scan]}</span>
					<span>{round(size.w)} × {round(size.h)} × {round(style.baseH + style.raiseH, 2)} mm</span>
					<span>{round(design.k, 2)} mm dots</span>
				</p>
				{#if gap}<p class="quiet">Showing a sample. Fill in “{gap.label}” to make it yours.</p>{/if}
				{#if warnings.length}<ul class="warnings">{#each warnings as w (w)}<li>{w}</li>{/each}</ul>{/if}
				<ul class="parts" aria-label="Parts and their filaments">
					{#each design.parts as p (p.id)}<li><span class="dot" style="--c:{p.ink.hex}; color:{lighter(p.ink.hex)}">{fils.slot(p.id)}</span>{p.name}</li>{/each}
				</ul>
				{#if fils.changes.length && printer.filaments.length}
					<p class="quiet">After adding, set {joined(fils.changes.map((c) => `filament ${c.slot} to ${colorName(c.hex).toLowerCase()}`))} in OrcaSlicer, so its preview matches this one.</p>
				{/if}
			{/if}
			{#if note}<p class={note.ok ? 'good' : 'error'} role="status">{note.text}</p>{/if}
			<button type="button" class="go" disabled={busy || !!design.error} onclick={add}>{busy ? 'Working…' : 'Add to plate'}</button>
		</div>
	</aside>
</main>

<style>
	:global(html), :global(body), :global(#app) { height: 100%; }
	:global(:root) {
		--fg: var(--orca-fg, #1f2426); --bg: var(--orca-bg, #fff); --accent: var(--orca-accent, #009688);
		--soft: color-mix(in srgb, var(--fg) 6%, var(--bg)); --line: color-mix(in srgb, var(--fg) 14%, var(--bg));
		--edge: color-mix(in srgb, var(--fg) 48%, var(--bg)); --quiet: color-mix(in srgb, var(--fg) 68%, var(--bg));
		--tint: color-mix(in srgb, var(--accent) 14%, var(--bg));
		--bad: #b3261e; --good: #00695f; --warn: #6b4e00;
	}
	:global([data-orca-theme='dark']) { --bad: #ff9d94; --good: #5fd6c8; --warn: #f0cf7a; }
	main { height: 100%; display: grid; grid-template-columns: minmax(400px, 540px) minmax(0, 1fr); font-size: 14px; line-height: 1.45; color: var(--fg); background: var(--bg); }
	.controls { overflow-y: auto; padding: 20px 28px 48px; box-sizing: border-box; border-right: 1px solid var(--line); }
	header { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
	.mark { width: 40px; height: 40px; }
	h1 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
	section { display: grid; gap: 14px; padding: 22px 0; }
	section + section { border-top: 1px solid var(--line); }
	h2 { margin: 0; font-size: 16px; font-weight: 650; }
	h3 { margin: 2px 0 -6px; font-size: 13px; font-weight: 600; color: var(--quiet); }
	p { margin: 0; }
	.quiet { color: var(--quiet); font-weight: 400; font-size: 13px; }
	.error { color: var(--bad); }
	.good { color: var(--good); }
	.sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; padding: 0; }
	fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
	legend { padding: 0; margin-bottom: 8px; font-size: 13px; color: var(--quiet); }
	button { font: inherit; filter: none; }
	button:hover { filter: none; }

	.chips { display: flex; flex-wrap: wrap; gap: 8px; }
	.chip { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 34px; box-sizing: border-box; padding: 5px 13px; border-radius: 8px; border: 1px solid transparent; background: var(--soft); color: var(--fg); cursor: pointer; }
	.chip:hover, .tile:hover { background: var(--line); }
	.chip:has(:checked), .chip.on, .tile:has(:checked) { background: var(--tint); border-color: var(--accent); }
	.chip:has(:focus-visible), .tile:has(:focus-visible), button:focus-visible, summary:focus-visible, .swatch:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
	.pair { display: inline-flex; }
	.pair i { width: 14px; height: 14px; border-radius: 50%; box-shadow: 0 0 0 1px var(--edge); }
	.pair i + i { margin-left: -4px; }
	.eccs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
	.tall { display: grid; gap: 0; padding: 8px 13px; }
	.tall span { font-size: 13px; color: var(--quiet); }

	.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(68px, 1fr)); gap: 8px; }
	.tile { position: relative; display: grid; justify-items: center; align-content: center; gap: 6px; min-height: 78px; box-sizing: border-box; padding: 9px 4px 7px; border-radius: 8px; border: 1px solid transparent; background: var(--soft); color: var(--fg); font-size: 13px; cursor: pointer; }
	.tile :global(svg) { width: 36px; height: 36px; }
	.more { color: var(--quiet); }

	.fields { display: flex; flex-wrap: wrap; gap: 12px 14px; }
	.field { flex: 1 1 100%; display: grid; gap: 5px; align-content: start; min-width: 0; font-weight: 550; }
	.half { flex: 1 1 calc(50% - 7px); min-width: 170px; }
	.third { flex: 1 1 calc(33% - 10px); min-width: 110px; }
	input:not([type='checkbox'], [type='radio'], [type='range'], [type='color'], [type='file']), select, textarea {
		width: 100%; min-height: 36px; box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--edge); border-radius: 6px; background: var(--bg); color: var(--fg); font: inherit; font-weight: 400;
	}
	textarea { resize: vertical; }
	::placeholder { color: var(--quiet); opacity: 1; }
	input:focus, select:focus, textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
	input[aria-invalid='true'], textarea[aria-invalid='true'] { border-color: var(--bad); }
	.unit { display: flex; align-items: center; gap: 6px; font-weight: 400; color: var(--quiet); }
	.check { display: flex; align-items: center; gap: 9px; min-height: 30px; cursor: pointer; }
	.check input { width: 17px; height: 17px; margin: 0; accent-color: var(--accent); }
	.range { display: grid; gap: 4px; }
	.range span { display: flex; justify-content: space-between; }
	.range output { color: var(--quiet); font-variant-numeric: tabular-nums; }
	.range input { width: 100%; margin: 0; accent-color: var(--accent); padding: 0; border: 0; }
	.row { flex: 1 1 100%; display: grid; grid-template-columns: 104px 1fr 1.5fr auto; gap: 8px; align-items: center; }

	.line, .plain { min-height: 34px; padding: 5px 13px; border-radius: 8px; background: transparent; color: var(--fg); border: 1px solid var(--edge); cursor: pointer; justify-self: start; }
	.line:hover, .plain:hover { background: var(--soft); }
	.plain { border-color: transparent; padding-inline: 8px; color: var(--quiet); }
	.saves { display: flex; flex-wrap: wrap; gap: 8px; }
	.saves select { width: auto; min-height: 34px; }

	.pickers { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
	.picker { position: relative; min-width: 0; }
	summary { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 8px; border: 1px solid transparent; background: var(--soft); cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	summary:hover { background: var(--line); }
	.picker[open] summary { border-color: var(--accent); }
	.chosen { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 1px var(--edge); font-size: 13px; font-weight: 650; }
	.what { display: grid; min-width: 0; line-height: 1.3; }
	.what b { font-weight: 600; }
	.what span { font-size: 13px; color: var(--quiet); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.panel { position: absolute; z-index: 5; top: calc(100% + 5px); left: 0; display: grid; gap: 14px; width: 232px; padding: 14px; border-radius: 10px; background: var(--bg); border: 1px solid var(--line); box-shadow: 0 10px 30px rgb(0 0 0 / 0.22); }
	.picker:nth-child(even) .panel { left: auto; right: 0; }
	.swatches { display: grid; grid-template-columns: repeat(7, 26px); gap: 8px; }
	.swatch { width: 26px; height: 26px; padding: 0; border: 0; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 1px var(--edge); cursor: pointer; font-size: 12px; font-weight: 650; }
	.swatch[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent); }
	.any { position: relative; overflow: hidden; background: conic-gradient(#c23320, #fbe95c, #38b837, #3e8ce4, #6947b8, #dc5d8c, #c23320); }
	.any input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; padding: 0; border: 0; }

	aside { display: grid; grid-template-rows: minmax(0, 1fr) auto; min-height: 0; }
	.stage { display: grid; place-items: center; min-height: 0; padding: 32px; background: color-mix(in srgb, var(--fg) 10%, var(--bg)); }
	.stage .error { max-width: 40ch; }
	.view { width: 100%; height: 100%; min-height: 0; max-width: 760px; max-height: 620px; filter: drop-shadow(0 2px 5px rgb(0 0 0 / 0.28)); }
	.foot { display: grid; gap: 10px; padding: 16px 32px 22px; border-top: 1px solid var(--line); max-height: 46vh; overflow-y: auto; }
	.facts { display: flex; flex-wrap: wrap; gap: 4px 20px; align-items: baseline; font-variant-numeric: tabular-nums; }
	.status { font-weight: 650; }
	.status.yes { color: var(--good); }
	.status.no { color: var(--bad); }
	.status.checking { color: var(--quiet); }
	.warnings { margin: 0; padding-left: 18px; color: var(--warn); display: grid; gap: 3px; }
	.parts { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0; padding: 0; list-style: none; }
	.parts li { display: flex; align-items: center; gap: 7px; }
	.dot { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 1px var(--edge); font-size: 12px; font-weight: 650; }
	.go { justify-self: start; min-height: 42px; padding: 8px 28px; border-radius: 8px; border: 0; background: var(--accent); color: #fff; font-size: 15px; font-weight: 650; cursor: pointer; }
	.go:hover { background: color-mix(in srgb, var(--accent) 86%, #000); }
	.go:disabled { opacity: 0.55; cursor: default; }

	@media (max-width: 820px) {
		main { height: auto; grid-template-columns: minmax(0, 1fr); }
		.controls { order: 1; border: 0; overflow: visible; padding-inline: 18px; }
		aside { position: sticky; top: 0; z-index: 3; background: var(--bg); border-bottom: 1px solid var(--line); }
		.stage { height: 200px; padding: 12px; }
		.foot { padding: 12px 18px; }
	}
</style>
