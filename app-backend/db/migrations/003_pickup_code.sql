-- Version 3 (30 Nov 2026): app bookings followed in the workshop's pickup flow.
-- The pickup person accepts a home pickup on the Service floor: the app shows who is coming and the 4-digit pickup code.
-- Only adds columns; nothing that version 1 or 2 does changes.
ALTER TABLE job_cards
  ADD COLUMN pickup_code text,
  ADD COLUMN pickup_person text;

-- What the bridge last saw of an app booking in the old site's booking list (a_service_bookings.status).
ALTER TABLE bridge_booking_requests
  ADD COLUMN old_status text,
  ADD COLUMN followed_at timestamptz;
