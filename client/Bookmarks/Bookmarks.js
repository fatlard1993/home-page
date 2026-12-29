import uFuzzy from '@leeoniya/ufuzzy';
import {
	View,
	copyToClipboard,
	conditionalList,
	Notify,
	Content,
	ContextMenu,
	EmptyState,
	theme,
	failureReason,
} from '@vanilla-bean/components';
import { random as randomColor } from '@ctrl/tinycolor';

import {
	getBookmarks,
	getCategories,
	getLayers,
	getSearchEngines,
	getSearchResult,
	updateBookmark,
	updateCategory,
} from '../api';

import CategoryDialog from './CategoryDialog';
import BookmarkDialog from './BookmarkDialog';
import BookmarksToolbar from './BookmarksToolbar';
import BookmarksContainer from './BookmarksContainer';
import BatchEditBar from './BatchEditBar';
import SearchEngineButtons from './SearchEngineButtons';
import deleteBookmarkWithUndo from './deleteBookmarkWithUndo';
import confirmDiscardBatch from './confirmDiscardBatch';
import deleteWithUndo from './deleteWithUndo';

import { batchFieldsChanged, menuMaxWidth, saveRecentColor, sortedIds } from './util';
import DeleteCategoryDialog from './DeleteCategoryDialog';

// Tolerant fuzzy: allows insertions, substitutions, transpositions, and deletions within matches
const fuzzy = new uFuzzy({ intraMode: 1, intraIns: 5, intraSub: 1, intraTrn: 1, intraDel: 1 });

// Search engines are extra: a failed load of them leaves search to the bookmarks rather than taking the page down
export const engineList = engines => (engines?.status === 'error' ? [] : Object.values(engines?.body ?? {}));

export default class Bookmarks extends View {
	constructor(options) {
		super({
			onContextMenu: event => this.showContextMenu(event),
			// A touch screen has no right click: holding a bookmark or category brings the same menu
			onLongPress: event => this.showContextMenu(event),
			...options,
		});
	}

	async render() {
		this.toolbar = new BookmarksToolbar({
			appendTo: this.elem,
			search: term => {
				if (this.options.search === term) return;

				this.options.search = term;
			},
			addCategory: () => this.addCategory(),
		});
		this.batchBar = new BatchEditBar({
			appendTo: this.elem,
			style: { display: 'none' },
			modeChange: mode => this.setBatchMode(mode),
			colorChange: color => this.setBrushColor(color),
			done: () => this.commitBatchEdit(),
			cancel: () => this.cancelBatchEdit(),
		});
		// A column of cards, spaced by the container's gap rather than margins on the cards
		this.content = new Content({
			appendTo: this.elem,
			padding: `0 ${theme.space.md}`,
			style: { display: 'flex', flexDirection: 'column', gap: theme.space.xs },
		});
		this.contextMenu = new ContextMenu({ appendTo: this, maxWidth: menuMaxWidth });

		this._setupBatchDnd();
		this._setupBatchGuards();

		this.renderLoader();

		this.activatedEngines = new Set();

		// A server that can't say leaves every category the profile's own, as it was before layers
		this.layers = (await getLayers()).body ?? [];

		this.categories = await getCategories({
			scope: this.signal,
			onFetching: () => {
				this._categoriesFetching = true;
			},
			onSuccess: response => {
				this.categories = response;
				this._categoriesFetching = false;

				this._scheduleRenderContent();
			},
			onError: response => {
				this.categories = response;
				this._categoriesFetching = false;

				this._scheduleRenderContent();
			},
		});

		this.bookmarks = await getBookmarks({
			scope: this.signal,
			onFetching: () => {
				this._bookmarksFetching = true;
			},
			onSuccess: response => {
				this.bookmarks = response;
				this._bookmarksFetching = false;

				this._scheduleRenderContent();
			},
			onError: response => {
				this.bookmarks = response;
				this._bookmarksFetching = false;

				this._scheduleRenderContent();
			},
		});

		this.searchResults = {};

		this.engines = await getSearchEngines({
			scope: this.signal,
			onSuccess: async response => {
				this.engines = response;

				this._unsubscribeSearchResults();
				await this.subscribeSearchResults();

				if (this.rendered) this.renderContent();
			},
		});

		await this.subscribeSearchResults();

		super.render();

		await this.renderContent();
	}

	// Bookmarks and categories are separate subscriptions that refetch independently, even
	// when a single action (e.g. deleting a category) invalidates both together. Rendering as
	// soon as just one lands can briefly categorize bookmarks against a stale (or momentarily
	// missing) category — wait until neither is mid-fetch so both updates land in one render.
	// Also held off mid-commit: the batch board is torn down and rebuilt the moment the commit's
	// refetch lands, and _exitBatchEdit renders the real thing immediately after.
	_scheduleRenderContent() {
		if (this._categoriesFetching || this._bookmarksFetching || this._batchCommitting) return;
		if (this.rendered) this.renderContent();
	}

	_unsubscribeSearchResults() {
		for (const result of Object.values(this.searchResults)) result?.unsubscribe?.();
	}

	// Why the bookmarks can't be shown: either list failing to load leaves nothing to sort them by
	loadFailure() {
		for (const result of [this.bookmarks, this.categories]) {
			if (result?.status === 'error') return failureReason(result) || 'The server could not be reached';
		}

		return null;
	}

	retryLoad() {
		this.renderLoader();

		for (const result of [this.bookmarks, this.categories]) if (result?.status === 'error') result.refetch();
	}

	isEngineActive(engine) {
		return !!engine.default || this.activatedEngines.has(engine.id);
	}

	async subscribeSearchResults() {
		this.searchResults = {};

		for (const engine of engineList(this.engines)) {
			this.searchResults[engine.id] = await getSearchResult(engine.id, this.options.search, {
				scope: this.signal,
				enabled: !!this.options.search && this.isEngineActive(engine),
				onSuccess: response => {
					this.searchResults[engine.id] = response;

					if (this.rendered) this.renderContent();
				},
			});
		}
	}

	activateSearchEngine(engineId) {
		this.activatedEngines.add(engineId);

		this.searchResults[engineId]?.refetch({
			enabled: true,
			urlParameters: { provider: engineId, term: this.options.search },
		});

		this.renderContent();
	}

	static schema = {
		search: {
			set(value) {
				if (value) {
					for (const engine of engineList(this.engines)) {
						// The last term's results go now, not when this term's arrive: an engine that fails never replaces them
						this.searchResults[engine.id] = { ...this.searchResults[engine.id], body: null };
						this.searchResults[engine.id].refetch({
							enabled: this.isEngineActive(engine),
							urlParameters: { provider: engine.id, term: value },
						});
					}

					// Bookmark matches show now; each engine's results join them as they arrive
					if (this.rendered) this.renderContent();
				} else {
					this.activatedEngines.clear();

					if (this.rendered) this.renderContent();
				}
			},
		},
	};

	renderLoader() {
		this.content.empty();

		new EmptyState({ appendTo: this.content, loading: true });
	}

	getFilteredBookmarkIds() {
		const bookmarkIds = Object.keys(this.bookmarks.body || {});

		if (!this.options.search) return bookmarkIds;

		const haystack = bookmarkIds.flatMap(id => [
			{ id, hay: this.bookmarks.body[id].name },
			{ id, hay: this.bookmarks.body[id].url },
		]);
		const matches = fuzzy.filter(
			haystack.map(({ hay }) => hay),
			this.options.search,
		);

		return [...new Set(matches?.map?.(i => haystack[i].id))];
	}

	getCategoryBookmarks(categoryId, filteredIds) {
		const matchingIds = filteredIds.filter(
			id =>
				this.bookmarks.body[id].category === categoryId ||
				// Uncategorized bucket: no categoryId and bookmark's category doesn't exist
				(!categoryId && !this.categories.body[this.bookmarks.body[id].category]),
		);

		if (this.options.search) return matchingIds.map(id => this.bookmarks.body[id]);

		const subset = Object.fromEntries(matchingIds.map(id => [id, this.bookmarks.body[id]]));

		return sortedIds(subset).map(id => this.bookmarks.body[id]);
	}

	renderBookmarksByCategory(filteredIds) {
		for (const categoryId of [undefined, ...sortedIds(this.categories.body)]) {
			const category = this.categories.body[categoryId] || { name: 'Bookmarks' };
			const categoryBookmarks = this.getCategoryBookmarks(categoryId, filteredIds);

			if (categoryBookmarks.length > 0) {
				new BookmarksContainer({
					appendTo: this.content,
					label: category.name,
					layer: this.layers.find(({ id }) => id && id === category.layer)?.name,
					categoryId,
					// A bookmark without its own color inherits the category's, matching the picker's preview
					bookmarks: categoryBookmarks.map(bookmark => ({ ...bookmark, color: bookmark.color || category.color })),
					accent: category.color || undefined,
				});
			}
		}
	}

	/**
	 * List each active engine's results, then the engines not yet asked.
	 * @returns {number} How many engines listed results
	 */
	renderSearchResults() {
		const inactiveEngines = [];
		let listed = 0;

		for (const engine of engineList(this.engines)) {
			if (!this.isEngineActive(engine)) {
				inactiveEngines.push(engine);

				continue;
			}

			const results = this.searchResults[engine.id]?.body;

			// A failed search (its body is the server's reason, as text) lists nothing, as no results would
			if (failureReason(this.searchResults[engine.id]) || !results?.length) continue;

			// Already in the engine's order: the server sorts, so every client lists the same results the same way
			new BookmarksContainer({
				appendTo: this.content,
				label: engine.label,
				// The view's own menu offers to bookmark any link that isn't one yet
				bookmarks: results.map(({ name, url }) => ({ name, url })),
			});

			listed++;
		}

		if (inactiveEngines.length > 0) {
			new SearchEngineButtons({
				appendTo: this.content,
				label: 'More Search Results',
				engines: inactiveEngines,
				onActivate: engineId => this.activateSearchEngine(engineId),
			});
		}

		return listed;
	}

	async renderContent() {
		if (this.batchEdit) {
			this._renderBatchContent();

			return;
		}

		const failure = this.loadFailure();

		if (failure) {
			this.content.empty();

			new EmptyState({
				appendTo: this.content,
				icon: 'triangle-exclamation',
				title: "Couldn't load your bookmarks",
				message: failure,
				action: { textContent: 'Try again', onPointerPress: () => this.retryLoad() },
			});

			return;
		}

		const filteredIds = this.getFilteredBookmarkIds();

		this.content.empty();

		if (!this.options.search && !filteredIds.length) {
			new EmptyState({
				appendTo: this.content,
				icon: 'bookmark',
				title: 'No bookmarks yet',
				message: 'Create them with the + button above',
			});
		} else {
			this.renderBookmarksByCategory(filteredIds);

			const listed = this.options.search ? this.renderSearchResults() : 0;

			// Nothing to show for the term: said first, above any engines still to ask. True while engines are
			// still answering too, as it speaks of the bookmarks; results that arrive replace it. It would grow to fill
			// the column, so with engines listed after it, it keeps to its own height and they stay beside it.
			if (this.options.search && !filteredIds.length && !listed) {
				this.content.elem.prepend(
					new EmptyState({
						icon: 'magnifying-glass',
						title: `No bookmarks match "${this.options.search}"`,
						message: 'Try another term',
						...(this.content.elem.childElementCount > 0 && { style: { flex: 'none' } }),
					}).elem,
				);
			}
		}
	}

	showContextMenu(eventOrOptions) {
		const event = eventOrOptions.event || eventOrOptions;

		event.preventDefault();
		event.stopPropagation();

		if (this.batchEdit) return;

		const extraItems = eventOrOptions.items;

		const categoryId = event.target.closest?.('[data-category-id]')?.dataset.categoryId || undefined;
		const category = this.categories.body[categoryId] || {};

		const bookmarkId = event.target.href && event.target.id;
		const bookmark = this.bookmarks.body[bookmarkId] || {};

		const searchResult = !bookmarkId && event.target.href && event.target.textContent;

		this.contextMenu.options.items = conditionalList([
			{
				if: extraItems,
				thenItems: extraItems,
			},
			{
				if: searchResult,
				thenItem: {
					textContent: `Bookmark "${searchResult}"`,
					onPointerPress: () => new BookmarkDialog({ bookmark: { name: searchResult, url: event.target.href } }),
				},
			},
			{
				if: bookmarkId,
				thenItems: [
					{
						textContent: `Edit ${bookmark.name}`,
						onPointerPress: () => new BookmarkDialog({ bookmark }),
					},
					{
						textContent: `Delete ${bookmark.name}`,
						onPointerPress: () => deleteBookmarkWithUndo(bookmark),
					},
				],
			},
			{
				if: categoryId,
				thenItems: [
					{
						textContent: `Add a bookmark to ${category.name}`,
						onPointerPress: () => new BookmarkDialog({ category }),
					},
					{
						textContent: `Edit ${category.name}`,
						onPointerPress: () => new CategoryDialog({ category, layers: this.layers }),
					},
					{
						textContent: `Delete ${category.name}`,
						onPointerPress: () => new DeleteCategoryDialog({ category }),
					},
				],
			},
			{
				if: event.target.href,
				thenItem: {
					textContent: 'Copy link',
					onPointerPress: () => copyToClipboard(event.target.href),
				},
			},
			{
				alwaysItems: [
					{
						textContent: 'Add a bookmark',
						onPointerPress: () => new BookmarkDialog(),
					},
					{
						textContent: 'Add a category',
						onPointerPress: () => this.addCategory(),
					},
					{
						textContent: 'Edit in batch',
						onPointerPress: () => this.enterBatchEdit(),
					},
				],
			},
		]);

		this.contextMenu.open({ x: event.clientX, y: event.clientY });
	}

	addCategory() {
		new CategoryDialog({ layers: this.layers });
	}

	enterBatchEdit() {
		if (this.batchEdit) return;

		this.batchEdit = true;
		this.batchDirty = false;
		this.batch = this._buildBatchState();
		this._batchContainers = {};
		this._brushesUsed = new Set();

		this.batchBar.elem.style.display = 'flex';
		this.batchBar.options.mode = 'delete';
		this.batchBar.options.markedCount = 0;
		// Rebuilt on entry so colors saved from the forms (or a prior commit) since the last entry
		// appear as brush swatches without waiting for a page reload.
		this.batchBar.refreshSwatches();

		this.renderContent();
	}

	get batchMode() {
		return this.batchBar.options.mode;
	}

	get brushColor() {
		return this.batchBar.options.brushColor;
	}

	setBatchMode(mode) {
		if (!this.batchEdit) return;

		this.batchBar.options.mode = mode;

		// Each category's button marks it or paints it, as the mode says
		for (const container of Object.values(this._batchContainers || {})) container.options.batchMode = mode;
	}

	setBrushColor(color) {
		if (!this.batchEdit) return;

		this.batchBar.options.brushColor = color;

		this.setBatchMode('paint');
	}

	async cancelBatchEdit() {
		if (this._batchCancelling) return;

		if (this.batchDirty) {
			this._batchCancelling = true;

			try {
				if (!(await confirmDiscardBatch())) return;
			} finally {
				this._batchCancelling = false;
			}
		}

		this._exitBatchEdit();
	}

	_exitBatchEdit() {
		this.batchEdit = false;
		this.batchDirty = false;
		this.batch = null;
		this._batchContainers = null;
		this._brushesUsed = null;

		this.batchBar.elem.style.display = 'none';

		this.renderContent();
	}

	_rememberBrushColors() {
		for (const color of this._brushesUsed ?? []) saveRecentColor(color);
	}

	// `stored` snapshots each record's server-side category/order/color; the commit diffs the batch
	// against it (see batchFieldsChanged) so it can send only what actually changed.
	_buildBatchState() {
		const batch = { bookmarks: {}, categories: {}, stored: { bookmarks: {}, categories: {} } };

		sortedIds(this.categories.body).forEach((id, index) => {
			const category = this.categories.body[id];

			batch.categories[id] = { ...category, id, order: index, deleted: false };
			batch.stored.categories[id] = { order: category.order, color: category.color || '' };
		});

		const counters = {};

		for (const id of sortedIds(this.bookmarks.body)) {
			const bookmark = this.bookmarks.body[id];
			const categoryKey = this.categories.body[bookmark.category] ? bookmark.category : '';
			const order = (counters[categoryKey] = (counters[categoryKey] ?? -1) + 1);

			batch.bookmarks[id] = { ...bookmark, id, category: categoryKey, order, deleted: false };
			batch.stored.bookmarks[id] = {
				category: bookmark.category || '',
				order: bookmark.order,
				color: bookmark.color || '',
			};
		}

		return batch;
	}

	getBatchCategoryOrder() {
		return Object.values(this.batch.categories)
			.sort((a, b) => a.order - b.order)
			.map(category => category.id);
	}

	getBatchCategoryBookmarks(categoryId) {
		return Object.values(this.batch.bookmarks)
			.filter(bookmark => (bookmark.category || '') === (categoryId || ''))
			.sort((a, b) => a.order - b.order);
	}

	tapBookmark(id) {
		if (this.batchMode === 'paint') this.paintBookmark(id);
		else this.toggleBookmarkMark(id);
	}

	tapCategory(id) {
		if (this.batchMode === 'paint') this.paintCategory(id);
		else this.toggleCategoryMark(id);
	}

	_resolveBrushColor() {
		return this.brushColor === 'random' ? randomColor().toHslString() : this.brushColor;
	}

	paintBookmark(id) {
		const bookmark = this.batch.bookmarks[id];

		if (!bookmark) return;

		const color = this._resolveBrushColor();

		if ((bookmark.color || '') === color) return;

		bookmark.color = color;
		this.batchDirty = true;
		this._brushesUsed.add(this.brushColor);

		this._refreshBatchContainerBookmarks(bookmark.category || '');
	}

	paintCategory(id) {
		const category = this.batch.categories[id];

		if (!category) return;

		const color = this._resolveBrushColor();

		if ((category.color || '') === color) return;

		category.color = color;
		this.batchDirty = true;
		this._brushesUsed.add(this.brushColor);

		const container = this._batchContainers[id];

		if (!container) return;

		container.options.accent = category.color || undefined;

		this._refreshBatchContainerBookmarks(id);
	}

	toggleBookmarkMark(id) {
		const marked = (this.batch.bookmarks[id].deleted = !this.batch.bookmarks[id].deleted);
		this.batchDirty = true;

		this._refreshMarkedCount();

		this._batchContainers[this.batch.bookmarks[id].category || '']?.markBookmark(id, marked);
	}

	toggleCategoryMark(id) {
		const marked = (this.batch.categories[id].deleted = !this.batch.categories[id].deleted);
		this.batchDirty = true;

		this._refreshMarkedCount();

		const container = this._batchContainers[id];
		if (container) container.options.categoryMarkedForDeletion = marked;
	}

	_refreshMarkedCount() {
		const markedBookmarks = Object.values(this.batch.bookmarks).filter(bookmark => bookmark.deleted).length;
		const markedCategories = Object.values(this.batch.categories).filter(category => category.deleted).length;

		this.batchBar.options.markedCount = markedBookmarks + markedCategories;
	}

	moveBookmark(bookmarkId, targetCategoryId, beforeBookmarkId) {
		const bookmark = this.batch.bookmarks[bookmarkId];

		if (!bookmark) return;

		const sourceCategoryKey = bookmark.category || '';
		const targetCategoryKey = targetCategoryId || '';

		bookmark.category = targetCategoryKey;

		const siblings = this.getBatchCategoryBookmarks(targetCategoryId).filter(sibling => sibling.id !== bookmarkId);
		const insertIndex = beforeBookmarkId ? siblings.findIndex(sibling => sibling.id === beforeBookmarkId) : -1;

		siblings.splice(insertIndex === -1 ? siblings.length : insertIndex, 0, bookmark);
		siblings.forEach((sibling, index) => {
			this.batch.bookmarks[sibling.id].order = index;
		});

		this.batchDirty = true;

		this._refreshBatchContainerBookmarks(targetCategoryKey);
		if (sourceCategoryKey !== targetCategoryKey) this._refreshBatchContainerBookmarks(sourceCategoryKey);
	}

	_refreshBatchContainerBookmarks(categoryKey) {
		const container = this._batchContainers[categoryKey];
		if (container) container.options.bookmarks = this._batchBookmarksFor(categoryKey);
	}

	_batchBookmarksFor(categoryId) {
		const category = categoryId ? this.batch.categories[categoryId] : null;

		return this.getBatchCategoryBookmarks(categoryId).map(bookmark => ({
			...bookmark,
			markedForDeletion: bookmark.deleted,
			color: bookmark.color || category?.color || '',
		}));
	}

	moveCategory(categoryId, beforeCategoryId) {
		const order = this.getBatchCategoryOrder().filter(id => id !== categoryId);
		const insertIndex = beforeCategoryId ? order.indexOf(beforeCategoryId) : -1;

		order.splice(insertIndex === -1 ? order.length : insertIndex, 0, categoryId);
		order.forEach((id, index) => {
			this.batch.categories[id].order = index;
		});

		this.batchDirty = true;

		const container = this._batchContainers[categoryId];
		const beforeContainer = beforeCategoryId ? this._batchContainers[beforeCategoryId] : null;

		if (beforeContainer) this.content.elem.insertBefore(container.elem, beforeContainer.elem);
		else this.content.elem.append(container.elem);
	}

	_renderBatchContent() {
		this.content.empty();
		this._batchContainers = {};

		for (const categoryId of [undefined, ...this.getBatchCategoryOrder()]) {
			const category = categoryId ? this.batch.categories[categoryId] : { name: 'Bookmarks' };
			const categoryKey = categoryId || '';

			this._batchContainers[categoryKey] = new BookmarksContainer({
				appendTo: this.content,
				label: category.name,
				categoryId: categoryKey,
				batchEdit: true,
				categoryMarkedForDeletion: categoryId ? !!category.deleted : false,
				batchMode: this.batchMode,
				bookmarks: this._batchBookmarksFor(categoryId),
				onTapBookmark: id => this.tapBookmark(id),
				onTapCategory: id => this.tapCategory(id),
				accent: category.color || undefined,
			});
		}
	}

	async commitBatchEdit() {
		if (this._batchCommitting) return;

		if (!this.batchDirty) {
			this._exitBatchEdit();

			return;
		}

		this._batchCommitting = true;

		try {
			const bookmarks = Object.values(this.batch.bookmarks);
			const categories = Object.values(this.batch.categories);

			const deletedCategoryIds = new Set(categories.filter(category => category.deleted).map(category => category.id));
			const doomedBookmarks = bookmarks.filter(
				bookmark => bookmark.deleted || deletedCategoryIds.has(bookmark.category),
			);
			const doomedBookmarkIds = new Set(doomedBookmarks.map(bookmark => bookmark.id));

			const survivingBookmarks = bookmarks.filter(bookmark => !doomedBookmarkIds.has(bookmark.id));
			const survivingCategories = categories.filter(category => !deletedCategoryIds.has(category.id));
			const doomedCategories = categories.filter(category => deletedCategoryIds.has(category.id));

			// The commit diffs against `stored`, a snapshot taken at batch entry, with no concurrency
			// check. Two limitations follow, accepted here for a single-user LAN app:
			//   - a second tab or device that edits a touched record mid-batch is silently overwritten
			//     (last write wins) — nothing refetches and compares before writing;
			//   - a category delete cascades server-side over every bookmark in the category at delete
			//     time, so a bookmark added to a doomed category after entry is destroyed and cannot be
			//     restored by Undo.
			const { stored } = this.batch;

			const changedBookmarks = survivingBookmarks.filter(bookmark =>
				batchFieldsChanged(bookmark, stored.bookmarks[bookmark.id]),
			);
			const changedCategories = survivingCategories.filter(category =>
				batchFieldsChanged(category, stored.categories[category.id]),
			);

			this.batchBar.options.saving = true;

			// Each write's default `invalidates` would wake the bookmarks and categories
			// subscriptions, costing two extra round trips per record. Suppressed here and
			// replaced by a single refetch of each once every write has landed.
			const written = await Promise.all([
				...changedBookmarks.map(bookmark =>
					updateBookmark(bookmark.id, {
						body: { category: bookmark.category, order: bookmark.order, color: bookmark.color || '' },
						invalidates: [],
					}),
				),
				...changedCategories.map(category =>
					updateCategory(category.id, {
						body: { order: category.order, color: category.color || '' },
						invalidates: [],
					}),
				),
			]);

			// A refused write resolves rather than throws, so it's read here to land in the catch
			const refused = written.map(failureReason).find(Boolean);

			if (refused) throw new Error(refused);

			this._rememberBrushColors();

			if (doomedBookmarks.length > 0 || doomedCategories.length > 0) {
				await deleteWithUndo({ bookmarks: doomedBookmarks, categories: doomedCategories });
			} else if (changedBookmarks.length > 0 || changedCategories.length > 0) {
				// Invalidated first: a refetch that arrived through mutation invalidation carries a
				// cache-reading refetch, which would hand back the pre-commit ordering on a warm entry.
				this.bookmarks.invalidateCache();
				this.categories.invalidateCache();

				await Promise.all([this.bookmarks.refetch(), this.categories.refetch()]);
			}
		} catch (error) {
			// eslint-disable-next-line no-console
			console.error(error);

			// batch.stored is deliberately not rebuilt here: a retry must re-diff the pre-commit
			// snapshot so writes that already landed stay idempotent.
			this.bookmarks.invalidateCache();
			this.categories.invalidateCache();
			await Promise.allSettled([this.bookmarks.refetch(), this.categories.refetch()]);

			new Notify({
				intent: 'danger',
				content: `Some batch changes could not be saved: ${error.message}. Press Done to retry, or refresh to see what was applied.`,
			});

			return;
		} finally {
			this.batchBar.options.saving = false;
			this._batchCommitting = false;
		}

		this._exitBatchEdit();
	}

	_setupBatchGuards() {
		// Bails during an in-flight commit or an open discard confirm: preventDefault here would
		// otherwise swallow the confirm dialog's own native Escape-to-dismiss.
		const onKeyDown = event => {
			if (!this.batchEdit || this._batchCommitting || this._batchCancelling || event.key !== 'Escape') return;

			event.preventDefault();
			this.cancelBatchEdit();
		};

		document.addEventListener('keydown', onKeyDown);
		this.addCleanup('batchKeys', () => document.removeEventListener('keydown', onKeyDown));

		const onBeforeUnload = event => {
			if (!this.batchDirty) return;

			// returnValue is what Safari and older Chrome read to raise the prompt; preventDefault
			// alone is silently ignored there.
			event.preventDefault();
			event.returnValue = '';
		};

		window.addEventListener('beforeunload', onBeforeUnload);
		this.addCleanup('batchUnloadGuard', () => window.removeEventListener('beforeunload', onBeforeUnload));
	}

	_setupBatchDnd() {
		const content = this.content.elem;

		const onDragStart = event => {
			if (!this.batchEdit) return;

			const bookmarkElem = event.target.closest?.('[data-bookmark-id]');
			const categoryElem = !bookmarkElem && event.target.closest?.('[data-category-id]');

			if (bookmarkElem) this._dragging = { type: 'bookmark', id: bookmarkElem.dataset.bookmarkId };
			else if (categoryElem?.dataset.categoryId) {
				this._dragging = { type: 'category', id: categoryElem.dataset.categoryId };
			} else {
				event.preventDefault();

				return;
			}

			event.dataTransfer.effectAllowed = 'move';
		};

		const onDragOver = event => {
			if (!this._dragging) return;

			event.preventDefault();

			const hovered = this._dragging.type === 'bookmark' ? event.target.closest?.('[data-category-id]') : null;

			if (this._dragOverElem && this._dragOverElem !== hovered) this._dragOverElem.classList.remove('dragOverCategory');
			if (hovered) hovered.classList.add('dragOverCategory');

			this._dragOverElem = hovered || null;
		};

		const onDrop = event => {
			if (!this._dragging) return;

			event.preventDefault();

			this._dragOverElem?.classList.remove('dragOverCategory');
			this._dragOverElem = null;

			if (this._dragging.type === 'bookmark') this._handleBookmarkDrop(event, this._dragging.id);
			else this._handleCategoryDrop(event, this._dragging.id);

			this._dragging = null;
		};

		const onDragEnd = () => {
			this._dragOverElem?.classList.remove('dragOverCategory');
			this._dragOverElem = null;
			this._dragging = null;
		};

		content.addEventListener('dragstart', onDragStart);
		content.addEventListener('dragover', onDragOver);
		content.addEventListener('drop', onDrop);
		content.addEventListener('dragend', onDragEnd);

		this.addCleanup('batchDnd', () => {
			content.removeEventListener('dragstart', onDragStart);
			content.removeEventListener('dragover', onDragOver);
			content.removeEventListener('drop', onDrop);
			content.removeEventListener('dragend', onDragEnd);
		});
	}

	_handleBookmarkDrop(event, bookmarkId) {
		const targetContainer = event.target.closest?.('[data-category-id]');

		if (!targetContainer) return;

		const targetCategoryId = targetContainer.dataset.categoryId;
		const siblingLinks = [...targetContainer.querySelectorAll('[data-bookmark-id]')].filter(
			elem => elem.dataset.bookmarkId !== bookmarkId,
		);

		let beforeBookmarkId = null;

		for (const link of siblingLinks) {
			const rect = link.getBoundingClientRect();

			if (event.clientY < rect.bottom && event.clientX < rect.left + rect.width / 2) {
				beforeBookmarkId = link.dataset.bookmarkId;

				break;
			}
		}

		this.moveBookmark(bookmarkId, targetCategoryId, beforeBookmarkId);
	}

	_handleCategoryDrop(event, categoryId) {
		const containers = [...this.content.elem.children].filter(
			elem => elem.dataset.categoryId && elem.dataset.categoryId !== categoryId,
		);

		let beforeCategoryId = null;

		for (const container of containers) {
			const rect = container.getBoundingClientRect();

			if (event.clientY < rect.top + rect.height / 2) {
				beforeCategoryId = container.dataset.categoryId;

				break;
			}
		}

		this.moveCategory(categoryId, beforeCategoryId);
	}
}
