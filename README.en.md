# 💬 WhatsApp API

<p align="center">
  <a href="https://github.com/lucas-h-rosa/whatsapp-web-api">
    <img src="https://img.shields.io/badge/GitHub-whatsapp--web--api-181717?style=for-the-badge&logo=github">
  </a>
  <a href="https://www.linkedin.com/in/lucas-hochmann-rosa">
    <img src="https://img.shields.io/badge/LinkedIn-Lucas_Hochmann_Rosa-0A66C2?style=for-the-badge&logo=linkedin">
  </a>
  <a href="#-tech-stack">
    <img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white">
  </a>
  <a href="/docs">
    <img src="https://img.shields.io/badge/Swagger-OpenAPI_3-85EA2D?style=for-the-badge&logo=swagger">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-2ea44f?style=for-the-badge">
  </a>
</p>

<p align="center"><a href="README.md">🇧🇷 Português</a> · 🇺🇸 English</p>

> REST + WebSocket API for WhatsApp automation built on [Baileys](https://baileys.wiki/) - speaks the native WhatsApp (multi-device) protocol directly over WebSocket, no browser involved. A personal project to control a WhatsApp session over HTTP: send messages, manage chats, contacts, groups, channels and labels, with a lightweight dashboard for manual testing.

---

## ⚡ Quick start

```bash
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
cp .env.example .env    # adjust the variables if needed
npm start
# UI:    http://localhost:5555
# Docs:  http://localhost:5555/docs
```

Details for each step below.

---

## 📌 Overview

The API boots a [Baileys](https://baileys.wiki/) socket (native WhatsApp protocol, no Puppeteer/Chrome) and exposes its capabilities over REST, with a WebSocket channel for real-time events (QR code, authentication, state changes).

Baileys is a pure protocol client - it doesn't keep chats/contacts/message history by itself, it only receives events as they arrive. This project persists those events to a local SQLite file (`storage/whatsapp.db`) so endpoints like "list chats" or "chat history" keep working across server restarts. Groups are the exception: participants/subject/description are always queried live from the protocol, they don't depend on that store.

---

## ✨ Key Features

- **Session:** status, QR code, start/stop/reconnect/logout, pairing code, session and local data cleanup.
- **Messages:** text, media (upload or URL), location, contact, poll (create and read votes), reply, forward, react, edit, delete, star, pin, mark read/unread, download media, search messages.
- **Chats:** list, detail, pin/archive, picture.
- **Contacts:** list, "about", picture, block/unblock, resolve number → JID.
- **Groups:** create/join, add/remove/promote/demote participants, subject/description, invite/revoke, settings, picture.
- **Channels:** list (followed), create, follow/unfollow.
- **Labels:** list, chats by label, labels by chat, set chat labels (WhatsApp Business accounts).
- **Presence:** account-wide online/offline status and per-chat typing indicator.
- **WebSocket:** QR, authentication, connection state and disconnect events.
- **Full Swagger/OpenAPI** at `/docs`.

Two features are not available in this version because the library doesn't expose a stable public way to do them: casting a poll vote programmatically (`POST /api/messages/poll/vote`) and public channel search (`GET /api/channels/search`) - both return `501`. See [Known Limitations](#-known-limitations).

---

## 🧭 Table of Contents

- [Architecture](#-architecture)
- [Module Map](#-module-map)
- [Tech Stack](#-tech-stack)
- [Project Ground Rules](#-project-ground-rules)
- [Requirements](#-requirements)
- [Installation](#-installation)
- [Environment Configuration](#-environment-configuration)
- [Usage](#-usage)
- [Main Endpoints](#-main-endpoints)
- [API Authentication](#-api-authentication)
- [Test Dashboard](#-test-dashboard)
- [Known Limitations](#-known-limitations)
- [When It Stops Working](#-when-it-stops-working)
- [Disclaimer](#-disclaimer)
- [Author](#-author)
- [License](#-license)

---

## 🏗️ Architecture

```text
whatsapp-web-api/
├── index.js                 # Entrypoint: just boots src/server.js
├── package.json
├── .env.example
├── docs/
│   └── openapi.json         # OpenAPI 3 spec served at /docs
├── public/
│   └── index.html            # Test dashboard (plain HTML + CSS + JS)
└── src/
    ├── app.js                 # Express app: middlewares, routes, Swagger, error handling
    ├── server.js               # HTTP server + WebSocket, local store and Baileys socket bootstrap
    ├── config/
    │   └── env.js                # Reads and validates the .env
    ├── controllers/               # One controller per API resource
    ├── routes/                     # One router per resource, aggregated in routes/index.js
    ├── services/
    │   └── whatsapp.service.js       # Lifecycle of the Baileys socket
    ├── store/
    │   └── whatsappStore.js           # Local mirror (SQLite) of chats/contacts/messages/labels
    ├── realtime/
    │   └── ws.js                      # WebSocket server, relays events from the service
    ├── middlewares/
    │   ├── apiKey.js                   # Guard by x-api-key
    │   ├── ipAllowlist.js               # Guard by IP/CIDR
    │   └── errorHandler.js               # Central error handler
    └── utils/
        ├── client.js                      # "Client is ready" guard, used by every controller
        ├── phone.js                        # Phone number and JID normalization
        ├── delay.js                        # Wait promise (used for send rate-limiting)
        └── waState.js                      # Normalizes internal connection states
```

### Organization

- **Controllers** → validate the request and translate it into Baileys socket calls (or local store queries, for reads).
- **Services** → own the WhatsApp socket lifecycle (a single instance per process).
- **Store** → local persistence for data that only arrives via events (Baileys has no "give me everything" RPC).
- **Routes** → map the REST endpoints, one file per resource.
- **Middlewares** → API key, IP allowlist and error handling.
- **Realtime** → mirrors `WhatsAppService` events to every connected WebSocket client.

---

## 🗺️ Module Map

| File | Role |
| ------ | ------ |
| `src/app.js` | Builds the Express app: CORS, IP allowlist, uploads, static files, Swagger and API routing. |
| `src/server.js` | Boots the HTTP server, the WebSocket server, the local store and initializes the Baileys socket. |
| `src/config/env.js` | Reads and validates environment variables, with sensible defaults. |
| `src/services/whatsapp.service.js` | Creates/destroys the Baileys socket, exposes state and emits events. |
| `src/store/whatsappStore.js` | Local SQLite: chats, contacts, messages and labels, populated from Baileys events. |
| `src/realtime/ws.js` | WebSocket server: broadcasts QR, authentication, state and disconnect events. |
| `src/controllers/*.controller.js` | One controller per resource (messages, chats, contacts, groups, channels, labels, profile, presence, session). |
| `src/routes/*.routes.js` | One router per resource, all aggregated in `src/routes/index.js`. |
| `src/middlewares/apiKey.js` | Rejects requests without a valid `x-api-key`, when `API_KEY` is configured. |
| `src/middlewares/ipAllowlist.js` | Rejects requests from IPs outside the allowed list. |
| `src/utils/waState.js` | Normalizes the internal connection states (`CONNECTED`/`CONNECTING`/`DISCONNECTED`) into a fixed English set. |

---

## 🧰 Tech Stack

**Runtime:** Node.js 18+, CommonJS

**Web:** Express 5, `ws` (WebSocket), `cors`, `express-fileupload`

**WhatsApp:** [Baileys](https://baileys.wiki/) (native protocol, no Puppeteer/Chrome)

**Local persistence:** SQLite (`better-sqlite3`)

**Documentation:** `swagger-ui-express` + OpenAPI 3

**Configuration:** `dotenv`

**Frontend:** plain HTML + CSS + JavaScript, no framework, served statically by Express itself

---

## 📐 Project Ground Rules

- Identifiers, routes, request/response bodies and log messages stay in English.
- Code comments stay in Portuguese, reserved for non-obvious decisions - the "why", not the "what" (the author's native language, since this is a personal project).
- The dashboard copy (`public/index.html`) stays in Portuguese: it's a manual testing tool for the author, not part of the API contract.
- No duplicated routes: every resource has a single English path (no Portuguese aliases).
- No credentials are committed: `.env` stays out of the repository, only `.env.example` is versioned.

---

## ⚙️ Requirements

- Node.js >= 18

That's it - unlike earlier `whatsapp-web.js`-based versions, no Chrome/Chromium install is needed. Baileys speaks the WhatsApp protocol directly, with no browser involved.

---

## 🔧 Installation

### Windows (PowerShell or CMD)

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

On both, `better-sqlite3` (used by the local store) installs a prebuilt native binary for most common platforms - if `npm install` fails trying to build it from source, make sure a C++ build toolchain is available (`build-essential` on Debian/Ubuntu, Visual Studio Build Tools on Windows).

---

## 🔐 Environment Configuration

Create `.env` based on `.env.example`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_WHATSAPP_PORT` | `5555` | HTTP port (accepts `PORT` as an alias) |
| `WHATSAPP_ALLOWED_IPS` | empty | Allowed IPs/CIDRs, comma-separated. Empty allows everyone |
| `API_KEY` | empty | Key required in the `x-api-key` header. Empty disables authentication |
| `CLEAR_CONNECTIONS_PASSWORD` | empty | Password required by `POST /api/clear-connections` |
| `SEND_DELAY_MS` | `5000` | Delay between sends within the same batch request |
| `SEND_TIMEOUT_MS` | `20000` | Timeout per message send |
| `FILE_UPLOAD_MAX_BYTES` | `10485760` | Upload size limit (bytes) |
| `TRUST_PROXY` | `false` | Enable if the API sits behind a reverse proxy |
| `CORS_ORIGINS` | empty | Allowed origins, comma-separated, or `*` to allow all |
| `WHATSAPP_SESSION_PATH` | `./session` | Where the session credentials (Signal keys) are persisted |
| `WHATSAPP_DB_PATH` | `./storage/whatsapp.db` | SQLite file with the local mirror of chats/contacts/messages/labels |

---

## ▶️ Usage

```bash
npm start
```

Works the same on Windows, Linux and macOS - `npm start` just runs `node index.js`. On first run, open the dashboard and scan the QR code with WhatsApp on your phone (Linked Devices → Link a Device). To stop it, `Ctrl+C` in the terminal: the server catches the signal and closes the HTTP connection and the Baileys socket before exiting, instead of being killed abruptly.

To keep the API running in the background (outside an open terminal window):

```powershell
# Windows (PowerShell) - runs as a hidden background process for the current session
Start-Process node -ArgumentList "index.js" -WorkingDirectory . -WindowStyle Hidden
```

```bash
# Linux/macOS - with a process manager like PM2
npm install -g pm2
pm2 start index.js --name whatsapp-web-api
pm2 logs whatsapp-web-api
```

---

## 📡 Main Endpoints

| Method | Route | Description |
| ------ | ----- | ----------- |
| GET | `/api/status` | Session status (`connected`/`connecting`/`disconnected`) |
| GET | `/api/health` | Simple health check, not gated by the API key |
| GET | `/api/qr` | Current QR code (PNG) |
| POST | `/api/start` \| `/stop` \| `/reconnect` \| `/logout` | Session lifecycle control |
| POST | `/api/messages/send` | Send a message (text, media, location, poll or contact) |
| POST | `/api/messages/reply` \| `/forward` \| `/react` \| `/edit` \| `/delete` | Actions on an existing message (require `chatId` + `messageId`) |
| GET | `/api/messages/chat/{chatId}` | Recent messages of a chat |
| GET | `/api/messages/search` | Search messages by text |
| GET | `/api/chats` | List chats |
| GET | `/api/contacts` | List contacts |
| POST | `/api/groups/create` | Create a group |
| GET / POST | `/api/channels` | List / create channels |
| GET | `/api/labels` | List labels |
| POST | `/api/presence` | Set online/offline presence |

Full reference, with every parameter and schema, at [`/docs`](http://localhost:5555/docs) (Swagger UI, generated from [`docs/openapi.json`](docs/openapi.json)).

---

## 🔒 API Authentication

If `API_KEY` is set in `.env`, every route under `/api` requires the `x-api-key` header (or `?api_key=` query param). If `WHATSAPP_ALLOWED_IPS` is set, requests from outside the list get a `403`. Both mechanisms are independent and can be combined.

---

## 🧪 Test Dashboard

`public/index.html` is a minimal interface, with no external dependency beyond a Google Fonts font, to test the API by hand: connect via QR code, follow the connection status live (over WebSocket) and send messages with an attachment. It is not meant for production use - it's a development aid.

---

## 🚧 Known Limitations

Differences compared to a `whatsapp-web.js`-based version, caused by Baileys being a pure protocol client (no browser Store, no RPCs that WhatsApp itself doesn't expose):

- **Actions on messages require `chatId`.** Reply, forward, react, edit, delete, star and pin now require `chatId` alongside `messageId` (in the body, or `?chatId=` on `GET` routes). The WhatsApp protocol has no concept of a "message" without the chat it belongs to.
- **Only messages seen since the server connected are available** for those actions and for `GET /api/messages/message/{id}`, `/media` and `/poll/{id}/votes` - they come from the local store (`storage/whatsapp.db`), not from a lookup on WhatsApp's own servers.
- **Casting a poll vote programmatically is not available** (`POST /api/messages/poll/vote` returns `501`) - Baileys doesn't publicly expose this in the installed version; reading votes cast by others (`GET /api/messages/poll/{messageId}/votes`) works normally.
- **Public channel search is not available** (`GET /api/channels/search` returns `501`) for the same reason.
- **`/api/messages/typing` is now truly per-chat** - it used to only toggle the account's global presence (a bug in the previous version); use `/api/presence` if you want account-wide online/offline presence.
- **Whole-chat actions (pin/archive) depend on the account's app-state sync**, which on some accounts can have key gaps (`blocked on missing key to decode mutation` in the logs) - in that case the command "succeeds" on the API side but may not reliably propagate to the phone. Chat mute and delete were removed from this API because they rely on the same mechanism.
- **A recipient given by name (not a number/JID) is resolved against the saved contact name/pushname**, with partial matching (handy for names with emoji/decoration, e.g. a contact saved as "Amor🫶" is found by typing just "Amor"). If the typed name matches more than one contact and none is an exact match, the send fails with an error listing the candidates instead of guessing.

---

## 🧯 When It Stops Working

| Symptom | Likely cause |
| --- | --- |
| `WhatsApp client not initialized` | The client hasn't finished initializing yet; wait or call `POST /api/start` |
| `403` on every route | Your IP isn't listed in `WHATSAPP_ALLOWED_IPS` |
| `401` on every `/api` route | Missing (or wrong) `x-api-key` header |
| Session drops on its own right after authenticating | WhatsApp revoked the device on its end (e.g. too many reconnects in a row can trigger this). Check "Linked Devices" on your phone and, if needed, re-pair with `POST /api/clear-connections` and a fresh QR code |
| An existing-message route returns `404 Message not found` | The message isn't in the local store - only messages seen since this server has been running are available (see [Known Limitations](#-known-limitations)) |

---

## ⚠️ Disclaimer

This project relies on an unofficial library (Baileys) that automates WhatsApp through a reverse-engineered protocol implementation. It is not affiliated with, endorsed by, or certified by WhatsApp Inc./Meta, and may stop working without notice if WhatsApp changes its protocol. Use at your own risk, ideally with a number dedicated to testing/automation.

---

## 👨‍💻 Author

**Lucas Hochmann Rosa**

- Repository: <https://github.com/lucas-h-rosa/whatsapp-web-api>
- GitHub: <https://github.com/lucas-h-rosa>
- LinkedIn: <https://www.linkedin.com/in/lucas-hochmann-rosa>
- Email: contato.lucashrosa@gmail.com

---

## 📄 License

Licensed under MIT. Feel free to use, modify, and distribute, while keeping the copyright notice and crediting **Lucas Hochmann Rosa**.

---
