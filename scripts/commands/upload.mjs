import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme, themeDirExists, validateThemeStructure } from '../core/theme-resolver.mjs';
import { getStoreConfig, describeStore } from '../../config/store.mjs';
import { uploadTheme, listRemoteThemes } from '../adapters/insales-uploader/index.mjs';
import { logger } from '../utils/logger.mjs';
import { confirm } from '../utils/prompt.mjs';
import { ROOT } from '../core/paths.mjs';

export const command = {
	name: 'upload',
	aliases: ['u'],
	summary: 'Загрузить локальную тему в InSales',
	usage: 'upload <theme> [--yes]',
	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- upload <theme>');
			return 1;
		}

		const registry = loadRegistry();
		const theme = resolveTheme(ref, registry);

		// Защита от загрузки неполной/неверной темы.
		if (!themeDirExists(theme)) {
			logger.error(`Директория темы не найдена: ${theme.relPath}`);
			logger.dim('Сначала скачайте тему: npm run insales -- download ' + theme.id);
			return 1;
		}
		const issues = validateThemeStructure(theme);
		if (issues.length > 0) {
			logger.error('Структура локальной темы неполная:');
			for (const issue of issues) logger.error(`  - ${issue}`);
			logger.dim('Скачайте тему полностью (download), чтобы создать отсутствующие директории.');
			return 1;
		}

		const store = getStoreConfig({ required: true });

		logger.title('Загрузка темы в InSales');
		logger.info(`  Тема:       ${theme.name} (${theme.id})`);
		logger.info(`  InSales ID: ${theme.insalesId}`);
		logger.info(`  Магазин:    ${describeStore(store)}`);
		logger.info(`  Из:         ${theme.relPath}`);

		// Предупреждение, если загружаем в опубликованную (основную) тему.
		try {
			const remote = await listRemoteThemes({ store, themeId: theme.insalesId, root: ROOT });
			const current = remote?.current;
			if (current?.title) logger.info(`  Цель:       "${current.title}" [${current.type}]`);
			if (current && (current['is-published'] === 'true' || current.is_published || current.type === 'Основная')) {
				logger.warn('Внимание: тема помечена как основная (опубликованная) — изменения увидят посетители магазина.');
			}
		} catch (error) {
			logger.debug(`Не удалось получить данные темы с сервера: ${error.message}`);
		}

		if (!ctx.flags.yes) {
			const ok = await confirm('Загрузить локальные файлы в эту тему? Файлы на сервере будут перезаписаны.');
			if (!ok) {
				logger.info('Отменено. Для загрузки без вопроса используйте --yes.');
				return 0;
			}
		}

		logger.step('Выгрузка файлов темы...');
		await uploadTheme({ store, theme });
		logger.success('Тема загружена.');
		return 0;
	},
};
