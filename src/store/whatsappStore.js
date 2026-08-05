// Persistencia local (SQLite) dos dados que o Baileys so entrega via eventos
// push (chats, contatos, mensagens, rotulos) - diferente do whatsapp-web.js,
// o Baileys fala o protocolo puro do WhatsApp e nao tem nenhum RPC de "me
// devolva todos os meus chats/contatos". Esses dados so existem aqui porque
// os handlers em whatsapp.service.js gravam cada evento (chats.upsert,
// contacts.upsert, messages.upsert etc.) assim que chegam.
//
// O arquivo sobrevive a reinicios do processo (ao contrario de manter tudo
// so em memoria), para nao perder chats/contatos/historico toda vez que o
// servidor reinicia.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

let db = null;
let bufferJSONPromise = null;

// BufferJSON e utilitario do proprio Baileys para serializar/desserializar
// objetos de mensagem em JSON preservando campos binarios (mediaKey,
// fileEncSha256 etc., que chegam como Buffer/Uint8Array) - e o mesmo
// mecanismo que o useMultiFileAuthState usa para gravar credenciais no
// disco, entao reaproveitamos em vez de reinventar.
function getBufferJSON() {
    if (!bufferJSONPromise) {
        bufferJSONPromise = import('baileys').then((m) => m.BufferJSON);
    }
    return bufferJSONPromise;
}

function toEpochSeconds(value) {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'object' && typeof value.toNumber === 'function') return value.toNumber();
    return Number(value) || 0;
}

// Extrai um texto simples da mensagem so para permitir busca (LIKE) e para
// exibir uma previa - nao tenta cobrir todo tipo de mensagem, so os mais
// comuns (o objeto bruto continua disponivel em raw_json para qualquer coisa
// mais especifica).
function extractMessageText(content) {
    if (!content) return '';
    return (
        content.conversation ||
        content.extendedTextMessage?.text ||
        content.imageMessage?.caption ||
        content.videoMessage?.caption ||
        content.documentMessage?.caption ||
        ''
    );
}

function init(dbPath) {
    if (db) return db;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.exec(`
        CREATE TABLE IF NOT EXISTS chats (
            jid TEXT PRIMARY KEY,
            name TEXT,
            is_group INTEGER NOT NULL DEFAULT 0,
            unread_count INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            pinned INTEGER NOT NULL DEFAULT 0,
            muted_until INTEGER,
            updated_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS contacts (
            jid TEXT PRIMARY KEY,
            name TEXT,
            notify TEXT,
            is_business INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS messages (
            chat_jid TEXT NOT NULL,
            message_id TEXT NOT NULL,
            from_me INTEGER NOT NULL DEFAULT 0,
            sender TEXT,
            body TEXT,
            timestamp INTEGER NOT NULL DEFAULT 0,
            raw_json TEXT NOT NULL,
            PRIMARY KEY (chat_jid, message_id)
        );
        CREATE INDEX IF NOT EXISTS idx_messages_chat_timestamp ON messages (chat_jid, timestamp DESC);

        CREATE TABLE IF NOT EXISTS labels (
            id TEXT PRIMARY KEY,
            name TEXT,
            color INTEGER,
            deleted INTEGER NOT NULL DEFAULT 0,
            predefined_id TEXT
        );

        CREATE TABLE IF NOT EXISTS label_associations (
            type TEXT NOT NULL,
            chat_jid TEXT NOT NULL,
            message_id TEXT NOT NULL DEFAULT '',
            label_id TEXT NOT NULL,
            PRIMARY KEY (type, chat_jid, message_id, label_id)
        );
    `);
    return db;
}

function requireDb() {
    if (!db) throw new Error('Store not initialized. Call init(dbPath) first.');
    return db;
}

// --- chats ---

function upsertChat(chat) {
    const now = Date.now();
    requireDb().prepare(`
        INSERT INTO chats (jid, name, is_group, unread_count, archived, pinned, muted_until, updated_at)
        VALUES (@jid, @name, @is_group, @unread_count, @archived, @pinned, @muted_until, @updated_at)
        ON CONFLICT(jid) DO UPDATE SET
            name = COALESCE(excluded.name, chats.name),
            is_group = excluded.is_group,
            unread_count = excluded.unread_count,
            archived = excluded.archived,
            pinned = excluded.pinned,
            muted_until = excluded.muted_until,
            updated_at = excluded.updated_at
    `).run({
        jid: chat.id,
        name: chat.name || null,
        is_group: chat.id.endsWith('@g.us') ? 1 : 0,
        unread_count: chat.unreadCount ?? 0,
        archived: chat.archived ? 1 : 0,
        pinned: chat.pinned ? 1 : 0,
        muted_until: chat.muteEndTime ? toEpochSeconds(chat.muteEndTime) : null,
        updated_at: now,
    });
}

function upsertChats(chats) {
    const tx = requireDb().transaction((items) => {
        for (const chat of items) upsertChat(chat);
    });
    tx(chats);
}

function updateChatFields(jid, fields) {
    const current = getChat(jid);
    if (!current) {
        upsertChat({ id: jid, ...fields });
        return;
    }
    upsertChat({
        id: jid,
        name: fields.name !== undefined ? fields.name : current.name,
        unreadCount: fields.unreadCount !== undefined ? fields.unreadCount : current.unreadCount,
        archived: fields.archived !== undefined ? fields.archived : !!current.archived,
        pinned: fields.pinned !== undefined ? fields.pinned : !!current.pinned,
        muteEndTime: fields.muteEndTime !== undefined ? fields.muteEndTime : current.muted_until,
    });
}

function deleteChat(jid) {
    requireDb().prepare('DELETE FROM chats WHERE jid = ?').run(jid);
}

function listChats() {
    return requireDb().prepare('SELECT * FROM chats ORDER BY updated_at DESC').all();
}

function getChat(jid) {
    return requireDb().prepare('SELECT * FROM chats WHERE jid = ?').get(jid) || null;
}

// --- contacts ---

function upsertContact(contact) {
    const jid = contact.id;
    if (!jid) return;
    const now = Date.now();
    requireDb().prepare(`
        INSERT INTO contacts (jid, name, notify, is_business, updated_at)
        VALUES (@jid, @name, @notify, @is_business, @updated_at)
        ON CONFLICT(jid) DO UPDATE SET
            name = COALESCE(excluded.name, contacts.name),
            notify = COALESCE(excluded.notify, contacts.notify),
            is_business = excluded.is_business,
            updated_at = excluded.updated_at
    `).run({
        jid,
        name: contact.name || contact.verifiedName || null,
        notify: contact.notify || null,
        is_business: contact.verifiedName ? 1 : 0,
        updated_at: now,
    });
}

function upsertContacts(contacts) {
    const tx = requireDb().transaction((items) => {
        for (const contact of items) upsertContact(contact);
    });
    tx(contacts);
}

function listContacts() {
    return requireDb().prepare('SELECT * FROM contacts ORDER BY name IS NULL, name COLLATE NOCASE').all();
}

// Usado para resolver um destinatario de envio digitado por nome (ver
// resolveChatId em messages.controller.js) - chats individuais nao carregam
// um nome proprio (o WhatsApp so preenche isso para grupos), entao o nome de
// exibicao de uma pessoa sempre vem do contato, nao do chat.
//
// Combinacao parcial (LIKE) alem da exata porque nomes salvos costumam ter
// emoji/decoracao (ex.: contato salvo como "Amor🫶", usuario digita so
// "Amor") - resultados exatos vem primeiro; o chamador decide o que fazer
// com mais de um resultado parcial (ver resolveChatId).
function findContactsByNameQuery(query) {
    const normalized = String(query || '').trim().toLowerCase();
    if (!normalized) return [];
    return requireDb().prepare(`
        SELECT *, (lower(name) = ? OR lower(notify) = ?) AS is_exact FROM contacts
        WHERE lower(name) LIKE '%' || ? || '%' OR lower(notify) LIKE '%' || ? || '%'
        ORDER BY is_exact DESC, name COLLATE NOCASE
        LIMIT 10
    `).all(normalized, normalized, normalized, normalized);
}

function getContact(jid) {
    return requireDb().prepare('SELECT * FROM contacts WHERE jid = ?').get(jid) || null;
}

// --- messages ---
// raw_json guarda o WAMessage inteiro (serializado com o BufferJSON do
// Baileys) porque reply/forward/edit/delete/react/pin/star/download-midia e
// voto de enquete pedem o objeto da mensagem original (ou pelo menos a key),
// nao so um ID - isso e o motivo principal de existir uma store alem de
// "listar chats".
async function saveMessage(waMessage) {
    const replacer = (await getBufferJSON()).replacer;
    const chatJid = waMessage.key?.remoteJid;
    const messageId = waMessage.key?.id;
    if (!chatJid || !messageId) return;
    requireDb().prepare(`
        INSERT INTO messages (chat_jid, message_id, from_me, sender, body, timestamp, raw_json)
        VALUES (@chat_jid, @message_id, @from_me, @sender, @body, @timestamp, @raw_json)
        ON CONFLICT(chat_jid, message_id) DO UPDATE SET
            from_me = excluded.from_me,
            sender = excluded.sender,
            body = excluded.body,
            timestamp = excluded.timestamp,
            raw_json = excluded.raw_json
    `).run({
        chat_jid: chatJid,
        message_id: messageId,
        from_me: waMessage.key.fromMe ? 1 : 0,
        sender: waMessage.key.participant || (waMessage.key.fromMe ? null : chatJid),
        body: extractMessageText(waMessage.message),
        timestamp: toEpochSeconds(waMessage.messageTimestamp),
        raw_json: JSON.stringify(waMessage, replacer),
    });
}

async function getMessage(chatJid, messageId) {
    const row = requireDb().prepare('SELECT raw_json FROM messages WHERE chat_jid = ? AND message_id = ?').get(chatJid, messageId);
    if (!row) return null;
    const reviver = (await getBufferJSON()).reviver;
    return JSON.parse(row.raw_json, reviver);
}

async function getChatMessages(chatJid, { limit = 20 } = {}) {
    const rows = requireDb().prepare('SELECT raw_json FROM messages WHERE chat_jid = ? ORDER BY timestamp DESC LIMIT ?').all(chatJid, limit);
    const reviver = (await getBufferJSON()).reviver;
    return rows.map((row) => JSON.parse(row.raw_json, reviver));
}

// Ultimas N mensagens no formato que o Baileys pede em chatModify (archive,
// markRead, clear, delete): so precisa de key + messageTimestamp, nao da
// mensagem inteira.
function getLastMessageKeys(chatJid, limit = 1) {
    const rows = requireDb().prepare('SELECT chat_jid, message_id, from_me, sender, timestamp FROM messages WHERE chat_jid = ? ORDER BY timestamp DESC LIMIT ?').all(chatJid, limit);
    return rows.map((row) => {
        const key = { remoteJid: row.chat_jid, id: row.message_id, fromMe: !!row.from_me };
        // O Baileys exige "participant" numa key de mensagem de grupo que nao e
        // nossa (chatModify valida isso em archive/delete/markRead) - sem isso,
        // a chamada falha com "Expected not from me message to have participant".
        if (!row.from_me && row.sender) key.participant = row.sender;
        return { key, messageTimestamp: row.timestamp };
    });
}

async function searchMessages({ query, chatJid, limit = 20 }) {
    const like = `%${query}%`;
    const rows = chatJid
        ? requireDb().prepare('SELECT raw_json FROM messages WHERE chat_jid = ? AND body LIKE ? ORDER BY timestamp DESC LIMIT ?').all(chatJid, like, limit)
        : requireDb().prepare('SELECT raw_json FROM messages WHERE body LIKE ? ORDER BY timestamp DESC LIMIT ?').all(like, limit);
    const reviver = (await getBufferJSON()).reviver;
    return rows.map((row) => JSON.parse(row.raw_json, reviver));
}

// --- labels (rotulos, so existe em contas WhatsApp Business) ---

function upsertLabel(label) {
    requireDb().prepare(`
        INSERT INTO labels (id, name, color, deleted, predefined_id)
        VALUES (@id, @name, @color, @deleted, @predefined_id)
        ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            color = excluded.color,
            deleted = excluded.deleted,
            predefined_id = excluded.predefined_id
    `).run({
        id: label.id,
        name: label.name || null,
        color: label.color ?? null,
        deleted: label.deleted ? 1 : 0,
        predefined_id: label.predefinedId || null,
    });
}

function listLabels() {
    return requireDb().prepare('SELECT * FROM labels WHERE deleted = 0').all();
}

function getLabel(id) {
    return requireDb().prepare('SELECT * FROM labels WHERE id = ?').get(id) || null;
}

function setLabelAssociation({ type, chatJid, messageId = '', labelId }, present) {
    if (present) {
        requireDb().prepare(`
            INSERT OR IGNORE INTO label_associations (type, chat_jid, message_id, label_id)
            VALUES (?, ?, ?, ?)
        `).run(type, chatJid, messageId, labelId);
    } else {
        requireDb().prepare(`
            DELETE FROM label_associations WHERE type = ? AND chat_jid = ? AND message_id = ? AND label_id = ?
        `).run(type, chatJid, messageId, labelId);
    }
}

function getLabelsForChat(chatJid) {
    return requireDb().prepare(`
        SELECT l.* FROM labels l
        JOIN label_associations a ON a.label_id = l.id
        WHERE a.type = 'label_jid' AND a.chat_jid = ? AND l.deleted = 0
    `).all(chatJid);
}

function getChatsForLabel(labelId) {
    return requireDb().prepare(`
        SELECT DISTINCT c.* FROM chats c
        JOIN label_associations a ON a.chat_jid = c.jid
        WHERE a.type = 'label_jid' AND a.label_id = ?
    `).all(labelId);
}

// Apaga o espelho local inteiro - usado em logout/clear-connections, porque
// uma sessao nova (outra conta ou a mesma reautenticada do zero) tornaria
// esses dados obsoletos, e o Baileys vai repopular via novo sync mesmo assim.
function clearAll() {
    requireDb().exec(`
        DELETE FROM chats;
        DELETE FROM contacts;
        DELETE FROM messages;
        DELETE FROM labels;
        DELETE FROM label_associations;
    `);
}

function close() {
    if (db) {
        db.close();
        db = null;
    }
}

module.exports = {
    init,
    close,
    clearAll,
    upsertChat,
    upsertChats,
    updateChatFields,
    deleteChat,
    listChats,
    getChat,
    upsertContact,
    upsertContacts,
    listContacts,
    getContact,
    findContactsByNameQuery,
    saveMessage,
    getMessage,
    getChatMessages,
    getLastMessageKeys,
    searchMessages,
    upsertLabel,
    listLabels,
    getLabel,
    setLabelAssociation,
    getLabelsForChat,
    getChatsForLabel,
};
