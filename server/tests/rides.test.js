// Ride posts, the feed, search, women-only rules and settings.
// Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, makeUser, call, inDays, inHours, snapshotSettings, cleanup, PLACES, rideBody, postRide, pointOnRoute } from './helpers.js';
import { startOfIndiaDay } from '../src/services/feed.service.js';

let admin, female, male, savedSettings;

before(async () => {
  await connect();
  savedSettings = await snapshotSettings();
  admin = await makeUser('rides-admin', { role: 'admin' });
  female = await makeUser('rides-female', { gender: 'female' });
  male = await makeUser('rides-male');
});
after(() => cleanup(savedSettings));

// Every post visible in a feed section, following "load more" to the end.
async function wholeFeed(who, section) {
  const all = [];
  let cursor = null;
  do {
    const r = await call(who, 'GET', `/rides/feed?section=${section}${cursor ? `&cursor=${cursor}` : ''}`);
    assert.equal(r.status, 200, r.data?.message);
    all.push(...r.data.rides);
    cursor = r.data.nextCursor;
  } while (cursor);
  return all;
}
const ids = (rides) => rides.map((r) => r._id);

describe('quote and route', () => {
  test('the quote includes the road route and the fare formula', async () => {
    const r = await call(male, 'POST', '/rides/quote', { ...rideBody(), departureTime: undefined, pricePerSeat: undefined });
    assert.equal(r.status, 200, r.data?.message);
    const { quote: q, route } = r.data;
    const perSeat = (q.distanceKm * (q.fuelPricePerLitre / q.mileageKmpl)) / (q.seatsTotal + 1);
    assert.equal(q.suggestedPrice, Math.round(perSeat));
    assert.equal(q.maxPrice, Math.ceil(perSeat * 1.2));
    assert.ok(q.durationMin > 0);
    assert.ok(route.coordinates.length >= 2);
  });

  test('vehicle rules and same-spot check -> 400', async () => {
    let r = await call(male, 'POST', '/rides/quote', { ...rideBody({ vehicleType: 'bike', fuelType: 'diesel', seatsTotal: 2 }) });
    const paths = r.data.details.map((d) => d.path);
    assert.ok(paths.includes('seatsTotal') && paths.includes('fuelType'));
    r = await call(male, 'POST', '/rides/quote', rideBody({ destination: { ...PLACES.mit, label: 'Also MIT' } }));
    assert.equal(r.status, 400);
  });

  test('points outside the service area -> 400', async () => {
    const r = await call(male, 'POST', '/rides/quote', rideBody({ destination: { lat: 15.49, lng: 73.82, label: 'Goa' } }));
    assert.equal(r.status, 400);
  });
});

describe('posting', () => {
  test('a post stores labels, the route line and its classification', async () => {
    const ride = await postRide(male, { destination: PLACES.airport, note: '  Leaving from the main gate. <b>Not bold</b>  ' });
    assert.equal(ride.origin.label, 'MIT');
    assert.equal(ride.destination.label, 'Mangaluru Airport');
    assert.equal(ride.path.type, 'LineString');
    assert.equal(ride.destinationType, 'transport_hub');
    assert.equal(ride.destinationArea, 'Mangaluru');
    assert.equal(ride.note, 'Leaving from the main gate. <b>Not bold</b>', 'trimmed, stored as plain text');
    assert.equal(ride.driver.name, 'QA rides-male');
    assert.equal(ride.driver.email, undefined, 'no email exposed');
  });

  test('note over 280 characters -> 400', async () => {
    const r = await call(male, 'POST', '/rides', rideBody({ note: 'x'.repeat(281) }));
    assert.equal(r.status, 400);
  });

  test('price above the cap, or departure in the past -> 400', async () => {
    const q = (await call(male, 'POST', '/rides/quote', rideBody())).data.quote;
    assert.equal((await call(male, 'POST', '/rides', rideBody({ pricePerSeat: q.maxPrice + 1 }))).status, 400);
    assert.equal((await call(male, 'POST', '/rides', rideBody({ departureTime: inHours(-1) }))).status, 400);
  });

  test('at most 10 posts per day', async () => {
    const busy = await makeUser('rides-busy');
    for (let i = 0; i < 10; i++) await postRide(busy, { departureTime: inDays(3 + i / 24) });
    const r = await call(busy, 'POST', '/rides', rideBody());
    assert.equal(r.status, 429);
  });
});

describe('feed', () => {
  let toAirport, toUdupi, toManipal, nextHour;

  before(async () => {
    toAirport = await postRide(female, { destination: PLACES.airport, departureTime: inDays(4) });
    toUdupi = await postRide(female, { destination: PLACES.krishna, departureTime: inDays(4.1) });
    toManipal = await postRide(female, { origin: PLACES.malpe, destination: PLACES.endPoint, departureTime: inDays(4.2), pricePerSeat: 0 });
    nextHour = await postRide(female, { departureTime: inHours(1) });
  });

  test('sections filter by destination', async () => {
    const stations = ids(await wholeFeed(male, 'stations'));
    assert.ok(stations.includes(toAirport._id));
    assert.ok(!stations.includes(toUdupi._id));
    assert.ok(ids(await wholeFeed(male, 'udupi')).includes(toUdupi._id));
    const manipal = ids(await wholeFeed(male, 'manipal'));
    assert.ok(manipal.includes(toManipal._id));
    assert.ok(!manipal.includes(toAirport._id));
  });

  test('"today" / "tomorrow" follow the India calendar day', async () => {
    const isTodayInIndia = new Date(nextHour.departureTime) < startOfIndiaDay(new Date(), 1);
    const today = ids(await wholeFeed(male, 'today'));
    const tomorrow = ids(await wholeFeed(male, 'tomorrow'));
    assert.equal(today.includes(nextHour._id), isTodayInIndia);
    assert.equal(tomorrow.includes(nextHour._id), !isTodayInIndia);
    assert.ok(!today.includes(toAirport._id) && !tomorrow.includes(toAirport._id));
  });

  test('sorted by departure, paginated without repeats, no full or cancelled rides', async () => {
    const all = await wholeFeed(male, 'all');
    const times = all.map((r) => new Date(r.departureTime).getTime());
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
    assert.equal(new Set(ids(all)).size, all.length, 'no ride appears twice across pages');
    assert.ok(all.length > 10, 'more than one page was needed');
    assert.ok(all.every((r) => r.status === 'scheduled' && r.seatsAvailable > 0 && !r.path));
  });

  test('cancelling a ride takes it off the feed', async () => {
    const ride = await postRide(male, { departureTime: inDays(5) });
    assert.equal((await call(male, 'PATCH', `/rides/${ride._id}/cancel`)).status, 200);
    assert.ok(!ids(await wholeFeed(female, 'all')).includes(ride._id));
    assert.equal((await call(female, 'PATCH', `/rides/${ride._id}/cancel`)).status, 404, "can't cancel someone else's");
  });

  test('admin removes a post; others cannot', async () => {
    const ride = await postRide(male, { departureTime: inDays(5.5) });
    assert.equal((await call(female, 'DELETE', `/rides/${ride._id}`)).status, 403);
    assert.equal((await call(admin, 'DELETE', `/rides/${ride._id}`)).status, 200);
    assert.ok(!ids(await wholeFeed(female, 'all')).includes(ride._id));
    assert.equal((await call(female, 'GET', `/rides/${ride._id}`)).status, 404);
    const mine = await call(male, 'GET', '/rides/mine');
    assert.equal(mine.data.rides.find((r) => r._id === ride._id).status, 'removed', 'the poster still sees it, marked removed');
  });
});

describe('women-only', () => {
  let womenRide;
  before(async () => {
    womenRide = await postRide(female, { womenOnly: true, departureTime: inDays(6) });
  });

  test('only female users can post them', async () => {
    assert.equal((await call(male, 'POST', '/rides', rideBody({ womenOnly: true }))).status, 403);
  });

  test('invisible to others in the feed, the tab, detail and search', async () => {
    assert.ok(!ids(await wholeFeed(male, 'all')).includes(womenRide._id));
    assert.equal((await call(male, 'GET', '/rides/feed?section=women')).status, 403);
    assert.equal((await call(male, 'GET', `/rides/${womenRide._id}`)).status, 404);
    const q = `pickup=${PLACES.mit.lat},${PLACES.mit.lng}&drop=${PLACES.malpe.lat},${PLACES.malpe.lng}&from=${inDays(5.9)}&to=${inDays(6.1)}`;
    const r = await call(male, 'GET', `/rides/search?${q}`);
    assert.ok(!r.data.results.some((x) => x.ride._id === womenRide._id));
  });

  test('visible to female users', async () => {
    const other = await makeUser('rides-female2', { gender: 'female' });
    assert.ok(ids(await wholeFeed(other, 'women')).includes(womenRide._id));
    assert.equal((await call(other, 'GET', `/rides/${womenRide._id}`)).status, 200);
  });

  test('booking a women-only ride: male -> 403', async () => {
    const r = await call(male, 'POST', '/bookings', { ride: womenRide._id, pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 });
    assert.equal(r.status, 403);
  });
});

describe('search on the map', () => {
  let ride;
  before(async () => {
    ride = await postRide(female, { departureTime: inDays(7) });
  });

  const query = (pickup, drop, extra = '') =>
    `/rides/search?pickup=${pickup.lat},${pickup.lng}&drop=${drop.lat},${drop.lng}&from=${inDays(6.9)}&to=${inDays(7.1)}${extra}`;

  test('a pickup and drop along the route match, with the segment and fare', async () => {
    const mid = await pointOnRoute(male, ride._id, 0.5);
    const r = await call(male, 'GET', query(PLACES.mit, mid));
    assert.equal(r.status, 200, r.data?.message);
    const hit = r.data.results.find((x) => x.ride._id === ride._id);
    assert.ok(hit, 'the ride was found');
    assert.ok(hit.trip.segmentKm > 0 && hit.trip.segmentKm < ride.pricing.distanceKm);
    assert.ok(hit.trip.fare.farePerSeat <= ride.pricePerSeat);
    assert.ok(hit.trip.segment.length >= 2, 'the matched segment comes back for the map');
  });

  test('the opposite direction does not match', async () => {
    const mid = await pointOnRoute(male, ride._id, 0.5);
    const r = await call(male, 'GET', query(mid, PLACES.mit));
    assert.ok(!r.data.results.some((x) => x.ride._id === ride._id));
  });

  test('outside the time window, or too many seats, does not match', async () => {
    const mid = await pointOnRoute(male, ride._id, 0.5);
    const late = `/rides/search?pickup=${PLACES.mit.lat},${PLACES.mit.lng}&drop=${mid.lat},${mid.lng}&from=${inDays(7.2)}&to=${inDays(7.5)}`;
    assert.ok(!(await call(male, 'GET', late)).data.results.some((x) => x.ride._id === ride._id));
    assert.ok(!(await call(male, 'GET', query(PLACES.mit, mid, '&seats=4'))).data.results.some((x) => x.ride._id === ride._id));
  });

  test('your own rides are not offered to you', async () => {
    const r = await call(female, 'GET', query(PLACES.mit, PLACES.malpe));
    assert.ok(!r.data.results.some((x) => x.ride._id === ride._id));
  });

  test('bad search input -> 400', async () => {
    assert.equal((await call(male, 'GET', '/rides/search?pickup=abc&drop=1,2&from=x&to=y')).status, 400);
    const backwards = `/rides/search?pickup=13.35,74.78&drop=13.36,74.7&from=${inDays(2)}&to=${inDays(1)}`;
    assert.equal((await call(male, 'GET', backwards)).status, 400);
  });
});

describe('settings', () => {
  test('only admins change settings', async () => {
    assert.equal((await call(male, 'PATCH', '/settings', { petrolPrice: 60 })).status, 403);
  });

  test('admin changes petrol price and the next quote uses it', async () => {
    assert.equal((await call(admin, 'PATCH', '/settings', { petrolPrice: 105.5 })).status, 200);
    const r = await call(male, 'POST', '/rides/quote', rideBody());
    assert.equal(r.data.quote.fuelPricePerLitre, 105.5);
  });

  test('admin sets the match radius within 100-2000 m', async () => {
    const r = await call(admin, 'PATCH', '/settings', { matchRadiusM: 750 });
    assert.equal(r.data.settings.matchRadiusM, 750);
    assert.equal((await call(admin, 'PATCH', '/settings', { matchRadiusM: 50 })).status, 400);
  });
});
