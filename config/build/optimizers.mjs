import CleanCSS from 'clean-css';
import { minify as terserMinify } from 'terser';

/**
 * Дополнительная оптимизация собранных файлов:
 *  - CSS — clean-css (переопределяется секцией `build.optimize.css`);
 *  - JS  — terser    (переопределяется секцией `build.optimize.js`).
 *
 * Оптимизация применяется поверх обычной минификации (esbuild/sass) и не меняет
 * имена файлов — только их содержимое.
 */

/** Настройки оптимизации по умолчанию. */
export const optimizerDefaults = {
	// CSS через clean-css
	css: {
		enabled: false,
		// Параметры передаются в `new CleanCSS(options)` как есть.
		// По умолчанию clean-css работает на уровне 1; `{ "level": 2 }` включает
		// более агрессивную перестройку и объединение правил.
		options: {},
	},
	// JS через terser
	js: {
		enabled: false,
		// Параметры передаются в `terser.minify(code, options)` как есть.
		// По умолчанию terser сжимает (compress) и переименовывает (mangle).
		options: {},
	},
};

/**
 * Оптимизировать CSS через clean-css.
 * @param {string} code
 * @param {object} [options] параметры clean-css
 * @returns {string} оптимизированный CSS
 */
export function optimizeCss(code, options = {}) {
	const result = new CleanCSS(options).minify(code);
	if (result.errors && result.errors.length > 0) {
		throw new Error(`clean-css: ${result.errors.join('; ')}`);
	}
	return result.styles;
}

/**
 * Оптимизировать JS через terser.
 * @param {string} code
 * @param {object} [options] параметры terser
 * @returns {Promise<string>} оптимизированный JS
 */
export async function optimizeJs(code, options = {}) {
	const result = await terserMinify(code, options);
	if (result.error) throw result.error;
	return result.code;
}

/**
 * Определить, применима ли оптимизация к файлу по расширению.
 * @param {string} filePath
 * @param {'css'|'js'} kind
 */
function matches(filePath, kind) {
	const value = String(filePath).toLowerCase();
	// `.js.map`/`.css.map` заканчиваются на `.map` и не подпадают под `.js`/`.css`.
	return kind === 'css' ? value.endsWith('.css') : value.endsWith('.js');
}

/**
 * Применить оптимизацию к набору файлов в памяти (без записи на диск).
 * Файлы неподдерживаемого типа и выключенные оптимизаторы возвращаются без изменений.
 * @param {Array<{ path: string, contents: string|Uint8Array }>} files
 * @param {{ css?: { enabled?: boolean, options?: object }, js?: { enabled?: boolean, options?: object } }} [config]
 * @returns {Promise<Array<{ path: string, contents: string }>>}
 */
export async function optimizeFiles(files, config = {}) {
	const css = config.css || {};
	const js = config.js || {};
	const outputs = [];

	for (const file of files) {
		let contents = typeof file.contents === 'string'
			? file.contents
			: Buffer.from(file.contents).toString('utf8');

		if (css.enabled && matches(file.path, 'css')) {
			contents = optimizeCss(contents, css.options);
		}
		else if (js.enabled && matches(file.path, 'js')) {
			contents = await optimizeJs(contents, js.options);
		}

		outputs.push({ path: file.path, contents });
	}

	return outputs;
}
