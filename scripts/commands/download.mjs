import { mkdirSync } from 'node:fs';

import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme, themeDirExists } from '../core/theme-resolver.mjs';

import { getStoreConfig, describeStore } from '../../config/store.mjs';

import { downloadTheme } from '../adapters/insales-uploader/index.mjs';

import { logger } from '../utils/logger.mjs';
import { confirm } from '../utils/prompt.mjs';

export const command = {
	name: 'download',
	aliases: ['d'],
	summary: 'Скачать тему из InSales в локальную директорию',
	usage: 'download <theme> [--yes]',

	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- download <theme>');
			logger.dim('Например: npm run insales -- download theme-1');
			return 1;
		}

		const registry = loadRegistry();
		const theme = resolveTheme(ref, registry);
		const store = getStoreConfig({ required: true });

		logger.title('Скачивание темы из InSales');
		logger.info(`  Тема:       ${theme.name} (${theme.id})`);
		logger.info(`  InSales ID: ${theme.insalesId}`);
		logger.info(`  Магазин:    ${describeStore(store)}`);
		logger.info(`  В:          ${theme.relPath}`);

		if (themeDirExists(theme) && !ctx.flags.yes) {
			logger.warn('Локальная тема уже существует и будет обновлена.');
			const ok = await confirm('Продолжить скачивание?');
			if (!ok) {
				logger.info('Отменено.');
				return 0;
			}
		}
		else if (!themeDirExists(theme)) {
			mkdirSync(theme.path, { recursive: true });
		}

		logger.step('Загрузка файлов темы...\n');
		await downloadTheme({ store, theme });
		
		logger.success(`\nТема скачана: ${theme.relPath}`);
		return 0;
	},
};
