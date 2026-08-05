// Camada que isola o restante da aplicacao da biblioteca Baileys. Mantem um
// unico socket por processo e reemite os eventos internos como eventos
// proprios, para que controllers e o WebSocket nunca importem Baileys
// diretamente.
//
// Baileys fala o protocolo nativo do WhatsApp (multi-device) direto por
// WebSocket - nao abre navegador, nao depende de Puppeteer/Chromium. Isso
// elimina a classe inteira de bugs que o whatsapp-web.js dava (erros opacos
// de page.evaluate, loop de crash no EBUSY do Chromium no Windows etc.).
//
// Diferenca importante em relacao ao whatsapp-web.js: o Baileys e so um
// cliente de protocolo, sem Store proprio. Chats/contatos/mensagens so
// existem aqui porque os handlers abaixo persistem cada evento na store
// local (ver src/store/whatsappStore.js).
const { EventEmitter } = require('events');
const fs = require('fs');
const pino = require('pino');
const config = require('../config/env');
const logger = require('../utils/logger');
const store = require('../store/whatsappStore');

const TAG = '[WhatsApp]';

// Por padrao o Baileys loga em JSON bruto (nivel "info", incluindo o handshake
// de conexao inteiro) direto no stdout - level "warn" mantem erros de verdade
// visiveis sem esse ruido, deixando so o logger.js (PT-BR/colorido) no terminal.
const baileysLogger = pino({ level: 'warn' });

// Baileys e ESM puro ("type":"module" no package.json dele) - carregado via
// import() dinamico dentro deste modulo CommonJS.
let baileysModulePromise = null;
function loadBaileys() {
    if (!baileysModulePromise) {
        baileysModulePromise = import('baileys');
    }
    return baileysModulePromise;
}

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// Apagar a pasta de sessao no Windows pode esbarrar em EBUSY/EPERM se o
// proprio processo ainda estiver liberando algum handle de arquivo - tenta
// de novo com backoff em vez de deixar a excecao subir.
async function removePathWithRetries(targetPath, { attempts = 4, initialDelayMs = 250 } = {}) {
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            fs.rmSync(targetPath, { recursive: true, force: true });
            return;
        } catch (err) {
            lastError = err;
            if (!['EBUSY', 'ENOTEMPTY', 'EPERM'].includes(err.code || '') || attempt === attempts) {
                break;
            }
            await wait(initialDelayMs * attempt);
        }
    }
    if (lastError) {
        logger.warn(TAG, `Falha ao remover ${targetPath} apos ${attempts} tentativas (ignorada): ${lastError.message}`);
    }
}

class WhatsAppService extends EventEmitter {
    constructor(options) {
        super();
        this.options = options;
        this.client = null;
        this.baileys = null;
        this.qrCode = null;
        this.authenticated = false;
        this.ready = false;
        this.lastState = 'DISCONNECTED';
        this.lastError = null;
        this.reconnectTimer = null;
    }

    // Cria um socket novo e registra os listeners. Diferente do
    // whatsapp-web.js, makeWASocket ja inicia a conexao sozinho (nao existe
    // um .initialize() separado), e um socket "morto" nao pode ser
    // reaproveitado - reconectar sempre significa criar outro.
    async createClient() {
        const baileys = await loadBaileys();
        this.baileys = baileys;
        const { makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, DisconnectReason } = baileys;

        fs.mkdirSync(this.options.sessionPath, { recursive: true });
        const { state, saveCreds } = await useMultiFileAuthState(this.options.sessionPath);

        let version;
        try {
            ({ version } = await fetchLatestBaileysVersion());
        } catch (err) {
            version = undefined;
        }

        const sock = makeWASocket({
            auth: state,
            version,
            browser: ['WhatsApp Web API', 'Chrome', '1.0'],
            printQRInTerminal: false,
            syncFullHistory: false,
            logger: baileysLogger,
        });
        this.client = sock;
        this.saveCreds = saveCreds;
        this.disconnectReason = DisconnectReason;

        this.registerEvents();
    }

    registerEvents() {
        const sock = this.client;
        if (!sock) return;

        sock.ev.on('creds.update', this.saveCreds);
        sock.ev.on('connection.update', (update) => this.handleConnectionUpdate(update));

        // --- espelhamento para a store local (ver justificativa no topo do arquivo) ---
        sock.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
            if (chats?.length) store.upsertChats(chats);
            if (contacts?.length) store.upsertContacts(contacts);
            for (const msg of messages || []) {
                store.saveMessage(msg).catch((err) => logger.warn(TAG, `Falha ao gravar mensagem do historico (ignorada): ${err.message}`));
            }
        });
        sock.ev.on('chats.upsert', (chats) => store.upsertChats(chats));
        sock.ev.on('chats.update', (updates) => {
            for (const update of updates) {
                if (!update.id) continue;
                // "pinned" no protocolo e o timestamp de quando foi fixado (uint64,
                // "0" = nao fixado), nao um booleano - e vem como string pra nao
                // perder precisao (igual messageTimestamp). "=== 0" nunca bate com a
                // string "0" que chega ao desfixar, entao unpin nunca limpava o
                // estado - precisa de coercao numerica, nao comparacao estrita.
                const pinned = update.pinned === undefined ? undefined : Number(update.pinned) > 0;
                store.updateChatFields(update.id, {
                    name: update.name,
                    unreadCount: update.unreadCount,
                    archived: update.archived,
                    pinned,
                    muteEndTime: update.muteEndTime,
                });
            }
        });
        sock.ev.on('chats.delete', (ids) => {
            for (const id of ids) store.deleteChat(id);
        });
        sock.ev.on('contacts.upsert', (contacts) => store.upsertContacts(contacts));
        sock.ev.on('contacts.update', (updates) => {
            store.upsertContacts(updates.filter((c) => c.id));
        });
        sock.ev.on('messages.upsert', ({ messages }) => {
            for (const msg of messages || []) {
                store.saveMessage(msg).catch((err) => logger.warn(TAG, `Falha ao gravar mensagem (ignorada): ${err.message}`));

                // Edicao de mensagem chega como um evento proprio (protocolMessage
                // tipo MESSAGE_EDIT apontando pra key da mensagem original), nao
                // como uma atualizacao da mensagem original em si - sem isso, ler a
                // mensagem original de volta continua mostrando o texto de antes da
                // edicao. Importante: no objeto ao vivo (antes de qualquer
                // JSON.stringify), enum do protobuf vem como numero (14), nao como a
                // string "MESSAGE_EDIT" - so vira string depois de serializado.
                const edit = msg.message?.protocolMessage;
                const editType = this.baileys.proto.Message.ProtocolMessage.Type.MESSAGE_EDIT;
                if (edit?.type === editType && edit.key && edit.editedMessage) {
                    store.getMessage(edit.key.remoteJid, edit.key.id).then((original) => {
                        if (!original) return;
                        original.message = edit.editedMessage;
                        return store.saveMessage(original);
                    }).catch((err) => logger.warn(TAG, `Falha ao aplicar edicao de mensagem (ignorada): ${err.message}`));
                }
            }
        });
        // Votos de enquete chegam como patches incrementais (pollUpdates) em
        // cima da mensagem original de criacao da enquete - precisam ser
        // acumulados na mensagem guardada para GET /api/messages/poll/:id/votes
        // conseguir calcular o resultado agregado depois (ver messages.controller.js).
        sock.ev.on('messages.update', (updates) => {
            for (const { key, update } of updates) {
                if (!update.pollUpdates || update.pollUpdates.length === 0) continue;
                store.getMessage(key.remoteJid, key.id).then((existing) => {
                    if (!existing) return;
                    if (!existing.pollUpdates) existing.pollUpdates = [];
                    for (const pollUpdate of update.pollUpdates) {
                        this.baileys.updateMessageWithPollUpdate(existing, pollUpdate);
                    }
                    return store.saveMessage(existing);
                }).catch((err) => logger.warn(TAG, `Falha ao atualizar votos de enquete (ignorada): ${err.message}`));
            }
        });
        sock.ev.on('labels.edit', (label) => store.upsertLabel(label));
        sock.ev.on('labels.association', ({ association, type }) => {
            const present = type === 'add';
            store.setLabelAssociation({
                type: association.type,
                chatJid: association.chatId,
                messageId: association.messageId || '',
                labelId: association.labelId,
            }, present);
        });
    }

    handleConnectionUpdate(update) {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            this.qrCode = qr;
            this.lastError = null;
            this.lastState = 'CONNECTING';
            logger.info(TAG, 'QR Code gerado.');
            this.emit('qr', qr);
            this.emit('state', this.lastState);
        }

        if (connection === 'connecting') {
            this.lastState = 'CONNECTING';
            this.emit('state', this.lastState);
        }

        if (connection === 'open') {
            this.ready = true;
            this.authenticated = true;
            this.qrCode = null;
            this.lastError = null;
            this.lastState = 'CONNECTED';
            logger.info(TAG, 'Autenticado.');
            logger.info(TAG, 'Cliente pronto.');
            this.emit('authenticated');
            this.emit('ready');
            this.emit('state', this.lastState);
        }

        if (connection === 'close') {
            this.ready = false;
            this.authenticated = false;
            this.qrCode = null;
            this.client = null;

            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const isLoggedOut = statusCode === this.disconnectReason?.loggedOut;
            const isRestartRequired = statusCode === this.disconnectReason?.restartRequired;

            if (isRestartRequired) {
                // Passo normal do pareamento: logo apos escanear o QR Code, o
                // WhatsApp fecha a conexao uma vez de proposito para forcar
                // reconectar e finalizar o registro do aparelho - nao e uma
                // desconexao de verdade. Reconecta na hora e nao emite o
                // evento publico "disconnected" (sem isso, o dashboard exibia
                // "Voce foi desconectado do WhatsApp" no meio da conexao,
                // mesmo com tudo indo normalmente).
                this.lastState = 'CONNECTING';
                this.emit('state', this.lastState);
                this.createClient().catch((err) => logger.error(TAG, `Falha ao reconectar apos pareamento: ${err.message}`));
                return;
            }

            this.lastState = 'DISCONNECTED';
            const reason = lastDisconnect?.error?.message || `codigo ${statusCode || 'desconhecido'}`;
            logger.warn(TAG, `Desconectado. Motivo: ${reason}${isLoggedOut ? ' (LOGOUT)' : ''}`);
            this.emit('disconnected', isLoggedOut ? 'LOGOUT' : reason);
            this.emit('state', this.lastState);

            if (isLoggedOut) {
                // Sessao invalidada de vez (logout feito pelo celular, dispositivo
                // removido etc.) - nao adianta tentar reconectar com as mesmas
                // credenciais. Limpa a sessao e sobe um cliente novo, que ja
                // gera um QR Code novo para reparear.
                removePathWithRetries(this.options.sessionPath)
                    .then(() => this.createClient())
                    .catch((err) => logger.error(TAG, `Falha ao recriar cliente apos logout: ${err.message}`));
            } else {
                this.scheduleReconnect();
            }
        }
    }

    scheduleReconnect(delayMs = 3000) {
        if (this.reconnectTimer) return;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.client) {
                this.createClient().catch((err) => logger.error(TAG, `Falha ao reconectar: ${err.message}`));
            }
        }, delayMs);
    }

    async init() {
        if (!this.client) {
            await this.createClient();
        }
    }

    async start() {
        return this.init();
    }

    getClient() {
        if (!this.client) {
            throw new Error('WhatsApp client not initialized.');
        }
        return this.client;
    }

    // Da acesso ao modulo baileys ja carregado (funcoes soltas como
    // downloadMediaMessage/getAggregateVotesInPollMessage/proto, que nao sao
    // metodos do socket) sem cada controller precisar do seu proprio
    // import() dinamico.
    getBaileys() {
        if (!this.baileys) {
            throw new Error('WhatsApp client not initialized.');
        }
        return this.baileys;
    }

    isReady() {
        return this.ready && this.authenticated;
    }

    getQrCode() {
        return this.qrCode;
    }

    async getState() {
        return this.lastState;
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
        const user = this.client?.user;
        if (!user) return null;
        const phone = String(user.id || '').split(/[:@]/)[0] || null;
        return {
            wid: user.id || null,
            pushname: user.name || user.notify || null,
            phone,
            platform: user.platform || null,
        };
    }

    async destroySocket() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.client) {
            try {
                this.client.ev.removeAllListeners();
            } catch (err) {
                // ignore
            }
            try {
                await this.client.end(undefined);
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
    }

    // POST /api/disconnect e /api/logout - encerra a sessao atual (tenta
    // avisar o WhatsApp via logout()) e ja sobe um cliente novo, pronto para
    // gerar um QR Code.
    async logoutAndRestart() {
        if (this.client) {
            try {
                await this.client.logout();
            } catch (err) {
                logger.warn(TAG, `Falha ao encerrar sessao (ignorada): ${err.message}`);
            }
        }
        await this.destroySocket();
        await removePathWithRetries(this.options.sessionPath);
        await this.createClient();
    }

    // POST /api/clear-connections - alem do logout, apaga o espelho local
    // (chats/contatos/mensagens/rotulos guardados na store): equivalente ao
    // antigo "apagar cache" do whatsapp-web.js, so que aqui o "cache" e a
    // propria store, ja que uma sessao nova torna esses dados obsoletos.
    async clearConnections() {
        if (this.client) {
            try {
                await this.client.logout();
            } catch (err) {
                logger.warn(TAG, `Falha ao encerrar sessao (ignorada): ${err.message}`);
            }
        }
        await this.destroySocket();
        await removePathWithRetries(this.options.sessionPath);
        try {
            store.clearAll();
        } catch (err) {
            logger.warn(TAG, `Falha ao limpar dados locais (ignorada): ${err.message}`);
        }
        await this.createClient();
    }

    async stop({ clearSession = false } = {}) {
        await this.destroySocket();
        if (clearSession) {
            await removePathWithRetries(this.options.sessionPath);
            try {
                store.clearAll();
            } catch (err) {
                logger.warn(TAG, `Falha ao limpar dados locais (ignorada): ${err.message}`);
            }
        }
    }

    // POST /api/reconnect - tenta restabelecer a conexao sem apagar a sessao
    // salva. Baileys nao tem um metodo "resetState"/"initialize" separado
    // como o whatsapp-web.js - reconectar e simplesmente criar um socket novo
    // reaproveitando os mesmos arquivos de credenciais.
    async reconnect() {
        await this.destroySocket();
        await this.createClient();
    }
}

const whatsappService = new WhatsAppService(config);

module.exports = {
    WhatsAppService,
    whatsappService,
};
