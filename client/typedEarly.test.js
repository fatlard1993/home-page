import { readFile } from 'node:fs/promises';

// index.html's first script, run as the page runs it: before anything else is there
const runTypedEarlyScript = async () => {
	const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');

	new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1])();
};

const press = (key, init = {}) => {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

	document.body.dispatchEvent(event);

	return event;
};

describe("index.html's early typing", () => {
	afterEach(() => window.takeTypedEarly?.());

	test('keeps characters and Backspace until asked, once', async () => {
		await runTypedEarlyScript();

		for (const key of ['a', 'b', 'x', 'Backspace', ' ', 'c']) expect(press(key).defaultPrevented).toBe(true);

		expect(window.takeTypedEarly()).toBe('ab c');
		expect(window.takeTypedEarly()).toBe('');
	});

	test('leaves shortcuts and named keys to the browser', async () => {
		await runTypedEarlyScript();

		expect(press('t', { ctrlKey: true }).defaultPrevented).toBe(false);
		expect(press('Tab').defaultPrevented).toBe(false);
		expect(press('F5').defaultPrevented).toBe(false);

		expect(window.takeTypedEarly()).toBe('');
	});

	test("once taken, keys are the page's own again", async () => {
		await runTypedEarlyScript();

		window.takeTypedEarly();

		expect(press('a').defaultPrevented).toBe(false);
	});
});
