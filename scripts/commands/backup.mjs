import path from 'node:path';

import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme, themeDirExists } from '../core/theme-resolver.mjs';

import { getStoreConfig, describeStore } from '../../config/store.mjs';

import { backupTheme } from '../adapters/insales-uploader/index.mjs';

import { logger } from '../utils/logger.mjs';
import { ROOT } from '../core/paths.mjs';

export const command = {
	name: 'backup',
	summary: 'Создать резервную копию (ZIP) темы через insales uploader',
	usage: 'backup <theme>',

	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- backup <theme>');
			return 1;
		}

		const registry = loadRegistry();
		const theme = resolveTheme(ref, registry);

		if (!themeDirExists(theme)) {
			logger.error(`Директория темы не найдена: ${theme.relPath}`);
			logger.dim('Сначала скачайте тему: npm run insales -- download ' + theme.id);
			return 1;
		}

		const store = getStoreConfig({ required: true });

		logger.title('Резервная копия темы');
		logger.info(`  Тема:       ${theme.name} (${theme.id})`);
		logger.info(`  InSales ID: ${theme.insalesId}`);
		logger.info(`  Магазин:    ${describeStore(store)}`);
		logger.info(`  Из:         ${theme.relPath}`);

		logger.step('Создание архива...');
		const destination = await backupTheme({ store, theme });

		logger.success('Резервная копия создана.');
		if (destination) {
			const rel = path.relative(ROOT, destination);
			logger.dim(`  Файл: ${rel}`);
		}

		return 0;
	},
};
