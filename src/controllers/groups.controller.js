const { normalizePhoneNumber } = require('../utils/phone');
const { requireReadyClient } = require('../utils/client');

// Controller de grupos: criar/entrar, gerenciar participantes, assunto,
// descricao, convite e configuracoes. Ao contrario de chats/contatos,
// metadados de grupo (participantes, assunto, descricao) sao consultados ao
// vivo via groupMetadata()/groupFetchAllParticipating() - o WhatsApp tem um
// RPC de verdade para isso, entao nao depende da store local.

const toIdList = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
    return [];
};

const toParticipantIds = (list) =>
    toIdList(list)
        .map((p) => {
            if (p.endsWith('@s.whatsapp.net') || p.endsWith('@g.us')) return p;
            const number = normalizePhoneNumber(p);
            return number ? `${number}@s.whatsapp.net` : null;
        })
        .filter(Boolean);

// Confere que o JID existe e e mesmo um grupo antes de qualquer operacao
// especifica (adicionar participante, mudar assunto etc.) - groupMetadata
// rejeita para um JID que nao e grupo, entao so precisamos traduzir isso
// para um 404 consistente com o resto da API.
const requireGroupMetadata = async (client, id) => {
    try {
        return await client.groupMetadata(id);
    } catch (err) {
        const error = new Error('Group not found.');
        error.status = 404;
        throw error;
    }
};

// POST /api/groups/create
const createGroup = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { title, participants } = req.body;
        if (!title) return res.status(400).json({ status: 'error', message: 'title is required.' });
        const ids = toParticipantIds(participants);
        const result = await client.groupCreate(title, ids);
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
        await requireGroupMetadata(client, id);
        const result = await client.groupParticipantsUpdate(id, ids, 'add');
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
        await requireGroupMetadata(client, id);
        const result = await client.groupParticipantsUpdate(id, ids, 'remove');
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
        await requireGroupMetadata(client, id);
        const result = await client.groupParticipantsUpdate(id, ids, 'promote');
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
        await requireGroupMetadata(client, id);
        const result = await client.groupParticipantsUpdate(id, ids, 'demote');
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
        await requireGroupMetadata(client, id);
        await client.groupUpdateSubject(id, title);
        return res.json({ status: 'success' });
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
        await requireGroupMetadata(client, id);
        await client.groupUpdateDescription(id, text || '');
        return res.json({ status: 'success' });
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
        await requireGroupMetadata(client, id);
        const code = await client.groupInviteCode(id);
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
        await requireGroupMetadata(client, id);
        const code = await client.groupRevokeInvite(id);
        return res.json({ status: 'success', inviteCode: code, link: `https://chat.whatsapp.com/${code}` });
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
        const groupId = await client.groupAcceptInvite(code);
        return res.json({ status: 'success', groupId: groupId || null });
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
        await requireGroupMetadata(client, id);
        if (addMembersAdminsOnly !== undefined) {
            await client.groupMemberAddMode(id, addMembersAdminsOnly ? 'admin_add' : 'all_member_add');
        }
        if (messagesAdminsOnly !== undefined) {
            await client.groupSettingUpdate(id, messagesAdminsOnly ? 'announcement' : 'not_announcement');
        }
        if (infoAdminsOnly !== undefined) {
            await client.groupSettingUpdate(id, infoAdminsOnly ? 'locked' : 'unlocked');
        }
        return res.json({ status: 'success' });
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
        await requireGroupMetadata(client, id);
        await client.groupLeave(id);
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
        const metadata = await requireGroupMetadata(client, id);
        return res.json({ status: 'success', participants: metadata.participants || [] });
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
        const url = await client.profilePictureUrl(id, 'image');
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
        await requireGroupMetadata(client, id);
        if (!req.files?.file && !req.body?.mediaUrl) {
            return res.status(400).json({ status: 'error', message: 'file or mediaUrl is required.' });
        }
        const upload = req.files?.file ? req.files.file.data : { url: String(req.body.mediaUrl) };
        await client.updateProfilePicture(id, upload);
        return res.json({ status: 'success' });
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
        await requireGroupMetadata(client, id);
        await client.removeProfilePicture(id);
        return res.json({ status: 'success' });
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
