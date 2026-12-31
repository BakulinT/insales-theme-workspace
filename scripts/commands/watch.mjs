import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme, validateThemeStructure } from '../core/theme-resolver.mjs';

import { getStoreConfig, describeStore } from '../../config/store.mjs';

import { createUploader, stopWatch } from '../adapters/insales-uploader/index.mjs';

import { logger } from '../utils/logger.mjs';

export const command = {
	name: 'watch',
	aliases: ['w'],
	summary: 'Наблюдать за изменениями темы и загружать их в InSales',
	usage: 'watch <theme>',

	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- watch <theme>');
			return 1;
		}

		const registry = loadRegistry();
		const theme = resolveTheme(ref, registry);
		const issues = validateThemeStructure(theme);

		if (issues.length > 0) {
			logger.error('Структура локальной темы неполная:');
			for (const issue of issues) logger.error(`  - ${issue}`);
			return 1;
		}

		const store = getStoreConfig({ required: true });
		const { uploader } = createUploader({ store, theme });

		let stopping = false;
		const shutdown = async () => {
			if (stopping) return;

			stopping = true;
			logger.blank();
			logger.step('Остановка наблюдения...');

			if (buildWatcher) await buildWatcher.stop().catch(() => { });
			await stopWatch(uploader).catch(() => { });

			process.exit(0);
		};
		process.on('SIGINT', shutdown);
		process.on('SIGTERM', shutdown);

		logger.title('Наблюдение за изменениями');
		logger.info(`  Тема:    ${theme.name} (${theme.insalesId})`);
		logger.info(`  Магазин: ${describeStore(store)}`);


		await uploader.stream();
		return 0;
	},
};
