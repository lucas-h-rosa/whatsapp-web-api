// Controller de contatos: listar, consultar detalhes/foto/"sobre",
// bloquear/desbloquear e resolver numero de telefone -> JID do WhatsApp.
//
// list/get vem da store local (ver src/store/whatsappStore.js) - assim como
// chats, o Baileys nao tem um RPC de "me devolva todos os meus contatos", so
// eventos push (contacts.upsert/update) que a aplicacao ja vem persistindo.
const { normalizePhoneNumber } = require('../utils/phone');
const { requireReadyClient } = require('../utils/client');
const store = require('../store/whatsappStore');

const serializeContact = (contact) => ({
    id: contact.jid,
    name: contact.name,
    notify: contact.notify,
    isBusiness: !!contact.is_business,
});

// GET /api/contacts
const listContacts = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const contacts = store.listContacts();
        return res.json({ status: 'success', contacts: contacts.map(serializeContact) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/contacts/:id
const getContact = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const contact = store.getContact(id);
        if (!contact) return res.status(404).json({ status: 'error', message: 'Contact not found.' });
        return res.json({ status: 'success', contact: serializeContact(contact) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/contacts/:id/profile-pic
const getContactPicture = async (req, res, next) => {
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

// GET /api/contacts/number/:number - util antes de enviar mensagem: confirma
// se o numero tem WhatsApp e devolve o JID correspondente.
const getIdByNumber = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { number } = req.params;
        const normalized = normalizePhoneNumber(number);
        const [result] = (await client.onWhatsApp(normalized)) || [];
        if (!result || !result.exists) return res.status(404).json({ status: 'error', message: 'Number is not registered on WhatsApp.' });
        return res.json({ status: 'success', contactId: result.jid });
    } catch (err) {
        return next(err);
    }
};

// GET /api/contacts/blocked
const getBlockedContacts = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const blockedJids = (await client.fetchBlocklist()).filter(Boolean);
        const contacts = blockedJids.map((jid) => store.getContact(jid) || { jid, name: null, notify: null, is_business: 0 });
        return res.json({ status: 'success', contacts: contacts.map(serializeContact) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/contacts/:id/about
const getContactAbout = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        const [result] = (await client.fetchStatus(id)) || [];
        return res.json({ status: 'success', about: result?.status?.status || null });
    } catch (err) {
        return next(err);
    }
};

// POST /api/contacts/:id/block
const blockContact = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.updateBlockStatus(id, 'block');
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/contacts/:id/unblock
const unblockContact = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { id } = req.params;
        await client.updateBlockStatus(id, 'unblock');
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    listContacts,
    getContact,
    getContactPicture,
    getIdByNumber,
    getBlockedContacts,
    getContactAbout,
    blockContact,
    unblockContact,
};
