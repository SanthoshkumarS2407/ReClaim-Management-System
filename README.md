<p align="left">
  <img src="frontend/public/images/reclaim-logo.jpg" alt="ReClaim Logo" width="76" />
</p>

# ReClaim

**ReClaim** is a full-stack Lost & Found management platform built to log found belongings, report lost items, match candidates transparently, verify ownership claims, and complete auditable handovers.

---

## Architecture

```mermaid
flowchart LR
    UI["React 19 + TypeScript + Vite 6\n(Swiss UI + Leaflet Maps)"] -->|"REST (JWT) + Socket.IO"| API["Express 5 + Socket.IO\n(Node.js + TypeScript :5000)"]
    API -->|"Auth + PostgreSQL (RLS)"| SB["Supabase Database & Auth"]
    API -->|"Signed Photo Uploads"| CLD["Cloudinary CDN"]
    API -->|"Legacy Signed URLs"| SBS["Supabase Private Storage"]
    API -->|"Geocoding & Reverse"| OSM["OpenStreetMap / Nominatim"]
    API -.->|"Optional Mail"| SMTP["Nodemailer SMTP"]
    API -.->|"Planned Vision AI"| AI["FastAPI AI Service (:8000)"]
```

- **Frontend (`frontend/`):** React 19 SPA with Tailwind CSS 3, React Router role guards, Axios auto-refresh interceptor, Leaflet/OpenStreetMap location picker, Socket.IO real-time updates, and Recharts analytics.
- **Backend (`backend/`):** Express 5 API handling RBAC (`USER`, `STAFF`, `ADMIN`), Multer + magic-byte upload validation, signed Cloudinary uploads, Haversine distance search, rule-based matching, handover verification, and audit logging.
- **Database & Security (`Supabase`):** PostgreSQL tables protected by non-recursive Row Level Security (RLS), private storage buckets (`public = false`), and Supabase Auth JWT verification. Secrets stay strictly inside `backend/.env`.
- **Optional Scaffolds (`ai-service/`):** Python FastAPI health-check scaffold reserved for future image similarity (`35%` weight slot); optional `SMTP_*` email alerts and `qrcode` package are installed for future transactional mail/QR extensions.

---

## Real-World Workflow

```mermaid
flowchart LR
    A["1. USER Reports Lost Item\n(LST-... + Photo + Pin)"] --> C["3. Matching Engine\n(Text, Geo, Time, Category)"]
    B["2. STAFF Registers Found Item\n(FND-... + Photo + Vault)"] --> C
    C --> D["4. Staff Confirms Match\n& Alerts USER"]
    D --> E["5. USER Submits Claim\n(CLM-... + Proof/Evidence)"]
    E --> F["6. STAFF Verifies & Approves\n(Request Evidence / Reject / Approve)"]
    F --> G["7. Verified Handover\n(RETURNED / RECOVERED + Audit)"]
```

1. **Auth & Provisioning:** Users sign up (`/signup`, email confirmation via Supabase Auth) or sign in (`/login`); Admins provision confirmed `USER`/`STAFF` accounts, and isolated `Demo USER`/`STAFF`/`ADMIN` buttons support instant sandbox testing.
2. **Report & Custody Intake:** Users file private lost reports (`LST-...`); Staff log found items (`FND-...`) with physical found coordinates separate from internal custody vaults (`storage_locations`).
3. **Explainable Matching:** Backend scores pairs (`30%` text overlap, `20%` Haversine distance, `10%` time window, `5%` category; `>= 0.42` threshold) without auto-recovering items.
4. **Claims & Verification:** Users claim matching or catalog items with proof photos; Staff request additional proof, reject with reason, or approve.
5. **Handover & Oversight:** Staff finalize handover (blocking duplicates with `409`), transitioning items to `RETURNED`/`RECOVERED`, sending live Socket.IO alerts, and recording `audit_logs` for Admin analytics and CSV exports.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 3, React Router 7, Axios, Leaflet + OpenStreetMap, Socket.IO Client, Recharts, Lucide React, Framer Motion |
| **Backend** | Node.js, Express 5, TypeScript (`tsx`), `@supabase/supabase-js`, Cloudinary SDK, Multer, Socket.IO, Helmet, CORS, `dotenv`, Nodemailer |
| **Database & Cloud** | Supabase PostgreSQL (RLS + Auth + Private Storage), Cloudinary Media CDN, Resend SMTP |
| **AI Scaffold** | Python 3.10+, FastAPI, Uvicorn, Pydantic (`GET /health` only) |

---

## Roles & API Modules

| Role | Key Capabilities |
| --- | --- |
| **USER** | Report & cancel own lost items, set GPS/map location, browse found catalog & nearby radius map (`1–25 km`), submit/track claims, view real-time notifications |
| **STAFF** | Register found items, manage Custody Queue, review/confirm matches, request evidence / approve / reject claims, complete verified handovers, view vaults |
| **ADMIN** | Create confirmed `USER`/`STAFF`/`ADMIN` accounts, manage active status & roles, manage `storage_locations`, inspect analytics, export CSV reports, review `audit_logs`, dry-run/migrate legacy media |

All APIs are mounted under `/api` (`backend/src/routes/index.ts`): `/health`, `/auth`, `/dashboard`, `/admin`, `/storage-locations`, `/found-items`, `/lost-items`, `/matches`, `/claims`, `/handovers`, `/notifications`, `/location`, `/discovery`.

---

## Folder Structure

```text
Smart-Lost-Found/
├── frontend/                  # React 19 + Vite SPA (:5173) & public/images/
├── backend/                   # Express 5 + Socket.IO API (:5000) & supabase/migrations/ (9 SQL files)
├── ai-service/                # Optional FastAPI AI scaffold (:8000)
├── scripts/run-dev.mjs        # Concurrent backend + frontend dev runner
├── .env.example               # Combined reference template
└── .gitignore                 # Excludes .env*, node_modules, dist, uploads/*, .venv
```

---

## Quick Start

### 1. Environment & Migrations
- **Backend:** Copy `backend/.env.example` -> `backend/.env` (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CLOUDINARY_*`, optional `SMTP_*`). Never expose secret keys in frontend code.
- **Frontend (optional in dev):** See `frontend/.env.example` (`VITE_API_BASE_URL`, `VITE_SOCKET_URL`, `VITE_APP_NAME`).
- **Supabase SQL & SMTP:** Migrations `1–4` (+ claim evidence bucket/column) are applied; run `20261222030000`–`20261224040000` in **Supabase SQL Editor** for native notifications, geo, and search indexes (backend sidecars handle fallbacks meanwhile). Configure a verified Resend domain in **Supabase Auth SMTP** for multi-user public signup emails.

### 2. Install & Run (Windows PowerShell)

```powershell
npm.cmd --prefix backend install; npm.cmd --prefix frontend install
npm.cmd run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend Health:** `http://localhost:5000/api/health`
- **Typecheck, Lint & Build:** `npm.cmd run typecheck; npm.cmd run lint; npm.cmd run build`
