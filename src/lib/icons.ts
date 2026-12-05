/**
 * Symbole der Oberfläche: eine Linienstärke, eine Bedeutung je Symbol
 * (docs/gestaltung.md). Eigene, einfache Pfade im Raster 24×24.
 */
export const ICONS = {
	home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
	report: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 14l2 2 4-4',
	shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
	bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
	swap: 'M4 7h13M13 3l4 4-4 4M20 17H7M11 13l-4 4 4 4',
	users:
		'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
	message: 'M4 5h16v11H9l-5 4z',
	calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
	grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
	drive: 'M3 14h18v6H3zM5 14l2-9h10l2 9M7 17h.01',
	sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
	check: 'M5 12l5 5 9-10',
	alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
	clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
	circle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
	progress: 'M12 3a9 9 0 1 0 9 9M12 3v9h9',
	lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
	hash: 'M9 3L7 21M17 3l-2 18M4 9h17M3 15h17',
	user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
	plus: 'M12 5v14M5 12h14',
	arrow: 'M5 12h14M13 6l6 6-6 6',
	archive: 'M3 5h18v4H3zM5 9v11h14V9M10 13h4',
	refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
	folder: 'M3 6h6l2 3h10v10H3z',
	trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
	download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
	sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
	moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
	contrast: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v18M12 8h7.9M12 12h9M12 16h7.9',
	logout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
	collapse: 'M11 7l-5 5 5 5M18 7l-5 5 5 5',
	expand: 'M13 7l5 5-5 5M6 7l5 5-5 5',
	chart: 'M4 20V11M10 20V4M16 20v-6M3 20h18',
	file: 'M6 3h8l4 4v14H6zM14 3v4h4',
	copy: 'M9 9h11v11H9zM5 15V4h11'
} as const;

export type IconName = keyof typeof ICONS;

/** Stand eines Dings: bestimmt Farbe und Symbol des Chips. */
export type ChipKind = 'open' | 'work' | 'wait' | 'stop' | 'done';

export const CHIP_ICON: Record<ChipKind, IconName> = {
	open: 'circle',
	work: 'progress',
	wait: 'clock',
	stop: 'alert',
	done: 'check'
};
