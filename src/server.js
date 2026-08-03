// Ponto de entrada do processo: sobe o HTTP server, o WebSocket e o cliente
// whatsapp-web.js, alem de instalar as redes de seguranca de nivel de
// processo (encerramento gracioso e captura de erros nao tratados) descritas
// abaixo.
const http = require('http');
const app = require('./app');
const config = require('./config/env');
const { whatsappService } = require('./services/whatsapp.service');
const { createWebSocketServer } = require('./realtime/ws');
const logger = require('./utils/logger');

const TAG = '[Server]';

// A whatsapp-web.js as vezes dispara `authStrategy.logout()` internamente
// (dentro de um listener de evento do Puppeteer, fora do nosso codigo) quando
// o WhatsApp e desconectado no celular. Se essa chamada rejeitar - no Windows
// isso acontece com frequencia, com EBUSY/EPERM ao apagar arquivos de sessao
// que o Chromium ainda tem abertos -, a promise rejeitada nao tem ninguem
// para tratar e o processo inteiro cai. A sessao se recupera sozinha (um novo
// QR Code e gerado logo em seguida), entao aqui so registramos o erro em vez
// de deixar o servidor morrer por causa de uma falha de limpeza de arquivo.
process.on('unhandledRejection', (reason) => {
    logger.error(TAG, 'Promise rejeitada sem tratamento (processo mantido no ar):', reason);
});
process.on('uncaughtException', (err) => {
    logger.error(TAG, 'Excecao nao capturada (processo mantido no ar):', err);
});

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

// Encerramento gracioso: garante que o navegador do Puppeteer seja fechado
// antes do processo morrer (evita instancias orfas do Chrome em deploys/restarts).
const shutdown = (signal) => {
    logger.info(TAG, `Sinal ${signal} recebido, encerrando...`);
    server.close(() => process.exit(0));
    whatsappService.stop().finally(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
