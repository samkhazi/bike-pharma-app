import { z } from "zod";

const list = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
const SMARTPING_KEY = /^\S{16,4000}$/;

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(8080),
    PUBLIC_BASE_URL: z.url().default("http://localhost:8080"),
    CORS_ORIGINS: z.string().default("http://localhost:5173,capacitor://localhost,https://localhost"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required, e.g. postgres://user:pass@host:5432/db"),
    DB_SCHEMA: z.string().regex(/^[a-z_][a-z0-9_]*$/, "DB_SCHEMA must be a lowercase identifier").default("public"),
    DB_POOL_MAX: z.coerce.number().int().positive().default(10),
    DB_SSL: z.enum(["off", "require", "no-verify"]).default("off"),

    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(60),

    WORKSHOP_CODE: z.string().default("DVG-01"),
    GST_RATE: z.coerce.number().min(0).max(1).default(0.18),
    REFERRAL_REWARD: z.coerce.number().min(0).default(200),
    TIMEZONE: z.string().default("Asia/Kolkata"),
    // Online booking slots: one hour each from the opening hour to the closing hour (10 AM to 7 PM = 9 slots), at most
    // ONLINE_PER_SLOT app bookings in a slot, bookable BOOKING_DAYS days ahead (today included). Shop bookings: no limit.
    BOOKING_OPEN_HOUR: z.coerce.number().int().min(0).max(23).default(10),
    BOOKING_CLOSE_HOUR: z.coerce.number().int().min(1).max(24).default(19),
    ONLINE_PER_SLOT: z.coerce.number().int().min(1).max(50).default(2),
    BOOKING_DAYS: z.coerce.number().int().min(1).max(30).default(6),
    // The online booking range (Sam 4 Dec 2026): the showroom pin and the km are set in the ERP (Admin > Settings > Workflow)
    // and read from its admin panel on this server (local only, cached a minute). off = no range check.
    BOOKING_RANGE: z.enum(["auto", "off"]).default("auto"),
    ERP_ADMIN_URL: z.url().default("http://127.0.0.1:3040"),

    OTP_PROVIDER: z.enum(["console", "http", "renflair"]).default("console"),
    OTP_HTTP_URL: z.url().optional(),
    OTP_HTTP_TOKEN: z.string().optional(),
    // renflair: the SMS OTP gateway the old Bike Surgeon app uses (renflair.in > Profile > API key). GET URL?API=&PHONE=&OTP=
    RENFLAIR_API_KEY: z.string().optional(),
    RENFLAIR_URL: z.url().default("https://sms.renflair.in/V1.php"),
    // The booking SMS (Sam, 30 Nov 22:06 IST): Renflair's "Service Booking Successful" SMS to the customer's mobile number for
    // each new app booking, GET V7.php?API=&PHONE=&OID=&HOUR= (Renflair's own approved text; OID = the booking number,
    // HOUR = BOOKING_SMS_HOURS: "slot" = the hours until the booking's time, or a fixed number).
    // auto = on when the login SMS is Renflair (the same key); off = no booking SMS.
    BOOKING_SMS: z.enum(["auto", "off", "renflair"]).default("auto"),
    RENFLAIR_BOOKING_URL: z.url().default("https://sms.renflair.in/V7.php"),
    BOOKING_SMS_HOURS: z.string().regex(/^(slot|\d{1,3})$/, "BOOKING_SMS_HOURS is slot or a number of hours").default("slot"),
    // The booking WhatsApp (Sam, 30 Nov 22:39 IST): SmartPing API campaigns of the 2 approved templates, to the customer's
    // number when an app booking is made (app_booking_confirmed: name, day and time, bike, services, pickup or visit) and when
    // it is cancelled (app_booking_cancelled: name, day and time, bike). auto = on when SMARTPING_API_KEY is set (the same
    // key as the job card WhatsApp, put here by the root line "whatsapp"); off = none.
    BOOKING_WHATSAPP: z.enum(["auto", "off", "smartping"]).default("auto"),
    SMARTPING_API_KEY: z.string().optional(),
    SMARTPING_API_URL: z.url().default("https://backend.api-wa.co/campaign/smartping/api/v2"),
    WA_CAMPAIGN_BOOKED: z.string().trim().min(1).max(120).default("app_booking_confirmed"),
    WA_CAMPAIGN_CANCELLED: z.string().trim().min(1).max(120).default("app_booking_cancelled"),
    // Login codes one network address may ask for in an hour (each one is an SMS that costs money).
    OTP_PER_IP_HOUR: z.coerce.number().int().positive().default(20),
    OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    OTP_DEV_CODE: z.string().regex(/^\d{4}$/).optional(),
    // Testing on a live server: only these numbers (comma separated) can log in. Empty = everyone.
    LOGIN_ALLOWLIST: z.string().default(""),
    // With LOGIN_ALLOWLIST: the allowed numbers log in with this fixed code and no SMS is sent. Allowed in production.
    TEST_LOGIN_CODE: z.string().regex(/^\d{4}$/, "TEST_LOGIN_CODE must be 4 digits").optional(),
    // Play Store / App Store reviewers: this one number logs in with REVIEW_CODE (no SMS), everyone else as usual. Its
    // bookings stay in the app: no SMS, no WhatsApp, not in the workshop's booking list.
    REVIEW_PHONE: z.string().regex(/^(\+?91|0)?[6-9]\d{9}$/, "REVIEW_PHONE must be a 10-digit mobile number").optional(),
    REVIEW_CODE: z.string().regex(/^\d{4}$/, "REVIEW_CODE must be 4 digits").optional(),

    // Folder of the built web app (app-frontend/dist). When set, the API also serves the app at /.
    WEB_DIR: z.string().optional(),

    PUSH_PROVIDER: z.enum(["none", "onesignal"]).default("none"),
    ONESIGNAL_APP_ID: z.string().optional(),
    ONESIGNAL_API_KEY: z.string().optional(),

    VEHICLE_LOOKUP_URL: z.url().optional(),
    VEHICLE_LOOKUP_TOKEN: z.string().optional(),

    // My Garage shows the customer's own bike as a real photo (Sam, 6 Dec 2026): found once on BikeWale by brand, model, colour
    // and year, cut out of its white studio background and kept in the database (bike_photos). The next customer with the same
    // bike gets the saved copy and BikeWale is not asked again. off = the app keeps its drawing of the bike.
    BIKE_PHOTOS: z.enum(["bikewale", "off"]).default("bikewale"),
    BIKEWALE_URL: z.url().default("https://www.bikewale.com"),
    BIKEWALE_IMAGE_URL: z.url().default("https://imgd.aeplcdn.com"),

    INTEGRATION_API_KEYS: z.string().default(""),
    WEBHOOK_URL: z.url().optional(),
    WEBHOOK_SECRET: z.string().optional(),
    WORKER_INTERVAL_MS: z.coerce.number().int().positive().default(3000),

    CAMERA_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),

    // The address map: place names for a pin and the search box (OpenStreetMap's Nominatim, asked by the server, cached).
    GEOCODER_URL: z.url().default("https://nominatim.openstreetmap.org"),
    GEOCODER: z.enum(["on", "off"]).default("on"),

    // Workshop bridge (src/bridge): the old billing MySQL and the Bike Surgeon Inventory. Off until BRIDGE=on.
    BRIDGE: z.enum(["off", "on"]).default("off"),
    BRIDGE_INTERVAL_MS: z.coerce.number().int().min(5000).default(20000),
    OLD_DB_HOST: z.string().default("127.0.0.1"),
    OLD_DB_PORT: z.string().default("3306"),
    OLD_DB_USER: z.string().optional(),
    OLD_DB_PASS: z.string().optional(),
    OLD_DB_BS: z.string().default("bikesurgeonoff"),
    OLD_DB_PUBKEY: z.enum(["0", "1"]).default("1"),
    MYSQL_BIN: z.string().default("mysql"),
    // on = app bookings are also written to the old site's booking list (a_service_bookings), so reception sees them.
    OLD_DB_WRITE: z.enum(["off", "on"]).default("off"),
    OLD_DB_WRITE_USER: z.string().optional(),
    OLD_DB_WRITE_PASS: z.string().optional(),
    // on = a job card or booking deleted in the old database goes from the app too (checked every 5 minutes; never one with a
    // bill or wallet money; nothing when many are missing at once). bash /root/bs-erp-update.sh turns it on (Sam, 2 Dec 2026).
    BRIDGE_PRUNE: z.enum(["off", "on"]).default("off"),
    // on = a customer's old wallet balance is copied once, the first time they log in to this app.
    BRIDGE_IMPORT_WALLET: z.enum(["off", "on"]).default("on"),
    INVENTORY_URL: z.url().optional(),
    INVENTORY_FEED_KEY: z.string().optional(),
    INVENTORY_STORE: z.enum(["BS", "ML", "BP"]).default("BS"),
  })
  .superRefine((env, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (env.OTP_PROVIDER === "http" && !env.OTP_HTTP_URL) fail("OTP_HTTP_URL", "required when OTP_PROVIDER=http");
    if (env.OTP_PROVIDER === "renflair" && !/^\S{6,200}$/.test(env.RENFLAIR_API_KEY ?? "")) fail("RENFLAIR_API_KEY", "required when OTP_PROVIDER=renflair (the API key from renflair.in)");
    if (env.BOOKING_SMS === "renflair" && !/^\S{6,200}$/.test(env.RENFLAIR_API_KEY ?? "")) fail("RENFLAIR_API_KEY", "required when BOOKING_SMS=renflair (the API key from renflair.in)");
    if (env.BOOKING_WHATSAPP === "smartping" && !SMARTPING_KEY.test(env.SMARTPING_API_KEY ?? "")) fail("SMARTPING_API_KEY", "required when BOOKING_WHATSAPP=smartping (the SmartPing API key)");
    if (env.PUSH_PROVIDER === "onesignal" && (!env.ONESIGNAL_APP_ID || !env.ONESIGNAL_API_KEY)) {
      fail("ONESIGNAL_APP_ID", "ONESIGNAL_APP_ID and ONESIGNAL_API_KEY are required when PUSH_PROVIDER=onesignal");
    }
    if (env.WEBHOOK_URL && !env.WEBHOOK_SECRET) fail("WEBHOOK_SECRET", "required when WEBHOOK_URL is set");
    if (env.BOOKING_CLOSE_HOUR <= env.BOOKING_OPEN_HOUR) fail("BOOKING_CLOSE_HOUR", "must be after BOOKING_OPEN_HOUR");
    if (env.BRIDGE === "on" && !env.OLD_DB_USER) fail("OLD_DB_USER", "required when BRIDGE=on (the read-only login of the old billing database)");
    if (env.INVENTORY_URL && !env.INVENTORY_FEED_KEY) fail("INVENTORY_FEED_KEY", "required when INVENTORY_URL is set (the Inventory's FEED_KEY)");
    const allowlist = list(env.LOGIN_ALLOWLIST);
    if (allowlist.some((phone) => !/^(\+?91|0)?[6-9]\d{9}$/.test(phone.replace(/[\s-]/g, "")))) fail("LOGIN_ALLOWLIST", "10-digit Indian mobile numbers, comma separated");
    if (Boolean(env.REVIEW_PHONE) !== Boolean(env.REVIEW_CODE)) fail("REVIEW_CODE", "REVIEW_PHONE and REVIEW_CODE go together");
    if (env.TEST_LOGIN_CODE && allowlist.length === 0) fail("LOGIN_ALLOWLIST", "required with TEST_LOGIN_CODE: the fixed code works only for these numbers");
    if (env.NODE_ENV === "production") {
      if (env.OTP_DEV_CODE) fail("OTP_DEV_CODE", "must not be set in production");
      // A test server (TEST_LOGIN_CODE + LOGIN_ALLOWLIST) sends no SMS at all, so it needs no SMS gateway.
      if (env.OTP_PROVIDER === "console" && !env.TEST_LOGIN_CODE) fail("OTP_PROVIDER", "console only prints codes to the log; use http in production");
      if (list(env.INTEGRATION_API_KEYS).some((key) => key.length < 24)) fail("INTEGRATION_API_KEYS", "each key must be at least 24 characters");
    }
  });

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env) {
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""));
  const parsed = schema.safeParse(present);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid configuration:\n${lines.join("\n")}`);
  }
  const env = parsed.data;
  return {
    ...env,
    corsOrigins: list(env.CORS_ORIGINS),
    integrationApiKeys: list(env.INTEGRATION_API_KEYS),
    loginAllowlist: list(env.LOGIN_ALLOWLIST).map((phone) => `+91${phone.replace(/\D/g, "").slice(-10)}`),
    // "" when there is none, so SQL can always compare with it
    reviewPhone: env.REVIEW_PHONE && env.REVIEW_CODE ? `+91${env.REVIEW_PHONE.replace(/\D/g, "").slice(-10)}` : "",
    isProduction: env.NODE_ENV === "production",
    bookingSms: env.BOOKING_SMS === "renflair" || (env.BOOKING_SMS === "auto" && env.OTP_PROVIDER === "renflair"),
    // (auto: a key that does not look like one leaves it off instead of stopping the app)
    bookingWhatsapp: env.BOOKING_WHATSAPP !== "off" && SMARTPING_KEY.test(env.SMARTPING_API_KEY ?? ""),
  };
}
