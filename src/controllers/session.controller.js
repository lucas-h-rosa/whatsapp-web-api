const QRCode = require('qrcode');
const { whatsappService } = require('../services/whatsapp.service');
const config = require('../config/env');
const { normalizeState } = require('../utils/waState');

const status = async (req, res, next) => {
    try {
        const currentState = await whatsappService.getState();
        const state = normalizeState(currentState);
        const statusInfo = whatsappService.getStatus();
        if (whatsappService.isReady() && state === 'connected') {
            const info = whatsappService.getInfo();
            return res.json({ status: 'connected', number: info?.phone || null, info, state });
        }
        if (statusInfo.qrAvailable) {
            return res.json({ status: 'waiting', state });
        }
        if (statusInfo.authenticated) {
            return res.json({ status: 'connecting', state });
        }
        return res.json({ status: 'disconnected', state });
    } catch (err) {
        return next(err);
    }
};

const qr = async (req, res, next) => {
    try {
        const currentState = await whatsappService.getState();
        const state = normalizeState(currentState);
        if (whatsappService.isReady() && state === 'connected') {
            return res.json({ status: 'connected', message: 'Client is already connected.' });
        }

        const qrCodeData = whatsappService.getQrCode();
        if (!qrCodeData) {
            return res.json({ status: 'waiting', message: 'QR code not generated yet.' });
        }

        const qrCodeImage = await QRCode.toDataURL(qrCodeData);
        const base64Data = qrCodeImage.replace(/^data:image\/png;base64,/, '');
        const imgBuffer = Buffer.from(base64Data, 'base64');

        res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': imgBuffer.length,
        });
        return res.end(imgBuffer);
    } catch (err) {
        return next(err);
    }
};

const disconnect = async (req, res, next) => {
    try {
        await whatsappService.logoutAndRestart();
        return res.json({ status: 'success', message: 'Disconnected successfully.' });
    } catch (err) {
        return next(err);
    }
};

const logout = async (req, res, next) => {
    try {
        await whatsappService.logoutAndRestart();
        return res.json({ status: 'success', message: 'Logged out and client restarted.' });
    } catch (err) {
        return next(err);
    }
};

const start = async (req, res, next) => {
    try {
        await whatsappService.start();
        return res.json({ status: 'success', message: 'Initialization triggered.' });
    } catch (err) {
        return next(err);
    }
};

const stop = async (req, res, next) => {
    try {
        const clearSession = !!(req.body && req.body.clearSession);
        await whatsappService.stop({ clearSession });
        return res.json({ status: 'success', message: 'Client stopped.', cleared: clearSession });
    } catch (err) {
        return next(err);
    }
};

const reconnect = async (req, res, next) => {
    try {
        await whatsappService.reconnect();
        return res.json({ status: 'success', message: 'Reconnection started.' });
    } catch (err) {
        return next(err);
    }
};

const clearConnections = async (req, res, next) => {
    try {
        const providedPassword = (req.body && req.body.password) ? String(req.body.password) : '';
        const envPassword = config.clearConnectionsPassword ? String(config.clearConnectionsPassword) : '';

        if (!envPassword) {
            return res.status(500).json({ status: 'error', message: 'Clear-connections password not configured.' });
        }

        if (providedPassword !== envPassword) {
            return res.status(401).json({ status: 'error', message: 'Invalid password.' });
        }

        await whatsappService.clearConnections();
        return res.status(200).json({ status: 'success', message: 'Connections cleared successfully.' });
    } catch (err) {
        return next(err);
    }
};

const pairingCode = async (req, res, next) => {
    try {
        const phoneNumber = (req.body && req.body.phoneNumber) ? String(req.body.phoneNumber) : '';
        if (!phoneNumber) {
            return res.status(400).json({ status: 'error', message: 'phoneNumber is required.' });
        }
        const client = whatsappService.getClient();
        const code = await client.requestPairingCode(phoneNumber);
        return res.json({ status: 'success', code });
    } catch (err) {
        return next(err);
    }
};

const info = async (req, res, next) => {
    try {
        return res.json({ status: 'success', info: whatsappService.getInfo() });
    } catch (err) {
        return next(err);
    }
};

const health = (req, res) => {
    return res.json({ status: 'ok' });
};

module.exports = {
    status,
    qr,
    disconnect,
    logout,
    start,
    stop,
    reconnect,
    clearConnections,
    pairingCode,
    info,
    health,
};
