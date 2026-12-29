<div align="center">

<img src="./frontend/public/images/reclaim-logo.jpg" alt="ReClaim Logo" width="120" style="border-radius: 20px; box-shadow: 0 8px 28px rgba(238, 58, 36, 0.25);" />

# ReClaim — Smart Lost & Found Management System
### Enterprise Multi-Role Recovery Platform with Live Socket.IO Notifications, Geo-Radius Matching, Cloudinary Media & Supabase RLS

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](#)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](#)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](#)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)](#)
[![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)](#)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](#)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-v4-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](#)
[![Cloudinary](https://img.shields.io/badge/Cloudinary-Media%20CDN-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white)](#)

<p align="center">
  A production-grade lost-and-found recovery platform built with a Swiss Modernist UI, featuring <b>3 strictly enforced RBAC roles</b>, explainable geo-aware matching, interactive Leaflet map discovery, Cloudinary signed image pipelines, real-time Socket.IO alerts, and auditable custody-to-handover workflows.
</p>

[System Flowcharts](#-system-architecture--flowcharts) • [Implemented Features](#-implemented-features--capabilities) • [Tech Stack](#-technology-stack) • [Quick Start](#-quick-start) • [Directory Structure](#-project-directory-structure)

---

</div>

## 📊 System Architecture & Flowcharts

### 1. High-Level Ecosystem Architecture
```mermaid
graph TD
    subgraph Clients["🌐 Multi-Role Frontend (React 19 + TypeScript + Vite 6)"]
        UserPortal["👤 User Workspace<br/>(Lost Reports, Nearby Map, Claims)"]
        StaffPortal["📋 Staff Custody Portal<br/>(Found Intake, Matches, Handovers)"]
        AdminPortal["🛡️ Admin Governance Hub<br/>(Users, Vaults, Audit, Analytics)"]
    end

    subgraph Server["⚡ Node.js & Express 5 API Server (:5000)"]
        AuthGuard["🔐 Supabase JWT & RBAC Middleware"]
        REST["📡 REST Controllers (/api/*)"]
        SocketServer["🔄 Socket.IO Live Dispatcher<br/>(user: & role: rooms)"]
        MatchEngine["🎯 Explainable Matching Engine<br/>(Text, Haversine Geo, Time, Category)"]
        MediaGeo["🖼️ Media & Geo Pipeline<br/>(Cloudinary, Magic Bytes, Nominatim)"]
    end

    subgraph Cloud["💾 Persistence, Media & External Services"]
        Supabase[("Supabase PostgreSQL + RLS<br/>Auth & Private Storage Buckets")]
        Cloudinary[("Cloudinary CDN<br/>smart-lost-found/*")]
        OSM[("OpenStreetMap & Nominatim<br/>Forward & Reverse Geocoding")]
        FastAPI[("Optional FastAPI Scaffold (:8000)<br/>Reserved Vision AI Hook")]
    end

    UserPortal -->|HTTPS / JWT| AuthGuard
    StaffPortal -->|HTTPS / JWT| AuthGuard
    AdminPortal -->|HTTPS / JWT| AuthGuard

    AuthGuard --> REST
    REST --> MatchEngine
    REST --> MediaGeo
    REST --> Supabase
    MediaGeo --> Cloudinary
    MediaGeo --> Supabase
    MediaGeo --> OSM
    REST -.->|Future AI Slot| FastAPI

    UserPortal <-->|"WebSocket Events<br/>(notification:new, operations:updated)"| SocketServer
    StaffPortal <-->|"WebSocket Events"| SocketServer
    AdminPortal <-->|"WebSocket Events"| SocketServer
    SocketServer <--> Supabase
```

---

### 2. Complete Item Recovery Lifecycle & Real-Time State Machine
```mermaid
sequenceDiagram
    autonumber
    actor U as 👤 User (Claimant)
    actor S as 📋 Staff Officer
    actor A as 🛡️ Admin
    participant API as ⚡ ReClaim Express API
    participant WS as 🔄 Socket.IO Dispatcher

    U->>API: Submits Lost Report (LST-... + Photo + Map Pin)
    API-->>WS: Persists report & runs matching engine
    S->>API: Logs Found Item (FND-... + Photo + Storage Vault)
    API-->>WS: Broadcasts 'notification:new' & 'operations:updated'
    WS-->>U: Live Alert if Match Candidate (>= 0.42) Found

    S->>API: Reviews & Confirms Match (CONFIRMED)
    API-->>WS: Updates dashboard & user notification inbox

    U->>API: Submits Ownership Claim (CLM-... + Proof & Evidence)
    WS-->>S: Claim Arrives in Staff Verification Queue (PENDING)

    opt Additional Proof Needed
        S->>API: Requests Extra Evidence (UNDER_REVIEW)
        API-->>WS: Emits 'CLAIM_EVIDENCE_REQUESTED' + optional email
        U->>API: Uploads Additional Ownership Evidence (PENDING)
    end

    alt Claim Approved & Handover Completed
        S->>API: Approves Claim (APPROVED) -> Found Status becomes CLAIMED
        API-->>WS: Emits 'CLAIM_APPROVED' to Claimant Room
        S->>API: Records Handover (QR / ID / OTP / Staff + Reference Code)
        API-->>API: Marks Claim COMPLETED, Found RETURNED, Lost RECOVERED (409 on duplicate)
        API-->>WS: Live Recovery Update to Claimant + Audit Log Recorded
        A->>API: Inspects End-to-End Trail in audit_logs & CSV Exports
    else Claim Rejected or Cancelled
        S->>API: Rejects Claim with Reason (REJECTED)
        API-->>WS: Emits Rejection Status & Reason to Claimant
    end
```

---

### 3. Explainable Smart Matching Pipeline
```mermaid
flowchart LR
    A["Lost LST-... or Found FND-... Saved"] --> B["Fetch Eligible Opposite Records"]
    B --> C["Score Verified Features"]
    C --> D["Text 30% + Geo 20% + Time 10% + Category 5%<br/>(Vision AI 35% Slot Marked Unavailable)"]
    D --> E{"Normalized Score >= 0.42?"}
    E -- No --> F["Skip Unrelated Pair"]
    E -- Yes --> G["Upsert Candidate in matches (PENDING)<br/>with Explainable match_reasons JSON"]
    G --> H["Notify Reporter & Staff Roles<br/>(Never Auto-Recovers Item)"]
    H --> I["Staff Manual Review: CONFIRMED or REJECTED"]
```

---

### 4. Geo-Radius Discovery & Dual-Layer Media Architecture
```mermaid
flowchart TD
    A["Select Location: GPS, Leaflet Pin, or 23 City Presets"] --> B["Forward or Reverse Geocode via Nominatim"]
    B --> C["Query /api/discovery/nearby (1, 5, 10, 25+ km Haversine Radius)"]
    C --> D["Public Coordinates Shown — Custody Vault Kept Private"]

    E["Item Photo Upload (JPEG, PNG, WebP · Max 5 MB · Up to 4)"] --> F["Multer + Magic-Byte Signature Verification"]
    F --> G{"Cloudinary Configured?"}
    G -- Yes --> H["Signed Upload to smart-lost-found/*<br/>(Optimized c_fill & c_limit URLs)"]
    G -- No / Legacy --> I["Private Supabase Storage Bucket<br/>(Time-Limited Signed URLs)"]
    J["No Photo Uploaded"] --> K["Illustrative Fallback Across 25 Categories<br/>or Clean No Photo Available State"]
```

---

### 5. Role-Based Security & Demo Sandbox Isolation Boundary
```mermaid
flowchart TD
    A["Incoming Request (Bearer JWT)"] --> B["Verify Session via Supabase Auth"]
    B --> C["Load public.profiles Role & is_active Flag"]
    C --> D{"@demo.example.com Account?"}
    D -- Yes --> E["Demo Sandbox Scope Only<br/>(DEMO-* Vaults & 11 Tamil Nadu Sample City Pairs)"]
    D -- No --> F{"Enforce Verified RBAC Role"}
    F -- USER --> G["Own Lost Reports & Claims + Public Found Catalog"]
    F -- STAFF --> H["Found Intake, Custody Queue, Matches, Claims & Handovers"]
    F -- ADMIN --> I["User/Staff Provisioning, Vaults, Legacy Migration, Audit & CSV Export"]
    E --> J["Enforce PostgreSQL RLS, Self-Review Block (403) & Duplicate Guard (409)"]
    G --> J
    H --> J
    I --> J
```

---

## 💡 Implemented Features & Capabilities

- 📋 **Complete Recovery & Custody Lifecycle**: Enforces validated transitions from private lost reports (`LST-...`) and staff-logged found items (`FND-...`) through evidence-backed claims (`CLM-...`), multi-method handovers (`QR_CODE`, `ID_DOCUMENT`, `OTP`, `STAFF_VERIFIED`), and duplicate prevention (`409 Conflict`).
- 🎯 **Transparent Weighted Matching Engine**: Scores candidate pairs across verified text descriptors (`30%`), Haversine distance (`20%`), temporal proximity (`10%`), and category match (`5%`) with a `0.42` candidate threshold and human-readable reasons; honestly flags the `35%` Vision AI slot as unavailable until integrated.
- 🗺️ **Interactive Leaflet Maps & Geo-Radius Discovery**: Browser GPS detection, interactive draggable Leaflet/OpenStreetMap pin, Nominatim address/reverse search, `23` Indian city presets (Tamil Nadu & Bengaluru), and distance filtering (`1`, `5`, `10`, `25 km`, custom) while keeping internal vault locations private.
- 🖼️ **Cloudinary CDN + Legacy Storage + 25 Category Fallbacks**: Validates real file signatures (`JPEG`/`PNG`/`WebP`, up to `4` photos / `5 MB`), uploads via signed Cloudinary SDK into `smart-lost-found/*`, preserves backward-compatible signed URLs for Supabase Storage, and renders `25` canonical category photos in `ItemImage.tsx`.
- 🔄 **Authenticated Real-Time Socket.IO & Sidecar Persistence**: Joins authenticated sockets into scoped `user:<id>` and `role:<role>` rooms, emitting `notification:new` and `operations:updated` backed by PostgreSQL (`notifications` table with automatic `audit_logs` fallback) and optional Nodemailer emails.
- 🔐 **Three-Role RBAC & Isolated Demo Sandbox**: Enforces Supabase RLS and Express guards across `USER`, `STAFF`, and `ADMIN` (never allowing self-promotion or self-claim review), plus pre-confirmed Demo Login sessions strictly isolated across `11` Tamil Nadu sample city records.
- 🛡️ **Admin Governance & Media Migration Tools**: Supports confirmed user/staff account provisioning, role and active-status controls, `storage_locations` vault CRUD, live Recharts analytics, CSV report exports, audit log inspection, and legacy Supabase-to-Cloudinary dry-run/migration.

---

## 🛠️ Technology Stack

- **Frontend**: React 19 (`19.3`), TypeScript (`5.9`), Vite 6 (`6.4`), Tailwind CSS 3 (`3.4`), React Router 7, Axios, Leaflet (`1.9`) + OpenStreetMap, Socket.IO Client (`4.8`), Recharts (`3.11`), Lucide React, Framer Motion
- **Backend**: Node.js (`20+`), Express 5 (`5.3`), TypeScript (`tsx`), `@supabase/supabase-js`, Cloudinary SDK (`2.12`), Multer (`2.5`), Socket.IO (`4.8`), Helmet (`9`), CORS, `dotenv`, Nodemailer, QRCode
- **Database & Cloud**: Supabase PostgreSQL (RLS + Auth + Private Storage Buckets), Cloudinary Media CDN, Resend SMTP (Auth Mail)
- **Optional AI Scaffold**: Python 3.10+, FastAPI, Uvicorn, Pydantic (`ai-service/` health-check scaffold on `:8000`)

---

## 💻 Quick Start

### 1. Clone & Install
```powershell
git clone https://github.com/SanthoshkumarS2407/ReClaim-Management-System.git
cd ReClaim-Management-System

# Install backend & frontend dependencies
npm.cmd --prefix backend install; npm.cmd --prefix frontend install
```

### 2. Environment & Database Setup
- **Backend (`backend/.env`):** Copy `backend/.env.example` to `backend/.env` and set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CLOUDINARY_*`, and optional `SMTP_*`. Never place secret keys in frontend code.
- **Frontend (`frontend/.env` — optional in dev):** Copy `frontend/.env.example` to `frontend/.env` to override `VITE_API_BASE_URL` or `VITE_SOCKET_URL`.
- **Supabase SQL & Auth SMTP:** Apply migrations `20261219022500`–`20261224040000` in **Supabase SQL Editor** (`1–4` + claim evidence already active; running `20261222030000`–`20261224040000` enables native notifications, geo columns, and search indexes over sidecar fallbacks). Configure a verified Resend domain in **Supabase Auth SMTP** for multi-user public signup emails.

### 3. Run & Verify Application
```powershell
# Run Full Stack concurrently (Express API on :5000 + Vite Frontend on :5173)
npm.cmd run dev

# Run Typecheck, ESLint & Production Builds
npm.cmd run typecheck; npm.cmd run lint; npm.cmd run build
```

### 4. Open in Browser
- **Frontend App**: http://localhost:5173
- **Backend Health API**: http://localhost:5000/api/health

---

## 📂 Project Directory Structure

```text
ReClaim-Management-System/
├── .env.example                       # Combined backend, frontend & AI environment template
├── .gitignore                         # Excludes .env*, node_modules, dist, uploads/* & .venv
├── package.json                       # Root scripts delegating dev, typecheck, lint & build
├── README.md                          # Project overview, flowcharts, stack & setup guide
├── scripts/
│   └── run-dev.mjs                    # Concurrent backend (:5000) & frontend (:5173) dev runner
├── docs/
│   └── images/                        # Architecture & workflow diagram assets
├── ai-service/                        # Optional FastAPI scaffold (:8000, GET /health)
│   ├── requirements.txt               # FastAPI, Uvicorn, Pydantic & python-dotenv manifest
│   └── app/main.py                    # FastAPI readiness entrypoint (modelsLoaded: false)
├── uploads/                           # Local Multer directory placeholder (gitignored contents)
├── backend/
│   ├── .env.example                   # Backend env template (Supabase, Cloudinary, SMTP, CORS)
│   ├── package.json                   # Express 5, TypeScript, Supabase, Cloudinary & Socket.IO deps
│   ├── assets/demo-photos/            # 40 verified JPG assets for isolated demo dataset seeding
│   ├── supabase/migrations/           # 9 versioned SQL migrations (schema, RLS, buckets, geo, indexes)
│   └── src/
│       ├── app.ts & server.ts         # Express 5 configuration, CORS/Helmet & Socket.IO server
│       ├── config/                    # Env loader (env.ts), Supabase client (db.ts), Socket.IO (socket.ts)
│       ├── controllers/               # 13 REST controllers (/api/auth, items, matches, claims, handovers, admin...)
│       ├── middleware/                # JWT/RBAC guards, Multer magic-byte validator & rate limiters
│       ├── models/                    # PostgreSQL & media asset TypeScript contracts (database.types.ts)
│       ├── routes/                    # API router modules mounted under /api (routes/index.ts)
│       ├── services/                  # 16 domain services (matching, claims, handovers, cloudinary, geo, demo...)
│       └── utils/                     # Haversine math, error mapping, logger & input validation
└── frontend/
    ├── .env.example                   # Optional Vite client config (API URL, Socket URL, App Name)
    ├── index.html                     # ReClaim SPA entry with Swiss Red logo & Inter / Space Grotesk fonts
    ├── package.json                   # React 19, Vite 6, Tailwind CSS 3, Leaflet & Recharts deps
    ├── vite.config.ts                 # Vite proxy (/api & /socket.io -> :5000) & vendor chunks
    ├── public/images/                 # ReClaim logo & 25 canonical category fallback photographs
    └── src/
        ├── App.tsx & main.tsx         # Role-protected routes, MotionConfig & Context providers
        ├── components/                # UI modules: admin/, auth/, dashboard/, layout/, map/, notifications/, staff/, ui/, user/
        ├── context/                   # AuthProvider & NotificationProvider (token refresh & live sockets)
        ├── data/                      # 25 canonical category specs & 23 Indian/TN city presets
        ├── lib/                       # Axios API clients, Cloudinary transforms, upload & validation helpers
        ├── pages/                     # Home, Status, Auth (Login/Signup/Reset) & Role Dashboards
        └── types/                     # Shared frontend TypeScript interfaces
```

---

## 📄 Repository & Ownership
Private full-stack project manifest (`smart-lost-found`, v0.1.0) tracked in [package.json](./package.json).

© 2026 **ReClaim — Smart Lost & Found Management System**. All rights reserved.
