import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const PACKAGE_NAME = 'insales-uploader';

/** Ошибка отсутствия пакета insales-uploader */
export class UploaderNotFoundError extends Error {
	constructor(message) {
		super(message);
		this.name = 'UploaderNotFoundError';
	}
}

let resolved = null;

/** Привести разные варианты экспорта к фабрике-конструктору */
function toFactory(mod) {
	if (typeof mod === 'function') return mod;
	if (mod && typeof mod.default === 'function') return mod.default;

	throw new TypeError('Пакет insales-uploader не экспортирует фабрику-конструктор.');
}

function readVersion(pkgJsonPath) {
	try {
		return JSON.parse(readFileSync(pkgJsonPath, 'utf8')).version || 'unknown';
	}
	catch {
		return 'unknown';
	}
}

function tryResolve(spec) {
	try {
		return require.resolve(spec);
	}
	catch {
		return null;
	}
}

/**
 * Найти пакет insales-uploader.
 * Сначала ищем локальную установку (node_modules), затем — глобальную (npm root -g).
 * @returns {{ factory: Function, entry: string, source: string, version: string }}
 */
function resolveUploader() {
	if (resolved) return resolved;

	const localEntry = tryResolve(PACKAGE_NAME);
	if (localEntry) {
		const pkgJson = tryResolve(`${PACKAGE_NAME}/package.json`);

		resolved = {
			factory: toFactory(require(localEntry)),
			entry: localEntry,
			source: 'локальная установка',
			version: pkgJson ? readVersion(pkgJson) : 'unknown',
		};
		return resolved;
	}

	let globalRoot;
	try {
		globalRoot = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
	}
	catch {
		globalRoot = null;
	}

	const globalDir = globalRoot ? path.join(globalRoot, PACKAGE_NAME) : null;
	if (globalDir && existsSync(globalDir)) {
		const entry = require.resolve(globalDir);

		resolved = {
			factory: toFactory(require(entry)),
			entry,
			source: 'глобальная установка (npm root -g)',
			version: readVersion(path.join(globalDir, 'package.json')),
		};

		return resolved;
	}

	throw new UploaderNotFoundError(
		'Пакет insales-uploader не найден.\n' +
		'Установите его глобально: npm install -g insales-uploader\n' +
		'или локально: npm install insales-uploader'
	);
}

/** Загрузить фабрику-конструктор insales-uploader */
export function loadUploader() {
	return resolveUploader().factory;
}

/** Информация об используемой версии пакета (для логов) */
export function getUploaderInfo() {
	const { source, version, entry } = resolveUploader();
	return { source, version, entry };
}
