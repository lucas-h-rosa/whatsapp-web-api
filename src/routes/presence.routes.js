const express = require('express');
const presenceController = require('../controllers/presence.controller');

const router = express.Router();

router.post('/', presenceController.setPresence);

module.exports = router;
