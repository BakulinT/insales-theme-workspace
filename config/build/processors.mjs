import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import * as esbuild from 'esbuild';
import * as sass from 'sass';
import postcss from 'postcss';
import autoprefixer from 'autoprefixer';

/**
 * Найти файлы-точки входа в директории: по расширению, кроме партиалов (`_*`).
 * @param {string} dir абсолютный путь
 * @param {string} ext расширение, например '.js'
 * @returns {string[]} абсолютные пути, отсортированные по имени
 */
export function discoverEntries(dir, ext) {
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(ext) && !entry.name.startsWith('_'))
		.map((entry) => path.join(dir, entry.name))
		.sort();
}

/**
 * Имя результирующего файла. При минификации добавляется суффикс `.min`
 * перед расширением: app.js -> app.min.js, style.scss -> style.min.css.
 * @param {string} entryFile исходный файл (точка входа)
 * @param {string} ext расширение результата ('.js' | '.css')
 * @param {boolean} [minify]
 * @returns {string} имя файла без директории
 */
export function outputFilename(entryFile, ext, minify = false) {
	const base = path.basename(entryFile, path.extname(entryFile));
	return minify ? `${base}.min${ext}` : `${base}${ext}`;
}

/**
 * Собрать JavaScript через esbuild.
 * @param {object} params
 * @param {string[]} params.entryPoints абсолютные пути точек входа
 * @param {string} params.outdir абсолютная директория результата
 * @param {Record<string,string>} [params.alias] псевдонимы (ключ -> абсолютный путь)
 * @param {boolean} [params.watch] включить режим наблюдения
 * @param {(errors: unknown[]) => void} [params.onRebuild] колбек после каждой сборки в режиме watch
 * @param {boolean} [params.write] писать ли файлы на диск сразу (false — вернуть результат)
 * @param {boolean} [params.minifiedNames] имена результатов с суффиксом `.min`
 *   (по умолчанию совпадает с `minify`; задается отдельно, когда минификацию делает
 *   terser, а esbuild только собирает)
 * @returns {Promise<import('esbuild').BuildContext|import('esbuild').BuildResult|null>}
 */
export async function buildJs({
	entryPoints,
	outdir,
	format = 'iife',
	target = 'es2018',
	minify = false,
	minifiedNames = minify,
	sourcemap = false,
	alias = {},
	watch = false,
	onRebuild,
	write = true,
}) {
	if (entryPoints.length === 0) return null;
	fs.mkdirSync(outdir, { recursive: true });

	const options = {
		entryPoints,
		outdir,
		// Плоские имена результата: тема и shared лежат в разных деревьях,
		// без этого esbuild сохраняет путь относительно общего корня.
		// Суффикс `.min` управляется отдельно (`minifiedNames`).
		entryNames: minifiedNames ? '[name].min' : '[name]',
		bundle: true,
		format,
		target: [target],
		platform: 'browser',
		minify,
		sourcemap: sourcemap ? 'linked' : false,
		logLevel: 'silent',
		alias,
		write,
		plugins: onRebuild ? [notifyPlugin(onRebuild)] : [],
	};

	if (watch) {
		const context = await esbuild.context(options);
		await context.watch();
		return context;
	}

	return esbuild.build(options);
}

/**
 * Скомпилировать SCSS через sass, затем обработать postcss/autoprefixer.
 * Файлы на диск не пишет — возвращает их для записи вызывающей стороной
 * (нужно, чтобы управлять темпом записи при работающем uploader).
 * @returns {Promise<Array<{ path: string, contents: string }>>} собранные файлы
 */
export async function buildScss({
	entryFiles,
	outdir,
	loadPaths = [],
	minify = false,
	sourcemap = false,
	postcss: usePostcss = true,
}) {
	if (entryFiles.length === 0) return [];
	fs.mkdirSync(outdir, { recursive: true });

	const outputs = [];
	const style = minify ? 'compressed' : 'expanded';

	for (const file of entryFiles) {
		const outPath = path.join(outdir, outputFilename(file, '.css', minify));

		const compiled = sass.compile(file, {
			loadPaths,
			style: style,
			sourceMap: sourcemap,
			sourceMapIncludeSources: true,
			quietDeps: true,
			silenceDeprecations: ['import', 'legacy-js-api'],
		});

		let css = compiled.css;

		// Постобработка (autoprefixer). Отключается в dev — результат ближе к исходнику.
		if (usePostcss) {
			const processed = await postcss([autoprefixer]).process(css, {
				from: file,
				to: outPath,
				map: false,
			});
			css = processed.css;
		}

		if (sourcemap && compiled.sourceMap) {
			const encoded = Buffer.from(JSON.stringify(compiled.sourceMap)).toString('base64');
			css += `\n/*# sourceMappingURL=data:application/json;base64,${encoded} */\n`;
		}

		outputs.push({ path: outPath, contents: css });
	}
	return outputs;
}

/**
 * Записать собранные файлы на диск.
 * @param {Array<{ path: string, contents: string|Uint8Array }>} files
 */
export function writeFiles(files) {
	for (const file of files) {
		fs.mkdirSync(path.dirname(file.path), { recursive: true });
		fs.writeFileSync(file.path, file.contents);
	}
}

/**
 * Записать файлы порциями: после каждых `every` файлов — пауза `delayMs`.
 * Используется, когда параллельно работает uploader — чтобы его watcher
 * успевал отправлять изменения на сервер, не получая все файлы разом.
 * @param {Array<{ path: string, contents: string|Uint8Array }>} files
 * @param {{ every?: number, delayMs?: number }} [pace]
 */
export async function writeFilesPaced(files, { every = 5, delayMs = 0 } = {}) {
	for (let index = 0; index < files.length; index += 1) {
		const file = files[index];
		
		fs.mkdirSync(path.dirname(file.path), { recursive: true });
		fs.writeFileSync(file.path, file.contents);

		const isLast = index === files.length - 1;
		const reachedChunk = every > 0 && (index + 1) % every === 0;

		if (!isLast && reachedChunk && delayMs > 0) await delay(delayMs);
	}
}

/**
 * Следить за изменениями в директориях через fs.watch (рекурсивно, если поддерживается).
 * @param {string[]} dirs
 * @param {() => void} onChange вызывается с задержкой после изменений
 * @returns {() => void} функция остановки наблюдения
 */
export function watchDirs(dirs, onChange, { debounce = 150 } = {}) {
	const watchers = [];
	let timer = null;

	const trigger = () => {
		clearTimeout(timer);
		timer = setTimeout(() => onChange(), debounce);
	};

	for (const dir of dirs) {
		if (!fs.existsSync(dir)) continue;
		try {
			watchers.push(fs.watch(dir, { recursive: true }, trigger));
		} catch {
			// Платформы без рекурсивного fs.watch — следим только за верхним уровнем.
			watchers.push(fs.watch(dir, trigger));
		}
	}

	return () => {
		clearTimeout(timer);
		for (const watcher of watchers) watcher.close();
	};
}

function notifyPlugin(onRebuild) {
	return {
		name: 'workspace-notify',
		setup(build) {
			build.onEnd((result) => onRebuild(result.errors));
		},
	};
}
