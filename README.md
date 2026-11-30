<div align="center">

<!-- Self-Hosted Animated Header Banner (Zero External Broken Links) -->
<img src="./docs/verix-header-banner.svg" width="100%" alt="MS VERIX Aadhaar Banner" />

<!-- Animated Typing Hero -->
<a href="https://github.com/J-egathis/Verix-With-Aadher">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=700&size=15&duration=2600&pause=900&color=38BDF8&center=true&vCenter=true&multiline=false&width=820&height=40&lines=Scan.+Verify+Aadhaar+%26+Live+Selfie.+Grant+Entry.;1%2C000%2B+Silver+%26+VIP+Brass+QR+Passes+in+~150ms;Verhoeff+Checksum+%7C+AES-256-GCM+Encrypted+%7C+Eye+Toggle;2-Step+Gate+Confirm+%26+Reject+%7C+Zero+Double-Entry+InnoDB" alt="Typing SVG" />
</a>

<br/>

<!-- Modern Shields Badges -->
<p>
  <img src="https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=0B1320" alt="React 18"/>
  <img src="https://img.shields.io/badge/Vite-5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 5"/>
  <img src="https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS"/>
  <img src="https://img.shields.io/badge/Node.js-ESM-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/Express-4.19-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express"/>
  <img src="https://img.shields.io/badge/MySQL-8.0_InnoDB-4479A1?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL 8"/>
</p>
<p>
  <img src="https://img.shields.io/badge/Aadhaar_Crypto-AES--256--GCM-F59E0B?style=flat-square&logo=letsencrypt&logoColor=white" alt="AES-256-GCM"/>
  <img src="https://img.shields.io/badge/Validation-UIDAI_Verhoeff-10B981?style=flat-square&logo=checkmarx&logoColor=white" alt="Verhoeff Checksum"/>
  <img src="https://img.shields.io/badge/Auth-JWT_HS256_+_Single_Device-2563EB?style=flat-square&logo=jsonwebtokens&logoColor=white" alt="JWT Single Device"/>
  <img src="https://img.shields.io/badge/Tests-55%2F55_Passing-16A34A?style=flat-square&logo=vitest&logoColor=white" alt="55/55 Tests Passing"/>
  <img src="https://img.shields.io/badge/HTTPS_Scanner-Mobile_WebRTC-7C3AED?style=flat-square&logo=webrtc&logoColor=white" alt="Mobile Camera Ready"/>
</p>

</div>

---

## ✨ Live Animated Architecture Flow

<div align="center">
  <img src="./docs/verix-aadhaar-flow.svg" width="100%" alt="MS VERIX Aadhaar Animated Flow" />
</div>

> **MS VERIX (with Aadhaar Identity Verification)** is a high-throughput, security-hardened event admission platform built for large-scale public & VIP venues. It pairs **atomic one-time cryptographic QR passes** (`SILVER` & `VIP BRASS`) with **Verhoeff-verified Aadhaar binding, dual Live Selfie + Aadhaar Card Photo capture, masked Eye-toggle display, and 2-step Gate Officer visual confirmation**.

---

## 🚀 Core Capabilities

| Module | What It Does |
|---|---|
| **🪪 Aadhaar Pass Binding Desk** (`/admin/aadhaar`) | Link printed/digital QR passes by **scanning the physical QR** or entering Pass Number (`SILVER-0001` / `BRASS-001`). Captures **Attendee Live Selfie** + **Aadhaar Card Photo** via live camera or file upload with auto-JPEG compression. |
| **👁️ Masked Aadhaar + Eye Toggle** | Displays Aadhaar masked by default (`XXXX XXXX 9012`) across Scanner, Admin QR Table, Binding Desk, and Audit Logs — with an instant **Eye icon** toggle to reveal the decrypted 12-digit number when authorized. |
| **✅ 2-Step Gate Photo Verification** (`/scanner`) | Scanning a QR inspects the pass **without consuming it yet**, displaying **side-by-side Live Selfie & Aadhaar Card Photo (Tap to Zoom)** + Aadhaar Number. Officer taps **Confirm & Grant Entry** (atomic `VERIFIED`) or **Reject (Mismatch)** (logs `ID_MISMATCH`, pass stays `UNUSED`). |
| **🚫 1 Aadhaar = 1 Pass Per Event** | Enforced at both API & MySQL (`UNIQUE KEY uq_event_aadhaar_hash`) — attempting to bind the same Aadhaar to a second pass in the same event is immediately blocked (`409 Conflict`) naming the already-linked pass. |
| **🔀 Strict vs. Warning Gate Policy** | Per-event 1-click switch in **Event Management** & **Aadhaar Binding Desk**: **Strict Mode** blocks unlinked passes (`AADHAAR_UNLINKED`) or **Warning Mode** shows a prominent alert allowing manual officer override. |
| **🎫 Bulk Silver & VIP Brass Passes** | Generates **1,000+ cryptographic passes in ~150ms** with cached 3"×5" A4 printable **PDFKit** ticket sheets, ultra-fast custom 1-bit PNG **ZIP** archives, and Executive Audit Report PDFs. |
| **🛡️ Multi-Layer Defense-in-Depth** | **Network/IP Guard** (`LAN_ONLY` / `IP_ALLOWLIST` / `GATE_PROTECTED`) + **Secret Security Gate PIN** (5-attempt lockout) + **Single-Device Session Lock** + **Instant Admin Kick-Out** + **3-Tier RBAC**. |
| **📱 Dedicated Mobile HTTPS Scanner** | Viewport-locked `html5-qrcode` + native `BarcodeDetector` live scanner with auto-HTTPS LAN redirect (`:5443`), synthesized Web Audio chimes/buzzers, confetti, and full-screen Green / Gold / Red overlays. |

---

## 🔄 2-Step Gate Verification Flow

```mermaid
sequenceDiagram
    autonumber
    participant Officer as 📱 Gate Officer (/scanner)
    participant API as ⚡ Express API (/api/verify)
    participant DB as 🗄️ MySQL InnoDB (verix_db)
    participant Vault as 🔐 Private Photo Storage

    Officer->>API: POST /api/verify/inspect (QR Payload)
    API->>DB: Query pass + event.require_aadhaar + encrypted Aadhaar
    alt Already Used / Revoked / Invalid
        DB-->>API: Existing Status + Original Holder Aadhaar
        API-->>Officer: 🔴 Red / Amber Alert (+ Original Photos on Duplicate)
    else Unlinked & Strict Mode ON
        API->>DB: Log AADHAAR_UNLINKED (Pass stays UNUSED)
        API-->>Officer: 🟠 Entry Blocked — Direct to Binding Desk
    else Valid UNUSED Pass
        API-->>Officer: 🪪 PENDING_CONFIRMATION (Masked + Full Aadhaar)
        Officer->>Vault: GET /api/qr/:id/aadhaar-photo/{selfie|aadhaar} (JWT)
        Vault-->>Officer: 🖼️ Side-by-Side Live Selfie + Aadhaar Card Photo
        alt Officer Confirms Face Match
            Officer->>API: POST /api/verify/confirm (qrId)
            API->>DB: READ COMMITTED TX → UPDATE ... WHERE id=? AND status='UNUSED'
            DB-->>API: affectedRows === 1 (Atomic Lock)
            API-->>Officer: 🟢 Silver / 🟡 VIP Brass — ENTRY GRANTED!
        else Officer Spots Impostor
            Officer->>API: POST /api/verify/reject (qrId, reason)
            API->>DB: Log ID_MISMATCH (Pass stays UNUSED)
            API-->>Officer: 🔴 ENTRY REJECTED — ID MISMATCH LOGGED
        end
    end
```

---

## 🛡️ Security & Privacy Architecture

| Security Layer | Implementation |
|---|---|
| **Aadhaar at Rest** | Encrypted using **AES-256-GCM** (random 96-bit IV + auth tag) via [aadhaarCrypto.js](./server/utils/aadhaarCrypto.js); salted SHA-256 hash enforces per-event uniqueness. |
| **Aadhaar Checksum** | Official **UIDAI Verhoeff algorithm** validates all 12 digits on both client & server (rejects invalid check digits, leading `0`/`1`, or repeated sequences). |
| **Private Photo Vault** | Stored outside `public/` in `server/storage/aadhaar/` with JPEG/PNG/WebP magic-byte validation, path-traversal guards, and authenticated streaming (`Cache-Control: private, no-store`). |
| **Race-Condition Immunity** | InnoDB `READ COMMITTED` transaction + conditional `UPDATE ... WHERE status = 'UNUSED'` guarantees only **1 of N** simultaneous scans/confirmations succeeds. |
| **Stage 2 Security Gate** | Secret PIN checked via SHA-256 `crypto.timingSafeEqual` (5-attempt / 15-min lockout) issuing an HS256 `X-Verix-Gate-Token`. |
| **Single-Device Session Lock** | Every login rotates `users.active_session_id`; logging in elsewhere or clicking **Kick Out** in Admin immediately terminates old sessions. |
| **3-Tier RBAC** | `SUPER_ADMIN` (create events, bulk generate QR passes) • `ADMIN` (bind Aadhaar, toggle policy, manage scanners, exports, audit logs) • `SCANNER` (2-step gate scanning + personal shift history). |

---

## ⚡ Quick Start

### Prerequisites
- **Node.js** `18+` (tested on Node `v24`)
- **MySQL** `8.0+` (InnoDB)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/J-egathis/Verix-With-Aadher.git
cd Verix-With-Aadher

# Install backend & frontend dependencies
cd server && npm install
cd ../client && npm install
```

### 2. Configure MySQL Database
```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS verix_db;"
mysql -u root -p verix_db < database/schema.sql
```
> *Note: On startup, `ensureDatabaseUpgrades()` also automatically upgrades existing `verix_db` installations with all Aadhaar, Selfie, and Policy columns.*

### 3. Configure Environment Variables
Copy `server/.env.example` to `server/.env` and set your credentials:
```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:5000

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=verix_db

JWT_SECRET=your_64_byte_cryptographic_hex_secret
AADHAAR_ENCRYPTION_KEY=your_32_byte_aadhaar_encryption_secret
SECURITY_GATE_PIN=Your@GatePin123
NETWORK_ACCESS_MODE=LAN_ONLY

SUPER_ADMIN_USERNAME=MSVERIX
SUPER_ADMIN_PASSWORD=Strong@Password1
ADMIN_USERNAME=Admin
ADMIN_PASSWORD=Strong@Password2
SCANNER_USERNAME=Scanner
SCANNER_DEFAULT_PASSWORD=Strong@Password3
```

### 4. Seed & Run Locally
```bash
# Seed initial roles & sample event
npm run seed

# Terminal 1 — Backend API (HTTP :5000 + Optional HTTPS :5443)
npm run server

# Terminal 2 — Frontend Vite App (http://localhost:5173)
npm run client
```

---

## 🧪 Automated Test Suites (`55 / 55` Passing)

Run both security & concurrency test suites against your local MySQL + running server:

```bash
# 1. Core 1,000-QR Bulk Generation & 10x Simultaneous Race-Condition Test (27/27)
npm test

# 2. Full Aadhaar + Live Selfie + 2-Step Gate Confirm/Reject E2E Test (28/28)
npm run test:aadhaar
```

<details>
<summary><strong>📡 Click to Expand Full REST API Reference</strong></summary>

### Security Gate & Auth (`/api/auth`)
- `GET  /api/auth/gate-status` — Check Security Gate status & network mode
- `POST /api/auth/verify-gate` — Verify Secret Gate PIN (rate-limited)
- `POST /api/auth/login` — Authenticate & acquire single-device JWT
- `GET  /api/auth/me` — Active authenticated profile
- `POST /api/auth/logout` — Revoke server-side session immediately
- `POST /api/auth/heartbeat` — Live scanner presence ping

### Events (`/api/events`)
- `GET    /api/events` — List events with Silver/Brass/Aadhaar linked stats
- `GET    /api/events/:id` — Single event details
- `POST   /api/events` — Create event with `require_aadhaar` policy (`SUPER_ADMIN`)
- `PUT    /api/events/:id` — Update event or toggle `require_aadhaar` (`ADMIN+`)
- `DELETE /api/events/:id` — Delete event, QR codes, logs & stored photos (`ADMIN+`)

### QR Generation & Aadhaar Binding (`/api/qr`)
- `POST   /api/qr/generate` — Bulk generate Silver/Brass passes (`SUPER_ADMIN`)
- `GET    /api/qr/event/:eventId` — Paginated pass explorer (filter by `status`, `passType`, `aadhaarStatus`, `search`)
- `POST   /api/qr/aadhaar/lookup` — Lookup pass by scanned QR payload or Pass Number (`ADMIN+`)
- `POST   /api/qr/:id/aadhaar` — Bind/update Verhoeff Aadhaar + Live Selfie + Aadhaar Card Photo (`ADMIN+`)
- `DELETE /api/qr/:id/aadhaar` — Unlink Aadhaar & purge photos from unused pass (`ADMIN+`)
- `GET    /api/qr/:id/aadhaar-photo/:kind` — Stream private `selfie` or `aadhaar` photo (`SCANNER`, `ADMIN`, `SUPER_ADMIN`)
- `GET    /api/qr/download/:eventId/pdf` — Printable 3"×5" A4 ticket PDF (`ADMIN+`)
- `GET    /api/qr/download/:eventId/zip` — Fast PNGs + `manifest.csv` ZIP (`ADMIN+`)
- `GET    /api/qr/download/:eventId/report-pdf` — Executive Audit Summary PDF (`ADMIN+`)
- `POST   /api/qr/:id/revoke` | `/restore` | `/reset` — Pass lifecycle controls (`ADMIN+`)

### 2-Step Gate Verification & Audit Logs (`/api/verify`)
- `POST /api/verify/inspect` — **Step 1**: Inspect pass & load dual photos + Aadhaar before decision
- `POST /api/verify/confirm` — **Step 2A**: Atomically verify & grant entry
- `POST /api/verify/reject` — **Step 2B**: Log `ID_MISMATCH` without consuming pass
- `POST /api/verify` — Legacy single-step atomic verification
- `GET  /api/verify/logs` — Paginated immutable audit trail (`ADMIN+`)
- `GET  /api/verify/my-scans` — Personal scanner shift history

### Scanners & Dashboard (`/api/users`, `/api/dashboard`)
- `GET/POST/PATCH/DELETE /api/users/scanners` — Manage scanner accounts, reset passwords, instant **Kick Out** (`POST /:id/kick`)
- `GET /api/dashboard/stats` — Real-time parallelized KPIs, Silver/Brass metrics & active scanners

</details>

<details>
<summary><strong>🗂️ Click to Expand Project Structure</strong></summary>

```text
Verix-With-Aadher/
├── docs/
│   └── verix-aadhaar-flow.svg       # Custom animated SVG architecture pipeline
├── database/
│   ├── schema.sql                   # Full InnoDB schema (Events, Passes, Aadhaar, Audit Logs)
│   └── hostinger_upgrade.sql        # Shared hosting SQL upgrade script
├── client/                          # React 18 + Vite 5 + Tailwind CSS
│   └── src/
│       ├── components/
│       │   ├── AadhaarIdentityView.jsx   # Masked Aadhaar + Eye Toggle + Dual Photo Zoom Lightbox
│       │   ├── CameraCaptureField.jsx    # Live Selfie & Aadhaar Card Camera/Upload widget
│       │   ├── AadhaarBindModal.jsx      # Inline View/Link/Edit/Unlink Aadhaar modal
│       │   └── SecurityGate.jsx          # Secret Gate PIN shield UI
│       ├── pages/
│       │   ├── AadhaarBindingPage.jsx    # Dedicated Pass Registration & Policy Desk (/admin/aadhaar)
│       │   ├── ScannerAppPage.jsx        # 2-Step Gate Camera Scanner (/scanner)
│       │   ├── QRGeneratorPage.jsx       # Bulk Generator + Aadhaar Explorer (/admin/generator)
│       │   ├── EventsPage.jsx            # Events + Strict/Warning Policy Switch (/admin/events)
│       │   ├── VerificationLogsPage.jsx  # Audit Trail + CSV Export (/admin/logs)
│       │   ├── ScannersPage.jsx          # Officer Accounts & Session Kick-Out (/admin/scanners)
│       │   ├── ReportsPage.jsx           # Executive PDF & Bulk Downloads (/admin/reports)
│       │   └── AdminDashboard.jsx        # Live 2s Auto-Sync Dashboard (/admin)
│       └── utils/aadhaarUtils.js         # Client Verhoeff check & JPEG compression
└── server/                          # Node.js ESM + Express + MySQL2
    ├── controllers/                 # aadhaarController, verifyController, qrController, ...
    ├── middleware/                  # networkGuard, securityGate, auth, role, rateLimiter
    ├── services/                    # verifyService (2-step), qrService, pdfService, zipService, exportService
    ├── utils/                       # aadhaarCrypto (Verhoeff + AES-256-GCM), aadhaarStorage, fastQrPng
    └── tests/                       # aadhaar.test.js (28 tests) + verification.test.js (27 tests)
```

</details>

---

## 👨‍💻 Developer Bio

<div align="center">

<a href="https://github.com/J-egathis">
  <img src="./docs/developer-bio.svg" width="88%" alt="Jegathis M — Full Stack Developer And Software Developer" />
</a>

<br/><br/>

| Field | Details |
| :--- | :--- |
| **👤 Name** | **Jegathis M** |
| **💼 Role** | **Full Stack Developer And Software Developer** |
| **🔗 GitHub Profile** | [**J-egathis (Jegathis M)**](https://github.com/J-egathis) |

<p>
  <a href="https://github.com/J-egathis">
    <img src="https://img.shields.io/badge/GitHub-J--egathis%20(Jegathis%20M)-181717?style=for-the-badge&logo=github&logoColor=white" alt="J-egathis GitHub Profile"/>
  </a>
  <img src="https://img.shields.io/badge/Role-Full%20Stack%20%26%20Software%20Developer-2563EB?style=for-the-badge&logo=codeforces&logoColor=white" alt="Full Stack & Software Developer"/>
</p>

<br/>

**Built with Precision for Ultra-Fast, Tamper-Proof Event Access Control**

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:D97706,50:1E3A8A,100:0B1320&height=110&section=footer&text=MS%20VERIX%20%E2%80%A2%20Scan.%20Verify%20Identity.%20Enter.&fontSize=16&fontColor=F8FAFC&fontAlignY=72" width="100%" alt="MS VERIX Footer" />

</div>
