import { ValidationError, createStore } from '@vanilla-bean/components/app';

import { deleteFavicon } from '../utils/faviconStorage';
import database from '.';

const assertLayer = layer => {
	if (layer !== undefined && !database.layerIds.includes(layer)) throw new ValidationError(`Unknown layer: ${layer}`);
};

export default createStore({
	db: database,
	collection: 'categories',
	// layer: the file the category and its bookmarks are written to, '' for the profile's own (see database.js)
	fields: ['name', 'color', 'order', 'layer'],
	hooks: {
		beforeCreate: entry => assertLayer(entry.layer),
		beforeUpdate: update => assertLayer(update.layer),
		// Coupled to bookmarks: its bookmarks move to another category, or go with it. Changed in place rather than
		// through the bookmarks store, so the category's own write saves them all at once.
		async afterDelete(id, { moveTo }) {
			const { bookmarks, categories } = database.data;
			// Moving to a category that isn't there (the deleted one, one deleted since) lands them in Default
			const target = categories[moveTo] ? moveTo : '';
			const affected = Object.keys(bookmarks).filter(bookmarkId => bookmarks[bookmarkId]?.category === id);

			for (const bookmarkId of affected) {
				if (moveTo !== undefined) {
					bookmarks[bookmarkId].category = target;
				} else {
					// A bookmark that goes takes its favicon file with it, as its own delete would
					delete bookmarks[bookmarkId];
					await deleteFavicon(bookmarkId);
				}
			}
		},
	},
});
