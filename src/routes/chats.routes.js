// Rotas de conversas: listar, detalhar e acoes de organizacao (fixar,
// arquivar, silenciar). Montadas em /api/chats.
const express = require('express');
const chats = require('../controllers/chats.controller');

const router = express.Router();

router.get('/', chats.listChats);
router.get('/:id', chats.getChat);
router.post('/:id/pin', chats.pinChat);
router.post('/:id/unpin', chats.unpinChat);
router.post('/:id/archive', chats.archiveChat);
router.post('/:id/unarchive', chats.unarchiveChat);
router.post('/:id/mute', chats.muteChat);
router.post('/:id/unmute', chats.unmuteChat);
router.get('/:id/picture', chats.getChatPicture);
router.delete('/:id', chats.deleteChat);

module.exports = router;
