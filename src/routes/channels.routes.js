// Rotas de canais (WhatsApp Channels): listar, criar, seguir/deixar de
// seguir e buscar. Montadas em /api/channels.
const express = require('express');
const channels = require('../controllers/channels.controller');

const router = express.Router();

router.get('/', channels.list);
router.post('/', channels.create);
router.delete('/:id', channels.remove);
router.post('/:id/follow', channels.follow);
router.post('/:id/unfollow', channels.unfollow);
router.get('/search', channels.search);
router.post('/search', channels.search);

module.exports = router;
