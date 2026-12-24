// Run: node test/colors.ts
// @ts-nocheck
import assert from 'node:assert/strict';
import { plan, matchLoaded, follow } from '../src/colors.ts';
import { defaultStyle } from '../src/design.ts';
const all = ['base', 'dots', 'frames', 'centers'], f = (...h) => h.map((hex) => ({ hex, name: '' }));
const slots = (s, l) => { const p = plan(s, all, l); return [all.map(p.slot).join(''), p.changes.map((c) => c.slot).join('')]; };
const teal = f('#26A69A', '#26A69A', '#26A69A', '#26A69A');
assert.deepEqual(slots(defaultStyle, teal), ['1232', '123']); // a U1 with untouched colors never needs a fifth filament
assert.equal(matchLoaded(defaultStyle, teal), null);
assert.deepEqual(slots(defaultStyle, []), ['1232', '123']);
assert.deepEqual(slots(defaultStyle, f('#070908')), ['2131', '23']);
const four = f('#1F1F1F', '#F4F4F0', '#D93A2B', '#1C6FD1'), c = matchLoaded(defaultStyle, four);
assert.deepEqual([c.base.slot, c.dots.slot, c.centers], [2, 1, null]);
assert.deepEqual(slots({ ...defaultStyle, colors: c }, four)[1], '');
assert.equal(follow({ ...defaultStyle, colors: c }, f('#000000', '#FFFFFF')).colors.base.hex, '#FFFFFF');
assert.deepEqual(slots({ ...defaultStyle, swap: true }, f('#070908')), ['1111', '1']);
console.log('ok');
