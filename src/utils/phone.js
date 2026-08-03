// Normalizacao de numeros de telefone e conversao para o formato de chat id
// que o whatsapp-web.js espera (numero@c.us / id@g.us).

const normalizePhoneNumber = (value) => {
    if (!value) return '';
    let number = String(value).replace(/[^0-9]/g, '');

    // Regra Brasil: numeros com DDI 55 e 13 digitos tem o "9" extra do celular,
    // que o WhatsApp Web nao espera no ID do chat (55 + DDD + 9 + numero = 13 digitos).
    if (number.startsWith('55') && number.length === 13) {
        number = number.slice(0, 4) + number.slice(5);
    }

    return number;
};

const toChatId = (recipient) => {
    if (!recipient) return null;
    const value = String(recipient).trim();
    if (!value) return null;

    if (value.endsWith('@c.us') || value.endsWith('@g.us')) {
        return value;
    }

    if (/^\+?\d+$/.test(value)) {
        const number = normalizePhoneNumber(value);
        return number ? `${number}@c.us` : null;
    }

    return null;
};

module.exports = {
    normalizePhoneNumber,
    toChatId,
};
