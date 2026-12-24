// What a code opens: one entry per destination type, its fields, and the string the phone reads.
import type { Icon } from './frames.ts';

export type Field = {
	key: string;
	label: string;
	type?: 'text' | 'url' | 'email' | 'tel' | 'textarea' | 'select' | 'checkbox' | 'datetime-local' | 'number';
	ph?: string;
	options?: [string, string][];
	required?: boolean;
	hint?: string;
	auto?: string; // autocomplete token
	half?: boolean;
};
export type Kind = { id: string; name: string; fields: Field[]; encode: (v: Record<string, string>) => string };

const wifiEsc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
const vEsc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const q = encodeURIComponent;
/** Bare domains get https:// so phones open them as links. */
export const asUrl = (v: string) => (!v || /^[a-z][\w+.-]*:/i.test(v) ? v : `https://${v}`);
const stamp = (dt: string) => dt.replace(/[-:]/g, '').padEnd(15, '0').slice(0, 15); // 2026-12-09T15:30 -> 20261209T153000
const lines = (...l: (string | false)[]) => l.filter(Boolean).join('\r\n');

export const kinds: Kind[] = [
	{
		id: 'url', name: 'Website',
		fields: [{ key: 'url', label: 'Web address', type: 'url', ph: 'yoursite.com', required: true, auto: 'url' }],
		encode: (v) => asUrl(v.url.trim())
	},
	{
		id: 'pay', name: 'Payment',
		fields: [
			{ key: 'via', label: 'Pay with', type: 'select', options: [['paypal', 'PayPal'], ['venmo', 'Venmo'], ['cashapp', 'Cash App'], ['bitcoin', 'Bitcoin'], ['link', 'Any payment link']] },
			{ key: 'handle', label: 'Username, $cashtag, address or link', ph: 'yourname', required: true },
			{ key: 'amount', label: 'Amount', type: 'number', ph: 'Leave empty to let them choose', half: true },
			{ key: 'note', label: 'Note', ph: 'Coffee for two', half: true, hint: 'Venmo shows notes. PayPal and Cash App ignore them.' }
		],
		encode: (v) => {
			const h = v.handle.trim().replace(/^[@$]/, ''), amt = v.amount.trim();
			switch (v.via || 'paypal') {
				case 'venmo': return `https://venmo.com/${q(h)}?txn=pay${amt ? `&amount=${q(amt)}` : ''}${v.note ? `&note=${q(v.note)}` : ''}`;
				case 'cashapp': return `https://cash.app/$${q(h)}${amt ? `/${q(amt)}` : ''}`;
				case 'bitcoin': return `bitcoin:${h}${amt ? `?amount=${q(amt)}` : ''}`;
				case 'link': return asUrl(v.handle.trim());
				default: return `https://paypal.me/${q(h)}${amt ? `/${q(amt)}` : ''}`;
			}
		}
	},
	{
		id: 'wifi', name: 'Wi‑Fi',
		fields: [
			{ key: 'ssid', label: 'Network name', ph: 'Home guests', required: true },
			{ key: 'password', label: 'Password', ph: 'Leave empty for an open network' },
			{ key: 'security', label: 'Security', type: 'select', options: [['WPA', 'WPA, WPA2 or WPA3'], ['WEP', 'WEP (older)']], half: true },
			{ key: 'hidden', label: 'Hidden network', type: 'checkbox', half: true }
		],
		encode: (v) => {
			const t = v.password ? v.security || 'WPA' : 'nopass';
			return `WIFI:T:${t};S:${wifiEsc(v.ssid)};${v.password ? `P:${wifiEsc(v.password)};` : ''}${v.hidden === 'true' ? 'H:true;' : ''};`;
		}
	},
	{
		id: 'vcard', name: 'Contact card',
		fields: [
			{ key: 'first', label: 'First name', required: true, auto: 'given-name', half: true },
			{ key: 'last', label: 'Last name', auto: 'family-name', half: true },
			{ key: 'phone', label: 'Phone', type: 'tel', auto: 'tel', half: true },
			{ key: 'email', label: 'Email', type: 'email', auto: 'email', half: true },
			{ key: 'org', label: 'Company', auto: 'organization', half: true },
			{ key: 'title', label: 'Job title', auto: 'organization-title', half: true },
			{ key: 'url', label: 'Website', type: 'url', auto: 'url' },
			{ key: 'street', label: 'Street', auto: 'street-address' },
			{ key: 'city', label: 'City', auto: 'address-level2', half: true },
			{ key: 'region', label: 'State or region', auto: 'address-level1', half: true },
			{ key: 'zip', label: 'Postal code', auto: 'postal-code', half: true },
			{ key: 'country', label: 'Country', auto: 'country-name', half: true }
		],
		encode: (v) => {
			const e = (k: string) => vEsc((v[k] ?? '').trim());
			const addr = ['street', 'city', 'region', 'zip', 'country'].some((k) => v[k]?.trim());
			return lines(
				'BEGIN:VCARD', 'VERSION:3.0',
				`N:${e('last')};${e('first')};;;`, `FN:${[e('first'), e('last')].filter(Boolean).join(' ')}`,
				!!v.org?.trim() && `ORG:${e('org')}`, !!v.title?.trim() && `TITLE:${e('title')}`,
				!!v.phone?.trim() && `TEL;TYPE=CELL:${e('phone')}`, !!v.email?.trim() && `EMAIL:${e('email')}`,
				!!v.url?.trim() && `URL:${vEsc(asUrl(v.url.trim()))}`,
				addr && `ADR:;;${e('street')};${e('city')};${e('region')};${e('zip')};${e('country')}`,
				'END:VCARD'
			);
		}
	},
	{
		id: 'text', name: 'Text',
		fields: [{ key: 'text', label: 'Your message', type: 'textarea', ph: 'Nice to see you!', required: true }],
		encode: (v) => v.text
	},
	{
		id: 'email', name: 'Email',
		fields: [
			{ key: 'to', label: 'Send to', type: 'email', ph: 'hello@example.com', required: true, auto: 'email' },
			{ key: 'subject', label: 'Subject' },
			{ key: 'body', label: 'Message', type: 'textarea' }
		],
		encode: (v) => {
			const p = [v.subject && `subject=${q(v.subject)}`, v.body && `body=${q(v.body)}`].filter(Boolean).join('&');
			return `mailto:${v.to.trim()}${p ? `?${p}` : ''}`;
		}
	},
	{
		id: 'phone', name: 'Call',
		fields: [{ key: 'tel', label: 'Phone number', type: 'tel', ph: '+1 555 010 0199', required: true, auto: 'tel' }],
		encode: (v) => `tel:${v.tel.replace(/[^\d+*#]/g, '')}`
	},
	{
		id: 'sms', name: 'Text message',
		fields: [
			{ key: 'tel', label: 'Phone number', type: 'tel', ph: '+1 555 010 0199', required: true, auto: 'tel' },
			{ key: 'body', label: 'Message', type: 'textarea', ph: 'Count me in!' }
		],
		encode: (v) => `SMSTO:${v.tel.replace(/[^\d+]/g, '')}:${v.body ?? ''}`
	},
	{
		id: 'place', name: 'Location',
		fields: [{ key: 'where', label: 'Address, place or coordinates', ph: '123 Main St, Annapolis MD', required: true, auto: 'street-address' }],
		encode: (v) => `https://www.google.com/maps/search/?api=1&query=${q(v.where.trim())}`
	},
	{
		id: 'event', name: 'Event',
		fields: [
			{ key: 'title', label: 'Event name', ph: 'Spring open house', required: true },
			{ key: 'start', label: 'Starts', type: 'datetime-local', required: true, half: true },
			{ key: 'end', label: 'Ends', type: 'datetime-local', half: true },
			{ key: 'where', label: 'Where' },
			{ key: 'details', label: 'Details', type: 'textarea' }
		],
		encode: (v) =>
			lines(
				'BEGIN:VEVENT', `SUMMARY:${vEsc(v.title)}`,
				!!v.start && `DTSTART:${stamp(v.start)}`, !!v.end && `DTEND:${stamp(v.end)}`,
				!!v.where && `LOCATION:${vEsc(v.where)}`, !!v.details && `DESCRIPTION:${vEsc(v.details)}`,
				'END:VEVENT'
			)
	}
];

/** The first required field left empty, or null when the form can make a code. */
export const missing = (k: Kind, v: Record<string, string>) => k.fields.find((x) => x.required && !(v[x.key] ?? '').trim()) ?? null;

/** Sign wording that matches what the code opens, so a sign is one click away. */
export function signFor(id: string, v: Record<string, string>) {
	const host = (u: string) => (u || '').replace(/^[a-z][\w+.-]*:\/\//i, '').replace(/\/$/, '');
	const row = (icon: Icon, label: string, value: string) => ({ icon, label, value });
	const base = { nfc: false, nfcText: 'Tap to connect' };
	switch (id) {
		case 'wifi': return { ...base, icon: 'wifi' as Icon, title: v.ssid || 'Our Wi‑Fi', subtitle: 'Wi‑Fi network', rows: [row('wifi', 'Network', v.ssid || ''), row('lock', 'Password', v.password || 'No password')], caption: 'Scan to connect' };
		case 'url': return { ...base, icon: 'globe' as Icon, title: host(v.url) || 'Visit us', subtitle: 'Find us online', rows: [row('globe', 'Website', host(v.url))], caption: 'Scan to visit', nfcText: 'Tap to visit' };
		case 'pay': return { ...base, icon: 'card' as Icon, title: 'Pay here', subtitle: '', rows: [row('card', kinds[1].fields[0].options!.find((o) => o[0] === (v.via || 'paypal'))![1], v.handle || '')], caption: 'Scan to pay', nfcText: 'Tap to pay' };
		case 'vcard': return { ...base, icon: 'user' as Icon, title: [v.first, v.last].filter(Boolean).join(' ') || 'Say hello', subtitle: [v.title, v.org].filter(Boolean).join(', '), rows: [v.phone && row('phone', 'Phone', v.phone), v.email && row('mail', 'Email', v.email)].filter(Boolean) as ReturnType<typeof row>[], caption: 'Scan to save', nfcText: 'Tap to save' };
		case 'place': return { ...base, icon: 'pin' as Icon, title: 'Find us', subtitle: '', rows: [row('pin', 'Address', v.where || '')], caption: 'Scan for directions', nfcText: 'Tap for directions' };
		case 'event': return { ...base, icon: 'calendar' as Icon, title: v.title || 'Join us', subtitle: v.where || '', rows: v.start ? [row('calendar', 'When', new Date(v.start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))] : [], caption: 'Scan to save the date', nfcText: 'Tap to save' };
		case 'email': return { ...base, icon: 'mail' as Icon, title: 'Email us', subtitle: '', rows: [row('mail', 'Email', v.to || '')], caption: 'Scan to email', nfcText: 'Tap to email' };
		case 'phone': return { ...base, icon: 'phone' as Icon, title: 'Call us', subtitle: '', rows: [row('phone', 'Phone', v.tel || '')], caption: 'Scan to call', nfcText: 'Tap to call' };
		case 'sms': return { ...base, icon: 'chat' as Icon, title: 'Text us', subtitle: '', rows: [row('phone', 'Phone', v.tel || '')], caption: 'Scan to text', nfcText: 'Tap to text' };
		default: return { ...base, icon: 'chat' as Icon, title: 'Hello!', subtitle: '', rows: [], caption: 'Scan me', nfcText: 'Tap me' };
	}
}
