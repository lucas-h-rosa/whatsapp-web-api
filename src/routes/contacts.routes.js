const express = require('express');
const contacts = require('../controllers/contacts.controller');

const router = express.Router();

router.get('/', contacts.listContacts);
router.get('/blocked', contacts.getBlockedContacts);
router.get('/number/:number', contacts.getIdByNumber);
router.get('/:id', contacts.getContact);
router.get('/:id/profile-pic', contacts.getContactPicture);
router.get('/:id/about', contacts.getContactAbout);
router.post('/:id/block', contacts.blockContact);
router.post('/:id/unblock', contacts.unblockContact);

module.exports = router;
