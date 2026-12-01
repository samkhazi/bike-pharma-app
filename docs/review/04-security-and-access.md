# 4. Security and access

## 4.1 Sign-in, by part

| Part | Who signs in | How | Session |
|---|---|---|---|
| ERP front door | Owners, every staff member | Mobile number or email + password. scrypt with a per-password salt, compared with `timingSafeEqual`. 5 wrong tries = 10-minute lock. Every sign-in and failure goes to `audit`. | Random token in an HttpOnly, SameSite=Lax cookie (Secure on HTTPS), 14 days. Only the token's SHA-256 is stored. Sign-in and sign-out send `Clear-Site-Data: "cache"`. |
| ERP panels | Nobody directly | The front door signs in for the person with their own panel account (phone + PIN). PINs are stored encrypted (AES-256-GCM, key `GATE_KEY` in `.env`). | The panel's cookie stays in the front door's session row; the browser never holds it. |
| Staff sign-in inside the customer app | Staff | `POST /__gate/app-login` (CORS only for the app's own origin; same lock and audit) gives a one-time ticket valid 1 minute, which the app's screen exchanges for the normal cookie. | As the front door |
| Attendance admin and staff page | Admins, staff | PHP `password_hash` / `password_verify`; 5 wrong tries lock (`login_attempts`); `session_regenerate_id` after sign-in. | PHP session cookie: HttpOnly, SameSite=Lax, path `/attendance/`, Secure on HTTPS |
| Attendance shop screen | A shop tablet | An admin registers the device once: a 32-byte random token, stored only as its SHA-256 (`kiosk_devices`). The Android app carries a shop-screen key that is not secret by the owner's choice; every mark still needs the person's face and the shop's location. | Device token |
| Customer app | Riders | Phone OTP (codes stored hashed, expiry and attempt limit), then a JWT access token (HS256, audience `customer`) and a refresh token stored hashed. | JWT; refresh on expiry |
| Camera links (app) | Riders | A JWT with audience `camera`, tied to one job card, valid 15 minutes. | Per link |
| Integration API | The ERP / other systems | `X-Api-Key` from `INTEGRATION_API_KEYS` | Per request |

## 4.2 Roles (RBAC): the layers

Access is decided in layers; each layer can only narrow what the one above allows.

```mermaid
flowchart TB
  L1["1. Login (front door)<br/>which panels and pages, owner flag, extra tools"] --> L2
  L2["2. The person's role inside each panel<br/>the panel's own menus and APIs"] --> L3
  L3["3. Per-person floor settings<br/>mechanic manager, pickup driver, spares"] --> L4
  L4["4. Action rights<br/>e.g. who may make, change or collect a bill"] --> L5
  L5["5. Database login per write path<br/>only the tables and columns it needs"] --> L6
  L6["6. Switches<br/>ERP Settings ON/OFF, server flags"]
```

1. **Login.** A login lists the panels the person may open and is shown one menu with only those pages. `tools` adds
   Vehicle number and Find Part. The owner sees everything and can manage logins (`/__gate/logins`).
2. **Panel role.** Inside each panel the person is their own account with the role of their job; the panel's own
   checks decide its menus and API calls.
3. **Floor settings.** On the Service floor, a person can be marked mechanic manager, pickup driver or spares. Each
   gets only their pages and calls; for example the pickup login can reach only the Pickups page and `/api/pk/`.
4. **Action rights.** Bills made in the ERP check `need(me, what)` (`portals/01-admin-panel/server/billwrite.js`).
5. **Database logins.** Each write path has its own MySQL login with only its `GRANT`s (see
   [Databases](02-databases.md#who-may-write-what)); reads use a read-only login.
6. **Switches.** Bill and job card writing can be turned off in ERP Settings; server flags keep new write paths off
   until the owner runs their command.

### Roles by job

| Role | Gets |
|---|---|
| Owner | Every panel and page, login management |
| Admin office | Admin panel |
| Reports (office, service manager) | Admin reports and the live floor |
| Cashier and counter staff | Bills (Cashier, New invoice), Ongoing invoices, Find Part |
| Inventory staff | Parts requests (stock, Add to invoice, Order), Find Part |
| Service advisor | Service floor: job cards, New job card, bookings |
| Service manager | Service floor, live bays with cameras |
| Mechanic manager | Mechanic floor, trays, bays, the job card checks, Work done and Service complete, part push in the job card, bookings (view only) |
| Spares | Parts push on open job cards, job cards |
| Pickup driver | Pickups only |
| Moto Lab | Moto Lab panel |

## 4.3 Secrets and data

- No secrets in git (the repository is public): each app's `.env` holds its keys and database logins. New staff
  passwords and PINs are written only to a root-only file on the server.
- MySQL passwords go to the `mysql` program in the `MYSQL_PWD` environment variable, never on the command line, so
  they never show in `ps`.
- `update.sh` runs as root with `umask 077`; the code checkout and all backups are in `/root` (root only).
- Personal data (customers, staff phone numbers, staff face photos and descriptors) stays in the databases and files on
  the server; none of it is in git, and test fixtures use made-up data.

## 4.4 Network

- Only Nginx (CloudPanel) faces the internet, over HTTPS, with Cloudflare in front of the ERP address.
- The panels run on inside ports that only the front door uses.
- The front door passes only a fixed list of Find Part API paths (and file paths matching one pattern) to the Bike
  Pharma server, with a key both servers share.
- Cameras are reached only from the server; their streams are passed through, so their addresses never reach a phone.
- Daily caps on paid lookups (VR Garage: per day and per person) and on OTP tries.

## 4.5 Known risks and open points

These are known and listed here so the review can weigh them.

1. **Public repository.** Anyone can read the code. Making it private needs a deploy key or token on the server,
   because `update.sh` clones the branch.
2. **One server.** The ERP, the app API, attendance and MySQL share one server; backups are on the same disk.
   Off-server backups and uptime alerts are not set up yet.
3. **Shared database with older sites.** The ERP must match the older PHP exactly; a change in the PHP can break that.
   Writes are limited by grants and switches, and every write path copies the PHP line by line.
4. **Panels' original code is not here.** Only the changed files are; a full review of the panels needs the server copy.
5. **Attendance trade-off.** The face match accepts up to 0.60 and marks up to 0.08 more with a "Face check" flag for
   an admin, to stop false refusals in the morning rush. The shop-screen key in the APK is not a secret.
6. **Cameras** are plain HTTP inside the network, passed through by the servers; there is no recording yet.
7. **Tests.** The customer app and its API run in CI (unit, end-to-end with a live HLS camera, a full server
   rehearsal). The front door has its own test suite. The panels are tested by hand and with scripted browser runs on
   copies of the databases, not in CI.
8. **Monitoring.** Logs are pm2 and PHP logs on the server; there is no central error tracking yet.
9. **Find Part** depends on the Bike Pharma server; it is being rebuilt with a server-side cache.
