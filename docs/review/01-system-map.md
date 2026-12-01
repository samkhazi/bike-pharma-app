# 1. System map

Bike Surgeon is a two-wheeler service workshop. Its software has three parts that run on one server, plus older sites
that still run beside them on the same database.

| Part | Address | Who uses it | What it does |
|---|---|---|---|
| Customer app | Android APK (iOS ready); API at `api.bikesurgeon.online` | Riders | Sign in by OTP, book a pickup or a visit, see the price first, watch the bike live in its bay, approve extra parts, see bills |
| ERP 2.0 | `panel.bikesurgeon.online` | Owners and every staff role | One sign-in, then one screen with the pages of the person's role across 5 panels: Admin, Cashier, Service floor, Moto Lab, Inventory |
| Attendance | `panel.bikesurgeon.online/attendance` + an Android app | Shop tablet, staff, owners | Face + place attendance, shifts, week-offs, salary sheet, incentives |
| Older PHP sites (not in this repo) | `billing.`, `service.`, `themotolab.`, `app.bikesurgeon.online` | Counter, advisors, Moto Lab | The counter billing, the old service app, the Moto Lab billing, the old customer app |

## How they connect

```mermaid
flowchart LR
  subgraph Devices
    CA["Customer app<br/>React + Capacitor"]
    ST["Staff browser or phone<br/>ERP one screen"]
    KI["Shop tablet<br/>attendance app"]
  end

  subgraph Server["Bike Surgeon server: CloudPanel, Nginx, pm2"]
    API["app-backend<br/>Hono API"]
    PG[("PostgreSQL<br/>customer app data")]
    FD["Front door<br/>sign-in + proxy"]
    FDB[("front.db<br/>SQLite")]
    subgraph Panels["ERP panels, inside ports only"]
      AP["Admin"]
      CP["Cashier"]
      FP["Service floor"]
      ML["Moto Lab"]
      IP["Inventory"]
    end
    ATT["Attendance<br/>PHP 7.4"]
    MY[("MySQL<br/>billing, Moto Lab billing,<br/>attendance")]
    OLD["Older PHP sites"]
  end

  CAM["Camera server<br/>bay cameras as HLS"]
  BP["Bike Pharma server<br/>catalogue API"]
  EXT["SMS, WhatsApp, push,<br/>VR Garage RC lookup"]

  CA -->|"HTTPS JSON + JWT"| API
  API --> PG
  API -->|"bridge: bookings, status"| MY
  ST -->|"HTTPS, one cookie"| FD
  FD --> FDB
  FD -->|"passes each request,<br/>panel cookie kept here"| Panels
  Panels -->|"mysql CLI: reads every 3 s,<br/>limited writes"| MY
  KI -->|HTTPS| FD
  FD -->|"/attendance"| ATT
  ATT --> MY
  OLD --> MY
  FP -->|"HLS proxy"| CAM
  AP -->|"HLS proxy"| CAM
  API -->|"HLS proxy, 15-minute link"| CAM
  FD -->|"catalogue API + shared key"| BP
  API --> EXT
  FD -->|"RC lookup, once per number"| EXT
```

- Only Nginx faces the internet. The panels listen on inside ports; the front door is the only way in to them.
- Every part reads the same workshop database (MySQL, the billing's tables). This was a rule from the owner: the older
  sites keep running on the same data, and the ERP shows everything live from it, with no copy that can drift.
- Writes into MySQL happen only where a switch is on, each through its own MySQL login that may touch only its own
  tables (see [Security and access](04-security-and-access.md)).

## The parts in more detail

### Customer app (`app-frontend/`)
- React 19 + TypeScript + Vite + Tailwind, shipped with Capacitor 8 (one WebView app for Android and iOS).
- Screens: OTP sign-in, garage (vehicles), booking with 1-hour slots, live job card with status and bay camera
  (hls.js), extra-part approvals, bills, notifications. A hidden staff sign-in opens the ERP inside the app.
- The APK is built by CI and served from `api.bikesurgeon.online/download/`.

### Customer app API (`app-backend/`)
- Node.js 22, TypeScript, Hono with zod-openapi (the OpenAPI spec is generated from the code), `pg` for PostgreSQL,
  `jose` for JWT. Two APIs: the customer API (`/v1/...`) and an integration API for the ERP (`X-Api-Key`).
- `src/bridge/`: a background job that moves bookings into the workshop database, brings job card status back
  (Checked in, in the bay, Service complete, Delivered) and reads stock from the Inventory panel.
- Outside services: Renflair (OTP and booking SMS), SmartPing (WhatsApp), OneSignal (push, optional).
- Detailed docs: [architecture](../01-architecture.md), [database](../02-database.md), [API](../05-api-reference.md).

### ERP front door (`bike-surgeon-erp/front-door/`)
- Plain Node.js 22 with no npm packages: `node:http`, `node:sqlite`, `node:crypto`.
- Signs people in (mobile number or email + password), decides their panels and pages, then signs in to each panel
  for them with that person's own panel account and passes every request through. The browser only ever holds the
  front door's cookie.
- Also serves: the one screen (`public/shell.*`), Vehicle number (RC lookup through VR Garage, each number asked only
  once), Find Part (Bike Pharma's catalogue with our stock), the attendance pages, and the staff sign-in for the app.

### ERP panels (`bike-surgeon-erp/portals/`)
Each panel is its own Node.js + Express app with its own SQLite file for its own data. They read the workshop MySQL
through the `mysql` command line program (no driver package; the password goes in `MYSQL_PWD`, never on the command
line). Every 3 seconds one small `CHECKSUM TABLE` question finds which tables changed; only those are read again.

| Panel | Main jobs |
|---|---|
| Admin (`01-admin-panel`) | Owner dashboards, all bills worked out exactly as the billing's PHP does, reports, parts requests, bills made in the ERP (`billwrite.js`), live floor cameras, part names import |
| Cashier (`03-cashier`) | Counter money, ready vehicles, evening closing |
| Service floor (`06-floor-manager`) | Service advisors' job cards, New job card, mechanic manager's pages, pickups for the driver, parts push for spares, bays + cameras |
| Moto Lab (`11-moto-lab`) | The Moto Lab unit's bills and figures, read from its own billing database |
| Inventory (`12-inventory`) | Stock, counts, transfers, vendors, vendor bills, payments, returns, order sheet, alerts; complete code here |

### Attendance (`bike-surgeon-erp/attendance/`)
- PHP 7.4 + MySQL (PDO). Shop screen (`kiosk.js`), staff page (`me.js`), admin (`admin/`), JSON APIs (`api/*.php`),
  rules (`lib/*.php`: marks, shifts, week-offs, reports, incentives, email reports).
- Face check: face-api (TensorFlow.js, WebAssembly first) finds the face in the browser and sends a 128-number face
  descriptor; the server compares it with that person's saved samples. Place check: the shop's location.
- Android app (`attendance/app/`): one WebView screen with the shop screen built in, so it opens at once.

### Bay cameras
- Each bay's camera link is an HLS playlist on the workshop's camera server, stored in the billing's `bay` table (ERP)
  and in `bays.camera_stream_url` (customer app). The servers fetch the stream and pass it on over HTTPS, so the camera
  address never reaches a phone. The app's link is tied to one job card and expires in 15 minutes.

## Tech stack summary

| Layer | Choice |
|---|---|
| Languages | TypeScript (app + API), JavaScript (ERP), PHP 7.4 (attendance, older sites), Bash (deploy), Java + Gradle (the attendance APK's WebView shell) |
| Runtimes | Node.js 22, PHP-FPM 7.4, pm2 (keeps Node apps running), Nginx (CloudPanel) |
| Databases | PostgreSQL 16 (customer app), MySQL (workshop + attendance), SQLite (front door and each panel) |
| Front ends | React 19 + Tailwind (app), plain HTML/CSS/JS (ERP, attendance), hls.js (video), face-api / TensorFlow.js |
| CI | GitHub Actions: tests, end-to-end with a live HLS camera, a full server rehearsal, APK builds |
