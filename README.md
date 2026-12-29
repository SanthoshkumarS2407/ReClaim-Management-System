<p align="left">
  <img src="frontend/public/images/reclaim-logo.jpg" alt="ReClaim Logo" width="88" />
</p>

# ReClaim — Smart Lost & Found Management System

**ReClaim** is a full-stack lost-and-found management platform designed to help organizations, campuses, and communities log found belongings, let owners report lost items, match candidates transparently, verify ownership claims, and complete auditable handovers.

---

## Table of Contents

- [Project Objectives](#project-objectives)
- [Implemented vs. Planned Features](#implemented-vs-planned-features)
- [Technologies Used](#technologies-used)
- [System Architecture](#system-architecture)
- [User, Staff & Admin Roles](#user-staff--admin-roles)
- [Complete Real-World Workflow](#complete-real-world-workflow)
- [Demo Sandbox Login Instructions](#demo-sandbox-login-instructions)
- [Project Folder Structure](#project-folder-structure)
- [API Documentation](#api-documentation)
- [Database, Storage & RLS Security](#database-storage--rls-security)
- [Database Migrations](#database-migrations)
- [Environment Setup](#environment-setup)
- [Installation & Startup Commands](#installation--startup-commands)

---

## Project Objectives

1. **Centralize lost reports and found-item intake** with unique tracking reference codes (`LST-...`, `FND-...`, `CLM-...`).
2. **Preserve strict privacy and custody separation** so claimants cannot inspect another user's private lost report, sensitive identifying marks, or internal storage vault locations (`storage_locations`).
3. **Accelerate discovery & verification** through server-side keyword/category/city filters, Haversine geospatial search on an interactive map, and explainable weighted candidate matching.
4. **Ensure accountability** via multi-step claim verification (`PENDING` -> `UNDER_REVIEW` -> `APPROVED` / `REJECTED`), physical handover recording with duplicate prevention (`409 Conflict`), real-time notifications, and an immutable `audit_logs` trail.

---

## Implemented vs. Planned Features

### Currently Implemented & Verified
- Supabase Auth authentication (`/signup`, `/login`, `/forgot-password`, `/reset-password`, token refresh, global sign-out revocation, Admin-confirmed `USER` & `STAFF` provisioning).
- Strict three-role RBAC (`USER`, `STAFF`, `ADMIN`) across frontend routes, Express middleware, and PostgreSQL RLS.
- Isolated **Demo Sandbox** instant sign-in (`Demo USER`, `Demo STAFF`, `Demo ADMIN`) scoped strictly to seeded demo records.
- Lost item reporting (`USER`) and Found item custody registration (`STAFF` / `ADMIN`) with client-side image compression, binary magic-byte validation, Cloudinary uploads, Supabase Storage backward compatibility, and 25 category fallback visuals.
- Weighted rule-based matching engine (text overlap, Haversine distance, time proximity, category match) with manual Staff confirmation/rejection.
- Full claim & evidence workflow (`Claim` -> `Request Evidence` / `Reject` / `Approve` -> `Physical Handover` -> `RETURNED` / `RECOVERED`).
- Location settings & nearby discovery powered by Leaflet + OpenStreetMap + Haversine distance filtering (`1 / 5 / 10 / 25 km` or custom radius).
- Authenticated Socket.IO real-time updates + persisted notification center + Recharts analytics dashboards + Admin CSV exports & legacy media migration dry-run/runner.

### External Configuration Required / Planned Scaffolds
- **Public Self-Signup Email Delivery (`HTTP 502` under sandbox sender):** Supabase Auth SMTP currently uses Resend's testing sender (`onboarding@resend.dev`), which restricts delivery to the Resend account owner's email. Multi-user public email verification and password reset emails require verifying a custom domain in Resend and updating **Supabase Dashboard -> Authentication -> SMTP Settings**.
- **Optional Transactional Email Alerts:** `SMTP_*` variables in `backend/.env` are not configured by default; Nodemailer email alerts safely no-op until configured.
- **Pending Incremental Database Migrations (5–9):** Migrations `20261224010000`–`20261224040000` and `public.notifications` (`20261222030000`) exist in `backend/supabase/migrations/` and are pending execution in the live Supabase SQL Editor (backend services transparently use safe fallback persistence until executed).
- **Visual AI Similarity (`35%` weight) & QR Code Generation:**
  - `ai-service/` is a lightweight Python FastAPI scaffold (`GET /health` only; no ML models loaded yet). Match scoring marks the `35%` image similarity weight as unavailable until integrated.
  - `qrcode` is installed in `backend/package.json` for future handover QR verification codes; active handovers use verification method (`ID_DOCUMENT`, `SECRET_DETAILS`, `QR_OR_OTP`, `STAFF_OVERRIDE`), ID reference, or confirmation code text input.

---

## Technologies Used

### Frontend (`frontend/`)
- **React 19 (`^19.3.1`) & TypeScript (`^5.9.3`):** Component UI, role-protected views, contexts (`AuthProvider`, `NotificationProvider`).
- **Vite 6 (`^6.4.6`) & `@rollup/wasm-node`:** Development server (`:5173`), `/api` + `/socket.io` dev proxy to backend `:5000`, and production bundling (Rollup WASM override supports Windows WDAC environments).
- **Tailwind CSS 3 (`^3.4.19`):** Swiss International Typographic Style (`#FFFFFF` background, `#0A0A0A` ink, `#EE3A24` accent, responsive mobile drawer up to widescreen layouts).
- **React Router DOM 7 (`^7.18.8`):** Nested dashboard section routing and role-based route protection.
- **Axios (`^1.22.0`):** Authenticated HTTP client with automatic bearer injection, single-flight token refresh on `401`, and multipart file uploads.
- **Leaflet (`^1.9.4`) & OpenStreetMap:** Interactive pin picking, radius rings, and clickable found/lost map markers.
- **Socket.IO Client (`^4.8.4`):** Live user- and role-room updates.
- **Recharts (`^3.11.3`), Lucide React (`^1.94.0`), Framer Motion (`^12.43.0`):** System health latency charts, dashboard analytics charts, icons, and reduced-motion transitions.

### Backend (`backend/`)
- **Node.js, Express 5 (`^5.3.0`) & TypeScript (`^5.9.3`):** Layered routes -> controllers -> services API on port `5000`.
- **Supabase JS (`@supabase/supabase-js ^2.120.1`):** Server-side PostgreSQL queries, Supabase Auth token verification (`getUser`), admin user lifecycle, and private bucket signed URLs.
- **Cloudinary (`^2.12.0`) & Multer (`^2.5.0`):** In-memory multipart image upload (`<= 5 MB`), magic-byte signature validation, and signed uploads to `smart-lost-found/{lost-items,found-items,claim-evidence}/`.
- **Socket.IO (`^4.8.4`):** JWT-authenticated real-time WebSocket rooms (`user:<id>`, `role:<role>`).
- **Helmet (`^9.0.0`), CORS (`^2.8.6`), `dotenv` (`^18.0.10`):** Security headers, origin whitelisting, and env validation.
- **Nodemailer (`^10.6.7`):** Optional SMTP alert delivery when `SMTP_*` variables are configured.
- **Installed / Reserved Packages:** `qrcode`, `bcryptjs`, `jsonwebtoken` (primary auth sessions use Supabase Auth; `demoService.ts` uses HMAC helpers).

### Database, Auth & Storage
- **Supabase PostgreSQL:** Relational storage for users, items, locations, matches, claims, handovers, notifications, and audit logs.
- **Supabase Auth:** Password hashing, email confirmation links, recovery OTPs, and session tokens.
- **Supabase Private Storage + Cloudinary:** Dual-compatible image architecture preserving legacy private Supabase Storage signed URLs alongside Cloudinary CDN delivery.

### Optional AI Service (`ai-service/`)
- **Python 3.10+, FastAPI (`>=0.115.0`), Uvicorn, Pydantic:** Health-checked API scaffold (`:8000`) prepared for future image embedding similarity.

---

## System Architecture

```mermaid
flowchart LR
    Client["React 19 SPA (:5173)\nVite Proxy /api & /socket.io"] -->|"REST (JWT) + Socket.IO"| API["Express 5 + Socket.IO API (:5000)"]
    API -->|"Service Role Client + Auth"| SB["Supabase Auth & PostgreSQL (RLS)"]
    API -->|"Signed Uploads"| CLD["Cloudinary Media CDN"]
    API -->|"Signed URLs (Legacy)"| SBS["Supabase Private Storage"]
    API -->|"Nominatim Lookup"| OSM["OpenStreetMap Geocoding"]
    API -.->|"Optional Future"| SMTP["Nodemailer SMTP"]
    API -.->|"Optional Planned"| AI["FastAPI AI Service (:8000)"]
```

- **Frontend-to-Backend Boundary:** The React bundle never receives `SUPABASE_SECRET_KEY`, `CLOUDINARY_API_SECRET`, or SMTP credentials. All privileged writes, signed upload signatures, storage URL signing, and RBAC checks execute on the Express backend.

---

## User, Staff & Admin Roles

| Capability | `USER` | `STAFF` | `ADMIN` |
| --- | :---: | :---: | :---: |
| Public signup (verified `USER` only), login, password reset, edit own profile | Yes | Yes | Yes |
| Report lost item (`LST-...`), view & cancel own lost reports | Yes | Own + Ops view | Full oversight |
| Browse sanitized found catalog & nearby map discovery | Yes | Yes | Yes |
| Submit ownership claim & upload evidence (`CLM-...`), cancel own claim | Yes | — | — |
| Register found items (`FND-...`), manage custody queue & storage vaults | — | Yes | Yes |
| Confirm/reject match candidates, review claims, record physical handovers | — | Yes | Yes |
| Read staff storage locations list (`SNO-1`, etc.) | — | Read | Full CRUD |
| Provision `USER` / `STAFF` / `ADMIN` accounts, change roles, activate/deactivate users | — | — | Yes |
| View audit logs, export CSV reports, run legacy media migration | — | — | Yes |

---

## Complete Real-World Workflow

```mermaid
flowchart TD
    S1["1. USER Registers / Signs In"] --> S2["2. USER Reports Lost Item + Photo + Coordinates"]
    S2 --> S3["3. STAFF Registers Found Item + Photo + Storage Vault"]
    S3 --> S4["4. Backend Matching Engine Scores Candidate Pairs"]
    S4 --> S5["5. USER Submits Ownership Claim + Evidence Photos"]
    S5 --> S6["6. STAFF Reviews Evidence (Request More / Reject / Approve)"]
    S6 -->|"APPROVED"| S7["7. STAFF Completes Verified Physical Handover"]
    S7 --> S8["8. USER Tracks Final Status (RECOVERED) & Notifications"]
    S7 --> S9["9. ADMIN Monitors Users, Staff, Records, Charts & Audit Logs"]
```

1. **User registers / logs in:** Self-registration (`/signup`) provisions a `USER` profile requiring email confirmation; Admin-created accounts or seeded demo logins sign in directly via `/login`.
2. **User reports a lost item (`/dashboard/user/report-lost`):** Submits item title, category, brand, color, description, distinguishing marks, last seen location, GPS/map coordinates, timestamp, and optional photos to generate a private `LST-...` report.
3. **Staff registers found items (`/dashboard/staff/register-found`):** Logs found item attributes, photos, found coordinates, and internal custody vault placement (`storage_locations`), creating a `FND-...` record in the Custody Queue.
4. **System identifies potential matches:** Backend `matchingService` compares active lost/found records (`30%` text token overlap, `20%` Haversine distance, `10%` timestamp proximity, `5%` category similarity; threshold `>= 0.42`). Staff confirm credible matches in **Matching Review**.
5. **User submits a claim (`/dashboard/user/items/:id` or `/dashboard/user/matches`):** Submits private ownership proof and optional supporting evidence photos (`CLM-...`).
6. **Staff reviews and verifies the claim (`/dashboard/staff/claims`):** Evaluates proof/evidence, optionally requests extra proof (`UNDER_REVIEW`), rejects mismatches with a reason (`REJECTED`), or approves (`APPROVED`).
7. **Staff completes physical handover (`/dashboard/staff/handovers`):** Verifies the approved claim, item reference code, verification method, recipient ID reference, and notes, marking the found item `RETURNED`, claim `COMPLETED`, and linked lost report `RECOVERED` (duplicate handovers rejected with `409`).
8. **User tracks recovery status (`/dashboard/user/my-reports`, `/claims`, `/notifications`):** Sees live progress bars, Socket.IO alerts, and final `RECOVERED` confirmation.
9. **Admin manages platform operations (`/dashboard/admin/*`):** Creates confirmed `USER` accounts and `STAFF`/`ADMIN` accounts, toggles active status, manages `storage_locations`, exports CSV reports, inspects Cloudinary migration status, and audits every critical mutation in `audit_logs`.

---

## Demo Sandbox Login Instructions

`/login` provides one-click **Demo Sandbox Access** buttons (`Demo USER`, `Demo STAFF`, `Demo ADMIN`) backed by real Supabase Auth JWTs via `POST /api/auth/demo-login` (`backend/src/services/demoService.ts`):

- Demo accounts sign into pre-confirmed isolated `@demo.example.com` sandbox accounts with seeded sample lost/found items, claims, and demo vaults (`DEMO-VAULT-A`, `DEMO-DESK-1`).
- Backend partition rules strictly block demo accounts from reading/modifying production user data, creating/deactivating real accounts, or mutating real operational items (`403 DEMO_SANDBOX_RESTRICTION`).
- No passwords or service-role credentials are stored in frontend source code.

---

## Project Folder Structure

```text
Smart-Lost-Found/
├── package.json                         # Root workspace scripts (dev, typecheck, lint, build)
├── scripts/
│   └── run-dev.mjs                      # Spawns backend (:5000) and frontend (:5173) concurrently
├── .env.example                         # Reference template documenting backend, frontend & AI vars
├── .gitignore                           # Ignores .env, .env.*, node_modules, dist, uploads, venv
├── README.md
├── frontend/
│   ├── .env.example                     # Frontend-safe Vite variables template (VITE_*)
│   ├── index.html                       # Document title & ReClaim favicon (/images/reclaim-logo.jpg)
│   ├── public/images/
│   │   ├── reclaim-logo.jpg             # Official ReClaim brand logo
│   │   └── categories/                  # 25 canonical category JPEG fallbacks + manifest.json
│   └── src/
│       ├── components/
│       │   ├── admin/                   # AdminOperationsPanels, AdminSystemSettingsPanel, StorageLocationsManager
│       │   ├── auth/                    # AuthShell, ProtectedRoute
│       │   ├── dashboard/               # DashboardShell (sidebar, mobile drawer, ProfileEditorForm), DashboardCharts
│       │   ├── layout/                  # MainLayout, Navbar, Footer
│       │   ├── map/                     # LeafletMap, LocationPickerWidget, CityCombobox
│       │   ├── notifications/           # NotificationBar
│       │   ├── staff/                   # FoundItemRegistrationForm, StaffCustodyQueue, StaffOperationsWorkspace, StaffStorageLocationsView
│       │   ├── ui/                      # ItemImage, MultiPhotoPicker, ImageLightboxModal, AlertBanner, PasswordInput
│       │   └── user/                    # LostItemReportForm, FoundItemsCatalogSearch, LostItemsCatalogSearch, NearbyItemsDiscoveryPage, FoundItemDetailPanel, DiscoveryLostDetailPanel, MyLostItemsPanel, MyMatchesAndClaimsPanel, UserLocationPage
│       ├── context/                     # AuthProvider, NotificationProvider
│       ├── data/                        # Category image resolver & Tamil Nadu location presets
│       ├── lib/                         # Axios client (api.ts), feature API helpers, image optimization, validation
│       ├── pages/                       # HomePage, StatusPage, NotFoundPage, auth pages, User/Staff/Admin dashboards
│       └── types/
├── backend/
│   ├── .env.example                     # Backend server environment template
│   ├── assets/demo-photos/              # Curated demo item JPEG assets
│   ├── supabase/migrations/             # 9 ordered SQL schema, RLS, bucket & index migrations
│   └── src/
│       ├── config/                      # env.ts, db.ts, cloudinary.ts, socket.ts
│       ├── controllers/                 # 13 REST controller modules
│       ├── middleware/                  # authMiddleware, uploadMiddleware, rateLimitMiddleware, errorHandler
│       ├── models/                      # database.types.ts
│       ├── routes/                      # 13 Express route files mounted under /api
│       ├── services/                    # Domain business logic & Supabase/Cloudinary integrations
│       └── utils/                       # ApiError, geo.ts, fileSignature, validation, logger
├── ai-service/                          # Optional FastAPI service scaffold (health endpoint only)
└── uploads/                             # Gitignored local upload workspace placeholder
```

---

## API Documentation

Base URL: `/api` (mounted in [backend/src/routes/index.ts](file:///c:/Users/DELL/OneDrive/Desktop/Projects/Smart-Lost-Found/backend/src/routes/index.ts))

| Module & Path | Endpoints | Access |
| --- | --- | --- |
| **Health** (`/api`) | `GET /health` | Public |
| **Auth** (`/api/auth`) | `POST /signup`, `POST /login`, `POST /demo-login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `GET /me`, `PATCH /profile` | Public (`signup`–`reset`); Authenticated (`me`, `profile`) |
| **Dashboards** (`/api/dashboard`) | `GET /user`, `GET /staff`, `GET /admin` | `USER` / `STAFF` / `ADMIN` |
| **Admin** (`/api/admin`) | `GET /users`, `POST /users`, `POST /users/user`, `PATCH /users/:id/role`, `GET /audit-logs`, `GET /reports/export`, `GET /media/status`, `POST /media/migrate-legacy`, `POST /demo-dataset/seed`, `DELETE /demo-dataset` | `ADMIN` only |
| **Storage Locations** (`/api/storage-locations`) | `GET /`, `POST /`, `PATCH /:id` | `GET`: `STAFF`/`ADMIN`; `POST`/`PATCH`: `ADMIN` |
| **Found Items** (`/api/found-items`) | `GET /catalog`, `GET /catalog/:id`, `GET /:id`, `GET /`, `POST /`, `PATCH /:id` | Catalog/Detail: `USER`/`STAFF`/`ADMIN`; Intake/Manage: `STAFF`/`ADMIN` |
| **Lost Items** (`/api/lost-items`) | `GET /`, `GET /catalog`, `GET /:id`, `POST /`, `PATCH /:id` | `USER` (own private) / `STAFF` & `ADMIN` |
| **Matches** (`/api/matches`) | `GET /`, `POST /recompute`, `PATCH /:id` | `GET`: `USER` (own confirmed) / `STAFF` & `ADMIN`; Review/Recompute: `STAFF`/`ADMIN` |
| **Claims** (`/api/claims`) | `GET /`, `POST /`, `PATCH /:id/evidence`, `PATCH /:id/cancel`, `PATCH /:id/review` | Claimant (`USER`); Review: `STAFF`/`ADMIN` |
| **Handovers** (`/api/handovers`) | `GET /`, `POST /` | `GET`: `USER`/`STAFF`/`ADMIN`; Record: `STAFF`/`ADMIN` |
| **Notifications** (`/api/notifications`) | `GET /`, `PATCH /read-all`, `PATCH /:id/read` | Authenticated (owner-scoped) |
| **Location** (`/api/location`) | `GET /search`, `GET /reverse`, `GET /preferred`, `PUT /preferred` | Authenticated |
| **Discovery** (`/api/discovery`) | `GET /nearby`, `GET /items/:itemType/:id` | Authenticated (privacy-redacted) |

---

## Database, Storage & RLS Security

- **Row Level Security (RLS):** Enabled across private tables (`profiles`, `lost_items`, `found_items`, `matches`, `claims`, `handovers`, `audit_logs`, `storage_locations`) with non-recursive `SECURITY DEFINER` role checks.
- **Role Escalation Prevention:** Public `/signup` forces `USER`; `PATCH /api/auth/profile` rejects `role` or `isActive` payloads with `403`, backed by database triggers.
- **Private Media & Signatures:** Uploaded files are validated by both MIME allowlist (`JPG`, `PNG`, `WebP`) and binary magic-byte signatures, capped by `MAX_FILE_SIZE_MB` (`5 MB`), and stored either in organized Cloudinary folders or private Supabase Storage buckets (`public = false`) served via signed URLs.
- **Backend-Only Secrets:** `SUPABASE_SECRET_KEY`, `CLOUDINARY_API_SECRET`, `JWT_SECRET`, and `SMTP_PASS` are never exposed in Vite (`VITE_*`) or frontend responses.
- **Rate Limiting & Headers:** Auth endpoints (`authRateLimiter`, `authSensitiveEmailLimiter`, `demoLoginRateLimiter`) and write routes (`apiWriteRateLimiter`) apply request throttling alongside Helmet and origin-checked CORS.

---

## Database Migrations

SQL scripts reside in order inside [backend/supabase/migrations/](file:///c:/Users/DELL/OneDrive/Desktop/Projects/Smart-Lost-Found/backend/supabase/migrations):

1. `20261219022500_initial_schema.sql` — Core tables, enums, indexes, `updated_at` triggers, non-recursive RLS (**Applied in live DB**).
2. `20261221140000_grant_table_privileges.sql` — Table/schema privileges (**Applied in live DB**).
3. `20261221150000_found_items_storage_bucket.sql` — Private `found-item-photos` bucket + RLS (**Applied in live DB**).
4. `20261222020000_lost_items_storage_bucket.sql` — Private `lost-item-photos` bucket + RLS (**Applied in live DB**).
5. `20261222030000_notifications_and_claim_evidence.sql` — `public.notifications`, `claim-evidence` bucket, `claims.supporting_document_urls` (*Partially applied: bucket & column active; `public.notifications` pending in SQL Editor*).
6. `20261224010000_cloudinary_image_metadata.sql` — JSONB `image_assets` & `supporting_document_metadata` (*Pending in SQL Editor*).
7. `20261224020000_location_discovery.sql` — Coordinates, preferred location & geo indexes (*Pending in SQL Editor*).
8. `20261224030000_location_details_fields.sql` — Structured city, area, landmark & pincode columns (*Pending in SQL Editor*).
9. `20261224040000_search_performance_indexes.sql` — Search & `pg_trgm` GIN indexes (*Pending in SQL Editor*).

To apply pending migrations, run scripts 5–9 sequentially in **Supabase Dashboard -> SQL Editor**. Until applied, backend services preserve full functionality via fallback persistence in `audit_logs`, user metadata, and Cloudinary URL conventions.

---

## Environment Setup

| File | Loaded By | Purpose |
| --- | --- | --- |
| `backend/.env` | Express API (`backend/src/config/env.ts`, falls back to root `.env`) | Database, auth, Cloudinary, CORS, upload limits, optional SMTP |
| `frontend/.env` (optional in dev) | Vite (`frontend/vite.config.ts`) | Optional overrides for `VITE_API_BASE_URL`, `VITE_SOCKET_URL`, `VITE_APP_NAME` |
| `ai-service/.env` (optional) | FastAPI (`ai-service/app/main.py`) | `AI_ALLOWED_ORIGINS` |

1. Copy `backend/.env.example` to `backend/.env` and set your real `SUPABASE_*` and `CLOUDINARY_*` values.
2. Optionally copy `frontend/.env.example` to `frontend/.env` (in Vite development mode, `/api` and `/socket.io` automatically proxy to `http://localhost:5000`, and `VITE_APP_NAME` defaults to `ReClaim`).
3. Configure verified SMTP sender credentials in **Supabase Dashboard -> Authentication -> SMTP Settings** to enable email confirmation for external `/signup` addresses.
4. Keep `.gitignore` covering `.env`, `.env.*`, `**/.env`, and `**/.env.*` (except `*.example`) so real environment files are never committed to Git.

---

## Installation & Startup Commands

> **Windows PowerShell note:** Use `npm.cmd` when execution policy blocks `npm.ps1`, and separate chained commands with `;` rather than `&&` in Windows PowerShell 5.1.

### Install Dependencies

```bash
npm.cmd --prefix backend install
npm.cmd --prefix frontend install
```

### Start Backend & Frontend Together (Recommended)

```bash
npm.cmd run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API & Socket.IO:** `http://localhost:5000` (`GET http://localhost:5000/api/health`)

### Start Services Separately

```bash
npm.cmd run dev:backend
npm.cmd run dev:frontend
```

### Typecheck, ESLint & Production Build

```bash
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

Run the compiled backend build:

```bash
cd backend
npm.cmd start
```

### Optional AI Service (`http://localhost:8000`)

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
