const { requireReadyClient } = require('../utils/client');

const list = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const channels = await client.getChannels();
        return res.json({ status: 'success', channels });
    } catch (err) {
        return next(err);
    }
};

const create = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { title, description, callType } = req.body;
        if (!title) return res.status(400).json({ status: 'error', message: 'title is required.' });
        const options = {};
        if (description) options.description = description;
        if (callType) options.callType = callType;
        const result = await client.createChannel(title, options);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

const remove = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ok = await client.deleteChannel(id);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

const follow = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ok = await client.subscribeToChannel(id);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

const unfollow = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ok = await client.unsubscribeFromChannel(id);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

const search = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const query = req.body?.query || req.query?.query;
        if (!query) return res.status(400).json({ status: 'error', message: 'query is required.' });
        const result = await client.searchChannels({ text: query, limit: 20 });
        return res.json({ status: 'success', channels: result });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    list,
    create,
    remove,
    follow,
    unfollow,
    search,
};
