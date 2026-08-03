// Middleware de autenticacao simples por chave fixa (header x-api-key ou
// ?api_key= na query). Guarda opcional: se nenhuma API_KEY estiver
// configurada, a API fica aberta (uso local/dev).
const apiKeyGuard = (apiKey) => (req, res, next) => {
    if (!apiKey) return next();
    const provided = req.headers['x-api-key'] || req.query.api_key;
    if (provided && String(provided) === String(apiKey)) {
        return next();
    }
    return res.status(401).json({ status: 'error', message: 'Invalid API key.' });
};

module.exports = {
    apiKeyGuard,
};
