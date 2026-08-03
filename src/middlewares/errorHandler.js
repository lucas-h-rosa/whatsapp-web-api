// Handler de erro central do Express: qualquer `next(err)` chamado pelos
// controllers cai aqui. Precisa ser o ultimo middleware registrado em
// app.js e manter a assinatura de 4 argumentos (err, req, res, next) - e
// assim que o Express reconhece um error handler.
const logger = require('../utils/logger');
const { isOpaqueEvaluationError, describeOpaqueEvaluationError } = require('../utils/waState');

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    const rawMessage = err.message || 'Internal error.';

    // Rede de seguranca central: qualquer controller que deixe escapar um
    // erro opaco do Puppeteer/WhatsApp Web (nao so o de envio de mensagens,
    // que ja tem um tratamento mais especifico) cai aqui com uma mensagem
    // acionavel em vez do trecho cru de 1-2 caracteres.
    if (isOpaqueEvaluationError(rawMessage)) {
        logger.warn('[API]', `Erro opaco da pagina do WhatsApp Web ("${rawMessage}") em ${req.method} ${req.originalUrl}.`);
        const message = describeOpaqueEvaluationError(rawMessage);
        return res.status(status).json({ status: 'error', message });
    }

    logger.error('[API]', `Erro: ${req.method} ${req.originalUrl} -> ${status} (${rawMessage})`);
    return res.status(status).json({ status: 'error', message: rawMessage });
};

module.exports = {
    errorHandler,
};
