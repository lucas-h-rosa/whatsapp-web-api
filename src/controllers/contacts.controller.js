const { normalizePhoneNumber } = require('../utils/phone');
const { requireReadyClient } = require('../utils/client');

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
