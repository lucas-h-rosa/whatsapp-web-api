// Rotas de mensagens: envio, acoes sobre mensagens existentes (responder,
// encaminhar, reagir, editar, apagar, fixar) e consultas. Montadas em /api/messages.
const express = require('express');
const messages = require('../controllers/messages.controller');

const router = express.Router();

router.post('/send', messages.sendMessage);
router.post('/', messages.sendMessage);
router.post('/reply', messages.replyMessage);
router.post('/forward', messages.forwardMessage);
router.post('/react', messages.reactToMessage);
router.post('/delete', messages.deleteMessage);
router.post('/mark-read', messages.markRead);
router.post('/mark-unread', messages.markUnread);
router.post('/typing', messages.setTypingPresence);
router.get('/search', messages.searchMessages);
router.get('/chat/:chatId', messages.getChatMessages);
router.get('/message/:id', messages.getMessage);
router.get('/message/:id/media', messages.downloadMedia);
router.post('/star', messages.starMessage);
router.post('/unstar', messages.unstarMessage);
router.post('/edit', messages.editMessage);
router.post('/pin', messages.pinMessage);
router.post('/unpin', messages.unpinMessage);
router.post('/poll/vote', messages.votePoll);
router.get('/poll/:messageId/votes', messages.getPollVotes);

module.exports = router;
