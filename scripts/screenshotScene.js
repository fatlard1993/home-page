// The made-up bookmarks in the docs' pictures: nobody's, on addresses that lead nowhere (.example is kept free for that)
import defaultEngines from '../server/utils/defaultEngines';

const svg = shapes =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#fff"/>${shapes}</svg>`;

export const SEEDS_ICON = svg(
	'<path d="M8 14V8" stroke="#3d7a2f" stroke-width="2"/><path d="M8 9C3 9 2 6 2 3c4 0 6 2 6 6zM8 8c0-3 2-5 6-5 0 3-2 5-6 5z" fill="#4c9a3b"/>',
);

const SUN_ICON = svg('<circle cx="8" cy="8" r="4.5" fill="#f2a51e"/>');
const LOAF_ICON = svg('<path d="M2 7a3 3 0 0 1 3-3h6a3 3 0 0 1 1 5v4H4V9a3 3 0 0 1-2-2z" fill="#b8702a"/>');
const NOTE_ICON = svg(
	'<path d="M6 12V3l6-1v8" fill="none" stroke="#73b" stroke-width="1.5"/><circle cx="4.7" cy="12" r="2" fill="#73b"/><circle cx="10.7" cy="10.3" r="2" fill="#73b"/>',
);

const GREEN = 'hsl(110, 45%, 38%)';
const ORANGE = 'hsl(24, 70%, 50%)';
const PURPLE = 'hsl(280, 50%, 48%)';
const GOLD = 'hsl(44, 75%, 50%)';
const TEAL = 'hsl(172, 50%, 36%)';
const RED = 'hsl(0, 60%, 48%)';

// Each category's bookmarks as [name, { color, icon }]; '' is the ones in no category
const BANDS = [
	['', '', [['Mail'], ['Calendar', { color: GOLD }], ['Weather', { icon: SUN_ICON }], ['Library']]],
	[
		'Garden',
		GREEN,
		[
			['Seed Catalog', { icon: SEEDS_ICON }],
			['Planting Dates'],
			['Bird Finder'],
			['Compost Notes', { color: 'hsl(30, 35%, 35%)' }],
			['Frost Map', { color: 'hsl(205, 60%, 48%)' }],
		],
	],
	[
		'Kitchen',
		ORANGE,
		[
			['Bread Journal', { icon: LOAF_ICON }],
			['Sourdough Timer'],
			['Unit Converter'],
			['Soup Club'],
			['Breadboard Plans', { color: RED }],
		],
	],
	['Listening', PURPLE, [['Shortwave Radio', { icon: NOTE_ICON }], ['Record Shelf'], ['Podcasts'], ['Sheet Music']]],
	['Workshop', GOLD, [['Joinery Guide'], ['Wood Species'], ['Paint Mixer'], ['Tool Library']]],
];

export const HOUSEHOLD = ['Household', TEAL, [['Chore Wheel'], ['Shopping List'], ['Bin Days'], ['Train Times']]];

const slug = name => name.toLowerCase().replace(/ /g, '-');

/**
 * A database's collections, and the favicon files that go beside it.
 * @param {Array} bands - Categories, each [name, color, bookmarks]
 * @returns {{ bookmarks: object, categories: object, favicons: object }} The records by id, and the icons by bookmark id
 */
export const collections = (bands = BANDS) => {
	const bookmarks = {};
	const categories = {};
	const favicons = {};

	for (const [index, [category, color, links]] of bands.entries()) {
		if (category) categories[slug(category)] = { id: slug(category), name: category, color, order: index };

		for (const [order, [name, { color: own = '', icon } = {}]] of links.entries()) {
			const id = slug(name);

			bookmarks[id] = {
				id,
				name,
				url: `https://${id}.example`,
				color: own,
				category: slug(category),
				order,
				favicon: icon ? 'image/svg+xml' : '',
			};

			if (icon) favicons[id] = icon;
		}
	}

	return { bookmarks, categories, favicons };
};

export const RECIPES = [
	['Milk Bread', 41],
	['Rye Bread', 67],
	['Bread Pudding', 58],
	['Tomato Soup', 90],
	['Soda Bread', 73],
].map(([name, cooks]) => ({ name, cooks, page: `https://recipes.example/${slug(name)}` }));

/**
 * The engines a new database starts with, after one of the reader's own: a recipe site's whole list, asked every time.
 * @param {string} url - Where the list is served
 * @returns {object} The engines by id
 */
export const searchEngines = url =>
	Object.fromEntries(
		[
			{
				label: 'Recipe Box',
				url,
				nameProperty: 'name',
				urlProperty: 'page',
				rankProperty: 'cooks',
				limit: 5,
				default: true,
			},
			...defaultEngines,
		].map((engine, index) => [`engine-${index}`, { id: `engine-${index}`, ...engine }]),
	);
