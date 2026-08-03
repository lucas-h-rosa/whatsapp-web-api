// Guarda reutilizada por praticamente todo controller que precisa falar
// com o WhatsApp: valida que o cliente existe e esta no estado esperado
// antes de deixar a rota prosseguir, devolvendo 503/500 already-formatado
// quando nao esta.
const { whatsappService } = require('../services/whatsapp.service');

// Guarda comum a quase todos os controllers: sem isso cada rota teria que
// repetir a checagem de estado do cliente WhatsApp antes de usar a lib.
const requireReadyClient = async (res, { requiredState = 'CONNECTED' } = {}) => {
    try {
        const client = whatsappService.getClient();
        const state = await whatsappService.getState();
        if (!whatsappService.isReady() || (requiredState && state !== requiredState)) {
            res.status(503).json({ status: 'error', message: 'Client is not ready or connected.' });
            return null;
        }
        return client;
    } catch (err) {
        res.status(500).json({ status: 'error', message: 'Client not initialized.' });
        return null;
    }
};

module.exports = {
    requireReadyClient,
};
