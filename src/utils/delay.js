// Promise de espera simples, usada para espacar envios em lote
// (config.sendDelayMs) e evitar disparar mensagens rapido demais.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = {
    wait,
};
