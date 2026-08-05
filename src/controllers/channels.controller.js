// Controller de canais (WhatsApp Channels/newsletters): listar, criar,
// seguir/deixar de seguir. O Baileys expoe essa API sob o nome "newsletter"
// (nome interno do WhatsApp para canal) e e a parte mais nova/menos estavel
// do pacote - funcoes que nao existem de forma confiavel na versao instalada
// (busca de canais publicos) retornam 501 em vez de fingir que funcionam.
const { requireReadyClient } = require('../utils/client');
const store = require('../store/whatsappStore');

// GET /api/channels - canais seguidos aparecem como chats com JID
// terminando em @newsletter; nao ha um RPC dedicado de "listar meus canais".
const list = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const channels = store.listChats().filter((chat) => chat.jid.endsWith('@newsletter'));
        return res.json({ status: 'success', channels: channels.map((chat) => ({ id: chat.jid, name: chat.name })) });
    } catch (err) {
        return next(err);
    }
};

// POST /api/channels
const create = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { title, description } = req.body;
        if (!title) return res.status(400).json({ status: 'error', message: 'title is required.' });
        const result = await client.newsletterCreate(title, description);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// DELETE /api/channels/:id - so funciona se a conta conectada for dona do canal.
const remove = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.newsletterDelete(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/channels/:id/follow
const follow = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.newsletterFollow(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/channels/:id/unfollow
const unfollow = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.newsletterUnfollow(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// GET/POST /api/channels/search - busca de canais publicos nao esta
// disponivel de forma confiavel na versao instalada do Baileys.
const search = async (req, res) => {
    return res.status(501).json({
        status: 'error',
        message: 'Public channel search is not supported by the installed Baileys version.',
    });
};

module.exports = {
    list,
    create,
    remove,
    follow,
    unfollow,
    search,
};
