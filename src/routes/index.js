// Agrega todos os routers de recurso em um unico router, montado em /api
// por src/app.js (atras do middleware de API key).
const express = require('express');
const sessionRoutes = require('./session.routes');
const messagesRoutes = require('./messages.routes');
const chatsRoutes = require('./chats.routes');
const contactsRoutes = require('./contacts.routes');
const groupsRoutes = require('./groups.routes');
const channelsRoutes = require('./channels.routes');
const labelsRoutes = require('./labels.routes');
const profileRoutes = require('./profile.routes');
const presenceRoutes = require('./presence.routes');

const router = express.Router();

router.use('/', sessionRoutes);
router.use('/messages', messagesRoutes);
router.use('/chats', chatsRoutes);
router.use('/contacts', contactsRoutes);
router.use('/groups', groupsRoutes);
router.use('/channels', channelsRoutes);
router.use('/labels', labelsRoutes);
router.use('/profile', profileRoutes);
router.use('/presence', presenceRoutes);

module.exports = router;
