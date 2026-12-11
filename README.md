# 💬 WhatsApp API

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

> API REST + WebSocket para automação do WhatsApp usando [Baileys](https://baileys.wiki/) - fala o protocolo nativo do WhatsApp (multi-device) direto por WebSocket, sem abrir navegador. Usada para controlar uma sessão do WhatsApp via HTTP - enviando mensagens e gerenciando conversas, contatos, grupos, canais e rótulos, com um dashboard simples para testes manuais.

---

## ⚡ Início Rápido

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

A API sobe um socket [Baileys](https://baileys.wiki/) (protocolo nativo do WhatsApp, sem Puppeteer/Chrome) e expõe suas capacidades via REST, com um canal WebSocket para eventos em tempo real (QR code, autenticação, mudança de estado).

O Baileys é um cliente de protocolo puro - ele não guarda chats/contatos/histórico de mensagens sozinho, só recebe eventos conforme chegam. Este projeto persiste esses eventos num arquivo SQLite local (`storage/whatsapp.db`) para que endpoints como "listar chats" ou "histórico de uma conversa" continuem funcionando entre reinícios do servidor. Grupos são a exceção: participantes/assunto/descrição são sempre consultados ao vivo no protocolo, não dependem dessa store.

---

## ✨ Funcionalidades

- **Sessão:** status, QR Code, start/stop/reconnect/logout, pairing code, limpeza de sessão e dados locais.
- **Mensagens:** texto, mídia (upload ou URL), localização, contato, enquete (criar e ler votos), responder, encaminhar, reagir, editar, apagar, favoritar, fixar, marcar lida/não lida, baixar mídia, buscar mensagens.
- **Conversas:** listar, detalhar, fixar/arquivar, foto.
- **Contatos:** listar, "sobre", foto, bloquear/desbloquear, resolver número → JID.
- **Grupos:** criar/entrar, adicionar/remover/promover/rebaixar participantes, assunto/descrição, convite/revogação, configurações, foto.
- **Canais:** listar (seguidos), criar, seguir/deixar de seguir.
- **Rótulos:** listar, rótulos de um chat, chats de um rótulo, salvar rótulos em um chat (contas WhatsApp Business).
- **Presença:** status online/offline da conta e indicador de "digitando" por conversa.
- **WebSocket:** eventos de QR, autenticação, estado da conexão e desconexão.
- **Swagger/OpenAPI** completo em `/docs`.

Duas funcionalidades não estão disponíveis nesta versão porque a biblioteca não expõe um jeito público e estável de fazê-las: votar programaticamente numa enquete (`POST /api/messages/poll/vote`) e buscar canais públicos (`GET /api/channels/search`) - ambas retornam `501`. Ver [Limitações conhecidas](#-limitações-conhecidas).

---

## 🧭 Sumário

- [Arquitetura](#️-arquitetura)
- [Mapa dos Módulos](#️-mapa-dos-módulos)
- [Tecnologias](#-tecnologias)
- [Regras de construção do projeto](#-regras-de-construção-do-projeto)
- [Requisitos](#️-requisitos)
- [Instalação](#-instalação)
- [Variáveis de Ambiente](#-variáveis-de-ambiente)
- [Execução](#️-execução)
- [Endpoints Principais](#-endpoints-principais)
- [Autenticação da API](#-autenticação-da-api)
- [Dashboard de Testes](#️-dashboard-de-testes)
- [Limitações conhecidas](#-limitações-conhecidas)
- [Quando parar de funcionar](#-quando-parar-de-funcionar)
- [Avisos](#️-avisos)
- [Autor](#‍-autor)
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
├── public/
│   └── index.html            # Dashboard de testes (HTML + CSS + JS puro)
└── src/
    ├── app.js                 # App Express: middlewares, rotas, Swagger, erros
    ├── server.js               # HTTP server + inicialização do WebSocket, store e cliente Baileys
    ├── config/
    │   └── env.js                # Leitura e validação do .env
    ├── controllers/               # Um controller por recurso da API
    ├── routes/                     # Um router por recurso, agregados em routes/index.js
    ├── services/
    │   └── whatsapp.service.js       # Ciclo de vida do socket Baileys
    ├── store/
    │   └── whatsappStore.js           # Espelho local (SQLite) de chats/contatos/mensagens/rótulos
    ├── realtime/
    │   └── ws.js                      # Servidor WebSocket, propaga eventos do service
    ├── middlewares/
    │   ├── apiKey.js                   # Guarda por x-api-key
    │   ├── ipAllowlist.js               # Guarda por IP/CIDR
    │   └── errorHandler.js               # Handler central de erros
    └── utils/
        ├── client.js                      # Guarda de "cliente pronto", usada pelos controllers
        ├── phone.js                        # Normalização de números e JIDs
        ├── delay.js                        # Promise de espera (usada no rate-limit de envio)
        └── waState.js                      # Normaliza os estados internos do service
```

### Organização

- **Controllers** → validam a requisição e traduzem para chamadas do socket Baileys (ou da store local, para consultas).
- **Services** → dona do ciclo de vida do socket WhatsApp (único por processo).
- **Store** → persistência local dos dados que só chegam via evento (o Baileys não tem RPC de "me devolva tudo").
- **Routes** → mapeiam os endpoints REST, um arquivo por recurso.
- **Middlewares** → API key, allowlist de IP e tratamento de erros.
- **Realtime** → replica os eventos do `WhatsAppService` para todos os clientes WebSocket conectados.

---

## 🗺️ Mapa dos Módulos

| Arquivo | Função |
| ------ | ------ |
| `src/app.js` | Monta o Express: CORS, allowlist de IP, upload, estáticos, Swagger e roteamento da API. |
| `src/server.js` | Sobe o servidor HTTP, o WebSocket, a store local e inicializa o socket Baileys. |
| `src/config/env.js` | Lê e valida as variáveis de ambiente, com defaults sensatos. |
| `src/services/whatsapp.service.js` | Cria/destrói o socket Baileys, expõe estado e emite eventos. |
| `src/store/whatsappStore.js` | SQLite local: chats, contatos, mensagens e rótulos, populados pelos eventos do Baileys. |
| `src/realtime/ws.js` | Servidor WebSocket: broadcast de QR, autenticação, estado e desconexão. |
| `src/controllers/*.controller.js` | Um controller por recurso (messages, chats, contacts, groups, channels, labels, profile, presence, session). |
| `src/routes/*.routes.js` | Um router por recurso, todos agregados em `src/routes/index.js`. |
| `src/middlewares/apiKey.js` | Bloqueia requisições sem `x-api-key` válida, quando `API_KEY` está configurada. |
| `src/middlewares/ipAllowlist.js` | Bloqueia requisições de IPs fora da lista permitida. |
| `src/utils/waState.js` | Normaliza os estados internos (`CONNECTED`/`CONNECTING`/`DISCONNECTED`) para um conjunto fixo em inglês. |

---

## 🧰 Tecnologias

**Runtime:** Node.js 18+, CommonJS

**Web:** Express 5, `ws` (WebSocket), `cors`, `express-fileupload`

**WhatsApp:** [Baileys](https://baileys.wiki/) (protocolo nativo, sem Puppeteer/Chrome)

**Persistência local:** SQLite (`better-sqlite3`)

**Documentação:** `swagger-ui-express` + OpenAPI 3

**Configuração:** `dotenv`

**Frontend:** HTML + CSS + JavaScript puro (sem framework), servido estaticamente pelo próprio Express

---

## 📐 Regras de construção do projeto

- Identificadores, rotas, corpo de requisição/resposta e mensagens de log ficam em inglês.
- Comentários no código ficam em português, reservados para decisões não óbvias - o "porquê", não o "o quê".
- O texto do dashboard (`public/index.html`) fica em português: é uma ferramenta de teste manual para o próprio autor, não faz parte do contrato da API.
- Nenhuma rota duplicada: cada recurso tem um único caminho em inglês (sem aliases em português).
- Nenhuma credencial é commitada: `.env` fica fora do repositório, só `.env.example` é versionado.

---

## ⚙️ Requisitos

- Node.js >= 18

Sem mais nada além disso - diferente de versões anteriores baseadas em `whatsapp-web.js`, não é preciso ter Chrome/Chromium instalado. O Baileys fala o protocolo do WhatsApp diretamente, sem abrir navegador.

---

## 🔧 Instalação

### Windows (PowerShell ou CMD)

```powershell
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
copy .env.example .env
```

### Linux / macOS

```bash
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
cp .env.example .env
```

Em ambos, `better-sqlite3` (usado pela store local) instala um binário nativo pré-compilado para a maioria das plataformas comuns - se o `npm install` falhar tentando compilar do zero, confira se há um toolchain de build C++ disponível (`build-essential` no Debian/Ubuntu, Visual Studio Build Tools no Windows).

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
| `WHATSAPP_SESSION_PATH` | `./session` | Onde as credenciais da sessão (chaves Signal) são persistidas |
| `WHATSAPP_DB_PATH` | `./storage/whatsapp.db` | Arquivo SQLite com o espelho local de chats/contatos/mensagens/rótulos |

---

## ▶️ Execução

```bash
npm start
```

Funciona igual no Windows, Linux e macOS - o `npm start` só roda `node index.js`. Na primeira execução, acesse o dashboard e escaneie o QR Code com o WhatsApp do celular (Aparelhos conectados → Conectar um aparelho). Para encerrar, `Ctrl+C` no terminal: o servidor recebe o sinal, fecha a conexão HTTP e o socket do Baileys antes de sair, em vez de matar o processo abruptamente.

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
| GET | `/api/status` | Status da sessão (`connected`/`connecting`/`disconnected`) |
| GET | `/api/health` | Health check simples, sem autenticação por API key |
| GET | `/api/qr` | QR Code atual (PNG) |
| POST | `/api/start` \| `/stop` \| `/reconnect` \| `/logout` | Controle do ciclo de vida da sessão |
| POST | `/api/messages/send` | Enviar mensagem (texto, mídia, localização, enquete ou contato) |
| POST | `/api/messages/reply` \| `/forward` \| `/react` \| `/edit` \| `/delete` | Ações sobre uma mensagem existente (exigem `chatId` + `messageId`) |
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

## 🚧 Limitações conhecidas

Diferenças em relação a uma versão baseada em `whatsapp-web.js`, causadas pelo Baileys ser um cliente de protocolo puro (sem Store de navegador nem RPCs que o WhatsApp Web em si não expõe):

- **Ações sobre mensagens exigem `chatId`.** Responder, encaminhar, reagir, editar, apagar, favoritar e fixar uma mensagem agora pedem `chatId` junto com `messageId` (no corpo, ou `?chatId=` nas rotas `GET`). O protocolo do WhatsApp não tem conceito de "mensagem" sem o chat a que ela pertence.
- **Só mensagens vistas desde que o servidor está conectado ficam disponíveis** para essas ações e para `GET /api/messages/message/{id}`, `/media` e `/poll/{id}/votes` - elas vêm da store local (`storage/whatsapp.db`), não de uma busca no servidor do WhatsApp.
- **Votar numa enquete programaticamente não está disponível** (`POST /api/messages/poll/vote` retorna `501`) - o Baileys não expõe isso publicamente na versão instalada; ler os votos de outras pessoas (`GET /api/messages/poll/{messageId}/votes`) funciona normalmente.
- **Busca de canais públicos não está disponível** (`GET /api/channels/search` retorna `501`) pelo mesmo motivo.
- **`/api/messages/typing` agora é por conversa de verdade** - antes só ligava/desligava a presença global da conta (bug da versão anterior); use `/api/presence` se a intenção é presença online/offline geral.
- **Ações de chat inteiro (fixar/arquivar) dependem da sincronização de app-state da conta**, que em algumas contas pode ter lacunas de chave (erro `blocked on missing key to decode mutation` no log) - nesse caso o comando "funciona" do lado da API mas pode não propagar de forma confiável para o celular. Silenciar e apagar chat foram removidos desta API por depender do mesmo mecanismo.
- **Destinatário por nome (não número/JID) é resolvido pelo nome do contato salvo/pushname**, com busca parcial (útil para nomes com emoji/decoração, ex.: contato salvo como "Amor🫶" é encontrado digitando só "Amor"). Se o nome digitado bater em mais de um contato e nenhum for exato, o envio falha com um erro listando os candidatos, em vez de escolher um "no escuro".

---

## 🔧 Quando parar de funcionar

| Sintoma | Causa provável |
| --- | --- |
| `WhatsApp client not initialized` | O cliente ainda não terminou de inicializar; aguarde ou chame `POST /api/start` |
| `403` em todas as rotas | Seu IP não está em `WHATSAPP_ALLOWED_IPS` |
| `401` em todas as rotas `/api` | Falta o header `x-api-key` (ou está errado) |
| Sessão cai sozinha logo após autenticar | O WhatsApp revogou o dispositivo do lado dele (ex.: muitas reconexões seguidas podem disparar isso). Confira em "Aparelhos conectados" no celular e, se necessário, refaça o pareamento com `POST /api/clear-connections` e um novo QR Code |
| Rota de mensagem existente retorna `404 Message not found` | A mensagem não está na store local - só ficam disponíveis mensagens vistas desde que este servidor está rodando (ver [Limitações conhecidas](#-limitações-conhecidas)) |

---

## ⚠️ Avisos

Este projeto usa uma biblioteca não-oficial (Baileys) que automatiza o WhatsApp via engenharia reversa do protocolo. Não é afiliado, endossado ou certificado pela WhatsApp Inc./Meta, e pode parar de funcionar sem aviso caso o WhatsApp altere seu protocolo. Use por sua conta e risco, preferencialmente com um número dedicado a testes/automação.

---

## 👨‍💻 Autor

**Lucas Hochmann Rosa**

- Repositório: <https://github.com/lucas-h-rosa/whatsapp-web-api>
- GitHub: <https://github.com/lucas-h-rosa>
- LinkedIn: <https://www.linkedin.com/in/lucas-hochmann-rosa>
- E-mail: contato.lucashrosa@gmail.com

---

## 📄 Licença

Licenciado sob MIT. Sinta-se livre para usar, modificar e distribuir, mantendo o aviso de copyright e atribuindo crédito a **Lucas Hochmann Rosa**.

---
