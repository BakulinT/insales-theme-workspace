import path from 'node:path';
import { existsSync } from 'node:fs';
import { ROOT, isInside, toPosix } from './paths.mjs';
import { isNonEmptyString, themeStructureIssues } from '../utils/validation.mjs';

/** Ошибка выбора/разрешения темы */
export class ThemeResolutionError extends Error {
	constructor(message, available = []) {
		super(message);
		this.name = 'ThemeResolutionError';
		this.available = available;
	}
}

/**
 * Найти запись темы по ссылке: идентификатору реестра, ID InSales или имени директории.
 * @param {string} ref
 * @param {{ themes: Record<string, object> }} registry
 */
export function findThemeEntry(ref, registry) {
	const themes = registry.themes || {};

	if (ref && Object.prototype.hasOwnProperty.call(themes, ref)) {
		return { id: ref, entry: themes[ref] };
	}

	const normalized = String(ref || '').trim().toLowerCase();
	for (const [id, entry] of Object.entries(themes)) {
		const insalesID = String(entry['insales-id'] ?? entry.insalesId ?? '');
		const basename = path.basename(entry.path || '');

		if (
			insalesID === ref || 
			basename.toLowerCase() === normalized || 
			id.toLowerCase() === normalized
		) {
			return { id, entry };
		}
	}

	return null;
}

/**
 * Разрешить тему в полное описание с абсолютными путями.
 * @param {string} ref идентификатор/ID темы
 * @param {{ themes: Record<string, object> }} registry
 * @returns {{ id: string, name: string, insalesId: string, path: string, relPath: string, build: object, uploader: object }}
 */
export function resolveTheme(ref, registry) {
	const found = findThemeEntry(ref, registry);
	const available = Object.keys(registry.themes || {});

	if (!found) {
		throw new ThemeResolutionError(
			`Тема "${ref}" не найдена в реестре. Доступные темы: ${available.join(', ') || '(нет)'}.`,
			available
		);
	}

	const { id, entry } = found;
	const absolutePath = path.resolve(ROOT, entry.path);

	if (!isInside(ROOT, absolutePath)) {
		throw new ThemeResolutionError(
			`Путь темы "${id}" (${entry.path}) выходит за пределы проекта и не будет использован.`
		);
	}

	const insalesID = String(entry['insales-id'] ?? entry.insalesId ?? '').trim();
	if (!isNonEmptyString(insalesID)) {
		throw new ThemeResolutionError(`У темы "${id}" не задан "insales-id" в config/themes.json.`);
	}

	return {
		id,
		name: entry.name || id,
		insalesId: insalesID,
		path: absolutePath,
		relPath: toPosix(path.relative(ROOT, absolutePath)),
		build: entry.build || {},
		minify: entry.minify || {},
		uploader: entry.uploader || {},
	};
}

/** Существует ли директория темы */
export function themeDirExists(theme) {
	return existsSync(theme.path);
}

/**
 * Проверить структуру локальной темы.
 * @returns {string[]} список проблем (пусто — структура корректна)
 */
export function validateThemeStructure(theme) {
	return themeStructureIssues(theme.path);
}
