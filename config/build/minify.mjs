import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import * as esbuild from 'esbuild';

import { optimizeCss, optimizeJs } from './optimizers.mjs';

/**
 * Настройки минификации готовых файлов темы по умолчанию.
 * Переопределяются секцией `minify` записи темы в config/themes.json.
 */
export const minifyDefaults = {
	// Директория внутри темы, из которой берутся файлы (относительно темы).
	// По умолчанию — `assets` (копия media/, создаваемая uploader'ом).
	dir: 'assets',
	// Конкретные файлы относительно `dir` (могут задаваться и аргументами CLI).
	files: [],
	// Вставляется перед расширением: `app.js` -> `app.min.js`.
	suffix: '.min',
};

/** Минифицируемые типы: расширение -> loader esbuild */
const LOADERS = { '.js': 'js', '.css': 'css' };

/**
 * Получить итоговую конфигурацию минификации (дефолты + переопределения).
 * @param {{ minify_settings ?: object }} themeEntry запись темы из реестра
 * @param {{ dir?: string, files?: string[] }} [runtime] runtime-переопределения (CLI)
 */
export function resolveMinifyConfig(themeEntry = {}, runtime = {}) {
	const minify = themeEntry.minify_settings && typeof themeEntry.minify_settings  === 'object' ? themeEntry.minify_settings : {};
	return {
		dir: runtime.dir ?? minify.dir ?? minifyDefaults.dir,
		files: runtime.files ?? minify.files ?? minifyDefaults.files,
		suffix: minify.suffix ?? minifyDefaults.suffix,
	};
}

/**
 * Имя минифицированного файла: `style.css` -> `style.min.css`.
 * @param {string} fileName
 * @param {string} [suffix]
 */
export function minifiedFileName(fileName, suffix = minifyDefaults.suffix) {
	const ext = path.extname(fileName);
	const base = ext ? fileName.slice(0, -ext.length) : fileName;
	return `${base}${suffix}${ext}`;
}

/**
 * Минифицировать перечисленные файлы темы, сохранив результат рядом
 * с `<имя><suffix><расширение>`.
 * @param {object} params
 * @param {string} params.themePath абсолютный путь к директории темы
 * @param {string} params.dir директория с файлами (относительно темы)
 * @param {string[]} params.files пути файлов относительно `dir`
 * @param {string} [params.suffix]
 * @param {{ every?: number, delayMs?: number }|null} [params.pace]
 *   порционный темп записи (пауза после каждых `every` файлов) — когда работает uploader
 * @param {{ css?: object, js?: object }} [params.optimize]
 *   дополнительная оптимизация поверх esbuild (clean-css / terser)
 * @returns {Promise<{ written: object[], problems: object[] }>}
 */
export async function minifyFiles({ themePath, dir, files, suffix = minifyDefaults.suffix, pace = null, optimize = null }) {
	const baseDir = path.resolve(themePath, dir);
	const written = [];
	const problems = [];
	let writtenCount = 0;

	for (const relFile of files) {
		const srcPath = path.resolve(baseDir, relFile);
		const relToTheme = path.relative(themePath, srcPath);
		const ext = path.extname(srcPath).toLowerCase();

		if (relToTheme.startsWith('..') || path.isAbsolute(relToTheme)) {
			problems.push({ file: relFile, reason: 'выходит за пределы директории темы' });
			continue;
		}
		if (!LOADERS[ext]) {
			problems.push({ file: relToTheme, reason: `неподдерживаемый тип "${ext || '(без расширения)'}" (только .js и .css)` });
			continue;
		}
		if (!fs.existsSync(srcPath) || !fs.statSync(srcPath).isFile()) {
			problems.push({ file: relToTheme, reason: 'файл не найден' });
			continue;
		}

		const outName = minifiedFileName(path.basename(srcPath), suffix);
		if (outName === path.basename(srcPath)) {
			problems.push({ file: relToTheme, reason: 'имя уже содержит суффикс минификации' });
			continue;
		}

		const outPath = path.join(path.dirname(srcPath), outName);
		const code = fs.readFileSync(srcPath, 'utf8');

		// terser (optimize.js) имеет приоритет над минификацией esbuild: при включённом
		// terser esbuild не минифицирует JS (для CSS он по-прежнему используется).
		let outCode;
		if (ext === '.js' && optimize?.js?.enabled) {
			outCode = await optimizeJs(code, optimize.js.options);
		}
		else {
			const result = await esbuild.transform(code, {
				loader: LOADERS[ext],
				minify: true,
				legalComments: 'none',
			});
			outCode = result.code;

			// Дополнительная оптимизация CSS (clean-css) поверх esbuild.
			if (ext === '.css' && optimize?.css?.enabled) {
				outCode = optimizeCss(outCode, optimize.css.options);
			}
		}

		fs.writeFileSync(outPath, outCode);
		written.push({
			src: srcPath,
			out: outPath,
			before: Buffer.byteLength(code),
			after: Buffer.byteLength(outCode),
		});

		// Пауза после каждых `every` записанных файлов, чтобы uploader успевал грузить.
		writtenCount += 1;
		if (pace && pace.every > 0 && pace.delayMs > 0 && writtenCount % pace.every === 0) {
			await delay(pace.delayMs);
		}
	}

	return { written, problems };
}
