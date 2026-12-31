/**
 * Общие настройки insales-uploader, применяемые ко всем темам.
 * Значения смешиваются с дефолтами пакета в адаптере, поэтому здесь
 * достаточно указать только то, что нужно переопределить.
 */
export const commonUploaderSettings = {
	theme: {
		// Автоматическая резервная копия темы перед скачиванием/перезаписью отключена.
		// Копия создается только отдельной командой: npm run uploader -- backup <theme>.
		backup: false,

		// Автоматически поддерживать директорию assets/ как копию media/.
		assetsSync: true,

		// Не перезаписывать локальные файлы с тем же содержимым (сохранять mtime).
		// skipUnchanged: true,

		// Дополнительные маски для исключения из наблюдения.
		// excludeFiles: [],

		// 	Адрес cdn с медиа файлами. Переключить на https://assets3.insales.ru в случае недоступности https://assets.insales.ru
		assetsDomain: 'https://assets.insales.ru',
	},
	// Настройки модуля для отслеживания изменений в файлах (https://github.com/paulmillr/chokidar)
    chokidarOptions: {
        ignored: /[\/\\]\./,
        ignoreInitial: true,
        followSymlinks: true,
        usePolling: false,
        interval: 200,
        delay: 0,
        binaryInterval: 300,
        alwaysStat: true,
        depth: 99,
        awaitWriteFinish: {
            stabilityThreshold: 100,
            pollInterval: 100
        },
        ignorePermissionErrors: true
    },
	util: {
		// Не открывать браузер автоматически при watch/dev.
		openBrowser: false,
	},
};

/**
 * Смешать общие настройки uploader с индивидуальными настройками темы
 * из реестра (поле `uploader`).
 * @param {object} [themeUploaderConfig] секция `uploader` записи темы
 */
export function resolveUploaderSettings(themeUploaderConfig = {}) {
	return {
		theme: { ...commonUploaderSettings.theme, ...(themeUploaderConfig.theme || {}) },
		util: { ...commonUploaderSettings.util, ...(themeUploaderConfig.util || {}) },
		chokidarOptions: commonUploaderSettings.chokidarOptions
	};
}
