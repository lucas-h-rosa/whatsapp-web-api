const { whatsappService } = require('../services/whatsapp.service');
const { requireReadyClient } = require('../utils/client');

// Controller de perfil: dados, nome de exibicao, recado (status) e foto da
// conta conectada. updateProfilePicture/removeProfilePicture sao as mesmas
// funcoes usadas para foto de grupo (groups.controller.js) - so muda o JID
// alvo, que aqui e sempre o da propria conta.

// GET /api/profile
const getProfile = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const info = whatsappService.getInfo();
        return res.json({ status: 'success', info });
    } catch (err) {
        return next(err);
    }
};

// POST /api/profile/name
const setName = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { name } = req.body;
        if (!name) return res.status(400).json({ status: 'error', message: 'name is required.' });
        await client.updateProfileName(name);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/profile/status - o "recado" do perfil, nao tem relacao com
// status de mensagem (ack) nem com o status da conexao.
const setStatusMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { statusMessage } = req.body;
        if (statusMessage === undefined) return res.status(400).json({ status: 'error', message: 'statusMessage is required.' });
        await client.updateProfileStatus(String(statusMessage));
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/profile/picture - aceita upload de arquivo ou mediaUrl.
const setPicture = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const upload = req.files?.file ? req.files.file.data : (req.body?.mediaUrl ? { url: String(req.body.mediaUrl) } : null);
        if (!upload) return res.status(400).json({ status: 'error', message: 'file or mediaUrl is required.' });

        await client.updateProfilePicture(client.user.id, upload);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// DELETE /api/profile/picture
const removePicture = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        await client.removeProfilePicture(client.user.id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    getProfile,
    setName,
    setStatusMessage,
    setPicture,
    removePicture,
};
