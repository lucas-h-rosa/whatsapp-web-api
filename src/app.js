// Monta o app Express: middlewares de seguranca, arquivos estaticos,
// documentacao Swagger e o roteamento de /api. Nao sobe servidor nenhum -
// isso e responsabilidade de server.js, o que permite testar o app inteiro
// (ex.: com supertest) sem abrir uma porta de verdade.
const path = require('path');
const express = require('express');
const fileUpload = require('express-fileupload');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');

const config = require('./config/env');
const routes = require('./routes');
const sessionController = require('./controllers/session.controller');
const { ipAllowlist } = require('./middlewares/ipAllowlist');
const { apiKeyGuard } = require('./middlewares/apiKey');
const { errorHandler } = require('./middlewares/errorHandler');
const logger = require('./utils/logger');

const TAG = '[API]';

const app = express();

app.set('trust proxy', config.trustProxy);

if (config.corsAllowAll) {
    app.use(cors());
} else if (config.corsOrigins.length > 0) {
    app.use(cors({ origin: config.corsOrigins }));
}

app.use(ipAllowlist(config.allowedIps));
app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: '2mb' }));
app.use(fileUpload({ limits: { fileSize: config.maxUploadBytes } }));

app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

const openapi = require(path.join(__dirname, '..', 'docs', 'openapi.json'));
if (Array.isArray(openapi.servers) && openapi.servers.length > 0) {
    openapi.servers = openapi.servers.map((server) => {
        const updated = { ...server };
        if (updated.variables && updated.variables.port) {
            updated.variables = {
                ...updated.variables,
                port: { ...updated.variables.port, default: String(config.port) },
            };
        } else if (updated.url && updated.url.includes('{port}')) {
            updated.variables = {
                ...(updated.variables || {}),
                port: { default: String(config.port) },
            };
        } else if (updated.url && updated.url.startsWith('http://localhost')) {
            updated.url = `http://localhost:${config.port}`;
        }
        return updated;
    });
} else {
    openapi.servers = [{ url: `http://localhost:${config.port}` }];
}
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

// health check fica fora da guarda de API key: monitores de uptime/load balancer
// nao devem precisar de credencial so para saber se o processo esta de pe
app.get('/api/health', sessionController.health);

app.use('/api', (req, res, next) => {
    res.on('finish', () => {
        // 401 nao entra aqui: e o fluxo normal de "ainda nao informei a chave de
        // API" toda vez que o dashboard abre, e loga-lo a cada requisicao so
        // gera ruido no terminal sem indicar um problema de verdade.
        if (res.statusCode >= 400 && res.statusCode !== 401) {
            logger.warn(TAG, `Resposta com erro: ${req.method} ${req.originalUrl} -> ${res.statusCode}`);
        }
    });
    next();
});
app.use('/api', apiKeyGuard(config.apiKey), routes);
app.use('/api', (req, res) => {
    return res.status(404).json({ status: 'error', message: 'Route not found.' });
});

app.use(errorHandler);

// captura qualquer erro que escape do errorHandler acima (ex.: lancado fora de um handler async)
app.use((err, req, res, next) => {
    logger.error(TAG, 'Erro nao tratado:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error.' });
});

module.exports = app;
