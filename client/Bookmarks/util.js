import { readStorage, writeStorage } from '@vanilla-bean/components';

// Hosts are case-insensitive, and a top-level domain runs to 63 characters (.technology, .photography)
const websiteRegex = /^(.+:\/\/)?[\da-z]+([.-][\da-z]+)*\.[a-z]{2,63}(:\d{1,5})?(\/.*)?$/i;
const ipRegex =
	/^(.+:\/\/)?(25[0-5]|2[0-4]\d|[01]?\d{1,2})\.(25[0-5]|2[0-4]\d|[01]?\d{1,2})\.(25[0-5]|2[0-4]\d|[01]?\d{1,2})\.(25[0-5]|2[0-4]\d|[01]?\d{1,2})(:\d{1,5})?(\/.*)?$/;
const hostnameRegex = /^(.+:\/\/)[^:]+?(:\d{1,5})?(\/.*)?$/;
const localhostRegex = /^(.+:\/\/)?localhost(:\d{1,5})?(\/.*)?$/i;

// A field's validate: an empty value is refused
// Menu items carry bookmark, category and engine names, which the library's 240px default cuts short
export const menuMaxWidth = 420;

export const required = value => (value ? null : 'Required');

export const isLink = url =>
	websiteRegex.test(url) || ipRegex.test(url) || localhostRegex.test(url) || hostnameRegex.test(url);

// localStorage is shared, writable state: a non-array value must degrade to "no recent colors"
export const getRecentColors = () => {
	const stored = readStorage('recentColors', []);

	return Array.isArray(stored) ? stored.filter(color => typeof color === 'string' && color) : [];
};

export const saveRecentColor = color => {
	if (!color || color === 'random') return;

	const recentColors = [...new Set([color, ...getRecentColors()])];
	recentColors.length = Math.min(recentColors.length, 10);
	writeStorage('recentColors', recentColors);
};

// Falls back to current position for items never explicitly reordered. The CRUD layer defaults
// unset fields to '' rather than undefined, so anything non-numeric counts as unset.
export const sortedIds = collection => {
	const ids = Object.keys(collection);
	const effectiveOrder = id => (typeof collection[id].order === 'number' ? collection[id].order : ids.indexOf(id));

	return [...ids].sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
};

export const batchFieldsChanged = (record, stored) =>
	!stored ||
	(record.category || '') !== (stored.category || '') ||
	record.order !== stored.order ||
	(record.color || '') !== (stored.color || '');

export const fixLink = url => {
	const search = `https://google.com/search?q=${encodeURIComponent(url)}`;

	if (!isLink(url)) return search;

	const candidate = /.+:\/\//.test(url) ? url : `http://${url}`;

	// A regex scheme test can be evaded: the browser resolves an href with the WHATWG URL parser,
	// which trims leading control chars and strips interior tabs/newlines before reading the
	// scheme, so ` javascript:` and `java\tscript:` reach the sink as live javascript: URLs.
	// Parsing here the same way the sink will is what neutralizes them — only a scheme that resolves
	// to http(s) is handed back; anything else (javascript:, data:, or a value the parser rejects)
	// falls to search.
	try {
		const { protocol } = new URL(candidate);

		if (protocol === 'http:' || protocol === 'https:') return candidate;
	} catch {
		// Not a valid URL — treat as a search term.
	}

	return search;
};
