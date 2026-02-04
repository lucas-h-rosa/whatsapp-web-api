const express = require('express');
const labelsController = require('../controllers/labels.controller');

const router = express.Router();

router.get('/', labelsController.list);
router.get('/:id', labelsController.getLabel);
router.get('/:id/chats', labelsController.getLabelChats);
router.get('/chat/:chatId', labelsController.getChatLabels);
router.put('/chats/:chatId', labelsController.saveChatLabels);

module.exports = router;
