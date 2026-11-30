// Stops: instant creation, the nearby (duplicate) check, the daily limit,
// and admin hide/delete without breaking rides.
// Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, makeUser, call, seededStopIds, inDays, cleanup } from './helpers.js';

// A quiet rural spot south-east of Manipal with no seeded stops near it.
const EMPTY = { lat: 13.31, lng: 74.82 };
// Roughly: 0.00001 degrees of latitude = 1.1 m.
const north = (p, metres) => ({ lat: Number((p.lat + metres / 111_320).toFixed(6)), lng: p.lng });

const place = (name, p, extra = {}) => ({ name, area: 'Manipal', type: 'landmark', ...p, ...extra });

// Note: student can only add 10 stops a day (that limit is tested below), so
// later tests that just need some stop to work on create it as admin.
let student, admin, seeded;

before(async () => {
  await connect();
  student = await makeUser('stops-student');
  admin = await makeUser('stops-admin', { role: 'admin' });
  seeded = await seededStopIds();
});
after(() => cleanup());

describe('listing', () => {
  test('GET /stops needs a login', async () => {
    assert.equal((await call(null, 'GET', '/stops')).status, 401);
  });

  test('GET /stops returns visible stops plus the service area for the map', async () => {
    const r = await call(student, 'GET', '/stops');
    assert.equal(r.status, 200);
    assert.ok(r.data.stops.length >= 27);
    assert.ok(r.data.stops.every((s) => s.approved));
    assert.deepEqual(r.data.serviceArea, { minLat: 12.7, maxLat: 13.6, minLng: 74.6, maxLng: 75.1 });
  });

  test('seeded aliases and types', async () => {
    const { data } = await call(student, 'GET', '/stops');
    const byName = Object.fromEntries(data.stops.map((s) => [s.name, s]));
    assert.deepEqual(byName['Mangaluru International Airport'].aliases, ['Mangalore Airport', 'IXE']);
    assert.equal(byName['New International Hostel'].type, 'residence');
    assert.equal(byName['Surathkal (NITK)'].type, 'landmark');
  });
});

describe('instant stops', () => {
  test('a student adds a stop: visible at once, createdBy is them, body cannot override either', async () => {
    const r = await call(student, 'POST', '/stops', {
      ...place('QA Instant Shop', EMPTY, { type: 'shop', aliases: ['qa', 'QA ', 'Q-Shop'] }),
      approved: false, // ignored: the server decides
      createdBy: admin.id, // ignored too
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.stop.approved, true);
    assert.equal(r.data.stop.createdBy, student.id);
    assert.deepEqual(r.data.stop.aliases, ['qa', 'Q-Shop'], 'trimmed and de-duplicated ignoring case');

    const list = await call(student, 'GET', '/stops');
    assert.ok(list.data.stops.some((s) => s._id === r.data.stop._id), 'usable in the picker immediately');
  });

  test('validation still applies', async () => {
    const bad = [
      ['outside the service area (Goa)', place('QA Far', { lat: 15.49, lng: 73.82 })],
      ['swapped lat/lng', place('QA Swapped', { lat: 74.8, lng: 13.3 })],
      ['name too short', place('Q', north(EMPTY, 500))],
      ['name too long', place('Q'.repeat(81), north(EMPTY, 500))],
      ['unknown type', place('QA Type', north(EMPTY, 500), { type: 'mall' })],
      ['alias too long', place('QA Alias', north(EMPTY, 500), { aliases: ['x'.repeat(41)] })],
    ];
    for (const [why, body] of bad) {
      const r = await call(student, 'POST', '/stops', body);
      assert.equal(r.status, 400, why);
    }
  });

  test('duplicate name (any case) -> 409 naming the existing place', async () => {
    const r = await call(student, 'POST', '/stops', place('tiger circle', north(EMPTY, 3000), { ignoreNearby: true }));
    assert.equal(r.status, 409);
    assert.equal(r.data.message, 'A place called "Tiger Circle" already exists');
    assert.equal(r.data.details[0].path, 'name', 'shown under the Name field');
  });

  test('old approval routes are gone', async () => {
    assert.equal((await call(student, 'POST', '/stops/suggest', place('QA Old', EMPTY))).status, 404);
    assert.equal((await call(admin, 'PATCH', `/stops/${seeded['Tiger Circle']}/approve`)).status, 404);
  });
});

describe('nearby check (75 m)', () => {
  test('a pin 30 m from Tiger Circle returns Tiger Circle instead of creating', async () => {
    const tiger = { lat: 13.35241, lng: 74.78725 };
    const r = await call(student, 'POST', '/stops', place('QA Near Tiger', north(tiger, 30)));
    assert.equal(r.status, 409);
    assert.equal(r.data.details.code, 'NEARBY_STOP');
    assert.equal(r.data.details.stops[0].name, 'Tiger Circle');
    const d = r.data.details.stops[0].distanceM;
    assert.ok(d >= 25 && d <= 35, `distance ${d} m`);
  });

  test('ignoreNearby: true creates it anyway', async () => {
    const tiger = { lat: 13.35241, lng: 74.78725 };
    const r = await call(student, 'POST', '/stops', place('QA Near Tiger', north(tiger, 30), { ignoreNearby: true }));
    assert.equal(r.status, 201);
  });

  test('the 75 m boundary: 60 m away is "nearby", 90 m is not', async () => {
    const base = north(EMPTY, 2000);
    assert.equal((await call(student, 'POST', '/stops', place('QA Boundary', base))).status, 201);
    const at60 = await call(student, 'POST', '/stops', place('QA At 60m', north(base, 60)));
    assert.equal(at60.status, 409);
    assert.equal(at60.data.details.stops[0].name, 'QA Boundary');
    assert.equal((await call(student, 'POST', '/stops', place('QA At 90m', north(base, 90)))).status, 201);
  });

  test('a hidden stop is not offered as "did you mean"', async () => {
    const base = north(EMPTY, 4000);
    const made = await call(student, 'POST', '/stops', place('QA To Hide', base));
    await call(admin, 'PATCH', `/stops/${made.data.stop._id}`, { approved: false });
    const r = await call(student, 'POST', '/stops', place('QA Beside Hidden', north(base, 20)));
    assert.equal(r.status, 201);
  });
});

describe('daily limit (10 per 24 h)', () => {
  test('the 11th new stop in a day -> 429', async () => {
    const busy = await makeUser('stops-busy');
    for (let i = 0; i < 10; i++) {
      const r = await call(busy, 'POST', '/stops', place(`QA Busy ${i}`, north(EMPTY, 6000 + i * 200)));
      assert.equal(r.status, 201, `stop ${i + 1}`);
    }
    const r = await call(busy, 'POST', '/stops', place('QA Busy 11', north(EMPTY, 9000)));
    assert.equal(r.status, 429);
    // The limit is per user: someone else can still add.
    const other = await makeUser('stops-other');
    assert.equal((await call(other, 'POST', '/stops', place('QA Other', north(EMPTY, 9500)))).status, 201);
  });

  test('admins are not limited', async () => {
    for (let i = 0; i < 11; i++) {
      const r = await call(admin, 'POST', '/stops', place(`QA Admin ${i}`, north(EMPTY, 12000 + i * 200)));
      assert.equal(r.status, 201, `admin stop ${i + 1}`);
    }
  });
});

describe('admin cleanup', () => {
  test('students cannot use the admin routes', async () => {
    const id = seeded['Tiger Circle'];
    assert.equal((await call(student, 'GET', '/stops/all')).status, 403);
    assert.equal((await call(student, 'PATCH', `/stops/${id}`, { approved: false })).status, 403);
    assert.equal((await call(student, 'DELETE', `/stops/${id}`)).status, 403);
  });

  test('editing one field keeps the aliases; lat without lng is rejected', async () => {
    const made = await call(student, 'POST', '/stops', place('QA Edit Me', north(EMPTY, 15000), { aliases: ['EM'] }));
    const id = made.data.stop._id;
    let r = await call(admin, 'PATCH', `/stops/${id}`, { area: 'Udupi' });
    assert.deepEqual(r.data.stop.aliases, ['EM']);
    r = await call(admin, 'PATCH', `/stops/${id}`, { lat: 13.3 });
    assert.equal(r.status, 400);
  });

  test('hiding or deleting a stop a ride started from: the ride keeps its label and route', async () => {
    // A student adds a place and immediately posts a ride from it (a quick pick).
    const made = await call(student, 'POST', '/stops', place('QA Ride Stop', north(EMPTY, 16000)));
    const stop = made.data.stop;
    const [lng, lat] = stop.location.coordinates;
    const posted = await call(student, 'POST', '/rides', {
      origin: { lat, lng, label: stop.name },
      destination: { lat: 13.35241, lng: 74.78725, label: 'Tiger Circle' },
      vehicleType: 'hatchback',
      fuelType: 'petrol',
      seatsTotal: 2,
      departureTime: inDays(2),
      pricePerSeat: 0,
    });
    assert.equal(posted.status, 201, posted.data?.message);
    const rideId = posted.data.ride._id;

    // Admin hides it: gone from the quick picks, still on the ride.
    assert.equal((await call(admin, 'PATCH', `/stops/${stop._id}`, { approved: false })).status, 200);
    const visible = await call(student, 'GET', '/stops');
    assert.ok(!visible.data.stops.some((s) => s._id === stop._id), 'gone from the picker');

    const all = await call(admin, 'GET', '/stops/all');
    const hidden = all.data.stops.find((s) => s._id === stop._id);
    assert.equal(hidden.approved, false);
    assert.equal(hidden.createdBy.name, 'QA stops-student', 'admin sees who added it');

    // Deleting is allowed now: rides store their own copy of each place.
    assert.equal((await call(admin, 'DELETE', `/stops/${stop._id}`)).status, 200);
    const ride = (await call(student, 'GET', `/rides/${rideId}`)).data.ride;
    assert.equal(ride.origin.label, 'QA Ride Stop', 'the ride still shows the place');
    assert.deepEqual(ride.origin.location.coordinates, [lng, lat]);
    assert.ok(ride.path.coordinates.length >= 2);
  });

  test('a hidden stop does not block its name; showing it again is refused with a clear message', async () => {
    // 1. Create "QA Twin" and hide it.
    const first = await call(student, 'POST', '/stops', place('QA Twin', north(EMPTY, 18000)));
    assert.equal(first.status, 201);
    const hiddenId = first.data.stop._id;
    assert.equal((await call(admin, 'PATCH', `/stops/${hiddenId}`, { approved: false })).status, 200);

    // 2. A new visible stop with the same name (different case) now succeeds.
    const second = await call(student, 'POST', '/stops', place('qa twin', north(EMPTY, 19000)));
    assert.equal(second.status, 201, second.data.message);

    // 3. Showing the hidden one would make two visible "QA Twin"s: refused.
    const show = await call(admin, 'PATCH', `/stops/${hiddenId}`, { approved: true });
    assert.equal(show.status, 409);
    assert.match(show.data.message, /^Can't show "QA Twin": a visible place called "qa twin" already exists/);

    // It stays hidden, and the database still has exactly one visible twin.
    const all = await call(admin, 'GET', '/stops/all');
    const twins = all.data.stops.filter((s) => s.name.toLowerCase() === 'qa twin');
    assert.deepEqual(twins.map((s) => s.approved).sort(), [false, true]);

    // 4. Renaming the hidden one first, then showing it, works.
    assert.equal((await call(admin, 'PATCH', `/stops/${hiddenId}`, { name: 'QA Twin (old)', approved: true })).status, 200);
  });

  test('renaming a stop to a visible stop\'s name -> 409 naming it', async () => {
    const made = await call(admin, 'POST', '/stops', place('QA Rename Me', north(EMPTY, 20000)));
    const r = await call(admin, 'PATCH', `/stops/${made.data.stop._id}`, { name: 'TIGER CIRCLE' });
    assert.equal(r.status, 409);
    assert.equal(r.data.message, 'A place called "Tiger Circle" already exists');
  });

  test('a stop no ride uses can be deleted', async () => {
    const made = await call(admin, 'POST', '/stops', place('QA Delete Me', north(EMPTY, 17000)));
    assert.equal((await call(admin, 'DELETE', `/stops/${made.data.stop._id}`)).status, 200);
    assert.equal((await call(admin, 'DELETE', `/stops/${made.data.stop._id}`)).status, 404);
  });
});
