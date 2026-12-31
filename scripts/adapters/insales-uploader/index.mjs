import { setTimeout as delay } from 'node:timers/promises';

import { loadUploader, getUploaderInfo, UploaderNotFoundError } from './client.mjs';
import { buildUploaderOptions } from './options.mjs';

export { getUploaderInfo, UploaderNotFoundError };

/**
 * Создать экземпляр insales-uploader с настройками выбранной темы.
 * @returns {{ uploader: object, options: object }}
 */
export function createUploader({ store, theme, overrides = {} }) {
	const Uploader = loadUploader();
	const options = buildUploaderOptions({ store, theme, overrides });
	const uploader = new Uploader(options);
	return { uploader, options };
}

/** Скачать тему из InSales в локальную директорию */
export async function downloadTheme({ store, theme, overrides }) {
	const { uploader } = createUploader({ store, theme, overrides });
	await uploader.download();
	return uploader;
}

/** Загрузить локальную тему в InSales */
export async function uploadTheme({ store, theme, overrides }) {
	const { uploader } = createUploader({ store, theme, overrides });
	await uploader.upload();
	return uploader;
}

/**
 * Запустить наблюдение uploader за изменениями темы.
 * Возвращает экземпляр после готовности вотчера (процесс остается живым).
 */
export async function watchTheme({ store, theme, overrides, onUpdate }) {
	const { uploader } = createUploader({ store, theme, overrides });
	await uploader.stream(onUpdate);
	return uploader;
}

/** Резервная копия темы (ZIP) */
export async function backupTheme({ store, theme, overrides }) {
	const { uploader } = createUploader({ store, theme, overrides });
	return uploader.backup();
}

/** Получить список тем магазина из InSales */
export async function listRemoteThemes({ store, themeId = '0', root }) {
	const Uploader = loadUploader();
	const options = buildUploaderOptions({
		store,
		theme: { insalesId: String(themeId), path: root },
	});
	const uploader = new Uploader(options);
	return uploader.listThemes();
}

/** Остановить наблюдение uploader */
export async function stopWatch(uploader) {
	if (uploader && typeof uploader.stopStream === 'function') {
		await uploader.stopStream();
	}
}

/**
 * Дождаться выгрузки изменений, обнаруженных во время наблюдения, и завершить
 * сессию: дать вотчеру время отреагировать, остановить его и выполнить разовую
 * @param {object} uploader экземпляр insales-uploader
 * @param {{ settleMs?: number }} [options] пауза перед остановкой вотчера
 */
export async function flushUploads(uploader, { settleMs = 500 } = {}) {
	if (!uploader) return;
	if (settleMs > 0) await delay(settleMs);
	
	await stopWatch(uploader);
	// await uploader.upload();
}
