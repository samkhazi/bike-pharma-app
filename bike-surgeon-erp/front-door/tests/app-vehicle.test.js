// The customer app's Add vehicle -> Find (GET /__gate/app-vehicle): only the app's server with its key, the bike only (never the
// owner), each number asked from VR Garage once, the per-customer cap. A stand-in VR Garage answers here.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

const KEY = 'k'.repeat(48);
const asked = [];
const RC = {
  KA01AB1234: { owner_name: 'Real Owner Name', present_address: '12 Some Street, Bengaluru', maker_description: 'ROYAL ENFIELD (UNIT OF EICHER MOTORS LTD)',
    maker_model: 'HIMALAYAN BS VI', color: 'GRAVEL GREY', manufacturing_date: '10/2021', vehicle_chasi_number: 'ME3U3S5C1KC761234', vehicle_engine_number: 'U3S5C1KC000001' },
  KA02CD5678: { maker_description: 'BAJAJ AUTO LTD', maker_model: 'KTM 200 DUKE', color: 'N.A.', manufacturing_date: '2019', vehicle_chasi_number: 'MD2JYJYZ0KC005678' },
  KA03EF1111: { maker_description: 'HERO MOTOCORP LTD', maker_model: 'SPLENDOR PLUS BS VI DRS ALLOY', color: 'BLACK', manufacturing_date: '03/2023', vehicle_chasi_number: 'MBLHAW' },
  // Sam 11 Dec: a car, a truck and an auto must not go into the app (the RC's vehicle_category / body_type say what it is)
  KA04GH2222: { maker_description: 'MARUTI SUZUKI INDIA LTD', maker_model: 'SWIFT DZIRE VXI', color: 'SILKY SILVER', manufacturing_date: '05/2020', vehicle_chasi_number: 'MA3FJEB1S00222222', vehicle_category: 'LMV', body_type: 'SALOON' },
  KA05JK3333: { maker_description: 'HONDA MOTORCYCLE AND SCOOTER INDIA (P) LTD', maker_model: 'ACTIVA 6G', color: 'PEARL BLUE', manufacturing_date: '01/2022', vehicle_chasi_number: 'ME4JF91AKN8003333', vehicle_category: '2WN', body_type: 'SCOOTER' },
  KA06LM4444: { vehicle_chasi_number: 'MAT448125NWA04444', vehicle_category_description: 'Goods Carrier(HGV)' },
  KA07NP5555: { maker_description: 'BAJAJ AUTO LTD', maker_model: 'RE COMPACT 4S', color: 'GREEN', manufacturing_date: '2018', vehicle_chasi_number: 'MD2A27AZ0JWC55555', vehicle_category: '3WT' },
  KA08QR6666: { maker_description: 'HYUNDAI MOTOR INDIA LTD', maker_model: 'I20 ASTA', vehicle_chasi_number: 'MALBM51RLKM666666' },
};
const vr = http.createServer((req, res) => {
  let b = ''; req.on('data', d => { b += d; });
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url.endsWith('/garageLogin')) return res.end(JSON.stringify({ responseCode: 200, token: 'eyJ' + 'a'.repeat(340) }));
    const no = JSON.parse(b || '{}').vehicleNumber; asked.push(no);
    if (RC[no]) return res.end(JSON.stringify({ responseCode: 200, source: 'LIVE', debit: true, result: RC[no] }));
    res.end(JSON.stringify({ responseCode: 404, message: 'No record found' }));
  });
});

let base;
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
test.before(async () => {
  const vp = await listen(vr);
  Object.assign(process.env, { DB_FILE: ':memory:', GATE_KEY: 'test-key', GATE_OWNER_EMAIL: 'owner@shop.in', GATE_OWNER_PASSWORD: 'owner-pass-1', START_PIN: '1234',
    PANELS_OFF: '', GAADI_LIVE: '0', APP_VEHICLE_KEY: KEY, VRGARAGE_URL: `http://127.0.0.1:${vp}/api/fetch-vehicle`, VRGARAGE_EMAIL: '9000000000',
    VRGARAGE_PASSWORD: 'vr-pass', VR_MAX_APP_PERSON_DAY: '3' });
  const g = require('../server/index.js').start(0);
  await new Promise(r => g.on('listening', r));
  base = `http://127.0.0.1:${g.address().port}`;
});
test.after(() => setTimeout(() => process.exit(0), 50));

const ask = async (no, who = 'cust-1', headers = { authorization: 'Bearer ' + KEY }) => {
  const r = await fetch(`${base}/__gate/app-vehicle?registration=${encodeURIComponent(no)}&who=${who}`, { headers });
  return { status: r.status, body: await r.json() };
};

test('only the app server with its key', async () => {
  assert.equal((await ask('KA01AB1234', 'c', {})).status, 403);
  assert.equal((await ask('KA01AB1234', 'c', { authorization: 'Bearer wrong' })).status, 403);
  assert.equal((await ask('KA01AB1234', 'c', { authorization: 'Bearer ' + KEY, 'x-forwarded-for': '203.0.113.9' })).status, 403);
  assert.equal((await ask('KA01AB1234', 'c', { authorization: 'Bearer ' + KEY, 'x-real-ip': '203.0.113.9' })).status, 403);
  const r = await fetch(`${base}/__gate/app-vehicle?registration=KA01AB1234`, { method: 'POST', headers: { authorization: 'Bearer ' + KEY } });
  assert.equal(r.status, 405);
  assert.equal(asked.length, 0, 'nothing was asked');
});

test('the bike only, asked once', async () => {
  const a = await ask('ka 01 ab 1234');
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, { registrationNumber: 'KA01AB1234', make: 'Royal Enfield', model: 'Himalayan', colourName: 'Gravel Grey', makeYear: 2021, chassisLast4: '1234', wheels: null, vehicleClass: null });
  assert.ok(!/Owner|Street|U3S5C1KC000001/.test(JSON.stringify(a.body)), 'no owner, address or engine number');
  const b = await ask('KA01AB1234', 'cust-2');
  assert.equal(b.status, 200); assert.equal(b.body.model, 'Himalayan');
  assert.deepEqual(asked, ['KA01AB1234'], 'VR Garage asked once for the number');
});

test('makers, models and colours read the way the app names them', async () => {
  const k = await ask('KA02CD5678');
  assert.deepEqual(k.body, { registrationNumber: 'KA02CD5678', make: 'KTM', model: '200 Duke', colourName: null, makeYear: 2019, chassisLast4: '5678', wheels: null, vehicleClass: null });
  const h = await ask('KA03EF1111');
  assert.deepEqual(h.body, { registrationNumber: 'KA03EF1111', make: 'Hero', model: 'Splendor Plus DRS', colourName: 'Black', makeYear: 2023, chassisLast4: null, wheels: null, vehicleClass: null });
  const { appBike } = require('../server/vehicles.js')._;
  assert.deepEqual(appBike({ maker: 'HERO MOTOCORP LTD', model: 'HARLEY-DAVIDSON X440' }), { make: 'Harley-Davidson', model: 'X440', colourName: null, makeYear: null, chassisLast4: null });
  assert.equal(appBike({ maker: 'HONDA MOTORCYCLE AND SCOOTER INDIA (P) LTD', model: 'ACTIVA 6G' }).model, 'Activa 6G');
  assert.equal(appBike({ maker: 'TVS MOTOR COMPANY LTD', model: 'APACHE RTR 160 4V' }).model, 'Apache RTR 160 4V');
  assert.equal(appBike({ maker: 'TVS MOTOR COMPANY LTD', model: 'BMW G 310 R' }).make, 'BMW');
  assert.equal(appBike({ maker: 'CLASSIC LEGENDS PVT LTD', model: 'JAWA 42' }).make, 'Jawa');
  assert.equal(appBike({ maker: 'HERO HONDA MOTORS LTD', model: 'SPLENDOR' }).make, 'Hero');
  assert.equal(appBike({ maker: 'SOME NEW EV MOTORS PVT LTD', model: 'ZIP' }).make, 'Some New');
});

test('a number VR Garage does not know, a half number, and the per-customer cap', async () => {
  assert.equal((await ask('KA09ZZ0001', 'cust-3')).status, 404);
  assert.equal((await ask('KA1', 'cust-3')).status, 404);
  const n0 = asked.length;
  assert.equal((await ask('KA09ZZ0002', 'cust-3')).status, 404);
  assert.equal((await ask('KA09ZZ0003', 'cust-3')).status, 404);
  const capped = await ask('KA09ZZ0004', 'cust-3');
  assert.equal(capped.status, 429, 'the 4th new number of one customer in a day');
  assert.equal(asked.length, n0 + 2, 'the capped number was not asked');
  assert.equal((await ask('KA01AB1234', 'cust-3')).status, 200, 'a saved number still answers');
  assert.equal((await ask('KA09ZZ0004', 'cust-4')).status, 404, 'another customer is not capped');
});

test('a car, a truck or an auto says its wheels (the app refuses it); a bike says 2', async () => {
  const car = await ask('KA04GH2222', 'cust-5');
  assert.equal(car.status, 200);
  assert.equal(car.body.wheels, 4); assert.equal(car.body.vehicleClass, 'LMV');
  const bike = await ask('KA05JK3333', 'cust-5');
  assert.equal(bike.body.wheels, 2); assert.equal(bike.body.model, 'Activa 6G');
  const truck = await ask('KA06LM4444', 'cust-5');
  assert.equal(truck.status, 200, 'answered even without a make and model, so the app can still refuse it');
  assert.deepEqual([truck.body.wheels, truck.body.make, truck.body.model, truck.body.vehicleClass], [4, null, null, 'Goods Carrier(HGV)']);
  const auto = await ask('KA07NP5555', 'cust-6');
  assert.equal(auto.body.wheels, 3);
  const noClass = await ask('KA08QR6666', 'cust-6');
  assert.equal(noClass.body.wheels, 4, 'no category on the RC: a maker that builds only cars');
  const { wheelsOf } = require('../server/vehicles.js')._;
  for (const [d, w] of [[{ category: 'M-Cycle/Scooter(2WN)' }, 2], [{ category: 'Motor Car(LMV)' }, 4], [{ category: 'M-Cycle/Scooter-With Trailer(2WT)' }, 2],
    [{ category: 'e-Rickshaw(P)(3WT)' }, 3], [{ category: 'Maxi Cab(LPV)' }, 4], [{ category: 'MCWG' }, 2], [{ body: 'HATCHBACK' }, 4], [{ body: 'SOLO' }, 2],
    [{ maker: 'ROYAL ENFIELD (UNIT OF EICHER MOTORS LTD)' }, null], [{ maker: 'HONDA CARS INDIA LTD' }, 4], [{ maker: 'MAHINDRA TWO WHEELERS LTD' }, null],
    [{ maker: 'TATA MOTORS LTD' }, 4], [{ category: 'M-Cycle/Scooter(2WN)', maker: 'MARUTI SUZUKI INDIA LTD' }, 2], [{}, null]]) assert.equal(wheelsOf(d), w, JSON.stringify(d));
});
