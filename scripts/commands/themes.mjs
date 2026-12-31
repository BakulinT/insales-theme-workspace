import { loadRegistry, listThemeEntries } from '../core/config-loader.mjs';
import { resolveTheme, themeDirExists, validateThemeStructure } from '../core/theme-resolver.mjs';
import { getStoreConfig, describeStore } from '../../config/store.mjs';
import { listRemoteThemes } from '../adapters/insales-uploader/index.mjs';
import { logger } from '../utils/logger.mjs';
import { ROOT } from '../core/paths.mjs';

function statusLabel(theme) {
	if (!themeDirExists(theme)) return 'нет директории';

	const issues = validateThemeStructure(theme);

	if (issues.length > 0) return `структура неполная (${issues.length})`;
	return 'ok';
}

export const command = {
	name: 'themes',
	aliases: ['t', 'list', 'ls'],
	summary: 'Показать зарегистрированные темы и их состояние',
	usage: 'themes [--remote] [--json]',
	
	async run(ctx) {
		const registry = loadRegistry();
		const entries = listThemeEntries(registry);

		if (entries.length === 0) {
			logger.warn('Нет зарегистрированных тем. Добавьте тему в config/themes.json.');
			return 0;
		}

		const rows = entries.map(({ id }) => {
			const theme = resolveTheme(id, registry);
			const issues = themeDirExists(theme) ? validateThemeStructure(theme) : [];
			const build = theme.build?.enabled === true;
			return {
				id,
				name: theme.name,
				"insales-id": theme.insalesId,
				path: theme.relPath,
				build: build,
				minify: build && theme.build?.minify === true,
				"optimize-js": build && theme.build?.optimize?.js?.enabled === true,
				"optimize-css": build && theme.build?.optimize?.css?.enabled === true,

				status: statusLabel(theme),
				issues,
			};
		});

		if (ctx.flags.json) {
			logger.info(JSON.stringify(rows, null, 2));
		}
		else {
			logger.title('Зарегистрированные темы');
			for (const row of rows) {
				logger.info(`  '${row.id}' — ${row.name}`);
				logger.dim(
					`    - ID: ${row.insalesId} | путь: ${row.path} | сборка: ${row.build ? 'вкл' : 'выкл'} | ${row.status}`
				);
				for (const issue of row.issues) logger.dim(`    • ${issue}`);
			}
		}

		if (ctx.flags.remote) {
			const store = getStoreConfig({ required: true });

			logger.title(`Темы в InSales — ${describeStore(store)}`);

			await listRemoteThemes({ store, themeId: rows[0].insalesId, root: ROOT });
			// for (const theme of remote.list || []) {
			// 	logger.info(`  ${theme.id} — ${theme.title} [${theme.type}]${theme.currentTheme ? ' ' + theme.currentTheme : ''}`);
			// }
		}

		return 0;
	},
};
