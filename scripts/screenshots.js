// The docs' pictures, taken in Chrome from a throwaway home-page of made-up bookmarks. The client is built, and the
// database kept, in a temporary folder: ~/.homePage.json is never opened, and a home-page running from this checkout
// keeps the build it is serving. A shot that shows this computer's name, user or address fails instead of being saved.
//
//   bun run screenshots              every shot, into docs/
//   bun run screenshots home menu    only the shots named
import { mkdir, mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';

import { buildClient } from '@vanilla-bean/components/app';
import puppeteer from 'puppeteer-core';

import { HOUSEHOLD, RECIPES, SEEDS_ICON, collections, searchEngines } from './screenshotScene';

const ROOT = path.join(import.meta.dir, '..');
const DOCS = path.join(ROOT, 'docs');
const DESKTOP = { width: 1000, height: 640, deviceScaleFactor: 2 };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const CHROMES = [
	process.env.CHROME,
	'/usr/bin/google-chrome',
	'/usr/bin/chromium',
	'/usr/bin/chromium-browser',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

// What the server would go and ask a bookmark's site, answered here: the made-up sites aren't there to ask
const SITE_ANSWERS = {
	'/brand-color': { color: '#d9a520' },
	'/favicon-preview': {
		status: 'found',
		dataUri: `data:image/svg+xml;base64,${Buffer.from(SEEDS_ICON).toString('base64')}`,
	},
};

const folder = await mkdtemp(path.join(os.tmpdir(), 'home-page-screenshots-'));
const recipes = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json(RECIPES) });
const servers = [];

let browser;
let cleaning;

// Once: an interrupt closes the browser, and the shot that breaks gets here too
const cleanUp = () =>
	(cleaning ??= (async () => {
		await browser?.close();
		await Promise.all(servers.map(server => (server.kill(), server.exited)));
		await recipes.stop(true);
		await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	})());

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => cleanUp().finally(() => process.exit(1)));

const freePort = async () => {
	const probe = Bun.serve({ port: 0, fetch: () => new Response() });
	const { port } = probe;

	await probe.stop(true);

	return port;
};

const writeDatabase = async (name, { favicons = {}, ...data }) => {
	const file = path.join(folder, `${name}.json`);

	await Bun.write(file, JSON.stringify(data));
	for (const [id, icon] of Object.entries(favicons)) await Bun.write(path.join(folder, `${name}-favicons`, id), icon);

	return file;
};

/**
 * A home-page on a database in the temporary folder.
 * @param {string} database - The database's path
 * @returns {Promise<string>} Its address
 */
const startServer = async database => {
	const port = await freePort();
	const server = Bun.spawn(
		['bun', path.join(ROOT, 'server/index.js'), '--database', database, '--port', String(port)],
		{
			// The server reads its built client from client/build under where it runs
			cwd: folder,
			env: { ...process.env, NODE_ENV: 'production', HOME: folder },
			stdout: 'ignore',
			stderr: 'inherit',
		},
	);
	const url = `http://localhost:${port}`;

	servers.push(server);

	for (let tries = 0; tries < 50; tries++) {
		if (await fetch(url).catch(() => null)) return url;
		await Bun.sleep(100);
	}

	throw new Error("The server didn't start");
};

try {
	const { success } = await buildClient({
		entrypoints: [path.join(ROOT, 'client/index.html')],
		outdir: path.join(folder, 'client/build'),
	});

	if (!success) throw new Error("The client didn't build");

	await mkdir(DOCS, { recursive: true });
	await writeDatabase('household', collections([HOUSEHOLD]));

	const scene = { ...collections(), searchEngines: searchEngines(recipes.url.href) };
	const [plain, layered] = await Promise.all([
		writeDatabase('home', scene).then(startServer),
		writeDatabase('shared', { layers: ['household.json'], ...scene }).then(startServer),
	]);

	browser = await puppeteer.launch({
		executablePath: CHROMES.find(candidate => candidate && Bun.file(candidate).size),
		userDataDir: path.join(folder, 'chrome'),
		env: { ...process.env, TMPDIR: folder, TZ: 'UTC' },
		pipe: true,
		args: ['--lang=en-US'],
	});

	const addresses = Object.values(os.networkInterfaces())
		.flat()
		.filter(({ internal }) => !internal)
		.map(({ address }) => address);
	const secrets = [...addresses, os.hostname(), os.userInfo().username].map(
		secret => new RegExp(`(?<![\\w.])${secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.])`, 'i'),
	);

	const openPage = async (url, viewport = DESKTOP) => {
		const page = await (await browser.createBrowserContext()).newPage();

		page.setDefaultTimeout(10_000);
		await page.setViewport(viewport);
		// A new bookmark's form offers the link on the clipboard, which is this computer's own
		await page.evaluateOnNewDocument(() => {
			if (navigator.clipboard) navigator.clipboard.readText = async () => '';
		});
		await page.setRequestInterception(true);
		page.on('request', request => {
			const { origin, pathname } = new URL(request.url());
			const answer = SITE_ANSWERS[pathname];

			if (request.url().startsWith('http') && origin !== url) return request.abort();
			if (answer) return request.respond({ contentType: 'application/json', body: JSON.stringify(answer) });

			return request.continue();
		});
		page.on('pageerror', error => console.error(`A page failed: ${error.message}`));

		await page.goto(url, { waitUntil: 'networkidle0' });
		await page.waitForSelector('.links');
		await page.evaluate(() => document.fonts.ready);

		return page;
	};

	/** The last thing showing that matches `selector` and reads `name`, or that `name` labels; waits for it to be there */
	const find = async (page, selector, name) =>
		(
			await page.waitForFunction(
				(within, wantedName) =>
					[...document.querySelectorAll(within)].findLast(
						each =>
							each.checkVisibility() &&
							[each.textContent.trim(), each.ariaLabel, each.title].some(text => text === wantedName),
					),
				{},
				selector,
				name,
			)
		).asElement();

	const press = async (page, name, options) => {
		await (await find(page, 'button, a, [role="menuitem"]', name)).click(options);
		await Bun.sleep(300);
	};

	/** Waits for what is opening or fading to finish, so it is measured and pictured where it ends up */
	const settled = async page => {
		await Bun.sleep(300);
		await page.waitForFunction(() =>
			document
				.getAnimations()
				.every(({ effect, playState }) => playState !== 'running' || effect.getComputedTiming().endTime === Infinity),
		);
	};

	/** The page's picture, once nothing of this computer is in it and nothing is still moving */
	const picture = async (page, options) => {
		await settled(page);

		const shown = await page.evaluate(() =>
			[
				document.documentElement.outerHTML,
				...[...document.querySelectorAll('input, textarea, select')].map(field => field.value),
			].join('\n'),
		);
		const secret = secrets.find(each => each.test(shown));

		if (secret) throw new Error(`The page shows something of this computer's own: ${secret}`);

		return page.screenshot(options);
	};

	/** The page from its top to the end of what's on it */
	const upTo = async (page, selector) => {
		await settled(page);

		const bottom = await page.$$eval(selector, found => found.at(-1).getBoundingClientRect().bottom);

		return picture(page, { clip: { x: 0, y: 0, width: page.viewport().width, height: Math.ceil(bottom) + 12 } });
	};

	const dialogShot = async page => {
		const box = await (await page.waitForSelector('dialog[open]')).boundingBox();

		return picture(page, { clip: box });
	};

	const fill = async (page, label, value) => {
		const labeled = await find(page, 'dialog[open] label', label);
		const field = await labeled.evaluateHandle(each => each.control ?? each.parentElement.querySelector('input'));

		await field.click({ count: 3 });
		await field.type(value);
	};

	const openMenu = (page, bookmark) => press(page, bookmark, { button: 'right' });

	const shots = {
		home: async () => upTo(await openPage(plain), '[data-category-id]'),

		search: async () => {
			const page = await openPage(plain);

			await page.keyboard.type('bread');
			await find(page, 'a', 'Rye Bread');

			return upTo(page, '.engines');
		},

		phone: async () => upTo(await openPage(plain, PHONE), '[data-category-id]'),

		menu: async () => {
			const page = await openPage(plain);

			await openMenu(page, 'Bird Finder');

			return upTo(page, '[role="menuitem"]');
		},

		bookmark: async () => {
			const page = await openPage(plain, { ...DESKTOP, height: 1000 });

			await openMenu(page, 'Bird Finder');
			await press(page, 'Add a bookmark to Garden');
			await fill(page, 'Name', 'Seed Swap');
			await fill(page, 'Url', 'https://seed-swap.example');
			await page.locator('dialog[open] input[type="checkbox"]').click();
			await page.waitForSelector('dialog[open] img.visible');

			return dialogShot(page);
		},

		batch: async () => {
			const page = await openPage(plain, { ...DESKTOP, height: 760 });

			await openMenu(page, 'Bird Finder');
			await press(page, 'Edit in batch');
			await press(page, 'Compost Notes');
			await press(page, 'Mark Listening');
			await page.mouse.move(0, 0);

			return upTo(page, '[data-category-id]');
		},

		engine: async () => {
			const page = await openPage(plain, { ...DESKTOP, height: 1200 });

			await press(page, 'Add');
			await press(page, 'Add a search engine');
			await fill(page, 'Label', 'Plant Finder');
			await fill(page, 'URL', 'https://plants.example/api/search?q=:term');
			await fill(page, 'Results Path', 'data.plants');
			await fill(page, 'Name Property', 'common_name');
			await fill(page, 'Result URL', 'https://plants.example/plant/:id');

			return dialogShot(page);
		},

		shared: async () => {
			const page = await openPage(layered);
			const band = await page.$('[data-category-id="household"]');
			const { y, height } = await band.boundingBox();

			return picture(page, { clip: { x: 0, y: y - 3, width: DESKTOP.width, height: height + 6 } });
		},
	};

	const wanted = process.argv.slice(2);
	const unknown = wanted.filter(name => !shots[name]);

	if (unknown.length)
		throw new Error(`No shot called ${unknown.join(', ')}. The shots: ${Object.keys(shots).join(', ')}`);

	await Promise.all(
		(wanted.length ? wanted : Object.keys(shots)).map(async name => {
			await Bun.write(path.join(DOCS, `${name}.png`), await shots[name]());
			console.log(`docs/${name}.png`);
		}),
	);
} finally {
	await cleanUp();
}
