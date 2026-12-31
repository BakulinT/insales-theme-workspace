import path from 'node:path';
import { fileURLToPath } from 'node:url';

// scripts/core/paths.mjs -> корень проекта
const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));

/** Абсолютный путь к корню проекта */
export const ROOT = path.resolve(CURRENT_DIR, '..', '..');

/** Директория конфигурации проекта */
export const CONFIG_DIR = path.join(ROOT, 'config');

/** Реестр тем */
export const THEMES_REGISTRY = path.join(CONFIG_DIR, 'themes.json');

/** Директория готовых тем InSales */
export const THEMES_DIR = path.join(ROOT, 'themes');

/** Имя директории с исходниками внутри темы (themes/<id>/src) */
export const THEME_SRC_DIRNAME = 'src';

/** Общие компоненты и глобальные модули для всех тем (themes/shared) */
export const SHARED_DIR = path.join(THEMES_DIR, 'shared');

/** Файл приватных переменных окружения */
export const ENV_FILE = path.join(ROOT, '.env');

/** Разрешить путь относительно корня проекта */
export function resolveFromRoot(...segments) {
	return path.resolve(ROOT, ...segments);
}

/** Привести путь к POSIX-виду (для логов и glob-подобных сравнений) */
export function toPosix(value) {
	return value.split(path.sep).join('/');
}

/** Проверить, что `child` находится внутри `parent` */
export function isInside(parent, child) {
	const rel = path.relative(path.resolve(parent), path.resolve(child));
	return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
