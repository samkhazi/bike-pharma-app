# Code review pack: Bike Surgeon software

Start here. This folder explains the whole Bike Surgeon software for a technical reviewer: what each part is, how the
parts talk to each other, what data each part keeps, who may do what, and how code reaches the servers.

No passwords, keys, phone numbers or customer data are in this repository. The servers keep them in their own `.env`
files and databases. Staff are named by role in these documents, not by name.

## Read in this order

| # | Document | What it covers |
|---|---|---|
| 1 | [System map](01-system-map.md) | Every app and server, the tech stack, how they connect |
| 2 | [Databases](02-databases.md) | Every database, its tables, and which part reads or writes each one |
| 3 | [Flows](03-flows.md) | Booking to delivery, parts, bills, attendance, live camera and sign-in, as diagrams |
| 4 | [Security and access](04-security-and-access.md) | Sign-in, sessions, roles (RBAC), secrets, known risks |
| 5 | [Deploy and workflow](05-deploy-and-workflow.md) | Branches, CI, the one update command, the safety checks |

The customer app and its API have their own detailed guides one folder up, in [`docs/`](../): architecture, every table
and column, the API reference, deployment and the bridge to the workshop database.

## Where the code is

| Folder | What it is | Stack |
|---|---|---|
| [`app-frontend/`](../../app-frontend/) | Customer mobile app (Android, iOS) | React 19, TypeScript, Vite, Tailwind, Capacitor 8 |
| [`app-backend/`](../../app-backend/) | Customer app API, plus the bridge to the workshop database | Node.js 22, TypeScript, Hono + zod-openapi, PostgreSQL 16, jose (JWT) |
| [`bike-surgeon-erp/front-door/`](../../bike-surgeon-erp/front-door/) | ERP sign-in, the one screen, Vehicle number, Find Part, staff logins | Node.js 22 with no npm packages (`node:http`, `node:sqlite`, `node:crypto`) |
| [`bike-surgeon-erp/portals/`](../../bike-surgeon-erp/portals/) | The changed files of the 5 ERP panels: Admin, Cashier, Service floor, Moto Lab, Inventory | Node.js + Express, SQLite, MySQL through the `mysql` command line |
| [`bike-surgeon-erp/attendance/`](../../bike-surgeon-erp/attendance/) | Attendance: shop screen with face check, staff page, admin, Android app | PHP 7.4 + MySQL (PDO); face-api (TensorFlow.js) in the browser; Android WebView |
| [`bike-surgeon-erp/update.sh`](../../bike-surgeon-erp/update.sh) | The one command that deploys and configures everything on the server | Bash |
| [`.github/workflows/`](../../.github/workflows/) | CI: tests, a full server rehearsal, APK builds | GitHub Actions |

Branch: everything above is on `claude/project-thread-vczbd1`, the branch the server deploys from.

## Not in this repository

- **The ERP panels' original code.** The 5 panels came as a zip from the ERP's first developer. Only the files changed
  or added since then are here (`portals/<panel>/server`, `portals/<panel>/public`); the rest is on the server. The
  Inventory panel is the exception: it is complete here.
- **The older PHP sites**, still running on the same MySQL databases: the counter billing, the old service app, the
  Moto Lab billing and the old customer app. The ERP reads their databases and, where switched on, writes to them
  exactly as their own PHP does.
- **Bike Pharma** (bikepharma.com, the sister parts shop): a separate server and the `website` branch. The ERP's Find
  Part reads its catalogue through an API.
- **Data and secrets:** `.env` files, databases, backups, face models, staff photos, catalogue files.
