// Rotas de grupos: criar/entrar, gerenciar participantes e configuracoes.
// Montadas em /api/groups.
const express = require('express');
const groups = require('../controllers/groups.controller');

const router = express.Router();

router.post('/create', groups.createGroup);
router.post('/join/:code', groups.joinByCode);

router.post('/:id/add', groups.addParticipants);
router.post('/:id/remove', groups.removeParticipants);
router.post('/:id/promote', groups.promoteParticipants);
router.post('/:id/demote', groups.demoteParticipants);
router.post('/:id/subject', groups.setSubject);
router.post('/:id/description', groups.setDescription);
router.get('/:id/invite', groups.getInvite);
router.post('/:id/revoke-invite', groups.revokeInvite);
router.post('/:id/settings', groups.configureGroup);
router.post('/:id/leave', groups.leaveGroup);
router.get('/:id/participants', groups.getParticipants);
router.get('/:id/picture', groups.getGroupPicture);
router.post('/:id/picture', groups.setGroupPicture);
router.delete('/:id/picture', groups.removeGroupPicture);

module.exports = router;
