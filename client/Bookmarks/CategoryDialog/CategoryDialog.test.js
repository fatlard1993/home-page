import { findByRole, queryByRole } from '@testing-library/dom';

import CategoryDialog from './CategoryDialog';

describe('CategoryDialog', () => {
	test('must provide a way to cancel the operation', async () => {
		const dialog = new CategoryDialog({ appendTo: container });

		await new Promise(resolve => setTimeout(resolve, 40));
		(await findByRole(container, 'button', { name: 'Cancel', hidden: true })).click();
		await new Promise(resolve => setTimeout(resolve, 20));

		expect(dialog.elem.isConnected).toBe(false);
	});

	test('must render new category form', async () => {
		const dialog = new CategoryDialog({ appendTo: container });

		expect(dialog.elem).toBeDefined();
		await findByRole(container, 'dialog');
	});

	test('must render edit category form', async () => {
		const category = {};
		const dialog = new CategoryDialog({ category, appendTo: container });

		expect(dialog.elem).toBeDefined();
		await findByRole(container, 'dialog');
	});

	test('a profile with shared layers can choose which file the category is kept in', async () => {
		const layers = [
			{ id: '', name: 'This profile' },
			{ id: '../shared/hobbies.json', name: 'hobbies' },
		];

		new CategoryDialog({
			category: { id: 'c', name: 'Lego', layer: '../shared/hobbies.json' },
			layers,
			appendTo: container,
		});

		const select = await findByRole(container, 'combobox', { name: 'Shared with', hidden: true });

		expect([...select.options].map(option => option.textContent)).toEqual(['Only this profile', 'hobbies']);
		expect(select.value).toBe('../shared/hobbies.json');
	});

	test('a profile with no shared layers is not asked', async () => {
		new CategoryDialog({ layers: [{ id: '', name: 'This profile' }], appendTo: container });

		await findByRole(container, 'dialog', { hidden: true });
		expect(queryByRole(container, 'combobox', { name: 'Shared with', hidden: true })).toBeNull();
	});

	test('must require a Name', async () => {
		const dialog = new CategoryDialog({ appendTo: container });

		expect(await dialog.save()).toBe(false);
		expect(dialog.elem.isConnected).toBe(true);
	});

	// mock.module is process-wide, so the real api goes back once this test is done with it
	test("a refused save stays open with the server's reason", async () => {
		const real = { ...(await import('../../api')) };

		mock.module('../../api', () => ({
			...real,
			createCategory: async () => ({ status: 'error', body: { error: 'That name is taken' } }),
		}));

		try {
			const dialog = new CategoryDialog({ category: { name: 'Dev' }, appendTo: container });

			await findByRole(container, 'dialog');

			expect(await dialog.save()).toBe(false);
			expect(dialog.elem.isConnected).toBe(true);
			expect(dialog.failure.elem.textContent).toBe('That name is taken');
		} finally {
			mock.module('../../api', () => real);
		}
	});
});
