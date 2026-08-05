const config = require('../config/env');
const { toChatId, normalizePhoneNumber } = require('../utils/phone');
const { wait } = require('../utils/delay');
const { requireReadyClient } = require('../utils/client');
const { whatsappService } = require('../services/whatsapp.service');
const store = require('../store/whatsappStore');
const logger = require('../utils/logger');

// Controller de mensagens: envio (texto/midia/localizacao/enquete/contato),
// acoes sobre mensagens existentes (responder, encaminhar, reagir, editar,
// apagar, fixar, favoritar) e consultas. E o controller mais complexo do
// projeto porque sendMessage precisa lidar com varios formatos de entrada
// (JSON puro vs multipart/form-data) e varios tipos de conteudo.
//
// Diferenca importante em relacao a versao anterior (whatsapp-web.js): o
// Baileys nao tem um "getMessageById" global - uma mensagem so pode ser
// referenciada pela combinacao (chatId, messageId), porque isso e o que o
// proprio protocolo do WhatsApp exige (WAMessageKey sempre carrega
// remoteJid). Por isso toda acao sobre uma mensagem existente (responder,
// encaminhar, reagir, editar, apagar, fixar, favoritar) agora pede chatId
// junto com messageId. As mensagens em si vem da store local (ver
// src/store/whatsappStore.js) - so estao disponiveis as que chegaram desde
// que este servidor esta conectado.

const CONTENT_TYPE_KEYS = [
    'conversation', 'extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage',
    'documentMessage', 'stickerMessage', 'locationMessage', 'liveLocationMessage',
    'contactMessage', 'contactsArrayMessage', 'pollCreationMessage', 'pollCreationMessageV2',
    'pollCreationMessageV3', 'reactionMessage', 'pinInChatMessage', 'protocolMessage',
];
const MEDIA_TYPE_KEYS = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'];

const EXTENSION_MIME_MAP = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
    mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska',
    mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4',
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    zip: 'application/zip', txt: 'text/plain',
};

const toEpochSeconds = (value) => {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'object' && typeof value.toNumber === 'function') return value.toNumber();
    return Number(value) || 0;
};

const getMessageType = (content) => {
    if (!content) return 'unknown';
    return CONTENT_TYPE_KEYS.find((key) => content[key] !== undefined) || 'unknown';
};

const getContextInfo = (content) => {
    if (!content) return {};
    for (const key of CONTENT_TYPE_KEYS) {
        if (content[key]?.contextInfo) return content[key].contextInfo;
    }
    return {};
};

const extractMessageText = (content) => {
    if (!content) return '';
    return (
        content.conversation ||
        content.extendedTextMessage?.text ||
        content.imageMessage?.caption ||
        content.videoMessage?.caption ||
        content.documentMessage?.caption ||
        ''
    );
};

const serializeMessage = (msg) => {
    const content = msg.message || {};
    const type = getMessageType(content);
    const contextInfo = getContextInfo(content);
    return {
        id: msg.key?.id || null,
        chatId: msg.key?.remoteJid || null,
        fromMe: !!msg.key?.fromMe,
        sender: msg.key?.participant || msg.key?.remoteJid || null,
        body: extractMessageText(content),
        type,
        hasMedia: MEDIA_TYPE_KEYS.includes(type),
        timestamp: toEpochSeconds(msg.messageTimestamp),
        status: msg.status ?? null,
        isForwarded: !!contextInfo.isForwarded,
        quotedMessageId: contextInfo.stanzaId || null,
    };
};

// Vários campos (options/location/poll/contacts) chegam como string JSON quando
// o request e multipart/form-data, e como objeto/array quando e JSON puro.
const parseJsonField = (value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    if (!trimmed) return value;
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
            return JSON.parse(trimmed);
        } catch (err) {
            return value;
        }
    }
    return value;
};

const parseRecipients = (recipients) => {
    const parsed = parseJsonField(recipients);
    if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
    if (typeof parsed === 'string') {
        return parsed
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }
    return [];
};

// Opcoes aceitas no envio - bem menores que na versao whatsapp-web.js porque
// o Baileys nao tem um "modo generico" de opcoes: o tipo de midia (imagem vs
// documento vs sticker) e decidido pela chave de conteudo usada, nao por uma
// flag solta.
const ALLOWED_OPTION_KEYS = [
    'caption', 'linkPreview', 'mentions', 'ptt', 'gifPlayback',
    'sendAsDocument', 'sendAsSticker', 'viewOnce', 'quotedMessageId', 'quotedChatId',
];
const extractMessageOptions = (options) => {
    if (!options || typeof options !== 'object') return {};
    return ALLOWED_OPTION_KEYS.reduce((acc, key) => {
        if (options[key] !== undefined) acc[key] = options[key];
        return acc;
    }, {});
};

// Compatibilidade com integracoes antigas que embutiam midia direto no texto,
// no formato [img=URL] ou [pdf=URL], em vez de usar mediaUrl.
const extractLegacyMedia = (message) => {
    if (!message || typeof message !== 'string') return null;
    const imageRegex = /\[img\s*=\s*(https?:\/\/[^\s]+)\]/i;
    const pdfRegex = /\[pdf\s*=\s*(https?:\/\/[^\s]+)\]/i;

    const imageMatch = message.match(imageRegex);
    if (imageMatch) {
        return { url: imageMatch[1], cleanedMessage: message.replace(imageRegex, '').trim() };
    }

    const pdfMatch = message.match(pdfRegex);
    if (pdfMatch) {
        return { url: pdfMatch[1], cleanedMessage: message.replace(pdfRegex, '').trim() };
    }

    return null;
};

const guessMimeType = (fileName) => {
    const ext = String(fileName || '').split('.').pop().toLowerCase();
    return EXTENSION_MIME_MAP[ext] || 'application/octet-stream';
};

// Midia de upload (multipart) ja chega em memoria como Buffer
// (express-fileupload sem useTempFiles) - o Baileys aceita Buffer direto,
// sem precisar salvar em arquivo temporario como o whatsapp-web.js exigia.
const resolveMediaUpload = (file, mediaUrl) => {
    if (file) {
        return { upload: file.data, mimetype: file.mimetype || guessMimeType(file.name), fileName: file.name || 'file' };
    }
    if (mediaUrl) {
        const fileName = decodeURIComponent(String(mediaUrl).split('/').pop().split('?')[0] || 'file');
        return { upload: { url: mediaUrl }, mimetype: guessMimeType(fileName), fileName };
    }
    return null;
};

const pickMediaKind = (mimetype, opts = {}) => {
    if (opts.sendAsSticker) return 'sticker';
    if (opts.sendAsDocument) return 'document';
    if (mimetype?.startsWith('image/')) return 'image';
    if (mimetype?.startsWith('video/')) return 'video';
    if (mimetype?.startsWith('audio/')) return 'audio';
    return 'document';
};

// Baileys pede um vcard bruto para enviar contato, nao resolve numero ->
// contato sozinho como o whatsapp-web.js fazia. Aceita string (so numero) ou
// {name, phone} para um vcard mais completo.
const buildVCard = (contact) => {
    const raw = typeof contact === 'string' ? { phone: contact } : (contact || {});
    const number = normalizePhoneNumber(raw.phone || raw.number || '');
    if (!number) return null;
    const displayName = raw.name || raw.phone || number;
    return {
        displayName,
        vcard: [
            'BEGIN:VCARD',
            'VERSION:3.0',
            `FN:${displayName}`,
            `TEL;type=CELL;waid=${number}:+${number}`,
            'END:VCARD',
        ].join('\n'),
    };
};

const buildMessageContent = ({ type, message, file, mediaUrl, location, poll, contacts, opts }) => {
    if (type === 'location') {
        if (!location || location.latitude === undefined || location.longitude === undefined) {
            throw new Error('location.latitude and location.longitude are required.');
        }
        return {
            location: {
                degreesLatitude: Number(location.latitude),
                degreesLongitude: Number(location.longitude),
                name: location.name,
                address: location.address,
            },
        };
    }

    if (type === 'poll') {
        if (!poll || !poll.name || !Array.isArray(poll.options) || poll.options.length === 0) {
            throw new Error('poll.name and poll.options are required.');
        }
        return {
            poll: {
                name: poll.name,
                values: poll.options,
                selectableCount: poll.allowMultipleAnswers ? poll.options.length : 1,
            },
        };
    }

    if (type === 'contact') {
        const list = Array.isArray(contacts) ? contacts : [contacts];
        const vcards = list.map(buildVCard).filter(Boolean);
        if (vcards.length === 0) {
            throw new Error('contacts must have at least one entry with a phone number.');
        }
        return {
            contacts: {
                displayName: vcards.length === 1 ? vcards[0].displayName : `${vcards.length} contacts`,
                contacts: vcards.map((v) => ({ displayName: v.displayName, vcard: v.vcard })),
            },
        };
    }

    if (type === 'media') {
        const resolved = resolveMediaUpload(file, mediaUrl);
        if (!resolved) {
            throw new Error('file or mediaUrl is required to send media.');
        }
        const kind = pickMediaKind(resolved.mimetype, opts);
        const caption = message || opts.caption || undefined;
        if (kind === 'image') return { image: resolved.upload, caption, mimetype: resolved.mimetype, viewOnce: !!opts.viewOnce };
        if (kind === 'video') return { video: resolved.upload, caption, mimetype: resolved.mimetype, gifPlayback: !!opts.gifPlayback, viewOnce: !!opts.viewOnce };
        if (kind === 'audio') return { audio: resolved.upload, mimetype: resolved.mimetype, ptt: !!opts.ptt };
        if (kind === 'sticker') return { sticker: resolved.upload };
        return { document: resolved.upload, mimetype: resolved.mimetype, fileName: resolved.fileName, caption };
    }

    const content = { text: message || '' };
    if (opts.linkPreview === false) content.linkPreview = null;
    if (Array.isArray(opts.mentions)) content.mentions = opts.mentions;
    return content;
};

const sendWithTimeout = async (client, chatId, content, options, timeout) => {
    return Promise.race([
        client.sendMessage(chatId, content, options),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout while sending message.')), timeout)),
    ]);
};

// Resolve um "destinatario" (numero, JID ja formatado, ou nome de grupo) para
// um JID valido. Numeros/JIDs sao resolvidos direto por toChatId; nomes de
// grupo usam groupFetchAllParticipating() - uma consulta ao vivo no
// protocolo (nao depende da store local), a mesma usada em groups.controller.js.
// Nomes de contato (chat individual) vem da store: um chat 1-para-1 nao tem
// nome proprio no protocolo do WhatsApp (isso so existe para grupos), o nome
// de exibicao de uma pessoa sempre vem do contato salvo/pushname dela.
//
// A busca por nome de contato e parcial (nao exige bater com o nome salvo
// carractere por carractere - nomes salvos costumam ter emoji/decoracao,
// ex.: "Amor🫶"), mas so resolve sozinha quando o resultado e inequivoco: se
// houver mais de um contato batendo e nenhum for exato, lanca um erro com os
// nomes candidatos em vez de mandar a mensagem para o primeiro que aparecer -
// destinatario errado por causa-e-efeito de mensagem privada nao e risco que
// vale a pena correr so por conveniencia.
const resolveChatId = (recipient, groupsByJid) => {
    const direct = toChatId(recipient);
    if (direct) return direct;
    if (groupsByJid) {
        const group = Object.values(groupsByJid).find((g) => g.subject === recipient);
        if (group) return group.id;
    }
    const matches = store.findContactsByNameQuery(recipient);
    if (matches.length === 0) return null;
    if (matches[0].is_exact || matches.length === 1) return matches[0].jid;
    const error = new Error(`Ambiguous recipient "${recipient}" - matches: ${matches.map((m) => m.name || m.notify).join(', ')}. Use the exact name or a phone number/JID instead.`);
    error.ambiguousRecipient = true;
    throw error;
};

const requireStoredMessage = async (chatId, messageId, res) => {
    const msg = await store.getMessage(chatId, messageId);
    if (!msg) {
        res.status(404).json({
            status: 'error',
            message: 'Message not found (only messages seen since this server was connected are available).',
        });
        return null;
    }
    return msg;
};

// POST /api/messages/send (tambem aceita POST /api/messages). Suporta
// multiplos destinatarios e multiplos arquivos numa unica chamada; cada
// combinacao destinatario x conteudo gera uma tentativa de envio separada,
// entao um erro num destinatario nao impede os demais.
const sendMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const recipients = parseRecipients(req.body.recipients || req.body.to);
        if (recipients.length === 0) {
            return res.status(400).json({ status: 'error', message: 'recipients is required.' });
        }

        const rawMessage = req.body.message ? String(req.body.message) : '';
        const legacyMedia = extractLegacyMedia(rawMessage);
        const message = legacyMedia ? legacyMedia.cleanedMessage : rawMessage;

        const rawFiles = req.files ? req.files.file : null;
        const files = Array.isArray(rawFiles) ? rawFiles : (rawFiles ? [rawFiles] : []);
        const hasFiles = files.length > 0;
        const type = req.body.type ? String(req.body.type) : (hasFiles || req.body.mediaUrl || legacyMedia ? 'media' : 'text');
        const mediaUrl = req.body.mediaUrl ? String(req.body.mediaUrl) : (legacyMedia ? legacyMedia.url : '');
        const opts = extractMessageOptions(parseJsonField(req.body.options));
        const location = parseJsonField(req.body.location);
        const poll = parseJsonField(req.body.poll);
        const contacts = parseJsonField(req.body.contacts);

        if (type === 'text' && !message.trim()) {
            return res.status(400).json({ status: 'error', message: 'message is required when there is no attachment.' });
        }

        const needGroupLookup = recipients.some((recipient) => !toChatId(recipient));
        const groupsByJid = needGroupLookup ? await client.groupFetchAllParticipating() : null;

        let quoted = null;
        if (opts.quotedMessageId && opts.quotedChatId) {
            quoted = await store.getMessage(opts.quotedChatId, opts.quotedMessageId);
        }

        const contentsToSend = [];
        if (type === 'media' && hasFiles) {
            for (const file of files) {
                contentsToSend.push({
                    content: buildMessageContent({ type, message, file, mediaUrl: '', location, poll, contacts, opts }),
                    meta: { file: file?.name || null },
                });
            }
        } else {
            contentsToSend.push({
                content: buildMessageContent({ type, message, file: null, mediaUrl, location, poll, contacts, opts }),
                meta: { file: mediaUrl || null },
            });
        }

        const errors = [];
        const results = [];

        for (const recipient of recipients) {
            let chatId;
            try {
                chatId = resolveChatId(recipient, groupsByJid);
            } catch (err) {
                errors.push({ recipient, error: err.message });
                continue;
            }
            if (!chatId) {
                errors.push({ recipient, error: 'Destination not found.' });
                continue;
            }

            for (const item of contentsToSend) {
                try {
                    const sentMessage = await sendWithTimeout(
                        client,
                        chatId,
                        item.content,
                        quoted ? { quoted } : {},
                        config.sendTimeoutMs
                    );
                    const messageId = sentMessage?.key?.id || null;
                    results.push({ recipient, chatId, messageId, file: item.meta?.file || null });
                    logger.info('[API]', `Mensagem enviada para ${recipient} (chat ${chatId}).`, {
                        messageId,
                        file: item.meta?.file || null,
                    });
                } catch (err) {
                    logger.warn('[API]', `Falha ao enviar para ${recipient} (chat ${chatId}): ${err.message}`);
                    errors.push({ recipient, error: err.message || 'Error sending message.', file: item.meta?.file || null });
                }

                if (config.sendDelayMs > 0) {
                    await wait(config.sendDelayMs);
                }
            }
        }

        if (errors.length > 0) {
            return res.status(400).json({ status: 'error', message: 'Failed to send to some recipients.', errors, results });
        }

        return res.status(200).json({ status: 'success', message: 'Message sent!', results });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/reply
const replyMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, messageId, message, to } = req.body;
        if (!chatId || !messageId) return res.status(400).json({ status: 'error', message: 'chatId and messageId are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        const destChatId = to ? (toChatId(to) || chatId) : chatId;
        const sent = await client.sendMessage(destChatId, { text: message || '' }, { quoted: original });
        return res.json({ status: 'success', messageId: sent?.key?.id || null });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/forward
const forwardMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, messageId, to } = req.body;
        if (!chatId || !messageId || !to) return res.status(400).json({ status: 'error', message: 'chatId, messageId and to are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        const needGroupLookup = !toChatId(to);
        const groupsByJid = needGroupLookup ? await client.groupFetchAllParticipating() : null;
        let destChatId;
        try {
            destChatId = resolveChatId(to, groupsByJid);
        } catch (err) {
            return res.status(400).json({ status: 'error', message: err.message });
        }
        if (!destChatId) return res.status(404).json({ status: 'error', message: 'Destination not found.' });

        const sent = await client.sendMessage(destChatId, { forward: original });
        return res.json({ status: 'success', messageId: sent?.key?.id || null });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/react - reaction vazia ("") remove uma reacao ja feita.
const reactToMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, messageId, reaction } = req.body;
        if (!chatId || !messageId || !reaction) return res.status(400).json({ status: 'error', message: 'chatId, messageId and reaction are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        await client.sendMessage(chatId, { react: { text: reaction, key: original.key } });
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/delete - everyone=true revoga a mensagem para todos
// (so funciona dentro do prazo do WhatsApp, e so para mensagens suas ou como
// admin de grupo); default apaga so localmente (deleteForMe).
const deleteMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, messageId, everyone } = req.body;
        if (!chatId || !messageId) return res.status(400).json({ status: 'error', message: 'chatId and messageId are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        if (everyone) {
            await client.sendMessage(chatId, { delete: original.key });
        } else {
            await client.chatModify({
                deleteForMe: {
                    deleteMedia: false,
                    key: original.key,
                    timestamp: toEpochSeconds(original.messageTimestamp),
                },
            }, chatId);
        }
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/mark-read - marca as ultimas mensagens conhecidas do
// chat como lidas (envia recibo de leitura + zera o contador de nao lidas).
const markRead = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, to } = req.body;
        const id = chatId || toChatId(to);
        if (!id) return res.status(400).json({ status: 'error', message: 'chatId or to is required.' });

        const lastMessages = store.getLastMessageKeys(id, 5);
        if (lastMessages.length > 0) {
            await client.readMessages(lastMessages.map((m) => m.key));
            await client.chatModify({ markRead: true, lastMessages }, id);
        }
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/mark-unread
const markUnread = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, to } = req.body;
        const id = chatId || toChatId(to);
        if (!id) return res.status(400).json({ status: 'error', message: 'chatId or to is required.' });

        const lastMessages = store.getLastMessageKeys(id, 1);
        await client.chatModify({ markRead: false, lastMessages }, id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/typing - indicador de "digitando..." de um chat
// especifico; action:'start' liga, qualquer outro valor desliga. (Corrige um
// comportamento da versao anterior, que na pratica so ligava/desligava a
// presenca global da conta, nao a digitacao num chat - ver /api/presence
// para presenca global de verdade.)
const setTypingPresence = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, to, action } = req.body;
        const id = chatId || toChatId(to);
        if (!id) return res.status(400).json({ status: 'error', message: 'chatId or to is required.' });

        await client.sendPresenceUpdate(action === 'start' ? 'composing' : 'paused', id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/message/:id?chatId=...
const getMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { id } = req.params;
        const chatId = req.query.chatId;
        if (!chatId) return res.status(400).json({ status: 'error', message: 'chatId query param is required.' });

        const msg = await requireStoredMessage(chatId, id, res);
        if (!msg) return;

        return res.json({ status: 'success', message: serializeMessage(msg) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/chat/:chatId
const getChatMessages = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const chatId = req.params.chatId || req.query.chatId;
        const limit = parseInt(req.query.limit || '20', 10);
        const includeMe = String(req.query.includeMe || 'true').toLowerCase() !== 'false';
        if (!chatId) return res.status(400).json({ status: 'error', message: 'chatId is required.' });

        const messages = await store.getChatMessages(chatId, { limit: Number.isNaN(limit) ? 20 : limit });
        const filtered = includeMe ? messages : messages.filter((m) => !m.key?.fromMe);
        return res.json({ status: 'success', messages: filtered.map(serializeMessage) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/message/:id/media?chatId=... - devolve o arquivo em
// base64 dentro do JSON, para caber no mesmo padrao de resposta das outras
// rotas e nao exigir um content-type dinamico.
const downloadMedia = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { id } = req.params;
        const chatId = req.query.chatId;
        if (!chatId) return res.status(400).json({ status: 'error', message: 'chatId query param is required.' });

        const msg = await requireStoredMessage(chatId, id, res);
        if (!msg) return;

        const type = getMessageType(msg.message);
        if (!MEDIA_TYPE_KEYS.includes(type)) return res.status(400).json({ status: 'error', message: 'Message has no media.' });

        const { downloadMediaMessage } = whatsappService.getBaileys();
        const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
            reuploadRequest: client.updateMediaMessage,
        });

        return res.json({
            status: 'success',
            mimetype: msg.message[type]?.mimetype || 'application/octet-stream',
            data: buffer.toString('base64'),
            filename: msg.message[type]?.fileName || null,
        });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/star e /api/messages/unstar
const setStar = (starred) => async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { chatId, messageId } = req.body;
        if (!chatId || !messageId) return res.status(400).json({ status: 'error', message: 'chatId and messageId are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        await client.chatModify({
            star: { messages: [{ id: messageId, fromMe: !!original.key.fromMe }], star: starred },
        }, chatId);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};
const starMessage = setStar(true);
const unstarMessage = setStar(false);

// POST /api/messages/edit - so funciona dentro da janela de edicao que o
// proprio WhatsApp permite e so para mensagens suas; fora dela o WhatsApp
// rejeita.
const editMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { chatId, messageId, text } = req.body;
        if (!chatId || !messageId || text === undefined) return res.status(400).json({ status: 'error', message: 'chatId, messageId and text are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        const edited = await client.sendMessage(chatId, { text, edit: original.key });
        return res.json({ status: 'success', messageId: edited?.key?.id || null });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/pin e /api/messages/unpin - duration em segundos (86400,
// 604800 ou 2592000); sem ela, usa o padrao do WhatsApp (24h).
const setPin = (pinned) => async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { chatId, messageId, duration } = req.body;
        if (!chatId || !messageId) return res.status(400).json({ status: 'error', message: 'chatId and messageId are required.' });

        const original = await requireStoredMessage(chatId, messageId, res);
        if (!original) return;

        const { proto } = whatsappService.getBaileys();
        const type = pinned ? proto.PinInChat.Type.PIN_FOR_ALL : proto.PinInChat.Type.UNPIN_FOR_ALL;
        const allowedDurations = [86400, 604800, 2592000];
        const time = pinned && allowedDurations.includes(Number(duration)) ? Number(duration) : undefined;

        await client.sendMessage(chatId, { pin: original.key, type, time });
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};
const pinMessage = setPin(true);
const unpinMessage = setPin(false);

// POST /api/messages/poll/vote - o Baileys nao expoe (nesta versao) um jeito
// publico de EMITIR um voto - a API dele cobre criar enquetes e ler votos
// recebidos (getPollVotes abaixo), nao votar programaticamente numa enquete
// existente. Documentado como indisponivel em vez de fingir que funciona.
const votePoll = async (req, res) => {
    return res.status(501).json({
        status: 'error',
        message: 'Voting on a poll programmatically is not supported by the installed Baileys version. Use GET /api/messages/poll/:messageId/votes to read votes cast by others.',
    });
};

// GET /api/messages/search?query=...&chatId=...&limit=...
const searchMessages = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { query, chatId, limit } = req.query;
        if (!query) return res.status(400).json({ status: 'error', message: 'query is required.' });

        const results = await store.searchMessages({
            query: String(query),
            chatJid: chatId,
            limit: limit ? parseInt(limit, 10) : 20,
        });
        return res.json({ status: 'success', messages: results.map(serializeMessage) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/poll/:messageId/votes?chatId=...
const getPollVotes = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId } = req.params;
        const chatId = req.query.chatId;
        if (!chatId) return res.status(400).json({ status: 'error', message: 'chatId query param is required.' });

        const msg = await requireStoredMessage(chatId, messageId, res);
        if (!msg) return;

        const { getAggregateVotesInPollMessage } = whatsappService.getBaileys();
        const votes = getAggregateVotesInPollMessage({ message: msg.message, pollUpdates: msg.pollUpdates || [] }, client.user?.id);
        return res.json({ status: 'success', votes });
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    sendMessage,
    replyMessage,
    forwardMessage,
    reactToMessage,
    deleteMessage,
    markRead,
    markUnread,
    setTypingPresence,
    getMessage,
    getChatMessages,
    downloadMedia,
    starMessage,
    unstarMessage,
    editMessage,
    pinMessage,
    unpinMessage,
    votePoll,
    searchMessages,
    getPollVotes,
};
