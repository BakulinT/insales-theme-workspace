/**
 * Настройки сборки по умолчанию.
 * Любое значение можно переопределить в секции `build` записи темы
 * в config/themes.json.
 */
export const buildDefaults = {
	// Сборка выключена по умолчанию — режим Minimal работает без папки src в теме.
	enabled: false,
	// Минифицировать результат (для команды build; в dev минификация выключена).
	minify: true,
	// Добавлять sourcemap в собранные файлы.
	sourcemap: false,

	// JavaScript через esbuild
	js: {
		srcDir: 'js', // относительно themes/<id>/src/
		out: 'media', // относительно директории темы
		format: 'iife',
		target: 'es2018',
	},

	// SCSS через sass + postcss/autoprefixer
	scss: {
		srcDir: 'scss',
		out: 'media',
	},

	// Общие компоненты (относительно themes/)
	shared: {
		// Директория общих JS-модулей (доступна темам через @shared/...).
		js: 'shared/js',
		// Директория общих SCSS-партиалов (доступна через loadPaths: @use '...').
		scss: 'shared/scss',
		// Агрегирующий файл внутри shared/js: из него собирается единый shared.js
		// в media/ каждой темы. Имя файла определяет имя результата.
		entry: 'shared.js',
	},

	// Псевдонимы модулей для esbuild (ключ -> путь относительно themes/)
	alias: {
		'@shared': 'shared/js',
	},

	// Синхронизация результата с InSales во время `build`/`minify`.
	upload: {
		// Запускать insales-uploader перед сборкой (изменения сразу уезжают на сервер).
		enabled: true,
		// Пауза между порциями записанных файлов, чтобы watcher uploader успевал
		// отправлять их на сервер. Пауза делается после каждых `delayEvery` файлов.
		delayEvery: 5,
		// Длительность паузы в миллисекундах (изменяется через конфиг темы).
		delayMs: 1500,
	},

	// Дополнительная оптимизация собранных файлов (поверх минификации).
	// Включается секцией `build.optimize` записи темы в config/themes.json.
	optimize: {
		// CSS через clean-css.
		css: {
			enabled: false,
			// Параметры clean-css как есть (например, { "level": 2 }).
			options: {},
		},
		// JS через terser.
		js: {
			enabled: false,
			// Параметры terser как есть (например, { "mangle": { "toplevel": true } }).
			options: {},
		},
	},
};

/**
 * Получить итоговую конфигурацию сборки темы (дефолты + переопределения).
 * @param {object} themeEntry запись темы из реестра
 * @param {{ minify?: boolean }} [runtime] runtime-переопределения (например, dev)
 */
export function resolveBuildConfig(themeEntry = {}, runtime = {}) {
	const build = themeEntry.build || {};
	const optimize = build.optimize || {};
	return {
		enabled: build.enabled === true,
		minify: runtime.minify ?? build.minify ?? buildDefaults.minify,
		sourcemap: build.sourcemap ?? buildDefaults.sourcemap,
		js: { ...buildDefaults.js, ...(build.js || {}) },
		scss: { ...buildDefaults.scss, ...(build.scss || {}) },
		shared: { ...buildDefaults.shared, ...(build.shared || {}) },
		alias: { ...buildDefaults.alias, ...(build.alias || {}) },
		upload: { ...buildDefaults.upload, ...(build.upload || {}) },
		optimize: {
			css: {
				...buildDefaults.optimize.css,
				...(optimize.css || {}),
				options: { ...buildDefaults.optimize.css.options, ...(optimize.css?.options || {}) },
			},
			js: {
				...buildDefaults.optimize.js,
				...(optimize.js || {}),
				options: { ...buildDefaults.optimize.js.options, ...(optimize.js?.options || {}) },
			},
		},
	};
}
