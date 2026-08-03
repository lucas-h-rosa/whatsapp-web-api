# 💬 WhatsApp Web.js API

<p align="center">
  <a href="https://github.com/lucas-h-rosa/whatsapp-web-api">
    <img src="https://img.shields.io/badge/GitHub-whatsapp--web--api-181717?style=for-the-badge&logo=github">
  </a>
  <a href="https://www.linkedin.com/in/lucas-hochmann-rosa">
    <img src="https://img.shields.io/badge/LinkedIn-Lucas_Hochmann_Rosa-0A66C2?style=for-the-badge&logo=linkedin">
  </a>
  <a href="#-tecnologias">
    <img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white">
  </a>
  <a href="/docs">
    <img src="https://img.shields.io/badge/Swagger-OpenAPI_3-85EA2D?style=for-the-badge&logo=swagger">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/Licença-MIT-2ea44f?style=for-the-badge">
  </a>
</p>

<p align="center">🇧🇷 Português · <a href="README.en.md">🇺🇸 English</a></p>

> API REST + WebSocket para automação do WhatsApp Web usando [whatsapp-web.js](https://wwebjs.dev/). Usada para controlar uma sessão do WhatsApp via HTTP - enviando mensagens e gerenciando conversas, contatos, grupos, canais e rótulos, com um dashboard simples para testes manuais.

---

## ⚡ Início

```bash
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
cp .env.example .env    # ajuste as variáveis se necessário
npm start
# UI:    http://localhost:5555
# Docs:  http://localhost:5555/docs
```

Detalhes de cada passo nas seções abaixo.

---

## 📌 Visão Geral

A API sobe um cliente `whatsapp-web.js` (Puppeteer + WhatsApp Web) e expõe suas capacidades via REST, com um canal WebSocket para eventos em tempo real (QR code, autenticação, mudança de estado).

---

## ✨ Funcionalidades

- **Sessão:** status, QR Code, start/stop/reconnect/logout, pairing code, limpeza de sessão e cache.
- **Mensagens:** texto, mídia (upload ou URL), localização, contato, enquete, responder, encaminhar, reagir, editar, apagar, favoritar, fixar, marcar lida/não lida, baixar mídia, buscar mensagens.
- **Conversas:** listar, detalhar, fixar/arquivar/silenciar, foto.
- **Contatos:** listar, "sobre", foto, bloquear/desbloquear, resolver número → id.
- **Grupos:** criar/entrar, adicionar/remover/promover/rebaixar participantes, assunto/descrição, convite/revogação, configurações, foto.
- **Canais:** listar, criar, seguir/deixar de seguir, buscar.
- **Rótulos:** listar, rótulos de um chat, chats de um rótulo, salvar rótulos em um chat.
- **Presença:** status online/offline e indicador de "digitando".
- **WebSocket:** eventos de QR, autenticação, estado da conexão e desconexão.
- **Swagger/OpenAPI** completo em `/docs`.

---

## 🧭 Sumário

- [Arquitetura](#-arquitetura)
- [Mapa dos Módulos](#-mapa-dos-módulos)
- [Tecnologias](#-tecnologias)
- [Regras da construção do projeto](#-regras-da-construção-do-projeto)
- [Requisitos](#-requisitos)
- [Instalação](#-instalação)
- [Variáveis de Ambiente](#-variáveis-de-ambiente)
- [Execução](#-execução)
- [Endpoints Principais](#-endpoints-principais)
- [Autenticação da API](#-autenticação-da-api)
- [Dashboard de Testes](#-dashboard-de-testes)
- [Quando parar de funcionar](#-quando-parar-de-funcionar)
- [Avisos](#-avisos)
- [Autor](#-autor)
- [Licença](#-licença)

---

## 🏗️ Arquitetura

```text
whatsapp-web-api/
├── index.js                 # Entrypoint: apenas sobe src/server.js
├── package.json
├── .env.example
├── docs/
│   └── openapi.json         # Especificação OpenAPI 3 servida em /docs
├── patches/
│   └── whatsapp-web.js+*.patch  # Correção aplicada na lib via patch-package (ver "Quando parar de funcionar")
├── public/
│   └── index.html            # Dashboard de testes (HTML + CSS + JS puro)
└── src/
    ├── app.js                 # App Express: middlewares, rotas, Swagger, erros
    ├── server.js               # HTTP server + inicialização do WebSocket e do cliente WhatsApp
    ├── config/
    │   └── env.js                # Leitura e validação do .env
    ├── controllers/               # Um controller por recurso da API
    ├── routes/                     # Um router por recurso, agregados em routes/index.js
    ├── services/
    │   └── whatsapp.service.js       # Ciclo de vida do cliente whatsapp-web.js
    ├── realtime/
    │   └── ws.js                      # Servidor WebSocket, propaga eventos do service
    ├── middlewares/
    │   ├── apiKey.js                   # Guarda por x-api-key
    │   ├── ipAllowlist.js               # Guarda por IP/CIDR
    │   └── errorHandler.js               # Handler central de erros
    └── utils/
        ├── client.js                      # Guarda de "cliente pronto", usada pelos controllers
        ├── phone.js                        # Normalização de números e IDs de chat
        ├── files.js                        # Upload/limpeza de arquivos temporários
        ├── delay.js                        # Promise de espera (usada no rate-limit de envio)
        └── waState.js                      # Normaliza os estados do whatsapp-web.js
```

### Organização

- **Controllers** → validam a requisição e traduzem para chamadas do `whatsapp-web.js`.
- **Services** → dona do ciclo de vida do cliente WhatsApp (único por processo).
- **Routes** → mapeiam os endpoints REST, um arquivo por recurso.
- **Middlewares** → API key, allowlist de IP e tratamento de erros.
- **Realtime** → replica os eventos do `WhatsAppService` para todos os clientes WebSocket conectados.

---

## 🗺️ Mapa dos Módulos

| Arquivo | Função |
| ------ | ------ |
| `src/app.js` | Monta o Express: CORS, allowlist de IP, upload, estáticos, Swagger e roteamento da API. |
| `src/server.js` | Sobe o servidor HTTP, o WebSocket e inicializa o cliente WhatsApp. |
| `src/config/env.js` | Lê e valida as variáveis de ambiente, com defaults sensatos. |
| `src/services/whatsapp.service.js` | Cria/destrói o `Client` do `whatsapp-web.js`, expõe estado e emite eventos. |
| `src/realtime/ws.js` | Servidor WebSocket: broadcast de QR, autenticação, estado e desconexão. |
| `src/controllers/*.controller.js` | Um controller por recurso (messages, chats, contacts, groups, channels, labels, profile, presence, session). |
| `src/routes/*.routes.js` | Um router por recurso, todos agregados em `src/routes/index.js`. |
| `src/middlewares/apiKey.js` | Bloqueia requisições sem `x-api-key` válida, quando `API_KEY` está configurada. |
| `src/middlewares/ipAllowlist.js` | Bloqueia requisições de IPs fora da lista permitida. |
| `src/utils/waState.js` | Normaliza os estados brutos da lib para um conjunto fixo em inglês. |

---

## 🧰 Tecnologias

**Runtime:** Node.js 18+, CommonJS

**Web:** Express 5, `ws` (WebSocket), `cors`, `express-fileupload`

**WhatsApp:** [whatsapp-web.js](https://wwebjs.dev/) (Puppeteer + WhatsApp Web)

**Documentação:** `swagger-ui-express` + OpenAPI 3

**Configuração:** `dotenv`

**Frontend:** HTML + CSS + JavaScript puro (sem framework), servido estaticamente pelo próprio Express

---

## 📐 Regras da construção do projeto

- Identificadores, rotas, corpo de requisição/resposta e mensagens de log ficam em inglês.
- Comentários no código ficam em português, reservados para decisões não óbvias - o "porquê", não o "o quê".
- O texto do dashboard (`public/index.html`) fica em português: é uma ferramenta de teste manual para o próprio autor, não faz parte do contrato da API.
- Nenhuma rota duplicada: cada recurso tem um único caminho em inglês (sem aliases em português).
- Nenhuma credencial é commitada: `.env` fica fora do repositório, só `.env.example` é versionado.

---

## ⚙️ Requisitos

- Node.js >= 18
- Google Chrome ou Chromium instalado (o Puppeteer também baixa um Chromium próprio na instalação, mas usar o do sistema evita um download grande e reaproveita atualizações do navegador)

---

## 🔧 Instalação

### Windows (PowerShell ou CMD)

```powershell
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
copy .env.example .env
```

Se já tiver o Google Chrome instalado, aponte `PUPPETEER_EXECUTABLE_PATH` no `.env` para o executável (normalmente `C:\Program Files\Google\Chrome\Application\chrome.exe`) - evita baixar o Chromium do Puppeteer de novo a cada `npm install`.

### Linux / macOS

```bash
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
cp .env.example .env
```

No Linux, o Chromium baixado pelo Puppeteer depende de algumas bibliotecas do sistema que nem toda distro traz por padrão. Se o `npm start` falhar ao abrir o navegador (erro do tipo `error while loading shared libraries`), instale-as antes de tentar de novo:

```bash
# Debian/Ubuntu
sudo apt install -y libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libxcomposite1 \
  libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpangocairo-1.0-0

# Fedora
sudo dnf install -y nss atk at-spi2-atk cups-libs libXcomposite libXdamage \
  libXfixes libXrandr mesa-libgbm alsa-lib pango
```

Se preferir usar o Chrome/Chromium já instalado no sistema em vez do baixado pelo Puppeteer, aponte `PUPPETEER_EXECUTABLE_PATH` no `.env` (ex.: `/usr/bin/google-chrome` ou `/usr/bin/chromium`).

---

## 🔐 Variáveis de Ambiente

Crie `.env` a partir de `.env.example`:

| Variável | Padrão | Para que serve |
| --- | --- | --- |
| `API_WHATSAPP_PORT` | `5555` | Porta HTTP (aceita `PORT` como alias) |
| `WHATSAPP_ALLOWED_IPS` | vazio | IPs/CIDRs permitidos, separados por vírgula. Vazio libera todos |
| `API_KEY` | vazio | Chave exigida no header `x-api-key`. Vazio desabilita a autenticação |
| `CLEAR_CONNECTIONS_PASSWORD` | vazio | Senha exigida por `POST /api/clear-connections` |
| `SEND_DELAY_MS` | `5000` | Atraso entre envios em uma mesma requisição em lote |
| `SEND_TIMEOUT_MS` | `20000` | Timeout por envio de mensagem |
| `FILE_UPLOAD_MAX_BYTES` | `10485760` | Limite de tamanho de upload (bytes) |
| `TRUST_PROXY` | `false` | Habilite se a API estiver atrás de um proxy reverso |
| `CORS_ORIGINS` | vazio | Origens permitidas, separadas por vírgula, ou `*` para liberar geral |
| `PUPPETEER_HEADLESS` | `true` | Roda o Chrome sem interface gráfica |
| `PUPPETEER_ARGS` | `--no-sandbox,--disable-setuid-sandbox` | Flags extras do Chrome, separadas por vírgula |
| `PUPPETEER_EXECUTABLE_PATH` | vazio | Caminho de um Chrome/Chromium customizado |
| `WWEBJS_AUTH_PATH` | `./session` | Onde a sessão autenticada é persistida |
| `WWEBJS_CACHE_PATH` | `./.wwebjs_cache` | Cache de versão do WhatsApp Web usado pela lib |
| `WEB_VERSION` | vazio | Fixa uma versão específica do WhatsApp Web (ex.: `2.3000.1023204171`) em vez da mais recente. Mitigação para quando uma atualização do WhatsApp quebra a `whatsapp-web.js` - ver [Quando parar de funcionar](#-quando-parar-de-funcionar) |
| `WEB_VERSION_CACHE_URL` | acervo do wppconnect-team | Template de URL (com `{version}`) usado para baixar o HTML da versão fixada em `WEB_VERSION` |

---

## ▶️ Execução

```bash
npm start
```

Funciona igual no Windows, Linux e macOS - o `npm start` só roda `node index.js`. Na primeira execução, acesse o dashboard e escaneie o QR Code com o WhatsApp do celular (Aparelhos conectados → Conectar um aparelho). Para encerrar, `Ctrl+C` no terminal: o servidor recebe o sinal, fecha a conexão HTTP e o navegador do Puppeteer antes de sair, em vez de matar o processo abruptamente.

Para manter a API rodando em segundo plano (fora de uma janela de terminal aberta):

```powershell
# Windows (PowerShell) - roda como job em background da sessão atual
Start-Process node -ArgumentList "index.js" -WorkingDirectory . -WindowStyle Hidden
```

```bash
# Linux/macOS - com um gerenciador de processos como o PM2
npm install -g pm2
pm2 start index.js --name whatsapp-web-api
pm2 logs whatsapp-web-api
```

---

## 📡 Endpoints Principais

| Método | Rota | Descrição |
| ------ | ---- | --------- |
| GET | `/api/status` | Status da sessão (`connected`/`connecting`/`waiting`/`disconnected`) |
| GET | `/api/health` | Health check simples, sem autenticação por API key |
| GET | `/api/qr` | QR Code atual (PNG) |
| POST | `/api/start` \| `/stop` \| `/reconnect` \| `/logout` | Controle do ciclo de vida da sessão |
| POST | `/api/messages/send` | Enviar mensagem (texto, mídia, localização, enquete ou contato) |
| POST | `/api/messages/reply` \| `/forward` \| `/react` \| `/edit` \| `/delete` | Ações sobre uma mensagem existente |
| GET | `/api/messages/chat/{chatId}` | Mensagens recentes de um chat |
| GET | `/api/messages/search` | Busca de mensagens por texto |
| GET | `/api/chats` | Listar conversas |
| GET | `/api/contacts` | Listar contatos |
| POST | `/api/groups/create` | Criar grupo |
| GET / POST | `/api/channels` | Listar / criar canais |
| GET | `/api/labels` | Listar rótulos |
| POST | `/api/presence` | Definir presença online/offline |

Referência completa, com todos os parâmetros e schemas, em [`/docs`](http://localhost:5555/docs) (Swagger UI, a partir de [`docs/openapi.json`](docs/openapi.json)).

---

## 🔑 Autenticação da API

Se `API_KEY` estiver definida no `.env`, toda rota sob `/api` exige o header `x-api-key` (ou `?api_key=` na query). Se `WHATSAPP_ALLOWED_IPS` estiver definida, requisições fora da lista recebem `403`. Os dois mecanismos são independentes e podem ser combinados.

---

## 🖥️ Dashboard de Testes

`public/index.html` é uma interface mínima, sem dependências externas além de uma fonte do Google Fonts, para testar a API manualmente: conectar via QR Code, acompanhar o status em tempo real (via WebSocket) e enviar mensagens com anexo. Não é pensada para uso em produção - é uma ferramenta de apoio ao desenvolvimento.

---

## 🔧 Quando parar de funcionar

| Sintoma | Causa provável |
| --- | --- |
| `WhatsApp client not initialized` | O cliente ainda não terminou de inicializar; aguarde ou chame `POST /api/start` |
| Status preso em `waiting` | QR Code expirou; abra o dashboard de novo para gerar um novo código |
| `403` em todas as rotas | Seu IP não está em `WHATSAPP_ALLOWED_IPS` |
| `401` em todas as rotas `/api` | Falta o header `x-api-key` (ou está errado) |
| Sessão cai sozinha | O WhatsApp Web pode ter sido desconectado no celular, ou a versão do `whatsapp-web.js` ficou desatualizada frente ao protocolo atual |
| Vários "Autenticado"/"Cliente pronto" seguidos de "Desconectado: LOGOUT" e o processo trava em loop de erro `EBUSY: resource busy or locked` (Windows) | Bug conhecido e sem correção oficial da `whatsapp-web.js` (ver [#3232](https://github.com/wwebjs/whatsapp-web.js/issues/3232) e [#5682](https://github.com/wwebjs/whatsapp-web.js/issues/5682)): o Chromium às vezes ainda segura um arquivo do próprio perfil no instante em que a lib tenta apagá-lo após um logout. Este projeto já corrige o loop de crash em si (patch em `patches/`). Se a sessão continuar caindo logo após autenticar, o problema é o WhatsApp revogando o dispositivo do lado dele - confira em "Aparelhos conectados" no celular e, se necessário, refaça o pareamento com `POST /api/clear-connections` e um novo QR Code |
| Erro de 1-2 caracteres ao enviar mensagem ou listar conversas (ex.: `"r"`) | Falha interna da própria página do WhatsApp Web dentro do Puppeteer, causada por uma renomeação de propriedade (`_serialized` → `$1`) que o WhatsApp Web fez em julho/2026 e que a `whatsapp-web.js` ainda não corrigiu oficialmente (ver [PR #201850](https://github.com/wwebjs/whatsapp-web.js/pull/201850), aprovada mas não mesclada). Este projeto já aplica essa correção automaticamente via `patch-package` (pasta `patches/`, executado no `postinstall` do `npm install`) - se ainda assim o erro aparecer, rode `POST /api/clear-connections`, reconecte e, em último caso, fixe uma versão anterior conhecida por funcionar com `WEB_VERSION` no `.env` |

---

## ⚠️ Avisos

Este projeto usa uma biblioteca não-oficial (`whatsapp-web.js`) que automatiza o WhatsApp Web via navegador. Não é afiliado, endossado ou certificado pela WhatsApp Inc./Meta, e pode parar de funcionar sem aviso caso o WhatsApp altere seu protocolo. Use por sua conta e risco, preferencialmente com um número dedicado a testes/automação.

---

## 👨‍💻 Autor

**Lucas Hochmann Rosa**

- Repositório: <https://github.com/lucas-h-rosa/whatsapp-web-api>
- GitHub: <https://github.com/lucas-h-rosa>
- LinkedIn: <https://www.linkedin.com/in/lucas-hochmann-rosa>

---

## 📄 Licença

Licenciado sob MIT. Sinta-se livre para usar, modificar e distribuir, mantendo o aviso de copyright e atribuindo crédito a **Lucas Hochmann Rosa**.

---
