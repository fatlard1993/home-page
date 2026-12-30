#!/usr/bin/env bun

import os from 'os';
import path from 'path';

import { devConsole, handleExit, serve } from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';
import Argi from 'argi-cli';

import database from './database';
import router from './router';
import { seedEngines } from './utils/search';

const log = new Log({ tag: 'home-page' });

handleExit();

const { options } = new Argi({
	options: {
		database: {
			type: 'string',
			alias: 'd',
			defaultValue: path.join(os.homedir(), '.homePage.json'),
			description: 'Database json file to use',
		},
		port: {
			type: 'number',
			alias: 'p',
			defaultValue: 8033,
		},
	},
});

if (process.env.NODE_ENV === 'development') log('Options', options);

await database.init({ path: options.database });

await seedEngines();

await serve({ port: options.port, router });

devConsole();
