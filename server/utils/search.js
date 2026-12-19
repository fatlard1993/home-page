import searchEnginesDb from '../database/searchEngines';

import defaultEngines from './defaultEngines';

export const seedEngines = async () => {
	const existing = searchEnginesDb.read();

	if (Object.keys(existing).length === 0) {
		for (const engine of defaultEngines) await searchEnginesDb.create(engine);
	}
};

const ALLOWED_PROTOCOLS = ['http:', 'https:'];

const getPath = (item, path) =>
	String(path)
		.split('.')
		.reduce((value, key) => value?.[key], item);

// An engine's orderBy is either a field name or the dialog's { property, direction }; an empty property is no sort
const sortSpec = orderBy => {
	const { property, direction = 'asc' } = typeof orderBy === 'string' ? { property: orderBy } : (orderBy ?? {});

	return property ? { property, direction } : null;
};

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// A listing is the same for every term, so one fetch serves an hour of searches. Only each entry's name and link are
// kept: a listing can run to tens of megabytes, and the rest of it is never read.
const LISTING_TTL = 60 * 60 * 1000;
const listings = new Map();

// A listing engine's whole list, normalized, kept by everything that shapes it so an edited engine reads afresh; a
// failed fetch is forgotten so the next search tries again
const cachedListing = (engine, load) => {
	const key = JSON.stringify(
		['url', 'resultsPath', 'nameResultsPath', 'nameProperty', 'urlProperty', 'resultUrl', 'rankProperty'].map(
			field => engine[field],
		),
	);
	const cached = listings.get(key);

	if (cached && Date.now() - cached.at < LISTING_TTL) return cached.results;

	const results = load().then(
		mapped => mapped.filter(({ result: { name } }) => typeof name === 'string' && name),
		error => {
			listings.delete(key);
			throw error;
		},
	);

	listings.set(key, { at: Date.now(), results });

	return results;
};

// Names and terms compared as words: case, accents and apostrophes dropped ("Let's" is "lets"), other punctuation a
// space ("Sodium-Extra" is "sodium extra")
const fold = text =>
	text
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/['\u2019]/g, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

// Exact names first, then names that start with the term, then names it is in, then names with each of its words in
// any order; ties go to the higher weight, then keep the listing's order
const matchListing = (entries, term) => {
	const needle = fold(term);

	if (!needle) return [];

	const words = needle.split(' ');

	const rank = name => {
		const haystack = fold(name);

		if (haystack === needle) return 0;
		if (haystack.startsWith(needle)) return 1;
		if (haystack.includes(needle)) return 2;

		return words.every(word => haystack.includes(word)) ? 3 : -1;
	};

	return entries
		.map((entry, index) => ({ ...entry, index, rank: rank(entry.result.name) }))
		.filter(({ rank }) => rank >= 0)
		.sort((a, b) => a.rank - b.rank || b.weight - a.weight || a.index - b.index)
		.map(({ result }) => result);
};

// A result URL like https://example.com/:owner/:repo, each :field read from the result
const fillResultUrl = (template, item) =>
	template.replace(/:([\w.]+)/g, (placeholder, path) => {
		const value = getPath(item, path);

		return value === undefined || value === null ? placeholder : String(value);
	});

const fetchJson = async url => {
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		throw new Error(`Invalid search engine URL: ${url}`);
	}

	if (!ALLOWED_PROTOCOLS.includes(parsed.protocol)) {
		throw new Error(`Disallowed protocol: ${parsed.protocol}`);
	}

	const response = await fetch(url);

	if (!response.ok) throw new Error(`Search API returned ${response.status}: ${response.statusText}`);

	return response.json();
};

// A blank path is the response itself. A path that lands anywhere but on a list is an engine set up wrong, which finds
// nothing rather than failing the search
const listAt = (json, path) => {
	const value = path ? getPath(json, path) : json;

	return Array.isArray(value) ? value : [];
};

const normalize = (json, engine) => {
	const nameResults = engine.nameResultsPath ? listAt(json, engine.nameResultsPath) : null;

	return listAt(json, engine.resultsPath).map((item, index) => {
		let name = item;

		if (nameResults) name = nameResults[index] || item;
		else if (engine.nameProperty) name = getPath(item, engine.nameProperty);

		let url = item;

		if (engine.resultUrl) url = fillResultUrl(engine.resultUrl, item);
		else if (engine.urlProperty) url = getPath(item, engine.urlProperty);

		return { name, url };
	});
};

// A listing's entries, each normalized and weighed by its rank property, a number where higher comes first
const weigh = (json, engine) => {
	const items = listAt(json, engine.resultsPath);

	return normalize(json, engine).map((result, index) => ({
		result,
		weight: engine.rankProperty ? Number(getPath(items[index], engine.rankProperty)) || 0 : 0,
	}));
};

export const searchProvider = async (providerId, term) => {
	const engine = searchEnginesDb.read({ id: providerId });

	if (!engine) return [];

	// A URL without :term answers every term alike: it is the whole listing, and the term is matched here instead
	const isListing = !engine.url.includes(':term');

	const found = isListing
		? matchListing(await cachedListing(engine, async () => weigh(await fetchJson(engine.url), engine)), term)
		: normalize(await fetchJson(engine.url.replace(':term', encodeURIComponent(term))), engine);

	const mapped = found.slice(0, Number(engine.limit) || 5);

	const sort = sortSpec(engine.orderBy);

	if (sort) {
		const sign = sort.direction === 'desc' ? -1 : 1;

		mapped.sort((a, b) => sign * collator.compare(String(a[sort.property] ?? ''), String(b[sort.property] ?? '')));
	}

	return mapped;
};
