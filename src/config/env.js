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
    // Credenciais do Baileys (chaves de sessao Signal, nao precisa mais de
    // perfil de navegador nenhum - sem Puppeteer/Chromium nesta versao).
    sessionPath: process.env.WHATSAPP_SESSION_PATH || path.resolve(process.cwd(), 'session'),
    // Espelho local (SQLite) de chats/contatos/mensagens/rotulos - o Baileys
    // fala o protocolo puro do WhatsApp e nao tem RPC de "me devolva todos os
    // meus chats"; esses dados so existem porque a aplicacao os persiste
    // conforme chegam via evento (ver src/store/whatsappStore.js).
    dbPath: process.env.WHATSAPP_DB_PATH || path.resolve(process.cwd(), 'storage', 'whatsapp.db'),
};

module.exports = config;
