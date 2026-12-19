// Registration number -> RC details (update 10d, Sam 2026-10-20 "sirf register number daalte hin sabhi details show hona he, jaise VR Garage me").
// VR Garage gets these from a paid RC-verification API (Vahan data). Bike Pharma uses its own account with such a provider; the key stays in
// .env and is never sent to the page:
//   RC_API_KEY=...                                   the provider's token (off when empty)
//   RC_API_URL=https://kyc-api.surepass.io/api/v1/rc/rc-full    (default; any provider with the same shape works)
//   RC_API_AUTH=bearer | header:<Header-Name>        how the key is sent (default bearer)
//   RC_API_FIELD=id_number                           the JSON field that carries the number (default id_number)
// 12h (Sam 2026-10-24 "mujhe VR garage hi use karna he"): RC_API=vrgarage uses Bike Pharma's own VR Garage account (Live API):
//   POST https://vr-api.vecrep.com/fetch-vehicle {vehicleNumber}, Bearer <RC_API_KEY = the account's token>, reply {responseCode, result}.
//   Auto login (Sam's vrgarage-lookup zip, 2026-10-24): with VRGARAGE_EMAIL + VRGARAGE_PASSWORD in .env the server logs in itself
//   (POST /garageLogin, as the web app does), keeps the token in memory and logs in again when VR Garage refuses it.
//   RC_API_KEY (a token copied from the browser) is optional then.
// Each search costs money, so one registration number is asked once a month and the answer reused.
// read when asked, not at import: server.mjs loads .env after its imports
const KEY = () => process.env.RC_API_KEY || '';
const VRG = () => String(process.env.RC_API || '').toLowerCase() === 'vrgarage';
const cfg = () => VRG()
  ? { url: process.env.RC_API_URL || 'https://vr-api.vecrep.com/fetch-vehicle', auth: process.env.RC_API_AUTH || 'bearer', field: process.env.RC_API_FIELD || 'vehicleNumber', extra: { 'X-Custom-Header': 'foobar' } }
  : { url: process.env.RC_API_URL || 'https://kyc-api.surepass.io/api/v1/rc/rc-full', auth: process.env.RC_API_AUTH || 'bearer', field: process.env.RC_API_FIELD || 'id_number', extra: {} };
const cache = new Map();   // reg no -> {t, r}
const MONTH = 30 * 24 * 3600 * 1000;

const VRL = () => VRG() && !!process.env.VRGARAGE_EMAIL && !!process.env.VRGARAGE_PASSWORD;
let vrTok = '';
async function vrLogin() {
  vrTok = '';
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
  try {
    const u = new URL('garageLogin', cfg().url.replace(/[^/]*$/, ''));
    const r = await fetch(u, { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Custom-Header': 'foobar' },
      body: JSON.stringify({ email: process.env.VRGARAGE_EMAIL, password: process.env.VRGARAGE_PASSWORD, deviceToken: 'bikepharma', deviceId: 'bikepharma-server', deviceName: 'web', ipAddress: '0.0.0.0', device: 'web' }) });
    const j = await r.json().catch(() => null);
    vrTok = j && j.token ? String(j.token) : '';
    if (!vrTok) console.log('RC: VR Garage login failed', r.status, j && j.responseCode);
  } catch (e) { console.log('RC: VR Garage login could not be reached'); } finally { clearTimeout(to); }
  return vrTok;
}
export const rcOn = () => !!KEY() || VRL();
export const rcClean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// state + district + series + number (KA17HC3942), or the Bharat series (22BH1234AA)
export const rcIsReg = s => /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(s) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s);

// the providers name the same thing differently: the first key found (any depth, any case) wins
function pick(o, names) {
  const want = names.map(n => n.toLowerCase());
  const seen = new Set(), st = [o];
  while (st.length) {
    const x = st.shift();
    if (!x || typeof x !== 'object' || seen.has(x)) continue; seen.add(x);
    for (const [k, v] of Object.entries(x)) if (want.includes(k.toLowerCase()) && v != null && typeof v !== 'object' && String(v).trim()) return String(v).trim().slice(0, 160);
    for (const v of Object.values(x)) if (v && typeof v === 'object') st.push(v);
  }
  return '';
}
// 28x (Sam 2026-12-19, GA08AX6669 showed no colour): VR Garage names the colour its own way, so any plain field whose name says colour/color
// (vehicleColourName, Color_Desc...) is taken when none of the known names is there; a code or hex value is not a colour name
function anyColour(o) {
  const seen = new Set(), st = [o];
  while (st.length) {
    const x = st.shift();
    if (!x || typeof x !== 'object' || seen.has(x)) continue; seen.add(x);
    for (const [k, v] of Object.entries(x)) if (/colou?r/i.test(k) && !/code|hex|id$/i.test(k) && v != null && typeof v !== 'object' && /[a-z]{3}/i.test(String(v))) return String(v).trim().slice(0, 60);
    for (const v of Object.values(x)) if (v && typeof v === 'object') st.push(v);
  }
  return '';
}
export function rcMap(j) {
  const g = (...n) => pick(j, n);
  const mfg = g('manufacturing_date_formatted', 'manufacturing_date', 'mfg_date', 'vehicle_manufacturing_month_year', 'month_year_of_mfg', 'manufacturingDate', 'mfgDate', 'manufacturingMonthYear', 'manufacturingYear');
  const y = (/(19|20)\d{2}/.exec(mfg) || [])[0] || '';
  return {
    reg: g('rc_number', 'registration_number', 'reg_no', 'regNo', 'vehicle_number', 'vehicleNumber', 'registrationNumber', 'rcNumber'),
    owner: g('owner_name', 'owner', 'ownerName', 'owner_name_masked'),
    maker: g('maker_description', 'maker', 'manufacturer', 'vehicle_manufacturer_name', 'makerDescription', 'makerName', 'vehicleMaker', 'manufacturerName'),
    model: g('maker_model', 'model', 'vehicle_model', 'makerModel', 'vehicleModel', 'modelName'),
    mfg, year: y,
    regDate: g('registration_date', 'reg_date', 'regDate', 'registrationDate'),
    fuel: g('fuel_type', 'fuel', 'fuelType', 'fuelDescription'),
    colour: g('color', 'colour', 'vehicle_colour', 'vehicle_color', 'vehicleColour', 'vehicleColor', 'colorName', 'colourName', 'vehicleColorName', 'vehicle_colour_desc', 'rc_color', 'rcColor', 'rc_colour') || anyColour(j),
    chassis: g('vehicle_chasi_number', 'vehicle_chassis_number', 'chassis_number', 'chassis', 'chasi_no', 'chassisNumber', 'chassisNo', 'chasisNo', 'chassis_no', 'vin', 'vinNumber', 'frameNumber'),
    engine: g('vehicle_engine_number', 'engine_number', 'engine', 'engine_no', 'engineNumber', 'engineNo'),
    cc: g('cubic_capacity', 'vehicle_cubic_capacity', 'cc', 'cubicCapacity', 'engineCapacity'),
    category: g('vehicle_category_description', 'vehicle_category', 'vehicle_class', 'class', 'vehicleClass', 'vehicleCategory', 'vehicleClassDescription'),
    insurer: g('insurance_company', 'insurer', 'insurance_company_name', 'insuranceCompany', 'insuranceCompanyName'),
    insUpto: g('insurance_upto', 'insurance_valid_upto', 'insurance_expiry', 'insuranceUpto', 'insuranceValidUpto', 'insuranceExpiryDate'),
    pucUpto: g('pucc_upto', 'puc_upto', 'puc_valid_upto', 'puccUpto', 'pucUpto', 'pucValidUpto'),
    status: g('rc_status', 'status_as_on', 'vehicle_status', 'rcStatus', 'vehicleStatus'),
  };
}

export async function rcLook(reg, o = {}) {   // o.fresh: skip this month's in-memory answer
  reg = rcClean(reg);
  if (!rcIsReg(reg)) return { error: 'Not a registration number' };
  if (!rcOn()) return { off: true };
  const C = cfg();
  const hit = cache.get(reg);
  if (hit && !o.fresh && Date.now() - hit.t < MONTH) return hit.r;
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
  const ask = async k => {
    const h = { 'Content-Type': 'application/json', Accept: 'application/json', ...C.extra };
    k = String(k || '').replace(/^Bearer\s+/i, ''); if (C.auth.startsWith('header:')) h[C.auth.slice(7)] = k; else h.Authorization = 'Bearer ' + k;
    const r = await fetch(C.url, { method: 'POST', signal: ac.signal, headers: h, body: JSON.stringify({ [C.field]: reg }) });
    let j = null; try { j = await r.json(); } catch (e) {}
    return { r, j, no: r.status === 401 || r.status === 403 || (VRG() && j && [401, 403].includes(+j.responseCode)) };
  };
  try {
    let tok = VRG() ? vrTok || KEY() || (VRL() ? await vrLogin() : '') : KEY();
    if (VRG() && !tok) return { error: 'VR Garage login failed (check VRGARAGE_EMAIL and VRGARAGE_PASSWORD in .env)' };
    let x = await ask(tok);
    if (x.no && VRL()) { tok = await vrLogin(); if (tok) x = await ask(tok); }
    const { r, j } = x;
    if (x.no) return { error: VRG() ? (VRL() ? 'VR Garage did not let us in: check VRGARAGE_EMAIL / VRGARAGE_PASSWORD in .env, or the credits' : 'VR Garage did not accept the token: it has expired or the credits are over (put a new RC_API_KEY in .env)') : 'The RC service did not accept our key (check RC_API_KEY or the balance)' };
    if (VRG() && r.ok && j && j.responseCode != null && +j.responseCode !== 200) { console.log('RC: VR Garage answered', j.responseCode, String(j.message || '').slice(0, 120)); return /not ?found|no record|invalid/i.test(String(j.message || '')) ? { found: false } : { error: 'VR Garage: ' + (String(j.message || '').slice(0, 120) || 'no data, try again later') }; }
    if (r.status === 404 || r.status === 422) return { found: false };
    if (!r.ok) return { error: 'The RC service answered ' + r.status };
    const d = rcMap(j || {});
    // the names the provider uses, logged when the colour is missing, so a new name can be added (values are not logged)
    if (!d.colour) { const ks = new Set(), st = [j]; while (st.length) { const x = st.shift(); if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { ks.add(k); if (v && typeof v === 'object') st.push(v); } } console.log('RC: no colour in the answer; fields:', [...ks].join(',').slice(0, 800)); }
    if (!d.maker && !d.model && !d.chassis) return { found: false };
    const out = { found: true, ...d, reg: d.reg || reg };
    cache.set(reg, { t: Date.now(), r: out }); if (cache.size > 5000) cache.delete(cache.keys().next().value);
    return out;
  } catch (e) {
    return { error: e && e.name === 'AbortError' ? 'The RC service did not answer' : 'The RC service could not be reached' };
  } finally { clearTimeout(to); }
}
