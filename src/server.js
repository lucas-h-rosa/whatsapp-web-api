// Ponto de entrada do processo: sobe o HTTP server, o WebSocket, a store
// local (SQLite) e o cliente Baileys, alem de instalar as redes de seguranca
// de nivel de processo (encerramento gracioso e captura de erros nao
// tratados) descritas abaixo.
const http = require('http');
const app = require('./app');
const config = require('./config/env');
const { whatsappService } = require('./services/whatsapp.service');
const store = require('./store/whatsappStore');
const { createWebSocketServer } = require('./realtime/ws');
const logger = require('./utils/logger');

const TAG = '[Server]';

// Rede de seguranca generica: qualquer promise rejeitada ou excecao que
// escape de um handler async (nosso ou de alguma dependencia) so e logada em
// vez de derrubar o processo inteiro.
process.on('unhandledRejection', (reason) => {
    logger.error(TAG, 'Promise rejeitada sem tratamento (processo mantido no ar):', reason);
});
process.on('uncaughtException', (err) => {
    logger.error(TAG, 'Excecao nao capturada (processo mantido no ar):', err);
});

store.init(config.dbPath);

const server = http.createServer(app);
createWebSocketServer({ server, allowedIps: config.allowedIps, whatsappService });

whatsappService.init().catch((err) => {
    logger.error(TAG, 'Erro ao inicializar o cliente do WhatsApp:', err);
});

server.listen(config.port, () => {
    logger.info(TAG, `API rodando em http://localhost:${config.port}`);
});

server.on('error', (err) => {
    logger.error(TAG, 'Erro no servidor HTTP:', err);
});

// Encerramento gracioso: fecha o socket do Baileys e a store antes do
// processo morrer.
const shutdown = (signal) => {
    logger.info(TAG, `Sinal ${signal} recebido, encerrando...`);
    server.close(() => process.exit(0));
    whatsappService.stop().finally(() => {
        store.close();
        process.exit(0);
    });
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
