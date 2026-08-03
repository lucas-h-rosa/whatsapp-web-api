// Logger central do terminal: aplica cor por nível e um timestamp único e
// consistente em todas as linhas, para não depender de cada módulo formatar
// a própria data (foi assim que surgiu o bug do horário em UTC, ver
// formatTimestamp abaixo). Tags técnicas (info/warn/error, [Server],
// [WhatsApp], [API]) ficam em inglês; o texto da mensagem fica em português.
const chalk = require('chalk');

// Usa os getters locais do Date (getDate/getHours/...) em vez de
// toISOString(), que sempre retorna UTC - era isso que fazia o horário
// exibido ficar adiantado em relação ao horário real da máquina.
function formatTimestamp() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    const date = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    return `${date} ${time}`;
}

const LEVEL_COLOR = {
    info: chalk.cyan,
    warn: chalk.yellow,
    error: chalk.red,
};

const CONSOLE_METHOD = {
    info: 'log',
    warn: 'warn',
    error: 'error',
};

function write(level, tag, message, extra) {
    const color = LEVEL_COLOR[level];
    const line = `${chalk.dim(formatTimestamp())} ${color(level.toUpperCase())} ${chalk.bold(tag)} ${message}`;
    const method = CONSOLE_METHOD[level];
    if (extra !== undefined) {
        console[method](line, extra);
    } else {
        console[method](line);
    }
}

module.exports = {
    info: (tag, message, extra) => write('info', tag, message, extra),
    warn: (tag, message, extra) => write('warn', tag, message, extra),
    error: (tag, message, extra) => write('error', tag, message, extra),
};
