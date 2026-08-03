// Rota de presenca: define o status online/offline da conta conectada.
// Montada em /api/presence.
const express = require('express');
const presenceController = require('../controllers/presence.controller');

const router = express.Router();

router.post('/', presenceController.setPresence);

module.exports = router;
