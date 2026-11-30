-- Version 5 (30 Nov 2026): the customer's booking WhatsApp, one message per app booking and kind, sent by the worker through
-- a SmartPing API campaign: 'booked' when it is made, 'cancelled' when it is cancelled (a booking cancelled before its
-- 'booked' message went gets neither). Only adds a table; nothing that versions 1 to 4 do changes.
CREATE TABLE booking_whatsapp (
  job_card_id     uuid NOT NULL REFERENCES job_cards (id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('booked', 'cancelled')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz,
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error      text,
  PRIMARY KEY (job_card_id, kind)
);
CREATE INDEX booking_whatsapp_due ON booking_whatsapp (next_attempt_at) WHERE sent_at IS NULL;
