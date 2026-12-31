import { existsSync, readFileSync } from 'node:fs';
import { THEMES_REGISTRY } from './paths.mjs';
import { validateRegistry } from '../utils/validation.mjs';

/** Ошибка чтения/валидации реестра тем */
export class RegistryError extends Error {
	constructor(message, validationErrors = []) {
		super(message);
		this.name = 'RegistryError';
		this.validationErrors = validationErrors;
	}
}

/**
 * Загрузить и провалидировать реестр тем.
 * @param {{ validate?: boolean }} [options]
 * @returns {{ themes: Record<string, object> }}
 */
export function loadRegistry({ validate = true } = {}) {
	if (!existsSync(THEMES_REGISTRY)) {
		throw new RegistryError(`Не найден реестр тем: ${THEMES_REGISTRY}`);
	}

	let parsed;
	try {
		parsed = JSON.parse(readFileSync(THEMES_REGISTRY, 'utf8'));
	}
	catch (error) {
		throw new RegistryError(`Не удалось разобрать ${THEMES_REGISTRY}: ${error.message}`);
	}

	if (validate) {
		const errors = validateRegistry(parsed);
		if (errors.length > 0) {
			throw new RegistryError(
				`Некорректный реестр тем:\n - ${errors.join('\n - ')}`,
				errors
			);
		}
	}

	return parsed;
}

/** Записи реестра в виде массива с проставленным ключом */
export function listThemeEntries(registry) {
	return Object
		.entries(registry.themes)
		.map(([id, entry]) => ({ id, entry }));
}
