const { MessageMedia, Location, Poll } = require('whatsapp-web.js');
const config = require('../config/env');
const { toChatId, normalizePhoneNumber } = require('../utils/phone');
const { saveFile, removeFile } = require('../utils/files');
const { wait } = require('../utils/delay');
const { requireReadyClient } = require('../utils/client');
const logger = require('../utils/logger');

// Controller de mensagens: envio (texto/midia/localizacao/enquete/contato),
// acoes sobre mensagens existentes (responder, encaminhar, reagir, editar,
// apagar, fixar, favoritar, votar) e consultas. E o controller mais
// complexo do projeto porque sendMessage precisa lidar com varios formatos
// de entrada (JSON puro vs multipart/form-data) e varios tipos de conteudo.

const serializeMessage = (msg) => ({
    id: msg.id?._serialized || null,
    from: msg.from,
    to: msg.to,
    body: msg.body,
    type: msg.type,
    hasMedia: msg.hasMedia,
    timestamp: msg.timestamp,
    deviceType: msg.deviceType,
    isForwarded: msg.isForwarded,
    isStatus: msg.isStatus,
    ack: msg.ack,
    fromMe: msg.fromMe,
    author: msg.author,
    quotedMsgId: msg.quotedMsgId,
    chatId: msg.id?.remote || null,
});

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

const extractMessageOptions = (options) => {
    if (!options || typeof options !== 'object') return {};
    const allowedKeys = [
        'linkPreview',
        'sendAudioAsVoice',
        'sendVideoAsGif',
        'sendMediaAsSticker',
        'sendMediaAsDocument',
        'sendMediaAsHd',
        'isViewOnce',
        'parseVCards',
        'caption',
        'quotedMessageId',
        'mentions',
        'groupMentions',
        'sendSeen',
        'invokedBotWid',
        'stickerName',
        'stickerAuthor',
        'stickerCategories',
        'ignoreQuoteErrors',
        'waitUntilMsgSent',
    ];

    return allowedKeys.reduce((acc, key) => {
        if (options[key] !== undefined) {
            acc[key] = options[key];
        }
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
        return {
            url: imageMatch[1],
            cleanedMessage: message.replace(imageRegex, '').trim(),
        };
    }

    const pdfMatch = message.match(pdfRegex);
    if (pdfMatch) {
        return {
            url: pdfMatch[1],
            cleanedMessage: message.replace(pdfRegex, '').trim(),
        };
    }

    return null;
};

const buildContent = async ({
    type,
    message,
    file,
    mediaUrl,
    location,
    poll,
    contacts,
    options,
    client,
}) => {
    const messageOptions = extractMessageOptions(options);

    if (type === 'location') {
        if (!location || location.latitude === undefined || location.longitude === undefined) {
            throw new Error('location.latitude and location.longitude are required.');
        }
        const loc = new Location(location.latitude, location.longitude, {
            name: location.name,
            address: location.address,
            url: location.url,
        });
        return { content: loc, options: messageOptions };
    }

    if (type === 'poll') {
        if (!poll || !poll.name || !Array.isArray(poll.options) || poll.options.length === 0) {
            throw new Error('poll.name and poll.options are required.');
        }
        const pollObj = new Poll(poll.name, poll.options, {
            allowMultipleAnswers: !!poll.allowMultipleAnswers,
        });
        return { content: pollObj, options: messageOptions };
    }

    if (type === 'contact') {
        if (!Array.isArray(contacts) || contacts.length === 0) {
            throw new Error('contacts must be an array of phone numbers.');
        }
        const resolvedContacts = [];
        for (const contact of contacts) {
            const number = normalizePhoneNumber(contact);
            if (!number) continue;
            const numberId = await client.getNumberId(number);
            if (!numberId) continue;
            const contactObj = await client.getContactById(numberId._serialized);
            if (contactObj) {
                resolvedContacts.push(contactObj);
            }
        }
        if (resolvedContacts.length === 0) {
            throw new Error('No valid contact found.');
        }
        const content = resolvedContacts.length === 1 ? resolvedContacts[0] : resolvedContacts;
        return { content, options: messageOptions };
    }

    if (type === 'media') {
        let media = null;
        if (file) {
            const filePath = await saveFile(file);
            try {
                media = MessageMedia.fromFilePath(filePath);
            } finally {
                await removeFile(filePath);
            }
        } else if (mediaUrl) {
            media = await MessageMedia.fromUrl(mediaUrl);
        }
        if (!media) {
            throw new Error('file or mediaUrl is required to send media.');
        }
        if (message && !messageOptions.caption) {
            messageOptions.caption = message;
        }
        return { content: media, options: messageOptions };
    }

    return { content: message || '', options: messageOptions };
};

const sendWithTimeout = async (client, chatId, content, options, timeout) => {
    return Promise.race([
        client.sendMessage(chatId, content, options),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout while sending message.')), timeout)),
    ]);
};

// A whatsapp-web.js roda dentro de uma pagina real do WhatsApp Web via
// Puppeteer; quando o codigo minificado da propria pagina lanca uma
// excecao (normalmente porque o WhatsApp mudou algo na interface interna
// e a lib ainda nao acompanhou), o Puppeteer so consegue repassar o nome
// de uma variavel minificada como mensagem (ex.: "r", "t"), sem contexto
// nenhum - e exatamente esse tipo de erro cru e inutil que chega aqui como
// err.message. Detectamos o padrao (mensagem de 1-2 caracteres) e trocamos
// por algo acionavel, tanto na resposta da API quanto no log.
const isOpaquePageEvaluationError = (message) => /^[A-Za-z0-9_$]{1,2}$/.test(String(message || '').trim());

const describeSendError = (err) => {
    const raw = err?.message || '';
    if (isOpaquePageEvaluationError(raw)) {
        return `Internal WhatsApp Web error while sending (opaque page evaluation failure: "${raw.trim()}"). Try POST /api/clear-connections first; if it persists after reconnecting, a recent WhatsApp Web update likely broke something whatsapp-web.js doesn't handle yet - consider pinning an older version via WEB_VERSION in .env.`;
    }
    return raw || 'Error sending message.';
};

// Resolve um "destinatario" (numero, id de chat ja formatado, ou nome de
// grupo) para um chat id valido. Numeros/ids sao resolvidos direto por
// toChatId; nomes de grupo exigem a lista de chats ja carregada, porque a
// lib nao tem um "getChatByName".
const resolveChatId = (recipient, chats) => {
    const directChatId = toChatId(recipient);
    if (directChatId) return directChatId;

    if (!chats || chats.length === 0) return null;
    const group = chats.find((chat) => chat.isGroup && chat.name === recipient);
    return group ? group.id._serialized : null;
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
        const messageLog = message ? String(message) : '';

        const rawFiles = req.files ? req.files.file : null;
        const files = Array.isArray(rawFiles) ? rawFiles : (rawFiles ? [rawFiles] : []);
        const hasFiles = files.length > 0;
        const type = req.body.type ? String(req.body.type) : (hasFiles || req.body.mediaUrl || legacyMedia ? 'media' : 'text');
        const mediaUrl = req.body.mediaUrl ? String(req.body.mediaUrl) : (legacyMedia ? legacyMedia.url : '');
        const options = parseJsonField(req.body.options);
        const location = parseJsonField(req.body.location);
        const poll = parseJsonField(req.body.poll);
        const contacts = parseJsonField(req.body.contacts);

        if (type === 'text' && !message.trim()) {
            return res.status(400).json({ status: 'error', message: 'message is required when there is no attachment.' });
        }

        const needChatLookup = recipients.some((recipient) => !toChatId(recipient));
        const chats = needChatLookup ? await client.getChats() : [];

        const contentsToSend = [];
        if (type === 'media') {
            if (hasFiles) {
                for (const file of files) {
                    const { content, options: contentOptions } = await buildContent({
                        type,
                        message,
                        file,
                        mediaUrl: '',
                        location,
                        poll,
                        contacts,
                        options,
                        client,
                    });
                    contentsToSend.push({
                        content,
                        options: contentOptions,
                        meta: { file: file?.name || null },
                    });
                }
            } else {
                const { content, options: contentOptions } = await buildContent({
                    type,
                    message,
                    file: null,
                    mediaUrl,
                    location,
                    poll,
                    contacts,
                    options,
                    client,
                });
                contentsToSend.push({
                    content,
                    options: contentOptions,
                    meta: { file: mediaUrl || null },
                });
            }
        } else {
            const { content, options: contentOptions } = await buildContent({
                type,
                message,
                file: null,
                mediaUrl,
                location,
                poll,
                contacts,
                options,
                client,
            });
            contentsToSend.push({ content, options: contentOptions, meta: {} });
        }

        const errors = [];
        const results = [];

        for (const recipient of recipients) {
            const chatId = resolveChatId(recipient, chats);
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
                        item.options,
                        config.sendTimeoutMs
                    );
                    const messageId = sentMessage?.id?._serialized || null;
                    results.push({
                        recipient,
                        chatId,
                        messageId,
                        file: item.meta?.file || null,
                    });
                    logger.info('[API]', `Mensagem enviada para ${recipient} (chat ${chatId}).`, {
                        messageId,
                        file: item.meta?.file || null,
                        message: messageLog || null,
                    });
                } catch (err) {
                    if (isOpaquePageEvaluationError(err?.message)) {
                        logger.warn('[API]', `Falha ao enviar para ${recipient} (chat ${chatId}): erro interno da pagina do WhatsApp Web ("${err.message}"). Tente limpar o cache (POST /api/clear-connections); se persistir apos reconectar, veja WEB_VERSION no .env.example para fixar uma versao anterior.`);
                    }
                    errors.push({
                        recipient,
                        error: describeSendError(err),
                        file: item.meta?.file || null,
                    });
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

        const { messageId, message, chatId, options } = req.body;
        if (!messageId) return res.status(400).json({ status: 'error', message: 'messageId is required.' });

        const original = await client.getMessageById(messageId);
        if (!original) return res.status(404).json({ status: 'error', message: 'Message not found.' });

        const messageOptions = extractMessageOptions(parseJsonField(options));
        const sent = await original.reply(message || '', chatId, messageOptions);
        return res.json({ status: 'success', messageId: sent?.id?._serialized || null });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/forward
const forwardMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { messageId, to } = req.body;
        if (!messageId || !to) return res.status(400).json({ status: 'error', message: 'messageId and to are required.' });

        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });

        const chats = await client.getChats();
        const chatId = resolveChatId(to, chats);
        if (!chatId) return res.status(404).json({ status: 'error', message: 'Destination not found.' });

        const destChat = await client.getChatById(chatId);
        await msg.forward(destChat);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/react
const reactToMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { messageId, reaction } = req.body;
        if (!messageId || !reaction) return res.status(400).json({ status: 'error', message: 'messageId and reaction are required.' });

        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });

        await msg.react(reaction);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/delete - everyone=true apaga para todos (dentro do
// prazo permitido pelo WhatsApp); default apaga so localmente.
const deleteMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { messageId, everyone } = req.body;
        if (!messageId) return res.status(400).json({ status: 'error', message: 'messageId is required.' });

        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });

        await msg.delete(!!everyone);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/mark-read
const markRead = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { chatId, to } = req.body;
        const id = chatId || toChatId(to);
        if (!id) return res.status(400).json({ status: 'error', message: 'chatId or to is required.' });
        await client.sendSeen(id);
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
        await client.markChatUnread(id);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/typing - indicador de "digitando..."; action:'start'
// liga, qualquer outro valor desliga.
const setTypingPresence = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { action } = req.body;
        if (action === 'start') {
            await client.sendPresenceAvailable();
        } else {
            await client.sendPresenceUnavailable();
        }
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/message/:id
const getMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { id } = req.params;
        const msg = await client.getMessageById(id);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });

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
        const chat = await client.getChatById(chatId);
        if (!chat) return res.status(404).json({ status: 'error', message: 'Chat not found.' });

        const messages = await chat.fetchMessages({ limit: Number.isNaN(limit) ? 20 : limit });
        const filtered = includeMe ? messages : messages.filter((m) => !m.fromMe);
        return res.json({
            status: 'success',
            messages: filtered.map(serializeMessage),
        });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/message/:id/media - devolve o arquivo em base64 dentro
// do JSON (em vez de um binario direto), para caber no mesmo padrao de
// resposta das outras rotas e nao exigir um content-type dinamico.
const downloadMedia = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;

        const { id } = req.params;
        const msg = await client.getMessageById(id);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        if (!msg.hasMedia) return res.status(400).json({ status: 'error', message: 'Message has no media.' });

        const media = await msg.downloadMedia();
        if (!media) return res.status(404).json({ status: 'error', message: 'Media not available.' });

        return res.json({
            status: 'success',
            mimetype: media.mimetype,
            data: media.data,
            filename: media.filename || null,
        });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/star
const starMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId } = req.body;
        if (!messageId) return res.status(400).json({ status: 'error', message: 'messageId is required.' });
        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        await msg.star();
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/unstar
const unstarMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId } = req.body;
        if (!messageId) return res.status(400).json({ status: 'error', message: 'messageId is required.' });
        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        await msg.unstar();
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/edit - so funciona dentro da janela de edicao que o
// proprio WhatsApp permite; fora dela a lib retorna erro.
const editMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId, text } = req.body;
        if (!messageId || text === undefined) return res.status(400).json({ status: 'error', message: 'messageId and text are required.' });
        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        const edited = await msg.edit(text);
        return res.json({ status: 'success', messageId: edited?.id?._serialized || null });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/pin - duration em segundos; sem ela, usa o padrao da lib.
const pinMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId, duration } = req.body;
        if (!messageId) return res.status(400).json({ status: 'error', message: 'messageId is required.' });
        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        const ok = await msg.pin(duration ? parseInt(duration, 10) : undefined);
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/unpin
const unpinMessage = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId } = req.body;
        if (!messageId) return res.status(400).json({ status: 'error', message: 'messageId is required.' });
        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        const ok = await msg.unpin();
        return res.json({ status: ok ? 'success' : 'error' });
    } catch (err) {
        return next(err);
    }
};

// POST /api/messages/poll/vote
const votePoll = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId, selectedOptions } = req.body;
        if (!messageId || !Array.isArray(selectedOptions)) return res.status(400).json({ status: 'error', message: 'messageId and selectedOptions are required.' });
        const msg = await client.getMessageById(messageId);
        if (!msg) return res.status(404).json({ status: 'error', message: 'Message not found.' });
        await msg.vote(selectedOptions);
        return res.json({ status: 'success' });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/search
const searchMessages = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { query, chatId, page, limit } = req.query;
        if (!query) return res.status(400).json({ status: 'error', message: 'query is required.' });
        const results = await client.searchMessages(String(query), {
            chatId,
            page: page ? parseInt(page, 10) : undefined,
            limit: limit ? parseInt(limit, 10) : 20,
        });
        return res.json({ status: 'success', messages: results.map(serializeMessage) });
    } catch (err) {
        return next(err);
    }
};

// GET /api/messages/poll/:messageId/votes
const getPollVotes = async (req, res, next) => {
    try {
        const client = await requireReadyClient(res);
        if (!client) return;
        const { messageId } = req.params;
        const votes = await client.getPollVotes(messageId);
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
