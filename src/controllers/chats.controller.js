// Controller de conversas: listar, detalhar e acoes de organizacao (fixar,
// arquivar, silenciar, foto).
const { requireReadyClient } = require('../utils/client');

// Reduz o objeto Chat da lib aos campos que o dashboard/API realmente usam,
// em vez de devolver a instancia inteira (que carrega metodos e referencias
// internas do Puppeteer, nao serializaveis em JSON de forma segura).
const serializeChat = (chat) => ({
    id: chat.id?._serialized || null,
    name: chat.name,
    isGroup: chat.isGroup,
    unreadCount: chat.unreadCount,
    archived: chat.archived,
    pinned: chat.pinned,
    isMuted: !!chat.isMuted,
    muteExpiration: chat.muteExpiration || null,
    isReadOnly: chat.isReadOnly,
});

// GET /api/chats
const listChats = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const chats = await client.getChats();
        return res.json({ status: 'success', chats: chats.map(serializeChat) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/chats/:id
const getChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const chat = await client.getChatById(id);
        if (!chat) return res.status(404).json({ status: 'error', message: 'Chat not found.' });
        return res.json({ status: 'success', chat: serializeChat(chat) });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/pin
const pinChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.pinChat(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/unpin
const unpinChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.unpinChat(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/archive
const archiveChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.archiveChat(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/unarchive
const unarchiveChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.unarchiveChat(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/mute - "until" opcional define ate quando silenciar;
// sem ele, a lib usa o padrao dela (silenciar indefinidamente).
const muteChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const { until } = req.body;
        const unmuteDate = until ? new Date(until) : undefined;
        const result = await client.muteChat(id, unmuteDate);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/unmute
const unmuteChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const result = await client.unmuteChat(id);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// GET /api/chats/:id/picture
const getChatPicture = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const url = await client.getProfilePicUrl(id);
        return res.json({ status: 'success', url: url || null });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    listChats,
    getChat,
    pinChat,
    unpinChat,
    archiveChat,
    unarchiveChat,
    muteChat,
    unmuteChat,
    getChatPicture,
};
