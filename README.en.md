# 💬 WhatsApp Web.js API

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

> REST + WebSocket API for WhatsApp Web automation built on [whatsapp-web.js](https://wwebjs.dev/). A personal project to control a WhatsApp session over HTTP: send messages, manage chats, contacts, groups, channels and labels, with a lightweight dashboard for manual testing.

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

The API boots a `whatsapp-web.js` client (Puppeteer + WhatsApp Web) and exposes its capabilities over REST, with a WebSocket channel for real-time events (QR code, authentication, state changes).

---

## ✨ Key Features

- **Session:** status, QR code, start/stop/reconnect/logout, pairing code, session and cache cleanup.
- **Messages:** text, media (upload or URL), location, contact, poll, reply, forward, react, edit, delete, star, pin, mark read/unread, download media, search messages.
- **Chats:** list, detail, pin/archive/mute, picture.
- **Contacts:** list, "about", picture, block/unblock, resolve number → id.
- **Groups:** create/join, add/remove/promote/demote participants, subject/description, invite/revoke, settings, picture.
- **Channels:** list, create, follow/unfollow, search.
- **Labels:** list, chats by label, labels by chat, set chat labels.
- **Presence:** online/offline status and typing indicator.
- **WebSocket:** QR, authentication, connection state and disconnect events.
- **Full Swagger/OpenAPI** at `/docs`.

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
├── patches/
│   └── whatsapp-web.js+*.patch  # Fix applied to the library via patch-package (see "When It Stops Working")
├── public/
│   └── index.html            # Test dashboard (plain HTML + CSS + JS)
└── src/
    ├── app.js                 # Express app: middlewares, routes, Swagger, error handling
    ├── server.js               # HTTP server + WebSocket and WhatsApp client bootstrap
    ├── config/
    │   └── env.js                # Reads and validates the .env
    ├── controllers/               # One controller per API resource
    ├── routes/                     # One router per resource, aggregated in routes/index.js
    ├── services/
    │   └── whatsapp.service.js       # Lifecycle of the whatsapp-web.js client
    ├── realtime/
    │   └── ws.js                      # WebSocket server, relays events from the service
    ├── middlewares/
    │   ├── apiKey.js                   # Guard by x-api-key
    │   ├── ipAllowlist.js               # Guard by IP/CIDR
    │   └── errorHandler.js               # Central error handler
    └── utils/
        ├── client.js                      # "Client is ready" guard, used by every controller
        ├── phone.js                        # Phone number and chat id normalization
        ├── files.js                        # Temp file upload/cleanup
        ├── delay.js                        # Wait promise (used for send rate-limiting)
        └── waState.js                      # Normalizes whatsapp-web.js connection states
```

### Organization

- **Controllers** → validate the request and translate it into `whatsapp-web.js` calls.
- **Services** → own the WhatsApp client lifecycle (a single instance per process).
- **Routes** → map the REST endpoints, one file per resource.
- **Middlewares** → API key, IP allowlist and error handling.
- **Realtime** → mirrors `WhatsAppService` events to every connected WebSocket client.

---

## 🗺️ Module Map

| File | Role |
| ------ | ------ |
| `src/app.js` | Builds the Express app: CORS, IP allowlist, uploads, static files, Swagger and API routing. |
| `src/server.js` | Boots the HTTP server, the WebSocket server and initializes the WhatsApp client. |
| `src/config/env.js` | Reads and validates environment variables, with sensible defaults. |
| `src/services/whatsapp.service.js` | Creates/destroys the `whatsapp-web.js` `Client`, exposes state and emits events. |
| `src/realtime/ws.js` | WebSocket server: broadcasts QR, authentication, state and disconnect events. |
| `src/controllers/*.controller.js` | One controller per resource (messages, chats, contacts, groups, channels, labels, profile, presence, session). |
| `src/routes/*.routes.js` | One router per resource, all aggregated in `src/routes/index.js`. |
| `src/middlewares/apiKey.js` | Rejects requests without a valid `x-api-key`, when `API_KEY` is configured. |
| `src/middlewares/ipAllowlist.js` | Rejects requests from IPs outside the allowed list. |
| `src/utils/waState.js` | Normalizes the library's raw connection states into a fixed English set. |

---

## 🧰 Tech Stack

**Runtime:** Node.js 18+, CommonJS

**Web:** Express 5, `ws` (WebSocket), `cors`, `express-fileupload`

**WhatsApp:** [whatsapp-web.js](https://wwebjs.dev/) (Puppeteer + WhatsApp Web)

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
- Google Chrome or Chromium installed (Puppeteer also downloads its own Chromium on install, but using the system one avoids a large download and reuses browser updates)

---

## 🔧 Installation

### Windows (PowerShell or CMD)

```powershell
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
copy .env.example .env
```

If you already have Google Chrome installed, point `PUPPETEER_EXECUTABLE_PATH` in `.env` to the executable (usually `C:\Program Files\Google\Chrome\Application\chrome.exe`) - avoids re-downloading Puppeteer's Chromium on every `npm install`.

### Linux / macOS

```bash
git clone https://github.com/lucas-h-rosa/whatsapp-web-api.git
cd whatsapp-web-api
npm install
cp .env.example .env
```

On Linux, the Chromium downloaded by Puppeteer depends on a few system libraries that not every distro ships by default. If `npm start` fails to launch the browser (an `error while loading shared libraries` style error), install them first:

```bash
# Debian/Ubuntu
sudo apt install -y libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libxcomposite1 \
  libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpangocairo-1.0-0

# Fedora
sudo dnf install -y nss atk at-spi2-atk cups-libs libXcomposite libXdamage \
  libXfixes libXrandr mesa-libgbm alsa-lib pango
```

If you'd rather use the system's own Chrome/Chromium instead of the one Puppeteer downloads, point `PUPPETEER_EXECUTABLE_PATH` in `.env` to it (e.g. `/usr/bin/google-chrome` or `/usr/bin/chromium`).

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
| `PUPPETEER_HEADLESS` | `true` | Runs Chrome without a UI |
| `PUPPETEER_ARGS` | `--no-sandbox,--disable-setuid-sandbox` | Extra Chrome flags, comma-separated |
| `PUPPETEER_EXECUTABLE_PATH` | empty | Path to a custom Chrome/Chromium binary |
| `WWEBJS_AUTH_PATH` | `./session` | Where the authenticated session is persisted |
| `WWEBJS_CACHE_PATH` | `./.wwebjs_cache` | WhatsApp Web version cache used by the library |
| `WEB_VERSION` | empty | Pins a specific WhatsApp Web version (e.g. `2.3000.1023204171`) instead of the latest one. Mitigation for when a WhatsApp update breaks `whatsapp-web.js` - see [When It Stops Working](#-when-it-stops-working) |
| `WEB_VERSION_CACHE_URL` | wppconnect-team archive | URL template (with `{version}`) used to download the HTML of the version pinned in `WEB_VERSION` |

---

## ▶️ Usage

```bash
npm start
```

Works the same on Windows, Linux and macOS - `npm start` just runs `node index.js`. On first run, open the dashboard and scan the QR code with WhatsApp on your phone (Linked Devices → Link a Device). To stop it, `Ctrl+C` in the terminal: the server catches the signal and closes the HTTP connection and Puppeteer's browser before exiting, instead of being killed abruptly.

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
| GET | `/api/status` | Session status (`connected`/`connecting`/`waiting`/`disconnected`) |
| GET | `/api/health` | Simple health check, not gated by the API key |
| GET | `/api/qr` | Current QR code (PNG) |
| POST | `/api/start` \| `/stop` \| `/reconnect` \| `/logout` | Session lifecycle control |
| POST | `/api/messages/send` | Send a message (text, media, location, poll or contact) |
| POST | `/api/messages/reply` \| `/forward` \| `/react` \| `/edit` \| `/delete` | Actions on an existing message |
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

## 🧯 When It Stops Working

| Symptom | Likely cause |
| --- | --- |
| `WhatsApp client not initialized` | The client hasn't finished initializing yet; wait or call `POST /api/start` |
| Status stuck on `waiting` | The QR code expired; reopen the dashboard to generate a new one |
| `403` on every route | Your IP isn't listed in `WHATSAPP_ALLOWED_IPS` |
| `401` on every `/api` route | Missing (or wrong) `x-api-key` header |
| Session drops on its own | WhatsApp Web may have been unlinked from the phone, or `whatsapp-web.js` fell behind the current protocol |
| Repeated "Authenticated"/"Client ready" followed by "Disconnected: LOGOUT", and the process gets stuck in an `EBUSY: resource busy or locked` error loop (Windows) | Known upstream `whatsapp-web.js` bug with no official fix (see [#3232](https://github.com/wwebjs/whatsapp-web.js/issues/3232) and [#5682](https://github.com/wwebjs/whatsapp-web.js/issues/5682)): Chromium sometimes still holds one of its own profile files at the exact moment the library tries to delete it after a logout. This project already fixes the crash loop itself (patch in `patches/`). If the session keeps dropping right after authenticating, WhatsApp is revoking the device on its end - check "Linked Devices" on your phone and, if needed, re-pair with `POST /api/clear-connections` and a fresh QR code |
| 1-2 character error when sending a message or listing chats (e.g. `"r"`) | Internal failure inside the WhatsApp Web page itself, running under Puppeteer, caused by a property rename (`_serialized` → `$1`) WhatsApp Web shipped in July 2026 that `whatsapp-web.js` hasn't officially fixed yet (see [PR #201850](https://github.com/wwebjs/whatsapp-web.js/pull/201850), approved but unmerged). This project already applies that fix automatically via `patch-package` (`patches/` folder, run from `npm install`'s `postinstall`) - if the error still shows up, run `POST /api/clear-connections`, reconnect, and as a last resort pin a previously known-working version with `WEB_VERSION` in `.env` |

---

## ⚠️ Disclaimer

This project relies on an unofficial library (`whatsapp-web.js`) that automates WhatsApp Web through a browser. It is not affiliated with, endorsed by, or certified by WhatsApp Inc./Meta, and may stop working without notice if WhatsApp changes its protocol. Use at your own risk, ideally with a number dedicated to testing/automation.

---

## 👨‍💻 Author

**Lucas Hochmann Rosa**

- Repository: <https://github.com/lucas-h-rosa/whatsapp-web-api>
- GitHub: <https://github.com/lucas-h-rosa>
- LinkedIn: <https://www.linkedin.com/in/lucas-hochmann-rosa>

---

## 📄 License

Licensed under MIT. Feel free to use, modify, and distribute, while keeping the copyright notice and crediting **Lucas Hochmann Rosa**.

---
