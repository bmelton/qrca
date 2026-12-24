// Frame kinds and the icon set for signs. design.ts lays them out.

export const icons = {
	none: '',
	wifi: '<path d="M2.5 9a13.5 13.5 0 0 1 19 0"/><path d="M5.8 12.6a8.8 8.8 0 0 1 12.4 0"/><path d="M9 16a4.2 4.2 0 0 1 6 0"/><path d="M12 19.5h0"/>',
	lock: '<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
	globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3.5 3.5 3.5 14.5 0 18c-3.5-3.5-3.5-14.5 0-18z"/>',
	phone: '<path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
	mail: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 7.5l8 6 8-6"/>',
	menu: '<rect x="5.5" y="3" width="13" height="18" rx="3"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h3"/>',
	card: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M3 10.5h18"/><path d="M7 15h3"/>',
	user: '<circle cx="12" cy="9" r="3.5"/><path d="M5.5 19.5c1.5-4 11.5-4 13 0"/>',
	pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
	calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16"/><path d="M9 3v4"/><path d="M15 3v4"/>',
	heart: '<path d="M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 7.6a3.8 3.8 0 0 1 7 2.2C19 14.7 12 19 12 19z"/>',
	star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z"/>',
	chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17A2.5 2.5 0 0 1 4 14.5z"/>'
} as const;
export type Icon = keyof typeof icons;
export const iconNames: Record<Icon, string> = {
	none: 'No icon', wifi: 'Wi‑Fi', lock: 'Lock', globe: 'Web', phone: 'Phone', mail: 'Email', menu: 'Menu',
	card: 'Payment', user: 'Person', pin: 'Location', calendar: 'Calendar', heart: 'Heart', star: 'Star', chat: 'Message'
};

export type FrameRow = { icon: Icon; label: string; value: string };
export type SimpleFrame = { kind: 'label' | 'outline'; text: string };
export type SignFrame = { kind: 'sign'; icon: Icon; title: string; subtitle: string; rows: FrameRow[]; caption: string; nfc: boolean; nfcText: string };
export type Frame = SimpleFrame | SignFrame;

/** The tap mark: a rounded tag with an N-curve between two pairs of waves, 48 by 24. */
export const tapMark =
	'<path d="M6 4.5a11 11 0 0 0 0 15"/><path d="M10 7.5a6.5 6.5 0 0 0 0 9"/><rect x="15" y="3" width="18" height="18" rx="6"/><path d="M20 16V8.5l8 7V8"/><path d="M38 7.5a6.5 6.5 0 0 1 0 9"/><path d="M42 4.5a11 11 0 0 1 0 15"/>';
