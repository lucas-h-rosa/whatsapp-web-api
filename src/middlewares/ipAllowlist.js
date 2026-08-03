// Middleware de restricao por IP/CIDR. Usado tanto pelo Express (rotas
// HTTP) quanto pelo servidor WebSocket (src/realtime/ws.js), por isso
// extractIp/isAllowedIp sao exportados separadamente do middleware em si.
const ipRangeCheck = require('ip-range-check');

const extractIp = (req) => {
    const forwarded = req.headers['x-forwarded-for'];
    const raw = (forwarded || req.socket?.remoteAddress || req.connection?.remoteAddress || '').split(',')[0].trim();
    // remove o prefixo IPv4-mapped-IPv6 (::ffff:) pra comparar com listas de IPv4 puro
    return raw.replace('::ffff:', '');
};

const isAllowedIp = (ip, allowedIps) => {
    if (!allowedIps || allowedIps.length === 0) return true;
    return ipRangeCheck(ip, allowedIps);
};

const ipAllowlist = (allowedIps) => (req, res, next) => {
    const clientIp = extractIp(req);
    if (isAllowedIp(clientIp, allowedIps)) {
        return next();
    }
    return res.status(403).json({ status: 'error', message: 'Access denied.' });
};

module.exports = {
    ipAllowlist,
    extractIp,
    isAllowedIp,
};
