const { normalizePhoneNumber } = require('../utils/phone');
const { requireReadyClient } = require('../utils/client');

// Controller de contatos: listar, consultar detalhes/foto/"sobre",
// bloquear/desbloquear e resolver numero de telefone -> id do WhatsApp.

const serializeContact = (contact) => ({
    id: contact.id?._serialized || contact.id || null,
    number: contact.number,
    name: contact.name,
    pushname: contact.pushname,
    shortName: contact.shortName,
    isBusiness: contact.isBusiness,
    isEnterprise: contact.isEnterprise,
    isMyContact: contact.isMyContact,
});

// GET /api/contacts
const listContacts = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const contacts = await client.getContacts();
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
        const contact = await client.getContactById(id);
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
        const url = await client.getProfilePicUrl(id);
        return res.json({ status: 'success', url: url || null });
    } catch (err) {
        return next(err);
    }
};

// GET /api/contacts/number/:number - util antes de enviar mensagem: confirma
// se o numero tem WhatsApp e devolve o id de chat correspondente.
const getIdByNumber = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { number } = req.params;
        const normalized = normalizePhoneNumber(number);
        const result = await client.getNumberId(normalized);
        if (!result) return res.status(404).json({ status: 'error', message: 'Number is not registered on WhatsApp.' });
        return res.json({ status: 'success', contactId: result._serialized, server: result.server, user: result.user });
    } catch (err) {
        return next(err);
    }
};

// GET /api/contacts/blocked
const getBlockedContacts = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const blockedList = await client.getBlockedContacts();
        return res.json({ status: 'success', contacts: blockedList.map(serializeContact) });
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
        const about = await client.getContactById(id).then((c) => c?.getAbout());
        return res.json({ status: 'success', about: about || null });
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
        const contact = await client.getContactById(id);
        if (!contact) return res.status(404).json({ status: 'error', message: 'Contact not found.' });
        await contact.block();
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
        const contact = await client.getContactById(id);
        if (!contact) return res.status(404).json({ status: 'error', message: 'Contact not found.' });
        await contact.unblock();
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
