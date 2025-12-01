const { EventEmitter } = require('events');
const fs = require('fs');
const { Client, LocalAuth } = require('whatsapp-web.js');
const config = require('../config/env');

const logPrefix = '[WhatsApp]';
const now = () => new Date().toISOString();

// Centraliza o ciclo de vida do cliente whatsapp-web.js (um unico client por processo).
// Controllers e o WebSocket so enxergam este service, nunca a lib diretamente.
class WhatsAppService extends EventEmitter {
    constructor(options) {
        super();
        this.options = options;
        this.client = null;
        this.qrCode = null;
        this.authenticated = false;
        this.ready = false;
        this.lastState = 'DISCONNECTED';
        this.lastError = null;
    }

    createClient() {
        this.client = new Client({
            authStrategy: new LocalAuth({ dataPath: this.options.sessionPath }),
            puppeteer: this.options.puppeteer,
        });
        this.registerEvents();
    }

    registerEvents() {
        if (!this.client) return;
        this.client.removeAllListeners();

        this.client.on('qr', (qr) => {
            this.qrCode = qr;
            this.lastError = null;
            console.log(`${logPrefix} QR code generated at ${now()}.`);
            this.emit('qr', qr);
        });

        this.client.on('authenticated', () => {
            this.authenticated = true;
            this.qrCode = null;
            this.lastError = null;
            console.log(`${logPrefix} Authenticated at ${now()}.`);
            this.emit('authenticated');
        });

        this.client.on('ready', async () => {
            this.ready = true;
            this.authenticated = true;
            this.qrCode = null;
            this.lastError = null;
            try {
                this.lastState = await this.client.getState();
            } catch (err) {
                this.lastState = 'CONNECTED';
            }
            console.log(`${logPrefix} Client ready at ${now()}.`);
            this.emit('ready');
            this.emit('state', this.lastState);
        });

        this.client.on('disconnected', (reason) => {
            this.ready = false;
            this.authenticated = false;
            this.qrCode = null;
            this.lastState = 'DISCONNECTED';
            console.warn(`${logPrefix} Disconnected at ${now()}. Reason: ${reason || 'not informed'}.`);
            this.emit('disconnected', reason);
        });

        this.client.on('auth_failure', (message) => {
            this.lastError = message;
            this.ready = false;
            this.authenticated = false;
            console.error(`${logPrefix} Authentication failure at ${now()}: ${message}`);
            this.emit('auth_failure', message);
        });

        this.client.on('change_state', (state) => {
            this.lastState = state;
            console.log(`${logPrefix} State changed to "${state}" at ${now()}.`);
            this.emit('state', state);
        });

        this.client.on('loading_screen', (percent, message) => {
            this.emit('loading', { percent, message });
        });
    }

    async init() {
        if (!this.client) {
            this.createClient();
        }
        await this.client.initialize();
    }

    getClient() {
        if (!this.client) {
            throw new Error('WhatsApp client not initialized.');
        }
        return this.client;
    }

    isReady() {
        return this.ready && this.authenticated;
    }

    getQrCode() {
        return this.qrCode;
    }

    async getState() {
        if (!this.client) return null;
        try {
            return await this.client.getState();
        } catch (err) {
            return this.lastState;
        }
    }

    getStatus() {
        return {
            authenticated: this.authenticated,
            ready: this.ready,
            state: this.lastState,
            qrAvailable: !!this.qrCode,
            lastError: this.lastError,
        };
    }

    getInfo() {
        if (!this.client || !this.client.info) return null;
        const info = this.client.info;
        return {
            wid: info.wid?._serialized,
            pushname: info.pushname,
            phone: info.wid?.user,
            platform: info.platform,
        };
    }

    // Compartilhado por disconnect/logout: destroi o client atual, apaga a sessao salva
    // em disco e sobe um client novo do zero (forca a geração de um QR code inedito).
    async logoutAndRestart() {
        if (this.client) {
            try {
                await this.client.logout();
            } catch (err) {
                // sessao pode ja estar invalida, seguimos para destruir o client mesmo assim
            }
            try {
                await this.client.destroy();
            } catch (err) {
                // ignore
            }
        }

        this.client = null;
        this.qrCode = null;
        this.authenticated = false;
        this.ready = false;
        this.lastState = 'DISCONNECTED';
        this.lastError = null;

        if (this.options.sessionPath) {
            fs.rmSync(this.options.sessionPath, { recursive: true, force: true });
        }

        this.createClient();
        await this.client.initialize();
    }

    async clearConnections() {
        if (this.client) {
            try {
                await this.client.logout();
            } catch (err) {
                // ignore
            }
            try {
                await this.client.destroy();
            } catch (err) {
                // ignore
            }
        }

        this.client = null;
        this.qrCode = null;
        this.authenticated = false;
        this.ready = false;
        this.lastState = 'DISCONNECTED';
        this.lastError = null;

        if (this.options.sessionPath) {
            fs.rmSync(this.options.sessionPath, { recursive: true, force: true });
        }
        if (this.options.cachePath) {
            fs.rmSync(this.options.cachePath, { recursive: true, force: true });
        }

        this.createClient();
        await this.client.initialize();
    }

    async stop({ clearSession = false } = {}) {
        if (this.client) {
            try {
                await this.client.destroy();
            } catch (err) {
                // ignore
            }
        }
        if (clearSession) {
            if (this.options.sessionPath) {
                fs.rmSync(this.options.sessionPath, { recursive: true, force: true });
            }
            if (this.options.cachePath) {
                fs.rmSync(this.options.cachePath, { recursive: true, force: true });
            }
        }
        this.client = null;
        this.qrCode = null;
        this.authenticated = false;
        this.ready = false;
        this.lastState = 'DISCONNECTED';
        this.lastError = null;
    }

    async start() {
        if (!this.client) {
            this.createClient();
        }
        await this.client.initialize();
    }

    async reconnect() {
        if (!this.client) {
            this.createClient();
        }
        try {
            await this.client.resetState();
        } catch (err) {
            // ignore
        }
        await this.client.initialize();
    }
}

const whatsappService = new WhatsAppService(config);

module.exports = {
    WhatsAppService,
    whatsappService,
};
