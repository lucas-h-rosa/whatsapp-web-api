// Normaliza os estados brutos do whatsapp-web.js (e alguns pseudo-estados internos,
// como "waiting" quando ha QR disponivel) para um conjunto fixo em ingles,
// consumido tanto pela API REST quanto pelo WebSocket.
const STATE_MAP = {
    connected: 'connected',
    open: 'connected',
    ready: 'connected',
    connecting: 'connecting',
    opening: 'connecting',
    pairing: 'connecting',
    waiting: 'waiting',
    timeout: 'timeout',
    disconnected: 'disconnected',
    unpaired: 'disconnected',
    unpaired_idle: 'disconnected',
    unlaunched: 'disconnected',
    conflict: 'conflict',
    proxyblock: 'proxy_blocked',
    tos_block: 'tos_blocked',
    smb_tos_block: 'tos_blocked',
    battery_low: 'battery_low',
    phone_not_connected: 'phone_disconnected',
};

const normalizeState = (rawState) => {
    const key = String(rawState || '').toLowerCase();
    return STATE_MAP[key] || (key || 'disconnected');
};

// A whatsapp-web.js roda dentro de uma pagina real do WhatsApp Web via
// Puppeteer. Quando o codigo minificado da propria pagina lanca uma
// excecao (normalmente porque o WhatsApp mudou algo internamente e a lib
// ainda nao acompanhou), o Puppeteer so consegue repassar o nome de uma
// variavel minificada como mensagem (ex.: "r", "t"), sem contexto nenhum.
// Isso pode acontecer em qualquer chamada que dependa de page.evaluate -
// sendMessage, getChats, getContacts etc. - nao so no envio de mensagens.
const isOpaqueEvaluationError = (message) => /^[A-Za-z0-9_$]{1,2}$/.test(String(message || '').trim());

// Mensagem generica para quando isOpaqueEvaluationError detecta o padrao.
// Controllers especificos podem compor uma variacao mais detalhada; isto
// aqui e o fallback usado pelo errorHandler central.
const describeOpaqueEvaluationError = (rawMessage) =>
    `Internal WhatsApp Web error (opaque page evaluation failure: "${String(rawMessage).trim()}"). Try POST /api/clear-connections first; if it persists after reconnecting, a recent WhatsApp Web update likely broke something whatsapp-web.js doesn't handle yet - consider pinning an older version via WEB_VERSION in .env.`;

module.exports = {
    normalizeState,
    isOpaqueEvaluationError,
    describeOpaqueEvaluationError,
};
