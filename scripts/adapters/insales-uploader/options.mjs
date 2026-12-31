import { resolveUploaderSettings } from '../../../config/uploader.mjs';

/**
 * Собрать объект настроек для конструктора insales-uploader.
 * Порядок приоритета (от низшего к высшему):
 *   общие настройки config/uploader.mjs -> настройки темы из реестра -> runtime-переопределения.
 *
 * @param {object} params
 * @param {{ id: string, token: string, url: string, http: boolean }} params.store
 * @param {{ insalesId: string, path: string, uploader?: object }} params.theme
 * @param {{ theme?: object, util?: object }} [params.overrides]
 * @returns {object} options для `new Uploader(options)`
 */
export function buildUploaderOptions({ store, theme, overrides = {} }) {
	const themeUploader = theme.uploader || {};

	const settings = resolveUploaderSettings({
		theme: { ...(themeUploader.theme || {}), ...(overrides.theme || {}) },
		util: { ...(themeUploader.util || {}), ...(overrides.util || {}) },
	});

	return {
		account: {
			id: store.id,
			token: store.token,
			url: store.url,
			// http определяет протокол: https:// (по умолчанию) или http://
			http: store.http,
		},
		theme: {
			// ID темы именно в InSales — защита от загрузки не в ту тему.
			id: String(theme.insalesId),
			// Абсолютный путь к директории выбранной темы.
			root: theme.path,
			...settings.theme,
		},
		util: settings.util,
	};
}
