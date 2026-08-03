// Rotas de perfil: dados, nome, recado (status) e foto da conta conectada.
// Montadas em /api/profile.
const express = require('express');
const profileController = require('../controllers/profile.controller');

const router = express.Router();

router.get('/', profileController.getProfile);
router.post('/name', profileController.setName);
router.post('/status', profileController.setStatusMessage);
router.post('/picture', profileController.setPicture);
router.delete('/picture', profileController.removePicture);

module.exports = router;
