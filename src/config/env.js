// Le o .env uma unica vez na inicializacao e exporta um objeto de
// configuracao ja validado e tipado - o resto da aplicacao nunca le
// process.env diretamente, so importa este modulo.
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const toInt = (value, fallback) => {
    if (value === undefined || value === null || value === '') {
        return fallback;
    }
    const parsed = parseInt(String(value), 10);
    return Number.isNaN(parsed) ? fallback : parsed;
};

const toBool = (value, fallback = false) => {
    if (value === undefined || value === null || value === '') {
        return fallback;
    }
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'y', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'n', 'off'].includes(normalized)) return false;
    return fallback;
};

const toList = (value) => {
    if (!value) return [];
    return String(value)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
};

const portRaw = process.env.API_WHATSAPP_PORT || process.env.PORT || '3000';
const port = toInt(portRaw, 3000);
if (!port || port < 1 || port > 65535) {
    throw new Error('Invalid API_WHATSAPP_PORT or PORT.');
}

const corsOriginsRaw = process.env.CORS_ORIGINS || '';
const corsAllowAll = corsOriginsRaw.trim() === '*';
const corsOrigins = corsAllowAll ? [] : toList(corsOriginsRaw);

const puppeteerArgsRaw = process.env.PUPPETEER_ARGS || '';
// sandbox desabilitado por padrao: necessario pra rodar o Chromium do Puppeteer
// em containers/CI sem as permissões de um Chrome desktop comum
const puppeteerArgs = puppeteerArgsRaw
    ? toList(puppeteerArgsRaw)
    : ['--no-sandbox', '--disable-setuid-sandbox'];

const config = {
    port,
    allowedIps: toList(process.env.WHATSAPP_ALLOWED_IPS || ''),
    clearConnectionsPassword: process.env.CLEAR_CONNECTIONS_PASSWORD || '',
    apiKey: process.env.API_KEY || '',
    trustProxy: toBool(process.env.TRUST_PROXY, false),
    corsAllowAll,
    corsOrigins,
    sendDelayMs: toInt(process.env.SEND_DELAY_MS, 5000),
    sendTimeoutMs: toInt(process.env.SEND_TIMEOUT_MS, 20000),
    maxUploadBytes: toInt(process.env.FILE_UPLOAD_MAX_BYTES, 10 * 1024 * 1024),
    sessionPath: process.env.WWEBJS_AUTH_PATH || path.resolve(process.cwd(), 'session'),
    cachePath: process.env.WWEBJS_CACHE_PATH || path.resolve(process.cwd(), '.wwebjs_cache'),
    // Pin manual de versao do WhatsApp Web: util quando o WhatsApp libera uma
    // atualizacao que quebra a whatsapp-web.js antes dela ser corrigida (o
    // sintoma classico e um erro de 1-2 caracteres tipo "r" ao enviar
    // mensagem - ver src/controllers/messages.controller.js). Vazio por
    // padrao, mantendo o comportamento normal (cache local + ultima versao).
    webVersion: process.env.WEB_VERSION || '',
    webVersionCacheUrl: process.env.WEB_VERSION_CACHE_URL || '',
    puppeteer: {
        headless: toBool(process.env.PUPPETEER_HEADLESS, true),
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: puppeteerArgs,
        timeout: 0,
        defaultViewport: null,
    },
};

module.exports = config;
