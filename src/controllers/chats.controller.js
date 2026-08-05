// Controller de conversas: listar, detalhar e acoes de organizacao (fixar,
// arquivar, silenciar, foto).
//
// list/get vem da store local (ver src/store/whatsappStore.js) - o Baileys
// nao tem um RPC de "me devolva todos os meus chats", so eventos push que a
// aplicacao ja vem persistindo (chats.upsert/update, messaging-history.set).
const { requireReadyClient } = require('../utils/client');
const store = require('../store/whatsappStore');

// Chats individuais nao tem nome proprio no protocolo do WhatsApp (isso so
// existe para grupos, via subject) - o nome de exibicao de uma pessoa vem do
// contato salvo/pushname dela, por isso o fallback abaixo.
const serializeChat = (chat) => {
    const contact = chat.is_group ? null : store.getContact(chat.jid);
    return {
        id: chat.jid,
        name: chat.name || contact?.name || contact?.notify || null,
        isGroup: !!chat.is_group,
        unreadCount: chat.unread_count,
        archived: !!chat.archived,
        pinned: !!chat.pinned,
        isMuted: !!chat.muted_until,
        muteExpiration: chat.muted_until || null,
    };
};

// GET /api/chats
const listChats = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const chats = store.listChats();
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
        const chat = store.getChat(id);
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
        await client.chatModify({ pin: true }, id);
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
        await client.chatModify({ pin: false }, id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/archive - chatModify pede as ultimas mensagens
// conhecidas do chat (ver src/store/whatsappStore.js getLastMessageKeys).
const archiveChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const lastMessages = store.getLastMessageKeys(id, 1);
        await client.chatModify({ archive: true, lastMessages }, id);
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
        const lastMessages = store.getLastMessageKeys(id, 1);
        await client.chatModify({ archive: false, lastMessages }, id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/chats/:id/mute - "until" opcional define ate quando silenciar;
// sem ele, silencia por 8 horas (padrao usado quando o WhatsApp nao recebe
// uma data especifica).
const muteChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const { until } = req.body;
        const unmuteDate = until ? new Date(until) : new Date(Date.now() + 8 * 60 * 60 * 1000);
        await client.chatModify({ mute: Math.floor(unmuteDate.getTime() / 1000) }, id);
        return res.json({ status: 'success' });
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
        await client.chatModify({ mute: null }, id);
        return res.json({ status: 'success' });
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
        const url = await client.profilePictureUrl(id, 'image');
        return res.json({ status: 'success', url: url || null });
    } catch (err) {
        return next(err);
    }
};

// DELETE /api/chats/:id - apaga a conversa (so localmente, como o "Apagar
// conversa" do app - nao existe "apagar para todos" um chat inteiro no
// protocolo do WhatsApp, so mensagem por mensagem). Remove tambem da store
// local, ja que o chat deixa de existir.
const deleteChat = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const lastMessages = store.getLastMessageKeys(id, 1);
        await client.chatModify({ delete: true, lastMessages }, id);
        store.deleteChat(id);
        return res.json({ status: 'success' });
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
    deleteChat,
};
