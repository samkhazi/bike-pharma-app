# 5. Deploy and workflow

## Branches

| Branch | What |
|---|---|
| `claude/project-thread-vczbd1` | The live code: customer app, API, ERP, attendance, `update.sh`. The server deploys from this branch. |
| `app-builds` | APKs built by CI (the customer app) |
| `website` | Bike Pharma's website (a separate product and server) |
| `main` and others | Older work: the first app prototype, experiments |

## How a change reaches the server

```mermaid
flowchart LR
  A["Change + tests<br/>(local copies of the data)"] --> B["git push to the branch"]
  B --> C["GitHub Actions<br/>tests, server rehearsal, APK"]
  B --> D["Owner runs, as root:<br/>bash /root/bs-erp-update.sh"]
  D --> E["Clone the branch to /root<br/>(a newer update.sh takes over)"]
  E --> F["Backups to /root"]
  F --> G["Copy code: panels, front door,<br/>attendance, app API"]
  G --> H["One-time database steps<br/>(guarded, run once)"]
  H --> I["pm2 restart + checks<br/>OK / WARN / FAILED lines"]
```

Nothing is uploaded by hand. The owner runs one command; it prints a short report, and the owner sends a screenshot.

### What `update.sh` does on a plain run

1. **Code.** `git clone --depth 1` of the branch into `/root/bike-surgeon-erp-src` (root only). If the new copy of
   `update.sh` differs, it takes over and runs itself.
2. **Logins.** Name-wise logins stay as they are unless the `names` word is given (then a backup first).
3. **Panels.** Each changed file is copied only when the server's copy is a known earlier version: its SHA-256 must be
   listed in `portals/base-*.sha256` (or already equal the new one). A file changed by hand on the server stops the
   update with "changed on this server by hand" instead of being overwritten.
4. **Live links.** Admin, Moto Lab, Cashier, Inventory and Service floor get their read-only database settings.
5. **Front door.** New code, its `.env` lines, the attendance pages.
6. **Attendance.** Its code is copied into the PHP site's folder; one-time database steps (new settings, new tables)
   each run once and leave a marker.
7. **Restart and checks.** pm2 restarts what changed; then every login and panel is checked and each step prints
   `OK`, `WARN`, `FAILED` or `SKIP`.

### Command words

Each word does one bigger, deliberate step, always with a backup first where data changes.

| Word | Does |
|---|---|
| *(none)* | The plain update above |
| `names`, `emails`, `logins`, `undo`, `old-off` | Name-wise staff logins: make or refresh them, give emails, list them in the terminal, undo the last change, switch off the older shared logins |
| `vrgarage`, `catalogue` | Type the RC lookup login once; share the Find Part key with the Bike Pharma server |
| `jobcard`, `mechanic`, `pickup` | Job cards from the ERP; the mechanic manager's buttons; pickups (each makes or widens a limited MySQL login) |
| `billing`, `order`, `partinfo` | Bills from the ERP (backup + bill login); parts onto the order sheet; part names import |
| `app`, `whatsapp`, `sms`, `resend`, `appdelete` | The customer app API: settings and restart, booking WhatsApp, SMS key, resend a booking confirmation, delete a test booking |
| `attpull` | Bring the old attendance app's newest records into the new attendance (only what is missing) |

## CI (GitHub Actions)

| Workflow | Jobs |
|---|---|
| [`bike-surgeon-ci.yml`](../../.github/workflows/bike-surgeon-ci.yml) | **check**: API typecheck, API tests on PostgreSQL, OpenAPI spec up to date, app build, end-to-end run of the app on the API with a live HLS camera (screenshots committed). **server-rehearsal**: the setup exactly as on a CloudPanel server, then a tester's checks. **setup-command**: the one-line setup downloads the script and clones the branch without a login. **android-apk**: builds the customer APK when something changed and saves it on `app-builds`. |
| [`attendance-app.yml`](../../.github/workflows/attendance-app.yml) | Builds the attendance APK, tests the shop screen in Chrome with a still face photo as the camera, then opens the APK on an Android emulator with no internet. |

The front door has its own tests: `cd bike-surgeon-erp/front-door && npm test`.

## Working rules every change follows

- **Base hash lists:** every changed panel file's new SHA-256 goes into a `portals/base-*.sha256` list in the same
  commit, so the next plain update can replace it.
- **Same database, same logic:** anything written to the workshop database is written exactly as the older PHP writes
  it (same rows, same numbering, same stock moves), and only through a limited login behind a switch.
- **No secrets or real data in git.** Test runs use copies of the data outside the repository.
- **Undo paths:** logins (`undo`), part names (backup + undo), every database step backs up first.
- **Tested end to end** (desktop and phone sizes, scripted browser runs) before a change is called done.
