import { Button, ContextMenu, Input, Notify, Toolbar, debounce, failureReason } from '@vanilla-bean/components';

import { getSearchEngines } from '../api';
import context, { takeTypedEarly } from '../context';

import BookmarkDialog from './BookmarkDialog';
import CategoryDialog from './CategoryDialog';
import SearchEngineDialog from './SearchEngineDialog';
import { fixLink, menuMaxWidth } from './util';

export default class BookmarksToolbar extends Toolbar {
	static schema = {
		// The view's header: a top bar, then the Content below it
		variant: { default: 'bar' },
		// One line: the search field takes the room the buttons leave
		wrap: { default: false },
		// data: the search option collides with the this.search Input created in build()
		search: { data: true },
	};

	build() {
		this.contextMenu = new ContextMenu({ appendTo: this, maxWidth: menuMaxWidth });

		// Spaces around a term are typing, not searching: the engines would be asked for a blank term
		const handOn = value => this.options.search(value.trim());

		this.search = new Input({
			type: 'search',
			appendTo: this.elem,
			'aria-label': 'Search',
			styles: () => `
				width: auto;
				flex: 1;
			`,
			// Focus waits for the page: the view joins it only once the bookmarks have loaded, and focus on a field
			// that isn't there does nothing. Until then index.html keeps what's typed.
			onConnected: () => {
				const typed = takeTypedEarly();

				if (typed) this.search.options.value = typed;
				this.search.elem.focus();
				context.searchElem = this.search.elem;
				if (typed.trim()) handOn(typed);
			},
			// The handler receives the keyboard event itself; there is no wrapper carrying an `event` field
			onKeyDown: event => {
				if (event.key === 'Escape') {
					event.preventDefault();
					this.search.elem.blur();
				}
			},
			onKeyUp: debounce(({ key, value }) => {
				const term = value.trim();

				// Enter opens what was typed; with nothing typed, or only spaces, there is nothing to open
				if (key === 'Enter') return term && window.open(fixLink(term));

				this.options.search(term);
			}),
			onSearch: debounce(({ value }) => handOn(value)),
		});

		this.search.elem.addEventListener('contextmenu', async event => {
			event.preventDefault();
			event.stopPropagation();

			const engines = await getSearchEngines();
			const refused = failureReason(engines);

			if (refused) {
				new Notify({ intent: 'danger', content: `Could not load the search engines: ${refused}` });

				return;
			}

			this.contextMenu.options.items = Object.values(engines.body).map(engine => ({
				textContent: engine.label,
				onPointerPress: () => new SearchEngineDialog({ engine }),
			}));

			this.contextMenu.open({ x: event.clientX, y: event.clientY });
		});

		const addButton = new Button({
			appendTo: this.elem,
			icon: 'plus',
			title: 'Add',
			onPointerPress: event => {
				event.preventDefault();
				event.stopPropagation();

				this.contextMenu.options.items = [
					{
						textContent: 'Add a bookmark',
						onPointerPress: () => new BookmarkDialog(),
					},
					{
						textContent: 'Add a category',
						onPointerPress: () => new CategoryDialog(),
					},
					{
						textContent: 'Add a search engine',
						onPointerPress: () => new SearchEngineDialog(),
					},
				];

				this.contextMenu.open({ anchor: addButton });
			},
		});
	}
}
