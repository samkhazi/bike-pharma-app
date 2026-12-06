-- Version 7 (6 Dec 2026): the customer's own bike as a real photo in My Garage. Each bike (brand, model, colour, year) is looked
-- for once on BikeWale; the cut-out photo is kept here and every customer with the same bike gets this copy, so BikeWale is
-- not asked again. "none" rows remember that there was no photo (looked for again after 7 days or a better finder). One copy
-- of each image: two bikes with the same photo share its file. Only adds tables; nothing that versions 1 to 6 do changes.
CREATE TABLE bike_photo_files (
  file       text PRIMARY KEY CHECK (file ~ '^[0-9a-f]{32}\.webp$'),
  mime       text NOT NULL,
  image      bytea NOT NULL,
  bytes      integer NOT NULL,
  width      integer NOT NULL,
  height     integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bike_photos (
  key            text PRIMARY KEY,
  make           text NOT NULL,
  model          text NOT NULL,
  colour         text NOT NULL DEFAULT '',
  make_year      integer,
  status         text NOT NULL CHECK (status IN ('found', 'none')),
  file           text REFERENCES bike_photo_files (file),
  source_url     text,
  source_page    text,
  source_colour  text,
  exact_colour   boolean,
  why            text,
  finder_version integer NOT NULL,
  checked_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'found') = (file IS NOT NULL))
);
