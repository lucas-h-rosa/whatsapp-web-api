// Handler de erro central do Express: qualquer `next(err)` chamado pelos
// controllers cai aqui. Precisa ser o ultimo middleware registrado em
// app.js e manter a assinatura de 4 argumentos (err, req, res, next) - e
// assim que o Express reconhece um error handler.
const logger = require('../utils/logger');

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    const rawMessage = err.message || 'Internal error.';

    logger.error('[API]', `Erro: ${req.method} ${req.originalUrl} -> ${status} (${rawMessage})`);
    return res.status(status).json({ status: 'error', message: rawMessage });
};

module.exports = {
    errorHandler,
};
