# Bike Surgeon shop server (work without internet)

Sam, 16 Dec 2026: the counters (inventory staff, cashier, Moto Lab, service counter) must keep making bills, stock and job
cards when the shop internet is slow or off. Same logins, same screens, same bill number series. Owners keep using
panel.bikesurgeon.online from anywhere. Plan doc: https://claude.ai/artifact/8PpyYice8NmaTzHFGU4LdQ

## How it works

```
 counter PCs (Bike Surgeon app) ──LAN──> SHOP SERVER (Windows 11 PC, Linux inside WSL2)
                                          front door 3022 + every panel + MySQL (BS + Moto Lab) + panel SQLite files
                                              │  one ssh link, opened by the shop (autossh), kept up by itself
                                              ▼
                                         ONLINE SERVER (panel.bikesurgeon.online)
```

- **The shop server is where changes are made.** Online, the front door shows everything from its own copy (fast for
  the owners) and sends every change (anything but a read) to the shop through the link (`front-door/server/shoplink.js`),
  then waits until the change is back in its copy. Shop link down = online only shows ("try again in a minute").
- **MySQL both ways** (MySQL's own replication, position based, only the BS + Moto Lab databases):
  `binlog_format = MIXED`, so the ERP's `stock = stock - N` goes as a statement and a sale at the shop plus a stock
  change online both count (tested: 10 - 2 + 5 = 13 on both sides after an outage). New rows: ODD ids at the shop,
  EVEN ids online (`auto_increment_increment = 2`), so the customer app's bookings made online never clash.
  Bill numbers (last + 1) are made only at the shop: online bill making goes to the shop like every other change.
- **Panel SQLite files** (front door logins + sessions, admin, inventory, floor, Moto Lab): only the shop writes them;
  `sync/agent.js` (shop) sends each changed row at once to `sync/agent.js` (online), in order, again after an outage.
- **Ports of the link** (all on 127.0.0.1): shop 3307 → online MySQL; shop 4101 → online agent; online 4022 → shop front
  door; online 4102 → shop agent; online 4306 → shop MySQL; online 4222 → shop ssh (the online update reaches the shop).

## Files

| file | where it runs |
|---|---|
| `online.sh` | online, root: `bash /root/bs-erp-update.sh shop` (pair) · `shop status` · `shop live` · `shop off` |
| `online-gate.sh`, `online-kit.sh` | online: the only things the shop's login may run (`ping`, `kit` = today's copy as a tar stream) |
| `online-agent.sh` | online: the mirror agent as a systemd service (`bs-shop-mirror`) |
| `shop/bs-shop.sh` | shop Linux, root: `bs-shop setup` · `status` · `live` · `off` · `update` |
| `windows/` | shop PC: `Install-Shop-Server.cmd` (double-click): WSL2 + its own Linux `BikeSurgeon`, LAN port 3022, start with the PC |
| `sync/sqlsync.js`, `sync/agent.js` | both: the SQLite row copy |
| `../desktop-app/` | counter PCs: the Bike Surgeon app (Windows), finds the shop server on the LAN, else online |

Downloads (built by `.github/workflows/bike-surgeon-desktop.yml`):
`https://github.com/samkhazi/bike-pharma-app/releases/download/bike-surgeon-desktop/Bike-Surgeon-Setup.exe` and
`.../Bike-Surgeon-Shop-Server.zip`.

## Steps in the shop

1. Shop server PC: unzip `Bike-Surgeon-Shop-Server.zip`, double-click `Install-Shop-Server.cmd` (one restart the first time).
2. It shows a key line (also Desktop > `Bike Surgeon shop key.txt`): on the online server `bash /root/bs-erp-update.sh shop`
   and paste it. The shop server then copies today's data: a TEST copy, nothing goes back online.
3. Counter PCs: install `Bike-Surgeon-Setup.exe`. Try everything on the test copy.
4. Test day (evening): online `bash /root/bs-erp-update.sh shop live` (fresh copy, then both ways). `shop off` = back.

## Still to do before the test day

- Background jobs (reminders, auto done, day-close mail, WhatsApp reminders, photo search) must run only at the shop
  when live, not on the online mirror too: `BS_MIRROR=1` guards in the panels' timers (+ hash lists).
- WhatsApp / SMS without internet: a queue at the shop; the bill picture is drawn from the old billing site's print page
  online, so a bill's WhatsApp waits until the bill is online, then goes.
- Files (bill pictures, job card photos, vendor bills) from the shop to online (rsync through the link).
- The old billing site must not make bills any more (only show).
- Owner page "Sync status" (link, both copies, waiting changes, a daily both-sides count check).
- Plain update: the online update also updates the shop server through the link.
