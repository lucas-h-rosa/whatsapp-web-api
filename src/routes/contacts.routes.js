// Rotas de contatos: listar, consultar detalhes/foto/"sobre" e bloquear.
// Montadas em /api/contacts.
const express = require('express');
const contacts = require('../controllers/contacts.controller');

const router = express.Router();

// rotas fixas (/blocked, /number/:number) vem antes de /:id para nao serem
// interpretadas como um id de contato pelo Express
router.get('/', contacts.listContacts);
router.get('/blocked', contacts.getBlockedContacts);
router.get('/number/:number', contacts.getIdByNumber);
router.get('/:id', contacts.getContact);
router.get('/:id/profile-pic', contacts.getContactPicture);
router.get('/:id/about', contacts.getContactAbout);
router.post('/:id/block', contacts.blockContact);
router.post('/:id/unblock', contacts.unblockContact);

module.exports = router;
