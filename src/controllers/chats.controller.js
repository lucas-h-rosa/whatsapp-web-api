// Controller de conversas: listar, detalhar e acoes de organizacao (fixar,
// arquivar, foto). Silenciar/dessilenciar foi removido (ver historico do
// git) - passava pela mesma colecao de sincronizacao de app-state
// (regular_high) que apresentou uma lacuna de chave nesta conta; o campo
// isMuted continua exposto na leitura (vem passivamente do evento de
// sincronizacao), so a acao de escrita foi retirada.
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

module.exports = {
    listChats,
    getChat,
    pinChat,
    unpinChat,
    archiveChat,
    unarchiveChat,
    getChatPicture,
};
