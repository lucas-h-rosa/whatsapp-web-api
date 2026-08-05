// Controller de presenca: define o status online/offline da conta conectada
// (visivel para os contatos como "online agora"). Presenca por chat
// especifico (indicador de "digitando...") fica em
// messages.controller.js#setTypingPresence.
const { requireReadyClient } = require('../utils/client');

// POST /api/presence
const setPresence = async (req, res, next) => {
    try {
        // presenca online/offline nao exige um estado especifico da conexao,
        // so que o client ja tenha sido inicializado
        const client = await requireReadyClient(res, { requiredState: null });
        if (!client) return;

        const action = (req.body?.action || '').toLowerCase();
        switch (action) {
            case 'online':
                await client.sendPresenceUpdate('available');
                return res.json({ status: 'success' });
            case 'offline':
                await client.sendPresenceUpdate('unavailable');
                return res.json({ status: 'success' });
            default:
                return res.status(400).json({ status: 'error', message: 'action must be "online" or "offline".' });
        }
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    setPresence,
};
