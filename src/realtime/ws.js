// Servidor WebSocket "sem rota": qualquer cliente conectado recebe o mesmo
// broadcast (o dashboard e o unico consumidor hoje, mas nada impede varias
// abas abertas ao mesmo tempo). Reusa o mesmo allowlist de IP das rotas
// HTTP para manter as duas superficies protegidas da mesma forma.
const WebSocket = require('ws');
const { extractIp, isAllowedIp } = require('../middlewares/ipAllowlist');
const { normalizeState } = require('../utils/waState');

const createWebSocketServer = ({ server, allowedIps, whatsappService }) => {
    const wss = new WebSocket.Server({ server });

    const broadcast = (payload) => {
        const message = JSON.stringify(payload);
        wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
                client.send(message);
            }
        });
    };

    wss.on('connection', (ws, req) => {
        const clientIp = extractIp(req);
        if (!isAllowedIp(clientIp, allowedIps)) {
            ws.terminate();
            return;
        }

        const statusData = whatsappService.getStatus();
        // enquanto ha QR disponivel e o cliente ainda nao autenticou, tratamos como "waiting"
        // mesmo que o estado bruto da lib ainda nao reflita isso
        const state = (statusData.qrAvailable && !statusData.authenticated)
            ? 'waiting'
            : normalizeState(statusData.state);
        ws.send(JSON.stringify({
            type: 'status',
            data: {
                ...statusData,
                state,
            },
        }));

        const qr = whatsappService.getQrCode();
        if (qr) {
            ws.send(JSON.stringify({ type: 'qr', data: qr }));
        }
    });

    whatsappService.on('qr', (qr) => {
        broadcast({ type: 'qr', data: qr });
    });

    whatsappService.on('authenticated', () => {
        broadcast({ type: 'authenticated' });
    });

    whatsappService.on('ready', () => {
        broadcast({ type: 'ready' });
    });

    whatsappService.on('disconnected', () => {
        broadcast({ type: 'disconnected' });
    });

    whatsappService.on('state', (state) => {
        broadcast({ type: 'state', data: normalizeState(state) });
    });

    whatsappService.on('loading', (payload) => {
        broadcast({ type: 'loading', data: payload });
    });

    return wss;
};

module.exports = {
    createWebSocketServer,
};
