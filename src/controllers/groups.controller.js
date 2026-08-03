const { MessageMedia } = require('whatsapp-web.js');
const { normalizePhoneNumber } = require('../utils/phone');
const { requireReadyClient } = require('../utils/client');
const { saveFile, removeFile } = require('../utils/files');

// Controller de grupos: criar/entrar, gerenciar participantes, assunto,
// descricao, convite e configuracoes.

const toIdList = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
    return [];
};

const toParticipantIds = (list) =>
    toIdList(list)
        .map((p) => {
            if (p.endsWith('@c.us') || p.endsWith('@g.us')) return p;
            const number = normalizePhoneNumber(p);
            return number ? `${number}@c.us` : null;
        })
        .filter(Boolean);

// Confere que o chat existe e e mesmo um grupo antes de qualquer operacao
// especifica de grupo (adicionar participante, mudar assunto etc.) -
// evita que essas rotas sejam usadas por engano num chat individual.
const requireGroup = async (client, id) => {
    const chat = await client.getChatById(id);
    if (!chat || !chat.isGroup) {
        const error = new Error('Group not found.');
        error.status = 404;
        throw error;
    }
    return chat;
};

// POST /api/groups/create
const createGroup = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { title, participants } = req.body;
        if (!title) return res.status(400).json({ status: 'error', message: 'title is required.' });
        const ids = toParticipantIds(participants);
        const result = await client.createGroup(title, ids);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/add
const addParticipants = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ids = toParticipantIds(req.body.participants);
        if (ids.length === 0) return res.status(400).json({ status: 'error', message: 'participants is required.' });
        const group = await requireGroup(client, id);
        const result = await group.addParticipants(ids);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/remove
const removeParticipants = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ids = toParticipantIds(req.body.participants);
        if (ids.length === 0) return res.status(400).json({ status: 'error', message: 'participants is required.' });
        const group = await requireGroup(client, id);
        const result = await group.removeParticipants(ids);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/promote
const promoteParticipants = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ids = toParticipantIds(req.body.participants);
        if (ids.length === 0) return res.status(400).json({ status: 'error', message: 'participants is required.' });
        const group = await requireGroup(client, id);
        const result = await group.promoteParticipants(ids);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/demote
const demoteParticipants = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const ids = toParticipantIds(req.body.participants);
        if (ids.length === 0) return res.status(400).json({ status: 'error', message: 'participants is required.' });
        const group = await requireGroup(client, id);
        const result = await group.demoteParticipants(ids);
        return res.json({ status: 'success', result });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/subject
const setSubject = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const { title } = req.body;
        if (!title) return res.status(400).json({ status: 'error', message: 'title is required.' });
        const group = await requireGroup(client, id);
        const ok = await group.setSubject(title);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/description
const setDescription = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const { text } = req.body;
        const group = await requireGroup(client, id);
        const ok = await group.setDescription(text || '');
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

// GET /api/groups/:id/invite
const getInvite = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const group = await requireGroup(client, id);
        const code = await group.getInviteCode();
        return res.json({ status: 'success', inviteCode: code, link: `https://chat.whatsapp.com/${code}` });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/revoke-invite - invalida o codigo de convite atual e
// gera um novo (qualquer link antigo compartilhado deixa de funcionar).
const revokeInvite = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const group = await requireGroup(client, id);
        await group.revokeInvite();
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/join/:code
const joinByCode = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { code } = req.params;
        if (!code) return res.status(400).json({ status: 'error', message: 'code is required.' });
        const groupId = await client.acceptInvite(code);
        return res.json({ status: 'success', groupId });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/settings - so aplica as flags realmente enviadas no
// body, entao um settings parcial nao mexe nas demais configuracoes.
const configureGroup = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const { addMembersAdminsOnly, messagesAdminsOnly, infoAdminsOnly } = req.body;
        const group = await requireGroup(client, id);
        const results = {};
        if (addMembersAdminsOnly !== undefined) {
            results.addMembersAdminsOnly = await group.setAddMembersAdminsOnly(!!addMembersAdminsOnly);
        }
        if (messagesAdminsOnly !== undefined) {
            results.messagesAdminsOnly = await group.setMessagesAdminsOnly(!!messagesAdminsOnly);
        }
        if (infoAdminsOnly !== undefined) {
            results.infoAdminsOnly = await group.setInfoAdminsOnly(!!infoAdminsOnly);
        }
        return res.json({ status: 'success', results });
    } catch (err) {
        return next(err);
    }
};

// POST /api/groups/:id/leave
const leaveGroup = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const group = await requireGroup(client, id);
        await group.leave();
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// GET /api/groups/:id/participants
const getParticipants = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const group = await requireGroup(client, id);
        return res.json({ status: 'success', participants: group.participants || [] });
    } catch (err) {
        return next(err);
    }
};

// GET /api/groups/:id/picture
const getGroupPicture = async (req, res, next) => {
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

// POST /api/groups/:id/picture
const setGroupPicture = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const group = await requireGroup(client, id);
        if (!req.files?.file && !req.body?.mediaUrl) {
            return res.status(400).json({ status: 'error', message: 'file or mediaUrl is required.' });
        }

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
        const ok = await group.setPicture(media);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

// DELETE /api/groups/:id/picture
const removeGroupPicture = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const group = await requireGroup(client, id);
        const ok = await group.deletePicture();
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    createGroup,
    addParticipants,
    removeParticipants,
    promoteParticipants,
    demoteParticipants,
    setSubject,
    setDescription,
    getInvite,
    revokeInvite,
    joinByCode,
    configureGroup,
    leaveGroup,
    getParticipants,
    getGroupPicture,
    setGroupPicture,
    removeGroupPicture,
};
