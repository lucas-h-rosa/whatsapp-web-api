const http = require('http');
const app = require('./app');
const config = require('./config/env');
const { whatsappService } = require('./services/whatsapp.service');
const { createWebSocketServer } = require('./realtime/ws');

const server = http.createServer(app);
createWebSocketServer({ server, allowedIps: config.allowedIps, whatsappService });

whatsappService.init().catch((err) => {
    console.error('[Server] Error initializing WhatsApp client:', err);
});

server.listen(config.port, () => {
    console.log(`[Server] API running at http://localhost:${config.port}`);
});

server.on('error', (err) => {
    console.error('[Server] HTTP server error:', err);
});

// encerramento gracioso: garante que o browser do Puppeteer seja fechado
// antes do processo morrer (evita instancias orfas do Chrome em deploys/restarts)
const shutdown = (signal) => {
    console.log(`[Server] Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    whatsappService.stop().finally(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
