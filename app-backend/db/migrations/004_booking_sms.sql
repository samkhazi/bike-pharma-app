-- Version 4 (30 Nov 2026): the customer's "booking successful" SMS for each new app booking, sent once by the worker.
-- Only adds a table; nothing that versions 1 to 3 do changes.
CREATE TABLE booking_sms (
  job_card_id     uuid PRIMARY KEY REFERENCES job_cards (id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz,
  booking_number  text,
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error      text
);
