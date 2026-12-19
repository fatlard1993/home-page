import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, test, expect, beforeAll, beforeEach, afterAll } from 'bun:test';

import searchEnginesDb from '../database/searchEngines';

let searchProvider;
let engines;
let fetchResponse;
let fetched;

const originalFetch = globalThis.fetch;

let tmpDir;

beforeAll(async () => {
	// Spreading searchEnginesDb below evaluates its `data` getter, which dereferences the
	// database singleton -- so this file worked only when some earlier test file had already
	// run init. CI walks the files in a different order than this filesystem does, which is
	// how a green local suite shipped a red first CI run. Init our own throwaway db instead
	// of borrowing whoever ran first.
	tmpDir = await mkdtemp(join(tmpdir(), 'search-test-'));
	const database = (await import('../database/database.js')).default;
	await database.init({ path: join(tmpDir, 'db.json') });

	mock.module('../database/searchEngines', () => ({
		default: { ...searchEnginesDb, read: query => (query?.id ? engines[query.id] : engines) },
	}));

	globalThis.fetch = async url => {
		fetched.push(url);

		return fetchResponse;
	};

	({ searchProvider } = await import('./search.js'));
});

afterAll(async () => {
	globalThis.fetch = originalFetch;
	await rm(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
	engines = {};
	fetched = [];
	fetchResponse = { ok: true, status: 200, statusText: 'OK', json: async () => ({}) };
});

describe('searchProvider', () => {
	test('an unknown engine returns an empty result set', async () => {
		expect(await searchProvider('missing', 'x')).toEqual([]);
	});

	test('a search that matches nothing returns an empty set even with orderBy set', async () => {
		// The order-by branch reads mapped[0] to check for the sort key; an empty result set has no
		// mapped[0], so it must be handled before that read.
		engines.e = { id: 'e', url: 'https://api.example/search?q=:term', resultsPath: 'items', orderBy: 'name' };
		fetchResponse.json = async () => ({ items: [] });

		expect(await searchProvider('e', 'nothing')).toEqual([]);
	});

	test('results normalize to name and url', async () => {
		engines.e = {
			id: 'e',
			url: 'https://api.example/search?q=:term',
			resultsPath: 'items',
			nameProperty: 'title',
			urlProperty: 'link',
		};
		fetchResponse.json = async () => ({ items: [{ title: 'A', link: 'https://a.example' }] });

		expect(await searchProvider('e', 'x')).toEqual([{ name: 'A', url: 'https://a.example' }]);
	});

	test('orderBy sorts the mapped results', async () => {
		engines.e = {
			id: 'e',
			url: 'https://api.example/:term',
			resultsPath: 'items',
			nameProperty: 'name',
			urlProperty: 'url',
			orderBy: 'name',
		};
		fetchResponse.json = async () => ({
			items: [
				{ name: 'b', url: 'https://b.example' },
				{ name: 'a', url: 'https://a.example' },
			],
		});

		expect((await searchProvider('e', 'x')).map(({ name }) => name)).toEqual(['a', 'b']);
	});

	test("orderBy in the dialog's { property, direction } shape sorts too, honoring the direction", async () => {
		engines.e = {
			id: 'e',
			url: 'https://api.example/:term',
			resultsPath: 'items',
			nameProperty: 'name',
			orderBy: { property: 'name', direction: 'desc' },
		};
		fetchResponse.json = async () => ({ items: [{ name: 'a' }, { name: 'c' }, { name: 'b' }] });

		expect((await searchProvider('e', 'x')).map(({ name }) => name)).toEqual(['c', 'b', 'a']);
	});

	test('an orderBy with no property, as the dialog saves when none is chosen, keeps the engine order', async () => {
		engines.e = {
			id: 'e',
			url: 'https://api.example/:term',
			resultsPath: 'items',
			nameProperty: 'name',
			orderBy: { property: '', direction: 'asc' },
		};
		fetchResponse.json = async () => ({ items: [{ name: 'b' }, { name: 'a' }] });

		expect((await searchProvider('e', 'x')).map(({ name }) => name)).toEqual(['b', 'a']);
	});

	test('a results path reaches into nested objects, like the name and url properties do', async () => {
		engines.e = { id: 'e', url: 'https://api.example/:term', resultsPath: 'data.items' };
		fetchResponse.json = async () => ({ data: { items: ['x', 'y'] } });

		expect(await searchProvider('e', 'x')).toEqual([
			{ name: 'x', url: 'x' },
			{ name: 'y', url: 'y' },
		]);
	});

	test('a blank results path reads the response itself as the list', async () => {
		engines.e = { id: 'e', url: 'https://api.example/:term', resultsPath: '' };
		fetchResponse.json = async () => ['x'];

		expect(await searchProvider('e', 'x')).toEqual([{ name: 'x', url: 'x' }]);
	});

	test('a results path that lands on something other than a list finds nothing instead of failing', async () => {
		engines.e = { id: 'e', url: 'https://api.example/:term', resultsPath: 'total' };
		fetchResponse.json = async () => ({ total: 12 });

		expect(await searchProvider('e', 'x')).toEqual([]);
	});

	test('a disallowed protocol throws instead of fetching', async () => {
		engines.e = { id: 'e', url: 'ftp://api.example/:term', resultsPath: 'items' };

		await expect(searchProvider('e', 'x')).rejects.toThrow('Disallowed protocol');
	});

	test('a non-2xx response throws', async () => {
		engines.e = { id: 'e', url: 'https://api.example/:term', resultsPath: 'items' };
		fetchResponse = { ok: false, status: 500, statusText: 'Server Error', json: async () => ({}) };

		await expect(searchProvider('e', 'x')).rejects.toThrow('Search API returned 500');
	});

	test('a result URL is filled from each result, one :field at a time', async () => {
		engines.e = {
			id: 'e',
			url: 'https://api.example/:term',
			resultsPath: 'items',
			nameProperty: 'title',
			resultUrl: 'https://site.example/mod/:host/:repo',
		};
		fetchResponse.json = async () => ({ items: [{ title: 'A', host: 'github', repo: 'owner/a' }] });

		expect(await searchProvider('e', 'x')).toEqual([{ name: 'A', url: 'https://site.example/mod/github/owner/a' }]);
	});
});

describe('a listing engine, whose URL has no :term', () => {
	// The listing cache lives for the module, so each test reads its own URL
	const listingEngine = (url, extra) => ({
		id: 'l',
		url,
		resultsPath: 'items',
		nameProperty: 'name',
		urlProperty: 'url',
		limit: 10,
		...extra,
	});

	const listing = names => async () => ({ items: names.map(name => ({ name, url: `https://${name}.example` })) });

	test('the term is matched against the names: exact first, then names it starts, then names it is in', async () => {
		engines.l = listingEngine('https://list.example/rank');
		fetchResponse.json = listing(['Iris Extra', 'Sodium Extra', 'Not Sodium', 'Sodium', 'Lithium', null]);

		expect((await searchProvider('l', 'SODIUM')).map(({ name }) => name)).toEqual([
			'Sodium',
			'Sodium Extra',
			'Not Sodium',
		]);
	});

	test("names are matched as words: an apostrophe, accent or dash in either doesn't keep them apart", async () => {
		engines.l = listingEngine('https://list.example/fold');
		fetchResponse.json = listing(["Let's Cook", 'Café Mod', 'Sodium-Extra']);

		expect((await searchProvider('l', 'lets cook')).map(({ name }) => name)).toEqual(["Let's Cook"]);
		expect((await searchProvider('l', 'LET\u2019S')).map(({ name }) => name)).toEqual(["Let's Cook"]);
		expect((await searchProvider('l', 'cafe')).map(({ name }) => name)).toEqual(['Café Mod']);
		expect((await searchProvider('l', 'sodium extra')).map(({ name }) => name)).toEqual(['Sodium-Extra']);
	});

	test('the words of a term match in any order, after every name that has the term whole', async () => {
		engines.l = listingEngine('https://list.example/words');
		fetchResponse.json = listing(['Cook Lets Go', 'Lets Cook More']);

		expect((await searchProvider('l', 'lets cook')).map(({ name }) => name)).toEqual([
			'Lets Cook More',
			'Cook Lets Go',
		]);
	});

	test('equal matches go to the higher rank property first', async () => {
		engines.l = listingEngine('https://list.example/weigh', { rankProperty: 'stars' });
		fetchResponse.json = async () => ({
			items: [
				{ name: 'Sodium', url: 'https://fork.example', stars: 2 },
				{ name: 'Sodium Plus', url: 'https://plus.example', stars: 900 },
				{ name: 'Sodium', url: 'https://real.example', stars: 5000 },
			],
		});

		expect((await searchProvider('l', 'sodium')).map(({ url }) => url)).toEqual([
			'https://real.example',
			'https://fork.example',
			'https://plus.example',
		]);
	});

	test('one fetch serves every term', async () => {
		engines.l = listingEngine('https://list.example/once');
		fetchResponse.json = listing(['Alpha', 'Beta']);

		expect((await searchProvider('l', 'alp')).map(({ name }) => name)).toEqual(['Alpha']);
		expect((await searchProvider('l', 'bet')).map(({ name }) => name)).toEqual(['Beta']);
		expect(fetched).toEqual(['https://list.example/once']);
	});

	test('a failed fetch is not kept: the next search fetches again', async () => {
		engines.l = listingEngine('https://list.example/flaky');
		fetchResponse = { ok: false, status: 503, statusText: 'Unavailable', json: async () => ({}) };

		await expect(searchProvider('l', 'a')).rejects.toThrow('Search API returned 503');

		fetchResponse = { ok: true, status: 200, statusText: 'OK', json: listing(['Alpha']) };

		expect((await searchProvider('l', 'a')).map(({ name }) => name)).toEqual(['Alpha']);
		expect(fetched).toHaveLength(2);
	});

	test('an edited engine reads its listing afresh', async () => {
		engines.l = listingEngine('https://list.example/edited');
		fetchResponse.json = async () => ({ items: [{ name: 'Alpha', title: 'Omega', url: 'https://a.example' }] });

		expect((await searchProvider('l', 'alpha')).map(({ name }) => name)).toEqual(['Alpha']);

		engines.l = listingEngine('https://list.example/edited', { nameProperty: 'title' });

		expect((await searchProvider('l', 'omega')).map(({ name }) => name)).toEqual(['Omega']);
		expect(fetched).toHaveLength(2);
	});

	test('a blank term matches nothing rather than the whole list', async () => {
		engines.l = listingEngine('https://list.example/blank');
		fetchResponse.json = listing(['Alpha']);

		expect(await searchProvider('l', '  ')).toEqual([]);
	});
});
