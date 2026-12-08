# Front door: one link, mobile number or email login

panel.bikesurgeon.online opens this app. People sign in with their mobile number (or email) + password; their login lists the panels they
may open (first one opens after sign in) and who they are inside each panel (phone + PIN of that panel, kept
encrypted with GATE_KEY). The front door signs in to the panel for them, keeps that panel's cookie on the server and
passes every page and API call through. The owner can switch panels and add or change logins at /__gate/logins.

- Start: `npm start` (no packages needed, Node 22.9+). Test: `npm test`.
- .env: PORT, GATE_KEY (long random, never change it), COOKIE_SECURE=1 on https, START_PIN, PIN_<PANEL> (e.g.
  PIN_ADMIN), PORT_<PANEL> to move a panel, GATE_OWNER_EMAIL / GATE_OWNER_PASSWORD for the first run (else a random
  password is printed in the log once).
- Panel list, ports and people: `server/portals.js`. Data: `data/front.db` (SQLite), or DB_FILE.
- Wrong password 5 times = 10 minutes wait. A panel's own Sign out button signs out of the front door too.

## One screen (Sam, 5 Nov 2026)
After sign in nobody picks a panel. `/` is the one screen (public/shell.html + shell.js): one menu on the left with the
pages of every panel of this login, grouped by panel (Inventory last; the owner's groups fold, the open one is unfolded).
Each panel runs in a frame at `/p/<key>/`; the front door adds `/__gate/inshell.css` + `inshell.js` to it, which hide the
panel's own sidebar and phone bar and keep its `/api/...` calls on that panel. The front door also finds the panel of a
request from the `x-gate-p` header or the page it came from (Referer `/p/<key>/...`: links, pictures, CSV downloads).
A click in the menu shows that panel and clicks the same item in its own (hidden) menu, so every panel works as before.
Each panel at its own `/p/<key>/` path also means the browser never mixes up two panels' app.js. Sign in and sign out send
`Clear-Site-Data: "cache"` so old copies kept by the browser (Cloudflare's 4-hour browser cache) go away.
The old one-panel way (`/__gate/switch`, the bottom-right button) still works for any page outside the one screen.

## Name-wise logins (Sam, 26 Nov 2026)
Every staff member has their own login (mobile number + password) and is their own person, with their own PIN, inside
every panel of their role: the names and roles of Saddam sir's panels (`tools/name-logins.js`, list at its top). The
mobile numbers come from the attendance app (`tools/att-people.php`, only reads). The server takes it from GitHub with
`bike-surgeon-erp/update.sh` (as root, see ../README.md): it backs up every database to /root first, writes the new
passwords and PINs only to /root/bikesurgeon-staff-logins.txt, and keeps the older email logins working (as the real
person) until `bash /root/bs-erp-update.sh old-off`. `bash /root/bs-erp-update.sh undo` puts the logins back, one update
at a time. A staff member's own PIN is the one a screen asks for (the cashier's evening closing takes the cashier's and
the accountant's own PINs).

## Staff sign-in inside the customer app (Sam, 1 Dec 2026)

Hidden in the customer app (app-frontend/src/staff.ts): its mobile number box takes an email only after it is held down,
and an email asks for the password. The app (https://localhost inside the APK) posts email + password to
`/__gate/app-login` (CORS only for the app's own address; the same check, 5-try lock and audit as the sign-in page) and
gets a one-time ticket for 1 minute. It then opens `/__gate/app-in?t=<ticket>` in its own screen, which sets the
front door's cookie there plus `bs_app` (the app's address), and the one screen opens. On every start the app opens the
one screen straight away; signing out (or a finished sign-in) sends `/__gate/login` back to the app's login screen
(`https://localhost/?staff=out`). The one screen keeps clear of the phone's status bar and buttons (safe-area insets).

## App database (Sam, 2 Dec 2026: "the customer app's database, editable like phpMyAdmin")
`/__gate/appdb` (also `/appdb`; public/appdb.html + appdb.js + appdb.css, server/appdb.js), owners only: the menu's own name >
App database. Every table of the customer app's PostgreSQL with its row count; a table's rows 50 a page, sorted by any column,
searched in one column or all (NULL finds the empty ones); a row opens on the right to change, delete or add (values go as text
and the database checks them: a wrong date or number shows its reason); a link column opens the row it points to; Download CSV;
an SQL tab. Job cards copied from the shop carry a SHOP tag (a change there comes back when that job card changes in the shop);
deleting a job card takes its notifications, review and warranties too, never one with a bill or wallet money in the app.
- psql runs with the login bs_appdb (rows only: it cannot change or drop a table): APPDB_HOST, APPDB_PORT, APPDB_NAME,
  APPDB_USER, APPDB_PASS, PSQL_BIN in .env, made by `bash /root/bs-erp-update.sh` (never printed). The password goes in psql's
  environment, and every command string starts with a comment line, so psql never runs one of its own backslash commands.
- Every change and every SQL line goes in the audit list. The same run copies the app's database now and every night at 2 AM
  IST to /root/app-db-backups (newest 7; /root/bs-app-db-backup.sh from /etc/cron.d/bs-app-db-backup).
- API (owners): GET /__gate/api/appdb/tables, GET t/<table>?q=&col=&sort=&dir=&page=, GET t/<table>/row?pk=<json>,
  GET t/<table>/csv, POST t/<table>/save {pk, set}, POST t/<table>/add {set}, POST t/<table>/del {pk}, POST sql {sql}.

## Find Part in the website's chatbot (Sam, 2 Dec 2026 22:22 IST: "the customer asks a part, the bot shows the catalogue's parts")
bikesurgeon.in (on its own host) loads one line after its `<script src="script.js"></script>`:
`<script src="https://panel.bikesurgeon.online/__pub/partbot.js" defer></script>` (public/partbot.js; later changes need no
new upload). In the website's own chatbot, "Spare Parts" becomes "🔍 Find Part" (first): the vehicle number (VR Garage: brand,
model and year only, never the owner, address, chassis or engine number) or the brand and model, then that bike's parts by
section to tap, or typed (live matches; customers' words like indicator, silencer, shocker find the catalogue's winker, muffler,
cushion). Every part says "✅ Available ... We will arrange it for you. For more details, contact our showroom", never "not
available"; "Send enquiry" takes the mobile number. A message like "clutch plate for pulsar 150" or "KA17AB1234" goes straight
in; the website's other answers (Booking, Live, a question) stay its own (script.js). Names only, made readable ("Shoe Set,
Brake" -> "Brake Shoe Set"): no part numbers, prices, stock or pages leave the server.
- server/partbot.js: GET /__pub/pb/brands, models?vb=, reg?no=, guess?t=, parts?vb=&vm=&y= (6 hours in memory); POST enq,
  seen (text/plain JSON: no preflight). Only from PB_ORIGINS (default https://bikesurgeon.in and https://www.bikesurgeon.in);
  300 questions per visitor in 10 minutes; new vehicle numbers from the website PB_VR_DAY (40) a day, PB_VR_VISITOR (6) a
  visitor a day (a number asked before costs nothing); enquiries 6 an hour a visitor, 6 a day a number, 400 a day; the same
  number again within 30 minutes joins its enquiry. Tables web_enq and web_find (searches kept 90 days) in data/front.db.
- ERP: menu > Website enquiries (owners and the logins with the Website enquiries tick in Logins; the count of New blinks), /__gate/enq (public/enq.*):
  New / Called / Done, the number to call or WhatsApp, bike, vehicle number, parts, what was searched, the staff note, who
  marked it; "What customers searched" (most searched in 30 days, latest 300). API: GET /__gate/api/enq?st=&q=,
  GET /__gate/api/enq/finds, POST /__gate/api/enq/<id> {st, staffNote}.

## Vehicle number page (Sam, 27 Nov 2026: "VR Garage in job card + billing counter")
`/__gate/gaadi` (public/gaadi.html + gaadi.js, server/vehicles.js) is at the top of every login's menu in the one screen. A
registration number gives the chassis, model, engine number and owner from VR Garage; staff can change the customer name and
the model. Each number is asked ONLY ONCE: VR Garage's answer is kept in `data/front.db` (table vehicles, every search in
vr_calls) for ever. The front door reads the billing's `job_card` table (read only, the admin panel's OLD_DB_* lines copied
into .env by update.sh) every 5 seconds: a number shows its job cards at once, and the vehicle of every job card made after
the first read is asked by itself, once (last 3 days only). The Cashier shows the model, chassis and engine under a ready
vehicle (`/__gate/api/vehicle/many`, saved data only, never a new search).
- .env: VRGARAGE_EMAIL (the login: a mobile number or an email, sent as VR Garage's web app sends it) + VRGARAGE_PASS64 (typed
  on the server: `bash /root/bs-erp-update.sh vrgarage`, the login is tried first), VRGARAGE_URL, VR_MAX_DAY (300 searches a day), VR_MAX_PERSON_DAY (60), GAADI_SECONDS (5), GAADI_LIVE=0 (no billing read).
- API (any signed-in login): GET /__gate/api/vehicle?no=…[&look=1], POST /__gate/api/vehicle {no, name, model},
  GET /__gate/api/vehicle/recent, GET /__gate/api/vehicle/many?nos=…; owner: POST /__gate/api/vehicle/again {no}.
