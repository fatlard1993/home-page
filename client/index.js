import { Page } from '@vanilla-bean/components';

import context from './context';
import router from './router';

import '@vanilla-bean/components/app/reloadOnBuild';

// Keys typed before the search field is there are index.html's to keep; after, "/" brings it back from anywhere but a
// field, whose keys (a URL's slashes) are its own
const isTypingInField = target =>
	target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);

document.addEventListener('keypress', event => {
	if (!context.searchElem || event.key !== '/' || isTypingInField(event.target)) return;

	event.preventDefault();
	context.searchElem.focus();
});

new Page({ appendTo: document.body, append: router });
