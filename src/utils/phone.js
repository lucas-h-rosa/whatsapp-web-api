// Normalizacao de numeros de telefone e conversao para o formato de JID que
// o Baileys espera (numero@s.whatsapp.net / id@g.us). O Baileys fala o
// protocolo nativo do WhatsApp (o whatsapp-web.js usava numero@c.us, que e
// especifico da pagina do WhatsApp Web).

const normalizePhoneNumber = (value) => {
    if (!value) return '';
    let number = String(value).replace(/[^0-9]/g, '');

    // Regra Brasil: numeros com DDI 55 e 13 digitos tem o "9" extra do celular,
    // que o WhatsApp nao espera no JID (55 + DDD + 9 + numero = 13 digitos).
    if (number.startsWith('55') && number.length === 13) {
        number = number.slice(0, 4) + number.slice(5);
    }

    return number;
};

const toChatId = (recipient) => {
    if (!recipient) return null;
    const value = String(recipient).trim();
    if (!value) return null;

    if (value.endsWith('@s.whatsapp.net') || value.endsWith('@g.us') || value.endsWith('@lid')) {
        return value;
    }

    if (/^\+?\d+$/.test(value)) {
        const number = normalizePhoneNumber(value);
        return number ? `${number}@s.whatsapp.net` : null;
    }

    return null;
};

module.exports = {
    normalizePhoneNumber,
    toChatId,
};
