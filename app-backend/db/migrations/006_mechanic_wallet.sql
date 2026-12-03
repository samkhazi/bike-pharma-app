-- Version 6 (3 Dec 2026): a mechanic's wallet from the shop's ERP. When a mechanic brings a customer to the counter, the
-- customer pays the MRP and the mechanic's discount goes to this wallet, for parts at the counter only (never cash). The ERP
-- keeps the wallet and sends all of it here on every change (PUT /integration/v1/mechanic-wallets/{phone}); the app only
-- shows it to the mechanic who signs in with that mobile. Only adds a table; nothing that versions 1 to 5 do changes.
CREATE TABLE mechanic_wallets (
  phone      text PRIMARY KEY,
  name       text NOT NULL DEFAULT '',
  shop       text NOT NULL DEFAULT '',
  status     text NOT NULL CHECK (status IN ('waiting', 'verified', 'blocked')),
  balance    numeric(12,2) NOT NULL DEFAULT 0,
  entries    jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
