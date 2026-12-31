#!/usr/bin/env node
import { logger, setVerbose } from './utils/logger.mjs';
import { command as themesCommand } from './commands/themes.mjs';
import { command as downloadCommand } from './commands/download.mjs';
import { command as uploadCommand } from './commands/upload.mjs';
import { command as watchCommand } from './commands/watch.mjs';
import { command as buildCommand } from './commands/build.mjs';
import { command as devCommand } from './commands/dev.mjs';
import { command as minifyCommand } from './commands/minify.mjs';
import { command as backupCommand } from './commands/backup.mjs';

const COMMANDS = [themesCommand, downloadCommand, uploadCommand, watchCommand, buildCommand, devCommand, minifyCommand, backupCommand];
const SHORT_FLAGS = { y: 'yes', v: 'verbose', h: 'help' };

function camelCase(name) {
	return name.replace(/-([a-z0-9])/g, (_, char) => char.toUpperCase());
}

function coerce(value) {
	if (value === 'true') return true;
	if (value === 'false') return false;
	return value;
}

/** Разобрать токены CLI в флаги и позиционные аргументы */
function parseArgs(tokens) {
	const flags = {};
	const positional = [];

	for (let i = 0; i < tokens.length; i += 1) {
		const token = tokens[i];

		if (token === '--') {
			positional.push(...tokens.slice(i + 1));
			break;
		}

		if (token.startsWith('--')) {
			const [rawKey, inline] = token.slice(2).split('=');
			const key = camelCase(rawKey);

			if (inline !== undefined) {
				flags[key] = coerce(inline);
			}
			else {
				const next = tokens[i + 1];
				if (next !== undefined && !next.startsWith('-')) {
					flags[key] = coerce(next);
					i += 1;
				}
				else {
					flags[key] = true;
				}
			}
			continue;
		}

		if (token.startsWith('-') && token.length > 1) {
			for (const char of token.slice(1)) {
				flags[SHORT_FLAGS[char] || char] = true;
			}
			continue;
		}

		positional.push(token);
	}

	return { flags, positional };
}

function findCommand(name) {
	return COMMANDS.find(
		(cmd) => cmd.name === name || (cmd.aliases || []).includes(name)
	);
}

function printHelp() {
	logger.info('InSales theme workspace — управление темами магазина');
	logger.blank();
	logger.info('Использование:');
	logger.info('  npm run insales -- <команда> [тема] [флаги]');
	logger.blank();
	logger.info('Команды:');

	for (const cmd of COMMANDS) {
		const aliases = (cmd.aliases || []).length ? ` (${cmd.aliases.join(', ')})` : '';
		logger.info(`  ${cmd.name.padEnd(10)}${aliases.padEnd(14)}${cmd.summary}`);
		logger.dim(`    ${cmd.usage}`);
	}

	logger.blank();
	logger.info('Флаги:');
	logger.info('  -y, --yes        Не задавать подтверждающих вопросов');
	logger.info('  --theme <id>     Указать тему флагом вместо аргумента');
	logger.info('  --remote         (themes) Запросить список тем из InSales');
	logger.info('  --json           (themes) Вывести список в JSON');
	logger.info('  --minify=false   (build) Отключить минификацию');
	logger.info('  --sourcemap      (build) Добавить sourcemap');
	logger.info('  --no-upload      (build, minify) Не запускать insales uploader, только собрать/минифицировать');
	logger.info('  --dir <dir>      (minify) Директория темы с файлами (по умолчанию assets)');
	logger.info('  -v, --verbose    Подробный вывод');
	logger.info('  -h, --help       Эта справка');
	logger.blank();
	logger.info('Примеры:');
	logger.dim('  npm run insales -- themes');
	logger.dim('  npm run insales -- download theme-1');
	logger.dim('  npm run insales -- upload theme-1 --yes');
	logger.dim('  npm run insales -- watch theme-1');
	logger.dim('  npm run insales -- build theme-1');
	logger.dim('  npm run insales -- dev theme-1');
	logger.dim('  npm run insales -- minify theme-1 js/app.js style/main.css');
	logger.dim('  npm run insales -- backup theme-1');
}

async function main() {
	const { flags, positional } = parseArgs(process.argv.slice(2));
	setVerbose(Boolean(flags.verbose));

	const [name, ...args] = positional;

	if (!name || flags.help || name === 'help') {
		printHelp();
		process.exitCode = 0;
		return;
	}

	const cmd = findCommand(name);
	if (!cmd) {
		logger.error(`Неизвестная команда: "${name}".`);
		printHelp();
		process.exitCode = 1;
		return;
	}

	try {
		const code = await cmd.run({ flags, args });
		process.exitCode = Number.isInteger(code) ? code : 0;
	}
	catch (error) {
		logger.error(error?.message || String(error));

		if (flags.verbose && error?.stack) logger.dim(error.stack);
		process.exitCode = 1;
	}
}

main().catch((error) => {
	logger.error(error?.message || String(error));
	process.exitCode = 1;
});
