import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Загрузить .env (Node >= 22.18), не создавая внешних зависимостей.
const ENV_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
if (existsSync(ENV_FILE)) {
	process.loadEnvFile(ENV_FILE);
}

/** Ошибка конфигурации магазина */
export class StoreConfigError extends Error {
	constructor(message) {
		super(message);
		this.name = 'StoreConfigError';
	}
}

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

/**
 * Настройки магазина из переменных окружения.
 * @param {{ required?: boolean }} [options] требуют ли команды валидных данных
 * @returns {{ id: string, token: string, url: string, http: boolean, missing: string[] }}
 */
export function getStoreConfig({ required = true } = {}) {
	const id = (process.env.INSALES_ACCOUNT_ID || '').trim();
	const token = (process.env.INSALES_ACCOUNT_TOKEN || '').trim();
	const rawUrl = (process.env.INSALES_ACCOUNT_URL || '').trim();
	const httpFlag = (process.env.INSALES_ACCOUNT_HTTP || '').trim().toLowerCase();

	const url = rawUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
	const http = httpFlag ? TRUE_VALUES.has(httpFlag) : /^http:\/\//i.test(rawUrl);

	const missing = [];
	if (!id) missing.push('INSALES_ACCOUNT_ID');
	if (!token) missing.push('INSALES_ACCOUNT_TOKEN');
	if (!url) missing.push('INSALES_ACCOUNT_URL');

	if (required && missing.length > 0) {
		throw new StoreConfigError(
			`Не заданы переменные окружения: ${missing.join(', ')}.\n` +
			'Заполните файл .env (образец — .env.example).'
		);
	}

	return { id, token, url, http, missing };
}

/** Безопасное для логов описание магазина (без токена) */
export function describeStore(store) {
	return store.url ? store.url : 'магазин не настроен';
}
