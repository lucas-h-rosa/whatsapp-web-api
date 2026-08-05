// Normaliza os estados internos do whatsapp.service.js (CONNECTED/CONNECTING/
// DISCONNECTED, ver src/services/whatsapp.service.js) para um conjunto fixo
// em ingles, consumido tanto pela API REST quanto pelo WebSocket.
const STATE_MAP = {
    connected: 'connected',
    connecting: 'connecting',
    disconnected: 'disconnected',
};

const normalizeState = (rawState) => {
    const key = String(rawState || '').toLowerCase();
    return STATE_MAP[key] || (key || 'disconnected');
};

module.exports = {
    normalizeState,
};
