#!/bin/bash
# Bike Surgeon ERP 2.0 (panel.bikesurgeon.online): update from GitHub. Run as root on the Bike Surgeon server.
# First time (or any time):
#   curl -fsSL https://raw.githubusercontent.com/samkhazi/bike-pharma-app/refs/heads/claude/project-thread-vczbd1/bike-surgeon-erp/update.sh -o /root/bs-erp-update.sh && bash /root/bs-erp-update.sh
# After that:   bash /root/bs-erp-update.sh            (it takes the newest code from GitHub by itself)
#               bash /root/bs-erp-update.sh old-off    (older role-email staff logins off, once everyone uses their own)
#               bash /root/bs-erp-update.sh undo       (logins back as before the last update; again = one more back)
#               bash /root/bs-erp-update.sh names      (the name-wise logins again from the attendance app; passwords + PINs kept)
#               bash /root/bs-erp-update.sh emails     (every login gets an email and a starting password: <name>@gmail.com and
#                                                       <name>@1234, the shared ones too (Counter 1: counter1@1234); the mobile
#                                                       number keeps working; given once, a changed one stays; undo puts it back)
#               bash /root/bs-erp-update.sh logins     (shows every login here: name, email, mobile, password while it is still the
#                                                       given one, PIN, panels; changes nothing)
#               bash /root/bs-erp-update.sh vrgarage   (the VR Garage login + password for the Vehicle number page, typed here once)
#               bash /root/bs-erp-update.sh catalogue  (all Bike Pharma catalogues in the menu: the key both servers share, once)
#               bash /root/bs-erp-update.sh jobcard    (New job card in the Service floor: the billing's job card login, the photo
#                                                       folder, WhatsApp + SMS with the service app's keys, once)
#               bash /root/bs-erp-update.sh billing    (Bills in the ERP: a backup of the billing database, the bill login and the
#                                                       WhatsApp bill, and the Moto Lab bill login with its own backup, once; the
#                                                       switches stay OFF until the owner turns them on)
#               bash /root/bs-erp-update.sh mechanic   (the mechanic manager's buttons in the Service floor: the rights of the job
#                                                       card login on the old mechanic portal's tables, once)
#               bash /root/bs-erp-update.sh pickup     (the pickups in the Service floor: the job card login may confirm and
#                                                       convert online bookings and send the pickup code to the app, once)
#               bash /root/bs-erp-update.sh partinfo   (Settings > Part names import: a backup of the parts table and a login that
#                                                       may change only a part's name, make, model and part number, once)
#               bash /root/bs-erp-update.sh app        (the customer app: the real OTP for everyone with the old app's SMS key, and
#                                                       a login that may only add and update online bookings, once)
#               bash /root/bs-erp-update.sh whatsapp   (the customer app's booking WhatsApp: booked + cancelled, with the job card
#                                                       WhatsApp's SmartPing key; a test message to your number first, once)
#               bash /root/bs-erp-update.sh resend     (a customer's booking confirmation again: asks the mobile number, shows the
#                                                       customer's bookings with their time, sends the WhatsApp + SMS of the one
#                                                       you choose; any time)
#               bash /root/bs-erp-update.sh sms        (the customer app's SMS with the old app's own SMS key again: the login
#                                                       code says "verification code for bikesurgeon"; a test SMS to your number
#                                                       first; any time)
#               bash /root/bs-erp-update.sh appdelete  (a test booking or job card out of the customer app for good: asks the
#                                                       mobile number, shows that customer's bookings in the app, deletes the one
#                                                       you choose after you type YES; never one with a bill; any time)
#               bash /root/bs-erp-update.sh vehiclefree (a bike number out of every login of the customer app that has it, so its
#                                                       real owner can add it: asks the bike number, shows the logins that have it,
#                                                       frees it after you type YES; its bookings and job cards stay; any time)
#               bash /root/bs-erp-update.sh orderdelete (test pre-orders out for good: lists every Bike Pharma pre-order PO-…
#                                                       and Moto Lab customer order MA-…, deletes the ones you type after you
#                                                       type YES, with their advance lines; never one on a bill; a copy of both
#                                                       databases first in /root/bs-orders-backup-<time>; a day typed, like
#                                                       15-12-2026, = every order made that day that is not on a bill; any time)
#               bash /root/bs-erp-update.sh invoicedelete (test bills out for good: asks the bill numbers, like BS2627/6002,
#                                                       shows them, deletes them after you type YES: the stock of their parts
#                                                       goes back, a pre-order on one goes back to Arrived; never a job card's
#                                                       bill; a copy first in /root/bs-invoices-backup-<time>; any time)
#               bash /root/bs-erp-update.sh billdelete (test vendor bills out for good: lists the bills sent from Upload vendor
#                                                       bill on 4 Dec (or the day typed after the word, like  billdelete
#                                                       05-12-2026, or one bill number, like  billdelete VB-0003),
#                                                       deletes the ones you type after you type YES, from
#                                                       everywhere (uploads, New stock, the price list and popups, alerts,
#                                                       dues); never one whose items went into the stock or the parts list;
#                                                       a copy of the database first in /root/bs-bills-backup-<time>)
#               bash /root/bs-erp-update.sh report     (one demo service report: asks a job card number and a mobile number, then
#                                                       sends that job card's service report PDF to that mobile on WhatsApp with
#                                                       the SmartPing template service_report; the job card does not change; any
#                                                       time)
#               bash /root/bs-erp-update.sh attpull    (the old attendance app's newest records into the new attendance: upload the
#                                                       old app's export (.sql from Hostinger phpMyAdmin) with CloudPanel's File
#                                                       Manager first; a backup, then only what the new one does not have yet
#                                                       from 30 Nov on; again with a newer export adds only what is still missing)
#               bash /root/bs-erp-update.sh stock      (purchase bills straight into the parts lists: a backup of the parts tables
#                                                       and a login that may only add a part and change its stock, prices, GST,
#                                                       alert, rack and HSN; then the Manager's Approve in Inventory 2.0 writes;
#                                                       once)
#               bash /root/bs-erp-update.sh aikey      (the AI bill reader of Upload vendor bill: says if its key is there and tests
#                                                       it with one small call; a new key can be pasted, nothing shows on the
#                                                       screen, it goes only into Inventory 2.0's .env; the key is never printed)
#               bash /root/bs-erp-update.sh photos     (Sam 14 Dec: a photo from the internet for every part without one, by
#                                                       part number, free from Bing Images (no key, no cost); it runs in the
#                                                       background, 12-15 hours; again any time = how far it is,
#                                                       and it goes on where it stopped. Staff check them in Inventory >
#                                                       Internet photos: Right or Wrong. 3 photos a part are kept as files by
#                                                       part number; when all are searched it makes one zip with the list)
#               bash /root/bs-erp-update.sh mailbox    (the panel's mailbox for the directors' emails: Return orders that wait
#                                                       24 hours for the manager, and the day close; asks the mail server, the
#                                                       address and its password (nothing shows on the screen while you type
#                                                       it), keeps them only in the admin panel's .env, a test mail if you like;
#                                                       the password is never printed; again any time)
#               bash /root/bs-erp-update.sh shop       (Sam 16 Dec: the shop server, so the counters work without internet: pair it
#                                                       once with the line from the shop PC; then  shop status,  shop live
#                                                       (the test day),  shop off  (everything back here); see shop-server/)
#               bash /root/bs-erp-update.sh review     (the Google Play / App Store reviewers' login for the customer app: the number
#                                                       90000 00001 with its own 4-digit code made here, no SMS, never a real
#                                                       customer, its bookings send nothing and stay out of the workshop's list;
#                                                       shows the number and the code only on this screen; again any time)
# 3 Dec update 34 (Sam 8:41 AM; "HAA START ALL PHASE NOW IN ONESHOT" 9:02 AM): pre-orders at the Bike Pharma counter and The
# Moto Lab (advance by cash or UPI, receipt PO-0001, WhatsApp, the list, the advance in the day's sales, taken off the final
# bill); the service advance on the invoice; "Customer with Mechanic" bills (MRP for the customer, the mechanic's discount into
# a wallet for goods: the app's Profile and the panel); the 9 old-panel PDFs in the Sales report; all invoices as one ZIP;
# purchase bills (the AI's unsure cells red, the GST check, Nagaraj checks the part, MRP and pieces, Ganesh approves: stock and
# prices into the parts list, every change logged). Once after it:  bash /root/bs-erp-update.sh billing  (the advances' table)
# and  bash /root/bs-erp-update.sh stock  (the purchase bills' login).
# 2 Dec update 33 (Sam 8:22 PM: "the app's database should open like phpMyAdmin, to edit anything of the customer app";
# "A + B dono"): A) App database for the owners (the menu's own name > App database): every table of the customer app, its
# rows to search, change, add, delete, SQL and CSV, with a login of its own that changes rows only (made here once, never
# printed); the app's database copied now and every night at 2 AM IST (/root/app-db-backups, newest 7). B) a job card or
# booking deleted in the billing goes from the app too (checked every 10 minutes; never one with a bill).
# 2 Dec update 32 (Sam 6:14 PM: "a part from outside needs the customer's OK: Nagaraj sends it for approval with the days,
# the advisor sends it to the customer's app and calls, the customer approves, Nagaraj arranges, the app says it came"): the
# Service floor reads and writes its own columns of the parts requests in the admin panel's database (ADMIN_DB_FILE) and asks
# the customer app with a key of the app's integration list (APP_API_URL + APP_API_KEY: made here once, never printed; the
# app restarts once when its list gets the key; if it does not come up, its list is put back).
# 2 Dec update 31 (Sam 1 Dec 11:18 PM: "Find Part should be Bike Surgeon's own and fast on a weak phone network: no Bike
# Pharma app, logo or loading; in the job card's part push like Bike Pharma's Pulsar 150 page, the sections with their
# diagrams, a section's diagram with its parts, our stock and MRP, Add puts the part in the job card; no SERVICE PARTS; Prasad
# and Sameer only inside the part push, not in the menu"): Find Part is the front door's own page (/__gate/fp, findpart.js).
# This server asks Bike Pharma's catalogue with the key and keeps the answers and the diagrams (data/fp-cache); the diagrams
# are drawn here (pdftoppm + ImageMagick, put in by this update once). The menu's Find Part opens the same page (a vehicle
# number, a part number, or the brand and model).
# 1 Dec update 30 (Sam 3:50 PM + 6:29 PM: "the whole incentive in the attendance portal: how much each person got, what
# percent", "the service mechanic's 100 job cards: make it 70"): Admin > Incentives in the new attendance, every role, live
# from attendance, job cards, feedback calls and bills (the admin panel gives the numbers, only read, with a key made here).
# 1 Dec update 29 (Sam 4 PM: "yesterday evening's attendance, this morning's and the lunch are in the old database: pull them
# into the new attendance; in the evening the new app goes on the shop phone"): the word attpull takes the old app's export
# and adds to the new attendance only what it does not have yet (attendance/tools/pull-old-app.php), after a backup.
# 1 Dec update 28 (Sam: "the app's OTP SMS now says Thank you for using BIGDOP; before it said verification code for Bike
# Surgeon"): on 30 Nov the word app took the SMS key of an old page of the old app (proxy.php, its first login), another
# Renflair account. The word sms gives the app the key of the old app's own login page (otp-send.php: login + sign-up).
# 1 Dec update 27 (Sam: "attendance still does not mark, the camera gets stuck; the old black app marked at once; make it a
# web app with no Chrome link on top"; "the attendance logo like Bike Surgeon's, with Attendance in it"): the face check
# froze the shop screen as soon as a face came in front of the camera (the fast way never gave the page a moment); now the
# screen keeps drawing, and like the old app the mark goes as soon as the face is there (no blink: switched off here once,
# Admin > Settings can turn it on). A face the server does not match is tried again at once (3 tries). The shop screen has
# "Install app" (Chrome makes it an app: own icon, own window, no address bar). New icon: Bike Surgeon yellow + wrench mark
# + ATTENDANCE.
# 1 Dec update 26 (Sam: "the face marking gets stuck, a green box should come"; "Rihan did not reach the location, still the
# customer's code was taken"): the attendance face check takes the fast way first (WebAssembly, ready in a second) and draws a
# green box round the face. The pickup code works only after Start and at the customer's place (his phone within 300 m of the
# booking's map point; a booking without a map point has no distance check); the floor shows "reached the customer".
# bash /root/bs-erp-update.sh resend: a customer's booking confirmation (WhatsApp + SMS) again.
# Staff sign-in inside the customer app (Sam: "Rihan, Sameer, managers, owners log in to their portal in the app"; hidden): the
# front door gives the app a one-time ticket for email + password (/__gate/app-login) and opens the one screen inside the app.
# 30 Nov update 25 (Sam: "proper app, fast open, no login"; "the web link should open very fast, all the photos"; "the face
# check gets stuck"): the attendance app is now its own Android app (attendance/app: no browser, the shop screen inside it,
# no login: its key is switched on here as a shop screen; marking still needs the person's face, a blink and the shop's
# place; Admin login at the bottom). The shop screen (app and panel link) shows the last staff list at once, small photos
# 6 at a time kept on the phone, the face tool a moment later; the face check looks for the blink many times a second and
# checks the face for the match once. The front door closes a free connection to the attendance after 4 s.
# 30 Nov update 24 (Sam: "then the APK of the attendance app"): the attendance as an Android app (attendance/app, built on
# GitHub). The site now names that app (/.well-known/assetlinks.json), so it opens full screen. The login check (and the
# front door's sign in to each panel) takes a new connection every time: no more false "read ECONNRESET".
# 30 Nov update 23 (Sam: "swipe that into panel domain panel.bikesurgeon.online/attendance", the new attendance with the
# latest records, then an APK): the attendance opens on https://panel.bikesurgeon.online/attendance/ (shop screen),
# /attendance/me/ (staff) and /attendance/admin/. The app stays where it is (the billing site's attendance folder, the same
# database); the front door passes /attendance on to it, with the visitor's real address and a key the two share (made here
# once). Its code now comes from GitHub too. After a check through this server's web server, the old link opens the new one.
# The shop tablet: open the new link once and switch the screen on with an admin login.
# 30 Nov update 22 (Sam: Admin only for the owners and Sajiya, the invoice lists like the old ones): the Admin panel only for
# the owners and Sajiya; Ganesh and Sultan get "Reports" (Sales report, All invoices, Ongoing invoices: look + print only);
# Misba, Saniya and the counter staff get "Bills" (New invoice, All invoices, Ongoing invoices, Finalize job card, Parts
# requests). New page Ongoing invoices, like the old one: every bill not paid yet with its bike, Finalized / Work in progress,
# IN / OUT time, parts value + its parts, and a search by bike number or mobile number (the last 4 digits are enough) over
# every job card. Logins: two ticks per login, Vehicle number and Catalogue (on for the counter staff, the managers and the
# owners). Made by
#   bash /root/bs-erp-update.sh names   (passwords + PINs kept)
# 30 Nov update 21 (Sam: the inventory export goes to the catalogue side, which fills in each part's proper name, make and the
# vehicles it fits): Settings > Part names import (the owner) takes that filled file back: upload, see what changes (every row
# downloads for Excel), Apply, Undo. Only name, brand, model (and the part number when ticked) are written, never stock,
# MRP, cost, rack, GST, barcode or description. The New invoice item search also finds a part by its vehicle and make (every
# word typed, in the name, brand, model, description or part number). Apply works after  bash /root/bs-erp-update.sh partinfo
# 29 Nov update 20 (Sam: "Rihan ka pickup portal"): the customer app's home pickups in the Service floor. A new one pops up with
# a sound (Rihan, the advisors, the owner); only Rihan's pickup login accepts it: the booking is confirmed and a 4-digit pickup
# code goes to the customer's app; Start opens Google Maps and, while his page is open, the workshop sees where he is on a
# map; the customer's code typed = picked up; at the workshop the advisor's New job card opens with the booking's name and
# mobile number and the booking is converted (also "Make job card" on any online booking). Rihan gets his login by
#   bash /root/bs-erp-update.sh names   (passwords + PINs kept); the pickups go on with  bash /root/bs-erp-update.sh pickup
# 29 Nov update 19 (Sam: "Sameer ka portal", the mechanic manager): the Service floor gets the old mechanic portal's own pages
# for the mechanic manager's login and the owner: Mechanic floor (the new job cards to give a mechanic, the ongoing, paused
# and today's completed ones), Trays (Accept, then Received), Bays (which vehicle with which mechanic), a new mechanic, and in
# each job card: mechanic + bay + delivery time (the service starts and the customer's app says so), pause (the mechanic is
# free), the parts estimate, a parts request, a part given back, the customer's issues Done / Not done, the 23 bike check
# points and the 3-level check (Level 1 and 2 there, Level 3 with the test ride on the advisors' job card page). Saved in the
# same tables the same way as the old mechanic portal, which keeps working next to it. Samiulla gets the mechanic manager's
# login by  bash /root/bs-erp-update.sh names  (passwords + PINs kept); the buttons go on with  bash /root/bs-erp-update.sh mechanic
# 29 Nov update 18 (Sam: Saniya and the counter staff get the parts requests): their name-wise login gets the Admin panel as
# a bill desk login (reception that has only New invoice, the bills, Finalize job card and Parts requests, with the popup of a
# new request; every other page and list is closed to it). Made by  bash /root/bs-erp-update.sh names  (passwords + PINs kept).
# 29 Nov update 17 (Sam: bill steps 2, 3 and 4 together): the service bill by vehicle number (also "Make bill" from the
# Cashier's Ready vehicles), the parts requests with their notification to the staff assigned for the day or week, the tray
# push, and the Moto Lab bills made in the Moto Lab panel itself (New bill: its own ML number series, items by search or
# scan, labour, customer, cash / UPI / card / split, the A4 print), each saved the way the billing's PHP does (checked row by
# row on a copy). Both stay OFF until the owner switches them on.  bash /root/bs-erp-update.sh billing  (again, once) adds
# the rights of the bill login and makes the Moto Lab bill login.
# 29 Nov update 16 (Sam: a Settings switch to make the bills in the ERP, saved the same way in the same database): Settings >
# Bills in the ERP (owner only, OFF until he turns it on) and New invoice for the Bike Surgeon counter: Customer, Wholeseller
# or Mechanic, Create invoice, then the items inside (search or scan), the customer, Bill To, payment (cash, UPI, card, split)
# and lock, saved in the billing's own tables with its own number series, the way its PHP does (checked row by row on a copy).
# While the switch is OFF the ERP makes no bill.  bash /root/bs-erp-update.sh billing  (once) makes the backup and the login.
# 29 Nov update 16b (Sam: the ERP still said the bills come from the billing software, and Open billing opened the old
# site): no page of the ERP says where its data comes from any more, and no button opens the old billing, the service app or
# the Moto Lab site (Cashier, admin panel, Moto Lab, Inventory, Service floor, Vehicle number).
# 29 Nov update 15 (Sam: "live streaming me koi video dikhai nahi de raha"): the Live floor page shows the real bays of the
# billing (the mechanic panel's bay table), the job card and mechanic in each bay now, and plays the bay's camera inside the
# ERP: the admin panel fetches the camera (http) and hands it over the ERP's own https, in a small player page (hls.js).
# At the end the update asks the admin panel whether each camera answers this server and prints OK or WARN per bay.
# 29 Nov update 14 (Sam: "same database ... bike pharma section ... vendors ... credit note ... same invoice format ... the
# numbering of the sales number should be very accurate ... profit and loss, margin ... graph in the new dashboard"): the admin
# panel works out the billing's own pages from the same database, read only, the way the billing's PHP does (checked against it
# bill by bill): Sales report with the Bike Pharma counter as its own business, All invoices (the same filters, bill numbers,
# totals and prints: thermal, A5 tax invoice, service invoice), Zoho Invoices + Payments Excel (the same file), Vendors (bills,
# items, payments, balance, the vendor Zoho file), Dealer credit with its credit notes, Profit & loss (the Business report and
# its Excel, with the profit and margin of each business and a number check), a 30-day and 12-month sales graph on the
# dashboard, Export for CA with the month's real files, and a bill numbers check. Receiving a payment and entering a vendor
# bill stay in the billing for now.
# 28 Nov update 13 (Sam: "new job card service.bikesurgeon.online pe nahi jana chahiye ... naye steps, nayi UI ... WhatsApp
# automation same, SmartPing same"): New job card inside the Service floor (in its menu and its top bar), phone first, in 3
# steps: (1) the vehicle number fills in what VR Garage and the billing know (the last customer, make, model and CC); (2) the
# CC, labour at the rate card's price, the general service checklist, the 23-point bike check, the customer's issues and the
# delivery time; (3) the odometer, the fuel and the 5 photos, then the customer's WhatsApp (SmartPing, the same two campaigns)
# and SMS go by themselves. It is saved in the billing exactly like the service app's own pages (the same tables, names and
# free-service rule), so the mechanic portal (mechanic and bay), the cashier and the panels see it at once. Switched on once:
#   bash /root/bs-erp-update.sh jobcard
# Until then its button opens the service app as before. A job card that stopped before its photos has "Continue job card".
# 28 Nov update 12 (Sam: "data load hone me bahut time, fetch lag", "sidebar pura white, black icons, overall white"):
# the one screen keeps every panel of a login open, and each one asked the server every 3-4 s and loaded its data again
# after every billing change, also when it was not on screen (owner: 11 panels = 110 asks in 30 s). Now a panel that is
# not on screen rests (once in 30 s) and catches up the moment it is opened: about 20 asks in 30 s. The open page loads
# first, the others after it. The menu is white with black icons, the open page a black pill; the dark top cards of the
# panels are white; everything stays light also on a phone or computer set to dark mode. Front door files only.
# 28 Nov update 11 (Sam: "can u add all catalogues from bikepharma"): a new page "Catalogue" in every login's menu. It is
# Bike Pharma's own Find Part (every brand's catalogue, diagrams, part numbers, MRPs, chassis and vehicle number search),
# opened from bikepharma.com through this server with Bike Surgeon's key, so nothing is copied and a catalogue added on
# Bike Pharma shows here at once. Next to each part: Bike Surgeon's own stock and rack (the billing's parts, read only,
# every 2 minutes). A vehicle number in it is answered by the Vehicle number page's saved VR Garage details (asked only
# once, the same limits); the Vehicle number page gets a button "Parts of this bike (Catalogue)". Bike Pharma's server
# gives this key Find Part only: none of its bills, customers, prices or stock, and nothing is saved there. The page runs
# sealed off from the panels (no cookies, no way into the billing pages). Once:  bash /root/bs-erp-update.sh catalogue
# 28 Nov update 10 (Sam's Bike Pharma RC code, "why does Bike Pharma find it and Bike Surgeon not?"): the REAL cause of the
# "VR Garage answered 500". The front door cut VR Garage's login token to 160 letters (the RC fields' length limit); the
# token is a JWT of about 350 letters, so every search went with a broken token and VR Garage answered 500. Bike Pharma
# sends the token whole, which is why it works. Now the whole token is sent, exactly like Bike Pharma's lib/rclook.mjs.
# 28 Nov update 9 (Sam: "Error is coming. Why?"): the Vehicle number page said only "VR Garage answered 500". VR Garage's
# own words now show instead. Checked on this server on 28 Nov: our login and request are right (a number VR Garage already
# had came at once, without a credit); new numbers failed because the government RC server behind VR Garage (M-Parivahan)
# was down. The page now says so, and the vehicle of a new job card is asked again by itself every 30 minutes (at most 8
# times a day) until it comes. A server error makes the front door log in to VR Garage again once (an old login can
# answer 500). Failed searches no longer use up the shop's 300 searches a day; the search log says when a credit was used.
# 28 Nov update 8 (Sam: "the job card people get their portal, everything clearly, exactly right"): the Service floor panel
# becomes the service advisors' job card portal (Sharath, Syed Shahid, Yaseen Raza; also Sultan and the owners), straight on
# the Bike Surgeon billing (read only: the admin panel's database lines are copied into its .env), a checksum check every
# 3 seconds. It shows today's job cards, pending approval, ongoing (the mechanic, the time left), completed, not approved,
# each job card (labour, parts, the parts request, the bill, the quality check), the online bookings, the service reminders
# and the mechanics, counted the service app's own way. New job cards, approvals and bookings are still made in the service
# app (its buttons open it). The panel's files are copied to the backup folder first; if it cannot read the billing, its
# old code goes back. It goes into the menu once it shows the billing's job cards.
# 28 Nov update 7 (Sam: "VR Garage in job card + billing counter"): a new page "Vehicle number" at the top of every login's
# menu. A number gives the chassis, model, engine number and owner from VR Garage; staff can change the customer name and
# the model. Each vehicle is asked ONLY ONCE (the answer is kept in the front door's database for ever). The front door reads
# the job cards of the Bike Surgeon billing (read only, the admin panel's database lines are copied into its .env) every
# 5 seconds: a number shows its old job cards at once, and the vehicle of every NEW job card is asked by itself, once. The
# Cashier shows the model, chassis and engine under a ready vehicle. VR Garage's login is typed on this server only:
#   bash /root/bs-erp-update.sh vrgarage   (it tries the login first and saves it only when VR Garage accepts it)
# 27 Nov update 6 (Sam: "old inventory and new inventory numbers mismatch"): Inventory 2.0 reads the parts table of the
# Bike Surgeon billing and of the Moto Lab billing straight from their databases (read only: the admin panel's database
# lines are copied into its .env), a checksum check every 3 seconds. Every part number, name, MRP, cost, GST, discount,
# stock, alert level and rack is exactly as in the billing (read the billing's own way: "1,250.00" = 1250, "18%" = 18),
# and the admin panel's Stock gets the same list. Until switch day parts, stock and prices are changed in the billing
# only. The inventory database is copied to the backup folder first; if it cannot read the billing, its old code goes back.
# "Low stock" is counted the billing's way everywhere (its Low Stock page: an alert level set and the stock at or below
# it): Inventory 2.0, the admin panel and the Moto Lab panel show the same number (the Moto Lab panel counted only items
# that sell, and gave items without an alert level the level 1).
# 27 Nov update 4 (Sam: "I need instant"): the admin panel checks the Bike Surgeon billing's database every 3 seconds (a
# checksum of each table; only a changed table is read again) and the Cashier asks the admin panel every 3 seconds, so a
# new bill or job card shows within seconds there and on the open screens. If the quick check cannot be used, it reads
# everything every minute as before. A file is replaced only when it is the 26 or 27 Nov one; a failure puts it back.
# Every Bike Surgeon bill is now worked out exactly like the billing itself (its own bill calculation of 28 Oct: line
# discounts, labour rate card, free service, special discount, coupon, wallet, advance, split with card): checked on all
# 5,513 bills, 1,927 Moto Lab bills and the billing's Sales Report for 34 date ranges, equal to the paisa.
# 27 Nov update 3 (Sam: "direct connect database only, I need instant"): the Moto Lab panel reads the Moto Lab billing's
# database itself (read only, the admin panel's database lines are copied into its .env), a checksum check every 3 seconds;
# a new bill shows on the open screens within seconds. If it cannot read the database, it keeps the admin panel's feed.
# 27 Nov update 2 (Sam: "all data live, Moto Lab connected"): Mehek's Moto Lab panel shows the real items, bills and
# customers of the Moto Lab billing site (themotolab), read by the admin panel every minute (worked out exactly like the
# billing). Bills, returns and stock in are still made in the billing site; orders with advance, warranty claims, the
# purchase budget, rack counts, sizes and the day closing are made in the panel. It goes into the menu once it shows the
# real bills. A file of the admin or Moto Lab panel is replaced only when it is the 26 Nov one; if anything fails, the
# old code goes back by itself.
# 27 Nov update: the new sign-in page (the shop in 3D). An update changes the code only: once the name-wise logins
# are there, the logins are not touched (everyone keeps their password and PIN; the Logins screen keeps its changes).
# 26 Nov update, name-wise logins (Sam): every staff member gets their OWN login (mobile number + password) and is their
# own person, with their own PIN, inside every panel of their role: the same names and roles as in Saddam sir's panels.
# The mobile numbers are read from the attendance app (only read). The front door also takes a mobile number at sign in.
# New passwords and PINs go ONLY to /root/bikesurgeon-staff-logins.txt (never printed here). The older logins
# (misba@gmail.com ...) keep working, now as the real person, so nobody is locked out.
# Before any change every database is copied to /root/bikesurgeon-backup-names-<time>/.
set -u
REPO_URL=${REPO_URL:-https://github.com/samkhazi/bike-pharma-app.git}
BRANCH=${BRANCH:-claude/project-thread-vczbd1}
SRC=/root/bike-surgeon-erp-src           # the code from GitHub (only root can read it)
ME=/root/bs-erp-update.sh
PANEL=/home/bikesurgeon-panel/htdocs/panel.bikesurgeon.online
INV=/home/bikesurgeon-inventory/htdocs/inventory.bikesurgeon.online
FD=$PANEL/front-door
OUT=/root/bikesurgeon-staff-logins.txt
ATTCFG=/home/bikesurgeon-billing/attendance-private/config.php
PU=bikesurgeon-panel
MODE=${1:-}

[ "$(id -u)" = 0 ] || { echo "Run this as root (type su - first, then this line). Nothing changed."; exit 1; }

# ---- 0. the newest code from GitHub; a newer copy of this script takes over --------------------------------------------
if [ "${BS_ERP_FRESH:-}" != 1 ]; then
  command -v git >/dev/null || { echo "git not found. Nothing changed."; exit 1; }
  umask 077
  if [ -d "$SRC/.git" ]; then
    git -C "$SRC" fetch -q --depth 1 origin "$BRANCH" && git -C "$SRC" reset -q --hard FETCH_HEAD
  else
    rm -rf "$SRC" && git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" "$SRC"
  fi
  GOT=$?
  umask 022
  if [ $GOT != 0 ] || [ ! -f "$SRC/bike-surgeon-erp/update.sh" ]; then
    [ -z "$MODE" ] && { echo "The code could not be downloaded from GitHub. Nothing changed. Try again in a few minutes."; exit 1; }
    echo "(GitHub not reachable: $MODE runs with the code already on this server.)"
  elif [ "$(readlink -f "$0")" != "$ME" ] || ! cmp -s "$0" "$SRC/bike-surgeon-erp/update.sh"; then   # always runs as the newest $ME
    cp "$SRC/bike-surgeon-erp/update.sh" "$ME.new" && chmod 700 "$ME.new" && mv -f "$ME.new" "$ME" \
      && BS_ERP_FRESH=1 exec bash "$ME" "$@"
    echo "This script could not be renewed in /root. Nothing changed."; exit 1
  fi
fi
# the word is checked after the download: a word this copy does not know yet may be one the newest copy (which took over above) knows
case "$MODE" in ""|undo|old-off|names|emails|logins|vrgarage|catalogue|jobcard|billing|order|mechanic|pickup|partinfo|app|whatsapp|resend|sms|appdelete|vehiclefree|orderdelete|invoicedelete|billdelete|attpull|stock|aikey|photos|mailbox|report|review|shop) ;; *) echo "Unknown word: $MODE (use nothing, shop, names, emails, logins, undo, old-off, vrgarage, catalogue, jobcard, billing, order, mechanic, pickup, partinfo, app, whatsapp, resend, sms, appdelete, vehiclefree, orderdelete, invoicedelete, billdelete, attpull, stock, aikey, photos, mailbox, report or review). Nothing changed."; exit 1;; esac
CODE=$SRC/bike-surgeon-erp
case "$MODE" in ""|names) echo "Code from GitHub: $(TZ=Asia/Kolkata git -C "$SRC" log -1 --format='%h, %cd' --date=format-local:'%d %b %H:%M IST' 2>/dev/null)";; esac

B=$(ls -d /home/$PU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
[ -n "$B" ] && [ -x "$B/node" ] || { echo "Node 22 of the panel site not found. Nothing changed."; exit 1; }
[ -f "$FD/server/index.js" ] && [ -f "$FD/.env" ] || { echo "Front door folder not found ($FD). Nothing changed."; exit 1; }
grep -q '^GATE_KEY=.' "$FD/.env" || { echo "GATE_KEY is missing in the front door .env. Nothing changed."; exit 1; }
NODE="export PATH=$B:\$PATH"
check() { su - "$PU" -c "$NODE; cd $FD && node --env-file=.env --disable-warning=ExperimentalWarning tools/check-all.js --short"; }
# the backups of updates that changed logins (they have a manifest) and are not undone yet, newest first
backups() { for d in $(ls -d /root/bikesurgeon-backup-names-* 2>/dev/null | grep -v -- '-undone$' | sort -r); do [ -f "$d/manifest.json" ] && echo "$d"; done; }

# Shop server live (shop-server/README.md): the shop is the boss of the panel files, so login words run here must reach it.
# Mark before, push the rows changed by this run after (any exit). Sessions stay put. Nothing happens when not live.
shopv() { grep -m1 "^$1=" /root/.bs-shop.env 2>/dev/null | cut -d= -f2-; }
shopback() { local K; K=$(shopv SYNC_KEY)
  if curl -s -m 60 -X POST -H "x-sync-key: $K" "http://127.0.0.1:4100/pushback" | grep -q '"ok":true'; then echo "OK      Login changes sent to the shop server"
  else echo "WARNING The login changes did NOT reach the shop server. Run the same word again when the shop is on, or send me a screenshot."; fi; }
if [ "$(shopv LIVE)" = 1 ]; then case "$MODE" in names|emails|undo|old-off)
  curl -s -m 10 -X POST -H "x-sync-key: $(shopv SYNC_KEY)" http://127.0.0.1:4100/mark | grep -q '"ok":true' \
    || { echo "The shop server's mirror agent does not answer here (bs-shop-mirror). Nothing changed."; exit 1; }
  trap shopback EXIT;; esac; fi
if [ "$MODE" = old-off ]; then
  [ -f "$FD/tools/name-logins.js" ] || { echo "Run the update first. Nothing changed."; exit 1; }
  (cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning tools/name-logins.js --old-off); exit $?
fi
if [ "$MODE" = undo ]; then
  BK=$(backups | head -1)
  [ -n "$BK" ] || { echo "No backup found in /root. Nothing changed."; exit 1; }
  [ -f "$FD/tools/name-logins.js" ] || { echo "The name-wise login tool is not in the front door. Nothing changed."; exit 1; }
  echo "== Undo from $BK"
  (cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning tools/name-logins.js --undo "$BK" --out "$OUT"); U=$?
  [ $U = 0 ] && mv "$BK" "$BK-undone"   # used: a next undo goes one more update back
  echo "== Check of every login"
  check
  if [ $U = 0 ]; then echo "Undo done: the logins are as they were before that update."
    [ -n "$(backups)" ] && echo "(An older update has a backup too: undo again goes one more update back.)"
  else echo "Something failed: send me a screenshot of this."; fi
  exit $U
fi

# Sam 30 Nov 21:25 IST: "email IDs for everyone, sadam@gmail.com, ramzan@gmail.com, misbah@gmail.com, rihan@gmail.com; the
# password by default their name @1234; they change it later" and "one command to see all the logins in the terminal".
# 21:51 IST: "everyone's password the same, name@1234" (the shared Counter logins showed no password): every login now.
if [ "$MODE" = emails ] || [ "$MODE" = logins ]; then
  ET=$CODE/front-door/tools/email-logins.js
  [ -f "$ET" ] && [ -f "$CODE/front-door/server/index.js" ] || { echo "The email login tool is not in the download. Nothing changed."; exit 1; }
  if [ "$MODE" = logins ]; then
    (cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning "$ET" --list --out "$OUT"); exit $?
  fi
  BK=/root/bikesurgeon-backup-names-$(date +%Y%m%d-%H%M%S)
  echo "== Email and starting password for every login (a copy of the logins first: $BK)"
  (cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning "$ET" --set --backup "$BK" --out "$OUT"); E=$?
  [ -f "$BK/manifest.json" ] || rmdir "$BK" 2>/dev/null
  echo
  if [ $E = 0 ]; then echo "Done. See every login with its password:  bash /root/bs-erp-update.sh logins"
    echo "Undo (everything back as before):  bash /root/bs-erp-update.sh undo"
    echo "Owners: please set your own password soon (menu > Change my password): name@1234 is easy to guess."
  else echo "Something failed: send me a screenshot of the FAILED lines only (no passwords)."; fi
  exit $E
fi

if [ "$MODE" = vrgarage ]; then
  # the VR Garage login of the Vehicle number page: typed here (never in a chat), tried with VR Garage first (a login only,
  # no search, nothing is paid), then kept only in the front door's .env (the password as base64, so any sign works).
  # The login is what goes in VR Garage's email box: a mobile number (Sam's, 28 Nov) or an email.
  [ -f "$FD/server/vehicles.js" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  echo "VR Garage login for the Vehicle number page. It is kept only on this server ($FD/.env)."
  read -r -p "VR Garage login (the mobile number or email you sign in with): " VE; read -r -s -p "VR Garage password (it does not show while you type): " VP; echo
  VE=$(printf '%s' "$VE" | tr -d ' \r')
  [[ "$VE" =~ ^[^@]+@[^@]+\.[^@]+$ || "$VE" =~ ^\+?[0-9]{10,13}$ ]] || { echo "That is not a mobile number or an email. Nothing changed."; exit 1; }
  [ -n "$VP" ] || { echo "No password typed. Nothing changed."; exit 1; }
  echo "== Trying the login with VR Garage (no search: nothing is paid)"
  R=$(cd "$FD" && VRG_E="$VE" VRG_P="$VP" "$B/node" --env-file-if-exists=.env --disable-warning=ExperimentalWarning -e '
    require("./server/vehicles").loginTest(process.env.VRG_E, process.env.VRG_P).then(t => console.log(t), e => console.log("could not try the login: " + e.message))' 2>&1 | tail -1)
  if [ "$R" != ok ]; then echo "FAILED  $R"; echo "        Nothing saved. Send me a screenshot of this (it shows no password)."; unset VP; exit 1; fi
  echo "OK      VR Garage accepted the login"
  VT=$(mktemp); chmod 600 "$VT"; P64=$(printf '%s' "$VP" | base64 -w0); unset VP
  { grep -vE '^(VRGARAGE_EMAIL|VRGARAGE_PASS64|VRGARAGE_PASSWORD)=' "$FD/.env" || true; echo "VRGARAGE_EMAIL=$VE"; echo "VRGARAGE_PASS64=$P64"; } > "$VT" && cat "$VT" > "$FD/.env"
  rm -f "$VT"; unset P64
  [ "$(stat -c %U "$FD/.env")" = "$PU" ] && chmod 600 "$FD/.env"
  su - "$PU" -c "$NODE; cd $PANEL && npx pm2 restart front-door >/dev/null" || echo "FAILED  restart of the front door"
  UP=0; for i in $(seq 1 30); do sleep 1; curl -s -m 3 http://127.0.0.1:3022/__gate/login | grep -q 'Mobile number or email' && { UP=1; break; }; done
  if [ $UP = 1 ]; then echo "OK      VR Garage connected. The vehicle of every new job card is asked by itself (once); any number on the Vehicle number page too."; echo "All done."
  else echo "FAILED  the front door did not start again. Send me a screenshot of this."; exit 1; fi
  exit 0
fi

# the Catalogue page: the probe asks bikepharma.com one staff question with the key (no catalogue is read)
catprobe() { (cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning -e '
  require("./server/catalogue")._.probe().then(p => console.log(p.ok ? "ok" : p.msg), e => console.log("could not ask: " + e.message))' 2>&1 | tail -1); }
if [ "$MODE" = catalogue ]; then
  # Bike Pharma's catalogues in the menu (Catalogue page): one key, made here once and kept in the front door's .env
  # (BP_CAT_KEY); the same key goes into bikepharma.com's .env (BS_CAT_KEY) with the one line printed below.
  [ -f "$FD/server/catalogue.js" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  K=$(grep '^BP_CAT_KEY=' "$FD/.env" | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r')
  if [ ${#K} -lt 32 ]; then
    K=$("$B/node" -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')
    KT=$(mktemp); chmod 600 "$KT"
    { grep -v '^BP_CAT_KEY=' "$FD/.env" || true; echo "BP_CAT_KEY=$K"; } > "$KT" && cat "$KT" > "$FD/.env"; rm -f "$KT"
    [ "$(stat -c %U "$FD/.env")" = "$PU" ] && chmod 600 "$FD/.env"
    su - "$PU" -c "$NODE; cd $PANEL && npx pm2 restart front-door >/dev/null" || echo "FAILED  restart of the front door"
    for i in $(seq 1 30); do sleep 1; curl -s -m 3 http://127.0.0.1:3022/__gate/login | grep -q 'Mobile number or email' && break; done
    echo "OK      Bike Surgeon's catalogue key made (kept only in $FD/.env)"
  fi
  echo "== Asking bikepharma.com with the key"
  R=$(catprobe)
  if [ "$R" = ok ]; then echo "OK      bikepharma.com takes the key: Catalogue is in every login's menu (reload the page once)."; echo "All done."; exit 0; fi
  echo "WAITING $R"
  echo
  echo "Once, on the BIKE PHARMA server as root: copy this ONE line with the mouse and run it there (it adds the key and runs the Bike Pharma update):"
  echo
  echo "cd /home/bikepharma/htdocs/bikepharma.com && (umask 077; { grep -v '^BS_CAT_KEY=' .env; echo 'BS_CAT_KEY=$K'; } > .env.k) && cat .env.k > .env && rm -f .env.k && bash update.sh"
  echo
  echo "That line holds a password: never send a screenshot or a photo of it, and type  clear  here after copying it."
  echo "Then here once more:  bash $ME catalogue   (it only checks; the key is not shown again when it works)"
  exit 0
fi

[ -f "$CODE/front-door/tools/name-logins.js" ] && [ -f "$CODE/front-door/server/index.js" ] || { echo "The front door code is not in the download. Nothing changed."; exit 1; }
T=$(mktemp -d); chmod 700 "$T"; trap 'rm -rf "$T"' EXIT

# folder of the app on a port (from its running process), else the usual folder
pidof_port() { ss -ltnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2; }
dirof() { local pid d; pid=$(pidof_port "$1"); [ -n "$pid" ] && d=$(readlink -f "/proc/$pid/cwd" 2>/dev/null) && [ -f "$d/server/index.js" ] && { echo "$d"; return; }
  [ -f "$2/server/index.js" ] && echo "$2"; }
# .env lines: setenv keeps the file (owner, rights); getenv gives the value without quotes; nothing is printed
setenv() { local f=$1; { grep -v "^$2=" "$f" || true; echo "$2=$3"; } > "$T/env" && cat "$T/env" > "$f"; rm -f "$T/env"; }
getenv() { [ -f "$1" ] && grep "^$2=" "$1" | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r' || true; }
sha() { sha256sum < "$1" | cut -d' ' -f1; }
# restart the pm2 app that runs a folder (found by its folder, or by the process on its port)
restart() { local pid n; pid=$(pidof_port "$2")
  n=$(su - "$PU" -c "$NODE; cd $PANEL && npx pm2 jlist 2>/dev/null" | "$B/node" "$CODE/front-door/tools/pm2-name.js" "$1" "${pid:-0}")
  [ -n "$n" ] && su - "$PU" -c "$NODE; cd $PANEL && npx pm2 restart '$n' >/dev/null"; }
# the database's root (for jobcard and billing): sets RA + RPW and rsql; it ends the script when no way in works
rootdb() {
  # the database's root, tried in turn (nothing secret is printed): its socket (or /root/.my.cnf); Debian's maintenance
  # login; CloudPanel's master login from  clpctl db:show:master-credentials, else from a copy of CloudPanel's own data file
  cat > "$T/mc.js" <<'JS'
// read IN PWFILE: the master login in clpctl's answer (a table across or down, with or without borders, "Name: value" lines
//   or JSON); prints "host port user" and puts the password in PWFILE (0600), or exits 1.
// shape IN: the answer's form with every value hidden (only the names kept), for a screenshot.
// mask IN: its first line with every long code hidden (for an error message).
const fs = require('fs'), [, , mode, inp, pwf] = process.argv;
const text = fs.readFileSync(inp, 'utf8').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''), L = text.split(/\r?\n/);
const P = '(db |database |mysql |master |root |admin )?', LAB = { host: RegExp('^' + P + 'host(name)?$', 'i'), port: RegExp('^' + P + 'port$', 'i'),
  user: RegExp('^' + P + '(user ?name|user|login)$', 'i'), pass: RegExp('^' + P + 'pass(word)?$', 'i') };
const lab = c => { const s = String(c).replace(/[_-]/g, ' ').replace(/:$/, '').trim(); for (const k in LAB) if (LAB[k].test(s)) return k; return null; };
if (mode === 'shape' || mode === 'mask') {
  const names = /^(host|hostname|port|user|username|name|password|pass|login|database|db|mysql|master|credentials)$/i;
  const hide = p => mode === 'shape' ? !names.test(p) : p.length >= 16 || (p.length >= 8 && /\d/.test(p));
  const out = L.filter(l => l.trim()).map(l => l.split(/([^A-Za-z0-9]+)/).map((p, i) => i % 2 || !p || !hide(p) ? p : '***').join('').trim().slice(0, 110));
  console.log(out.slice(0, mode === 'shape' ? 12 : 1).join('\n'));
  process.exit(0);
}
const o = {}, put = (k, v) => { v = String(v == null ? '' : v).trim(); if (k && v && !o[k]) o[k] = v; };
try { const j = JSON.parse(text); if (j && typeof j === 'object') for (const k of Object.keys(j)) put(lab(k), j[k]); } catch { /* not JSON */ }
const VB = /[|│┃║]/, BORDER = /^[\s+\-=_|│┃║─━┄┅┈┉┌┐└┘├┤┬┴┼╋═╔╗╚╝╠╣╦╩╬╭╮╯╰]*$/;
const rows = L.filter(l => l.trim() && !BORDER.test(l)).map(l => VB.test(l)
  ? l.split(VB).map(c => c.trim()).filter((c, i, a) => c || (i > 0 && i < a.length - 1)) : l.trim().split(/\s{2,}|\t+/));
for (let i = 0; i + 1 < rows.length; i++) {   // a row of names, then a row of values
  const h = rows[i].map(lab);
  if (h.length >= 2 && h.every(Boolean) && rows[i + 1].length === h.length && !rows[i + 1].some(lab)) { h.forEach((k, n) => put(k, rows[i + 1][n])); break; }
}
for (const r of rows) if (r.length === 2 && !lab(r[1])) put(lab(r[0]), r[1]);   // name | value, one per row
for (const l of L) { const m = /^\s*([A-Za-z][A-Za-z _-]*?)\s*[:=]\s*(\S.*?)\s*$/.exec(l); if (m) put(lab(m[1]), m[2]); }
const host = o.host || '127.0.0.1', port = o.port || '3306', user = o.user || '', pass = o.pass || '';
if (!user || !pass || !/^[A-Za-z0-9._:-]+$/.test(host) || !/^\d{1,5}$/.test(port) || !/^[A-Za-z0-9._@-]+$/.test(user)) process.exit(1);
fs.writeFileSync(pwf, pass, { mode: 0o600 });
console.log(host + ' ' + port + ' ' + user);
JS
  cat > "$T/clp.js" <<'JS'
// IN PWFILE: the master login of the default database server, from a COPY of CloudPanel's data file (its own file is never
// opened); prints "host port user" and puts the password in PWFILE (0600), or exits 1 with a short reason (never a value).
const fs = require('fs'), [, , inp, pwf] = process.argv;
try {
  const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(inp), q = n => '"' + String(n).replace(/"/g, '') + '"';
  const tabs = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name);
  const t = tabs.find(n => /^database_?server$/i.test(n)) || tabs.find(n => /database_?server|db_?server/i.test(n));
  if (!t) throw new Error('no database server table among its ' + tabs.length + ' tables');
  const cols = db.prepare('PRAGMA table_info(' + q(t) + ')').all().map(c => c.name), col = re => cols.find(c => re.test(c));
  const cu = col(/^(user_?name|username|user|login)$/i), cp = col(/^pass(word)?$/i), ch = col(/^host(name)?$/i), co = col(/^port$/i);
  if (!cu || !cp) throw new Error('its table ' + t + ' has no login columns');
  const ord = [col(/^is_?default$/i), col(/^is_?active$/i)].filter(Boolean).map(c => q(c) + ' DESC').join(', ');
  const r = db.prepare('SELECT ' + q(cu) + ' AS u, ' + q(cp) + ' AS p, ' + (ch ? q(ch) : "''") + ' AS h, ' + (co ? q(co) : "''") + ' AS o FROM ' + q(t) +
    (ord ? ' ORDER BY ' + ord : '') + ' LIMIT 1').get() || {};
  const host = String(r.h || '127.0.0.1'), port = String(r.o || '3306'), user = String(r.u || ''), pass = String(r.p || '');
  if (!user || !pass) throw new Error('no master login in its table ' + t);
  if (!/^[A-Za-z0-9._:-]+$/.test(host) || !/^\d{1,5}$/.test(port) || !/^[A-Za-z0-9._@-]+$/.test(user)) throw new Error('unusual values in its table ' + t);
  fs.writeFileSync(pwf, pass, { mode: 0o600 });
  console.log(host + ' ' + port + ' ' + user);
} catch (e) { console.error(String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 150)); process.exit(1); }
JS
  RPW=""; RA=(); WHY=()
  rok() { if [ -n "$RPW" ]; then MYSQL_PWD="$RPW" "$MYSQL" "${RA[@]}" --batch --skip-column-names -e 'SELECT 1' </dev/null >/dev/null 2>"$T/err"
    else env -u MYSQL_PWD "$MYSQL" "${RA[@]}" --batch --skip-column-names -e 'SELECT 1' </dev/null >/dev/null 2>"$T/err"; fi; }
  why() { WHY+=("$1: $(grep -m1 . "$T/err" 2>/dev/null | tr -d '\r' | head -c 160)"); }
  # $1 = "host port user", its password in $T/mcp: tried as given, then by the socket
  rtry() { local h p u; read -r h p u <<<"$1"; RPW=$(cat "$T/mcp"); : > "$T/mcp"
    RA=(-h "$h" -P "$p" -u "$u" "${PKA[@]}"); rok && return 0; why "$2 ($u at $h:$p)"
    RA=(-h localhost -u "$u"); rok && return 0; why "$2 ($u by socket)"; RA=(); RPW=""; return 1; }
  RA=(-u root); rok || { why "root by socket"; RA=(); }
  if [ ${#RA[@]} = 0 ] && [ -r /etc/mysql/debian.cnf ]; then RA=(--defaults-file=/etc/mysql/debian.cnf); rok || { why "Debian maintenance login"; RA=(); }; fi
  if [ ${#RA[@]} = 0 ]; then
    if ! command -v clpctl >/dev/null; then WHY+=("clpctl: not on this server")
    else
      timeout 60 clpctl db:show:master-credentials > "$T/mc" 2> "$T/mce" </dev/null; CE=$?
      if [ $CE != 0 ]; then WHY+=("clpctl: answer $CE: $("$B/node" "$T/mc.js" mask "$T/mce" 2>/dev/null)")
        while IFS= read -r l; do [ -z "$l" ] || WHY+=("    $l"); done < <("$B/node" "$T/mc.js" shape "$T/mc" 2>/dev/null | head -n 4)
      elif L1=$("$B/node" "$T/mc.js" read "$T/mc" "$T/mcp" 2>/dev/null); then rtry "$L1" "clpctl's master login" || true
      else WHY+=("clpctl answered in a form this script does not read yet (values hidden):")
        while IFS= read -r l; do [ -z "$l" ] || WHY+=("    $l"); done < <("$B/node" "$T/mc.js" shape "$T/mc" 2>/dev/null)
      fi
      : > "$T/mc"; : > "$T/mce"
    fi
  fi
  if [ ${#RA[@]} = 0 ]; then
    CDB=/home/clp/htdocs/app/data/db.sq3
    if [ ! -f "$CDB" ]; then WHY+=("CloudPanel's data file: not found")
    else   # read from a copy, so CloudPanel's own file is never opened
      if ( umask 077; cp "$CDB" "$T/clp.sq3" && { [ ! -f "$CDB-wal" ] || cp "$CDB-wal" "$T/clp.sq3-wal"; } ) 2>"$T/err" \
         && L1=$("$B/node" --disable-warning=ExperimentalWarning "$T/clp.js" "$T/clp.sq3" "$T/mcp" 2>"$T/err"); then
        rtry "$L1" "CloudPanel's master login" || true
      else why "CloudPanel's data file"; fi
      for f in clp.sq3 clp.sq3-wal clp.sq3-shm; do [ ! -f "$T/$f" ] || unlink "$T/$f"; done
    fi
  fi
  : > "$T/mcp"
  rsql() { if [ -n "$RPW" ]; then MYSQL_PWD="$RPW" "$MYSQL" "${RA[@]}" --batch --raw --skip-column-names "$@"; else env -u MYSQL_PWD "$MYSQL" "${RA[@]}" --batch --raw --skip-column-names "$@"; fi; }
  if [ ${#RA[@]} = 0 ]; then
    echo "FAILED  the database could not be opened as its root. Tried:"; for w in "${WHY[@]}"; do echo "        $w"; done
    echo "        Nothing changed. Send me a screenshot of this (it shows no password)."; exit 1; fi
  echo "OK      the database opens as its root (the password is not shown)"
}
# Sam 16 Dec: the shop server (counters work without internet):  shop | shop status | shop live | shop off
# The database's root as the other words find it (CloudPanel's master login here: root has no socket login), kept for the
# shop words in /root/.bs-shop-my.cnf (root only; the password is never printed)
if [ "$MODE" = shop ]; then
  MYSQL=$(command -v mysql); PKA=(); rootdb
  MC=/root/.bs-shop-my.cnf; ( umask 077; { echo "[client]"; i=0
    while [ $i -lt ${#RA[@]} ]; do case "${RA[$i]}" in -h) echo "host=${RA[$((i+1))]}"; i=$((i+2));; -P) echo "port=${RA[$((i+1))]}"; i=$((i+2));;
      -u) echo "user=${RA[$((i+1))]}"; i=$((i+2));; --defaults-file=*) grep -vE '^\[|^socket' "${RA[$i]#--defaults-file=}" | grep -E '^(user|password|host)'; i=$((i+1));; *) i=$((i+1));; esac; done
    [ -n "$RPW" ] && echo "password=$RPW"; } > "$MC" ); RPW=""
  CODE=$CODE B=$B PANEL=$PANEL FD=$FD PU=$PU MYCNF=$MC bash "$CODE/shop-server/online.sh" "${@:2}"; exit $?
fi
if [ "$MODE" = jobcard ]; then
  # New job card in the Service floor (update 13), once (again any time: what works is kept):
  # 1 the job card login of the Bike Surgeon billing (bs_jobcard, at the same hosts as the panels' read login): it reads like
  #   the read login and may only add or change job cards, their labour lines and issue lists, customers and customers' bikes,
  #   and log a WhatsApp (no bill, stock, payment or staff table); its password is made here and kept only in the floor's .env
  # 2 the service app's photo folder (app/uploads/jc): the panel may write there (an ACL entry on that folder only; the folders
  #   above it only let it pass through)
  # 3 WhatsApp (SmartPing) and SMS (Fast2SMS) with the service app's own keys and campaigns, read from its files on this server
  #   when the owner says yes here. Nothing secret is printed.
  FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager")
  [ -n "$FLD" ] && [ -f "$FLD/server/newjc.js" ] && [ -f "$FLD/.env" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  DBN=$(getenv "$FLD/.env" OLD_DB_BS); RU=$(getenv "$FLD/.env" OLD_DB_USER); DH=$(getenv "$FLD/.env" OLD_DB_HOST); DP=$(getenv "$FLD/.env" OLD_DB_PORT)
  MYSQL=$(getenv "$FLD/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$FLD/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [ -n "$DBN" ] && [ -n "$RU" ] || { echo "The Service floor is not on the billing yet: run the update first ( bash $ME ). Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ && "$RU" =~ ^[A-Za-z0-9_.@-]+$ ]] || { echo "Unusual database name or login in the Service floor's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  command -v setfacl >/dev/null || { echo "setfacl is not on this server. Type this once, then this line again:  apt install -y acl   Nothing changed."; exit 1; }
  # the photo folder of the service app's job card page (service-book-process4.php saves into uploads/jc next to itself)
  JCD=$(getenv "$FLD/.env" JC_PHOTO_DIR)
  [ -n "$JCD" ] && [ -d "$JCD" ] || JCD=$(ls -d /home/*/htdocs/service.bikesurgeon.online/app/uploads/jc 2>/dev/null | head -1)
  if [ -z "$JCD" ]; then F=$(ls /home/*/htdocs/*/app/service-book-process4.php 2>/dev/null | head -1); [ -n "$F" ] && [ -d "$(dirname "$F")/uploads/jc" ] && JCD=$(dirname "$F")/uploads/jc; fi
  [ -n "$JCD" ] && [ -d "$JCD" ] || { echo "The service app's photo folder (app/uploads/jc) was not found in /home/*/htdocs. Nothing changed. Send me a screenshot of this."; exit 1; }
  JCD=$(readlink -f "$JCD"); APPD=$(dirname "$(dirname "$JCD")")
  [[ "$JCD" =~ ^/home/[A-Za-z0-9._/-]+/uploads/jc$ ]] || { echo "Unusual photo folder: $JCD. Nothing changed. Send me a screenshot of this."; exit 1; }
  echo "OK      the service app's photo folder: $JCD"

  echo "== 1. The job card login of the billing"
  rootdb
  VER=$(rsql -e 'SELECT VERSION();' </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$RU';" </dev/null 2>/dev/null)
  PLUG=$(rsql -e "SELECT plugin FROM mysql.user WHERE User = '$RU' LIMIT 1;" </dev/null 2>/dev/null)
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the panels' read login of the billing ($RU) is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  for t in job_card user a_bikes job_labour_items job_card_checklist; do
    grep -qx "$t" <<<"$TBL" || { echo "FAILED  the database has no table $t. Nothing changed. Send me a screenshot of this."; exit 1; }; done
  JU=bs_jobcard; JP=$(getenv "$FLD/.env" JC_DB_PASS); NEWP=1
  jsql() { MYSQL_PWD="$JP" "$MYSQL" -h "$DH" -P "$DP" -u "$JU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  [ -n "$JP" ] && [ "$(getenv "$FLD/.env" JC_DB_USER)" = "$JU" ] && jsql 'SELECT 1' >/dev/null && NEWP=0
  [ $NEWP = 1 ] && JP="$("$B/node" -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')Jc9-"
  [[ "$JP" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "FAILED  the new login's password could not be made. Nothing changed."; exit 1; }
  case "$VER" in *MariaDB*) IDW="IDENTIFIED BY";; *) case "$PLUG" in mysql_native_password|caching_sha2_password) IDW="IDENTIFIED WITH $PLUG BY";; *) IDW="IDENTIFIED BY";; esac;; esac
  ( umask 077; : > "$T/sql" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$JU'@'$h'"
    { echo "CREATE USER IF NOT EXISTS $A $IDW '$JP';"; [ $NEWP = 1 ] && echo "ALTER USER $A $IDW '$JP';"
      echo "GRANT SELECT ON \`$DBN\`.* TO $A;"
      echo "GRANT INSERT, UPDATE ON \`$DBN\`.\`job_card\` TO $A;"
      echo "GRANT INSERT, UPDATE ON \`$DBN\`.\`user\` TO $A;"
      echo "GRANT INSERT ON \`$DBN\`.\`a_bikes\` TO $A;"
      echo "GRANT INSERT, DELETE ON \`$DBN\`.\`job_labour_items\` TO $A;"
      echo "GRANT INSERT, DELETE ON \`$DBN\`.\`job_card_checklist\` TO $A;"
      if grep -qx whatsapp_send_log <<<"$TBL"; then echo "GRANT INSERT ON \`$DBN\`.\`whatsapp_send_log\` TO $A;"; fi; } >> "$T/sql"
  done <<<"$HOSTS"
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the job card login could not be made: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"
  # the login as the panel uses it: it reads the job cards and may change one (nothing is changed: WHERE 1 = 0, then ROLLBACK)
  if ! jsql 'SELECT COUNT(*) FROM job_card; START TRANSACTION; UPDATE job_card SET name = name WHERE 1 = 0; UPDATE `user` SET username = username WHERE 1 = 0; ROLLBACK;' >/dev/null; then
    echo "FAILED  the job card login does not work: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  if [ $NEWP = 1 ]; then echo "OK      job card login $JU made (it may only add or change job cards and customers; its password is kept only in the Service floor's .env)"
  else echo "OK      job card login $JU works (kept as it is)"; fi

  echo "== 2. The photo folder"
  d=$(dirname "$JCD"); while [ "$d" != / ] && [ "$d" != /home ]; do setfacl -m "u:$PU:x" "$d" || break; d=$(dirname "$d"); done
  setfacl -m "u:$PU:rwx" "$JCD" || { echo "FAILED  the Service floor could not be allowed into $JCD. Send me a screenshot of this."; exit 1; }
  TF=bs-erp-test-$$.jpg; TP="${JCD:?}/${TF:?}"
  su - "$PU" -c "printf 'test' > '$TP'" >/dev/null 2>&1 && [ -f "$TP" ] || { [ -f "$TP" ] && unlink "$TP"; echo "FAILED  the Service floor cannot save a photo in $JCD. Send me a screenshot of this."; exit 1; }
  echo "OK      the Service floor saves the photos in the service app's folder (same names, same links)"

  echo "== 3. WhatsApp + SMS"
  BASE=""; ( umask 077; : > "$T/keys.env" )
  PHP="$(command -v php || ls /usr/bin/php8* /usr/bin/php7* 2>/dev/null | sort -V | tail -1)"
  read -r -p "Send the customer's WhatsApp + SMS with the service app's own SmartPing and Fast2SMS keys (read from its files here, not shown)? [Y/n] " ANS
  case "$ANS" in
  n|N|no|No|NO) echo "OK      WhatsApp + SMS of the new job card stay off (again any time:  bash $ME jobcard)";;
  *) if [ -z "$PHP" ] || [ ! -f "$APPD/whatsapp-config.php" ]; then echo "WARN    the service app's whatsapp-config.php (or php) was not found: WhatsApp stays off"
     else
      cat > "$T/keys.php" <<'PHP'
<?php
error_reporting(0);
include getenv('WAC');
$c = function ($n) { return defined($n) ? (string)constant($n) : ''; };
$wa = function_exists('smartping_key') ? (string)smartping_key() : $c('SMARTPING_API_KEY');
$s = @file_get_contents(getenv('SMSH')); $sms = '';
if ($s && preg_match('/\$api_key\s*=\s*["\']([^"\']+)["\']/', $s, $m)) $sms = $m[1];
echo json_encode(['wa' => $wa, 'url' => $c('SMARTPING_API_URL'), 'det' => $c('WA_CAMPAIGN_JOBCARD_DETAILS'), 'pho' => $c('WA_CAMPAIGN_JOBCARD_PHOTO'),
  'base' => $c('JC_WA_PUBLIC_BASE'), 'sms' => $sms]);
PHP
      cat > "$T/keys.js" <<'JS'
const fs = require('fs'), j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8') || '{}'), out = [], said = [];
const ok = v => typeof v === 'string' && v.trim().length > 0 && v.length < 4000 && !/[\r\n"\\$`]/.test(v);
const put = (k, v) => out.push(`${k}="${v.trim()}"`);
if (ok(j.wa) && !/PASTE_/i.test(j.wa) && j.wa.trim().length >= 16) { put('SMARTPING_API_KEY', j.wa); said.push('wa'); }
if (ok(j.url) && /^https:\/\/\S+$/.test(j.url.trim())) put('SMARTPING_API_URL', j.url);
if (ok(j.det)) put('WA_CAMPAIGN_JOBCARD_DETAILS', j.det);
if (ok(j.pho)) put('WA_CAMPAIGN_JOBCARD_PHOTO', j.pho);
const base = ok(j.base) && /^https:\/\/\S+$/.test(j.base.trim()) ? j.base.trim().replace(/\/+$/, '') : '';
if (base) { put('JC_PHOTO_BASE', base); said.push('base=' + base); }
if (ok(j.sms) && /^[A-Za-z0-9]{20,}$/.test(j.sms.trim())) { put('FAST2SMS_KEY', j.sms); said.push('sms'); }
fs.writeFileSync(process.argv[3], out.length ? out.join('\n') + '\n' : '', { mode: 0o600 });
console.log(said.join(' '));
JS
      ( umask 077; WAC="$APPD/whatsapp-config.php" SMSH="$APPD/sms_helper.php" "$PHP" "$T/keys.php" > "$T/wa.json" 2>/dev/null )
      R=$("$B/node" "$T/keys.js" "$T/wa.json" "$T/keys.env" 2>/dev/null); : > "$T/wa.json"
      case " $R " in *" wa "*) echo "OK      WhatsApp: the service app's SmartPing key and its two campaigns (the details, then each photo)";; *) echo "WARN    the service app's SmartPing key was not found: WhatsApp stays off";; esac
      case " $R " in *" sms "*) echo "OK      SMS: the service app's Fast2SMS key";; *) echo "WARN    the service app's Fast2SMS key was not found: no SMS";; esac
      BASE=$(tr ' ' '\n' <<<"$R" | grep '^base=' | cut -d= -f2-)
     fi;;
  esac
  [ -n "$BASE" ] || BASE=https://service.bikesurgeon.online/app/uploads/jc
  HC=$(curl -s -o /dev/null -w '%{http_code}' -m 15 "$BASE/$TF" 2>/dev/null); unlink "$TP"
  if [ "$HC" = 200 ]; then echo "OK      a photo saved by the Service floor opens on the web ($BASE/...), so the WhatsApp photos reach the customer"
  else echo "WARN    a test photo did not open at $BASE/... (answer $HC): the job card is saved, but the WhatsApp photos may not show. Send me a screenshot of this."; fi

  echo "== 4. Switching it on"
  VT=$(mktemp); chmod 600 "$VT"
  { grep -vE '^(JC_WRITE|JC_DB_USER|JC_DB_PASS|JC_PHOTO_DIR|JC_PHOTO_BASE|SMARTPING_API_KEY|SMARTPING_API_URL|WA_CAMPAIGN_JOBCARD_DETAILS|WA_CAMPAIGN_JOBCARD_PHOTO|FAST2SMS_KEY)=' "$FLD/.env" || true
    echo "JC_DB_USER=$JU"; echo "JC_DB_PASS=$JP"; echo "JC_PHOTO_DIR=$JCD"; cat "$T/keys.env"; } > "$VT" && cat "$VT" > "$FLD/.env"
  : > "$VT"; unlink "$VT"; : > "$T/keys.env"; unset JP RPW
  [ "$(stat -c %U "$FLD/.env")" = "$PU" ] && chmod 600 "$FLD/.env"
  restart "$FLD" 3026 || echo "FAILED  restart of the Service floor"
  NJ=0; for i in $(seq 1 40); do sleep 2; curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"newjc":true' && { NJ=1; break; }; done
  if [ $NJ = 1 ]; then echo "OK      New job card is on: Service floor > New job card (reload the page once)"; echo "All done."; exit 0; fi
  echo "FAILED  the Service floor did not switch New job card on. Send me a screenshot of this."; exit 1
fi
if [ "$MODE" = mechanic ]; then
  # The mechanic manager's buttons in the Service floor (update 19), once (again any time: what works is kept). The job card
  # login of the billing (bs_jobcard, made by  bash $ME jobcard ) may then also do what the old mechanic portal does, in the
  # same tables: give a job card its mechanic (the mechanic Busy, free again after a pause), mark a customer's issue, ask for
  # parts or give one back, accept and receive a tray, add a mechanic, save the 3-level check and the customer's app message
  # "Service started". It still cannot touch a bill, the stock, a payment or the staff. Nothing secret is printed.
  # 11 Dec 2026 (Sam: the advisors delete a job card, on its page and in the New job card steps): it may also delete a job card
  # with what hangs on it (parts requests, labour, issues, checks, trays, calls, reminders, WhatsApp log, the mechanic app's rows)
  # and an empty unpaid invoice of it; the panel refuses when money was taken or parts are on its invoice, and keeps a copy 30 days.
  FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager")
  [ -n "$FLD" ] && [ -f "$FLD/server/mech.js" ] && [ -f "$FLD/.env" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  DBN=$(getenv "$FLD/.env" OLD_DB_BS); DH=$(getenv "$FLD/.env" OLD_DB_HOST); DP=$(getenv "$FLD/.env" OLD_DB_PORT)
  MYSQL=$(getenv "$FLD/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$FLD/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  JU=$(getenv "$FLD/.env" JC_DB_USER); JP=$(getenv "$FLD/.env" JC_DB_PASS)
  [ "$JU" = bs_jobcard ] && [ -n "$JP" ] || { echo "New job card is not switched on yet. First:  bash $ME jobcard   then this line again. Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ ]] || { echo "Unusual database name in the Service floor's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  jsql() { MYSQL_PWD="$JP" "$MYSQL" -h "$DH" -P "$DP" -u "$JU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  jsql 'SELECT 1' >/dev/null || { echo "FAILED  the job card login does not answer: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        Nothing changed. Send me a screenshot of this."; exit 1; }

  echo "== 1. The rights of the job card login"
  rootdb
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$JU';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the job card login $JU is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  for t in mechanic job_card_checklist service_parts_request job_card_qc a_notification tray_requests; do
    grep -qx "$t" <<<"$TBL" || { echo "FAILED  the database has no table $t. Nothing changed. Send me a screenshot of this."; exit 1; }; done
  ( umask 077; : > "$T/sql" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$JU'@'$h'"
    { echo "GRANT INSERT, UPDATE ON \`$DBN\`.\`mechanic\` TO $A;"
      echo "GRANT UPDATE ON \`$DBN\`.\`job_card_checklist\` TO $A;"
      echo "GRANT INSERT ON \`$DBN\`.\`service_parts_request\` TO $A;"
      echo "GRANT INSERT ON \`$DBN\`.\`job_card_qc\` TO $A;"
      echo "GRANT INSERT ON \`$DBN\`.\`a_notification\` TO $A;"
      echo "GRANT UPDATE ON \`$DBN\`.\`tray_requests\` TO $A;"
      for t in job_card job_card_qc tray_requests service_parts_request service_parts_request_items feedback_calls next_service_reminders \
               whatsapp_send_log np_job_events np_job_state np_push_lines invoice; do
        grep -qx "$t" <<<"$TBL" && echo "GRANT DELETE ON \`$DBN\`.\`$t\` TO $A;"; done; } >> "$T/sql"
  done <<<"$HOSTS"
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the rights could not be given: $(head -c 200 "$T/err")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"
  # the login as the panel uses it, on each of these tables (nothing is changed: WHERE 1 = 0, then ROLLBACK)
  if ! jsql 'START TRANSACTION; UPDATE mechanic SET status = status WHERE 1 = 0; INSERT INTO mechanic (name) SELECT name FROM mechanic WHERE 1 = 0;
      UPDATE job_card_checklist SET status = status WHERE 1 = 0; UPDATE tray_requests SET status = status WHERE 1 = 0;
      INSERT INTO service_parts_request (job_card_id) SELECT job_card_id FROM service_parts_request WHERE 1 = 0;
      INSERT INTO job_card_qc (job_card_id) SELECT job_card_id FROM job_card_qc WHERE 1 = 0;
      INSERT INTO a_notification (title) SELECT title FROM a_notification WHERE 1 = 0; ROLLBACK;' >/dev/null; then
    echo "FAILED  the job card login cannot use these tables: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  echo "OK      the job card login may also give mechanics and bays, trays, the 3-level check, parts requests and the app message (no bill, stock, payment or staff)"
  # Delete job card (11 Dec): the same login on each table it deletes from (nothing is changed: WHERE 1 = 0, then ROLLBACK)
  DEL='START TRANSACTION;'; for t in job_card job_labour_items job_card_checklist job_card_qc tray_requests service_parts_request service_parts_request_items \
      feedback_calls next_service_reminders whatsapp_send_log np_job_events np_job_state np_push_lines invoice; do
    grep -qx "$t" <<<"$TBL" && DEL="$DEL DELETE FROM \`$t\` WHERE 1 = 0;"; done
  JCDEL=0; if jsql "$DEL ROLLBACK;" >/dev/null; then JCDEL=1; echo "OK      Delete job card: the advisors, Sultan and the owners may delete a job card (never one with a payment or parts on its invoice; a copy is kept 30 days)"
  else echo "FAILED  Delete job card stays off: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        The rest goes on. Send me a screenshot of this."; fi

  echo "== 2. Switching the buttons on"
  setenv "$FLD/.env" MECH_WRITE 1
  setenv "$FLD/.env" JC_DELETE "$JCDEL"
  [ "$(stat -c %U "$FLD/.env")" = "$PU" ] && chmod 600 "$FLD/.env"
  unset JP
  restart "$FLD" 3026 || echo "FAILED  restart of the Service floor"
  MM=0; for i in $(seq 1 40); do sleep 2; curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"mm":true' && { MM=1; break; }; done
  [ $MM = 1 ] || { echo "FAILED  the Service floor did not switch the buttons on. Send me a screenshot of this."; exit 1; }
  echo "OK      the mechanic manager's buttons are on: Service floor > Mechanic floor, Trays, Bays and inside each job card (reload the page once)"
  FLDB=$(getenv "$FLD/.env" DB_FILE); case "$FLDB" in "") FLDB=$FLD/data/portal.db;; /*) ;; *) FLDB=$FLD/$FLDB;; esac
  NMM=$("$B/node" --disable-warning=ExperimentalWarning -e 'let n=0;try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
    const r=d.prepare("SELECT value FROM settings WHERE key=?").get("mech_mgr");const l=JSON.parse(r?r.value:"[]");n=Array.isArray(l)?l.length:0;d.close()}catch{}console.log(n)' "$FLDB")
  if [ "${NMM:-0}" -gt 0 ] 2>/dev/null; then echo "OK      the mechanic manager's own login is there (its password is in $OUT); the owner has these pages too"
  else echo "NEXT    the mechanic manager's own login (Samiulla):  bash $ME names"; fi
  echo "All done."; exit 0
fi
if [ "$MODE" = pickup ]; then
  # The pickups in the Service floor (update 20), once (again any time: what works is kept). The job card login of the billing
  # (bs_jobcard, made by  bash $ME jobcard ) may then also confirm and convert an online booking, the way the service app's
  # online bookings page does, and save the customer's app message with the pickup code. It still cannot touch a bill, the
  # stock, a payment or the staff. Nothing secret is printed.
  FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager")
  [ -n "$FLD" ] && [ -f "$FLD/server/pickup.js" ] && [ -f "$FLD/.env" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  DBN=$(getenv "$FLD/.env" OLD_DB_BS); DH=$(getenv "$FLD/.env" OLD_DB_HOST); DP=$(getenv "$FLD/.env" OLD_DB_PORT)
  MYSQL=$(getenv "$FLD/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$FLD/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  JU=$(getenv "$FLD/.env" JC_DB_USER); JP=$(getenv "$FLD/.env" JC_DB_PASS)
  [ "$JU" = bs_jobcard ] && [ -n "$JP" ] || { echo "New job card is not switched on yet. First:  bash $ME jobcard   then this line again. Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ ]] || { echo "Unusual database name in the Service floor's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  jsql() { MYSQL_PWD="$JP" "$MYSQL" -h "$DH" -P "$DP" -u "$JU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  jsql 'SELECT 1' >/dev/null || { echo "FAILED  the job card login does not answer: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        Nothing changed. Send me a screenshot of this."; exit 1; }

  echo "== 1. The rights of the job card login"
  rootdb
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$JU';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the job card login $JU is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  for t in a_service_bookings a_notification user; do
    grep -qx "$t" <<<"$TBL" || { echo "FAILED  the database has no table $t. Nothing changed. Send me a screenshot of this."; exit 1; }; done
  ( umask 077; : > "$T/sql" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$JU'@'$h'"
    { echo "GRANT SELECT, UPDATE ON \`$DBN\`.\`a_service_bookings\` TO $A;"
      echo "GRANT INSERT ON \`$DBN\`.\`a_notification\` TO $A;"; } >> "$T/sql"
  done <<<"$HOSTS"
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the rights could not be given: $(head -c 200 "$T/err")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"
  # the login as the panel uses it (nothing is changed: WHERE 1 = 0, then ROLLBACK)
  if ! jsql 'START TRANSACTION; SELECT id FROM a_service_bookings WHERE 1 = 0; UPDATE a_service_bookings SET status = status WHERE 1 = 0;
      INSERT INTO a_notification (title) SELECT title FROM a_notification WHERE 1 = 0; SELECT id FROM `user` WHERE 1 = 0; ROLLBACK;' >/dev/null; then
    echo "FAILED  the job card login cannot use these tables: $(head -c 200 "$T/err" | sed "s/$JP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  echo "OK      the job card login may also confirm and convert online bookings and send the pickup code to the app (no bill, stock, payment or staff)"

  echo "== 2. Switching the pickups on"
  setenv "$FLD/.env" PICK_WRITE 1
  [ "$(stat -c %U "$FLD/.env")" = "$PU" ] && chmod 600 "$FLD/.env"
  unset JP
  restart "$FLD" 3026 || echo "FAILED  restart of the Service floor"
  PK=0; for i in $(seq 1 40); do sleep 2; curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"pk":true' && { PK=1; break; }; done
  [ $PK = 1 ] || { echo "FAILED  the Service floor did not switch the pickups on. Send me a screenshot of this."; exit 1; }
  echo "OK      the pickups are on: Service floor > Pickups, the popup of a new home pickup, Make job card on the online bookings (reload the page once)"
  FLDB=$(getenv "$FLD/.env" DB_FILE); case "$FLDB" in "") FLDB=$FLD/data/portal.db;; /*) ;; *) FLDB=$FLD/$FLDB;; esac
  NPK=$("$B/node" --disable-warning=ExperimentalWarning -e 'let n=0;try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
    const r=d.prepare("SELECT value FROM settings WHERE key=?").get("pickup");const l=JSON.parse(r?r.value:"[]");n=Array.isArray(l)?l.length:0;d.close()}catch{}console.log(n)' "$FLDB")
  if [ "${NPK:-0}" -gt 0 ] 2>/dev/null; then echo "OK      the pickup login is there (its password is in $OUT); the advisors and the owner see the pickups too"
  else echo "NEXT    the pickup login (Rihan):  bash $ME names"; fi
  echo "All done."; exit 0
fi
# The Renflair key of the old customer app's own login: otp-send.php (its login and sign-up pages send the code with it),
# else its sms_helper.php; app.bikesurgeon.online first, then the shortest path. Its SMS say "<code> is your verification
# code for bikesurgeon". Read only. Sets SMSKEY and SMSKEYF (the file); nothing is printed.
oldsmskey() {
  SMSKEY=""; SMSKEYF=""
  local Q="[\"']" f k n
  for n in otp-send.php sms_helper.php; do
    while IFS= read -r f; do
      [ -f "$f" ] && grep -qi renflair "$f" 2>/dev/null || continue
      k=$(sed -nE 's/^[[:space:]]*\$API[[:space:]]*=[[:space:]]*'"$Q"'([A-Za-z0-9_-]{6,200})'"$Q"'.*/\1/p
        s/^[[:space:]]*define\([[:space:]]*'"$Q"'RENFLAIR_API'"$Q"'[[:space:]]*,[[:space:]]*'"$Q"'([A-Za-z0-9_-]{6,200})'"$Q"'.*/\1/p' "$f" 2>/dev/null | head -1)
      [ -n "$k" ] && { SMSKEY=$k; SMSKEYF=$f; return 0; }
    done < <(find /home/*/htdocs -maxdepth 6 -type f -name "$n" -size -1000k 2>/dev/null \
      | awk '{ d = gsub("/", "/"); printf "%d\t%02d\t%s\n", (index($0, "app.bikesurgeon.online") ? 0 : 1), d, $0 }' | sort | cut -f3-)
  done
  return 1
}
if [ "$MODE" = app ]; then
  # The Bike Surgeon customer app (api.bikesurgeon.online, Sam 30 Nov 18:51 + 18:59 IST), once (again any time: what works is
  # kept). Nothing secret is printed.
  # 1 everyone logs in with an SMS code from Renflair (the SMS gateway the old app uses): its API key is kept when the app has
  #   it, else read from the old app's files on this server (read only), else asked here (hidden); the test numbers and the
  #   fixed test code end
  # 2 app bookings go into the online bookings list (Service floor: Rihan's pickups, the advisors, the mechanic manager), with
  #   a booking login of the billing (bs_appbook) that may only read, add and change online bookings (a_service_bookings);
  #   the app then shows the customer the pickup person, the 4-digit pickup code and the pick up
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/pm2" ] || { echo "The customer app's pm2 was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  DBN=$(getenv "$AENV" OLD_DB_BS); RU=$(getenv "$AENV" OLD_DB_USER); DH=$(getenv "$AENV" OLD_DB_HOST); DP=$(getenv "$AENV" OLD_DB_PORT)
  MYSQL=$(getenv "$AENV" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  APORT=$(getenv "$AENV" PORT); [ -n "$APORT" ] || APORT=3050
  PKA=(); [ "$(getenv "$AENV" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [ -n "$DBN" ] && [ -n "$RU" ] || { echo "The customer app does not read the billing yet (its settings have no OLD_DB_BS / OLD_DB_USER). Nothing changed. Send me a screenshot of this."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ && "$RU" =~ ^[A-Za-z0-9_.@-]+$ ]] || { echo "Unusual database name or login in the app's settings. Nothing changed. Send me a screenshot of this."; exit 1; }

  # the app's newest code must run first (the SMS code, the slots): its own 5-minute update, started now
  ACFG=/home/$AU/current/app-backend/dist/src/config.js
  if ! grep -q renflair "$ACFG" 2>/dev/null; then
    echo "== 0. The app's newest code from GitHub (a few minutes)"
    su - "$AU" -s /bin/bash -c 'bash "$HOME/update.sh" >> "$HOME/logs/update.log" 2>&1' || true
    for i in $(seq 1 40); do grep -q renflair "$ACFG" 2>/dev/null && break; sleep 10; done
    if ! grep -q renflair "$ACFG" 2>/dev/null; then
      echo "FAILED  the app's new code is not running yet. Nothing changed. Wait 5 minutes and run this line again. The app's update log:"
      tail -n 6 "/home/$AU/logs/update.log" 2>/dev/null | sed 's/^/        /'; exit 1
    fi
    echo "OK      the app runs the newest code"
  fi

  echo "== 1. Login with an SMS code (Renflair)"
  KEY=$(getenv "$AENV" RENFLAIR_API_KEY); FROM="kept from the app's settings"
  if [ -z "$KEY" ] && oldsmskey; then KEY=$SMSKEY; FROM="the old app's login page ($SMSKEYF)"; fi
  if [ -z "$KEY" ]; then
    # else any Renflair link in the old app's PHP files (read only): V1.php?API=...
    KEY=$(find /home/*/htdocs -maxdepth 6 -type f -name '*.php' -size -2M -print0 2>/dev/null | xargs -0 grep -hoE 'renflair\.in/V1\.php\?API=[A-Za-z0-9_-]{6,200}' 2>/dev/null | head -1 | sed 's/.*API=//')
    FROM="found in the old app's files"
  fi
  if [ -z "$KEY" ] && [ -t 0 ]; then
    read -rs -p "Paste the Renflair API key (renflair.in > Profile > API key; it is not shown), then press Enter: " KEY </dev/tty; echo
    FROM="typed here"
  fi
  if [ -z "$KEY" ]; then echo "FAILED  no Renflair API key: run this line again and paste the key when it asks. Nothing changed."; exit 1; fi
  [[ "$KEY" =~ ^[A-Za-z0-9_-]{6,200}$ ]] || { unset KEY; echo "FAILED  that does not look like a Renflair API key (letters and numbers). Nothing changed."; exit 1; }
  echo "OK      the Renflair API key: $FROM (not shown)"
  if [ -t 0 ]; then
    read -r -p "Your mobile number for a test SMS now (10 digits; press Enter to skip): " TPH </dev/tty
    TPH=$(printf '%s' "$TPH" | tr -cd '0-9'); TPH=${TPH: -10}
    if [[ "$TPH" =~ ^[6-9][0-9]{9}$ ]]; then
      # the key goes in a file read by curl, never on the command line
      ( umask 077; printf 'url = "https://sms.renflair.in/V1.php?API=%s&PHONE=%s&OTP=%s"\n' "$KEY" "$TPH" "$(shuf -i 1000-9999 -n 1)" > "$T/sms.cfg" )
      ANS=$(curl -s -m 20 -K "$T/sms.cfg" 2>/dev/null | head -c 300); : > "$T/sms.cfg"
      if printf '%s' "$ANS" | grep -qi 'success'; then echo "OK      Renflair sent a test SMS to ******${TPH: -4} (any 4-digit code: it only checks the SMS comes)"
      else echo "WARN    Renflair's answer to the test SMS: $(printf '%s' "$ANS" | sed "s/$KEY/***/g" | tr -d '\r\n' | head -c 200)"; echo "        If no SMS comes, check the key and the SMS balance on renflair.in, then run this line again."; fi
    fi
  fi

  echo "== 2. App bookings into the online bookings list"
  rootdb
  VER=$(rsql -e 'SELECT VERSION();' </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$RU';" </dev/null 2>/dev/null)
  PLUG=$(rsql -e "SELECT plugin FROM mysql.user WHERE User = '$RU' LIMIT 1;" </dev/null 2>/dev/null)
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the app's read login of the billing ($RU) is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  for t in a_service_bookings a_notification user; do
    grep -qx "$t" <<<"$TBL" || { echo "FAILED  the database has no table $t. Nothing changed. Send me a screenshot of this."; exit 1; }; done
  WU=bs_appbook; WP=$(getenv "$AENV" OLD_DB_WRITE_PASS); NEWP=1
  wsql() { MYSQL_PWD="$WP" "$MYSQL" -h "$DH" -P "$DP" -u "$WU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  [ -n "$WP" ] && [ "$(getenv "$AENV" OLD_DB_WRITE_USER)" = "$WU" ] && wsql 'SELECT 1' >/dev/null && NEWP=0
  [ $NEWP = 1 ] && WP="$("$B/node" -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')Ab7-"
  [[ "$WP" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "FAILED  the booking login's password could not be made. Nothing changed."; exit 1; }
  case "$VER" in *MariaDB*) IDW="IDENTIFIED BY";; *) case "$PLUG" in mysql_native_password|caching_sha2_password) IDW="IDENTIFIED WITH $PLUG BY";; *) IDW="IDENTIFIED BY";; esac;; esac
  ( umask 077; : > "$T/sql" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$WU'@'$h'"
    { echo "CREATE USER IF NOT EXISTS $A $IDW '$WP';"; [ $NEWP = 1 ] && echo "ALTER USER $A $IDW '$WP';"
      echo "GRANT SELECT, INSERT, UPDATE ON \`$DBN\`.\`a_service_bookings\` TO $A;"; } >> "$T/sql"
  done <<<"$HOSTS"
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the booking login could not be made: $(head -c 200 "$T/err" | sed "s/$WP/***/g")"; echo "        Nothing changed in the app. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"
  # the login as the app uses it (nothing is changed: WHERE 1 = 0, then ROLLBACK)
  if ! wsql 'START TRANSACTION; SELECT id FROM a_service_bookings WHERE 1 = 0; UPDATE a_service_bookings SET status = status WHERE 1 = 0;
      INSERT INTO a_service_bookings (name) SELECT name FROM a_service_bookings WHERE 1 = 0; ROLLBACK;' >/dev/null; then
    echo "FAILED  the booking login cannot use the online bookings: $(head -c 200 "$T/err" | sed "s/$WP/***/g")"; echo "        Nothing changed in the app. Send me a screenshot of this."; exit 1; fi
  echo "OK      the booking login $WU may only read, add and change online bookings (no bill, stock, payment, staff or customer table)"

  echo "== 3. The app's settings and a restart"
  # the test mode ends: everyone logs in with the SMS code (no test numbers, no fixed code)
  { grep -v -e '^LOGIN_ALLOWLIST=' -e '^TEST_LOGIN_CODE=' -e '^# Test mode: only these numbers' "$AENV" || true; } > "$T/aenv" && cat "$T/aenv" > "$AENV"; : > "$T/aenv"
  setenv "$AENV" OTP_PROVIDER renflair
  setenv "$AENV" RENFLAIR_API_KEY "$KEY"
  [ "$(getenv "$AENV" BRIDGE)" = on ] || setenv "$AENV" BRIDGE on
  setenv "$AENV" OLD_DB_WRITE on
  setenv "$AENV" OLD_DB_WRITE_USER "$WU"
  setenv "$AENV" OLD_DB_WRITE_PASS "$WP"
  chown "$AU" "$AENV"; chmod 600 "$AENV"
  unset KEY WP
  su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; pm2 restart bs-app --update-env >/dev/null" || echo "FAILED  restart of the app"
  UP=0; for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "http://127.0.0.1:$APORT/health/ready" >/dev/null 2>&1 && { UP=1; break; }; done
  if [ $UP != 1 ]; then echo "FAILED  the app does not answer after the restart. Send me a screenshot of:  su - $AU -c 'pm2 logs bs-app --lines 30 --nostream'"; exit 1; fi
  echo "OK      the app is up: everyone logs in with an SMS code; new app bookings reach the Service floor's online bookings within a minute"
  sleep 25; L=$(grep -h '\[bridge\]' /home/$AU/.pm2/logs/bs-app-out*.log /home/$AU/.pm2/logs/bs-app-error*.log 2>/dev/null | tail -1 | head -c 300)
  [ -n "$L" ] && echo "        last bridge line: $L"
  FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager")
  [ -n "$FLD" ] && [ "$(getenv "$FLD/.env" PICK_WRITE)" != 1 ] && echo "NEXT    Rihan's pickups (Accept, the code, the map) in the Service floor: once,  bash $ME pickup"
  echo "All done."; exit 0
fi
if [ "$MODE" = whatsapp ]; then
  # The customer app's booking WhatsApp (Sam 30 Nov 22:39 IST: both templates approved, the 2 API campaigns made with the same
  # names), once (again any time). Nothing secret is printed. The SmartPing API key of the job card WhatsApp (the Service
  # floor's .env, else the admin panel's) goes into the app's settings; the app then sends app_booking_confirmed when an app
  # booking is made and app_booking_cancelled when it is cancelled. First a test WhatsApp to your own number (optional).
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/pm2" ] || { echo "The customer app's pm2 was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  APORT=$(getenv "$AENV" PORT); [ -n "$APORT" ] || APORT=3050
  FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager"); ADM=$(dirof 3040 "$PANEL")
  WAK=""; [ -n "$FLD" ] && WAK=$(getenv "$FLD/.env" SMARTPING_API_KEY)
  [ -n "$WAK" ] || { [ -n "$ADM" ] && WAK=$(getenv "$ADM/.env" SMARTPING_API_KEY); }
  [ -n "$WAK" ] || { echo "FAILED  no SmartPing API key on this server (the job card WhatsApp has none). Nothing changed. Send me a screenshot of this."; exit 1; }
  [[ "$WAK" =~ ^[A-Za-z0-9._=+/-]{16,4000}$ ]] || { unset WAK; echo "FAILED  the SmartPing key on this server does not look right. Nothing changed. Send me a screenshot of this."; exit 1; }
  WAU=""; [ -n "$FLD" ] && WAU=$(getenv "$FLD/.env" SMARTPING_API_URL); [[ "$WAU" =~ ^https://[^[:space:]]+$ ]] || WAU=""
  CBK=$(getenv "$AENV" WA_CAMPAIGN_BOOKED); [ -n "$CBK" ] || CBK=app_booking_confirmed
  echo "OK      the SmartPing key of the job card WhatsApp (not shown)"

  # the app's newest code must run first (the WhatsApp code): its own 5-minute update, started now
  ACFG=/home/$AU/current/app-backend/dist/src/config.js
  if ! grep -q WA_CAMPAIGN_BOOKED "$ACFG" 2>/dev/null; then
    echo "== The app's newest code from GitHub (a few minutes)"
    su - "$AU" -s /bin/bash -c 'bash "$HOME/update.sh" >> "$HOME/logs/update.log" 2>&1' || true
    for i in $(seq 1 40); do grep -q WA_CAMPAIGN_BOOKED "$ACFG" 2>/dev/null && break; sleep 10; done
    if ! grep -q WA_CAMPAIGN_BOOKED "$ACFG" 2>/dev/null; then
      echo "FAILED  the app's new code is not running yet. Nothing changed. Wait 5 minutes and run this line again. The app's update log:"
      tail -n 6 "/home/$AU/logs/update.log" 2>/dev/null | sed 's/^/        /'; exit 1
    fi
    echo "OK      the app runs the newest code"
  fi

  if [ -t 0 ]; then
    read -r -p "Your mobile number for a test WhatsApp now (10 digits; press Enter to skip): " TPH </dev/tty
    TPH=$(printf '%s' "$TPH" | tr -cd '0-9'); TPH=${TPH: -10}
    if [[ "$TPH" =~ ^[6-9][0-9]{9}$ ]]; then
      # the key goes in a file read by curl, never on the command line
      ( umask 077; printf '{"apiKey":"%s","campaignName":"%s","destination":"+91%s","userName":"Test","source":"bike-surgeon-app","templateParams":["Test","Today (a test message)","Test bike","Test","Only a test, no booking"]}' "$WAK" "$CBK" "$TPH" > "$T/wa.json" )
      ANS=$(curl -s -m 25 -H 'Content-Type: application/json' --data-binary @"$T/wa.json" -w ' (HTTP %{http_code})' "${WAU:-https://backend.api-wa.co/campaign/smartping/api/v2}" 2>/dev/null | tr -d '\r\n' | head -c 400); : > "$T/wa.json"
      ANS=${ANS//"$WAK"/***}
      if [[ "$ANS" == *"(HTTP 2"* ]] && ! printf '%s' "$ANS" | grep -qiE '"success" *: *"?false'; then
        echo "OK      SmartPing took a test WhatsApp ($CBK) to ******${TPH: -4}: it comes in a minute"
      else
        echo "WARN    SmartPing's answer to the test WhatsApp: $(printf '%s' "$ANS" | head -c 250)"
        echo "        Check in SmartPing that the API campaign $CBK is live, then run this line again. The app is switched on anyway."
      fi
    fi
  fi

  echo "== The app's settings and a restart"
  setenv "$AENV" SMARTPING_API_KEY "$WAK"
  [ -n "$WAU" ] && setenv "$AENV" SMARTPING_API_URL "$WAU"
  setenv "$AENV" BOOKING_WHATSAPP auto
  chown "$AU" "$AENV"; chmod 600 "$AENV"
  unset WAK
  su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; pm2 restart bs-app --update-env >/dev/null" || echo "FAILED  restart of the app"
  UP=0; for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "http://127.0.0.1:$APORT/health/ready" >/dev/null 2>&1 && { UP=1; break; }; done
  if [ $UP != 1 ]; then echo "FAILED  the app does not answer after the restart. Send me a screenshot of:  su - $AU -c 'pm2 logs bs-app --lines 30 --nostream'"; exit 1; fi
  echo "OK      the app is up: a WhatsApp goes to the customer when an app booking is made and when it is cancelled"
  echo "All done."; exit 0
fi
if [ "$MODE" = resend ]; then
  # A customer's booking confirmation again (Sam 1 Dec: "booking check what time, then I need to send the confirmation on
  # WhatsApp and SMS; I will enter the number"), any time. Asks for the customer's mobile number, shows the customer's newest
  # bookings (the app's, and the old app's or website's) with their time and what each message did, then sends the booking
  # WhatsApp + SMS of the one you choose (app_booking_confirmed and the Renflair booking SMS, the same as for a new app
  # booking). Nothing else changes; the number is not kept.
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/node" ] || { echo "The customer app's node was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  # the app's newest code must be there first (this tool): its own 5-minute update, started now
  BMJ=/home/$AU/current/app-backend/dist/scripts/booking-messages.js
  if ! grep -q 'old app or website' "$BMJ" 2>/dev/null; then
    echo "== The app's newest code from GitHub (a few minutes)"
    su - "$AU" -s /bin/bash -c 'bash "$HOME/update.sh" >> "$HOME/logs/update.log" 2>&1' || true
    for i in $(seq 1 40); do grep -q 'old app or website' "$BMJ" 2>/dev/null && break; sleep 10; done
    if ! grep -q 'old app or website' "$BMJ" 2>/dev/null; then
      echo "FAILED  the app's new code is not there yet. Nothing changed. Wait 5 minutes and run this line again. The app's update log:"
      tail -n 6 "/home/$AU/logs/update.log" 2>/dev/null | sed 's/^/        /'; exit 1
    fi
    echo "OK      the app has the newest code"
  fi
  CPH=""; BNO=""
  read -r -p "The customer's mobile number (10 digits): " CPH </dev/tty
  CPH=$(printf '%s' "$CPH" | tr -cd '0-9'); CPH=${CPH: -10}
  [[ "$CPH" =~ ^[6-9][0-9]{9}$ ]] || { echo "That is not a 10-digit mobile number. Nothing changed."; exit 1; }
  bmsg() { su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; cd ~/current/app-backend && node --env-file=\$HOME/shared/.env dist/scripts/booking-messages.js $*"; }
  echo ""
  bmsg "$CPH"; R=$?
  [ $R = 3 ] && { echo "Nothing sent."; exit 0; }
  [ $R = 0 ] || { echo "Nothing sent. Send me a screenshot of this."; exit 1; }
  echo ""
  read -r -p "Which booking gets the confirmation (WhatsApp + SMS) now? Type its number from the list, e.g. 1 (Enter = none): " BNO </dev/tty
  BNO=$(printf '%s' "$BNO" | tr -cd '0-9' | head -c 2)
  [ -n "$BNO" ] && [ "$BNO" != 0 ] || { echo "Nothing sent."; exit 0; }
  bmsg "$CPH" send "$BNO" || { echo "Send me a screenshot of this."; exit 1; }
  echo "All done."; exit 0
fi
if [ "$MODE" = appdelete ]; then
  # A test booking or job card out of the customer app for good (Sam 1 Dec: "I deleted the booking and the job card in
  # phpMyAdmin, but the app still shows it"): the app keeps its own copy of every booking and job card. Asks the customer's
  # mobile number, shows that customer's bookings and job cards in the app, and deletes the one you choose after you type YES:
  # with its notifications and status steps; the customer and the bike stay. Never one with a bill, wallet money or a
  # referral reward. Its copy in the old booking list is marked cancelled (delete the old rows in phpMyAdmin as before).
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/node" ] || { echo "The customer app's node was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  # the app's newest code must be there first (this tool): its own 5-minute update, started now
  BDJ=/home/$AU/current/app-backend/dist/scripts/booking-delete.js
  if [ ! -f "$BDJ" ]; then
    echo "== The app's newest code from GitHub (a few minutes)"
    su - "$AU" -s /bin/bash -c 'bash "$HOME/update.sh" >> "$HOME/logs/update.log" 2>&1' || true
    for i in $(seq 1 40); do [ -f "$BDJ" ] && break; sleep 10; done
    if [ ! -f "$BDJ" ]; then
      echo "FAILED  the app's new code is not there yet. Nothing changed. Wait 5 minutes and run this line again. The app's update log:"
      tail -n 6 "/home/$AU/logs/update.log" 2>/dev/null | sed 's/^/        /'; exit 1
    fi
    echo "OK      the app has the newest code"
  fi
  CPH=""; BNO=""; YES=""
  read -r -p "The customer's mobile number (10 digits): " CPH </dev/tty
  CPH=$(printf '%s' "$CPH" | tr -cd '0-9'); CPH=${CPH: -10}
  [[ "$CPH" =~ ^[6-9][0-9]{9}$ ]] || { echo "That is not a 10-digit mobile number. Nothing changed."; exit 1; }
  bdel() { su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; cd ~/current/app-backend && node --env-file=\$HOME/shared/.env dist/scripts/booking-delete.js $*"; }
  echo ""
  bdel "$CPH"; R=$?
  [ $R = 3 ] && { echo "Nothing deleted."; exit 0; }
  [ $R = 0 ] || { echo "Nothing deleted. Send me a screenshot of this."; exit 1; }
  echo ""
  read -r -p "Which one goes out of the app? Type its number from the list, e.g. 1 (Enter = none): " BNO </dev/tty
  BNO=$(printf '%s' "$BNO" | tr -cd '0-9' | head -c 2)
  [ -n "$BNO" ] && [ "$BNO" != 0 ] || { echo "Nothing deleted."; exit 0; }
  OUT=$(bdel "$CPH" show "$BNO"); R=$?
  printf '%s\n' "$OUT" | grep -v '^KEY='
  [ $R = 0 ] || { echo "Nothing deleted."; exit 0; }
  KEY=$(printf '%s\n' "$OUT" | sed -n 's/^KEY=\([0-9a-f]\{8\}\)$/\1/p' | head -1)
  [ -n "$KEY" ] || { echo "Nothing deleted. Send me a screenshot of this."; exit 1; }
  read -r -p "Type YES to delete it from the app (it cannot be brought back): " YES </dev/tty
  [ "$YES" = YES ] || { echo "Nothing deleted."; exit 0; }
  bdel "$CPH" delete "$BNO" "$KEY" || { echo "Send me a screenshot of this."; exit 1; }
  echo "All done."; exit 0
fi
if [ "$MODE" = vehiclefree ]; then
  # Sam 8 Dec 9:37 PM IST: a bike number already added in another login of the customer app cannot be added by its real owner
  # ("That vehicle is registered to another account"). Asks the bike number, shows every login that has it (mobile as ******1234),
  # and after YES takes it out of those garages like the app's own Remove (app-backend/scripts/vehicle-free.ts): the row is
  # archived, its bookings, job cards and bills stay. Nothing in the billing changes.
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/node" ] || { echo "The customer app's node was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  VFJ=/home/$AU/current/app-backend/dist/scripts/vehicle-free.js
  if [ ! -f "$VFJ" ]; then
    echo "== The app's newest code from GitHub (a few minutes)"
    su - "$AU" -s /bin/bash -c 'bash "$HOME/update.sh" >> "$HOME/logs/update.log" 2>&1' || true
    for i in $(seq 1 40); do [ -f "$VFJ" ] && break; sleep 10; done
    if [ ! -f "$VFJ" ]; then
      echo "FAILED  the app's new code is not there yet. Nothing changed. Wait 5 minutes and run this line again. The app's update log:"
      tail -n 6 "/home/$AU/logs/update.log" 2>/dev/null | sed 's/^/        /'; exit 1
    fi
    echo "OK      the app has the newest code"
  fi
  VNO=""; YES=""
  read -r -p "The bike number, like KA04AB1234: " VNO </dev/tty
  VNO=$(printf '%s' "$VNO" | tr 'a-z' 'A-Z' | tr -cd 'A-Z0-9')
  [[ "$VNO" =~ ^[A-Z0-9]{4,12}$ ]] || { echo "That is not a bike number. Nothing changed."; exit 1; }
  vfree() { su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; cd ~/current/app-backend && node --env-file=\$HOME/shared/.env dist/scripts/vehicle-free.js $*"; }
  echo ""
  OUT=$(vfree "$VNO"); R=$?
  printf '%s\n' "$OUT" | grep -v '^KEY='
  [ $R = 3 ] && exit 0
  [ $R = 0 ] || { echo "Nothing changed. Send me a screenshot of this."; exit 1; }
  KEY=$(printf '%s\n' "$OUT" | sed -n 's/^KEY=\([0-9a-f]\{8\}\)$/\1/p' | head -1)
  [ -n "$KEY" ] || { echo "Nothing changed. Send me a screenshot of this."; exit 1; }
  echo ""
  read -r -p "Type YES to take $VNO out of the login(s) above: " YES </dev/tty
  [ "$YES" = YES ] || { echo "Nothing changed."; exit 0; }
  vfree "$VNO" free "$KEY" || { echo "Send me a screenshot of this."; exit 1; }
  echo "All done."; exit 0
fi
if [ "$MODE" = orderdelete ]; then
  # Test orders out for good (Sam 3 Dec 1:57 PM: the pre-orders made for testing, ordered, arrived, all of them): lists every
  # Bike Pharma pre-order (PO-…, admin panel) and Moto Lab customer order (MA-…, Moto Lab panel) and deletes the ones you type
  # after you type YES (front-door/tools/order-delete.js): the order, its advance and money-back lines, the admin panel's copy,
  # its messages to other panels not sent yet. Never one on a bill. A copy of both databases first: /root/bs-orders-backup-<time>.
  # Sam 16 Dec 10:47 AM IST: a day may be typed too (15-12-2026 = every order made that day that is not on a bill).
  OD=$CODE/front-door/tools/order-delete.js
  ADM=$(dirof 3040 "$PANEL"); MLD=$(dirof 3031 "$PANEL/portals/11-moto-lab")
  [ -f "$OD" ] && [ -n "$ADM" ] && [ -f "$ADM/server/counter.js" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  ADB=$(getenv "$ADM/.env" DB_FILE); case "$ADB" in "") ADB=$ADM/data/admin.db;; /*) ;; *) ADB=$ADM/$ADB;; esac
  MLDB=""; if [ -n "$MLD" ]; then MLDB=$(getenv "$MLD/.env" DB_FILE); case "$MLDB" in "") MLDB=$MLD/data/motolab.db;; /*) ;; *) MLDB=$MLD/$MLDB;; esac; fi
  odel() { "$B/node" --disable-warning=ExperimentalWarning "$OD" "$@"; }
  # a file SQLite makes next to a database while root writes keeps the panel's owner
  owners() { local f; for f in "$ADB-wal" "$ADB-shm" "$MLDB-wal" "$MLDB-shm"; do [ -f "$f" ] && [ -f "${f%-*}" ] && chown --reference="${f%-*}" "$f"; done; return 0; }
  echo ""; odel list "$ADB" "$MLDB"; R=$?
  [ $R = 3 ] && { echo "No order to delete."; exit 0; }
  [ $R = 0 ] || { echo "Send me a screenshot of this."; exit 1; }
  echo ""; NOS=""; YES=""
  read -r -p "Type the numbers to delete, like  PO-0001 MA-0002, or a day like 15-12-2026 (or ALL for every one above that is not on a bill): " NOS </dev/tty
  NOS=$(printf '%s' "$NOS" | tr 'a-z' 'A-Z' | tr -c 'A-Z0-9/.-' ' ')
  [ -n "${NOS// /}" ] || { echo "Nothing deleted."; exit 0; }
  # the words -> the order numbers (a day = its orders not on a bill), shown before YES
  echo ""; odel pick "$ADB" "$MLDB" "$T/odpick" $NOS; R=$?
  [ $R = 3 ] && { echo "Nothing deleted."; exit 0; }
  [ $R = 0 ] && [ -s "$T/odpick" ] || { echo "Send me a screenshot of this."; exit 1; }
  NOS=$(tr -c 'A-Z0-9-' ' ' < "$T/odpick")
  read -r -p "Type YES to delete $NOS for good: " YES </dev/tty
  [ "$YES" = YES ] || { echo "Nothing deleted."; exit 0; }
  BK=/root/bs-orders-backup-$(date +%Y%m%d-%H%M%S); mkdir -m 700 "$BK" || { echo "FAILED  the backup folder $BK. Nothing changed."; exit 1; }
  odel delete "$ADB" "$MLDB" "$BK" $NOS; R=$?; owners; rmdir "$BK" 2>/dev/null   # (only when nothing was copied into it)
  [ $R = 0 ] || [ $R = 3 ] || echo "Send me a screenshot of this."
  exit $R
fi
if [ "$MODE" = invoicedelete ]; then
  # Test bills out for good (Sam 16 Dec 10:47 AM IST: BS2627/6002, Rs 70, made at Counter 3 in Taslim's login): shows the bills
  # typed by their number, then deletes them after you type YES (front-door/tools/invoice-delete.js): the bill, its lines (each
  # part's stock goes back), its advance line. A pre-order on the bill goes back to Arrived (then  orderdelete  can take it out).
  # Never a job card's bill, a mechanic's bill, a cancelled one, one paid from the wallet, or one with a coupon, dealer credit or
  # anything else of the billing pointing at it. As the billing's root: the panels' logins can never delete a bill.
  # A copy first: /root/bs-invoices-backup-<time> (the bills' rows and the admin panel's database).
  IDL=$CODE/front-door/tools/invoice-delete.js
  ADM=$(dirof 3040 "$PANEL")
  [ -f "$IDL" ] && [ -n "$ADM" ] && [ -f "$ADM/server/counter.js" ] && [ -f "$ADM/.env" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  ADB=$(getenv "$ADM/.env" DB_FILE); case "$ADB" in "") ADB=$ADM/data/admin.db;; /*) ;; *) ADB=$ADM/$ADB;; esac
  DBN=$(getenv "$ADM/.env" OLD_DB_BS); MYSQL=$(getenv "$ADM/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql
  PKA=(); [ "$(getenv "$ADM/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ ]] || { echo "The admin panel is not on the billing yet: run the update first ( bash $ME ). Nothing changed."; exit 1; }
  echo ""; NOS=""; YES=""
  read -r -p "Type the bill numbers to delete, like  BS2627/6002 : " NOS </dev/tty
  NOS=$(printf '%s' "$NOS" | tr 'a-z' 'A-Z' | tr -c 'A-Z0-9/-' ' ')
  [ -n "${NOS// /}" ] || { echo "Nothing deleted."; exit 0; }
  rootdb
  IA=$("$B/node" -e 'console.log(JSON.stringify(process.argv.slice(1)))' -- "${RA[@]}")
  idel() { if [ -n "$RPW" ]; then MYSQL_PWD="$RPW" IDEL_MYSQL="$MYSQL" IDEL_ARGS="$IA" IDEL_DB="$DBN" "$B/node" --disable-warning=ExperimentalWarning "$IDL" "$@"
    else env -u MYSQL_PWD IDEL_MYSQL="$MYSQL" IDEL_ARGS="$IA" IDEL_DB="$DBN" "$B/node" --disable-warning=ExperimentalWarning "$IDL" "$@"; fi; }
  # a file SQLite makes next to the database while root writes keeps the panel's owner
  aown() { local f; for f in "$ADB-wal" "$ADB-shm"; do [ -f "$f" ] && chown --reference="$ADB" "$f"; done; return 0; }
  echo ""; idel show "$ADB" $NOS; R=$?; aown
  [ $R = 3 ] && { echo "Nothing deleted."; exit 0; }
  [ $R = 0 ] || { echo "Send me a screenshot of this."; exit 1; }
  echo ""; read -r -p "Type YES to delete these bills for good: " YES </dev/tty
  [ "$YES" = YES ] || { echo "Nothing deleted."; exit 0; }
  BK=/root/bs-invoices-backup-$(date +%Y%m%d-%H%M%S); mkdir -m 700 "$BK" || { echo "FAILED  the backup folder $BK. Nothing changed."; exit 1; }
  idel delete "$ADB" "$BK" $NOS; R=$?; aown; rmdir "$BK" 2>/dev/null   # (only when nothing was copied into it)
  [ $R = 0 ] || [ $R = 3 ] || echo "Send me a screenshot of this."
  exit $R
fi
if [ "$MODE" = billdelete ]; then
  # Test vendor bills out for good (Sam 4 Dec 4:01 PM: the bills uploaded from Misba's portal for testing, Royal Bikes and
  # Bajaj, out of Misba's, Nagaraj's and Ganesh's portals: everything of 4 December): lists the vendor bills sent from Upload
  # vendor bill that day (Inventory 2.0) and deletes the ones you type after you type YES (front-door/tools/bill-delete.js):
  # the bill, its items, payments, due date changes, alerts, waiting mail and bill photos. Never one whose items went into the
  # stock or the parts list. A copy of the database first: /root/bs-bills-backup-<time>.
  BD=$CODE/front-door/tools/bill-delete.js
  INVD=$(dirof 3021 "$INV")
  [ -f "$BD" ] && [ -n "$INVD" ] && [ -f "$INVD/server/flow.js" ] || { echo "Inventory 2.0 was not found on this server ($INV). Nothing changed."; exit 1; }
  IDB=$(getenv "$INVD/.env" DB_FILE); case "$IDB" in "") IDB=$INVD/data/inventory.db;; /*) ;; *) IDB=$INVD/$IDB;; esac
  IBD=$(getenv "$INVD/.env" BILL_DIR); case "$IBD" in "") ;; /*) ;; *) IBD=$INVD/$IBD;; esac
  DAY=${2:-}
  bdel() { BILL_DIR="$IBD" "$B/node" --disable-warning=ExperimentalWarning "$BD" "$@"; }
  # a file SQLite makes next to the database while root writes keeps the panel's owner
  iown() { local f; for f in "$IDB-wal" "$IDB-shm"; do [ -f "$f" ] && chown --reference="$IDB" "$f"; done; return 0; }
  echo ""; bdel list "$IDB" "$DAY"; R=$?
  [ $R = 3 ] && { echo "No bill to delete."; exit 0; }
  [ $R = 0 ] || { echo "Send me a screenshot of this."; exit 1; }
  echo ""; NOS=""; YES=""
  read -r -p "Type the numbers to delete, like  VB-0007 VB-0008  (or ALL for every one above that does not stay): " NOS </dev/tty
  NOS=$(printf '%s' "$NOS" | tr 'a-z' 'A-Z' | tr -c 'A-Z0-9-' ' ')
  [ -n "${NOS// /}" ] || { echo "Nothing deleted."; exit 0; }
  read -r -p "Type YES to delete $NOS for good: " YES </dev/tty
  [ "$YES" = YES ] || { echo "Nothing deleted."; exit 0; }
  BK=/root/bs-bills-backup-$(date +%Y%m%d-%H%M%S); mkdir -m 700 "$BK" || { echo "FAILED  the backup folder $BK. Nothing changed."; exit 1; }
  bdel delete "$IDB" "$DAY" "$BK" $NOS; R=$?; iown; rmdir "$BK" 2>/dev/null   # (only when nothing was copied into it)
  [ $R = 0 ] || [ $R = 3 ] || echo "Send me a screenshot of this."
  exit $R
fi
if [ "$MODE" = report ]; then
  # One demo service report (Sam 4 Dec 4:46 PM: "I need to send one demo service report, give me the command"), any time: asks a
  # job card number and a mobile number; the admin panel makes that job card's service report PDF (the same one a customer
  # gets when the job card is completed) and sends it to that mobile on WhatsApp with the SmartPing template of Settings >
  # Workflow (service_report built in). The job card and its own report do not change; the number is not kept.
  ADM=$(dirof 3040 "$PANEL")
  [ -n "$ADM" ] && [ -f "$ADM/server/wf.js" ] || { echo "The admin panel was not found on this server. Nothing sent."; exit 1; }
  grep -q 'demoReport' "$ADM/server/wf.js" || { echo "The admin panel does not have this yet: run  bash /root/bs-erp-update.sh  first (a minute), then this line again. Nothing sent."; exit 1; }
  JCN=""; RPH=""
  read -r -p "Job card number: " JCN </dev/tty; JCN=$(printf '%s' "$JCN" | tr -cd '0-9')
  [ -n "$JCN" ] || { echo "No job card number. Nothing sent."; exit 1; }
  read -r -p "Send the report to mobile number (10 digits): " RPH </dev/tty; RPH=$(printf '%s' "$RPH" | tr -cd '0-9'); RPH=${RPH: -10}
  [ ${#RPH} = 10 ] || { echo "That is not a 10-digit mobile number. Nothing sent."; exit 1; }
  echo "Sending (up to a minute)…"
  OUT=$(curl -s -m 90 -X POST -H 'content-type: application/json' -d "{\"phone\":\"$RPH\"}" "http://127.0.0.1:3040/api/pub/report/$JCN/send")
  printf '%s' "$OUT" | "$B/node" -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{let j=null;try{j=JSON.parse(t)}catch(e){}
    if(j&&j.msg){console.log("OK      "+j.msg);process.exit(0)}console.log("NOT SENT  "+((j&&j.error)||t||"the admin panel did not answer"));process.exit(1)})'
  exit $?
fi
if [ "$MODE" = attpull ]; then
  # The old attendance app's newest records into the new attendance (Sam 1 Dec 16:00 IST: "yesterday evening's attendance,
  # this morning's and the lunch times are in the old database: pull them into the new attendance; in the evening the new app
  # goes on the shop phone"). Takes the old app's export (.sql from Hostinger phpMyAdmin: Export > Quick > SQL) that was
  # uploaded to this server with CloudPanel's File Manager (into any site's folder), or the file named after the word. The
  # file goes to /root/attendance-old-exports at once, where only root can read it. Then a backup of the attendance database,
  # then only what the new attendance does not have yet, from 30 Nov on (attendance/tools/pull-old-app.php): the missing days,
  # the empty marks of a day, staff the old app added, faces registered there, leave requests, staff set inactive there. A
  # mark the new attendance already has stays as it is. Again with a newer export: adds only what is still missing.
  APHP="$(command -v php || ls /usr/bin/php8* /usr/bin/php7* 2>/dev/null | sort -V | tail -1)"; ATTP=$(dirname "$ATTCFG")
  [ -f "$ATTCFG" ] && [ -n "$APHP" ] || { echo "The new attendance is not on this server ($ATTCFG). Nothing changed."; exit 1; }
  PULL=$CODE/attendance/tools/pull-old-app.php
  [ -f "$PULL" ] || { echo "The pull is not in the code from GitHub yet. Nothing changed. Send me a screenshot of this."; exit 1; }
  XD=/root/attendance-old-exports; ( umask 077; mkdir -p "$XD" ) && chmod 700 "$XD"
  DUMP=${2:-}
  [ -n "$DUMP" ] || DUMP=$(find /root /home -maxdepth 5 -type f -name 'u119448433*.sql' -mmin -2880 -printf '%T@\t%p\n' 2>/dev/null | sort -rn | head -1 | cut -f2-)
  if [ -z "$DUMP" ] || [ ! -f "$DUMP" ]; then
    echo "The old app's export was not found on this server. Nothing changed."
    echo "        1. Hostinger > phpMyAdmin > database u119448433_bikesurgeon > Export > Quick > SQL > Export (a .sql file downloads)"
    echo "        2. CloudPanel > Sites > billing.bikesurgeon.online > File Manager > Upload: that .sql file"
    echo "        3. this line again:  bash $ME attpull"
    exit 1
  fi
  SZ=$(stat -c %s "$DUMP" 2>/dev/null || echo 0)
  [ "$SZ" -gt 10000 ] && [ "$SZ" -lt 300000000 ] || { echo "The file $DUMP is not the old app's export (size $SZ). Nothing changed."; exit 1; }
  case "$DUMP" in "$XD"/*) XF=$DUMP ;;
    *) XF=$XD/$(TZ=Asia/Kolkata date +%Y%m%d-%H%M%S)-old-attendance.sql
       mv -f "$DUMP" "$XF" && chown root:root "$XF" && chmod 600 "$XF" || { echo "FAILED  the export could not be moved out of the site folder ($DUMP). Nothing changed."; exit 1; }
       echo "OK      the export is now $XF (only root can read it; taken out of the site folder)" ;;
  esac
  echo "== 1. A backup of the attendance database"
  ADB=$("$APHP" -r '$c=(include $argv[1])["db"]; echo preg_match("/dbname=([^;]+)/", $c["dsn"], $m) ? $m[1] : "";' "$ATTCFG" 2>/dev/null)
  AHO=$("$APHP" -r '$c=(include $argv[1])["db"]; echo preg_match("/host=([^;]+)/", $c["dsn"], $m) ? $m[1] : "127.0.0.1";' "$ATTCFG" 2>/dev/null)
  APO=$("$APHP" -r '$c=(include $argv[1])["db"]; echo preg_match("/port=(\d+)/", $c["dsn"], $m) ? $m[1] : "3306";' "$ATTCFG" 2>/dev/null)
  AUS=$("$APHP" -r '$c=(include $argv[1])["db"]; echo $c["user"] ?? "";' "$ATTCFG" 2>/dev/null)
  [[ "$ADB" =~ ^[A-Za-z0-9_$-]+$ && "$AUS" =~ ^[A-Za-z0-9_.@-]+$ ]] || { echo "FAILED  the attendance database settings could not be read. Nothing changed. Send me a screenshot of this."; exit 1; }
  MD=""; for x in "$(command -v mysqldump || true)" "$(command -v mariadb-dump || true)"; do [ -n "$x" ] && [ -x "$x" ] && { MD=$x; break; }; done
  [ -n "$MD" ] || { echo "FAILED  mysqldump is not on this server. Nothing changed."; exit 1; }
  mkdir -p "$ATTP/backups"; BKF=$ATTP/backups/before-pull-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M%S).sql.gz
  if ( umask 077; set -o pipefail; MYSQL_PWD="$("$APHP" -r '$c=(include $argv[1])["db"]; echo $c["pass"] ?? "";' "$ATTCFG" 2>/dev/null)" \
      "$MD" -h "$AHO" -P "$APO" -u "$AUS" --single-transaction --quick --no-tablespaces --default-character-set=utf8mb4 "$ADB" </dev/null 2>"$T/err" | gzip -6 > "$BKF" ) \
    && gzip -t "$BKF" 2>/dev/null && zcat "$BKF" | tail -c 400 | grep -q 'Dump completed'; then
    chmod 600 "$BKF"; echo "OK      backup: $BKF ($(du -h "$BKF" | cut -f1))"
  else echo "FAILED  the backup did not work: $(grep -iv warning "$T/err" | grep -m1 . | head -c 200)"; [ ! -f "$BKF" ] || unlink "$BKF"; echo "        Nothing changed. Send me a screenshot of this."; exit 1; fi
  echo "== 2. The old app's records into the new attendance"
  "$APHP" "$PULL" "$ATTCFG" "$XF"; R=$?
  [ $R = 0 ] || { echo "        Send me a screenshot of this."; exit 1; }
  echo "NEXT    Just before the staff start marking on the new app: export the old app again (phpMyAdmin > Export), upload"
  echo "        it the same way and run this line again. It adds only what is still missing (late lunch, exits)."
  echo "All done."; exit 0
fi
if [ "$MODE" = review ]; then
  # The store reviewers' login (Sam 6 Dec: the customer app on Google Play and the App Store). Google and Apple must log in
  # without a real customer's phone: the number 90000 00001 gets its own 4-digit code, made here once (no SMS is ever sent to
  # it, it never opens a workshop customer's bikes or bills, its bookings send no SMS or WhatsApp and stay out of the
  # workshop's list). The number and the code are shown only on this screen, for Play Console (App content > App access)
  # and App Store Connect (App Review > Sign-in information). Again any time: the same code is shown.
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/pm2" ] || { echo "The customer app's pm2 was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  APORT=$(getenv "$AENV" PORT); [ -n "$APORT" ] || APORT=3050
  grep -qs REVIEW_PHONE /home/$AU/current/app-backend/dist/src/config.js \
    || { echo "The app on this server does not have the store update yet (it updates itself every 5 minutes). Nothing changed. Run this again in 10 minutes."; exit 1; }
  RP=$(getenv "$AENV" REVIEW_PHONE); RC=$(getenv "$AENV" REVIEW_CODE)
  reviewshow() {
    echo "== Store review login (only for Google Play and Apple)"
    echo "   Mobile number: 90000 00001"
    echo "   Code:          $RC   (no SMS comes for this number; type this code)"
    echo "   Put both in Play Console > App content > App access, and in App Store Connect > the app > App Review >"
    echo "   Sign-in information. The code works only for this number. Type  clear  here after copying it."; }
  if [ "$RP" = 9000000001 ] && [[ "$RC" =~ ^[0-9]{4}$ ]]; then reviewshow; echo "All done: nothing changed."; exit 0; fi
  [ -z "$RP" ] && [ -z "$RC" ] || { echo "The app's .env already has another review login (REVIEW_PHONE / REVIEW_CODE). Nothing changed. Send me a screenshot of this."; exit 1; }
  TC=$(getenv "$AENV" TEST_LOGIN_CODE)
  RC=$(shuf -i 1000-9999 -n 1); while [ "$RC" = 4719 ] || [ "$RC" = "$TC" ]; do RC=$(shuf -i 1000-9999 -n 1); done
  setenv "$AENV" REVIEW_PHONE 9000000001; setenv "$AENV" REVIEW_CODE "$RC"
  chown "$AU" "$AENV"; chmod 600 "$AENV"
  rvup() { su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; pm2 restart bs-app --update-env >/dev/null" || return 1
    local i; for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "http://127.0.0.1:$APORT/health/ready" >/dev/null 2>&1 && return 0; done; return 1; }
  # the login is tried the way the app does it: ask for a code (nothing is sent for this number), then the code
  rvtry() { local a b
    a=$(curl -s -o /dev/null -w '%{http_code}' -m 10 -H 'content-type: application/json' -d '{"phone":"9000000001","channel":"sms"}' "http://127.0.0.1:$APORT/v1/auth/otp/request")
    b=$(curl -s -o /dev/null -w '%{http_code}' -m 10 -H 'content-type: application/json' -d "{\"phone\":\"9000000001\",\"code\":\"$RC\"}" "http://127.0.0.1:$APORT/v1/auth/otp/verify")
    [ "${a:0:1}" = 2 ] && [ "$b" = 200 ]; }
  if rvup && rvtry; then reviewshow; echo "OK      the app is up and this login works (tried just now)"; echo "All done."; exit 0; fi
  { grep -v '^REVIEW_\(PHONE\|CODE\)=' "$AENV" || true; } > "$T/env" && cat "$T/env" > "$AENV"; rm -f "$T/env"
  chown "$AU" "$AENV"; chmod 600 "$AENV"; rvup
  echo "FAILED  the review login did not work, so it is taken out again. Send me a screenshot of:  su - $AU -c 'pm2 logs bs-app --lines 30 --nostream'"
  exit 1
fi
if [ "$MODE" = sms ]; then
  # The customer app's SMS like before (Sam 1 Dec 12:46 IST: "the OTP SMS now says Thank you for using BIGDOP, the sender
  # looks like a legal ID; before it said verification code for Bike Surgeon"). The app gets the SMS key of the old app's
  # own login page (the login code and the booking SMS), a test SMS to your number goes first, then the app restarts.
  # Any time; no key is shown. A failed test changes nothing.
  AU=bikesurgeon-api; AENV=/home/$AU/shared/.env
  [ -f "$AENV" ] || { echo "The customer app is not on this server ($AENV not found). Nothing changed."; exit 1; }
  ANB=$(ls -d /home/$AU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$ANB" ] && [ -x "$ANB/pm2" ] || { echo "The customer app's pm2 was not found. Nothing changed. Send me a screenshot of this."; exit 1; }
  APORT=$(getenv "$AENV" PORT); [ -n "$APORT" ] || APORT=3050
  [ "$(getenv "$AENV" OTP_PROVIDER)" = renflair ] || { echo "The app does not send SMS codes yet. Nothing changed. Run this first:  bash $ME app"; exit 1; }
  echo "== 1. The SMS key of the old app's own login"
  oldsmskey || { echo "FAILED  the old app's login page (otp-send.php) with its SMS key was not found on this server. Nothing changed. Send me a screenshot of this."; exit 1; }
  [[ "$SMSKEY" =~ ^[A-Za-z0-9_-]{6,200}$ ]] || { echo "FAILED  the key in $SMSKEYF does not look like a Renflair key. Nothing changed. Send me a screenshot of this."; exit 1; }
  echo "OK      found in $SMSKEYF (the key is not shown)"
  NOWK=$(getenv "$AENV" RENFLAIR_API_KEY); SAME=0; [ "$NOWK" = "$SMSKEY" ] && SAME=1
  if [ $SAME = 1 ]; then echo "OK      the app already sends its SMS with this key"
  else echo "OK      the app sends with another Renflair key now (an old page of the old app): it changes to this one"; fi

  echo "== 2. A test SMS with this key"
  TPH=""
  [ -t 0 ] && read -r -p "Your mobile number for the test SMS (10 digits; Enter = no test): " TPH </dev/tty
  TPH=$(printf '%s' "$TPH" | tr -cd '0-9'); TPH=${TPH: -10}
  if [[ "$TPH" =~ ^[6-9][0-9]{9}$ ]]; then
    TC=$(shuf -i 100000-999999 -n 1)
    # the key goes in a file read by curl, never on the command line
    ( umask 077; printf 'url = "https://sms.renflair.in/V1.php?API=%s&PHONE=%s&OTP=%s"\n' "$SMSKEY" "$TPH" "$TC" > "$T/sms.cfg" )
    ANS=$(curl -s -m 20 -K "$T/sms.cfg" 2>/dev/null | head -c 300); : > "$T/sms.cfg"
    if printf '%s' "$ANS" | grep -qi 'success'; then
      echo "OK      test SMS sent to ******${TPH: -4} with the code $TC. It should read: $TC is your verification code for bikesurgeon"
    else
      echo "FAILED  Renflair's answer to the test SMS: $(printf '%s' "$ANS" | sed "s/$SMSKEY/***/g" | tr -d '\r\n' | head -c 200)"
      echo "        Nothing changed: the app keeps its key. Check the SMS balance of the old app's Renflair account on renflair.in, then run this line again."
      exit 1
    fi
  else echo "SKIP    no test SMS"; fi

  if [ $SAME = 1 ]; then
    echo "All done: nothing to change. If the test SMS also says BIGDOP, Renflair changed the text of this account: ask Renflair (renflair.in) to show Bike Surgeon."
    exit 0
  fi
  echo "== 3. The app's key and a restart"
  setenv "$AENV" RENFLAIR_API_KEY "$SMSKEY"
  chown "$AU" "$AENV"; chmod 600 "$AENV"
  appup() { su - "$AU" -s /bin/bash -c "export PATH=$ANB:\$PATH; pm2 restart bs-app --update-env >/dev/null" || return 1
    local i; for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "http://127.0.0.1:$APORT/health/ready" >/dev/null 2>&1 && return 0; done; return 1; }
  if ! appup; then
    [ -n "$NOWK" ] && setenv "$AENV" RENFLAIR_API_KEY "$NOWK"; chown "$AU" "$AENV"; chmod 600 "$AENV"; appup
    unset SMSKEY NOWK
    echo "FAILED  the app did not come up with the new key: the old key is back. Send me a screenshot of:  su - $AU -c 'pm2 logs bs-app --lines 30 --nostream'"; exit 1
  fi
  unset SMSKEY NOWK
  echo "OK      the app is up: login codes and booking SMS now go with the old app's own SMS key (Bike Surgeon)"
  echo "All done."; exit 0
fi
if [ "$MODE" = partinfo ]; then
  # The part names import (update 21), once (again any time: what works is kept). Nothing secret is printed. Nothing in the
  # parts changes here: the owner applies the filled file in Settings > Part names import.
  # 1 a backup of the parts table (cms_products, mysqldump, gzip: /root/bs-products-backup-<date>.sql.gz); one made in the
  #   last 12 hours is kept instead of a second one. No backup is ever deleted.
  # 2 the part names login (bs_partinfo, at the same hosts as the panels' read login): it may read only a part's ID, name,
  #   brand, model and part number and change only its name, brand, model and part number: no stock, price, cost, rack, GST,
  #   barcode or description, and no other table. Its password is made here and kept only in the admin panel's .env.
  ADM=$(dirof 3040 "$PANEL")
  [ -n "$ADM" ] && [ -f "$ADM/server/partinfo.js" ] && [ -f "$ADM/.env" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  DBN=$(getenv "$ADM/.env" OLD_DB_BS); RU=$(getenv "$ADM/.env" OLD_DB_USER); DH=$(getenv "$ADM/.env" OLD_DB_HOST); DP=$(getenv "$ADM/.env" OLD_DB_PORT)
  MYSQL=$(getenv "$ADM/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$ADM/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [ -n "$DBN" ] && [ -n "$RU" ] || { echo "The admin panel is not on the database yet: run the update first ( bash $ME ). Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ && "$RU" =~ ^[A-Za-z0-9_.@-]+$ ]] || { echo "Unusual database name or login in the admin panel's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  rootdb
  VER=$(rsql -e 'SELECT VERSION();' </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$RU';" </dev/null 2>/dev/null)
  PLUG=$(rsql -e "SELECT plugin FROM mysql.user WHERE User = '$RU' LIMIT 1;" </dev/null 2>/dev/null)
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  PCOL=$(rsql -e "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '$DBN' AND TABLE_NAME = 'cms_products';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the panels' read login of the database ($RU) is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  for c in id name brand model serial_no stock gross_selling_price net_cost_price rack description bar_code; do
    grep -qx "$c" <<<"$PCOL" || { echo "FAILED  the parts table (cms_products) has no column $c. Nothing changed. Send me a screenshot of this."; exit 1; }; done

  echo "== 1. A backup of the parts table"
  okdump() { gzip -t "$1" 2>/dev/null && zcat "$1" | tail -c 400 | grep -q 'Dump completed'; }
  BKF=$(find /root -maxdepth 1 -name 'bs-products-backup-*.sql.gz' -mmin -720 -size +1k 2>/dev/null | sort | tail -1)
  if [ -n "$BKF" ] && okdump "$BKF"; then echo "OK      the backup of the last hours is kept: $BKF ($(du -h "$BKF" | cut -f1))"
  else
    MD=""; MB=$(dirname "$(command -v "$MYSQL" 2>/dev/null || echo /usr/bin/mysql)")
    for x in "$MB/mysqldump" "$MB/mariadb-dump" "$(command -v mysqldump || true)" "$(command -v mariadb-dump || true)"; do
      [ -n "$x" ] && [ -f "$x" ] && [ -x "$x" ] && { MD=$x; break; }; done
    [ -n "$MD" ] || { echo "FAILED  mysqldump is not on this server. Nothing changed."; exit 1; }
    GT=(); "$MD" --version 2>/dev/null | grep -qi mariadb || GT=(--set-gtid-purged=OFF)
    FREE=$(df -Pk /root | awk 'NR == 2 { print $4 }')
    [[ "$FREE" =~ ^[0-9]+$ ]] && [ "$FREE" -gt 1048576 ] || { echo "FAILED  less than 1 GB free on the disk: no backup could be made. Nothing changed."; exit 1; }
    BKF=/root/bs-products-backup-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M).sql.gz; [ ! -e "$BKF" ] || BKF=/root/bs-products-backup-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M)-$$.sql.gz
    rdump() { if [ -n "$RPW" ]; then MYSQL_PWD="$RPW" "$MD" "${RA[@]}" "$@"; else env -u MYSQL_PWD "$MD" "${RA[@]}" "$@"; fi; }
    if ( umask 077; set -o pipefail; rdump "${GT[@]}" --single-transaction --quick --no-tablespaces --default-character-set=utf8mb4 "$DBN" cms_products </dev/null 2>"$T/err" | gzip -6 > "$BKF" ) && okdump "$BKF"; then
      chmod 600 "$BKF"; echo "OK      backup of the parts table: $BKF ($(du -h "$BKF" | cut -f1))"
    else echo "FAILED  the backup did not work: $(grep -iv warning "$T/err" | grep -m1 . | head -c 200)"; [ ! -f "$BKF" ] || unlink "$BKF"; echo "        Nothing changed. Send me a screenshot of this."; exit 1; fi
  fi

  echo "== 2. The part names login"
  IU=bs_partinfo; IP=$(getenv "$ADM/.env" PI_DB_PASS); NEWP=1
  isql() { MYSQL_PWD="$IP" "$MYSQL" -h "$DH" -P "$DP" -u "$IU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  [ -n "$IP" ] && [ "$(getenv "$ADM/.env" PI_DB_USER)" = "$IU" ] && isql 'SELECT 1' >/dev/null && NEWP=0
  [ $NEWP = 1 ] && IP="$("$B/node" -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')Pn9-"
  [[ "$IP" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "FAILED  the new login's password could not be made. Nothing changed."; exit 1; }
  case "$VER" in *MariaDB*) IDW="IDENTIFIED BY";; *) case "$PLUG" in mysql_native_password|caching_sha2_password) IDW="IDENTIFIED WITH $PLUG BY";; *) IDW="IDENTIFIED BY";; esac;; esac
  ( umask 077; : > "$T/sql"; : > "$T/rv"; : > "$T/gr" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$IU'@'$h'"
    { echo "CREATE USER IF NOT EXISTS $A $IDW '$IP';"; [ $NEWP = 1 ] && echo "ALTER USER $A $IDW '$IP';"; } >> "$T/sql"
    echo "REVOKE ALL PRIVILEGES, GRANT OPTION FROM $A;" >> "$T/rv"   # only the rights below, whatever it had before
    { echo "GRANT SELECT (\`id\`, \`name\`, \`brand\`, \`model\`, \`serial_no\`) ON \`$DBN\`.\`cms_products\` TO $A;"
      echo "GRANT UPDATE (\`name\`, \`brand\`, \`model\`, \`serial_no\`) ON \`$DBN\`.\`cms_products\` TO $A;"; } >> "$T/gr"
  done <<<"$HOSTS"
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the part names login could not be made: $(head -c 200 "$T/err" | sed "s/$IP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"; rsql --force < "$T/rv" >/dev/null 2>&1 || true
  if ! rsql < "$T/gr" >/dev/null 2>"$T/err"; then
    echo "FAILED  the part names login could not get its rights: $(head -c 200 "$T/err")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  # the login as the panel uses it: it reads the parts and may change these four columns (nothing changes: WHERE 1 = 0, ROLLBACK) ...
  if ! isql 'SELECT COUNT(id) FROM cms_products; START TRANSACTION; UPDATE cms_products SET name = name, brand = brand, model = model, serial_no = serial_no WHERE 1 = 0 AND name <=> name; SELECT ROW_COUNT(); ROLLBACK;' >/dev/null; then
    echo "FAILED  the part names login does not work: $(head -c 200 "$T/err" | sed "s/$IP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  # ... and nothing more: the stock, prices, rack, GST, barcode, description, adding or deleting a part, any other table
  NO=('UPDATE cms_products SET stock = stock WHERE 1 = 0' 'UPDATE cms_products SET gross_selling_price = gross_selling_price WHERE 1 = 0'
    'UPDATE cms_products SET net_cost_price = net_cost_price WHERE 1 = 0' 'UPDATE cms_products SET rack = rack WHERE 1 = 0'
    'UPDATE cms_products SET description = description WHERE 1 = 0' 'UPDATE cms_products SET bar_code = bar_code WHERE 1 = 0'
    'SELECT net_cost_price FROM cms_products WHERE 1 = 0' 'DELETE FROM cms_products WHERE 1 = 0' 'INSERT INTO cms_products (name) SELECT name FROM cms_products WHERE 1 = 0')
  if grep -qx invoice <<<"$TBL"; then NO+=('UPDATE invoice SET id = id WHERE 1 = 0'); fi
  for s in "${NO[@]}"; do
    if isql "START TRANSACTION; $s; ROLLBACK;" >/dev/null; then WN2="it was allowed"
    elif ! grep -qi denied "$T/err"; then WN2=$(head -c 160 "$T/err" | sed "s/$IP/***/g"); else continue; fi
    echo "FAILED  the part names login must not do this, and it was not refused ($s): $WN2"
    echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; done
  if [ $NEWP = 1 ]; then echo "OK      part names login $IU made (it may change only a part's name, make, model and part number; its password is kept only in the admin panel's .env)"
  else echo "OK      part names login $IU works, with only the name, make, model and part number rights"; fi

  echo "== 3. Ready"
  VT=$(mktemp); chmod 600 "$VT"
  { grep -vE '^(PI_DB_USER|PI_DB_PASS|PI_BACKUP)=' "$ADM/.env" || true
    echo "PI_DB_USER=$IU"; echo "PI_DB_PASS=$IP"; echo "PI_BACKUP=\"$BKF ($(TZ=Asia/Kolkata date -r "$BKF" '+%d-%m-%Y %H:%M') IST)\""; } > "$VT" && cat "$VT" > "$ADM/.env"
  : > "$VT"; unlink "$VT"; unset IP RPW
  [ "$(stat -c %U "$ADM/.env")" = "$PU" ] && chmod 600 "$ADM/.env"
  OLDPID=$(pidof_port 3040); restart "$ADM" 3040 || echo "FAILED  restart of the admin panel"
  UP=0; for i in $(seq 1 40); do sleep 2; NEWPID=$(pidof_port 3040)
    [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3040/healthz | grep -q '"ok":true' && { UP=1; break; }; done
  if [ $UP = 1 ]; then
    echo "OK      Settings > Part names import says ready. No part changes until the owner presses Apply there (Undo puts them back)."
    echo "All done."; exit 0; fi
  echo "FAILED  the admin panel did not come back after its restart. Send me a screenshot of this."; exit 1
fi
if [ "$MODE" = stock ]; then
  # Purchase bills straight into the parts lists (update 34), once (again any time: what works is kept). Nothing secret is
  # printed. Nothing in the parts changes here: the Manager's Approve in Inventory 2.0 writes, one approval at a time.
  # 1 a backup of the parts table of the Bike Surgeon billing and of the Moto Lab billing (mysqldump, gzip:
  #   /root/bs-products-backup-<date>.sql.gz, /root/ml-products-backup-<date>.sql.gz); one of the last 12 hours is kept
  #   instead of a second one. No backup is ever deleted.
  # 2 the stock login (bs_stock, at the same hosts as the panels' read logins): it reads only the parts table and may add a
  #   part and change a part's stock, MRP, prices, discounts, GST, low-stock alert, rack and HSN: no other column or table,
  #   (on the Moto Lab table also name, description, brand, model, batch, serial number and bar code: its Edit product),
  #   and it can never delete. Its password is made here and kept only in Inventory 2.0's .env (STOCK_DB_USER, STOCK_DB_PASS).
  #   Only a parts table that can undo a half-done approval (InnoDB) is used; a Moto Lab problem leaves only the Moto Lab off.
  # 3 Inventory 2.0 restarts with it; the owner's switch (Settings > Purchase bills into the parts list) is on.
  INVD=$(dirof 3021 "$INV"); IU=bikesurgeon-inventory; IB=$(ls -d /home/$IU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$INVD" ] && [ -f "$INVD/server/stockwrite.js" ] && [ -f "$INVD/.env" ] && [ -n "$IB" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  IE=$INVD/.env
  DBN=$(getenv "$IE" OLD_DB_BS); MLN=$(getenv "$IE" OLD_DB_ML); RU=$(getenv "$IE" OLD_DB_USER); MU=$(getenv "$IE" OLD_ML_USER)
  DH=$(getenv "$IE" OLD_DB_HOST); DP=$(getenv "$IE" OLD_DB_PORT)
  MYSQL=$(getenv "$IE" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$IE" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [ -n "$DBN" ] && [ -n "$RU" ] || { echo "Inventory 2.0 does not read the billing yet: run the update first ( bash $ME ). Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ && "$RU" =~ ^[A-Za-z0-9_.@-]+$ && "$MLN" =~ ^[A-Za-z0-9_$-]*$ && "$MU" =~ ^[A-Za-z0-9_.@-]*$ ]] \
    || { echo "Unusual database name or login in Inventory 2.0's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  rootdb
  VER=$(rsql -e 'SELECT VERSION();' </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT DISTINCT Host FROM mysql.user WHERE User IN ('$RU'${MU:+, '$MU'});" </dev/null 2>/dev/null)
  PLUG=$(rsql -e "SELECT plugin FROM mysql.user WHERE User = '$RU' LIMIT 1;" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the panels' read login of the billing ($RU) is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  # a parts table that can take the approvals: its columns (PCOL), or why not (PWHY)
  ptab() { local d=$1 en; PCOL=""; PWHY=""
    en=$(rsql -e "SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$d' AND TABLE_NAME = 'cms_products';" </dev/null 2>/dev/null)
    PCOL=$(rsql -e "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '$d' AND TABLE_NAME = 'cms_products';" </dev/null 2>/dev/null)
    if [ -z "$en" ]; then PWHY="it has no parts table (cms_products)"
    elif ! grep -qx id <<<"$PCOL" || ! grep -qx stock <<<"$PCOL"; then PWHY="its parts table has no id or stock column"
    elif [ "${en,,}" != innodb ]; then PWHY="its parts table is $en, not InnoDB (a half-done approval could not be undone)"; fi; }
  ptab "$DBN"; PCB=$PCOL
  [ -z "$PWHY" ] || { echo "FAILED  the Bike Surgeon billing: $PWHY. Nothing changed. Send me a screenshot of this."; exit 1; }
  MLOK=0; PCM=""
  if [ -n "$MLN" ]; then ptab "$MLN"; PCM=$PCOL
    if [ -z "$PWHY" ]; then MLOK=1; else echo "WARN    the Moto Lab billing: $PWHY. Its purchase bills stay by hand; the Bike Surgeon part goes on."; fi; fi

  echo "== 1. A backup of the parts tables"
  okdump() { gzip -t "$1" 2>/dev/null && zcat "$1" | tail -c 400 | grep -q 'Dump completed'; }
  MD=""; MB=$(dirname "$(command -v "$MYSQL" 2>/dev/null || echo /usr/bin/mysql)")
  for x in "$MB/mysqldump" "$MB/mariadb-dump" "$(command -v mysqldump || true)" "$(command -v mariadb-dump || true)"; do
    [ -n "$x" ] && [ -f "$x" ] && [ -x "$x" ] && { MD=$x; break; }; done
  [ -n "$MD" ] || { echo "FAILED  mysqldump is not on this server. Nothing changed."; exit 1; }
  GT=(); "$MD" --version 2>/dev/null | grep -qi mariadb || GT=(--set-gtid-purged=OFF)
  rdump() { if [ -n "$RPW" ]; then MYSQL_PWD="$RPW" "$MD" "${RA[@]}" "$@"; else env -u MYSQL_PWD "$MD" "${RA[@]}" "$@"; fi; }
  # pbackup DB NAME WHAT: the parts table of DB in /root/NAME-<date>.sql.gz, or the one of the last 12 hours; sets BKF
  pbackup() { local db=$1 nm=$2 what=$3 FREE
    BKF=$(find /root -maxdepth 1 -name "$nm-*.sql.gz" -mmin -720 -size +1k 2>/dev/null | sort | tail -1)
    if [ -n "$BKF" ] && okdump "$BKF"; then echo "OK      the backup of the last hours is kept: $BKF ($(du -h "$BKF" | cut -f1))"; return 0; fi
    FREE=$(df -Pk /root | awk 'NR == 2 { print $4 }')
    [[ "$FREE" =~ ^[0-9]+$ ]] && [ "$FREE" -gt 1048576 ] || { echo "FAILED  less than 1 GB free on the disk: no backup of $what."; return 1; }
    BKF=/root/$nm-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M).sql.gz; [ ! -e "$BKF" ] || BKF=/root/$nm-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M)-$$.sql.gz
    if ( umask 077; set -o pipefail; rdump "${GT[@]}" --single-transaction --quick --no-tablespaces --default-character-set=utf8mb4 "$db" cms_products </dev/null 2>"$T/err" | gzip -6 > "$BKF" ) && okdump "$BKF"; then
      chmod 600 "$BKF"; echo "OK      backup of $what: $BKF ($(du -h "$BKF" | cut -f1))"; return 0; fi
    echo "FAILED  the backup of $what did not work: $(grep -iv warning "$T/err" | grep -m1 . | head -c 200)"; [ ! -f "$BKF" ] || unlink "$BKF"; return 1; }
  pbackup "$DBN" bs-products-backup "the Bike Surgeon parts table" || { echo "        Nothing changed. Send me a screenshot of this."; exit 1; }
  if [ $MLOK = 1 ] && ! pbackup "$MLN" ml-products-backup "the Moto Lab parts table"; then echo "WARN    the Moto Lab purchase bills stay by hand; the Bike Surgeon part goes on."; MLOK=0; fi

  echo "== 2. The stock login"
  SU=bs_stock; SP=$(getenv "$IE" STOCK_DB_PASS); NEWP=1
  ssql() { MYSQL_PWD="$SP" "$MYSQL" -h "$DH" -P "$DP" -u "$SU" "${PKA[@]}" --batch --raw --skip-column-names "$1" -e "$2" </dev/null 2>"$T/err"; }
  [ -n "$SP" ] && [ "$(getenv "$IE" STOCK_DB_USER)" = "$SU" ] && ssql "$DBN" 'SELECT 1' >/dev/null && NEWP=0
  [ $NEWP = 1 ] && SP="$("$B/node" -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')St9-"
  [[ "$SP" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "FAILED  the new login's password could not be made. Nothing changed."; exit 1; }
  case "$VER" in *MariaDB*) IDW="IDENTIFIED BY";; *) case "$PLUG" in mysql_native_password|caching_sha2_password) IDW="IDENTIFIED WITH $PLUG BY";; *) IDW="IDENTIFIED BY";; esac;; esac
  # the columns an approval changes, of those the table has
  UC="stock gross_selling_price net_cost_price purchase_price tax_rate gst_included discount_to_user discount_to_mechanic discount_to_wholeseller stock_alert_on rack hsn"
  # The Moto Lab's Edit product (Sam 8 Dec 11:14 PM IST): on the Moto Lab parts table only, also a part's name, description,
  # brand, model, batch, serial number and bar code (the Bike Surgeon table keeps refusing them)
  UCM="$UC name description brand model batch_no serial_no bar_code"
  ulist() { local c l=""; for c in ${2:-$UC}; do if grep -qx "$c" <<<"$1"; then l="$l${l:+, }\`$c\`"; fi; done; echo "$l"; }
  ( umask 077; : > "$T/sql"; : > "$T/rv"; : > "$T/gr" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$SU'@'$h'"
    { echo "CREATE USER IF NOT EXISTS $A $IDW '$SP';"; [ $NEWP = 1 ] && echo "ALTER USER $A $IDW '$SP';"; } >> "$T/sql"
    echo "REVOKE ALL PRIVILEGES, GRANT OPTION FROM $A;" >> "$T/rv"   # only the rights below, whatever it had before
    { echo "GRANT SELECT, INSERT ON \`$DBN\`.\`cms_products\` TO $A;"; echo "GRANT UPDATE ($(ulist "$PCB")) ON \`$DBN\`.\`cms_products\` TO $A;"
      if [ $MLOK = 1 ]; then echo "GRANT SELECT, INSERT ON \`$MLN\`.\`cms_products\` TO $A;"; echo "GRANT UPDATE ($(ulist "$PCM" "$UCM")) ON \`$MLN\`.\`cms_products\` TO $A;"; fi; } >> "$T/gr"
  done <<<"$HOSTS"
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the stock login could not be made: $(head -c 200 "$T/err" | sed "s/$SP/***/g")"; echo "        Nothing changed in Inventory 2.0. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"; rsql --force < "$T/rv" >/dev/null 2>&1 || true
  if ! rsql < "$T/gr" >/dev/null 2>"$T/err"; then
    echo "FAILED  the stock login could not get its rights: $(head -c 200 "$T/err")"; echo "        Nothing changed in Inventory 2.0. Send me a screenshot of this."; exit 1; fi
  # the login as Inventory 2.0 uses it: it reads the parts, adds one and changes these columns (nothing changes: WHERE 1 = 0,
  # HAVING 1 = 0, then ROLLBACK) ...
  stest() { local u; u=$(ulist "$2" "$3" | sed 's/`\([a-z_]*\)`/`\1` = `\1`/g')
    ssql "$1" "SELECT COUNT(id) FROM cms_products; START TRANSACTION; UPDATE cms_products SET $u WHERE 1 = 0; INSERT INTO cms_products (id) SELECT MIN(id) FROM cms_products HAVING 1 = 0; ROLLBACK;" >/dev/null; }
  if ! stest "$DBN" "$PCB"; then
    echo "FAILED  the stock login does not work: $(head -c 200 "$T/err" | sed "s/$SP/***/g")"; echo "        Nothing changed in Inventory 2.0. Send me a screenshot of this."; exit 1; fi
  if [ $MLOK = 1 ] && ! stest "$MLN" "$PCM" "$UCM"; then
    echo "WARN    the stock login does not work on the Moto Lab billing: $(head -c 160 "$T/err" | sed "s/$SP/***/g"). Its purchase bills stay by hand."; MLOK=0; fi
  # ... and nothing more: a part's name or part number, deleting a part, any other table
  NO=('DELETE FROM cms_products WHERE 1 = 0')
  for c in name description serial_no bar_code; do grep -qx "$c" <<<"$PCB" && NO+=("UPDATE cms_products SET \`$c\` = \`$c\` WHERE 1 = 0"); done
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  if grep -qx invoice <<<"$TBL"; then NO+=('SELECT COUNT(*) FROM invoice WHERE 1 = 0' 'UPDATE invoice SET id = id WHERE 1 = 0'); fi
  for s in "${NO[@]}"; do
    if ssql "$DBN" "START TRANSACTION; $s; ROLLBACK;" >/dev/null; then WN2="it was allowed"
    elif ! grep -qi denied "$T/err"; then WN2=$(head -c 160 "$T/err" | sed "s/$SP/***/g"); else continue; fi
    echo "FAILED  the stock login must not do this, and it was not refused ($s): $WN2"
    echo "        Nothing changed in Inventory 2.0. Send me a screenshot of this."; exit 1; done
  if [ $NEWP = 1 ]; then echo "OK      stock login $SU made (only the parts table: add a part, its stock, prices, GST, alert, rack, HSN; its password is kept only in Inventory 2.0's .env)"
  else echo "OK      stock login $SU works, with only its parts table rights"; fi

  echo "== 3. Inventory 2.0 writes the approved purchase bills"
  ST=BS; [ $MLOK = 1 ] && ST=BS,ML
  VT=$(mktemp); chmod 600 "$VT"
  { grep -vE '^(STOCK_DB_USER|STOCK_DB_PASS|STOCK_STORES)=' "$IE" || true
    echo "STOCK_DB_USER=$SU"; echo "STOCK_DB_PASS=$SP"; echo "STOCK_STORES=$ST"; } > "$VT" && cat "$VT" > "$IE"
  : > "$VT"; unlink "$VT"; unset SP RPW
  [ "$(stat -c %U "$IE")" = "$IU" ] && chmod 600 "$IE"
  OLDPID=$(pidof_port 3021)
  n=$(su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && npx pm2 jlist 2>/dev/null" | "$B/node" "$CODE/front-door/tools/pm2-name.js" "$INVD" "${OLDPID:-0}")
  su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && npx pm2 restart '${n:-inventory}' >/dev/null" || echo "FAILED  restart of Inventory 2.0"
  UP=0; for i in $(seq 1 40); do sleep 2; NEWPID=$(pidof_port 3021)
    [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3021/healthz | grep -q '"ok":true' && { UP=1; break; }; done
  if [ $UP = 1 ]; then
    if [ $MLOK = 1 ]; then echo "OK      the Manager's Approve puts a purchase bill's stock, prices, GST and alert into the Bike Surgeon and Moto Lab parts lists"
      echo "OK      The Moto Lab's Edit product (Inventory > Parts list, double-click a part) can change every box of a Moto Lab part"
    else echo "OK      the Manager's Approve puts a purchase bill's stock, prices, GST and alert into the Bike Surgeon parts list (the Moto Lab ones stay by hand)"; fi
    echo "        New parts are added. Every change is on the bill (who, when, old and new). The owner can switch it off in Settings."
    echo "All done."; exit 0; fi
  echo "FAILED  Inventory 2.0 did not come back after its restart. Send me a screenshot of this."; exit 1
fi
if [ "$MODE" = aikey ]; then
  # The AI bill reader of Upload vendor bill (Inventory 2.0, Sam 3 Dec 9:32 PM): is its key there, and does it answer? One
  # small test call (the same request as a bill, with a line of text and no picture). Then a new key can be pasted (nothing
  # shows on the screen; Enter keeps the one there): it goes only into Inventory 2.0's .env (ANTHROPIC_API_KEY), Inventory
  # restarts and the test runs again. The key is never printed.
  echo "== AI bill reader (Inventory 2.0 > Upload vendor bill)"
  INVD=$(dirof 3021 "$INV"); IU=bikesurgeon-inventory; IB=$(ls -d /home/$IU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$INVD" ] && [ -f "$INVD/.env" ] && [ -n "$IB" ] && grep -q 'async function ping' "$INVD/server/reader.js" 2>/dev/null \
    || { echo "Run the update first:  bash $ME   then this line again. Nothing changed."; exit 1; }
  IE=$INVD/.env
  aitest() { su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && node --env-file=.env -e 'require(\"./server/reader\").ping().then(x => console.log((x.ok ? \"OK      \" : \"FAILED  \") + \"the AI reader \" + x.msg))'" 2>&1 | tail -1; }
  if grep -q '^ANTHROPIC_API_KEY=.' "$IE"; then echo "Key: there (not shown). Testing it..."; aitest; else echo "Key: not there yet."; fi
  printf 'Paste a new key and press Enter (nothing shows on the screen), or just press Enter to keep it as it is: '
  read -rs NK; echo
  NK=$(printf '%s' "$NK" | tr -d '[:space:]')
  [ -n "$NK" ] || { echo "Nothing changed."; exit 0; }
  case "$NK" in sk-ant-*) ;; *) unset NK; echo "That does not look like a key (a key starts with sk-ant-). Nothing changed."; exit 1;; esac
  case "$NK" in *[!A-Za-z0-9_-]*) unset NK; echo "The key has a sign a key never has. Copy it again. Nothing changed."; exit 1;; esac
  VT=$(mktemp); chmod 600 "$VT"
  { grep -v '^ANTHROPIC_API_KEY=' "$IE" || true; echo "ANTHROPIC_API_KEY=$NK"; } > "$VT" && cat "$VT" > "$IE"
  : > "$VT"; unlink "$VT"; unset NK
  [ "$(stat -c %U "$IE")" = "$IU" ] && chmod 600 "$IE"
  OLDPID=$(pidof_port 3021)
  n=$(su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && npx pm2 jlist 2>/dev/null" | "$B/node" "$CODE/front-door/tools/pm2-name.js" "$INVD" "${OLDPID:-0}")
  su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && npx pm2 restart '${n:-inventory}' >/dev/null" || echo "FAILED  restart of Inventory 2.0"
  UP=0; for i in $(seq 1 40); do sleep 2; NEWPID=$(pidof_port 3021)
    [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3021/healthz | grep -q '"ok":true' && { UP=1; break; }; done
  [ $UP = 1 ] || { echo "FAILED  Inventory 2.0 did not come back after its restart. Send me a screenshot of this."; exit 1; }
  echo "Key saved (only in Inventory 2.0). Testing the new key..."; aitest
  echo "All done."; exit 0
fi
if [ "$MODE" = photos ]; then
  # Sam 14 Dec 2:04 PM IST: a photo for every part without one, from the internet, fast (server/webphoto.js of Inventory 2.0).
  # Its Brave Search key goes only into Inventory 2.0's .env (BRAVE_KEY; never printed). The search runs in the background as
  # the inventory's own user (log: webphoto.log next to its database); this word again shows how far it is, and starts it
  # again where it stopped (a part number is never searched twice).
  echo "== Internet photos for parts without a photo (Inventory 2.0)"
  INVD=$(dirof 3021 "$INV"); IU=bikesurgeon-inventory; IB=$(ls -d /home/$IU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$INVD" ] && [ -f "$INVD/.env" ] && [ -n "$IB" ] && [ -f "$INVD/server/webphoto.js" ] \
    || { echo "Run the update first:  bash $ME   then this line again. Nothing changed."; exit 1; }
  IE=$INVD/.env
  IDB=$(getenv "$IE" DB_FILE); case "$IDB" in "") IDB=$INVD/data/inventory.db;; /*) ;; *) IDB=$INVD/$IDB;; esac
  WLOG=$(dirname "$IDB")/webphoto.log
  wst() { su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && node --env-file=.env --disable-warning=ExperimentalWarning server/webphoto.js status" 2>/dev/null | tail -1; }
  wnum() { printf '%s' "$1" | "$IB/node" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s),r=j.run||{};console.log([j.searched,j.got,j.none,j.left,j.toCheck,j.right,r.on?r.pid||0:0,(r.why||"").replace(/\s+/g,"_")||"-"].join(" "))}catch{console.log("0 0 0 0 0 0 0 -")}})'; }
  read -r WS WG WN WL WC WR WP WY <<<"$(wnum "$(wst)")"
  RUN=0; [ "$WP" != 0 ] && kill -0 "$WP" 2>/dev/null && RUN=1
  echo "So far: $WS part numbers searched, $WG with a photo, $WN nothing found, $WL still to search."
  echo "        $WC photos waiting for staff to check (Inventory > Internet photos), $WR checked right."
  [ "$WY" != - ] && echo "        It stopped last time because: ${WY//_/ }"
  if [ $RUN = 1 ]; then echo "OK      it is running now (log: $WLOG). Run this line again later to see how far it is."; exit 0; fi
  if [ "$WS" != 0 ] && [ "$WL" = 0 ]; then   # every part searched: the list + every photo in one zip to download
    su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && node --env-file=.env --disable-warning=ExperimentalWarning server/webphoto.js export" >/dev/null 2>&1
    PD=$(dirname "$IDB")/part-photos; ZF=/home/$IU/part-photos-$(date +%d%b).zip
    if [ -f "$PD/photos-list.csv" ]; then
      rm -f "$ZF"; if command -v zip >/dev/null; then (cd "$PD" && zip -qr -0 "$ZF" .); else ZF=${ZF%.zip}.tar; tar -C "$PD" -cf "$ZF" .; fi
      chown "$IU:" "$ZF" 2>/dev/null
      echo "OK      all parts searched. Photos + list (photos-list.csv: Brand, Part Number, Part Name, Photo 1-3) in one file:"
      echo "        $ZF  ($(du -h "$ZF" | cut -f1)). Download it: CloudPanel > the inventory site > File Manager, top folder."
      exit 0
    fi
  fi
  # Sam 14 Dec 3:13 PM IST "free": no key = Bing Images read for free, slowly (12-15 hours for every part). A paid Brave key
  # (BRAVE_KEY in Inventory 2.0's .env) is used only if one was put there; it is tested first.
  if grep -q '^BRAVE_KEY=.' "$IE"; then
    T1=$(su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && node --env-file=.env -e 'fetch(\"https://api.search.brave.com/res/v1/images/search?q=hero+clutch+cable&count=1\",{headers:{Accept:\"application/json\",\"X-Subscription-Token\":process.env.BRAVE_KEY}}).then(r=>console.log(r.status)).catch(e=>console.log(\"net \"+e.message))'" 2>&1 | tail -1)
    [ "$T1" = 200 ] || { echo "FAILED  the Brave key in Inventory 2.0's .env does not work ($T1). Remove its BRAVE_KEY line to use the free search. Nothing started."; exit 1; }
    echo "OK      paid Brave search (its key works)"; HRS="2-3 hours"
  else echo "OK      free search (Bing Images, no key, no cost), about 2.5 seconds a part"; HRS="12-15 hours: leave it running overnight"; fi
  su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && nohup node --env-file=.env --disable-warning=ExperimentalWarning server/webphoto.js run >> '$WLOG' 2>&1 < /dev/null &" \
    || { echo "FAILED  could not start it. Send me a screenshot of this."; exit 1; }
  sleep 8; read -r WS WG WN WL WC WR WP WY <<<"$(wnum "$(wst)")"
  if [ "$WP" != 0 ] && kill -0 "$WP" 2>/dev/null; then
    echo "OK      started: $WL part numbers to search (in-stock parts first), $HRS. Leave it; it runs by itself."
    echo "        Photos show in Inventory > Internet photos as they come. Run this line again any time to see how far it is."
  else echo "        Last lines of its log:"; tail -3 "$WLOG" | cut -c1-200; echo "        If it says done, every part is searched. Else send me a screenshot of this."; fi
  exit 0
fi
if [ "$MODE" = mailbox ]; then
  # The panel's mailbox (Sam 4 Dec, the workflow: Return orders that wait 24 hours for the manager, again every day, and the
  # day close go to the directors' emails of Settings > Workflow). Asks the mail server, its port, the address and its
  # password (typed hidden, never shown; Enter keeps what is there). They go only into the admin panel's .env (MAIL_HOST,
  # MAIL_PORT, MAIL_USER, MAIL_PASS_B64: the password in base64, so any sign in it stays as typed; MAIL_FROM), the panel
  # restarts, and a test mail can go to an address you type. Again any time.
  echo "== The panel's mailbox (the directors' emails)"
  ADM=$(dirof 3040 "$PANEL")
  [ -n "$ADM" ] && [ -f "$ADM/.env" ] && [ -f "$ADM/server/mail.js" ] && grep -q MAIL_PASS_B64 "$ADM/server/mail.js" \
    || { echo "Run the update first:  bash $ME   then this line again. Nothing changed."; exit 1; }
  [ -t 0 ] || { echo "Type this line in the terminal yourself (it asks a few questions). Nothing changed."; exit 1; }
  AE=$ADM/.env
  OH=$(getenv "$AE" MAIL_HOST); OP=$(getenv "$AE" MAIL_PORT); OU=$(getenv "$AE" MAIL_USER)
  if [ -n "$OH" ] && [ -n "$OU" ] && grep -qE '^MAIL_PASS(_B64)?=.' "$AE"; then echo "Now: $OU on $OH, port ${OP:-587} (the password is there, not shown)"
  else echo "Now: no mailbox yet."; fi
  read -r -p "Mail server (like smtp.hostinger.com or smtp.gmail.com; Enter keeps ${OH:-none}): " MH </dev/tty
  MH=$(printf '%s' "$MH" | tr -d '[:space:]'); [ -n "$MH" ] || MH=$OH
  [[ "$MH" =~ ^[A-Za-z0-9.-]{3,190}$ && "$MH" == *.* ]] || { echo "That is not a mail server name. Nothing changed."; exit 1; }
  read -r -p "Port: 465 or 587 (Enter keeps ${OP:-465}): " MP </dev/tty
  MP=$(printf '%s' "$MP" | tr -cd '0-9'); [ -n "$MP" ] || MP=${OP:-465}
  case "$MP" in 465|587|2525|25) ;; *) echo "The port is 465 or 587. Nothing changed."; exit 1;; esac
  read -r -p "The mailbox's address (it sends the mails; Enter keeps ${OU:-none}): " MU </dev/tty
  MU=$(printf '%s' "$MU" | tr -d '[:space:]'); [ -n "$MU" ] || MU=$OU
  [[ "$MU" =~ ^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$ ]] || { echo "That is not an email address. Nothing changed."; exit 1; }
  printf "The mailbox's password (nothing shows on the screen; Enter keeps the one there): "
  read -rs MPW </dev/tty; echo
  if [ -z "$MPW" ]; then
    grep -qE '^MAIL_PASS(_B64)?=.' "$AE" || { echo "No password yet: type it. Nothing changed."; exit 1; }
    MPB=$(getenv "$AE" MAIL_PASS_B64); [ -n "$MPB" ] || MPB=$(getenv "$AE" MAIL_PASS | tr -d '\n' | base64 -w0)
  else MPB=$(printf '%s' "$MPW" | base64 -w0); fi
  unset MPW
  [[ "$MPB" =~ ^[A-Za-z0-9+/=]{4,700}$ ]] || { unset MPB; echo "The password could not be kept. Nothing changed."; exit 1; }
  VT=$(mktemp); chmod 600 "$VT"
  { grep -vE '^(MAIL_HOST|MAIL_PORT|MAIL_USER|MAIL_PASS|MAIL_PASS_B64|MAIL_FROM)=' "$AE" || true
    echo "MAIL_HOST=$MH"; echo "MAIL_PORT=$MP"; echo "MAIL_USER=$MU"; echo "MAIL_PASS_B64=$MPB"; echo "MAIL_FROM=$MU"; } > "$VT" && cat "$VT" > "$AE"
  : > "$VT"; unlink "$VT"; unset MPB
  [ "$(stat -c %U "$AE")" = "$PU" ] && chmod 600 "$AE"
  OLDPID=$(pidof_port 3040); restart "$ADM" 3040 || echo "FAILED  restart of the admin panel"
  UP=0; for i in $(seq 1 40); do sleep 2; NEWPID=$(pidof_port 3040)
    [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3040/healthz | grep -q '"ok":true' && { UP=1; break; }; done
  [ $UP = 1 ] || { echo "FAILED  the admin panel did not come back after its restart. Send me a screenshot of this."; exit 1; }
  echo "OK      mailbox saved (only in the admin panel's .env): $MU on $MH, port $MP"
  read -r -p "An address for a test mail now (Enter to skip): " TM </dev/tty
  TM=$(printf '%s' "$TM" | tr -d '[:space:]')
  if [ -n "$TM" ]; then
    if [[ "$TM" =~ ^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$ ]]; then
      R=$(su - "$PU" -c "$NODE; cd $ADM && node --env-file=.env -e 'require(\"./server/mail\").send([\"$TM\"], \"Bike Surgeon ERP: test mail\", \"<p>The panel mailbox works. Return orders that wait 24 hours for the manager, and the day close, come to the directors like this.</p>\").then(e => console.log(e ? \"FAILED  \" + e : \"OK\"))'" 2>&1 | tail -1)
      if [ "$R" = OK ]; then echo "OK      a test mail went to $TM: it comes in a minute (look in Spam too)"
      else echo "${R:-FAILED  no answer}"; echo "        Check the server, port, address and password, then run this line again."; fi
    else echo "That is not an email address: no test mail."; fi
  fi
  echo "The directors' emails are set in the admin panel: Settings > Workflow."
  echo "All done."; exit 0
fi
if [ "$MODE" = order ]; then
  # Order on the Parts requests page (Sam 1 Dec, Saniya): the bill login (bs_billing, made by  bash $ME billing) may also add
  # rows to the billing's Daily Order Sheet (daily_order_sheet: adding only, never changing or deleting a row), the way the
  # billing's own + Add does. Nothing secret is printed.
  echo "== Order: a requested part onto the billing's Daily Order Sheet"
  ADM=$(dirof 3040 "$PANEL")
  [ -n "$ADM" ] && [ -f "$ADM/server/billwrite.js" ] && [ -f "$ADM/.env" ] && grep -q orderPart "$ADM/server/billwrite.js" \
    || { echo "Run the update first:  bash $ME   then this line again. Nothing changed."; exit 1; }
  DBN=$(getenv "$ADM/.env" OLD_DB_BS); WU=$(getenv "$ADM/.env" BILL_DB_USER); WP=$(getenv "$ADM/.env" BILL_DB_PASS)
  DH=$(getenv "$ADM/.env" OLD_DB_HOST); DP=$(getenv "$ADM/.env" OLD_DB_PORT)
  MYSQL=$(getenv "$ADM/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$ADM/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [ -n "$DBN" ] && [ -n "$WU" ] && [ -n "$WP" ] || { echo "The bill login is not made yet: type  bash $ME billing  first. Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ && "$WU" =~ ^[A-Za-z0-9_.@-]+$ && "$WP" =~ ^[A-Za-z0-9_-]+$ ]] \
    || { echo "Unusual database name or bill login in the admin panel's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  rootdb
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$WU';" </dev/null 2>/dev/null)
  DOS=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN' AND TABLE_NAME = 'daily_order_sheet';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the bill login ($WU) is not in the database: type  bash $ME billing  first. Nothing changed."; exit 1; }
  [ "$DOS" = daily_order_sheet ] || { echo "FAILED  the billing has no Daily Order Sheet yet: open Daily Order Sheet in the billing once, then this line again. Nothing changed."; exit 1; }
  ( umask 077; : > "$T/sql" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; echo "GRANT INSERT ON \`$DBN\`.\`daily_order_sheet\` TO '$WU'@'$h';"; done <<<"$HOSTS" >> "$T/sql"
  if [ ! -s "$T/sql" ] || ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the bill login could not be allowed the Daily Order Sheet: $(head -c 200 "$T/err")"; echo "        Nothing changed. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"
  wsql() { MYSQL_PWD="$WP" "$MYSQL" -h "$DH" -P "$DP" -u "$WU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  # the login as the panel uses it: an insert of no rows, then ROLLBACK (nothing is added)
  if ! wsql 'START TRANSACTION; INSERT INTO daily_order_sheet SELECT * FROM daily_order_sheet WHERE 1 = 0; ROLLBACK;' >/dev/null; then
    echo "FAILED  the bill login still cannot add to the Daily Order Sheet: $(head -c 200 "$T/err" | sed "s/$WP/***/g")"; unset WP
    echo "        Send me a screenshot of this."; exit 1; fi
  for x in 'UPDATE daily_order_sheet SET status = status WHERE 1 = 0' 'DELETE FROM daily_order_sheet WHERE 1 = 0'; do
    if wsql "START TRANSACTION; $x; ROLLBACK;" >/dev/null; then echo "WARN    the bill login may also change the Daily Order Sheet ($x). Send me a screenshot of this."; fi; done
  unset WP
  echo "OK      Order works: Parts requests > Order puts the part on today's Daily Order Sheet of the billing, under its brand"
  exit 0
fi
if [ "$MODE" = billing ]; then
  # Bills in the ERP (update 16, 17), once (again any time: what works is kept). Nothing secret is printed. The switches stay
  # OFF: only the owner turns them on, in Settings > Bills in the ERP and in the Moto Lab panel's New bill > Bill settings.
  # 1 a backup of the whole billing database (mysqldump, gzip: /root/bs-billing-backup-<date>.sql.gz) before the ERP makes its
  #   first bill; one made in the last 12 hours is kept instead of a second one. No backup is ever deleted.
  # 2 the bill login of the billing (bs_billing, at the same hosts as the panels' read login): it reads like the read login and
  #   may only add or change bills and their items, a part's stock count, customers and mechanics, add a job card's service bill
  #   and its payment, set a job card's status, mark and clear the parts requests, keep the parts-request staff lists and push a
  #   tray: no other table or column (no staff, no job card details), and it can never delete a bill or a job card. Its password
  #   is made here and kept only in the admin panel's .env.
  # 3 the WhatsApp bill the billing's way: its bill picture maker and its bills folder (an ACL entry on that folder only; the
  #   folders above it only let the panel pass through), with the SmartPing key that  bash /root/bs-erp-update.sh jobcard  put
  #   in the Service floor's .env
  # 4 the Moto Lab bills (update 17): a backup of the Moto Lab billing database (/root/ml-billing-backup-<date>.sql.gz) and its
  #   own bill login (ml_billing): it reads the bills, their items and labour, the products and customers and only the names
  #   of the Moto Lab staff (never a password), and may only add or change Moto Lab bills, their items and labour, a product's
  #   stock count and customers; it can never delete a bill. Its password is kept only in the Moto Lab panel's .env. A Moto
  #   Lab problem is told and leaves the Moto Lab bills off; the Bike Surgeon part still goes on.
  command -v setfacl >/dev/null || { echo "setfacl is not on this server. Type this once, then this line again:  apt install -y acl   Nothing changed."; exit 1; }
  ADM=$(dirof 3040 "$PANEL")
  [ -n "$ADM" ] && [ -f "$ADM/server/billwrite.js" ] && [ -f "$ADM/.env" ] || { echo "Run the update first:  bash $ME   Nothing changed."; exit 1; }
  DBN=$(getenv "$ADM/.env" OLD_DB_BS); RU=$(getenv "$ADM/.env" OLD_DB_USER); DH=$(getenv "$ADM/.env" OLD_DB_HOST); DP=$(getenv "$ADM/.env" OLD_DB_PORT)
  MYSQL=$(getenv "$ADM/.env" MYSQL_BIN); [ -n "$MYSQL" ] || MYSQL=mysql; [ -n "$DH" ] || DH=127.0.0.1; [ -n "$DP" ] || DP=3306
  PKA=(); [ "$(getenv "$ADM/.env" OLD_DB_PUBKEY)" = 0 ] || PKA=(--get-server-public-key)
  [ -n "$DBN" ] && [ -n "$RU" ] || { echo "The admin panel is not on the billing yet: run the update first ( bash $ME ). Nothing changed."; exit 1; }
  [[ "$DBN" =~ ^[A-Za-z0-9_$-]+$ && "$RU" =~ ^[A-Za-z0-9_.@-]+$ ]] || { echo "Unusual database name or login in the admin panel's .env. Nothing changed. Send me a screenshot of this."; exit 1; }
  rootdb
  VER=$(rsql -e 'SELECT VERSION();' </dev/null 2>/dev/null)
  HOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$RU';" </dev/null 2>/dev/null)
  PLUG=$(rsql -e "SELECT plugin FROM mysql.user WHERE User = '$RU' LIMIT 1;" </dev/null 2>/dev/null)
  TBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$DBN';" </dev/null 2>/dev/null)
  [ -n "$HOSTS" ] || { echo "FAILED  the panels' read login of the billing ($RU) is not in the database. Nothing changed. Send me a screenshot of this."; exit 1; }
  for t in invoice invoice_items cms_products user system_users; do
    grep -qx "$t" <<<"$TBL" || { echo "FAILED  the database has no table $t. Nothing changed. Send me a screenshot of this."; exit 1; }; done

  echo "== 1. A backup of the billing database"
  okdump() { gzip -t "$1" 2>/dev/null && zcat "$1" | tail -c 400 | grep -q 'Dump completed'; }
  # dbbackup DB NAME WHAT: a backup of the database DB in /root/NAME-<date>.sql.gz, or the one of the last 12 hours; sets BKF
  dbbackup() { local db=$1 nm=$2 what=$3 x MD MB GT SZ FREE
    BKF=$(find /root -maxdepth 1 -name "$nm-*.sql.gz" -mmin -720 -size +1k 2>/dev/null | sort | tail -1)
    if [ -n "$BKF" ] && okdump "$BKF"; then echo "OK      the backup of the last hours is kept: $BKF ($(du -h "$BKF" | cut -f1))"; return 0; fi
    MD=""; MB=$(dirname "$(command -v "$MYSQL" 2>/dev/null || echo /usr/bin/mysql)")
    for x in "$MB/mysqldump" "$MB/mariadb-dump" "$(command -v mysqldump || true)" "$(command -v mariadb-dump || true)"; do
      [ -n "$x" ] && [ -f "$x" ] && [ -x "$x" ] && { MD=$x; break; }; done
    [ -n "$MD" ] || { echo "FAILED  mysqldump is not on this server."; return 1; }
    GT=(); "$MD" --version 2>/dev/null | grep -qi mariadb || GT=(--set-gtid-purged=OFF)
    SZ=$(rsql -e "SELECT COALESCE(SUM(DATA_LENGTH + INDEX_LENGTH), 0) DIV 1024 FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$db';" </dev/null 2>/dev/null)
    FREE=$(df -Pk /root | awk 'NR == 2 { print $4 }')
    [[ "$SZ" =~ ^[0-9]+$ && "$FREE" =~ ^[0-9]+$ ]] || { echo "FAILED  the size of $what or the free disk could not be read."; return 1; }
    [ "$FREE" -gt $((SZ + 2097152)) ] || { echo "FAILED  not enough free disk for a backup ($what $((SZ / 1024)) MB, free $((FREE / 1024)) MB; 2 GB stays free)."; return 1; }
    BKF=/root/$nm-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M).sql.gz; [ ! -e "$BKF" ] || BKF=/root/$nm-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M)-$$.sql.gz
    rdump() { if [ -n "$RPW" ]; then MYSQL_PWD="$RPW" "$MD" "${RA[@]}" "$@"; else env -u MYSQL_PWD "$MD" "${RA[@]}" "$@"; fi; }
    echo "        (a big database takes a few minutes)"
    if ( umask 077; set -o pipefail; rdump "${GT[@]}" --single-transaction --quick --routines --triggers --no-tablespaces --default-character-set=utf8mb4 "$db" </dev/null 2>"$T/err" | gzip -6 > "$BKF" ) && okdump "$BKF"; then
      chmod 600 "$BKF"; echo "OK      backup of $what: $BKF ($(du -h "$BKF" | cut -f1))"; return 0; fi
    echo "FAILED  the backup did not work: $(grep -iv warning "$T/err" | grep -m1 . | head -c 200)"; [ ! -f "$BKF" ] || unlink "$BKF"; return 1; }
  dbbackup "$DBN" bs-billing-backup "the whole billing database" || { echo "        Nothing changed. Send me a screenshot of this."; exit 1; }
  BK=$BKF

  echo "== 2. The bill login of the billing"
  WU=bs_billing; WP=$(getenv "$ADM/.env" BILL_DB_PASS); NEWP=1
  wsql() { MYSQL_PWD="$WP" "$MYSQL" -h "$DH" -P "$DP" -u "$WU" "${PKA[@]}" --batch --raw --skip-column-names "$DBN" -e "$1" </dev/null 2>"$T/err"; }
  [ -n "$WP" ] && [ "$(getenv "$ADM/.env" BILL_DB_USER)" = "$WU" ] && wsql 'SELECT 1' >/dev/null && NEWP=0
  [ $NEWP = 1 ] && WP="$("$B/node" -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')Bl9-"
  [[ "$WP" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { echo "FAILED  the new login's password could not be made. Nothing changed."; exit 1; }
  case "$VER" in *MariaDB*) IDW="IDENTIFIED BY";; *) case "$PLUG" in mysql_native_password|caching_sha2_password) IDW="IDENTIFIED WITH $PLUG BY";; *) IDW="IDENTIFIED BY";; esac;; esac
  # update 17 (the service bill and the parts requests): only the tables and columns this billing has
  COLS=$(rsql -e "SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '$DBN' AND TABLE_NAME IN ('job_card', 'service_parts_request', 'service_parts_request_items');" </dev/null 2>/dev/null)
  has() { grep -qx "$1" <<<"$TBL"; }
  ucol() { local t=$1 c l=""; shift; for c in "$@"; do if grep -qx "$t.$c" <<<"$COLS"; then l="$l${l:+, }\`$c\`"; fi; done
    if [ -n "$l" ]; then echo "GRANT UPDATE ($l) ON \`$DBN\`.\`$t\` TO $A;"; fi; }
  ( umask 077; : > "$T/sql" )
  while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$WU'@'$h'"
    { echo "CREATE USER IF NOT EXISTS $A $IDW '$WP';"; [ $NEWP = 1 ] && echo "ALTER USER $A $IDW '$WP';"
      echo "GRANT SELECT ON \`$DBN\`.* TO $A;"
      echo "GRANT INSERT, UPDATE ON \`$DBN\`.\`invoice\` TO $A;"
      echo "GRANT INSERT, UPDATE, DELETE ON \`$DBN\`.\`invoice_items\` TO $A;"
      echo "GRANT UPDATE (\`stock\`) ON \`$DBN\`.\`cms_products\` TO $A;"
      echo "GRANT INSERT, UPDATE ON \`$DBN\`.\`user\` TO $A;"
      if has mechanic_profiles; then echo "GRANT INSERT, UPDATE ON \`$DBN\`.\`mechanic_profiles\` TO $A;"; fi
      if has job_card; then ucol job_card status; fi
      if has service_invoice; then echo "GRANT INSERT ON \`$DBN\`.\`service_invoice\` TO $A;"; fi
      if has service_payments; then echo "GRANT INSERT ON \`$DBN\`.\`service_payments\` TO $A;"; fi
      if has service_parts_request; then echo "GRANT DELETE ON \`$DBN\`.\`service_parts_request\` TO $A;"
        ucol service_parts_request status attended_at attended_by is_missed missed_at; fi
      if has service_parts_request_items; then echo "GRANT INSERT, DELETE ON \`$DBN\`.\`service_parts_request_items\` TO $A;"
        ucol service_parts_request_items item_status checking_started_at arranging_until arranging_label resolved_at; fi
      if has notification_assignments; then echo "GRANT INSERT, UPDATE, DELETE ON \`$DBN\`.\`notification_assignments\` TO $A;"; fi
      if has notification_weekly; then echo "GRANT INSERT, UPDATE, DELETE ON \`$DBN\`.\`notification_weekly\` TO $A;"; fi
      if has tray_requests; then echo "GRANT INSERT ON \`$DBN\`.\`tray_requests\` TO $A;"; fi
      if has advance_payments; then echo "GRANT INSERT, UPDATE, DELETE ON \`$DBN\`.\`advance_payments\` TO $A;"; fi   # update 34: advances
      if has daily_order_sheet; then echo "GRANT INSERT ON \`$DBN\`.\`daily_order_sheet\` TO $A;"; fi; } >> "$T/sql"
  done <<<"$HOSTS"
  NOPE=""; for t in service_invoice service_payments service_parts_request service_parts_request_items notification_assignments notification_weekly tray_requests; do
    has "$t" || NOPE="$NOPE $t"; done
  if ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then : > "$T/sql"
    echo "FAILED  the bill login could not be made: $(head -c 200 "$T/err" | sed "s/$WP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  : > "$T/sql"
  # the login as the panel uses it: it reads the bills and may change them (nothing is changed: WHERE 1 = 0, then ROLLBACK) ...
  if ! wsql 'SELECT COUNT(*) FROM invoice; START TRANSACTION; UPDATE invoice SET is_locked = is_locked WHERE 1 = 0; UPDATE invoice_items SET invoice_id = invoice_id WHERE 1 = 0; DELETE FROM invoice_items WHERE 1 = 0; UPDATE cms_products SET stock = stock WHERE 1 = 0; UPDATE `user` SET username = username WHERE 1 = 0; ROLLBACK;' >/dev/null; then
    echo "FAILED  the bill login does not work: $(head -c 200 "$T/err" | sed "s/$WP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  # ... the service bill and the parts requests (update 17), on the tables this billing has (an insert of no rows) ...
  W17=""; if grep -qx job_card.status <<<"$COLS"; then W17="$W17 UPDATE job_card SET status = status WHERE 1 = 0;"; fi
  for t in service_invoice service_payments tray_requests service_parts_request_items notification_assignments notification_weekly; do
    if has "$t"; then W17="$W17 INSERT INTO \`$t\` SELECT * FROM \`$t\` WHERE 1 = 0;"; fi; done
  for t in service_parts_request service_parts_request_items notification_assignments notification_weekly; do
    if has "$t"; then W17="$W17 DELETE FROM \`$t\` WHERE 1 = 0;"; fi; done
  if grep -qx service_parts_request.status <<<"$COLS"; then W17="$W17 UPDATE service_parts_request SET status = status WHERE 1 = 0;"; fi
  if grep -qx service_parts_request_items.item_status <<<"$COLS"; then W17="$W17 UPDATE service_parts_request_items SET item_status = item_status WHERE 1 = 0;"; fi
  if [ -n "$W17" ] && ! wsql "START TRANSACTION;$W17 ROLLBACK;" >/dev/null; then
    echo "FAILED  the bill login cannot make service bills or handle the parts requests: $(head -c 200 "$T/err" | sed "s/$WP/***/g")"; echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; fi
  # ... and nothing more: a job card's details, deleting a bill or a job card, any other column of a part must be refused
  NO=('UPDATE job_card SET name = name WHERE 1 = 0' 'DELETE FROM job_card WHERE 1 = 0' 'DELETE FROM invoice WHERE 1 = 0' 'UPDATE cms_products SET id = id WHERE 1 = 0')
  if has service_invoice; then NO+=('DELETE FROM service_invoice WHERE 1 = 0'); fi
  for s in "${NO[@]}"; do
    if wsql "START TRANSACTION; $s; ROLLBACK;" >/dev/null; then WN2="it was allowed"
    elif ! grep -qi denied "$T/err"; then WN2=$(head -c 160 "$T/err" | sed "s/$WP/***/g"); else continue; fi
    echo "FAILED  the bill login must not do this, and it was not refused ($s): $WN2"
    echo "        Nothing changed in the panel. Send me a screenshot of this."; exit 1; done
  if [ $NEWP = 1 ]; then echo "OK      bill login $WU made (it may only add or change bills, their items, a part's stock count and customers, service bills, parts requests and trays; its password is kept only in the admin panel's .env)"
  else echo "OK      bill login $WU works, with the service bill and parts request rights (kept as it is)"; fi
  [ -z "$NOPE" ] || echo "WARN    this billing has no table$NOPE: that part of the service bill or parts requests waits. Send me a screenshot of this."

  echo "== 3. The WhatsApp bill"
  FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager"); WAK=""
  [ -z "$FLD" ] || WAK=$(getenv "$FLD/.env" SMARTPING_API_KEY)
  [ -n "$WAK" ] || WAK=$(getenv "$ADM/.env" SMARTPING_API_KEY)
  case "$WAK" in *[[:space:]\"\'\\\$\`]*) WAK="";; esac; [ ${#WAK} -ge 16 ] || WAK=""
  BWD=$(getenv "$ADM/.env" BILL_WA_DIR); [ -n "$BWD" ] && [ -d "$BWD" ] || BWD=$(ls -d /home/*/htdocs/billing.bikesurgeon.online/bills 2>/dev/null | head -1)
  [ -z "$BWD" ] || BWD=$(readlink -f "$BWD"); [[ "$BWD" =~ ^/home/[A-Za-z0-9._/-]+/bills$ ]] || BWD=""
  WR=$(getenv "$ADM/.env" BILL_WA_RENDER); [[ "$WR" =~ ^/[A-Za-z0-9._/-]+$ ]] || WR=/home/bill-renderer/render-bill.js
  WN=$(getenv "$ADM/.env" BILL_WA_NODE); [[ "$WN" =~ ^/[A-Za-z0-9._/-]+$ ]] || WN=/usr/bin/node
  WS=$(getenv "$ADM/.env" BILL_WA_SITE); [[ "$WS" =~ ^https://[A-Za-z0-9.-]+$ ]] || WS=https://billing.bikesurgeon.online
  if [ -z "$WAK" ]; then echo "WARN    no SmartPing key in the Service floor's .env ( bash $ME jobcard  puts it there): bills are saved, the WhatsApp bill waits"
  elif [ -z "$BWD" ]; then echo "WARN    the billing's bills folder (billing.bikesurgeon.online/bills) was not found: bills are saved, no WhatsApp bill. Send me a screenshot of this."
  elif [ ! -f "$WR" ] || [ ! -x "$WN" ]; then echo "WARN    the billing's bill picture maker ($WR) or node ($WN) was not found: bills are saved, no WhatsApp bill. Send me a screenshot of this."
  else
    d=$(dirname "$BWD"); while [ "$d" != / ] && [ "$d" != /home ]; do setfacl -m "u:$PU:x" "$d" || break; d=$(dirname "$d"); done
    setfacl -m "u:$PU:rwx" "$BWD" || echo "WARN    the admin panel could not be allowed into $BWD"
    LID=$(rsql -e "SELECT MAX(id) FROM \`$DBN\`.\`invoice\` WHERE payment_status = 'PAID';" </dev/null 2>/dev/null)
    TD=$(su - "$PU" -c 'mktemp -d' 2>/dev/null); [[ "$TD" =~ ^/[A-Za-z0-9._/-]+$ ]] || TD=""
    if ! su - "$PU" -c "test -w '$BWD'" >/dev/null 2>&1; then echo "WARN    the admin panel cannot save in the bills folder $BWD: no WhatsApp bill. Send me a screenshot of this."
    elif ! [[ "$LID" =~ ^[0-9]+$ ]] || [ -z "$TD" ]; then echo "OK      the WhatsApp bill is ready (no paid bill to test the bill picture with)"
    else   # a test picture of the last paid bill, in the panel's own temp folder (not the public bills folder); nothing is sent
      timeout 150 su - "$PU" -c "'$WN' '$WR' '$WS/print-thermal.php?id=$LID' '$TD/t.jpg'" </dev/null >/dev/null 2>"$T/err"
      if [ -s "$TD/t.jpg" ]; then echo "OK      the WhatsApp bill: the admin panel makes the bill picture the billing's way (tested with bill $LID; nothing sent)"
      else echo "WARN    the admin panel could not make a test bill picture: $(grep -m1 . "$T/err" | head -c 160). Bills are saved; send me a screenshot of this."; fi
    fi
    if [ -n "$TD" ]; then [ ! -f "$TD/t.jpg" ] || unlink "$TD/t.jpg"; rmdir "$TD" 2>/dev/null || true; fi
  fi

  echo "== 4. The Moto Lab bills"
  MOK=0; MLD=$(dirof 3031 "$PANEL/portals/11-moto-lab"); MDB=$(getenv "$ADM/.env" OLD_DB_ML); MRU=$(getenv "$ADM/.env" OLD_ML_USER); [ -n "$MRU" ] || MRU=$RU
  if [ -z "$MLD" ] || [ ! -f "$MLD/server/mlwrite.js" ] || [ ! -f "$MLD/.env" ]; then
    echo "FAILED  the Moto Lab panel does not have the new code yet: run the update first ( bash $ME ), then this line again. Moto Lab bills stay off."
  elif [ -z "$MDB" ]; then echo "FAILED  the admin panel's .env has no Moto Lab billing database (OLD_DB_ML): Moto Lab bills stay off. Send me a screenshot of this."
  elif ! [[ "$MDB" =~ ^[A-Za-z0-9_$-]+$ && "$MRU" =~ ^[A-Za-z0-9_.@-]+$ ]]; then echo "FAILED  unusual Moto Lab database name or login in the admin panel's .env: Moto Lab bills stay off. Send me a screenshot of this."
  else
    MHOSTS=$(rsql -e "SELECT Host FROM mysql.user WHERE User = '$MRU';" </dev/null 2>/dev/null)
    MPLUG=$(rsql -e "SELECT plugin FROM mysql.user WHERE User = '$MRU' LIMIT 1;" </dev/null 2>/dev/null)
    MTBL=$(rsql -e "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '$MDB';" </dev/null 2>/dev/null)
    MSU=$(rsql -e "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '$MDB' AND TABLE_NAME = 'system_users';" </dev/null 2>/dev/null)
    MISS=""; for t in invoice invoice_items cms_products user system_users ml_invoice_labour; do grep -qx "$t" <<<"$MTBL" || MISS="$MISS $t"; done
    for c in id full_name email role status; do grep -qx "$c" <<<"$MSU" || MISS="$MISS system_users.$c"; done
    if [ -z "$MHOSTS" ]; then echo "FAILED  the Moto Lab read login ($MRU) is not in the database: Moto Lab bills stay off. Send me a screenshot of this."
    elif [ -n "$MISS" ]; then echo "FAILED  the Moto Lab billing has no$MISS: Moto Lab bills stay off. Send me a screenshot of this."
    elif ! dbbackup "$MDB" ml-billing-backup "the whole Moto Lab billing database"; then echo "        Moto Lab bills stay off. Send me a screenshot of this."
    else
      MBK=$BKF; MWU=ml_billing; MWP=$(getenv "$MLD/.env" ML_BILL_PASS); MNEW=1
      msql() { MYSQL_PWD="$MWP" "$MYSQL" -h "$DH" -P "$DP" -u "$MWU" "${PKA[@]}" --batch --raw --skip-column-names "$MDB" -e "$1" </dev/null 2>"$T/err"; }
      [ -n "$MWP" ] && [ "$(getenv "$MLD/.env" ML_BILL_USER)" = "$MWU" ] && msql 'SELECT 1' >/dev/null && MNEW=0
      [ $MNEW = 1 ] && MWP="$("$B/node" -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')Ml9-"
      case "$VER" in *MariaDB*) MIDW="IDENTIFIED BY";; *) case "$MPLUG" in mysql_native_password|caching_sha2_password) MIDW="IDENTIFIED WITH $MPLUG BY";; *) MIDW="IDENTIFIED BY";; esac;; esac
      ( umask 077; : > "$T/sql" )
      if [[ "$MWP" =~ ^[A-Za-z0-9_-]{20,}$ ]]; then
        while read -r h; do [[ "$h" =~ ^[A-Za-z0-9_.%:-]+$ ]] || continue; A="'$MWU'@'$h'"
          { echo "CREATE USER IF NOT EXISTS $A $MIDW '$MWP';"; [ $MNEW = 1 ] && echo "ALTER USER $A $MIDW '$MWP';"
            echo "GRANT SELECT, INSERT, UPDATE ON \`$MDB\`.\`invoice\` TO $A;"
            echo "GRANT SELECT, INSERT, UPDATE, DELETE ON \`$MDB\`.\`invoice_items\` TO $A;"
            echo "GRANT SELECT, UPDATE (\`stock\`) ON \`$MDB\`.\`cms_products\` TO $A;"
            echo "GRANT SELECT, INSERT, UPDATE ON \`$MDB\`.\`user\` TO $A;"
            echo "GRANT SELECT, INSERT, DELETE ON \`$MDB\`.\`ml_invoice_labour\` TO $A;"
            echo "GRANT SELECT (\`id\`, \`full_name\`, \`email\`, \`role\`, \`status\`) ON \`$MDB\`.\`system_users\` TO $A;"
            if grep -qx customers <<<"$MTBL"; then echo "GRANT SELECT ON \`$MDB\`.\`customers\` TO $A;"; fi; } >> "$T/sql"
        done <<<"$MHOSTS"
      fi
      if [ ! -s "$T/sql" ]; then echo "FAILED  the Moto Lab bill login could not be made (no password or no host). Moto Lab bills stay off."
      elif ! rsql < "$T/sql" >/dev/null 2>"$T/err"; then echo "FAILED  the Moto Lab bill login could not be made: $(head -c 200 "$T/err" | sed "s/$MWP/***/g"). Moto Lab bills stay off. Send me a screenshot of this."
      # the login as the panel uses it (nothing is changed: no rows, WHERE 1 = 0, then ROLLBACK) ...
      elif ! msql 'SELECT COUNT(*) FROM invoice; SELECT id, full_name, email, role, status FROM system_users LIMIT 1; START TRANSACTION; UPDATE invoice SET payment_status = payment_status WHERE 1 = 0; INSERT INTO invoice SELECT * FROM invoice WHERE 1 = 0; UPDATE invoice_items SET quantity = quantity WHERE 1 = 0; INSERT INTO invoice_items SELECT * FROM invoice_items WHERE 1 = 0; DELETE FROM invoice_items WHERE 1 = 0; UPDATE invoice_items ii JOIN cms_products p ON p.id = ii.product_id SET ii.rate = p.net_cost_price WHERE 1 = 0; UPDATE cms_products SET stock = stock WHERE 1 = 0; UPDATE `user` SET username = username WHERE 1 = 0; INSERT INTO `user` SELECT * FROM `user` WHERE 1 = 0; INSERT INTO ml_invoice_labour SELECT * FROM ml_invoice_labour WHERE 1 = 0; DELETE FROM ml_invoice_labour WHERE 1 = 0; ROLLBACK;' >/dev/null; then
        echo "FAILED  the Moto Lab bill login does not work: $(head -c 200 "$T/err" | sed "s/$MWP/***/g"). Moto Lab bills stay off. Send me a screenshot of this."
      else
        # ... and nothing more: deleting a bill, any other column of a product, a staff password or a staff change must be refused
        MBAD=""; for s in 'DELETE FROM invoice WHERE 1 = 0' 'UPDATE cms_products SET id = id WHERE 1 = 0' 'SELECT password FROM system_users LIMIT 0' 'UPDATE system_users SET role = role WHERE 1 = 0'; do
          if msql "START TRANSACTION; $s; ROLLBACK;" >/dev/null; then MBAD="$s: it was allowed"; break
          elif ! grep -qi denied "$T/err"; then MBAD="$s: $(head -c 160 "$T/err" | sed "s/$MWP/***/g")"; break; fi; done
        if [ -n "$MBAD" ]; then echo "FAILED  the Moto Lab bill login must not do this, and it was not refused ($MBAD). Moto Lab bills stay off. Send me a screenshot of this."
        else MOK=1
          if [ $MNEW = 1 ]; then echo "OK      Moto Lab bill login $MWU made (it may only add or change Moto Lab bills, their items and labour, a product's stock count and customers; its password is kept only in the Moto Lab panel's .env)"
          else echo "OK      Moto Lab bill login $MWU works (kept as it is)"; fi
        fi
      fi
      : > "$T/sql"
    fi
  fi

  echo "== 5. Ready for the switches"
  VT=$(mktemp); chmod 600 "$VT"
  { grep -vE '^(BILL_DB_USER|BILL_DB_PASS|BILL_BACKUP|SMARTPING_API_KEY|BILL_WA_DIR)=' "$ADM/.env" || true
    echo "BILL_DB_USER=$WU"; echo "BILL_DB_PASS=$WP"; echo "BILL_BACKUP=\"$BK ($(TZ=Asia/Kolkata date -r "$BK" '+%d-%m-%Y %H:%M') IST)\""
    [ -z "$WAK" ] || echo "SMARTPING_API_KEY=\"$WAK\""; [ -z "$BWD" ] || echo "BILL_WA_DIR=$BWD"; } > "$VT" && cat "$VT" > "$ADM/.env"
  : > "$VT"; unlink "$VT"; unset WP WAK
  [ "$(stat -c %U "$ADM/.env")" = "$PU" ] && chmod 600 "$ADM/.env"
  OLDPID=$(pidof_port 3040); restart "$ADM" 3040 || echo "FAILED  restart of the admin panel"
  UP=0; for i in $(seq 1 40); do sleep 2; NEWPID=$(pidof_port 3040)
    [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3040/healthz | grep -q '"ok":true' && { UP=1; break; }; done
  if [ $UP = 1 ]; then
    echo "OK      the admin panel has the bill login: Settings > Bills in the ERP says it is ready"
    echo "        The switch is still OFF. The owner turns it on there, and checks who makes the bills (each login's billing name)."
  else echo "FAILED  the admin panel did not come back after its restart. Send me a screenshot of this."; fi
  MUP=0
  if [ $MOK = 1 ]; then
    VT=$(mktemp); chmod 600 "$VT"
    { grep -vE '^(ML_BILL_USER|ML_BILL_PASS)=' "$MLD/.env" || true; echo "ML_BILL_USER=$MWU"; echo "ML_BILL_PASS=$MWP"; } > "$VT" && cat "$VT" > "$MLD/.env"
    : > "$VT"; unlink "$VT"
    [ "$(stat -c %U "$MLD/.env")" = "$PU" ] && chmod 600 "$MLD/.env"
    OLDPID=$(pidof_port 3031); restart "$MLD" 3031 || echo "FAILED  restart of the Moto Lab panel"
    for i in $(seq 1 40); do sleep 2; NEWPID=$(pidof_port 3031)
      [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3031/healthz | grep -q '"ok":true' && { MUP=1; break; }; done
    if [ $MUP = 1 ]; then
      echo "OK      the Moto Lab panel has its bill login (backup $MBK): New bill > Bill settings says it is ready"
      echo "        The switch is still OFF. The owner turns it on there, and checks who makes the bills (each login's Moto Lab staff name)."
    else echo "FAILED  the Moto Lab panel did not come back after its restart. Send me a screenshot of this."; fi
  fi
  unset MWP RPW
  if [ $UP = 1 ] && [ $MUP = 1 ]; then echo "All done."; exit 0; fi
  [ $UP = 1 ] && echo "The Bike Surgeon part is done; the Moto Lab bills stay off (see above)."; exit 1
fi

# the name-wise logins run only the first time (no name-wise login yet) or when asked (names); else the logins stay as they are
NAMED=$(cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning -e '
  const { DatabaseSync } = require("node:sqlite");
  const D = new DatabaseSync(process.env.DB_FILE || "data/front.db", { readOnly: true });
  try { const has = D.prepare("PRAGMA table_info(logins)").all().some(c => c.name === "person");
    console.log(has ? D.prepare("SELECT COUNT(*) AS n FROM logins WHERE person IS NOT NULL").get().n : 0); } finally { D.close(); }' 2>/dev/null)
RUN_NAMES=0; { [ "$MODE" = names ] || [ "$NAMED" = 0 ]; } && RUN_NAMES=1
if [ $RUN_NAMES = 1 ]; then
  [ -f "$ATTCFG" ] || { echo "The attendance app settings were not found ($ATTCFG). Nothing changed."; exit 1; }
  PHP="$(command -v php || ls /usr/bin/php8* /usr/bin/php7* 2>/dev/null | sort -V | tail -1)"
  [ -n "$PHP" ] || { echo "php not found. Nothing changed."; exit 1; }
  echo "== 1. Staff list of the attendance app (only read)"
  "$PHP" "$CODE/front-door/tools/att-people.php" "$ATTCFG" > "$T/people.json" 2> "$T/php.err" && [ -s "$T/people.json" ] \
    || { echo "The attendance staff list could not be read: $(head -c 200 "$T/php.err"). Nothing changed."; exit 1; }
  "$B/node" -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(!(j.users||[]).length)process.exit(1);console.log(`OK      ${j.users.length} staff, ${(j.admins||[]).length} admin users`)' "$T/people.json" \
    || { echo "The attendance staff list is empty. Nothing changed."; exit 1; }
elif [ -n "$NAMED" ]; then
  echo "== 1. Logins: not changed ($NAMED name-wise logins are there; everyone keeps their password and PIN)"
else
  echo "== 1. Logins: not changed (to make the name-wise logins again:  bash $ME names )"
fi

echo "== 2. Panels"
J="{"; MISS=0
for x in "admin:$PANEL:3040" "cashier:$PANEL/portals/03-cashier:3023" "counter:$PANEL/portals/04-counter-staff:3024" \
  "desk:$PANEL/portals/05-workshop-desk-saniya:3025" "floor:$PANEL/portals/06-floor-manager:3026" "maintainer:$PANEL/portals/07-spares-maintainer:3027" \
  "spares:$PANEL/portals/08-spares-manager:3028" "supervisor:$PANEL/portals/09-supervisor:3029" "accounts:$PANEL/portals/02-accountant-panel:3030" \
  "motolab:$PANEL/portals/11-moto-lab:3031" "inventory:$INV:3021"; do
  IFS=: read -r k d p <<<"$x"; f=$(dirof "$p" "$d")
  if [ -n "$f" ]; then echo "OK      $k: $f"; J="$J\"$k\":\"$f\","; else echo "MISSING $k (port $p)"; MISS=1; fi
done
printf '%s}\n' "${J%,}" > "$T/dirs.json"

STAMP=$(date +%Y%m%d-%H%M%S)
BK=/root/bikesurgeon-backup-names-$STAMP; [ $RUN_NAMES = 1 ] || BK=/root/bikesurgeon-backup-code-$STAMP
mkdir -p "$BK" && chmod 700 "$BK"

echo "== 3. Admin panel and Moto Lab panel: the billing within seconds"
# the Moto Lab items and bills the admin panel gives ("<items> <bills>" or "no")
mlfeed() { curl -s -m 30 -H @"$T/hdr" http://127.0.0.1:3040/api/feed/motolab | "$B/node" -e 'let t="";process.stdin.on("data",c=>t+=c).on("end",()=>{let o="no";try{const d=JSON.parse(t);if(d.live&&Array.isArray(d.items)&&d.items.length&&d.bills.length)o=d.items.length+" "+d.bills.length}catch{}console.log(o)})'; }
# is the Moto Lab panel on the real bills? ("on <bills>" or "off")
mlive() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const s=d.prepare("SELECT value FROM settings WHERE key=?").get("live"),n=d.prepare("SELECT count(*) n FROM records WHERE collection=?").get("bills").n;
  console.log(s&&s.value==="on"?"on "+n:"off");d.close()}catch{console.log("off")}' "$MLDB"; }
# how the Moto Lab panel read the billing last (its new code keeps it): "<ms> <db|admin> <ok|err> <bills>" or "none";
# mlerr: the database's answer when it could not be read (nothing secret: no password is in it)
mlink() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const s=d.prepare("SELECT value FROM settings WHERE key=?").get("link_last");d.close();const l=JSON.parse(s.value);
  console.log(Date.parse(l.at)+" "+l.mode+" "+(l.ok?"ok":"err")+" "+(l.bills||0))}catch{console.log("none")}' "$MLDB"; }
mlerr() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("link_last").value);console.log(String(l.dbError||l.error||"").slice(0,160))}catch{}' "$MLDB"; }
# how the admin panel read the Bike Surgeon billing last (its new code keeps it): "<ok|err> <fast 1|0> <every s> <check ms>
# <bills>" or "none" (older code); aerr: why the quick check or the read did not work
alast() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("old_last").value);d.close();if(l.every===undefined)throw 0;
  console.log((l.ok?"ok":"err")+" "+(l.fast?1:0)+" "+l.every+" "+(l.check||0)+" "+(l.bills||0))}catch{console.log("none")}' "$ADB"; }
aerr() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("old_last").value);console.log(String(l.err||l.sumErr||"").slice(0,160))}catch{}' "$ADB"; }
# awarn: a table the bills need that this database login could not read (the bills still come, without that table)
awarn() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("old_last").value);console.log(String(l.warn||"").slice(0,200))}catch{}' "$ADB"; }
# the database lines of the admin panel's .env, copied as they are (the password is never printed); CH=1 when one changed
DBK="OLD_DB_HOST OLD_DB_PORT OLD_DB_USER OLD_DB_PASS OLD_DB_ML OLD_ML_USER OLD_ML_PASS OLD_DB_PUBKEY MYSQL_BIN"
cpenv() { local k l; for k in $DBK; do l=$(grep "^$k=" "$ADM/.env" | tail -1)
  if [ -n "$l" ]; then grep -qxF -- "$l" "$MLD/.env" && [ "$(grep -c "^$k=" "$MLD/.env")" = 1 ] && continue
    { grep -v "^$k=" "$MLD/.env" || true; printf '%s\n' "$l"; } > "$T/env" && cat "$T/env" > "$MLD/.env"; CH=1
  elif grep -q "^$k=" "$MLD/.env"; then { grep -v "^$k=" "$MLD/.env" || true; } > "$T/env"; cat "$T/env" > "$MLD/.env"; CH=1; fi
  rm -f "$T/env"; done; }
ML=1   # 0 = the Moto Lab panel is on real data
ADM=$(dirof 3040 "$PANEL"); MLD=$(dirof 3031 "$PANEL/portals/11-moto-lab")
PF="01-admin-panel/server/oldbill.js 01-admin-panel/server/routes.js 01-admin-panel/server/billing.js 01-admin-panel/server/billwrite.js 01-admin-panel/server/partinfo.js 01-admin-panel/server/counter.js 01-admin-panel/server/rcptimg.js 01-admin-panel/server/rcptfont.js 01-admin-panel/server/reports.js 01-admin-panel/public/app.js 01-admin-panel/public/hls.light.min.js 01-admin-panel/public/brand-hero.png 01-admin-panel/public/brand-honda.png 01-admin-panel/public/brand-bajaj.png 01-admin-panel/public/brand-tvs.png 01-admin-panel/public/brand-suzuki.png 01-admin-panel/public/brand-re.png 01-admin-panel/public/brand-yamaha.png 01-admin-panel/public/brand-ktm.png 01-admin-panel/server/wf.js 01-admin-panel/server/bikeart.js 01-admin-panel/server/mail.js 11-moto-lab/server/oldlink.js 11-moto-lab/server/motolab.js
  11-moto-lab/server/routes.js 11-moto-lab/server/links.js 11-moto-lab/server/index.js 11-moto-lab/public/app.js 11-moto-lab/server/mldb.js 11-moto-lab/server/mlwrite.js"
# and every admin panel file of the download, also one the list above leaves out: comeback.js (11 Dec) and estimate.js
# were left out, and on 14 Dec the admin panel did not start (Cannot find module './comeback')
for f in $(cd "$CODE/portals" 2>/dev/null && ls -d 01-admin-panel/server/*.js 01-admin-panel/public/* 2>/dev/null); do
  case " $PF " in *" $f "*) ;; *) PF="$PF $f";; esac; done
dst() { case "$1" in 01-admin-panel/*) echo "$ADM/${1#01-admin-panel/}";; *) echo "$MLD/${1#11-moto-lab/}";; esac; }
admfiles() { local f; for f in $PF; do case "$f" in 01-admin-panel/*) [ -f "$(dst "$f")" ] && echo "${f#01-admin-panel/}";; esac; done; }   # the backup
put() { local f d; for f in $PF; do case "$f" in "$1"/*) d=$(dst "$f")
  install -m 644 -o "$(stat -c %U "$(dirname "$d")")" -g "$(stat -c %G "$(dirname "$d")")" "$CODE/portals/$f" "$d" || return 1;; esac; done; }
if [ -z "$ADM" ] || [ -z "$MLD" ] || [ ! -f "$ADM/server/oldbill.js" ] || [ ! -f "$MLD/server/motolab.js" ] || [ ! -f "$MLD/.env" ]; then
  echo "FAILED  admin panel or Moto Lab panel folder not found: not changed"
elif [ ! -f "$CODE/portals/base-26nov.sha256" ]; then
  echo "FAILED  the panel code is not in the download: not changed"
else
  MLDB=$(getenv "$MLD/.env" DB_FILE); case "$MLDB" in "") MLDB=$MLD/data/motolab.db;; /*) ;; *) MLDB=$MLD/$MLDB;; esac
  ADB=$(getenv "$ADM/.env" DB_FILE); case "$ADB" in "") ADB=$ADM/data/admin.db;; /*) ;; *) ADB=$ADM/$ADB;; esac
  NEWA=0; NEWM=0; BAD=""
  for f in $PF; do d=$(dst "$f")
    [ -f "$d" ] && [ "$(sha "$d")" = "$(sha "$CODE/portals/$f")" ] && continue
    case "$f" in 01-*) NEWA=1;; *) NEWM=1;; esac
    # a file there must be one of ours: as on 26 Nov (before the Moto Lab went live) or 27 Nov (live through the admin panel)
    [ ! -f "$d" ] || grep -qxF "$(sha "$d")  $f" "$CODE"/portals/base-*.sha256 || BAD="$BAD $f"
  done
  AK=$(getenv "$ADM/.env" ALERT_KEY)
  if [ -n "$BAD" ]; then
    echo "STOP    changed on this server by hand:$BAD"
    echo "        The admin and Moto Lab panels are not changed. Send me a screenshot of this."
  elif [ -z "$AK" ]; then
    echo "FAILED  the admin panel has no ALERT_KEY in its .env: not changed"
  else
    printf 'X-Alert-Key: %s\n' "$AK" > "$T/hdr"
    tar -C "$ADM" -czf "$BK/admin-code.tgz" $(admfiles) && tar -C "$MLD" -czf "$BK/motolab-code.tgz" server public .env \
      && chmod 600 "$BK"/*.tgz || { echo "FAILED  backup of the panels in $BK: not changed"; NEWA=x; }
    if [ "$NEWA" = 1 ]; then   # the admin panel first: it gives the Moto Lab items and bills
      OLDPID=$(pidof_port 3040); put 01-admin-panel && restart "$ADM" 3040 || echo "FAILED  copy or restart of the admin panel"
      GOT=no; for i in $(seq 1 24); do NEWPID=$(pidof_port 3040)
        [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && GOT=$(mlfeed) && [ "$GOT" != no ] && break; sleep 5; done
      if [ "$GOT" = no ]; then
        echo "FAILED  the admin panel did not give the Moto Lab bills: its old code is put back"
        tar -C "$ADM" -xzf "$BK/admin-code.tgz"; restart "$ADM" 3040; NEWA=x
      else echo "OK      admin panel: new code, it gives ${GOT% *} Moto Lab items and ${GOT#* } bills"; fi
    elif [ "$NEWA" = 0 ]; then GOT=$(mlfeed)
      [ "$GOT" = no ] && echo "OK      admin panel code already new (its Moto Lab feed is not ready yet)" || echo "OK      admin panel code already new (it gives ${GOT% *} Moto Lab items and ${GOT#* } bills)"; fi
    if [ "$NEWA" != x ]; then   # how it reads the Bike Surgeon billing now (its first round after the restart)
      A=none; for i in $(seq 1 12); do A=$(alast); [ "$A" != none ] && break; sleep 5; done; read -r AO AF AE AC AB <<<"$A"
      if [ "$A" = none ]; then echo "WARN    the admin panel did not say yet how it reads the billing. Send me a screenshot of this."
      elif [ "$AO $AF" = "ok 1" ]; then echo "OK      admin panel checks the Bike Surgeon billing every $AE seconds (a check takes $AC ms; $AB bills)"
        AW=$(awarn); [ -z "$AW" ] || { echo "WARN    admin panel could not read a billing table: $AW"; echo "        Send me a screenshot of this."; }
      elif [ "$AO" = ok ]; then echo "WARN    admin panel reads the billing every minute: the quick check did not work ($(aerr))"; echo "        Send me a screenshot of this."
      else echo "WARN    admin panel could not read the billing just now: $(aerr)"; echo "        Send me a screenshot of this."; fi
    fi
    if [ "$NEWA" != x ]; then   # then the Moto Lab panel: the database lines and the admin panel's address and key, the new code
      CH=0
      [ "$(getenv "$MLD/.env" ADMIN_URL)" = http://127.0.0.1:3040 ] || { setenv "$MLD/.env" ADMIN_URL http://127.0.0.1:3040; CH=1; }
      [ "$(getenv "$MLD/.env" ALERT_KEY)" = "$AK" ] || { setenv "$MLD/.env" ALERT_KEY "$AK"; CH=1; }
      grep -q '^MOTOLAB_LIVE=0' "$MLD/.env" && { setenv "$MLD/.env" MOTOLAB_LIVE 1; CH=1; }
      cpenv; [ "$(stat -c %U "$MLD/.env")" = "$PU" ] && chmod 600 "$MLD/.env"   # it holds the database password now
      L=$(mlive); K=$(mlink)
      if [ "$NEWM" = 1 ] || [ "$CH" = 1 ] || [ "$L" = off ] || [ "$K" = none ]; then
        OLDPID=$(pidof_port 3031); L=off; K=none; T0=$(date +%s%3N)
        put 11-moto-lab && restart "$MLD" 3031 || echo "FAILED  copy or restart of the Moto Lab panel"
        echo "        waiting for the Moto Lab panel to read the billing (up to 3 minutes)"
        for i in $(seq 1 36); do sleep 5; NEWPID=$(pidof_port 3031); [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] || continue
          L=$(mlive); K=$(mlink); [ "$L" != off ] && [ "$K" != none ] && [ "${K%% *}" -ge "$T0" ] && break; K=none; done
      fi
      if [ "$L" != off ] && [ "$K" != none ] && [ -n "$(pidof_port 3031)" ]; then
        ML=0; read -r _ KM KS KB <<<"$K"
        if [ "$KM $KS" = "db ok" ]; then echo "OK      Moto Lab panel straight on the billing database, every 3 seconds ($KB bills)"
        else echo "OK      Moto Lab panel on real data through the admin panel, every minute ($KB bills)"
          echo "WARN    it could not read the billing database itself: $(mlerr)"; echo "        Send me a screenshot of this."; fi
      else
        echo "FAILED  the Moto Lab panel did not read the billing: its code before this update is put back"
        for f in $PF; do case "$f" in 11-moto-lab/*) tar -tzf "$BK/motolab-code.tgz" "${f#11-moto-lab/}" >/dev/null 2>&1 || rm -f "$(dst "$f")";; esac; done
        tar -C "$MLD" -xzf "$BK/motolab-code.tgz"; restart "$MLD" 3031
        [ "$(mlive)" = off ] || ML=0   # live before this update: it stays in the menu with its old code
      fi
    fi
    if [ "$NEWA" != x ]; then   # the Live floor cameras (the billing's bay table): does each one answer this server?
      curl -s -m 90 -H @"$T/hdr" http://127.0.0.1:3040/api/feed/livecheck | "$B/node" -e 'let t="";process.stdin.on("data",c=>t+=c).on("end",()=>{
        let d=null;try{d=JSON.parse(t)}catch{}
        if(!d||!Array.isArray(d.bays)){console.log("WARN    Live floor cameras: the admin panel did not answer the camera check");return}
        if(!d.bays.length){console.log("WARN    Live floor cameras: none to check ("+(d.why||"no bays")+")");return}
        const ok=d.bays.filter(b=>b.ok),bad=d.bays.filter(b=>!b.ok);
        console.log((bad.length?"WARN    ":"OK      ")+"Live floor cameras: "+ok.length+" of "+d.bays.length+" bays answer this server");
        for(const b of bad)console.log("        "+String(b.name).slice(0,30)+": "+String(b.why).slice(0,90));
        if(bad.length)console.log("        A camera that does not answer here cannot play in the ERP. Send me a screenshot of this.")})' || true
    fi
    rm -f "$T/hdr"
  fi
fi
# in the menu once it is on real data (PANELS_OFF in the front door .env; the code's list hides it)
if [ $ML = 0 ]; then
  if grep -q '^PANELS_OFF=' "$FD/.env"; then OFFL=$(getenv "$FD/.env" PANELS_OFF | tr ',' '\n' | grep -vx motolab | grep -v '^$' | paste -sd, -)
  else OFFL=floor,maintainer,desk,accounts,counter,spares,supervisor; fi
  [ "$(getenv "$FD/.env" PANELS_OFF)" = "$OFFL" ] && grep -q '^PANELS_OFF=' "$FD/.env" || { setenv "$FD/.env" PANELS_OFF "$OFFL"; echo "OK      The Moto Lab goes into the menu (Mehek, Saddam sir, Ramzan sir, Sajiya)"; }
fi

echo "== 3b. The Cashier: bills and job cards within seconds"
CS=1   # 0 = the Cashier is on its new code (or already was) and reads the admin panel
CSH=$(dirof 3023 "$PANEL/portals/03-cashier"); CF="03-cashier/server/oldlink.js 03-cashier/public/app.js"
# how the Cashier read the admin panel last (its new code keeps it): "<ms> <ok|err> <fast 1|0> <bills>" or "none"; cerr: why not
clast() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("link_last").value);d.close();
  console.log(Date.parse(l.at)+" "+(l.ok?"ok":"err")+" "+(l.fast?1:0)+" "+(l.bills||0))}catch{console.log("none")}' "$CDB"; }
cerr() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("link_last").value);console.log(String(l.error||"").slice(0,160))}catch{}' "$CDB"; }
cput() { local f d; for f in $CF; do d=$CSH/${f#03-cashier/}
  install -m 644 -o "$(stat -c %U "$(dirname "$d")")" -g "$(stat -c %G "$(dirname "$d")")" "$CODE/portals/$f" "$d" || return 1; done; }
AK=""; [ -n "$ADM" ] && AK=$(getenv "$ADM/.env" ALERT_KEY)
if [ -z "$CSH" ] || [ ! -f "$CSH/server/oldlink.js" ] || [ ! -f "$CSH/.env" ]; then
  echo "FAILED  Cashier folder not found: not changed"
elif [ -z "$AK" ]; then
  echo "FAILED  the admin panel has no ALERT_KEY in its .env: the Cashier is not changed"
else
  CDB=$(getenv "$CSH/.env" DB_FILE); case "$CDB" in "") CDB=$CSH/data/cashier.db;; /*) ;; *) CDB=$CSH/$CDB;; esac
  NEWC=0; BAD=""
  for f in $CF; do d=$CSH/${f#03-cashier/}
    [ -f "$d" ] && [ "$(sha "$d")" = "$(sha "$CODE/portals/$f")" ] && continue
    NEWC=1; [ ! -f "$d" ] || grep -qxF "$(sha "$d")  $f" "$CODE"/portals/base-*.sha256 || BAD="$BAD $f"
  done
  CH=0; [ "$(getenv "$CSH/.env" ADMIN_URL)" = http://127.0.0.1:3040 ] && [ "$(getenv "$CSH/.env" ALERT_KEY)" = "$AK" ] && ! grep -q '^CASHIER_LIVE=0' "$CSH/.env" || CH=1
  K=$(clast)
  if [ -n "$BAD" ]; then
    echo "STOP    changed on this server by hand:$BAD"
    echo "        The Cashier is not changed. Send me a screenshot of this."
  elif [ "$NEWC" = 0 ] && [ "$CH" = 0 ] && [ "$K" != none ]; then
    read -r _ KS KF KB <<<"$K"; CS=0
    # the admin panel may have restarted just now: the Cashier gets up to 30 seconds for a good read again
    [ "$KS" = ok ] || for i in $(seq 1 10); do sleep 3; K=$(clast); read -r _ KS KF KB <<<"$K"; [ "$KS" = ok ] && break; done
    if [ "$KS $KF" = "ok 1" ]; then echo "OK      Cashier code already new: bills and job cards within seconds ($KB bills of the last 40 days)"
    else echo "OK      Cashier code already new (its last read: $KS$( [ "$KS" = err ] && echo ": $(cerr)"))"; fi
  elif ! { tar -C "$CSH" -czf "$BK/cashier-code.tgz" server/oldlink.js public/app.js .env && chmod 600 "$BK/cashier-code.tgz"; }; then
    echo "FAILED  backup of the Cashier in $BK: not changed"
  else   # its .env: the admin panel's address and key (copied, never printed), the link on; then the new code
    [ "$(getenv "$CSH/.env" ADMIN_URL)" = http://127.0.0.1:3040 ] || setenv "$CSH/.env" ADMIN_URL http://127.0.0.1:3040
    [ "$(getenv "$CSH/.env" ALERT_KEY)" = "$AK" ] || setenv "$CSH/.env" ALERT_KEY "$AK"
    grep -q '^CASHIER_LIVE=0' "$CSH/.env" && setenv "$CSH/.env" CASHIER_LIVE 1
    [ "$(stat -c %U "$CSH/.env")" = "$PU" ] && chmod 600 "$CSH/.env"
    OLDPID=$(pidof_port 3023); T0=$(date +%s%3N); K=none
    cput && restart "$CSH" 3023 || echo "FAILED  copy or restart of the Cashier"
    for i in $(seq 1 24); do sleep 5; NEWPID=$(pidof_port 3023); [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] || continue
      K=$(clast); [ "$K" != none ] && [ "${K%% *}" -ge "$T0" ] && break; K=none; done
    read -r _ KS KF KB <<<"$K"
    if [ "$K" != none ] && [ "$KS" = ok ] && [ -n "$(pidof_port 3023)" ]; then
      CS=0
      if [ "$KF" = 1 ]; then echo "OK      Cashier: bills and job cards within seconds ($KB bills of the last 40 days)"
      else echo "OK      Cashier on the real bills, every minute ($KB bills of the last 40 days)"; fi
    else
      [ "$K" = none ] && W="it did not read the admin panel in 2 minutes" || W="it could not read the admin panel: $(cerr)"
      echo "FAILED  Cashier: $W. Its code before this update is put back"
      tar -C "$CSH" -xzf "$BK/cashier-code.tgz"; restart "$CSH" 3023
    fi
  fi
fi

echo "== 3c. Inventory 2.0: parts, stock and prices straight from the billing"
IV=1   # 0 = Inventory 2.0 reads the billing (or already did)
IU=bikesurgeon-inventory; IB=$(ls -d /home/$IU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
INVD=$(dirof 3021 "$INV"); IC=$CODE/portals/12-inventory
IFL=$( [ -d "$IC/server" ] && cd "$IC" && find server public -type f | sort )
# how Inventory 2.0 read the billing last (its new code keeps it): "<ms> <ok|err> <fast 1|0> <Bike Surgeon parts> <Moto Lab
# items>" or "none"; ierr: why not (the database's answer, nothing secret)
ilast() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("billing_last").value);d.close();const s=l.stores||{};
  console.log((l.t||0)+" "+(l.ok&&(s.BS||{}).ok?"ok":"err")+" "+(l.fast?1:0)+" "+((s.BS||{}).parts||0)+" "+((s.ML||{}).parts||0))}catch{console.log("none")}' "$IDB"; }
ierr() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("billing_last").value);
  console.log(String(Object.values(l.stores||{}).map(x=>x.err||x.sumErr||"").filter(Boolean)[0]||"").slice(0,160))}catch{}' "$IDB"; }
# the admin panel's Stock list: "<Bike Surgeon rows> <Moto Lab rows>"
astock() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const n=b=>d.prepare("SELECT count(*) n FROM records WHERE collection=? AND json_extract(data,?)=?").get("inventory","$.b",b).n;console.log(n("bs")+" "+n("ml"));d.close()}catch{console.log("0 0")}' "$ADB"; }
irestart() { local pid n; pid=$(pidof_port 3021)
  n=$(su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && npx pm2 jlist 2>/dev/null" | "$B/node" "$CODE/front-door/tools/pm2-name.js" "$INVD" "${pid:-0}")
  su - "$IU" -c "export PATH=$IB:\$PATH; cd $INVD && npx pm2 restart '${n:-inventory}' >/dev/null"; }
iput() { local f d; for f in $IFL; do d=$INVD/$f
  install -m 644 -o "$(stat -c %U "$(dirname "$d")")" -g "$(stat -c %G "$(dirname "$d")")" "$IC/$f" "$d" || return 1; done; }
# the admin panel's database lines (read only login), copied as they are (the password is never printed); CH=1 when one changed
IDBK="OLD_DB_HOST OLD_DB_PORT OLD_DB_USER OLD_DB_PASS OLD_DB_BS OLD_DB_ML OLD_ML_USER OLD_ML_PASS OLD_DB_PUBKEY MYSQL_BIN"
ienv() { local k l; for k in $IDBK; do l=$(grep "^$k=" "$ADM/.env" | tail -1)
  if [ -n "$l" ]; then grep -qxF -- "$l" "$INVD/.env" && [ "$(grep -c "^$k=" "$INVD/.env")" = 1 ] && continue
    [ "${1:-}" = check ] && { CH=1; continue; }
    { grep -v "^$k=" "$INVD/.env" || true; printf '%s\n' "$l"; } > "$T/env" && cat "$T/env" > "$INVD/.env"; CH=1
  elif grep -q "^$k=" "$INVD/.env"; then CH=1; [ "${1:-}" = check ] && continue
    { grep -v "^$k=" "$INVD/.env" || true; } > "$T/env"; cat "$T/env" > "$INVD/.env"; fi
  rm -f "$T/env"; done; }
if [ -z "$INVD" ] || [ ! -f "$INVD/server/inv.js" ] || [ ! -f "$INVD/.env" ]; then
  echo "FAILED  Inventory 2.0 folder not found: not changed"
elif [ -z "$IB" ] || [ ! -x "$IB/node" ]; then
  echo "FAILED  Node 22 of the inventory site not found: not changed"
elif [ -z "$IFL" ] || [ ! -f "$CODE/portals/base-inv.sha256" ]; then
  echo "FAILED  the inventory code is not in the download: not changed"
elif [ -z "$ADM" ] || [ -z "$(getenv "$ADM/.env" OLD_DB_BS)" ] || [ -z "$(getenv "$ADM/.env" OLD_DB_USER)" ]; then
  echo "FAILED  the admin panel has no billing database lines in its .env: Inventory 2.0 not changed"
else
  IDB=$(getenv "$INVD/.env" DB_FILE); case "$IDB" in "") IDB=$INVD/data/inventory.db;; /*) ;; *) IDB=$INVD/$IDB;; esac
  ADB=$(getenv "$ADM/.env" DB_FILE); case "$ADB" in "") ADB=$ADM/data/admin.db;; /*) ;; *) ADB=$ADM/$ADB;; esac
  NEWI=0; BAD=""
  for f in $IFL; do d=$INVD/$f
    [ -f "$d" ] && [ "$(sha "$d")" = "$(sha "$IC/$f")" ] && continue
    # a file there must be one of ours (a version of 29 Oct to 26 Nov)
    NEWI=1; [ ! -f "$d" ] || grep -qxF "$(sha "$d")  12-inventory/$f" "$CODE"/portals/base-*.sha256 || BAD="$BAD $f"
  done
  CH=0; ienv check; K=$(ilast)
  if [ -n "$BAD" ]; then
    echo "STOP    changed on this server by hand:$BAD"
    echo "        Inventory 2.0 is not changed. Send me a screenshot of this."
  elif [ "$NEWI" = 0 ] && [ "$CH" = 0 ] && [ "$K" != none ]; then
    read -r _ KS KF KP KM <<<"$K"
    if [ "$KS" = ok ]; then IV=0; echo "OK      Inventory 2.0 code already new: straight on the billing ($KP Bike Surgeon parts, $KM Moto Lab items)"
    else echo "WARN    Inventory 2.0 code already new, but its last read of the billing did not work: $(ierr)"; echo "        Send me a screenshot of this."; fi
  elif ! { tar -C "$INVD" -czf "$BK/inventory-code.tgz" server public .env && chmod 600 "$BK/inventory-code.tgz" \
      && "$IB/node" --disable-warning=ExperimentalWarning -e 'new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true}).exec("VACUUM INTO \x27"+process.argv[2].replace(/\x27/g,"\x27\x27")+"\x27")' "$IDB" "$BK/inventory.db" \
      && chmod 600 "$BK/inventory.db"; }; then
    echo "FAILED  backup of Inventory 2.0 in $BK: not changed"
  else   # its .env: the billing's database lines, then the new code
    ienv; [ "$(stat -c %U "$INVD/.env")" = "$IU" ] && chmod 600 "$INVD/.env"   # it holds the database password now
    OLDPID=$(pidof_port 3021); T0=$(date +%s%3N); K=none
    iput && irestart || echo "FAILED  copy or restart of Inventory 2.0"
    echo "        waiting for Inventory 2.0 to read the billing (up to 3 minutes; its database copy: $BK/inventory.db)"
    for i in $(seq 1 36); do sleep 5; NEWPID=$(pidof_port 3021); [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] || continue
      K=$(ilast); read -r KT KS _ <<<"$K"; [ "$K" != none ] && [ "$KT" -ge "$T0" ] && [ "$KS" = ok ] && break; done
    read -r KT KS KF KP KM <<<"$K"
    if [ "$K" != none ] && [ "$KT" -ge "$T0" ] && [ "$KS" = ok ] && [ -n "$(pidof_port 3021)" ]; then
      IV=0
      if [ "$KF" = 1 ]; then echo "OK      Inventory 2.0 straight on the billing: $KP Bike Surgeon parts, $KM Moto Lab items, checked every 3 seconds"
      else echo "OK      Inventory 2.0 on the billing, read every minute ($KP Bike Surgeon parts, $KM Moto Lab items)"
        echo "WARN    the quick check did not work: $(ierr)"; echo "        Send me a screenshot of this."; fi
    else
      [ "$K" = none ] || [ "$KT" -lt "$T0" ] && W="it did not read the billing in 3 minutes" || W="it could not read the billing: $(ierr)"
      echo "FAILED  Inventory 2.0: $W. Its code before this update is put back"
      for f in $IFL; do tar -tzf "$BK/inventory-code.tgz" "$f" >/dev/null 2>&1 || rm -f "$INVD/$f"; done
      tar -C "$INVD" -xzf "$BK/inventory-code.tgz"; irestart
    fi
  fi
  if [ $IV = 0 ]; then   # the admin panel's Stock gets the same list from Inventory 2.0 (in steps, a minute or two)
    read -r _ _ _ KP KM <<<"$(ilast)"; A="0 0"
    for i in $(seq 1 36); do A=$(astock); [ "$A" = "$KP $KM" ] && break; sleep 5; done
    if [ "$A" = "$KP $KM" ]; then echo "OK      admin panel Stock: the same $KP Bike Surgeon parts and $KM Moto Lab items"
    else echo "WARN    admin panel Stock has ${A% *} Bike Surgeon and ${A#* } Moto Lab parts so far (Inventory 2.0: $KP and $KM)."
      echo "        It comes in steps: look again in 5 minutes. If it stays different, send me a screenshot of this."; fi
  fi
fi

echo "== 3d. Service floor: the advisors' job cards straight from the billing"
FL=1   # 0 = the Service floor shows the billing's job cards (or already did)
FLD=$(dirof 3026 "$PANEL/portals/06-floor-manager"); FC=$CODE/portals/06-floor-manager; FLM=0
FFL=$( [ -d "$FC/server" ] && cd "$FC" && find server public -type f | sort )
# how the Service floor read the billing last (its new code keeps it): "<ms> <ok|err> <fast 1|0> <job cards> <bookings>" or
# "none"; ferr: why not; fwarn: a part it could not read (the database's answer, nothing secret)
fq() { "$B/node" --disable-warning=ExperimentalWarning -e 'let l=null;try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  l=JSON.parse(d.prepare("SELECT value FROM settings WHERE key=?").get("billing_last").value);d.close()}catch{}const w=process.argv[2];
  if(w==="last")console.log(l?(Date.parse(l.at)||0)+" "+(l.ok?"ok":"err")+" "+(l.fast?1:0)+" "+(l.cards||0)+" "+(l.bookings||0):"none");
  else if(l)console.log(String((w==="err"?l.err||l.sumErr:l.warn)||"").slice(0,200))' "$FLDB" "$1"; }
fput() { local f d; for f in $FFL; do d=$FLD/$f
  install -m 644 -o "$(stat -c %U "$(dirname "$d")")" -g "$(stat -c %G "$(dirname "$d")")" "$FC/$f" "$d" || return 1; done; }
# the admin panel's database lines of the Bike Surgeon billing (read only login), copied as they are (the password is never
# printed); CH=1 when one changed
FLK="OLD_DB_HOST OLD_DB_PORT OLD_DB_USER OLD_DB_PASS OLD_DB_BS OLD_DB_PUBKEY MYSQL_BIN"
fenv() { local k l; for k in $FLK; do l=$(grep "^$k=" "$ADM/.env" | tail -1)
  if [ -n "$l" ]; then grep -qxF -- "$l" "$FLD/.env" && [ "$(grep -c "^$k=" "$FLD/.env")" = 1 ] && continue
    [ "${1:-}" = check ] && { CH=1; continue; }
    { grep -v "^$k=" "$FLD/.env" || true; printf '%s\n' "$l"; } > "$T/env" && cat "$T/env" > "$FLD/.env"; CH=1
  elif grep -q "^$k=" "$FLD/.env"; then CH=1; [ "${1:-}" = check ] && continue
    { grep -v "^$k=" "$FLD/.env" || true; } > "$T/env"; cat "$T/env" > "$FLD/.env"; fi
  rm -f "$T/env"; done; }
# the customer's OK for parts from outside (update 32): the admin panel's database (ADMIN_DB_FILE, the same login runs both)
# and the customer app (APP_API_URL + APP_API_KEY, a key of the app's INTEGRATION_API_KEYS: made here once, never printed);
# check: CH=1 when one is missing; else written, and the app restarts once when its list gets the key (put back if it fails)
PAU=bikesurgeon-api; PAENV=/home/bikesurgeon-api/shared/.env
fpa() { local ab ap u k l n i ANB; [ -f "$PAENV" ] || return 0
  ab=$(getenv "$ADM/.env" DB_FILE); case "$ab" in "") ab=$ADM/data/admin.db;; /*) ;; *) ab=$ADM/$ab;; esac
  [ -f "$ab" ] || return 0
  ap=$(getenv "$PAENV" PORT); [ -n "$ap" ] || ap=3050; u=http://127.0.0.1:$ap; k=$(getenv "$FLD/.env" APP_API_KEY)
  if [ "${1:-}" = check ]; then
    [ "$(getenv "$FLD/.env" ADMIN_DB_FILE)" = "$ab" ] && [ "$(getenv "$FLD/.env" APP_API_URL)" = "$u" ] && [ ${#k} -ge 24 ] \
      && getenv "$PAENV" INTEGRATION_API_KEYS | tr ',' '\n' | grep -qxF -- "$k" || CH=1
    return 0; fi
  [ "$(getenv "$FLD/.env" ADMIN_DB_FILE)" = "$ab" ] || setenv "$FLD/.env" ADMIN_DB_FILE "$ab"
  [ "$(getenv "$FLD/.env" APP_API_URL)" = "$u" ] || setenv "$FLD/.env" APP_API_URL "$u"
  if [ ${#k} -lt 24 ] || ! [[ "$k" =~ ^[A-Za-z0-9]+$ ]]; then
    k=$("$B/node" -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))'); [ ${#k} = 48 ] || return 1
    setenv "$FLD/.env" APP_API_KEY "$k"; fi
  l=$(grep '^INTEGRATION_API_KEYS=' "$PAENV" | tail -1)
  getenv "$PAENV" INTEGRATION_API_KEYS | tr ',' '\n' | grep -qxF -- "$k" && return 0
  n=$(getenv "$PAENV" INTEGRATION_API_KEYS); setenv "$PAENV" INTEGRATION_API_KEYS "${n:+$n,}$k"; chown "$PAU" "$PAENV"; chmod 600 "$PAENV"
  ANB=$(ls -d /home/$PAU/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  paup() { [ -n "$ANB" ] && [ -x "$ANB/pm2" ] && su - "$PAU" -s /bin/bash -c "export PATH=$ANB:\$PATH; pm2 restart bs-app --update-env >/dev/null" || return 1
    for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "$u/health/ready" >/dev/null 2>&1 && return 0; done; return 1; }
  if paup; then echo "OK      the customer app knows the Service floor now (its key is kept only in the two .env files)"; return 0; fi
  { grep -v '^INTEGRATION_API_KEYS=' "$PAENV" || true; [ -z "$l" ] || printf '%s\n' "$l"; } > "$T/env" && cat "$T/env" > "$PAENV"; rm -f "$T/env"
  chown "$PAU" "$PAENV"; chmod 600 "$PAENV"; paup
  echo "FAILED  the customer app did not come up with the Service floor's key: its list is put back. Send me a screenshot of:  su - $PAU -c 'pm2 logs bs-app --lines 30 --nostream'"
  return 1; }
if [ -z "$FLD" ] || [ ! -f "$FLD/server/routes.js" ] || [ ! -f "$FLD/.env" ]; then
  echo "FAILED  Service floor folder not found: not changed"
elif [ -z "$FFL" ] || [ ! -f "$CODE/portals/base-28nov-floor.sha256" ]; then
  echo "FAILED  the Service floor code is not in the download: not changed"
elif [ -z "$ADM" ] || [ -z "$(getenv "$ADM/.env" OLD_DB_BS)" ] || [ -z "$(getenv "$ADM/.env" OLD_DB_USER)" ]; then
  echo "FAILED  the admin panel has no billing database lines in its .env: the Service floor is not changed"
elif [ "$(getenv "$FLD/.env" FLOOR_LIVE)" = 0 ]; then
  FL=0; echo "OK      Service floor: FLOOR_LIVE=0 in its .env, so it stays as it is (not changed)"
else
  FLDB=$(getenv "$FLD/.env" DB_FILE); case "$FLDB" in "") FLDB=$FLD/data/portal.db;; /*) ;; *) FLDB=$FLD/$FLDB;; esac
  NEWF=0; BAD=""
  for f in $FFL; do d=$FLD/$f
    [ -f "$d" ] && [ "$(sha "$d")" = "$(sha "$FC/$f")" ] && continue
    # a file there must be the one of the first install (29 Oct); the other files are new
    NEWF=1; [ ! -f "$d" ] || grep -qxF "$(sha "$d")  06-floor-manager/$f" "$CODE"/portals/base-*.sha256 || BAD="$BAD $f"
  done
  CH=0; fenv check; fpa check; [ -n "$(getenv "$FLD/.env" DEMO_CLOCK)" ] && CH=1; K=$(fq last)
  if [ -n "$BAD" ]; then
    echo "STOP    changed on this server by hand:$BAD"
    echo "        The Service floor is not changed. Send me a screenshot of this."
  elif [ "$NEWF" = 0 ] && [ "$CH" = 0 ] && [ "$K" != none ]; then
    read -r _ KS _ KC KB <<<"$K"
    [ "$KS" = ok ] || for i in $(seq 1 10); do sleep 3; K=$(fq last); read -r _ KS _ KC KB <<<"$K"; [ "$KS" = ok ] && break; done
    if [ "$KS" = ok ]; then FL=0; FLM=1; echo "OK      Service floor code already new: straight on the billing ($KC job cards, $KB online bookings)"
    else echo "WARN    Service floor code already new, but its last read of the billing did not work: $(fq err)"; echo "        Send me a screenshot of this."; fi
  elif ! { tar -C "$FLD" -czf "$BK/floor-code.tgz" server public .env && chmod 600 "$BK/floor-code.tgz" \
      && "$B/node" --disable-warning=ExperimentalWarning -e 'new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true}).exec("VACUUM INTO \x27"+process.argv[2].replace(/\x27/g,"\x27\x27")+"\x27")' "$FLDB" "$BK/floor-portal.db" \
      && chmod 600 "$BK/floor-portal.db"; }; then
    echo "FAILED  backup of the Service floor in $BK: not changed"
  else   # its .env: the billing's database lines and the real clock (a demo clock would make "today" another day), then the new code
    fenv; fpa || true; [ -n "$(getenv "$FLD/.env" DEMO_CLOCK)" ] && setenv "$FLD/.env" DEMO_CLOCK ""
    [ "$(stat -c %U "$FLD/.env")" = "$PU" ] && chmod 600 "$FLD/.env"   # it holds the database password now
    OLDPID=$(pidof_port 3026); T0=$(date +%s%3N); K=none
    fput && restart "$FLD" 3026 || echo "FAILED  copy or restart of the Service floor"
    echo "        waiting for the Service floor to read the billing (up to 3 minutes)"
    for i in $(seq 1 36); do sleep 5; NEWPID=$(pidof_port 3026); [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] || continue
      K=$(fq last); read -r KT KS _ <<<"$K"; [ "$K" != none ] && [ "$KT" -ge "$T0" ] && [ "$KS" = ok ] && break; done
    read -r KT KS KF KC KB <<<"$K"
    # the first read after a start reads everything; the quick check (the checksums) starts with the next round, seconds later
    if [ "$KS" = ok ] && [ "$KF" != 1 ]; then
      for i in $(seq 1 10); do sleep 2; K2=$(fq last); read -r _ KS2 KF2 _ <<<"$K2"
        [ "$KS2" = ok ] && [ "$KF2" = 1 ] && { K=$K2; break; }; [ -n "$(fq err)" ] && break; done
      read -r KT KS KF KC KB <<<"$K"
    fi
    if [ "$K" != none ] && [ "$KT" -ge "$T0" ] && [ "$KS" = ok ] && [ -n "$(pidof_port 3026)" ] && curl -s -m 5 http://127.0.0.1:3026/ | grep -q 'src="live.js'; then
      FL=0; FLM=1
      if [ "$KF" = 1 ]; then echo "OK      Service floor straight on the billing: $KC job cards, $KB online bookings, checked every 3 seconds"
      else echo "OK      Service floor on the billing, read every minute ($KC job cards, $KB online bookings)"
        echo "WARN    the quick check did not work: $(fq err)"; echo "        Send me a screenshot of this."; fi
    else
      [ "$K" = none ] || [ "$KT" -lt "$T0" ] && W="it did not read the billing in 3 minutes" || W="it could not read the billing: $(fq err)"
      [ "$K" != none ] && [ "$KT" -ge "$T0" ] && [ "$KS" = ok ] && W="its new page did not open"
      echo "FAILED  Service floor: $W. Its code before this update is put back"
      for f in $FFL; do tar -tzf "$BK/floor-code.tgz" "$f" >/dev/null 2>&1 || rm -f "$FLD/$f"; done
      tar -C "$FLD" -xzf "$BK/floor-code.tgz"; restart "$FLD" 3026
    fi
  fi
  if [ $FLM = 1 ]; then
    W=$(fq warn); [ -n "$W" ] && { echo "WARN    the Service floor could not read a part of the billing (the job cards still show): $W"; echo "        Send me a screenshot of this."; }
  fi
fi
# in the menu once it is on the billing (PANELS_OFF in the front door .env; the code's list hides it)
if [ $FLM = 1 ]; then
  if grep -q '^PANELS_OFF=' "$FD/.env"; then OFFL=$(getenv "$FD/.env" PANELS_OFF | tr ',' '\n' | grep -vx floor | grep -v '^$' | paste -sd, -)
  else OFFL=maintainer,desk,accounts,counter,spares,supervisor,motolab; fi
  [ "$(getenv "$FD/.env" PANELS_OFF)" = "$OFFL" ] && grep -q '^PANELS_OFF=' "$FD/.env" || { setenv "$FD/.env" PANELS_OFF "$OFFL"; echo "OK      The Service floor goes into the menu (Sharath, Syed Shahid, Yaseen Raza, Sultan, the owners)"; }
fi
# New job card (update 13): on once the billing's job card login is there (bash $ME jobcard)
if [ $FLM = 1 ]; then
  if [ -z "$(getenv "$FLD/.env" JC_DB_USER)" ]; then echo "NEXT    New job card in the Service floor (saved in the billing like the service app, the same WhatsApp + SMS): once,  bash $ME jobcard"
  else NJ=0; for i in $(seq 1 30); do curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"newjc":true' && { NJ=1; break; }; sleep 2; done
    if [ $NJ = 1 ]; then echo "OK      New job card is on in the Service floor"; else echo "WARN    New job card is not on: once more,  bash $ME jobcard"; fi; fi
fi
# the mechanic manager's buttons (update 19): on once the job card login has the old mechanic portal's tables (bash $ME mechanic)
if [ $FLM = 1 ] && [ -n "$(getenv "$FLD/.env" JC_DB_USER)" ]; then
  if [ "$(getenv "$FLD/.env" MECH_WRITE)" != 1 ]; then echo "NEXT    The mechanic manager's buttons in the Service floor (give mechanic and bay, trays, the 3-level check): once,  bash $ME mechanic"
  else MM=0; for i in $(seq 1 30); do curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"mm":true' && { MM=1; break; }; sleep 2; done
    if [ $MM = 1 ]; then echo "OK      The mechanic manager's buttons are on in the Service floor"; else echo "WARN    The mechanic manager's buttons are not on: once more,  bash $ME mechanic"; fi
    # Delete job card for the advisors (11 Dec): the same step, once more
    [ "$(getenv "$FLD/.env" JC_DELETE)" = 1 ] || echo "NEXT    Delete job card for the advisors, Sultan and the owners (Service floor): once,  bash $ME mechanic"; fi
fi
# the pickups (update 20): on once the job card login may confirm and convert online bookings (bash $ME pickup)
if [ $FLM = 1 ] && [ -n "$(getenv "$FLD/.env" JC_DB_USER)" ]; then
  if [ "$(getenv "$FLD/.env" PICK_WRITE)" != 1 ]; then echo "NEXT    The pickups in the Service floor (Rihan accepts a home pickup, the code, the map, Make job card): once,  bash $ME pickup"
  else PK=0; for i in $(seq 1 30); do curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"pk":true' && { PK=1; break; }; sleep 2; done
    if [ $PK = 1 ]; then echo "OK      The pickups are on in the Service floor"; else echo "WARN    The pickups are not on: once more,  bash $ME pickup"; fi; fi
fi
# the customer's OK for parts from outside (update 32): the floor has the admin panel's database, and the app takes its key
# (asked with the key in a private file, so it is never on a command line or printed)
if [ $FLM = 1 ] && [ -f "$PAENV" ]; then
  PA=0; for i in $(seq 1 15); do curl -s -m 3 http://127.0.0.1:3026/healthz | grep -q '"pa":true' && { PA=1; break; }; sleep 2; done
  ( umask 077; printf 'x-api-key: %s\n' "$(getenv "$FLD/.env" APP_API_KEY)" > "$T/hk" )
  HC=$(curl -s -o /dev/null -w '%{http_code}' -m 8 -H @"$T/hk" "$(getenv "$FLD/.env" APP_API_URL)/integration/v1/external-refs?entityType=job_card&system=old_bs&externalId=0" 2>/dev/null); rm -f "$T/hk"
  if [ $PA = 1 ] && [ "$HC" = 200 ]; then echo "OK      Customer approvals are on: Nagaraj > Send for customer approval, the advisors > Customer OK, the customer's app"
  elif [ $PA != 1 ]; then echo "WARN    the Service floor does not read the parts requests of the admin panel yet. Send me a screenshot of this."
  else echo "WARN    the customer app did not take the Service floor's key (answer $HC): the advisors can still mark the customer's yes or no. Send me a screenshot of this."; fi
fi
# a mechanic's wallet (update 34): the admin panel tells the customer app with the Service floor's key (read from its .env at
# each push, so no restart; never printed)
if [ -n "$ADM" ] && [ -f "$ADM/.env" ] && [ -f "$ADM/server/counter.js" ] && [ -n "$FLD" ] && [ -f "$FLD/.env" ]; then
  AU=$(getenv "$FLD/.env" APP_API_URL); AK2=$(getenv "$FLD/.env" APP_API_KEY)
  if [ -n "$AU" ] && [ ${#AK2} -ge 24 ]; then
    [ "$(getenv "$ADM/.env" APP_API_URL)" = "$AU" ] || setenv "$ADM/.env" APP_API_URL "$AU"
    [ "$(getenv "$ADM/.env" APP_API_KEY)" = "$AK2" ] || setenv "$ADM/.env" APP_API_KEY "$AK2"
    echo "OK      a mechanic's wallet goes to the customer app's Profile from the admin panel"
  else echo "NEXT    a mechanic's wallet shows in the customer app once the Service floor has the app's key (this update again)"; fi
  unset AK2
fi
if [ -n "$INVD" ] && [ -f "$INVD/server/stockwrite.js" ] && [ -f "$INVD/.env" ] && [ -z "$(getenv "$INVD/.env" STOCK_DB_USER)" ]; then
  echo "NEXT    Purchase bills straight into the parts list (Ganesh's Approve adds the stock and prices): once,  bash $ME stock"; fi

echo "== 4. Front door: the new code (sign-in page, one screen, Vehicle number page)"
tar -C "$FD" --exclude=./data --exclude=./node_modules -czf "$BK/front-door-code.tgz" . && chmod 600 "$BK/front-door-code.tgz" \
  || { echo "The front door code could not be copied to $BK. Nothing changed."; exit 1; }
# the Vehicle number page reads the billing's job cards: the admin panel's database lines of the Bike Surgeon billing (read
# only login), copied as they are (the password is never printed)
GA=1; FDBK="OLD_DB_HOST OLD_DB_PORT OLD_DB_USER OLD_DB_PASS OLD_DB_BS OLD_DB_PUBKEY MYSQL_BIN"
if [ -n "$ADM" ] && [ -f "$ADM/.env" ] && [ -n "$(getenv "$ADM/.env" OLD_DB_BS)" ]; then
  for k in $FDBK; do l=$(grep "^$k=" "$ADM/.env" | tail -1)
    if [ -n "$l" ]; then grep -qxF -- "$l" "$FD/.env" && [ "$(grep -c "^$k=" "$FD/.env")" = 1 ] && continue
      { grep -v "^$k=" "$FD/.env" || true; printf '%s\n' "$l"; } > "$T/env" && cat "$T/env" > "$FD/.env"
    elif grep -q "^$k=" "$FD/.env"; then { grep -v "^$k=" "$FD/.env" || true; } > "$T/env"; cat "$T/env" > "$FD/.env"; fi
    rm -f "$T/env"; done
  [ "$(stat -c %U "$FD/.env")" = "$PU" ] && chmod 600 "$FD/.env"   # it holds the database password now
else echo "WARN    the admin panel has no billing database lines: the Vehicle number page cannot read the job cards"; fi
# the attendance on panel.bikesurgeon.online/attendance (update 23): the app stays in the billing site's attendance folder (the
# same database); the front door passes /attendance on to it with a key the two share, made here once (ATT_PROXY_KEY in the
# front door's .env, proxy_key in the app's private folder). The app's code (not its face models or photos) comes from GitHub.
ATTW=/home/bikesurgeon-billing/htdocs/billing.bikesurgeon.online/attendance; ATTP=$(dirname "$ATTCFG"); AT=0; AU=$(stat -c %U "$ATTW" 2>/dev/null || true)
if [ -f "$ATTW/lib/boot.php" ] && [ -f "$ATTCFG" ] && [ -f "$CODE/attendance/web/lib/boot.php" ]; then
  AK=$(getenv "$FD/.env" ATT_PROXY_KEY)
  if [ ${#AK} -lt 32 ] || [ "$(cat "$ATTP/proxy_key" 2>/dev/null)" != "$AK" ]; then
    [ ${#AK} -ge 32 ] || AK=$("$B/node" -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')
    ( umask 027; printf '%s\n' "$AK" > "$ATTP/proxy_key" ) && chown "$AU:$AU" "$ATTP/proxy_key" && chmod 640 "$ATTP/proxy_key" \
      && setenv "$FD/.env" ATT_PROXY_KEY "$AK" && { [ "$(stat -c %U "$FD/.env")" != "$PU" ] || chmod 600 "$FD/.env"; } || AT=1
  fi
  if tar -C "$ATTW" --exclude=./models -czf "$BK/attendance-code.tgz" . && chmod 600 "$BK/attendance-code.tgz" \
    && cp -r "$CODE/attendance/web/." "$ATTW/" && chown -R "$AU:$AU" "$ATTW" \
    && find "$ATTW" -type d -exec chmod 755 {} + && find "$ATTW" -type f -exec chmod 644 {} +; then
    echo "OK      attendance: the new code (backup of the old one: $BK/attendance-code.tgz)"
  else AT=1; echo "FAILED  attendance: the new code could not be copied (the old one keeps working)"; fi
  # the Android app (update 25, attendance/app): its own key (web-app/app-mode.js, not a secret) is a shop screen, so the
  # app opens with no login; marking still needs the person's face and the shop's place. Put back on if off.
  APHP="$(command -v php || ls /usr/bin/php8* /usr/bin/php7* 2>/dev/null | sort -V | tail -1)"
  if [ -n "$APHP" ] && "$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $s=$d->prepare("SELECT id FROM kiosk_devices WHERE token_hash=?"); $s->execute([$argv[2]]); $id=$s->fetchColumn();
      if ($id) $d->prepare("UPDATE kiosk_devices SET is_active=1, name=?, created_by=? WHERE id=?")->execute(["Attendance app","app",$id]);
      else $d->prepare("INSERT INTO kiosk_devices (token_hash,name,created_by,created_at,is_active) VALUES (?,?,?,?,1)")->execute([$argv[2],"Attendance app","app",date("Y-m-d H:i:s")]);' \
      "$ATTCFG" f410735e74749e6d178b51093b25ac92578611edb4e370636b112730da96cebd; then
    echo "OK      attendance app (APK): opens the shop screen with no login"
  else AT=1; echo "FAILED  attendance app (APK): its key could not be switched on (the app asks for an admin login until then)"; fi
  # Sam 1 Dec (update 27): the face mark goes at once, like the old black app: the blink check off, once (blink_off_1dec);
  # an owner who turns it on again in Admin > Settings keeps it on
  if [ -n "$APHP" ] && BO=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["blink_off_1dec"]);
      if ($g->fetchColumn() === "1") { $g->execute(["blink_check"]); echo $g->fetchColumn() === "1" ? "blink check on (as the owner set it)" : "no blink needed, the mark goes at once"; exit; }
      $now=date("Y-m-d H:i:s"); $d->prepare("UPDATE system_settings SET setting_value=?, updated_at=? WHERE setting_key=?")->execute(["0",$now,"blink_check"]);
      $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["blink_off_1dec","1",$now]);
      echo "blink check switched off: the mark goes at once, like the old app (Admin > Settings can turn it on)";' "$ATTCFG" 2>&1); then
    echo "OK      attendance: $BO"
  else AT=1; echo "FAILED  attendance: the blink check could not be switched off (${BO:0:160})"; fi
  # Register face again on the shop screen (Sam 2 Dec): Admin > GPS security shows the saved face's photo next to the new one
  # (security_events.photo_saved, added once; without it the row has the new photo only)
  if [ -n "$APHP" ] && SV=$("$APHP" -r '$c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $s=$d->prepare("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?"); $s->execute(["security_events","photo_saved"]);
      if ((int)$s->fetchColumn() > 0) { echo "there"; exit; }
      $d->exec("ALTER TABLE security_events ADD COLUMN photo_saved varchar(255) DEFAULT NULL AFTER photo"); echo "added";' "$ATTCFG" 2>&1); then
    [ "$SV" != added ] || echo "OK      attendance: GPS security keeps the saved face's photo next to a Register face again"
  else AT=1; echo "FAILED  attendance: the column for the saved face's photo could not be added (${SV:0:160}): Register face again shows the new photo only"; fi
  # The owner's incentive Excel of a month (Sam 2 Dec: Admin > Incentives > Owner's sheet) is kept in its own table, made once
  # (the app makes it too the first time; here a failure shows at once)
  if [ -n "$APHP" ] && OS=$("$APHP" -r '$c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $s=$d->prepare("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?"); $s->execute(["incentive_sheets"]);
      if ((int)$s->fetchColumn() > 0) { echo "there"; exit; }
      $d->exec("CREATE TABLE IF NOT EXISTS incentive_sheets (month char(7) NOT NULL, file_name varchar(200) DEFAULT NULL, rows_json longtext NOT NULL, total decimal(12,2) NOT NULL DEFAULT 0, uploaded_by varchar(100) DEFAULT NULL, uploaded_at datetime DEFAULT NULL, PRIMARY KEY (month)) DEFAULT CHARSET=utf8mb4"); echo "added";' "$ATTCFG" 2>&1); then
    [ "$OS" != added ] || echo "OK      attendance: Admin > Incentives can keep the owner's Excel (Owner's sheet)"
  else AT=1; echo "FAILED  attendance: the table for the owner's incentive Excel could not be made (${OS:0:160}): Owner's sheet cannot save"; fi
  # The month's salary sheet as paid (Sam 7 Dec: Admin > Salary > Upload salary sheet; the pay slips show its figures), in its
  # own table, made once (the app makes it too the first time; here a failure shows at once)
  SS=""
  if [ -n "$APHP" ] && SS=$("$APHP" -r '$c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $s=$d->prepare("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?"); $s->execute(["salary_sheets"]);
      if ((int)$s->fetchColumn() > 0) { echo "there"; exit; }
      $d->exec("CREATE TABLE IF NOT EXISTS salary_sheets (month char(7) NOT NULL, file_name varchar(200) DEFAULT NULL, rows_json longtext NOT NULL, uploaded_by varchar(100) DEFAULT NULL, uploaded_at datetime DEFAULT NULL, PRIMARY KEY (month)) DEFAULT CHARSET=utf8mb4"); echo "added";' "$ATTCFG" 2>&1); then
    [ "$SS" != added ] || echo "OK      attendance: Admin > Salary can keep the month's salary sheet (the pay slips show its figures)"
  else AT=1; echo "FAILED  attendance: the table for the salary sheet could not be made (${SS:0:160}): Upload salary sheet cannot save"; fi
  # Staff roles for the org chart (Sam 3 Dec: Staff > Edit > Role, Reports to, Extra roles; Nagaraj = Bike Pharma Supervisor)
  # in their own table, made once (the app makes it too the first time; here a failure shows at once)
  if [ -n "$APHP" ] && SR=$("$APHP" -r '$c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $s=$d->prepare("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?"); $add="there";
      $s->execute(["staff_roles"]); $n=(int)$s->fetchColumn(); $s->closeCursor(); if ($n === 0) { $add="added";
        $d->exec("CREATE TABLE IF NOT EXISTS staff_roles (user_id int(11) NOT NULL, job_role varchar(60) DEFAULT NULL, reports_to varchar(20) DEFAULT NULL, extra_roles text DEFAULT NULL, updated_by varchar(120) DEFAULT NULL, updated_at datetime DEFAULT NULL, PRIMARY KEY (user_id)) DEFAULT CHARSET=utf8mb4"); }
      $s->execute(["org_roles"]); $n=(int)$s->fetchColumn(); $s->closeCursor(); if ($n === 0) { $add="added";
        $d->exec("CREATE TABLE IF NOT EXISTS org_roles (name varchar(60) NOT NULL, added_by varchar(120) DEFAULT NULL, added_at datetime DEFAULT NULL, PRIMARY KEY (name)) DEFAULT CHARSET=utf8mb4"); }
      echo $add;' "$ATTCFG" 2>&1); then
    [ "$SR" != added ] || echo "OK      attendance: staff roles for the org chart (Staff > Edit: Role, Reports to, Extra roles, + New role)"
  else AT=1; echo "FAILED  attendance: the tables for the staff roles could not be made (${SR:0:160}): Staff > Edit cannot save a role"; fi
  # the staff photos on the shop screen (only counted): the old app's photos are files that came with the 17 Nov zip
  PHC=$([ -n "$APHP" ] && "$APHP" -r '$c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $s=$d->prepare("SELECT f.photo FROM face_samples f JOIN users u ON u.id=f.user_id AND u.status=? WHERE f.id IN (SELECT MIN(id) FROM face_samples WHERE photo IS NOT NULL AND photo<>? GROUP BY user_id)");
      $s->execute(["active",""]); $n=0; $m=0; foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $p) { $n++; if (!is_file($argv[2]."/".$p)) $m++; } echo "$n $m";' "$ATTCFG" "$ATTP" 2>/dev/null)
  read -r PHN PHM <<< "$PHC"
  if [ -n "${PHM:-}" ]; then
    if [ "$PHM" = 0 ]; then echo "OK      attendance photos: all $PHN staff photos are on this server"
    else echo "WARN    attendance photos: $PHM of $PHN staff photos are not on this server (faces registered on the old app after 17 Nov): those cards show the first letter"; fi
  fi
  # Incentives (Sam 1 Dec): Admin > Incentives reads the month's job cards, feedback calls and bills from the admin panel
  # (127.0.0.1:3040/api/feed/incentives, only read) with a key the two share, made here once (ATT_FEED_KEY in the admin
  # panel's .env, feed_key in the app's private folder; the admin panel reads its .env again by itself, no restart).
  # Once (inc_setup_1dec): Samiulla (Sameer, mechanic manager) no incentive for now, Mehak the Moto Lab manager, Ganesh the
  # Bike Pharma manager, each only when nobody set an incentive type for them yet.
  if [ -n "$ADM" ] && [ -f "$ADM/.env" ]; then
    FK=$(getenv "$ADM/.env" ATT_FEED_KEY)
    if [ ${#FK} -lt 32 ] || [ "$(cat "$ATTP/feed_key" 2>/dev/null)" != "$FK" ]; then
      [ ${#FK} -ge 32 ] || FK=$("$B/node" -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')
      ( umask 027; printf '%s\n' "$FK" > "$ATTP/feed_key" ) && chown "$AU:$AU" "$ATTP/feed_key" && chmod 640 "$ATTP/feed_key" \
        && setenv "$ADM/.env" ATT_FEED_KEY "$FK" && { [ "$(stat -c %U "$ADM/.env")" != "$PU" ] || chmod 600 "$ADM/.env"; } || { AT=1; FK=""; }
    fi
    if [ ${#FK} -ge 32 ]; then
      ( umask 077; printf 'X-Att-Key: %s\n' "$FK" > "$T/fhdr" )
      FR=$(curl -s -m 90 -H @"$T/fhdr" "http://127.0.0.1:3040/api/feed/incentives?month=$(TZ=Asia/Kolkata date +%Y-%m)" | "$B/node" -e 'let t="";process.stdin.on("data",c=>t+=c).on("end",()=>{
        let o="no answer";try{const d=JSON.parse(t);o=d.ok?"ok "+d.people.mechanic.length+" "+d.people.adviser.length+" "+((d.missing||[]).join(",")||"-")+" "+(d.motolab&&d.motolab.ok?1:0):String(d.error||"no answer").slice(0,160)}catch{}console.log(o)})')
      rm -f "$T/fhdr"; read -r FO FM FA FX FL <<< "$FR"
      if [ "$FO" = ok ]; then echo "OK      incentives: the attendance reads this month's job cards, feedback calls and bills ($FM mechanics, $FA advisors in the billing)"
        [ "$FX" = - ] || echo "WARN    incentives: the admin panel's billing login cannot read: $FX (those parts show 0). Send me a screenshot of this."
        [ "$FL" = 1 ] || echo "WARN    incentives: the Moto Lab bills are not readable now (the Moto Lab sales part waits)"
      else echo "WARN    incentives: the admin panel did not give the numbers yet ($FR): the Incentives page shows attendance only until it does"; fi
    else echo "FAILED  incentives: the key for the billing numbers could not be made"; fi
  else echo "WARN    incentives: the admin panel was not found: the Incentives page shows attendance only"; fi
  # Cover access (Sam 6 Dec): the Service floor asks the attendance who is in the shop today (api/feed.php, only read, only from
  # this server) with the same key: ATT_FEED_KEY in the Service floor's .env too (it reads its .env again by itself, no restart)
  FK=$( [ -n "$ADM" ] && getenv "$ADM/.env" ATT_FEED_KEY )
  if [ ${#FK} -ge 32 ] && [ -n "$FLD" ] && [ -f "$FLD/.env" ]; then
    [ "$(getenv "$FLD/.env" ATT_FEED_KEY)" = "$FK" ] || { setenv "$FLD/.env" ATT_FEED_KEY "$FK" && { [ "$(stat -c %U "$FLD/.env")" != "$PU" ] || chmod 600 "$FLD/.env"; }; }
    ( umask 077; printf 'X-Att-Key: %s\n' "$FK" > "$T/fhdr" )
    CVC=$(curl -sk -m 20 -o /dev/null -w '%{http_code}' --resolve billing.bikesurgeon.online:443:127.0.0.1 -H @"$T/fhdr" -H 'Content-Type: application/json' \
      -X POST -d '{"phones":[]}' https://billing.bikesurgeon.online/attendance/api/feed.php 2>/dev/null)
    rm -f "$T/fhdr"
    if [ "$CVC" = 400 ]; then echo "OK      Cover access: the Service floor reads the attendance (who is in the shop today)"
    else echo "WARN    Cover access: the Service floor cannot read the attendance yet (answer ${CVC:-none}): Sultan can still give a cover, on Sultan's word. Send me a screenshot of this."; fi
  else echo "WARN    Cover access: no attendance key for the Service floor yet: Sultan can still give a cover, on Sultan's word"; fi
  if [ -n "$APHP" ] && IS=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["inc_setup_1dec"]);
      if ($g->fetchColumn() === "1") { echo "types already set (Admin > Staff changes them)"; exit; }
      $out=[]; foreach ([["mechanic","samiulla%","none","no incentive for now"],["motor_lab","meh%k%","motolab_manager","Moto Lab manager"],["bs_pharma_warriors","ganesh%","pharma_manager","Bike Pharma manager"]] as $x) {
        $s=$d->prepare("SELECT id, name FROM users WHERE department=? AND LOWER(name) LIKE ? AND status=? AND (incentive_scheme IS NULL OR incentive_scheme=?)"); $s->execute([$x[0],$x[1],"active",""]);
        foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $u) { $d->prepare("UPDATE users SET incentive_scheme=? WHERE id=?")->execute([$x[2],$u["id"]]); $out[]=$u["name"]." = ".$x[3]; } }
      $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["inc_setup_1dec","1",date("Y-m-d H:i:s")]);
      echo $out ? implode(", ", $out) : "types already set (Admin > Staff changes them)";' "$ATTCFG" 2>&1); then
    echo "OK      incentives: $IS"
  else AT=1; echo "FAILED  incentives: the incentive types could not be set (${IS:0:160})"; fi
  # Once (inc_2dec, Sam 2 Dec 9:35-9:52 IST): no whole-month attendance cut (it was 90%: each part pays what it reached, the
  # attendance part needs 95% of the working days as the sheet), and Sultan the service manager (when nobody set a type for
  # him yet; his target and amount are typed in Admin > Settings > Incentives).
  if [ -n "$APHP" ] && I2=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["inc_2dec"]);
      if ($g->fetchColumn() === "1") { echo "2 Dec setup already done (Admin > Settings and Staff change it)"; exit; }
      $now=date("Y-m-d H:i:s"); $out=[];
      $g2=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g2->execute(["inc_att_gate"]); $v=$g2->fetchColumn();
      if ($v !== false && (float)$v > 0) { $d->prepare("UPDATE system_settings SET setting_value=?, updated_at=? WHERE setting_key=?")->execute(["0",$now,"inc_att_gate"]); $out[]="the ".$v."% whole-month attendance cut is off"; }
      $s=$d->prepare("SELECT id, name FROM users WHERE LOWER(name) LIKE ? AND status=? AND (incentive_scheme IS NULL OR incentive_scheme=?)"); $s->execute(["sultan%","active",""]);
      foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $u) { $d->prepare("UPDATE users SET incentive_scheme=? WHERE id=?")->execute(["service_manager",$u["id"]]); $out[]=$u["name"]." = Service manager"; }
      $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["inc_2dec","1",$now]);
      echo $out ? implode(", ", $out) : "no attendance cut, the service manager type was set before";' "$ATTCFG" 2>&1); then
    echo "OK      incentives: $I2"
  else AT=1; echo "FAILED  incentives: the 2 Dec setup could not run (${I2:0:160})"; fi
  # Once (svc_12l_2dec, Sam 2 Dec 10:14 IST: "target monthly sales target is of bike surgeon is 12 lakh"): the service manager's
  # target ₹12,00,000 when it was saved empty (an unsaved one is ₹12 lakh already); a typed target stays.
  if [ -n "$APHP" ] && I3=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["svc_12l_2dec"]);
      $g2=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g2->execute(["inc_svc_target"]); $v=$g2->fetchColumn();
      if ($g->fetchColumn() === "1") { echo "the service target is Rs ".($v===false||$v===""?"12,00,000":$v)." (Admin > Settings changes it)"; exit; }
      $now=date("Y-m-d H:i:s");
      if ($v !== false && trim((string)$v) === "") $d->prepare("UPDATE system_settings SET setting_value=?, updated_at=? WHERE setting_key=?")->execute(["1200000",$now,"inc_svc_target"]);
      $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["svc_12l_2dec","1",$now]);
      echo "the service target is Rs ".($v===false||trim((string)$v)===""?"12,00,000":$v);' "$ATTCFG" 2>&1); then
    echo "OK      incentives: $I3"
  else AT=1; echo "FAILED  incentives: the service target could not be set (${I3:0:160})"; fi
  # Once (svc_5k_2dec, Sam 2 Dec 10:23 IST, the owner's sheet: the service manager's monthly sales target pays Rs 5,000 at 100%,
  # not valid below 90%): the amount Rs 5,000 when it was saved empty (an unsaved one is Rs 5,000 already); a typed amount stays.
  if [ -n "$APHP" ] && I4=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["svc_5k_2dec"]);
      $g2=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g2->execute(["inc_svc_amount"]); $v=$g2->fetchColumn();
      $a=($v===false||trim((string)$v)==="")?"5,000":$v;
      if ($g->fetchColumn() === "1") { echo "the service manager gets Rs ".$a." at 100% of the target (Admin > Settings changes it)"; exit; }
      $now=date("Y-m-d H:i:s");
      if ($v !== false && trim((string)$v) === "") $d->prepare("UPDATE system_settings SET setting_value=?, updated_at=? WHERE setting_key=?")->execute(["5000",$now,"inc_svc_amount"]);
      $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["svc_5k_2dec","1",$now]);
      echo "the service manager gets Rs ".$a." at 100% of the target, half at 90-99%, max Rs ".number_format(($v===false||trim((string)$v)===""?5000:(float)$v)+3000)." a month";' "$ATTCFG" 2>&1); then
    echo "OK      incentives: $I4"
  else AT=1; echo "FAILED  incentives: the service manager's amount could not be set (${I4:0:160})"; fi
  # Once (inc_hold_4dec, Sam 4 Dec 00:38 IST: "तरुण को इंसेंटिव नहीं आएगा, निश्चला को भी नहीं आएगा"): November's owner's sheet pays
  # Tarun and Nishchala Rs 0 (their rows said HOLD). A November approved before is reopened for it (the owner approves it again).
  if [ -n "$APHP" ] && I6=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["inc_hold_4dec"]);
      if ($g->fetchColumn() === "1") { echo "Tarun and Nishchala get no incentive for November (done before)"; exit; }
      $now=date("Y-m-d H:i:s"); $mark=function () use ($d, $now) { $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["inc_hold_4dec","1",$now]); };
      try { $s=$d->prepare("SELECT rows_json FROM incentive_sheets WHERE month=?"); $s->execute(["2026-11"]); $j=$s->fetchColumn(); } catch (Exception $e) { $j=false; }
      if ($j === false) { $mark(); echo "no owner sheet for November here: nothing to change for Tarun and Nishchala"; exit; }
      $rows=json_decode((string)$j,true); if (!is_array($rows)) { echo "the November sheet could not be read"; exit(1); }
      $who=[]; foreach ($d->query("SELECT id, name FROM users")->fetchAll(PDO::FETCH_ASSOC) as $u) $who[(int)$u["id"]]=(string)$u["name"];
      $first=function ($n) { $w=preg_split("/[^a-z]+/",strtolower((string)$n),-1,PREG_SPLIT_NO_EMPTY); return $w[0]??""; };
      $set=["tarun","nishchala","nishala","nischala","nishcala"]; $hit=[];
      foreach ($rows as $i=>$r) { $u=(int)($r["user_id"]??0); if (in_array($first($r["name"]??""),$set,true) || ($u>0 && in_array($first($who[$u]??""),$set,true))) $hit[]=$i; }
      if (count($hit) > 2) { echo count($hit)." rows of the November sheet look like Tarun or Nishchala, nothing changed: send me a screenshot"; exit(1); }
      if (!$hit) { $mark(); echo "Tarun and Nishchala are not on the November sheet: nothing to change"; exit; }
      $nm=[]; $was=[]; foreach ($hit as $i) { $nm[]=(string)$rows[$i]["name"]; $was[]="Rs ".number_format((float)($rows[$i]["amount"]??0)); $rows[$i]["amount"]=0; }
      $tot=0.0; foreach ($rows as $r) $tot+=(float)($r["amount"]??0);
      $d->beginTransaction(); $re="";
      $st=$d->prepare("SELECT status, approved_by FROM incentive_months WHERE month=?"); $st->execute(["2026-11"]); $m=$st->fetch(PDO::FETCH_ASSOC);
      if ($m && $m["status"]==="approved") { $d->prepare("UPDATE incentive_months SET status=?, approved_by=NULL, approved_at=NULL, snapshot=NULL WHERE month=?")->execute(["draft","2026-11"]);
        $re=" · November was approved by ".preg_replace("/\s*\(.*\)$/","",(string)$m["approved_by"]).": it is reopened for this, approve it again after a look"; }
      $d->prepare("UPDATE incentive_sheets SET rows_json=?, total=? WHERE month=?")->execute([json_encode(array_values($rows),JSON_UNESCAPED_UNICODE),$tot,"2026-11"]);
      $d->prepare("INSERT INTO audit_log (at, who, what, detail) VALUES (?,?,?,?)")->execute([$now,"server update","incentive sheet","2026-11: Rs 0 for ".implode(", ",$nm)." (was ".implode(", ",$was)."; Sam 4 Dec)".($re!==""?"; November reopened":"")]);
      $mark(); $d->commit();
      echo implode(" and ",$nm)." get no incentive for November (was ".implode(", ",$was)."); November now pays Rs ".number_format($tot).$re;' "$ATTCFG" 2>&1); then
    echo "OK      incentives: $I6"
  else AT=1; echo "FAILED  incentives: Tarun and Nishchala could not be taken out of November (${I6:0:160})"; fi
  # Once (face_2dec, Sam 1 Dec 23:24 IST): the face strictness setting. Since 3 Dec (72fb8b4, Sam 8:49 PM: another staff's
  # face marked) the code never goes above 0.50 and checks the face against every staff, so the line says what is used.
  if [ -n "$APHP" ] && FS=$("$APHP" -r 'date_default_timezone_set("Asia/Kolkata"); $c=(include $argv[1])["db"]; $d=new PDO($c["dsn"],$c["user"]??null,$c["pass"]??null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
      $g=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g->execute(["face_2dec"]);
      $g2=$d->prepare("SELECT setting_value FROM system_settings WHERE setting_key=?"); $g2->execute(["face_threshold"]); $v=$g2->fetchColumn();
      $use=number_format(min(($v===false||trim((string)$v)==="")?0.5:(float)$v,0.5),2,".","");
      if ($g->fetchColumn() === "1") { echo "strictness ".$use." (0.50 is the most since 3 Dec; checked against every staff)"; exit; }
      $now=date("Y-m-d H:i:s");
      if ($v === false) $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["face_threshold","0.50",$now]);
      $d->prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?,?,?)")->execute(["face_2dec","1",$now]);
      echo "strictness ".($v===false?"0.50":$use)." (0.50 is the most; checked against every staff)";' "$ATTCFG" 2>&1); then
    echo "OK      attendance face: $FS"
  else AT=1; echo "FAILED  attendance face: the strictness could not be set (${FS:0:160})"; fi
else echo "SKIP    attendance: not found on this server ($ATTW)"; fi
# Find Part (update 31): the front door draws the catalogues' diagrams itself (a PDF page with pdftoppm + pdfinfo, a picture's
# small copy with ImageMagick), kept in its data/fp-cache. Put in once; without them a diagram shows as "No picture".
if command -v pdftoppm >/dev/null && command -v pdfinfo >/dev/null && { command -v magick >/dev/null || command -v convert >/dev/null; }; then
  echo "OK      Find Part: the diagram tools are on this server"
elif command -v apt-get >/dev/null && { DEBIAN_FRONTEND=noninteractive apt-get install -y -qq poppler-utils imagemagick >/dev/null 2>&1 \
    || { DEBIAN_FRONTEND=noninteractive apt-get update -qq >/dev/null 2>&1 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq poppler-utils imagemagick >/dev/null 2>&1; }; } \
    && command -v pdftoppm >/dev/null && command -v pdfinfo >/dev/null; then
  echo "OK      Find Part: the diagram tools put in (poppler-utils, imagemagick)"
else echo "WARN    Find Part: the diagram tools could not be put in, so diagrams show as No picture. Once:  apt install -y poppler-utils imagemagick"; fi
# the customer app's database for the owners (update 33): the App database page (owners only: the menu's own name > App
# database, or panel.bikesurgeon.online/appdb) signs in to the app's PostgreSQL as bs_appdb, a login that reads and changes
# rows but never changes or drops the app's tables (its password is made here once, kept only in the front door's .env, never
# printed). The app's database is copied first, then every night in the 02:00 IST hour to /root/app-db-backups (newest 7).
APENV=/home/bikesurgeon-api/shared/.env; ABK=/root/app-db-backups; ABS=/root/bs-app-db-backup.sh; ACR=/etc/cron.d/bs-app-db-backup
appdb() { local a h port db own pw ps n kv f
  [ -f "$APENV" ] || { echo "SKIP    App database: the customer app is not on this server"; return 0; }
  a=$(grep '^DATABASE_URL=' "$APENV" | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r' | "$B/node" -e 'let t="";process.stdin.on("data",c=>t+=c).on("end",()=>{try{const u=new URL(t.trim());
    console.log([u.hostname,u.port||"5432",decodeURIComponent(u.pathname.slice(1)),decodeURIComponent(u.username)].join(" "))}catch{}})')
  read -r h port db own <<< "$a"
  case "$h" in 127.0.0.1|localhost|::1|"[::1]") ;; *) echo "SKIP    App database: the app's database is not on this server"; return 0;; esac
  [[ "$port" =~ ^[0-9]+$ && "$db" =~ ^[A-Za-z0-9_]+$ && "$own" =~ ^[A-Za-z0-9_]+$ ]] || { echo "FAILED  App database: the app's DATABASE_URL could not be read"; return 1; }
  ps=$(command -v psql) && command -v pg_dump >/dev/null && command -v runuser >/dev/null || { echo "FAILED  App database: psql / pg_dump are not on this server"; return 1; }
  pgr() { (cd / && runuser -u postgres -- "$ps" -X -v ON_ERROR_STOP=1 -qtA -p "$port" -d "$db" "$@"); }
  [ "$(pgr -c 'SELECT 1' 2>/dev/null)" = 1 ] || { echo "FAILED  App database: PostgreSQL did not answer (as postgres)"; return 1; }
  # the copies: cron starts the script every hour, it copies only in the 02:00 IST hour (whatever the server's clock); one now
  { echo '#!/bin/sh'
    echo "# The customer app's database ($db), copied by cron ($ACR) every night in the 02:00 IST hour;"
    echo "# made by bash /root/bs-erp-update.sh. The newest 7 copies stay in $ABK.   sh $ABS now   copies at once."
    echo 'set -u'
    echo '[ "${1:-}" = now ] || [ "$(TZ=Asia/Kolkata date +%H)" = 02 ] || exit 0'
    echo "D=$ABK; P=$port; N=$db"
    echo 'umask 077; mkdir -p "$D" && cd / || exit 1'
    echo 'F="$D/app-db-$(TZ=Asia/Kolkata date +%Y%m%d-%H%M).dump"'
    echo 'if runuser -u postgres -- pg_dump -Fc -p "$P" "$N" > "$F.part" 2>> "$D/errors.log" && [ -s "$F.part" ]; then mv -f "$F.part" "$F"'
    echo '  ls -1t "$D"/app-db-*.dump | tail -n +8 | while read -r f; do rm -f -- "$f"; done'
    echo 'else rm -f -- "$F.part"; echo "$(date) the copy did not work" >> "$D/errors.log"; exit 1; fi'; } > "$ABS.new" \
    && chmod 700 "$ABS.new" && mv -f "$ABS.new" "$ABS"
  if [ -d "${ACR%/*}" ]; then printf '%s\n' "# the customer app's database, copied every night (02:00 IST hour): made by bash /root/bs-erp-update.sh" \
      "30 * * * * root $ABS" > "$ACR" && chmod 644 "$ACR"
  else echo "WARN    App database: no cron on this server, so no nightly copy (only the one now)"; fi
  if sh "$ABS" now && f=$(ls -1t "$ABK"/app-db-*.dump 2>/dev/null | head -1) && [ -s "$f" ]; then
    echo "OK      App database: copied now to $f ($(du -h "$f" | cut -f1)); then every night at 2 AM IST, the newest 7 kept"
  else echo "FAILED  App database: the copy did not work, so its page is not switched on. Send me a screenshot of:  tail -5 $ABK/errors.log"; return 1; fi
  # the page's own login: rows only (made once; the same password again on the next update)
  pw=$(getenv "$FD/.env" APPDB_PASS)
  [ "$(getenv "$FD/.env" APPDB_USER)" = bs_appdb ] && [[ "$pw" =~ ^[0-9a-f]{48}$ ]] || pw=$("$B/node" -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))')
  [[ "$pw" =~ ^[0-9a-f]{48}$ ]] || { echo "FAILED  App database: no password could be made"; return 1; }
  ( umask 077; { echo "SELECT 'CREATE ROLE bs_appdb LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bs_appdb') \\gexec"
    echo "ALTER ROLE bs_appdb WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10 PASSWORD '$pw';"
    echo "GRANT CONNECT ON DATABASE \"$db\" TO bs_appdb; GRANT USAGE ON SCHEMA public TO bs_appdb;"
    echo "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO bs_appdb;"
    echo "GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO bs_appdb;"
    echo "ALTER DEFAULT PRIVILEGES FOR ROLE \"$own\" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bs_appdb;"
    echo "ALTER DEFAULT PRIVILEGES FOR ROLE \"$own\" IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO bs_appdb;"; } > "$T/appdb.sql" )
  pgr < "$T/appdb.sql" > "$T/appdb.out" 2>&1; n=$?; rm -f "$T/appdb.sql"
  [ $n = 0 ] || { echo "FAILED  App database: its login could not be made ($(grep -m1 -E 'ERROR|FATAL' "$T/appdb.out" | sed "s/$pw/(password)/g" | head -c 200))"; return 1; }
  n=$(PGPASSWORD="$pw" PGCONNECT_TIMEOUT=5 "$ps" -X -qtA -h 127.0.0.1 -p "$port" -U bs_appdb -d "$db" \
    -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND has_table_privilege(format('%I.%I', schemaname, tablename), 'UPDATE')" 2>/dev/null)
  [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -gt 0 ] || { echo "FAILED  App database: its login does not sign in"; return 1; }
  for kv in "APPDB_HOST=127.0.0.1" "APPDB_PORT=$port" "APPDB_NAME=$db" "APPDB_USER=bs_appdb" "APPDB_PASS=$pw" "PSQL_BIN=$ps"; do
    [ "$(getenv "$FD/.env" "${kv%%=*}")" = "${kv#*=}" ] || setenv "$FD/.env" "${kv%%=*}" "${kv#*=}"; done
  [ "$(stat -c %U "$FD/.env")" != "$PU" ] || chmod 600 "$FD/.env"
  echo "OK      App database: $n tables, for the owners (menu: your name > App database, or panel.bikesurgeon.online/appdb)"; }
appdb || true
# B) the app's bridge takes out a job card or booking deleted in the shop's database (BRIDGE_PRUNE=on in the app's .env;
# app-backend/src/bridge/prune.ts: checked every 5 minutes, gone when two checks miss it, never one with a bill or wallet
# money, nothing when many are missing at once). The app restarts once when it is switched on; if it does not come up, put back.
aprune() { local l ap ab u=${PAU:-bikesurgeon-api}
  [ -f "$APENV" ] || return 0
  [ "$(getenv "$APENV" BRIDGE)" = on ] || { echo "SKIP    App: its link to the shop (BRIDGE) is off, so nothing is taken out of the app"; return 0; }
  if [ "$(getenv "$APENV" BRIDGE_PRUNE)" = on ]; then echo "OK      App: a job card or booking deleted in the shop goes from the app too (checked every 5 minutes)"; return 0; fi
  l=$(grep '^BRIDGE_PRUNE=' "$APENV" | tail -1)
  setenv "$APENV" BRIDGE_PRUNE on; chown "$u" "$APENV"; chmod 600 "$APENV"
  ap=$(getenv "$APENV" PORT); [ -n "$ap" ] || ap=3050
  ab=$(ls -d /home/$u/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  aup() { [ -n "$ab" ] && [ -x "$ab/pm2" ] && su - "$u" -s /bin/bash -c "export PATH=$ab:\$PATH; pm2 restart bs-app --update-env >/dev/null" || return 1
    for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "http://127.0.0.1:$ap/health/ready" >/dev/null 2>&1 && return 0; done; return 1; }
  if aup; then echo "OK      App: a job card or booking deleted in the shop now goes from the app too (checked every 5 minutes; never one with a bill)"; return 0; fi
  { grep -v '^BRIDGE_PRUNE=' "$APENV" || true; [ -z "$l" ] || printf '%s\n' "$l"; } > "$T/env" && cat "$T/env" > "$APENV"; rm -f "$T/env"
  chown "$u" "$APENV"; chmod 600 "$APENV"; aup
  echo "FAILED  App: it did not come up with BRIDGE_PRUNE=on, so it is put back. Send me a screenshot of:  su - $u -c 'pm2 logs bs-app --lines 30 --nostream'"
  return 1; }
aprune || true
# the customer app's Add vehicle > Find asks VR Garage through the front door (Sam 6 Dec): a key of its own, made here once and
# kept only in the front door's and the app's .env (never printed); the front door reads it when it starts (below)
AV=0; AVK=$(getenv "$FD/.env" APP_VEHICLE_KEY)
if [ ${#AVK} -lt 24 ] || ! [[ "$AVK" =~ ^[A-Za-z0-9]+$ ]]; then
  AVK=$("$B/node" -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))')
  if [ ${#AVK} = 48 ]; then setenv "$FD/.env" APP_VEHICLE_KEY "$AVK"; else AVK=""; fi
fi
OLDPID=$(pidof_port 3022); T0=$(date +%s%3N)
cp -r "$CODE/front-door/." "$FD/" && chown -R "$PU:" "$FD/server" "$FD/public" "$FD/tools" "$FD/tests" "$FD/package.json" "$FD/README.md"
su - "$PU" -c "$NODE; cd $PANEL && npx pm2 restart front-door >/dev/null" || echo "FAILED  restart of the front door"
UP=0; for i in $(seq 1 30); do NEWPID=$(pidof_port 3022)
  if [ -n "$NEWPID" ] && [ "$NEWPID" != "$OLDPID" ] && curl -s -m 3 http://127.0.0.1:3022/__gate/login | grep -q 'Mobile number or email'; then UP=1; break; fi; sleep 1; done
if [ $UP != 1 ]; then
  echo "FAILED  the new front door did not start: the old one is put back. Logins not changed."
  tar -C "$FD" -xzf "$BK/front-door-code.tgz" && chown -R "$PU:" "$FD/server" "$FD/public" "$FD/tools"
  su - "$PU" -c "$NODE; cd $PANEL && npx pm2 restart front-door >/dev/null"
  echo "Send me a screenshot of this."; exit 1
fi
echo "OK      front door restarted with the new code"
# ... then the app's .env gets the front door's address + that key and the app restarts once (put back if it does not come up).
# The check asks for a half number: the front door answers it without asking VR Garage (nothing is paid).
appvr() { local u=${PAU:-bikesurgeon-api} fp url l1 l2 ap ab code
  [ -f "$APENV" ] || return 0
  [ -n "$AVK" ] || { echo "FAILED  App Find (VR Garage): no key could be made for it. Send me a screenshot of this."; return 1; }
  fp=$(getenv "$FD/.env" PORT); [ -n "$fp" ] || fp=3022; url=http://127.0.0.1:$fp/__gate/app-vehicle
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 -H "Authorization: Bearer $AVK" "$url?registration=KA1&who=check" 2>/dev/null)
  [ "$code" = 404 ] || { echo "FAILED  App Find (VR Garage): the front door did not take its key (answer $code). Send me a screenshot of this."; return 1; }
  if [ "$(getenv "$APENV" VEHICLE_LOOKUP_URL)" = "$url" ] && [ "$(getenv "$APENV" VEHICLE_LOOKUP_TOKEN)" = "$AVK" ]; then
    echo "OK      App: Add vehicle > Find asks VR Garage (each number once, only the bike, never the owner)"; return 0; fi
  l1=$(grep '^VEHICLE_LOOKUP_URL=' "$APENV" | tail -1); l2=$(grep '^VEHICLE_LOOKUP_TOKEN=' "$APENV" | tail -1)
  setenv "$APENV" VEHICLE_LOOKUP_URL "$url"; setenv "$APENV" VEHICLE_LOOKUP_TOKEN "$AVK"; chown "$u" "$APENV"; chmod 600 "$APENV"
  ap=$(getenv "$APENV" PORT); [ -n "$ap" ] || ap=3050
  ab=$(ls -d /home/$u/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
  vup() { [ -n "$ab" ] && [ -x "$ab/pm2" ] && su - "$u" -s /bin/bash -c "export PATH=$ab:\$PATH; pm2 restart bs-app --update-env >/dev/null" || return 1
    for i in $(seq 1 30); do sleep 2; curl -fsS -m 3 "http://127.0.0.1:$ap/health/ready" >/dev/null 2>&1 && return 0; done; return 1; }
  if vup; then echo "OK      App: Add vehicle > Find now asks VR Garage (each number once, only the bike, never the owner)"; return 0; fi
  { grep -v '^VEHICLE_LOOKUP_\(URL\|TOKEN\)=' "$APENV" || true; [ -z "$l1" ] || printf '%s\n' "$l1"; [ -z "$l2" ] || printf '%s\n' "$l2"; } > "$T/env" && cat "$T/env" > "$APENV"; rm -f "$T/env"
  chown "$u" "$APENV"; chmod 600 "$APENV"; vup
  echo "FAILED  App: it did not come up with the VR Garage link, so it is put back. Send me a screenshot of:  su - $u -c 'pm2 logs bs-app --lines 30 --nostream'"
  return 1; }
appvr || AV=1
# the attendance on the panel link, checked through this server's web server the way a phone opens it (the page and the
# app's own answer); only then the old link (billing.bikesurgeon.online/attendance) opens the new one (moved.json)
if [ -f "$ATTW/lib/boot.php" ] && [ -n "$AU" ] && [ -n "$(getenv "$FD/.env" ATT_PROXY_KEY)" ]; then
  AH=$(curl -s -m 20 --resolve panel.bikesurgeon.online:443:127.0.0.1 https://panel.bikesurgeon.online/attendance/ 2>/dev/null | grep -c 'Bike Surgeon Attendance')
  AA=$(curl -s -m 20 --resolve panel.bikesurgeon.online:443:127.0.0.1 -H 'X-App: bs-att' 'https://panel.bikesurgeon.online/attendance/api/kiosk.php?a=list' 2>/dev/null | grep -c '"ok"')
  # Sam 16 Dec 1:15 PM IST (FAILED here on every update since 30 Nov while the attendance worked): this server's web server does
  # not answer itself on 127.0.0.1:443 for the panel's name, so the panel's own front door (behind it) is asked straight
  FDP=$(getenv "$FD/.env" PORT); [ -n "$FDP" ] || FDP=3022
  if [ "$AH" = 0 ] || [ "$AA" = 0 ]; then
    AH=$(curl -s -m 20 -H 'Host: panel.bikesurgeon.online' -H 'X-Forwarded-Proto: https' "http://127.0.0.1:$FDP/attendance/" 2>/dev/null | grep -c 'Bike Surgeon Attendance')
    AA=$(curl -s -m 20 -H 'Host: panel.bikesurgeon.online' -H 'X-Forwarded-Proto: https' -H 'X-App: bs-att' "http://127.0.0.1:$FDP/attendance/api/kiosk.php?a=list" 2>/dev/null | grep -c '"ok"')
  fi
  if [ "$AH" != 0 ] && [ "$AA" != 0 ]; then
    printf '{"to":"https://panel.bikesurgeon.online"}\n' > "$ATTW/moved.json" && chown "$AU:$AU" "$ATTW/moved.json" && chmod 644 "$ATTW/moved.json"
    echo "OK      Attendance on https://panel.bikesurgeon.online/attendance/ (shop screen), /attendance/me/ (staff), /attendance/admin/ (admin)"
    echo "        The old link (billing.bikesurgeon.online/attendance) opens the new one. A screen still on the old link asks an"
    echo "        admin login once there (Turn on this screen). The attendance app already opens the new link."
  else AT=1; rm -f "$ATTW/moved.json"
    echo "FAILED  Attendance on the panel link did not answer (page $AH, app $AA): the old link keeps working. Send me a screenshot of this."; fi
fi
# the attendance's Android app (update 24, attendance/app): the site names the app and the key it is signed with in
# /.well-known/assetlinks.json (the web server serves that path from the site folder; the front door answers it too)
if mkdir -p "$PANEL/.well-known" && "$B/node" -e 'process.stdout.write(require(process.argv[1]).ASSETLINKS)' "$FD/server/attendance.js" > "$PANEL/.well-known/assetlinks.json.new" \
  && [ -s "$PANEL/.well-known/assetlinks.json.new" ] && mv -f "$PANEL/.well-known/assetlinks.json.new" "$PANEL/.well-known/assetlinks.json" \
  && chown "$PU:" "$PANEL/.well-known" "$PANEL/.well-known/assetlinks.json" && chmod 755 "$PANEL/.well-known" && chmod 644 "$PANEL/.well-known/assetlinks.json" \
  && { curl -s -m 10 --resolve panel.bikesurgeon.online:443:127.0.0.1 https://panel.bikesurgeon.online/.well-known/assetlinks.json 2>/dev/null | grep -q 'com.bikesurgeon.attendance' \
    || curl -s -m 10 -H 'Host: panel.bikesurgeon.online' "http://127.0.0.1:${FDP:-3022}/.well-known/assetlinks.json" 2>/dev/null | grep -q 'com.bikesurgeon.attendance'; }; then
  echo "OK      Attendance app (APK): panel.bikesurgeon.online names it"
else rm -f "$PANEL/.well-known/assetlinks.json.new"
  echo "WARN    Attendance app (APK): panel.bikesurgeon.online/.well-known/assetlinks.json did not answer (the app works without it)"; fi
if [ -z "$(getenv "$FD/.env" BP_CAT_KEY)" ]; then echo "NEXT    Catalogue (all Bike Pharma catalogues in the menu, with Bike Surgeon's stock): once,  bash $ME catalogue"
else CR=$(catprobe); if [ "$CR" = ok ]; then echo "OK      Catalogue: bikepharma.com takes Bike Surgeon's key (all its catalogues are in the menu)"; else echo "NEXT    Catalogue: $CR"; fi; fi
# the Vehicle number page: its first read of the billing's job cards (front door database, kv gaadi_last)
FDB=$(getenv "$FD/.env" DB_FILE); case "$FDB" in "") FDB=$FD/data/front.db;; /*) ;; *) FDB=$FD/$FDB;; esac
glast() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  const r=d.prepare("SELECT v FROM kv WHERE k=?").get("gaadi_last");d.close();const l=JSON.parse(r.v);
  console.log((l.at||0)+" "+(l.on?1:0)+" "+(l.ok?"ok":"err")+" "+(l.cards||0)+" "+(l.plates||0)+" "+(l.vr?1:0))}catch{console.log("none")}' "$FDB"; }
gerr() { "$B/node" --disable-warning=ExperimentalWarning -e 'try{const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});
  console.log(String(JSON.parse(d.prepare("SELECT v FROM kv WHERE k=?").get("gaadi_last").v).err||"").slice(0,160))}catch{}' "$FDB"; }
G=none; for i in $(seq 1 30); do G=$(glast); read -r GT _ <<<"$G"; [ "$G" != none ] && [ "$GT" -ge "$T0" ] && break; G=none; sleep 2; done
read -r _ GO GS GC GP GV <<<"$G"
if [ "$G" = none ]; then echo "FAILED  Vehicle number page: it did not read the billing's job cards in a minute. Send me a screenshot of this."
elif [ "$GO" != 1 ]; then echo "FAILED  Vehicle number page: no billing database lines in the front door's .env. Send me a screenshot of this."
elif [ "$GS" != ok ]; then echo "FAILED  Vehicle number page: the billing's job cards could not be read: $(gerr)"; echo "        Send me a screenshot of this."
else GA=0; echo "OK      Vehicle number page: $GC job cards of the billing read ($GP vehicles), new ones within 5 seconds"
  if [ "$GV" = 1 ]; then echo "OK      VR Garage is connected"
  else echo "NEXT    VR Garage is not connected yet. Once, to type its login (mobile number) and password:  bash $ME vrgarage"; fi
fi

N=0
if [ $RUN_NAMES = 1 ]; then
  echo "== 5. Name-wise logins (backup first: $BK)"
  (cd "$FD" && "$B/node" --env-file=.env --disable-warning=ExperimentalWarning tools/name-logins.js --people "$T/people.json" --dirs "$T/dirs.json" --out "$OUT" --backup "$BK"); N=$?
fi
rm -rf "$T"

echo "== 6. Check of every login"
check; C=$?

echo
if [ $RUN_NAMES = 1 ]; then
  case $N in
    0|2) echo "New passwords and PINs (if any): $OUT   (see them with:  cat $OUT )"
         echo "Send each person ONLY their own part. Never post this file or a photo of it in a chat."
         echo "The older logins keep working. When everyone uses the new one:  bash $ME old-off";;
    1) echo "The logins were NOT changed (see the STOP line above). Only the front door code is new.";;
    *) echo "The logins were NOT changed: an error put everything back (see the FAILED line above).";;
  esac
  echo "Backup: $BK   (undo:  bash $ME undo )"
else
  echo "Logins not changed: everyone keeps their password and PIN. Front door code backup: $BK"
fi
# Sam 16 Dec: the shop server takes the same new code by itself (at once when it is linked, else when it is linked again)
if [ -f /root/.bs-shop.env ] && [ -f /root/.ssh/id_ed25519 ]; then
  if timeout 600 ssh -o BatchMode=yes -o ConnectTimeout=8 -p 4222 root@127.0.0.1 "bs-shop code" >/dev/null 2>&1; then echo "OK      shop server: the same new code"
  else echo "OK      shop server not linked right now: it takes the new code by itself when it is linked again"; fi
fi
[ $N = 0 ] && [ $C = 0 ] && [ $MISS = 0 ] && [ $ML = 0 ] && [ $CS = 0 ] && [ $IV = 0 ] && [ $FL = 0 ] && [ $GA = 0 ] && [ $AT = 0 ] && [ $AV = 0 ] && echo "All done." || echo "Something failed: send me a screenshot of this (it shows no passwords)."
