// Controller de rotulos (labels do WhatsApp Business): listar rotulos e
// associa-los/desassocia-los de conversas. So existe em contas WhatsApp
// Business - numa conta comum, os endpoints GET simplesmente devolvem listas
// vazias (nenhum rotulo nunca chega via evento) e as mutacoes falham com o
// erro que o proprio WhatsApp retornar.
//
// Assim como chats/contatos, rotulos e suas associacoes vem da store local
// (ver src/store/whatsappStore.js), populada pelos eventos labels.edit e
// labels.association - o Baileys nao tem um RPC de "me devolva todos os
// rotulos". As mutacoes (addChatLabel/removeChatLabel) sao chamadas ao vivo;
// a store se atualiza sozinha quando o evento de confirmacao chega.
const { requireReadyClient } = require('../utils/client');
const store = require('../store/whatsappStore');

const serializeLabel = (label) => ({
    id: label.id,
    name: label.name,
    color: label.color,
    predefinedId: label.predefined_id || null,
});

// GET /api/labels
const list = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const labels = store.listLabels();
        return res.json({ status: 'success', labels: labels.map(serializeLabel) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/labels/:id
const getLabel = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const label = store.getLabel(id);
        if (!label) return res.status(404).json({ status: 'error', message: 'Label not found.' });
        return res.json({ status: 'success', label: serializeLabel(label) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/labels/:id/chats
const getLabelChats = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const chats = store.getChatsForLabel(id);
        return res.json({ status: 'success', chats: chats.map((chat) => ({ id: chat.jid, name: chat.name })) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/labels/chat/:chatId
const getChatLabels = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { chatId } = req.params;
        const labels = store.getLabelsForChat(chatId);
        return res.json({ status: 'success', labels: labels.map(serializeLabel) });
    } catch (err) {
        return next(err);
    }
};

// PUT /api/labels/chats/:chatId - substitui o conjunto de rotulos do chat
// pela lista enviada em labelIds (calcula o que precisa entrar/sair e chama
// addChatLabel/removeChatLabel so para a diferenca).
const saveChatLabels = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { chatId } = req.params;
        const desiredIds = new Set((Array.isArray(req.body.labelIds) ? req.body.labelIds : []).map(String));
        const currentIds = new Set(store.getLabelsForChat(chatId).map((label) => label.id));

        for (const labelId of desiredIds) {
            if (!currentIds.has(labelId)) await client.addChatLabel(chatId, labelId);
        }
        for (const labelId of currentIds) {
            if (!desiredIds.has(labelId)) await client.removeChatLabel(chatId, labelId);
        }
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    list,
    getLabel,
    getLabelChats,
    getChatLabels,
    saveChatLabels,
};
