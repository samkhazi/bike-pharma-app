/**
 * BikeWale (www.bikewale.com): a studio photo of the customer's own bike, by brand + model + colour (+ the year, for an old
 * generation). The same finder as the Bike Pharma website's (lib/bikeimg.mjs, 5 Dec 2026); Sam chose to use these photos for
 * customers' own bikes (6 Dec 2026). Per new bike: the brand's model list (kept a day), the model's colours page, its gallery
 * and one photo. The photo is cut out of its white studio background here, so it can stand in the app's dark garage bay.
 */

type Fetcher = typeof fetch;
type Sharp = (typeof import("sharp"))["default"];

/** Raise when the finder or the cut-out changes, so the photos found before are looked for again. */
export const FINDER_VERSION = 2;

export type BikeQuery = { make: string; model: string; colour: string; year: number | null };
export type FoundPhoto = {
  image: Buffer;
  width: number;
  height: number;
  /** the BikeWale photo it was made from, its model page, and the colour shown */
  source: string;
  page: string;
  colour: string;
  /** the photo is in the bike's own colour (its colour name matched) */
  exact: boolean;
};
/** trouble: BikeWale did not answer, so this is not a real "no photo" and is not remembered. */
export type NoPhoto = { none: string; trouble: boolean };
export type FinderOptions = { site: string; images: string; fetcher?: Fetcher };

/** The app's brand names (bike-catalog.ts and the panel's VR Garage names) and their BikeWale addresses. */
const BRANDS: Record<string, string> = {
  hero: "hero", honda: "honda", bajaj: "bajaj", tvs: "tvs", "royal enfield": "royalenfield", yamaha: "yamaha", suzuki: "suzuki",
  ktm: "ktm", husqvarna: "husqvarna", jawa: "jawa", yezdi: "yezdi", bsa: "bsa", "harley-davidson": "harleydavidson",
  triumph: "triumph", kawasaki: "kawasaki", bmw: "bmw", ducati: "ducati", aprilia: "aprilia", vespa: "vespa", benelli: "benelli",
  keeway: "keeway", ather: "ather", ola: "ola", ultraviolette: "ultraviolette", revolt: "revolt", "simple energy": "simple",
  mahindra: "mahindra", okinawa: "okinawa", ampere: "ampere", tork: "tork",
};
export const bikewaleBrand = (make: string) => BRANDS[make.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const IMAGE_HEADERS = { accept: "image/webp,image/png,image/jpeg,*/*;q=0.5", "sec-fetch-dest": "image" };
const LF = "Left Front Three Quarter";
const RF = "Right Front Three Quarter";
const DAY = 86_400_000;

class Trouble extends Error {}

async function get(fetcher: Fetcher, url: string, headers: Record<string, string> = {}, max = 12e6): Promise<Buffer | null> {
  const host = new URL(url).host;
  let response: Response;
  try {
    response = await fetcher(url, { headers: { "user-agent": UA, accept: "*/*", ...headers }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Trouble(`${host} did not answer`);
  }
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Trouble(`${host} answered ${response.status}`);
  if (Number(response.headers.get("content-length") || 0) > max) return null;
  let buffer: Buffer;
  try {
    buffer = Buffer.from(await response.arrayBuffer());
  } catch {
    throw new Trouble(`${host} stopped answering`);
  }
  return buffer.length > max ? null : buffer;
}

const isImage = (b: Buffer | null): b is Buffer =>
  !!b && b.length > 12 &&
  ((b[0] === 0xff && b[1] === 0xd8) || b.subarray(0, 4).toString("latin1") === "\x89PNG" ||
    (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"));

// ------------------------------------------------------------------ which model page

const words = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

/** Words, joined neighbours both ways and letter/number parts: "NS200" also matches "ns 200", "Splendor+" matches "splendor plus". */
function tokens(text: string) {
  const w = words(text.replace(/'/g, "").replace(/\+/g, " plus ")), out = new Set(w);
  for (let i = 0; i + 1 < w.length; i++) {
    out.add(w[i] + w[i + 1]);
    out.add(w[i + 1] + w[i]);
  }
  for (const t of w) for (const part of t.split(/(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/)) out.add(part);
  return out;
}

type ModelPage = { slug: string; name: string };
const brandLists = new Map<string, { at: number; list: ModelPage[] }>();

/** Every model page of a brand with its shown name (the address can differ: Pulsar NS200 is /pulsar-ns/). */
async function modelPages(fetcher: Fetcher, site: string, brand: string) {
  const kept = brandLists.get(brand);
  if (kept && Date.now() - kept.at < DAY) return kept.list;
  const page = await get(fetcher, `${site}/${brand}-bikes/`);
  if (!page) return kept?.list ?? [];
  const text = page.toString("utf8").replace(/\\u0022/g, '"');
  const names = new Map<string, string>();
  for (const m of text.matchAll(/"modelName":"([^"]+)","modelMaskingName":"([a-z0-9-]+)"/g)) names.set(m[2], m[1]);
  for (const m of text.matchAll(new RegExp(`title="([^"]+)"[^>]*href="/${brand}-bikes/([a-z0-9-]+)/"`, "g"))) if (!names.has(m[2])) names.set(m[2], m[1].replace(/&amp;/g, "&"));
  for (const m of text.matchAll(new RegExp(`href="/${brand}-bikes/([a-z0-9-]+)/"`, "g"))) if (!names.has(m[1])) names.set(m[1], m[1]);
  const list = [...names].map(([slug, name]) => ({ slug, name }));
  if (list.length) brandLists.set(brand, { at: Date.now(), list });
  return list;
}

/** The model pages that share the most words with the bike's model (numbers count double); an old generation's page only for its years. */
export function rankPages(list: ModelPage[], make: string, model: string, year: number | null) {
  const drop = new Set([...words(make), "re", "new", "bs6", "bs4", "bsvi", "bsiv", "obd2", "obd2b"]);
  const want = [...tokens(model)].filter((w) => !drop.has(w));
  const thisYear = new Date().getFullYear();
  const ranked: { score: number; slug: string; old: boolean }[] = [];
  if (!want.length) return ranked;
  for (const { slug, name } of list) {
    const yr = slug.match(/-((?:19|20)\d\d)(?:-((?:19|20)\d\d))?$/) ?? slug.match(/^((?:19|20)\d\d)(?:-((?:19|20)\d\d))?-/);
    const base = yr ? (yr.index ? slug.slice(0, yr.index) : slug.slice(yr[0].length)) : slug;
    const shown = name.replace(/\s*\[?\(?\b(19|20)\d\d\b.*$/, "").replace(/^\s*\w+\s+(19|20)\d\d(-(19|20)\d\d)?\s+/, "");
    const have = new Set([...tokens(shown), ...tokens(base)].filter((w) => !drop.has(w)));
    let score = 0;
    let letters = false;
    for (const w of want) {
      if (w.length < 2 || !have.has(w)) continue;
      score += /\d/.test(w) ? 2 : 1;
      if (/[a-z]/.test(w) && !["cb", "hf", "tvs"].includes(w)) letters = true;
    }
    if (!letters) continue;
    score -= [...have].filter((w) => !want.includes(w)).length * 0.01;
    const inRange = !!(yr && year && year >= +yr[1] && year <= +(yr[2] || yr[1]));
    const current = !!(yr && +(yr[2] || yr[1]) >= thisYear - 1);   // classic-350-2024-2025 is today's bike, not an old one
    if (yr) score += inRange ? 0.5 : -0.5;
    if (score > 0) ranked.push({ score, slug, old: inRange && !current });
  }
  return ranked.sort((a, b) => b.score - a.score);
}

// ------------------------------------------------------------------ which colour

type Colour = { id: number; name: string; hexCode?: string; imagePath: string };
type GalleryImage = { path: string; tagName?: string; colorId?: number };

const COLOUR_STOP = new Set(["with", "and", "metallic", "met", "pearl", "matt", "matte", "mat", "gloss", "glossy", "dual", "tone", "single", "seat", "new", "colour", "color", "not", "set", "p", "m", "s"]);
const PLAIN: Record<string, string> = {
  black: "111111", white: "f2f2f2", grey: "808080", gray: "808080", silver: "c0c0c0", red: "c01818", blue: "1f4fa0", green: "2e7d32",
  yellow: "f2c200", orange: "f07020", brown: "6b4226", maroon: "6d0f1a", gold: "c9a227", golden: "c9a227", purple: "6a1b9a", cyan: "00a0c0",
  beige: "d8c8a0", copper: "b87333", bronze: "a0703a",
};
const rgb = (hex: string | undefined) => {
  const h = String(hex ?? "").split(",")[0].replace(/[^0-9a-f]/gi, "");
  return h.length === 6 ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) : null;
};
/** No colour name in common: the photo whose paint is closest to the RC's plain colour word (black, red...). */
function nearestPaint(cols: Colour[], colourWords: string[]) {
  const plain = colourWords.find((w) => PLAIN[w]);
  if (!plain) return null;
  const target = rgb(PLAIN[plain])!;
  let best: Colour | null = null;
  let distance = Infinity;
  for (const c of cols) {
    const v = rgb(c.hexCode);
    if (!v) continue;
    const d = v.reduce((sum, x, i) => sum + (x - target[i]) ** 2, 0);
    if (d < distance) [distance, best] = [d, c];
  }
  return best;
}
/** Most colour words in common; a tie (Black Heavy Grey / Blue Black for a black bike) goes to the closest paint. */
export function pickColour(cols: Colour[], colour: string) {
  const want = [...new Set(words(colour).filter((w) => !COLOUR_STOP.has(w)))];
  const scores = cols.map((c) => {
    const name = new Set(words(c.name));
    return want.reduce((sum, w) => sum + (name.has(w) ? 1 : 0), 0);
  });
  const top = Math.max(0, ...scores);
  const tied = top ? cols.filter((_, i) => scores[i] === top) : [];
  const hit = tied.length ? (tied.length > 1 && nearestPaint(tied, want)) || tied[0] : null;
  return { colour: hit ?? nearestPaint(cols, want) ?? cols[0], exact: !!hit };
}

function jsonArray<T>(text: string, marker: string): T[] {
  const start = text.indexOf(marker);
  if (start < 0) return [];
  const open = start + marker.length - 1;
  let depth = 0;
  let end = open;
  for (; end < text.length; end++) {
    if (text[end] === "[") depth++;
    else if (text[end] === "]" && !--depth) break;
  }
  try {
    return JSON.parse(text.slice(open, end + 1)) as T[];
  } catch {
    return [];
  }
}

function galleryImages(page: Buffer | null, images: string): GalleryImage[] {
  const match = page?.toString("utf8").match(/<script id="initial-state" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match) return [];
  try {
    const list = (JSON.parse(match[1])?.imageDetails?.images ?? []) as GalleryImage[];
    return list.filter((i) => i && typeof i.path === "string" && i.path.startsWith(`${images}/`) && !/no-bike-image/.test(i.path));
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------ the photo

let sharpModule: Promise<Sharp | null> | undefined;
const loadSharp = () =>
  (sharpModule ??= import("sharp").then(
    (m) => m.default,
    (error) => {
      console.error(`[bike photos] the image tool (sharp) did not load: ${(error as Error).message}`);
      return null;
    },
  ));

/** A studio shot: (nearly) all of the picture's edge is plain white or see-through. */
function studio(px: Buffer, w: number, h: number) {
  const points: number[] = [];
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 40))) points.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += Math.max(1, Math.floor(h / 40))) points.push(y * w, y * w + w - 1);
  const ok = points.filter((p) => px[p * 4 + 3] < 20 || Math.min(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]) >= 232).length;
  return ok >= 0.9 * points.length;
}

/**
 * Cuts the bike out of its white studio background. The background is the plain white that joins the picture's edge, the
 * white seen through the bike (between spokes, under the seat: plain white patches ringed by hard dark edges, or pure white
 * ringed by grey) and, in a band at the bottom (under the wheels), the floor's soft colourless shadow joined to them. White paint is rarely plain white and its edge is soft, so a
 * white bike keeps its paint. The background goes, its shadow stays as a see-through black, the bike's outer two pixels fade
 * by how light they are (no white fringe), the empty margin is cut; at most 900 px, WebP with a see-through background.
 * null: not a studio shot (a road or showroom photo would not stand in the bay).
 */
export async function cutOut(input: Buffer, flip: boolean) {
  const sharp = await loadSharp();
  if (!sharp) throw new Trouble("the image tool did not load");
  const { data: px, info } = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  if (!studio(px, w, h)) return null;
  let opaque = true;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { opaque = false; break; }
  if (opaque) {
    const light = new Uint8Array(n), sat = new Uint8Array(n);
    // the bike's top (the first row that is not plain white) and bottom (the last dark row: tyres and their contact shadow)
    let bikeTop = h, bikeBottom = -1;
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      const r = px[o], g = px[o + 1], b = px[o + 2];
      light[p] = (r * 299 + g * 587 + b * 114) / 1000;
      sat[p] = Math.max(r, g, b) - Math.min(r, g, b);
      if (bikeTop === h && (light[p] < 236 || sat[p] > 20)) bikeTop = (p / w) | 0;
      if (light[p] < 140) bikeBottom = (p / w) | 0;
    }
    if (bikeBottom <= bikeTop) return null;
    const floorFrom = bikeBottom - Math.round((bikeBottom - bikeTop) * 0.22);
    const step = (q: number, p: number) => Math.abs(px[q * 4] - px[p * 4]) + Math.abs(px[q * 4 + 1] - px[p * 4 + 1]) + Math.abs(px[q * 4 + 2] - px[p * 4 + 2]);
    const backdrop = (q: number, p: number) => light[q] >= 247 && sat[q] <= 8 && step(q, p) <= 12;
    const floor = (q: number, p: number) => q >= floorFrom * w && sat[q] <= 24 && light[q] >= 120 && step(q, p) <= 24;
    const bg = new Uint8Array(n);
    const stack = new Int32Array(n);
    let top = 0;
    const seed = (p: number) => {
      if (bg[p]) return;
      bg[p] = 1;
      stack[top++] = p;
    };
    const grow = (ok: (q: number, p: number) => boolean) => {
      while (top) {
        const p = stack[--top], x = p % w;
        if (x > 0 && !bg[p - 1] && ok(p - 1, p)) { bg[p - 1] = 1; stack[top++] = p - 1; }
        if (x < w - 1 && !bg[p + 1] && ok(p + 1, p)) { bg[p + 1] = 1; stack[top++] = p + 1; }
        if (p >= w && !bg[p - w] && ok(p - w, p)) { bg[p - w] = 1; stack[top++] = p - w; }
        if (p < n - w && !bg[p + w] && ok(p + w, p)) { bg[p + w] = 1; stack[top++] = p + w; }
      }
    };
    const plain = (p: number) => light[p] >= 247 && sat[p] <= 8;
    for (let x = 0; x < w; x++) for (const p of [x, (h - 1) * w + x]) if (plain(p)) seed(p);
    for (let y = 0; y < h; y++) for (const p of [y * w, y * w + w - 1]) if (plain(p)) seed(p);
    grow(backdrop);
    // white seen through the bike: plain white patches (40 px or more) mostly ringed by hard dark edges
    const seen = new Uint8Array(n);
    const patch: number[] = [];
    for (let s = 0; s < n; s++) {
      if (seen[s] || bg[s] || !plain(s)) continue;
      patch.length = 0;
      seen[s] = 1;
      patch.push(s);
      let edges = 0, hard = 0, ringSum = 0, exact = 0;
      for (let i = 0; i < patch.length; i++) {
        const p = patch[i], x = p % w;
        if (light[p] >= 254) exact++;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1]) {
          if (q < 0 || seen[q]) continue;
          if (!bg[q] && plain(q)) {
            seen[q] = 1;
            patch.push(q);
            continue;
          }
          edges++;
          // two pixels out, past the photo's soft edge
          const q2 = q + (q - p);
          const ring = q2 >= 0 && q2 < n && Math.abs((q2 % w) - (q % w)) <= 1 ? Math.min(light[q], light[q2]) : light[q];
          ringSum += ring;
          if (ring < 170) hard++;
        }
      }
      // ringed by hard dark edges (spokes, tyres, frame), or pure white ringed by grey (alloy wheels, the shadow); a bright patch
      // on metal or paint is only partly pure white
      const gap = hard >= edges * 0.35 || (exact >= patch.length * 0.7 && ringSum <= edges * 228);
      if (patch.length >= 40 && gap) for (const p of patch) seed(p);
    }
    grow(backdrop);
    // the floor's shadow, only in the bottom band (under the wheels)
    for (let p = Math.max(0, floorFrom - 1) * w; p < n; p++) if (bg[p]) stack[top++] = p;
    grow(floor);
    // its darker, steeper core: level grey runs along a row (24 px or more, as a floor shadow is; wheels, spokes and chrome
    // are not), reached from the background without crossing a hard edge
    const level = new Uint8Array(n);
    for (let y = Math.max(0, floorFrom); y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; ) {
        if (sat[row + x] > 24 || light[row + x] < 70) {
          x++;
          continue;
        }
        let e = x + 1;
        while (e < w && sat[row + e] <= 24 && light[row + e] >= 70 && Math.abs(light[row + e] - light[row + e - 1]) <= 4) e++;
        if (e - x >= 24) level.fill(1, row + x, row + e);
        x = e;
      }
    }
    for (let p = Math.max(0, floorFrom - 1) * w; p < n; p++) if (bg[p]) stack[top++] = p;
    grow((q, p) => level[q] === 1 && step(q, p) <= 48);
    // specks of the floor's reflection left under the bike: small pieces of the bottom band that do not reach up into the bike
    const band = Math.max(0, floorFrom) * w;
    const speck = Math.max(60, Math.round(n * 0.0004));
    const done = new Uint8Array(n);
    const piece: number[] = [];
    for (let s = band; s < n; s++) {
      if (bg[s] || done[s]) continue;
      piece.length = 0;
      piece.push(s);
      done[s] = 1;
      let reachesUp = false;
      for (let i = 0; i < piece.length; i++) {
        const p = piece[i], x = p % w;
        if (p < band + w) reachesUp = true;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w >= band ? p - w : -1, p < n - w ? p + w : -1]) {
          if (q >= 0 && !bg[q] && !done[q]) {
            done[q] = 1;
            piece.push(q);
          }
        }
      }
      if (!reachesUp && piece.length < speck) for (const p of piece) bg[p] = 1;
    }
    // and the light ones stuck to the tyres: small light grey pieces of the bottom band touching the outside background
    const outside = new Uint8Array(n);
    for (let x = 0; x < w; x++) for (const p of [x, (h - 1) * w + x]) if (bg[p] && !outside[p]) { outside[p] = 1; stack[top++] = p; }
    for (let y = 0; y < h; y++) for (const p of [y * w, y * w + w - 1]) if (bg[p] && !outside[p]) { outside[p] = 1; stack[top++] = p; }
    while (top) {
      const p = stack[--top], x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1]) {
        if (q >= 0 && bg[q] && !outside[q]) { outside[q] = 1; stack[top++] = q; }
      }
    }
    const pale = (p: number) => !bg[p] && light[p] >= 150 && sat[p] <= 24;
    done.fill(0);
    for (let s = band; s < n; s++) {
      if (done[s] || !pale(s)) continue;
      piece.length = 0;
      piece.push(s);
      done[s] = 1;
      let touches = false;
      for (let i = 0; i < piece.length; i++) {
        const p = piece[i], x = p % w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w >= band ? p - w : -1, p < n - w ? p + w : -1]) {
          if (q < 0) continue;
          if (outside[q]) touches = true;
          else if (!done[q] && pale(q)) {
            done[q] = 1;
            piece.push(q);
          }
        }
      }
      if (touches && piece.length < speck) for (const p of piece) bg[p] = 1;
    }
    // the background goes, its shadow stays: black, as see-through as the background was light
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      if (!bg[p]) continue;
      const a = Math.min(255, Math.round((255 - light[p]) * 1.4));
      px[o] = px[o + 1] = px[o + 2] = 0;
      px[o + 3] = a < 12 ? 0 : a;
    }
    // the bike's outer two pixels (photo edge mixed with the white): as see-through as they are light
    let near = bg;
    for (let ring = 0; ring < 2; ring++) {
      const next = new Uint8Array(n);
      for (let p = 0; p < n; p++) {
        if (near[p]) { next[p] = 1; continue; }
        const x = p % w;
        if ((x > 0 && near[p - 1]) || (x < w - 1 && near[p + 1]) || (p >= w && near[p - w]) || (p < n - w && near[p + w])) next[p] = 1;
      }
      near = next;
    }
    for (let p = 0; p < n; p++) if (near[p] && !bg[p]) px[p * 4 + 3] = Math.min(255, (255 - light[p]) * 3);
  }
  if (flip) {
    for (let y = 0; y < h; y++) {
      for (let x = 0, z = w - 1; x < z; x++, z--) {
        const a = (y * w + x) * 4, b = (y * w + z) * 4;
        for (let k = 0; k < 4; k++) [px[a + k], px[b + k]] = [px[b + k], px[a + k]];
      }
    }
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] <= 24) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0 || x1 - x0 < w * 0.2) return null;
  const pad = 12;
  const left = Math.max(0, x0 - pad), top = Math.max(0, y0 - pad);
  const region = { left, top, width: Math.min(w, x1 + pad + 1) - left, height: Math.min(h, y1 + pad + 1) - top };
  const { data, info: out } = await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .extract(region)
    .resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82, alphaQuality: 90, effort: 5 })
    .toBuffer({ resolveWithObject: true });
  return { image: data, width: out.width, height: out.height };
}

// ------------------------------------------------------------------ the finder

/**
 * The bike's photo: the best model page (an old generation's page when the bike's year falls in it), the colour that matches
 * the RC's colour name, then a studio shot from the front left (the app's angle; a front-right one is mirrored) in that colour,
 * else the colours page's photo of that colour, else (an old model without colours) a studio shot from its gallery.
 * Never a photo of another colour when the bike's own colour has one.
 */
export async function findBikePhoto(bike: BikeQuery, options: FinderOptions): Promise<FoundPhoto | NoPhoto> {
  const fetcher = options.fetcher ?? fetch;
  const site = options.site.replace(/\/+$/, ""), images = options.images.replace(/\/+$/, "");
  const brand = bikewaleBrand(bike.make);
  if (!brand) return { none: "brand not on BikeWale", trouble: false };
  const imageHeaders = { referer: `${site}/`, ...IMAGE_HEADERS };
  const big = (path: string) => path.replace(new RegExp(`^(${images.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/)\\d+x\\d+/`), "$11280x720/").replace(/\?.*$/, "?q=80");
  const tryPhoto = async (path: string, flip: boolean) => {
    const file = await get(fetcher, big(path), imageHeaders);
    return isImage(file) ? cutOut(file, flip) : null;
  };
  try {
    const ranked = rankPages(await modelPages(fetcher, site, brand), bike.make, bike.model, bike.year);
    if (!ranked.length) return { none: "model not on BikeWale", trouble: false };
    let slug = "";
    let cols: Colour[] = [];
    let gone = false;
    for (const { slug: candidate, old } of ranked.slice(0, 3)) {
      const page = await get(fetcher, `${site}/${brand}-bikes/${candidate}/colours/`);
      cols = jsonArray<Colour>(page ? page.toString("utf8").replace(/\\u0022/g, '"') : "", '"colors":[').filter(
        (c) => c && c.name && typeof c.imagePath === "string" && c.imagePath.startsWith(`${images}/`),
      );
      if (cols.length) {
        slug = candidate;
        break;
      }
      // an old model without a colours page: a studio shot from its gallery
      const gallery = galleryImages(await get(fetcher, `${site}/${brand}-bikes/${candidate}/images/`), images).filter((i) => /\.(jpe?g|png|webp)(\?|$)/i.test(i.path));
      const shots = [
        ...gallery.filter((i) => i.tagName === LF).map((i) => [i, false] as const),
        ...gallery.filter((i) => i.tagName === RF).map((i) => [i, true] as const),
        ...gallery.filter((i) => /side view|three quarter/i.test(i.tagName ?? "") && i.tagName !== LF && i.tagName !== RF).map((i) => [i, false] as const),
      ].slice(0, 3);
      for (const [shot, flip] of shots) {
        const photo = await tryPhoto(shot.path, flip);
        if (photo) return { ...photo, source: big(shot.path), page: `${brand}/${candidate}`, colour: "as shown", exact: false };
      }
      if (old) {
        gone = true;   // the bike's own generation has no photo: a newer one would show a different bike
        break;
      }
    }
    if (!cols.length) return { none: gone ? "old model: no photo on BikeWale" : "no photos on BikeWale", trouble: false };
    const { colour, exact } = pickColour(cols, bike.colour);
    const gallery = galleryImages(await get(fetcher, `${site}/${brand}-bikes/${slug}/images/`), images);
    const shots = [
      ...gallery.filter((i) => i.tagName === LF && i.colorId === colour.id).map((i) => [i, false] as const),
      ...gallery.filter((i) => i.tagName === RF && i.colorId === colour.id).map((i) => [i, true] as const),
    ].slice(0, 4);
    for (const [shot, flip] of shots) {
      const photo = await tryPhoto(shot.path, flip);
      if (photo) return { ...photo, source: big(shot.path), page: `${brand}/${slug}`, colour: colour.name, exact };
    }
    const photo = await tryPhoto(colour.imagePath, false);
    if (photo) return { ...photo, source: big(colour.imagePath), page: `${brand}/${slug}`, colour: colour.name, exact };
    return { none: "no studio photo on BikeWale", trouble: false };
  } catch (error) {
    if (error instanceof Trouble) return { none: error.message, trouble: true };
    throw error;
  }
}
