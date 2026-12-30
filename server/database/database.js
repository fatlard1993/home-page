import fs from 'fs';
import os from 'os';
import path from 'path';

import { openDatabase } from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';

const log = new Log({ tag: 'home-page' });

const COLLECTIONS = ['bookmarks', 'categories', 'searchEngines'];

// Local is the profile's own file, written as '' in a category's layer field; a shared layer is named by its entry
// in the profile's `layers` list, exactly as written there
export const LOCAL = '';

const resolveLayerPath = (entry, from) => path.resolve(path.dirname(from), entry.replace(/^~(?=$|\/)/, os.homedir()));

const faviconsDirOf = filePath => {
	const { dir, name } = path.parse(filePath);

	return path.join(dir, `${name}-favicons`);
};

const openLayer = async (id, filePath) => {
	const db = await openDatabase({ path: filePath, defaults: database.default });

	return { id, db, faviconsDir: faviconsDirOf(db.path) };
};

const collectionsOf = data => Object.fromEntries(COLLECTIONS.map(collection => [collection, data[collection] ?? {}]));

// The layer a record is written to. A category says so itself; a bookmark goes where its category is, so a shared
// category's bookmarks are shared and nothing else is; anything else stays in the file it was read from.
const ownerOf = (collection, id, record) => {
	const { categories } = database.merged;

	let owner = database.owners[collection].get(id);

	if (collection === 'categories') owner = record.layer;
	if (collection === 'bookmarks') owner = categories[record.category]?.layer;

	return database.layer(owner) ? owner : LOCAL;
};

// The stores are made at import and read this lazily, so they work once init has run. Each store queues its own
// changes, so a write here is only ever the one change's turn.
const database = {
	default: Object.fromEntries(COLLECTIONS.map(collection => [collection, {}])),
	get data() {
		return database.merged;
	},
	get layerIds() {
		return database.layers.map(({ id }) => id);
	},
	layer(id) {
		return database.layers.find(layer => layer.id === id);
	},
	// Where a bookmark's favicon file is: beside the file the bookmark was last written to. A delete removes the
	// favicon before its write, so a deleted bookmark still names its file then.
	faviconsDirFor(bookmarkId) {
		return database.layer(database.owners.bookmarks.get(bookmarkId) ?? LOCAL).faviconsDir;
	},
	async init({ path: dbPath }) {
		const local = await openLayer(LOCAL, dbPath);
		const layers = [local];

		for (const entry of local.db.data.layers ?? []) {
			if (layers.some(({ id }) => id === entry)) continue;

			const layer = await openLayer(entry, resolveLayerPath(entry, local.db.path));

			if (layer.db.data.layers?.length) log.warn(`${layer.db.path}: a layer's own layers are not followed`);

			layers.push(layer);
		}

		database.db = local.db;
		database.faviconsDir = local.faviconsDir;
		// A shared layer's favicons folder is made when it first gets one, so a layer of search engines has none
		fs.mkdirSync(local.faviconsDir, { recursive: true });
		database.layers = layers;
		database.merged = Object.fromEntries(COLLECTIONS.map(collection => [collection, {}]));
		database.owners = Object.fromEntries(COLLECTIONS.map(collection => [collection, new Map()]));

		// The profile's own records win an id that a layer also holds
		for (const layer of layers) {
			const collections = structuredClone(collectionsOf(layer.db.data));

			layer.written = JSON.stringify(collections);

			for (const collection of COLLECTIONS) {
				for (const [id, record] of Object.entries(collections[collection])) {
					if (database.owners[collection].has(id)) {
						log.warn(`${layer.db.path}: ${collection} ${id} is also in an earlier layer; that one is used`);
						continue;
					}

					if (collection === 'categories') record.layer = layer.id;

					database.merged[collection][id] = record;
					database.owners[collection].set(id, layer.id);
				}
			}
		}
	},
	// Each record back to the file it belongs in; a file whose records didn't change isn't rewritten, so a local edit
	// never touches a shared layer's file
	async write() {
		const parts = Object.fromEntries(
			database.layers.map(({ id }) => [id, Object.fromEntries(COLLECTIONS.map(collection => [collection, {}]))]),
		);
		const moved = [];

		for (const collection of COLLECTIONS) {
			const owners = new Map();

			for (const [id, record] of Object.entries(database.merged[collection])) {
				const owner = ownerOf(collection, id, record);
				const stored = collection === 'categories' ? { ...record } : record;

				if (collection === 'categories') delete stored.layer;

				parts[owner][collection][id] = stored;
				owners.set(id, owner);

				const previous = database.owners[collection].get(id);

				if (collection === 'bookmarks' && previous !== undefined && previous !== owner)
					moved.push([id, previous, owner]);
			}

			database.owners[collection] = owners;
		}

		for (const [id, from, to] of moved) {
			try {
				const source = path.join(database.layer(from).faviconsDir, id);

				if (!fs.existsSync(source)) continue;

				fs.mkdirSync(database.layer(to).faviconsDir, { recursive: true });
				fs.renameSync(source, path.join(database.layer(to).faviconsDir, id));
			} catch {
				// Left where it was, it reads as missing, and fetch-favicons fetches it again
			}
		}

		await Promise.all(
			database.layers.map(async layer => {
				const written = JSON.stringify(parts[layer.id]);

				if (written === layer.written) return;

				Object.assign(layer.db.data, parts[layer.id]);
				await layer.db.write();
				layer.written = written;
			}),
		);
	},
};

export default database;
