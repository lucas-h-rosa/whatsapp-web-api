const { requireReadyClient } = require('../utils/client');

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
