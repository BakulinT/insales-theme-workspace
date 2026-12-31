import path from 'node:path';

import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme, themeDirExists } from '../core/theme-resolver.mjs';
import { ROOT } from '../core/paths.mjs';

import { getStoreConfig, describeStore } from '../../config/store.mjs';
import { resolveBuildConfig } from '../../config/build/defaults.mjs';
import { resolveMinifyConfig, minifyFiles } from '../../config/build/minify.mjs';

import { watchTheme, stopWatch, flushUploads } from '../adapters/insales-uploader/index.mjs';

import { logger } from '../utils/logger.mjs';

function formatSize(bytes) {
	if (bytes < 1024) return `${bytes} Б`;
	return `${(bytes / 1024).toFixed(1)} КБ`;
}

export const command = {
	name: 'minify',
	aliases: ['m'],
	summary: 'Минифицировать готовые CSS/JS темы и выгрузить их в InSales',
	usage: 'minify <theme> [файлы...] [--dir assets] [--no-upload]',
	
	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- minify <theme> [файлы...]');
			return 1;
		}

		const registry = loadRegistry();
		const theme = resolveTheme(ref, registry);

		if (!themeDirExists(theme)) {
			logger.error(`Директория темы не найдена: ${theme.relPath}. Сначала выполните download.`);
			return 1;
		}

		const cliFiles = ctx.args.slice(1);
		const config = resolveMinifyConfig(theme, {
			dir: typeof ctx.flags.dir === 'string' ? ctx.flags.dir : undefined,
			files: cliFiles.length > 0 ? cliFiles : undefined,
		});

		if (config.files.length === 0) {
			logger.warn('Не указаны файлы для минификации.');
			logger.dim('Передайте их аргументами: npm run insales -- minify theme-1 js/app.js style/main.css');
			logger.dim('Или добавьте в config/themes.json:');
			logger.dim('  "minify": { "dir": "assets", "files": ["js/app.js", "style/main.css"] }');
			return 1;
		}

		// Настройки сессии uploader и оптимизации берутся из секции build темы.
		const buildConfig = resolveBuildConfig({ build: theme.build }, {});
		const uploadConfig = buildConfig.upload;
		// Флаг --no-upload (или --upload=false) отключает запуск uploader — только минификация.
		const uploadDisabled = ctx.flags.noUpload === true || ctx.flags.upload === false;
		const withUpload = !uploadDisabled && uploadConfig.enabled;

		logger.title(`Минификация темы "${theme.name}"`);

		let uploader = null;
		if (withUpload) {
			const store = getStoreConfig({ required: true });
			logger.info(`  Магазин:    ${describeStore(store)}`);
			logger.step('Запуск insales uploader...');
			uploader = await watchTheme({ store, theme });
			logger.success('Uploader следит за изменениями.');
		}

		// При работающем uploader пишем результат порциями с паузами, чтобы
		// watcher успевал отправлять файлы на сервер.
		const pace = uploader
			? { every: uploadConfig.delayEvery, delayMs: uploadConfig.delayMs }
			: null;

		const targetDir = path.join(theme.path, config.dir);
		logger.step(`Источник: ${path.relative(ROOT, targetDir) || config.dir}`);

		try {
			const { written, problems } = await minifyFiles({
				themePath: theme.path,
				dir: config.dir,
				files: config.files,
				suffix: config.suffix,
				pace,
				optimize: buildConfig.optimize,
			});

			for (const item of problems) logger.warn(`${item.file} — ${item.reason}`);

			if (written.length === 0) {
				logger.warn('Ни один файл не был минифицирован.');
				return 1;
			}

			logger.success(`Минифицировано файлов: ${written.length}`);
			for (const item of written) {
				const saved = item.before > 0 ? ` (−${(100 - (item.after / item.before) * 100).toFixed(0)}%)` : '';
				logger.dim(`  ${path.relative(ROOT, item.out)} (${formatSize(item.before)} → ${formatSize(item.after)}${saved})`);
			}

			if (uploader) await flushUploads(uploader);

			return problems.length > 0 ? 1 : 0;
		}
		finally {
			if (uploader) await stopWatch(uploader).catch(() => { });
		}
	},
};
