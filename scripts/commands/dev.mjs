import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme, validateThemeStructure } from '../core/theme-resolver.mjs';

import { getStoreConfig, describeStore } from '../../config/store.mjs';
import { resolveBuildConfig } from '../../config/build/defaults.mjs';

import { createUploader, stopWatch } from '../adapters/insales-uploader/index.mjs';

import { startBuildWatch } from './build.mjs';
import { logger } from '../utils/logger.mjs';

export const command = {
	name: 'dev',
	aliases: [],
	summary: 'Режим разработки: сборка в watch + синхронизация с InSales',
	usage: 'dev <theme>',

	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- dev <theme>');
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
		const buildConfig = resolveBuildConfig({ build: theme.build }, {});

		logger.title(`dev: тема "${theme.name}"`);
		logger.info(`  InSales ID: ${theme.insalesId}`);
		logger.info(`  Магазин:    ${describeStore(store)}`);
		logger.info(`  Директория: ${theme.relPath}`);

		const { uploader } = createUploader({ store, theme });

		let stopping = false;
		const shutdown = async () => {
			if (stopping) return;

			stopping = true;
			logger.blank();
			logger.step('Остановка...');
			
			if (buildWatcher) await buildWatcher.stop().catch(() => { });
			await stopWatch(uploader).catch(() => { });
			process.exit(0);
		};
		
		process.on('SIGINT', shutdown);
		process.on('SIGTERM', shutdown);

		logger.dim('  Ctrl+C — остановить.\n');
		await uploader.stream();

		let buildWatcher = null;
		if (buildConfig.enabled) {
			logger.step('Сборка исходников (watch)...');
			buildWatcher = await startBuildWatch(
				theme,
				{ minify: false },
				{
					onChange: (kind, errors) => {
						if (errors && errors.length > 0) {
							logger.error(`Ошибка сборки ${kind.toUpperCase()} (см. вывод выше).`);
						} else {
							logger.success(`${kind.toUpperCase()} пересобран.`);
						}
					},
				}
			);
		}
		else {
			logger.warn(`Сборка выключена для темы "${theme.id}" — запускаю только синхронизацию.`);
		}

		return 0;
	},
};
