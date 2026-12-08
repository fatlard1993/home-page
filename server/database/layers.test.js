import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';

import { readFavicon, saveFavicon } from '../utils/faviconStorage';
import database from './database.js';
import bookmarks from './bookmarks.js';
import categories from './categories.js';

let tmpDir;
let profilePath;
let sharedPath;

const SHARED = '../shared/hobbies.json';
const onDisk = async filePath => JSON.parse(await readFile(filePath, 'utf8'));
const exists = filePath =>
	access(filePath).then(
		() => true,
		() => false,
	);

beforeEach(async () => {
	if (tmpDir) await rm(tmpDir, { recursive: true, force: true });

	tmpDir = await mkdtemp(join(tmpdir(), 'layers-test-'));
	profilePath = join(tmpDir, 'profile', 'home-page.json');
	sharedPath = join(tmpDir, 'shared', 'hobbies.json');

	await mkdir(join(tmpDir, 'profile'));
	await mkdir(join(tmpDir, 'shared'));
	await writeFile(
		profilePath,
		JSON.stringify({
			layers: [SHARED],
			bookmarks: { mine: { name: 'Mine', url: 'https://mine.test', category: 'work' } },
			categories: { work: { name: 'Work' } },
			searchEngines: {},
		}),
	);
	await writeFile(
		sharedPath,
		JSON.stringify({
			bookmarks: { lego: { name: 'Lego', url: 'https://lego.test', category: 'hobby' } },
			categories: { hobby: { name: 'Lego' } },
			searchEngines: { wiki: { label: 'Wiki' } },
		}),
	);

	await database.init({ path: profilePath });
});

afterAll(() => rm(tmpDir, { recursive: true, force: true }));

describe('layers', () => {
	test("a profile sees its layers' categories and bookmarks beside its own, each category naming its file", () => {
		expect(categories.read({ id: 'work' }).layer).toBe('');
		expect(categories.read({ id: 'hobby' }).layer).toBe(SHARED);
		expect(Object.keys(bookmarks.read())).toEqual(['mine', 'lego']);
		expect(database.data.searchEngines.wiki.label).toBe('Wiki');
	});

	test("a bookmark added to a shared category is written to the layer's file, not the profile's", async () => {
		const added = await bookmarks.create({ name: 'Bricklink', url: 'https://bricklink.test', category: 'hobby' });

		expect((await onDisk(sharedPath)).bookmarks[added.id].name).toBe('Bricklink');
		expect((await onDisk(profilePath)).bookmarks[added.id]).toBeUndefined();
	});

	test("a local change leaves the layer's file untouched", async () => {
		const before = await stat(sharedPath);

		await bookmarks.update({ id: 'mine', update: { name: 'Still mine' } });

		expect((await onDisk(profilePath)).bookmarks.mine.name).toBe('Still mine');
		expect((await stat(sharedPath)).mtimeMs).toBe(before.mtimeMs);
	});

	test('the layer is not stored in either file, and the profile keeps its list of layers', async () => {
		await categories.update({ id: 'work', update: { name: 'Work stuff' } });

		const [profile, shared] = [await onDisk(profilePath), await onDisk(sharedPath)];

		expect(profile.layers).toEqual([SHARED]);
		expect(profile.categories.work).not.toHaveProperty('layer');
		expect(shared.categories.hobby).not.toHaveProperty('layer');
	});

	test('moving a category to another layer takes its bookmarks and their favicons along', async () => {
		await saveFavicon('lego', Buffer.from('png bytes'), 'image/png');
		expect(await exists(join(tmpDir, 'shared', 'hobbies-favicons', 'lego'))).toBe(true);

		await categories.update({ id: 'hobby', update: { layer: '' } });

		const [profile, shared] = [await onDisk(profilePath), await onDisk(sharedPath)];

		expect(Object.keys(profile.categories)).toEqual(['work', 'hobby']);
		expect(Object.keys(profile.bookmarks)).toEqual(['mine', 'lego']);
		expect(shared.categories).toEqual({});
		expect(shared.bookmarks).toEqual({});
		expect(await exists(join(tmpDir, 'profile', 'home-page-favicons', 'lego'))).toBe(true);
		expect(await exists(join(tmpDir, 'shared', 'hobbies-favicons', 'lego'))).toBe(false);
		expect((await readFavicon('lego')).toString()).toBe('png bytes');
	});

	test('a bookmark moved into a shared category becomes shared', async () => {
		await bookmarks.update({ id: 'mine', update: { category: 'hobby' } });

		expect((await onDisk(sharedPath)).bookmarks.mine.name).toBe('Mine');
		expect((await onDisk(profilePath)).bookmarks.mine).toBeUndefined();
	});

	test("deleting a shared category's bookmark removes its favicon from beside the layer", async () => {
		await saveFavicon('lego', Buffer.from('png bytes'), 'image/png');
		await bookmarks.delete({ id: 'lego' });

		expect(await exists(join(tmpDir, 'shared', 'hobbies-favicons', 'lego'))).toBe(false);
		expect((await onDisk(sharedPath)).bookmarks).toEqual({});
	});

	// Changed in place: search.test.js mocks the searchEngines store for the whole run
	test('a layer gets a favicons folder only once it holds a favicon', async () => {
		expect(await exists(join(tmpDir, 'shared', 'hobbies-favicons'))).toBe(false);

		await saveFavicon('lego', Buffer.from('png bytes'), 'image/png');

		expect(await exists(join(tmpDir, 'shared', 'hobbies-favicons', 'lego'))).toBe(true);
	});

	test('a search engine stays in the file it came from', async () => {
		database.data.searchEngines.wiki.label = 'Wikipedia';
		await database.write();

		expect((await onDisk(sharedPath)).searchEngines.wiki.label).toBe('Wikipedia');
		expect((await onDisk(profilePath)).searchEngines).toEqual({});
	});

	test('a category can only name a layer the profile lists', () => {
		expect(categories.create({ name: 'Nope', layer: '../elsewhere.json' })).rejects.toThrow(/Unknown layer/);
	});
});
