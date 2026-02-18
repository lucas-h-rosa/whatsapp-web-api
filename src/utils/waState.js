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

module.exports = {
    normalizeState,
};
