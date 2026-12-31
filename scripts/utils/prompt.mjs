import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

/** Доступен ли интерактивный ввод */
export function isInteractive() {
	return Boolean(stdin.isTTY && stdout.isTTY);
}

/**
 * Запросить подтверждение у пользователя.
 * В неинтерактивном режиме (CI, пайпы) всегда возвращает false —
 * такие операции требуют явного флага --yes.
 * @returns {Promise<boolean>}
 */
export async function confirm(question, { defaultValue = false } = {}) {
	if (!isInteractive()) return false;

	const rl = readline.createInterface({ input: stdin, output: stdout });
	try {
		const hint = defaultValue ? 'Y/n' : 'Y(да)/N(нет)]';
		const answer = (await rl.question(`${question} [${hint}] `)).trim().toLowerCase();
		
		if (answer === '') return defaultValue;
		return ['y', 'yes', 'д', 'да'].includes(answer);
	}
	finally {
		rl.close();
	}
}
