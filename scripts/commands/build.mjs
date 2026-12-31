import path from 'node:path';
import { existsSync, rmSync } from 'node:fs';

import { loadRegistry } from '../core/config-loader.mjs';
import { resolveTheme } from '../core/theme-resolver.mjs';
import { ROOT, THEMES_DIR, THEME_SRC_DIRNAME } from '../core/paths.mjs';

import { getStoreConfig, describeStore } from '../../config/store.mjs';
import { resolveBuildConfig } from '../../config/build/defaults.mjs';
import { discoverEntries, buildJs, buildScss, watchDirs, outputFilename, writeFiles, writeFilesPaced } from '../../config/build/processors.mjs';
import { optimizeFiles } from '../../config/build/optimizers.mjs';

import { watchTheme, stopWatch, flushUploads } from '../adapters/insales-uploader/index.mjs';

import { logger } from '../utils/logger.mjs';

/**
 * Рассчитать план сборки темы: исходники, выходные директории, псевдонимы.
 * @param {{ id: string, path: string, build: object }} theme
 * @param {{ minify?: boolean, sourcemap?: boolean }} [runtime]
 */
export function getBuildPlan(theme, runtime = {}) {
	const config = resolveBuildConfig({ build: theme.build }, runtime);
	// Исходники темы лежат внутри ее директории: themes/<id>/src/
	const themeSrc = path.join(theme.path, THEME_SRC_DIRNAME);
	// Общие JS-модули всех тем: themes/shared/js/
	const sharedJsDir = path.join(THEMES_DIR, config.shared.js);

	return {
		config,
		themeSrc,
		jsSrcDir: path.join(themeSrc, config.js.srcDir),
		scssSrcDir: path.join(themeSrc, config.scss.srcDir),
		jsOutDir: path.join(theme.path, config.js.out),
		scssOutDir: path.join(theme.path, config.scss.out),
		// Агрегирующий файл общих модулей — собирается в единый shared.js темы.
		sharedJsEntry: path.join(sharedJsDir, config.shared.entry),
		sharedScss: path.join(THEMES_DIR, config.shared.scss),
		// Псевдонимы esbuild: значения обязаны быть абсолютными путями (относительно themes/).
		alias: Object.fromEntries(
			Object.entries(config.alias).map(([key, rel]) => [key, path.join(THEMES_DIR, rel)])
		),
	};
}

function assertSources(plan, themeId) {
	if (!existsSync(plan.themeSrc)) {
		throw new Error(
			`Не найдены исходники темы: themes/${themeId}/${THEME_SRC_DIRNAME}.\n` +
			'Создайте директорию с подпапками js/ и scss/ или отключите сборку (build.enabled = false).'
		);
	}
}

function scssLoadPaths(plan) {
	return [plan.scssSrcDir, plan.sharedScss, path.join(ROOT, 'node_modules')];
}

/**
 * Точки входа JS: скрипты темы + агрегирующий файл общих модулей (если он есть).
 * Каждая точка входа собирается в единый файл — импорты инлайнятся.
 */
function collectJsEntries(plan) {
	const entries = discoverEntries(plan.jsSrcDir, '.js');
	if (existsSync(plan.sharedJsEntry)) entries.push(plan.sharedJsEntry);
	return entries;
}

/**
 * Удалить оставшуюся карту исходников рядом с собранным файлом.
 * Нужно, чтобы в тему не попадали «лишние» .js.map от прошлых сборок с sourcemap.
 */
function removeStaleSourceMap(outFile, sourcemapEnabled) {
	if (sourcemapEnabled) return;
	const mapFile = `${outFile}.map`;
	if (existsSync(mapFile)) rmSync(mapFile, { force: true });
}

/**
 * Одноразовая сборка JS и SCSS в директорию темы.
 * @param {{ id: string, path: string, build: object }} theme
 * @param {{ minify?: boolean, sourcemap?: boolean, pace?: { every: number, delayMs: number }|null }} [runtime]
 *   `pace` задают, когда параллельно работает uploader — запись идет порциями с паузами.
 */
export async function runBuildOnce(theme, runtime = {}) {
	const plan = getBuildPlan(theme, runtime);
	assertSources(plan, theme.id);

	const jsEntries = discoverEntries(plan.jsSrcDir, '.js');
	const scssEntries = discoverEntries(plan.scssSrcDir, '.scss');
	// Точки входа JS: скрипты темы + агрегирующий shared.js (при наличии).
	const allJsEntries = collectJsEntries(plan);
	const pace = runtime.pace || null;
	const written = [];
	// Собранные файлы к записи (пишем сами: возможно, порциями при работающем uploader).
	const outputs = [];

	if (allJsEntries.length > 0) {
		// terser (build.optimize.js) имеет приоритет над минификацией esbuild:
		// при включённом terser esbuild только собирает (bundle) без минификации.
		const esbuildMinify = plan.config.minify && !plan.config.optimize.js.enabled;
		// esbuild сам не пишет — забираем результат, чтобы контролировать темп записи.
		const result = await buildJs({
			entryPoints: allJsEntries,
			outdir: plan.jsOutDir,
			format: plan.config.js.format,
			target: plan.config.js.target,
			minify: esbuildMinify,
			// Имя всё равно получает суффикс `.min`, если минификация включена (ее сделает terser).
			minifiedNames: plan.config.minify,
			sourcemap: plan.config.sourcemap,
			alias: plan.alias,
			write: false,
		});

		for (const file of result?.outputFiles || []) outputs.push({ path: file.path, contents: file.contents });
		for (const out of outputs) removeStaleSourceMap(out.path, plan.config.sourcemap);

		// Каждый входной скрипт собирается в единый файл (импорты инлайнятся).
		// При минификации имя получает суффикс `.min`
		for (const file of allJsEntries) {
			written.push(path.join(plan.jsOutDir, outputFilename(file, '.js', plan.config.minify)));
		}
	}

	if (scssEntries.length > 0) {
		const scssOutputs = await buildScss({
			entryFiles: scssEntries,
			outdir: plan.scssOutDir,
			loadPaths: scssLoadPaths(plan),
			minify: plan.config.minify,
			sourcemap: plan.config.sourcemap,
		});
		outputs.push(...scssOutputs);
		written.push(...scssOutputs.map((file) => file.path));
	}

	// Дополнительная оптимизация (clean-css / terser) поверх минификации.
	// Включается секцией build.optimize в config/themes.json.
	const optimized = await optimizeFiles(outputs, plan.config.optimize);

	// Запись: порциями (когда работает uploader) или сразу.
	if (pace) await writeFilesPaced(optimized, pace);
	else writeFiles(optimized);

	return { plan, jsEntries, scssEntries, written };
}

/**
 * Запустить сборку в режиме наблюдения.
 * JS — через esbuild context.watch, SCSS — через fs.watch + перекомпиляцию.
 * @returns {Promise<{ plan: object, stop: () => Promise<void> }>}
 */
export async function startBuildWatch(theme, runtime = {}, { onChange } = {}) {
	const plan = getBuildPlan(theme, runtime);
	assertSources(plan, theme.id);

	const scssEntries = discoverEntries(plan.scssSrcDir, '.scss');
	// Точки входа JS: скрипты темы + агрегирующий shared.js (при наличии).
	const allJsEntries = collectJsEntries(plan);

	let jsContext = null;
	if (allJsEntries.length > 0) {
		jsContext = await buildJs({
			entryPoints: allJsEntries,
			outdir: plan.jsOutDir,
			format: plan.config.js.format,
			target: plan.config.js.target,
			// dev: без минификации и без sourcemap — в тему не попадают лишние .js.map.
			minify: false,
			sourcemap: false,
			alias: plan.alias,
			watch: true,
			onRebuild: (errors) => onChange?.('js', errors || []),
		});
	}

	const compileScss = async () => {
		if (scssEntries.length === 0) return;
		try {
			const outputs = await buildScss({
				entryFiles: scssEntries,
				outdir: plan.scssOutDir,
				loadPaths: scssLoadPaths(plan),
				// dev: без минификации и постобработки (autoprefixer) — результат ближе к исходнику.
				minify: false,
				sourcemap: false,
				postcss: false,
			});
			writeFiles(outputs);
			onChange?.('scss', []);
			logger.debug(`SCSS собран: ${outputs.map((file) => path.relative(ROOT, file.path)).join(', ')}`);
		} catch (error) {
			onChange?.('scss', [error]);
		}
	};

	await compileScss();
	const stopScssWatch = watchDirs([plan.scssSrcDir, plan.sharedScss], compileScss);

	return {
		plan,
		async stop() {
			stopScssWatch();
			if (jsContext) await jsContext.dispose();
		},
	};
}

export const command = {
	name: 'build',
	aliases: ['b'],
	summary: 'Собрать исходники JS/SCSS и выгрузить их в InSales',
	usage: 'build <theme> [--minify=false] [--sourcemap] [--no-upload]',
	async run(ctx) {
		const ref = ctx.args[0] || ctx.flags.theme;
		if (!ref) {
			logger.error('Укажите тему: npm run insales -- build <theme>');
			return 1;
		}

		const registry = loadRegistry();
		const theme = resolveTheme(ref, registry);
		const config = resolveBuildConfig({ build: theme.build }, {});

		if (!config.enabled) {
			logger.warn(`Сборка выключена для темы "${theme.id}" (build.enabled = false).`);
			logger.dim('Включите ее в config/themes.json, если хотите собирать исходники из src/ темы.');
			return 0;
		}

		const runtime = {
			minify: typeof ctx.flags.minify === 'boolean' ? ctx.flags.minify : undefined,
			sourcemap: typeof ctx.flags.sourcemap === 'boolean' ? ctx.flags.sourcemap : undefined,
		};

		// Флаг --no-upload (или --upload=false) отключает запуск uploader — только сборка.
		const uploadDisabled = ctx.flags.noUpload === true || ctx.flags.upload === false;
		const withUpload = !uploadDisabled && config.upload.enabled;

		logger.title(`Сборка темы "${theme.name}"`);

		let uploader = null;
		if (withUpload) {
			const store = getStoreConfig({ required: true });
			logger.info(`  Магазин:    ${describeStore(store)}`);
			logger.step('Запуск insales uploader...');
			
			uploader = await watchTheme({ store, theme });
			
			logger.success('\nUploader следит за изменениями.');
		}

		// При работающем uploader пишем результат порциями с паузами, чтобы
		// watcher успевал отправлять файлы на сервер.
		const pace = uploader
			? { every: config.upload.delayEvery, delayMs: config.upload.delayMs }
			: null;

		try {
			const { written, jsEntries, scssEntries } = await runBuildOnce(theme, { ...runtime, pace });

			if (written.length === 0) {
				logger.warn('Не найдено точек входа (js/*.js, scss/*.scss без префикса _).');
			}
			else {
				logger.success(`Готово: ${jsEntries.length} JS и ${scssEntries.length} SCSS → ${theme.relPath}`);
				for (const file of written) logger.dim(`  ${path.relative(ROOT, file)}`);
			}

			if (uploader && written.length > 0) await flushUploads(uploader);
		}
		finally {
			if (uploader) await stopWatch(uploader).catch(() => {});
		}

		return 0;
	},
};
