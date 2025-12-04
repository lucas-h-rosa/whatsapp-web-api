const express = require('express');
const sessionController = require('../controllers/session.controller');

const router = express.Router();

router.get('/status', sessionController.status);
router.get('/qr', sessionController.qr);
router.post('/disconnect', sessionController.disconnect);
router.get('/disconnect', sessionController.disconnect);
router.post('/logout', sessionController.logout);
router.post('/start', sessionController.start);
router.post('/stop', sessionController.stop);
router.post('/reconnect', sessionController.reconnect);
router.post('/clear-connections', sessionController.clearConnections);
router.post('/pairing-code', sessionController.pairingCode);
router.get('/info', sessionController.info);
router.get('/health', sessionController.health);

module.exports = router;
