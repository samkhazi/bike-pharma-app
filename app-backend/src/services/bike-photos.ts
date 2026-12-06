import { createHash } from "node:crypto";
import { bikewaleBrand, FINDER_VERSION } from "../bikewale.js";
import type { Config } from "../config.js";
import { many, one, tx, type Db, type Queryable } from "../db.js";
import { describeError } from "../errors.js";
import type { Providers } from "../providers.js";

/**
 * My Garage shows the customer's own bike as a real photo (Sam, 6 Dec 2026). Each bike (brand, model, colour, year) is looked
 * for once on BikeWale and the cut-out photo is kept in the database; every customer with the same bike gets the saved copy.
 */
export type BikeRef = { make: string; model: string; colourName: string | null; makeYear: number | null };
export type PhotoAnswer = { status: "ready" | "none" | "pending"; photoUrl: string | null };

const DAY = 86_400_000;
const NONE: PhotoAnswer = { status: "none", photoUrl: null };
const PENDING: PhotoAnswer = { status: "pending", photoUrl: null };

const tidy = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ");
/** "Colour not set" (what the app shows without a colour) is no colour. */
const colourOf = (bike: BikeRef) => (bike.colourName && !/^colou?r not set$/i.test(tidy(bike.colourName)) ? tidy(bike.colourName).slice(0, 40) : "");

/** One bike: brand | model | colour | year, in lower case, so the same bike typed by two customers is one bike. */
export const photoKey = (bike: BikeRef) => [bike.make, bike.model, colourOf(bike), bike.makeYear ?? ""].map((part) => tidy(part).toLowerCase()).join("|");
/** The photo's address on this API (the app puts the server in front). */
export const photoPath = (file: string) => `/v1/bike-photos/${file}`;

/** The saved photo of each bike, without asking BikeWale: key -> address. */
export async function savedPhotos(db: Queryable, bikes: BikeRef[]) {
  const keys = [...new Set(bikes.map(photoKey))];
  const rows = keys.length
    ? await many<{ key: string; file: string }>(db, "SELECT key, file FROM bike_photos WHERE key = ANY($1) AND status = 'found'", [keys])
    : [];
  return new Map(rows.map((row) => [row.key, photoPath(row.file)]));
}

export async function photoFile(db: Queryable, file: string) {
  if (!/^[0-9a-f]{32}\.webp$/.test(file)) return null;
  return (await one<{ mime: string; image: Buffer }>(db, "SELECT mime, image FROM bike_photo_files WHERE file = $1", [file])) ?? null;
}

type Row = { status: "found" | "none"; file: string | null; finder_version: number; checked_at: string };

/**
 * The saved photo when there is one, else one search on BikeWale: at most two at a time and one per bike. A bike without a
 * photo is looked for again after 7 days (or with a better finder); when BikeWale does not answer, nothing is remembered and
 * that bike waits 10 minutes. A photo found once stays, even when a newer finder finds none.
 */
export function createBikePhotos(db: Db, config: Config, providers: Pick<Providers, "bikePhotos">) {
  const busy = new Map<string, Promise<PhotoAnswer>>();
  const resting = new Map<string, number>();
  const waiting: (() => void)[] = [];
  let running = 0;
  const inTurn = async <T>(job: () => Promise<T>) => {
    while (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await job();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };

  async function search(key: string, bike: BikeRef): Promise<PhotoAnswer> {
    const row = await one<Row>(db, "SELECT status, file, finder_version, checked_at FROM bike_photos WHERE key = $1", [key]);
    const kept: PhotoAnswer | null = row?.status === "found" && row.file ? { status: "ready", photoUrl: photoPath(row.file) } : null;
    if (kept && row!.finder_version >= FINDER_VERSION) return kept;
    if (row?.status === "none" && row.finder_version >= FINDER_VERSION && Date.now() - Date.parse(row.checked_at) < 7 * DAY) return NONE;
    if (config.BIKE_PHOTOS === "off" || !bikewaleBrand(bike.make) || (resting.get(key) ?? 0) > Date.now()) return kept ?? NONE;
    const colour = colourOf(bike);
    const result = await inTurn(() => providers.bikePhotos.find({ make: tidy(bike.make), model: tidy(bike.model), colour, year: bike.makeYear }));
    const fields = [key, tidy(bike.make).slice(0, 60), tidy(bike.model).slice(0, 60), colour, bike.makeYear ?? null, FINDER_VERSION];
    if ("none" in result) {
      if (result.trouble) {
        resting.set(key, Date.now() + 10 * 60_000);
        return kept ?? NONE;
      }
      await db.query(
        `INSERT INTO bike_photos (key, make, model, colour, make_year, finder_version, status, why) VALUES ($1, $2, $3, $4, $5, $6, 'none', $7)
         ON CONFLICT (key) DO UPDATE SET finder_version = EXCLUDED.finder_version, checked_at = now(),
           why = CASE WHEN bike_photos.status = 'none' THEN EXCLUDED.why ELSE bike_photos.why END`,
        [...fields, result.none.slice(0, 200)],
      );
      return kept ?? NONE;
    }
    const file = `${createHash("sha256").update(result.image).digest("hex").slice(0, 32)}.webp`;
    await tx(db, async (client) => {
      await client.query(
        "INSERT INTO bike_photo_files (file, mime, image, bytes, width, height) VALUES ($1, 'image/webp', $2, $3, $4, $5) ON CONFLICT (file) DO NOTHING",
        [file, result.image, result.image.length, result.width, result.height],
      );
      await client.query(
        `INSERT INTO bike_photos (key, make, model, colour, make_year, finder_version, status, file, source_url, source_page, source_colour, exact_colour)
         VALUES ($1, $2, $3, $4, $5, $6, 'found', $7, $8, $9, $10, $11)
         ON CONFLICT (key) DO UPDATE SET status = 'found', file = EXCLUDED.file, source_url = EXCLUDED.source_url, source_page = EXCLUDED.source_page,
           source_colour = EXCLUDED.source_colour, exact_colour = EXCLUDED.exact_colour, why = NULL, finder_version = EXCLUDED.finder_version, checked_at = now()`,
        [...fields, file, result.source.slice(0, 500), result.page.slice(0, 200), result.colour.slice(0, 80), result.exact],
      );
    });
    console.info(`[bike photos] ${key} <- ${result.source}`);
    return { status: "ready", photoUrl: photoPath(file) };
  }

  /** Starts (or joins) the bike's search; the saved photo comes back at once. */
  function ensure(bike: BikeRef): Promise<PhotoAnswer> {
    const key = photoKey(bike);
    let job = busy.get(key);
    if (!job) {
      job = search(key, bike)
        .catch((error) => {
          console.error(`[bike photos] ${key}: ${describeError(error)}`);
          return NONE;
        })
        .finally(() => busy.delete(key));
      busy.set(key, job);
    }
    return job;
  }

  /** The answer within `ms`; after that "pending" (the search goes on and the app asks again). */
  async function answer(bike: BikeRef, ms = 20_000): Promise<PhotoAnswer> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([ensure(bike), new Promise<PhotoAnswer>((resolve) => (timer = setTimeout(() => resolve(PENDING), ms)))]);
    } finally {
      clearTimeout(timer);
    }
  }

  return { ensure, answer };
}
