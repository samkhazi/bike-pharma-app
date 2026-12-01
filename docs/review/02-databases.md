# 2. Databases

Structure only. No rows, no customer data and no logins are in this repository.

| Database | Engine | Kept by | Read by | Written by |
|---|---|---|---|---|
| Workshop (billing) database | MySQL | The older counter billing and service app (their own tables) | Every ERP panel, the front door, the customer app bridge | The older PHP sites; the ERP and the app bridge only where switched on, each through its own limited MySQL login |
| Moto Lab billing database | MySQL | The Moto Lab billing | Admin and Moto Lab panels | The Moto Lab billing; the Moto Lab panel's bills when switched on |
| Attendance database | MySQL | Attendance app (PHP) | Attendance app; the front door's staff list reads it (read only) | Attendance app |
| Customer app database | PostgreSQL 16 | `app-backend` | `app-backend` | `app-backend` (migrations in `app-backend/db/migrations`) |
| Front door | SQLite (`data/front.db`) | Front door | Front door | Front door |
| Each panel's own data | SQLite (`data/*.db`) | That panel | That panel | That panel |

## Workshop database (MySQL)

The older billing and service sites own this database. The ERP reads it live: every 3 seconds one `CHECKSUM TABLE`
question per panel finds which tables changed, and only those are read again (all of them at least every 10 minutes).
Bill figures are a line-by-line port of the billing's own PHP calculation, checked against it on every bill of a day.

### Tables the ERP uses

| Area | Tables | ERP use |
|---|---|---|
| Bookings | `a_service_bookings`, `a_notification` | Online and app bookings, pickups, booking codes, "Service complete" notices |
| Job cards | `job_card`, `job_card_checklist`, `job_card_qc`, `job_labour_items`, `a_bikes`, `user` (service app customers) | New job card, the 23 check points, the 3-level quality check, labour lines |
| Floor | `mechanic`, `mechanic_profiles`, `bay` | Mechanics, bays and each bay's camera link |
| Parts for a job | `service_parts_request`, `service_parts_request_items`, `tray_requests` | Parts push into a job card, parts requests, the parts tray |
| Service bills | `service_invoice`, `service_payments` | The job card's bill and its payments |
| Counter bills | `invoice`, `invoice_items`, `customers` | Counter bills (customer, wholesale, mechanic) |
| Parts master | `cms_products` (name, brand, model, part number, stock) | Stock, Find Part stock, part names import |
| Orders | `daily_order_sheet` | The brand-wise order list for parts not in stock |
| Staff notices | `notification_assignments`, `notification_weekly`, `whatsapp_send_log` | Who follows which notice, WhatsApp sends |

### Who may write what

Reads use a read-only MySQL login. Each write path has its own login, made by `update.sh` with only these rights
(the exact `GRANT` lines are in [`update.sh`](../../bike-surgeon-erp/update.sh)). Each one is off until the owner runs
its command, and the ERP Settings switches can turn bill and job card writing off again.

| Write path | Switched on by | May change |
|---|---|---|
| Job cards (Service floor) | `update.sh jobcard` | `job_card`, `user` (insert, update); `a_bikes`, `whatsapp_send_log` (insert); `job_labour_items`, `job_card_checklist` (insert, delete) |
| Mechanic manager | `update.sh mechanic` | `mechanic` (insert, update), `job_card_checklist`, `tray_requests` (update), `service_parts_request`, `job_card_qc`, `a_notification` (insert) |
| Pickups | `update.sh pickup` | `a_service_bookings` (select, update), `a_notification` (insert) |
| Customer app bookings | `update.sh app` | `a_service_bookings` (select, insert, update) |
| Bills in the ERP | `update.sh billing` | `invoice` (insert, update), `invoice_items`, `notification_*` (insert, update, delete), `cms_products.stock` only, `service_invoice`, `service_payments`, `tray_requests`, `service_parts_request(_items)`, `mechanic_profiles` |
| Parts orders | `update.sh order` | `daily_order_sheet` (insert) |
| Part names import | `update.sh partinfo` | `cms_products`: only `name`, `brand`, `model`, `serial_no` (with a backup and an undo) |
| Moto Lab bills | `update.sh billing` | Moto Lab `invoice`, `invoice_items`, `ml_invoice_labour`, `user`, `cms_products.stock` |

### How one job card's rows hang together

```mermaid
flowchart TB
  BK["a_service_bookings<br/>online or app booking"] -->|"converted, job card no."| JC["job_card"]
  JC --> CL["job_card_checklist<br/>23 check points"]
  JC --> QC["job_card_qc<br/>3-level check"]
  JC --> LB["job_labour_items"]
  JC --> PR["service_parts_request<br/>+ _items"]
  PR --> TR["tray_requests"]
  JC --> SI["service_invoice"]
  SI --> SP["service_payments"]
  JC --> NT["a_notification<br/>Service complete"]
  JC -.-> MC["mechanic, bay"]
  PR -.->|"stock check"| PM["cms_products"]
  PR -.->|"not in stock"| DO["daily_order_sheet"]
```

## Customer app database (PostgreSQL)

Every table and column is documented in [docs/02-database.md](../02-database.md). In short:

| Area | Tables |
|---|---|
| Workshop | `workshops`, `staff`, `bays` (with `camera_stream_url`), `service_catalog`, `offers` |
| Customers and sign-in | `customers`, `customer_addresses`, `otp_challenges` (codes kept hashed), `auth_sessions` (refresh tokens kept hashed), `device_tokens` |
| Garage | `vehicles`, `vehicle_documents`, `maintenance_items`, `warranties` |
| Job cards | `job_cards`, `job_card_services`, `job_card_status_history`, `job_card_extras`, `job_card_media` |
| Money | `invoices`, `invoice_lines`, `payments`, `wallet_transactions`, `referrals` |
| Messages | `notifications`, `reviews`, `booking_sms`, `booking_whatsapp` |
| Integration | `external_references` (our ids to the workshop's ids), `integration_events` (outbox for webhooks) |
| Bridge to the workshop | `bridge_state`, `bridge_booking_requests`, `bridge_imported_customers`, `bridge_inventory_sales`, `inventory_parts` |

## Front door (SQLite, `front-door/data/front.db`)

| Table | Holds |
|---|---|
| `logins` | One row per person: name, email and/or mobile, password (scrypt hash with salt), owner flag, active, `tools` (extra pages: Vehicle number, Find Part). A start-up migration rebuilds it through a short-lived `logins_new` copy |
| `panels` | For each login and panel: that person's own panel account (phone) and PIN, the PIN encrypted with AES-256-GCM |
| `sessions` | Signed-in browsers: the SHA-256 hash of the session token (never the token), the login, the open panel, the panels' own cookies (kept on the server), expiry |
| `people` | The panels' staff lists (name per phone) |
| `audit` | Sign-ins, failed tries, login changes |
| `vehicles`, `vr_calls`, `kv` | RC lookups: each registration number's answer kept for ever (asked once), every lookup logged, small settings |
| `vpart_pick` | The model picked for a job card's vehicle in Find Part |

## Panels (SQLite)

- **Inventory** (`portals/12-inventory/server/schema.sql`, complete): `accounts`, `sessions`, `settings`, `parts`,
  `parts_bp`, `photos`, `stock_moves`, `sales`, `vendors`, `vendor_bills`, `vendor_bill_lines`, `vendor_payments`,
  `vendor_returns`, `transfers`, `order_sheet`, `counts`, `alerts`, `outbox`, `pull_marks`, `push_devices`,
  `audit_log`, `due_edits`.
- **Admin, Cashier, Service floor, Moto Lab**: their original tables come with the panels' zip (accounts, sessions,
  audit log, and the lists they show). Tables added by the code in this repository:
  - Admin: `pi_runs`, `pi_rows`, `pi_backup` (part names import with undo).
  - Service floor: `newjc_cards` (job cards made in the ERP, with a nonce so a double tap never makes two),
    `pickups` (pickup status, the 4-digit handover code, location, wrong tries and lock), `mm_flow` (Work done and
    Service complete marks of the mechanic manager).

## Attendance (MySQL)

| Area | Tables |
|---|---|
| People and sign-in | `users` (staff, password hash), `admin_users` (password hash), `login_attempts`, `kiosk_devices` (token hash), `devices` |
| Marks | `attendance`, `attendance_changes` (every edit with who and why), `requests` (staff asks), `security_events` (refused or doubtful marks, with photo and face distance) |
| Face | `face_samples` (128-number face descriptors per person; registered, old-app and learned samples) |
| Rules | `shifts`, `entry_slots`, `exit_slots`, `staff_week_off`, `salary_settings`, `system_settings` |
| Money and reports | `incentive_months`, `incentive_values`, `sent_reports`, `audit_log` |
