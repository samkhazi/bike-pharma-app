# 3. Flows

The main paths through the system, from the first tap to the database row. Roles are named by job.

## 3.1 A service, from booking to delivery

```mermaid
flowchart LR
  A["Rider books in the app<br/>or on the website"] --> B["Booking in the workshop DB<br/>SMS + WhatsApp confirmation"]
  B --> C{"Pickup from home?"}
  C -->|yes| D["Driver accepts, goes,<br/>takes the rider's code at the door"]
  C -->|no| E["Rider comes to the shop"]
  D --> F["Advisor makes the job card<br/>(prefilled from the booking)"]
  E --> F
  F --> G["Mechanic + bay + delivery time<br/>23 check points"]
  G --> H["Parts pushed into the job card<br/>counter adds them to the bill"]
  H --> I["Work done, issues marked,<br/>3-level quality check"]
  I --> J["Service complete<br/>notice to the rider"]
  J --> K["Bill made and paid"]
  K --> L["Delivered"]
```

The rider sees each step in the app: Checked in, In the bay (live camera on), Service complete, Delivered.

```mermaid
sequenceDiagram
  participant App as Customer app
  participant API as app-backend
  participant PG as PostgreSQL
  participant BR as Bridge (background)
  participant MY as Workshop MySQL
  participant FL as Service floor (ERP)

  App->>API: POST /v1/bookings (JWT)
  API->>PG: booking + job card (status booked)
  API-->>App: booking id, price
  API->>API: SMS (Renflair) + WhatsApp (SmartPing)
  BR->>MY: insert a_service_bookings (booking login)
  FL->>MY: reads bookings every 3 s, bell for the driver
  FL->>MY: driver accepts: booking confirmed + a_notification with the code
  FL->>MY: advisor makes job_card, booking converted
  BR->>MY: reads job card status
  BR->>PG: status history (checked in, in bay, service complete, delivered)
  App->>API: GET booking (polls)
  API-->>App: status, bay, camera link when in a bay
```

## 3.2 Pickup with a handover code

```mermaid
sequenceDiagram
  participant D as Driver (Pickups page)
  participant FL as Service floor server
  participant MY as Workshop MySQL
  participant R as Rider

  FL-->>D: new home booking: popup + bell every 20 s until accepted
  D->>FL: Accept
  FL->>MY: booking confirmed, a_notification with a 4-digit code
  MY-->>R: code shown in the app / sent
  D->>FL: Start (opens maps), location sent while the page is open
  D->>FL: code typed at the rider's place
  FL->>FL: within 300 m of the booking's map point? code right? (5 wrong = 10-minute lock)
  FL-->>D: picked, advisors see that the driver reached the customer
```

## 3.3 Parts for a job card

```mermaid
sequenceDiagram
  participant S as Spares / mechanic manager
  participant FL as Service floor
  participant FD as Front door (Find Part)
  participant MY as Workshop MySQL
  participant C as Counter (Admin > Parts requests)

  S->>FL: Parts push on an open job card
  FL->>FD: parts of this vehicle's model + our stock
  FD-->>FL: catalogue rows (deduped by part no.) with stock
  S->>FL: Push (up to 30 parts)
  FL->>MY: service_parts_request + items
  C->>MY: sees each part's stock (part no., barcode, twins)
  alt in stock
    C->>MY: Add to invoice: parts onto the job card's service bill, stock down
  else not in stock
    C->>MY: Order: daily_order_sheet, brand-wise, next serial
  end
```

## 3.4 A bill made in the ERP (when switched on)

1. The counter opens New invoice (customer, wholesale or mechanic) and scans or searches parts.
2. `portals/01-admin-panel/server/billwrite.js` writes exactly the rows the billing's PHP would: the same number series
   (`BS<year>/NNN`), the same discount per customer type, GST split, round off and stock moves.
3. The older billing site shows the bill as one of its own. Paid or credit bills and returns are refused where the
   PHP refuses them. With the switch OFF nothing is written.

## 3.5 Attendance mark

```mermaid
sequenceDiagram
  participant T as Shop tablet (kiosk)
  participant P as Attendance PHP
  participant DB as Attendance MySQL

  T->>T: staff taps own name, camera on
  T->>T: face-api finds the face (WebAssembly), makes a 128-number descriptor
  T->>P: mark: descriptor + photo + location + device token
  P->>DB: device token hash matches an active kiosk?
  P->>DB: distance to this person's face samples
  alt distance <= strictness (0.60)
    P->>DB: attendance row, and a sure match near a registered sample is learned (max 6)
  else up to 0.08 over
    P->>DB: attendance row flagged "Face check" + security event with photo
  else further
    P-->>T: refused, try again (security event)
  end
  P->>P: place check (shop's location) and shift rules (entry / exit slots)
  P-->>T: marked at once
```

## 3.6 Live bay camera

```mermaid
sequenceDiagram
  participant B as Browser or app
  participant S as ERP panel / app-backend
  participant C as Camera server (HLS)

  B->>S: GET playlist (ERP with a signed-in session, app with a 15-minute link for one job card)
  S->>C: fetch the bay's HLS playlist (camera address stays on the server)
  S-->>B: playlist with its links rewritten to ours
  loop every few seconds
    B->>S: GET video segment
    S->>C: fetch segment
    S-->>B: segment piped as it comes
  end
```

Cameras speak RTSP; a gateway on the camera server republishes each one as HLS. A browser cannot play an `http`
camera inside an `https` page, so the servers pass the stream through.

## 3.7 Staff sign-in and the one screen

```mermaid
sequenceDiagram
  participant B as Staff browser
  participant FD as Front door
  participant P as A panel (inside port)

  B->>FD: mobile number or email + password
  FD->>FD: scrypt check, 5 wrong = 10-minute lock, audit
  FD-->>B: HttpOnly cookie with a random token, only its SHA-256 is stored
  B->>FD: open the one screen
  FD->>P: sign in as this person (their own panel phone + PIN, decrypted on the server)
  P-->>FD: panel cookie (kept in the session row, never sent to the browser)
  B->>FD: /p/admin/... page or API call
  FD->>P: passes it through with the panel cookie
  P-->>FD: answer
  FD-->>B: answer (menus filtered to the login's pages)
```

## 3.8 Find Part

Find Part shows Bike Pharma's parts catalogue (diagrams and part numbers by model) with Bike Surgeon's own stock.
Today the front door passes a short list of catalogue API calls to the Bike Pharma server with a key both servers
share, and answers stock and RC lookups itself. Inside a job card it adds "+ Add to job card" to parts.

Being rebuilt (December 2026): a Bike Surgeon page of its own, where the front door fetches the catalogue data once,
renders the diagrams on the server and caches them, so it opens fast on a weak phone network.
