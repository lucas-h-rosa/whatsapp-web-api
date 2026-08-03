const { MessageMedia } = require('whatsapp-web.js');
const { whatsappService } = require('../services/whatsapp.service');
const { requireReadyClient } = require('../utils/client');
const { saveFile, removeFile } = require('../utils/files');

// Controller de perfil: dados, nome de exibicao, recado (status) e foto da
// conta conectada.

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
        const ok = await client.setDisplayName(name);
        return res.json({ status: ok ? 'success' : 'error' });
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
        await client.setStatus(String(statusMessage));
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

        let media = null;
        if (req.files?.file) {
            const filePath = await saveFile(req.files.file);
            try {
                media = MessageMedia.fromFilePath(filePath);
            } finally {
                await removeFile(filePath);
            }
        } else if (req.body?.mediaUrl) {
            media = await MessageMedia.fromUrl(String(req.body.mediaUrl));
        }
        if (!media) return res.status(400).json({ status: 'error', message: 'file or mediaUrl is required.' });

        const ok = await client.setProfilePicture(media);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

// DELETE /api/profile/picture
const removePicture = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        await client.deleteProfilePicture();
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
