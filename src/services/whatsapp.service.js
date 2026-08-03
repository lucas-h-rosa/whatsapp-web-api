// Camada que isola o restante da aplicacao da biblioteca whatsapp-web.js.
// Mantem um unico `Client` por processo (o WhatsApp Web so permite uma sessao
// por navegador autenticado) e reemite os eventos internos da lib como
// eventos proprios, para que controllers e o WebSocket nunca importem
// whatsapp-web.js diretamente.
const { EventEmitter } = require('events');
const fs = require('fs');
const { Client, LocalAuth } = require('whatsapp-web.js');
const config = require('../config/env');
const logger = require('../utils/logger');

const TAG = '[WhatsApp]';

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

    // Cria um Client novo e registra os listeners. E chamado tanto na
    // inicializacao quanto depois de qualquer logout/limpeza de sessao,
    // porque um Client do whatsapp-web.js nao pode ser reaproveitado depois
    // de destroy() - a unica forma de "reconectar do zero" e instanciar outro.
    createClient() {
        const clientOptions = {
            authStrategy: new LocalAuth({ dataPath: this.options.sessionPath }),
            puppeteer: this.options.puppeteer,
        };

        // WEB_VERSION configurada: forca uma versao especifica do WhatsApp
        // Web em vez da mais recente, buscando o HTML dela num arquivo
        // remoto (por padrao, o acervo publico do wppconnect-team). E a
        // mitigacao pratica para quando uma atualizacao do WhatsApp quebra
        // a whatsapp-web.js antes de sair um patch da lib.
        if (this.options.webVersion) {
            clientOptions.webVersion = this.options.webVersion;
            clientOptions.webVersionCache = {
                type: 'remote',
                remotePath: this.options.webVersionCacheUrl ||
                    'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/{version}.html',
            };
        }

        this.client = new Client(clientOptions);
        this.registerEvents();
    }

    registerEvents() {
        if (!this.client) return;
        this.client.removeAllListeners();

        this.client.on('qr', (qr) => {
            this.qrCode = qr;
            this.lastError = null;
            logger.info(TAG, 'QR Code gerado.');
            this.emit('qr', qr);
        });

        this.client.on('authenticated', () => {
            this.authenticated = true;
            this.qrCode = null;
            this.lastError = null;
            logger.info(TAG, 'Autenticado.');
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
            logger.info(TAG, 'Cliente pronto.');
            this.emit('ready');
            this.emit('state', this.lastState);
        });

        this.client.on('disconnected', (reason) => {
            this.ready = false;
            this.authenticated = false;
            this.qrCode = null;
            this.lastState = 'DISCONNECTED';
            logger.warn(TAG, `Desconectado. Motivo: ${reason || 'nao informado'}.`);
            this.emit('disconnected', reason);
        });

        this.client.on('auth_failure', (message) => {
            this.lastError = message;
            this.ready = false;
            this.authenticated = false;
            logger.error(TAG, `Falha de autenticacao: ${message}`);
            this.emit('auth_failure', message);
        });

        this.client.on('change_state', (state) => {
            this.lastState = state;
            logger.info(TAG, `Estado alterado para "${state}".`);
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

    // logout() + destroy() sao best-effort: nos dois casos a limpeza de
    // arquivos de sessao no disco (feita pela propria LocalAuth) pode
    // colidir com o processo do Chromium ainda liberando os arquivos
    // (comum no Windows, gera EBUSY/EPERM). Nao deixamos essas falhas
    // interromperem o restart - o objetivo aqui e sempre voltar a um
    // estado limpo e gerar um QR Code novo, mesmo que a limpeza do
    // diretorio antigo nao tenha sido perfeita.
    async logoutAndRestart() {
        if (this.client) {
            try {
                await this.client.logout();
            } catch (err) {
                logger.warn(TAG, `Falha ao encerrar sessao (ignorada): ${err.message}`);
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
            try {
                fs.rmSync(this.options.sessionPath, { recursive: true, force: true });
            } catch (err) {
                logger.warn(TAG, `Falha ao remover pasta de sessao (ignorada): ${err.message}`);
            }
        }

        this.createClient();
        await this.client.initialize();
    }

    async clearConnections() {
        if (this.client) {
            try {
                await this.client.logout();
            } catch (err) {
                logger.warn(TAG, `Falha ao encerrar sessao (ignorada): ${err.message}`);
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
            try {
                fs.rmSync(this.options.sessionPath, { recursive: true, force: true });
            } catch (err) {
                logger.warn(TAG, `Falha ao remover pasta de sessao (ignorada): ${err.message}`);
            }
        }
        if (this.options.cachePath) {
            try {
                fs.rmSync(this.options.cachePath, { recursive: true, force: true });
            } catch (err) {
                logger.warn(TAG, `Falha ao remover cache (ignorada): ${err.message}`);
            }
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

// instancia unica compartilhada por toda a aplicacao (controllers, WebSocket, server.js)
const whatsappService = new WhatsAppService(config);

module.exports = {
    WhatsAppService,
    whatsappService,
};
