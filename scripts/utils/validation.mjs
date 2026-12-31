import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

/** Обязательные директории темы InSales, без которых загрузка невозможна */
export const REQUIRED_THEME_DIRS = ['config', 'templates', 'snippets', 'media'];

/** Непустая строка */
export function isNonEmptyString(value) {
	return typeof value === 'string' && value.trim() !== '';
}

/**
 * Проверить структуру реестра тем (config/themes.json).
 * @param {unknown} registry разобранный JSON
 * @returns {string[]} список проблем (пусто — все корректно)
 */
export function validateRegistry(registry) {
	const errors = [];

	if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
		errors.push('themes.json: ожидается объект верхнего уровня.');
		return errors;
	}
	if (!registry.themes || typeof registry.themes !== 'object' || Array.isArray(registry.themes)) {
		errors.push('themes.json: отсутствует секция "themes" (объект с темами).');
		return errors;
	}

	// Пустой реестр не считается ошибкой — команда `themes` подскажет, что добавить.
	for (const id of Object.keys(registry.themes)) {
		const entry = registry.themes[id];
		const at = `Тема "${id}"`;

		if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
			errors.push(`${at}: значение должно быть объектом.`);
			continue;
		}
		if (!isNonEmptyString(entry.name)) {
			errors.push(`${at}: поле "name" обязательно и не должно быть пустым.`);
		}
		if (!isNonEmptyString(entry.path)) {
			errors.push(`${at}: поле "path" обязательно и не должно быть пустым.`);
		}
		if (!isNonEmptyString(entry['insales-id']) && !isNonEmptyString(entry.insalesId)) {
			errors.push(`${at}: поле "insales-id" обязательно (ID темы в InSales).`);
		}
		if (entry.build !== undefined && (typeof entry.build !== 'object' || Array.isArray(entry.build))) {
			errors.push(`${at}: поле "build" должно быть объектом.`);
		}
		if (entry.minify !== undefined) {
			if (typeof entry.minify !== 'object' || Array.isArray(entry.minify)) {
				errors.push(`${at}: поле "minify" должно быть объектом.`);
			}
			else if (entry.minify.files !== undefined && !Array.isArray(entry.minify.files)) {
				errors.push(`${at}: поле "minify.files" должно быть массивом.`);
			}
		}
		if (entry.uploader !== undefined && (typeof entry.uploader !== 'object' || Array.isArray(entry.uploader))) {
			errors.push(`${at}: поле "uploader" должно быть объектом.`);
		}
	}

	return errors;
}

/**
 * Проблемы локальной структуры темы.
 * @param {string} themePath абсолютный путь к директории темы
 * @returns {string[]} список проблем (пусто — структура корректна)
 */
export function themeStructureIssues(themePath) {
	if (!existsSync(themePath)) {
		return [`директория темы не найдена: ${themePath}`];
	}
	if (!statSync(themePath).isDirectory()) {
		return [`путь темы не является директорией: ${themePath}`];
	}

	const issues = [];
	for (const dir of REQUIRED_THEME_DIRS) {
		if (!existsSync(path.join(themePath, dir))) {
			issues.push(`отсутствует обязательная директория: ${dir}/`);
		}
	}
	return issues;
}

/**
 * Затереть секреты перед выводом или логированием.
 * @param {unknown} text
 * @param {string[]} [secrets]
 */
export function redact(text, secrets = []) {
	let output = String(text);
	for (const secret of secrets) {
		if (secret && String(secret).length >= 4) {
			output = output.split(String(secret)).join('***');
		}
	}
	return output;
}
