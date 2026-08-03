// Helpers de arquivo temporario para upload de midia. O fluxo tipico e
// saveFile -> MessageMedia.fromFilePath -> removeFile, usado pelos
// controllers de mensagens, grupos e perfil sempre que a midia vem de
// upload (multipart) em vez de uma mediaUrl.
const os = require('os');
const path = require('path');
const fs = require('fs/promises');

const sanitizeFileName = (name) => {
    if (!name) return 'upload';
    return String(name).replace(/[^a-zA-Z0-9._-]/g, '_');
};

// Salva o upload em um arquivo temporario porque MessageMedia.fromFilePath exige um caminho em disco.
const saveFile = async (file) => {
    if (!file) return null;
    const safeName = sanitizeFileName(file.name);
    const filePath = path.join(os.tmpdir(), `${Date.now()}_${safeName}`);
    await file.mv(filePath);
    return filePath;
};

const removeFile = async (filePath) => {
    if (!filePath) return;
    try {
        await fs.unlink(filePath);
    } catch (err) {
        // arquivo temporario ja pode ter sido removido, sem problema
    }
};

module.exports = {
    saveFile,
    removeFile,
};
