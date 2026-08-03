// Controller de rotulos (labels do WhatsApp Business): listar rotulos e
// associa-los/desassocia-los de conversas.
const { requireReadyClient } = require('../utils/client');

// GET /api/labels
const list = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const labels = await client.getLabels();
        return res.json({ status: 'success', labels });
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
        const label = await client.getLabelById(id);
        if (!label) return res.status(404).json({ status: 'error', message: 'Label not found.' });
        return res.json({ status: 'success', label });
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
        const chats = await client.getChatsByLabelId(id);
        return res.json({ status: 'success', chats });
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
        const labels = await client.getChatLabels(chatId);
        return res.json({ status: 'success', labels });
    } catch (err) {
        return next(err);
    }
};

// PUT /api/labels/chats/:chatId - substitui o conjunto de rotulos do chat
// pela lista enviada em labelIds.
const saveChatLabels = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { chatId } = req.params;
        const labelIds = Array.isArray(req.body.labelIds) ? req.body.labelIds : [];
        await client.addOrRemoveLabels(labelIds, [chatId]);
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
