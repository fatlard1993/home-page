import { ColorPicker, FormDialog, Select } from '@vanilla-bean/components';

import { createCategory, updateCategory } from '../../api';
import { getRecentColors, required, saveRecentColor } from '../util';

import DeleteCategoryDialog from '../DeleteCategoryDialog';

export default class CategoryDialog extends FormDialog {
	static schema = {
		category: {},
		layers: {},
	};

	static prepareOptions(options) {
		const { category, layers = [] } = options;
		const isEdit = !!category?.id;
		const data = { name: '', color: '', layer: '', ...category };

		return {
			header: `${isEdit ? 'Edit' : 'Create'} Category${isEdit ? ` | ${category.name}` : ''}`,
			data,
			inputs: [
				{ key: 'name', validate: required },
				{
					key: 'color',
					label: 'Default Color',
					InputComponent: ColorPicker,
					swatches: ['random', ...getRecentColors()],
					collapsed: !data.color,
				},
				// Which file it and its bookmarks are kept in: this profile's, or a shared one other profiles list too
				...(layers.length > 1
					? [
							{
								key: 'layer',
								label: 'Shared with',
								InputComponent: Select,
								options: layers.map(({ id, name }) => ({ label: id ? name : 'Only this profile', value: id })),
							},
						]
					: []),
			],
			onSave: body => {
				saveRecentColor(body.color);

				return isEdit ? updateCategory(category.id, { body }) : createCategory({ body });
			},
			// Deleting a category asks what becomes of its bookmarks, which is more than a yes or no
			...(isEdit && { onDelete: () => new DeleteCategoryDialog({ category }) }),
			...options,
		};
	}
}
