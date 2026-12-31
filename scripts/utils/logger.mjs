const COLORS = {
	reset: '\x1b[0m',
	bold: '\x1b[1m',
	dim: '\x1b[2m',
	red: '\x1b[31m',
	green: '\x1b[32m',
	yellow: '\x1b[33m',
	blue: '\x1b[34m',
	magenta: '\x1b[35m',
	cyan: '\x1b[36m',
	gray: '\x1b[90m',
};

const useColor = Boolean(process.stdout.isTTY) && !('NO_COLOR' in process.env);

function paint(color, text) {
	return useColor ? `${color}${text}${COLORS.reset}` : text;
}

let verbose = false;

/** Включить/выключить подробный вывод */
export function setVerbose(value) {
	verbose = Boolean(value);
}

export function isVerbose() {
	return verbose;
}

export const logger = {
	/** Обычный вывод без префикса */
	info: (...args) => console.log(...args),
	/** Пустая строка */
	blank: () => console.log(''),
	/** Заголовок раздела */
	title: (message) => console.log(`\n${paint(COLORS.bold, message)}`),
	/** Действие/шаг */
	step: (message) => console.log(paint(COLORS.cyan, `→ ${message}`)),
	/** Успех */
	success: (message) => console.log(paint(COLORS.green, `✔ ${message}`)),
	/** Предупреждение */
	warn: (message) => console.warn(paint(COLORS.yellow, `⚠ ${message}`)),
	/** Ошибка */
	error: (message) => console.error(paint(COLORS.red, `✖ ${message}`)),
	/** Приглушенный текст */
	dim: (message) => console.log(paint(COLORS.gray, message)),
	/** Подробная отладка (только при --verbose) */
	debug: (message) => {
		if (verbose) console.log(paint(COLORS.gray, `· ${message}`));
	},
};
