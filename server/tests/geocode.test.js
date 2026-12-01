// Place search (our server -> Nominatim). Needs internet access.
// Run with `npm test` while the dev server is running.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, makeUser, call, cleanup } from './helpers.js';

let student, other;

before(async () => {
  await connect();
  student = await makeUser('geo-student');
  other = await makeUser('geo-other');
});
after(() => cleanup());

const search = (who, q) => call(who, 'GET', `/geocode/search?q=${encodeURIComponent(q)}`);
const inServiceArea = (p) => p.lat >= 12.7 && p.lat <= 13.6 && p.lng >= 74.6 && p.lng <= 75.1;

test('needs a login, and at least 3 characters', async () => {
  assert.equal((await search(null, 'Manipal Lake')).status, 401);
  assert.equal((await search(student, 'ab')).status, 400);
});

test('finds a place, only inside the service area', async () => {
  const r = await search(student, 'Royal Embassy');
  assert.equal(r.status, 200);
  assert.ok(r.data.results.length > 0);
  assert.equal(r.data.results[0].osm, 'way/1067057992');
  assert.ok(r.data.results.every(inServiceArea));
});

// That this is served from the cache is checked exactly in mapCaches.test.js
// (by counting calls to Nominatim); timing it here was flaky on slow networks.
test('a repeat search (any case) gives the same answer', async () => {
  const first = await search(student, 'Royal Embassy');
  const again = await search(student, 'ROYAL EMBASSY');
  assert.equal(again.status, 200);
  assert.deepEqual(again.data.results, first.data.results);
});

test('two new searches at once are sent at least 1 s apart', async () => {
  // Random suffixes make sure neither is cached from an earlier run.
  const tag = Math.random().toString(36).slice(2, 6);
  const t = Date.now();
  const [a, b] = await Promise.all([search(student, `Malpe ${tag}`), search(student, `Kaup ${tag}`)]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.ok(Date.now() - t >= 1000, `${Date.now() - t} ms`);
});

test('each user gets 20 searches a minute (cached ones count too)', async () => {
  let limited = 0;
  for (let i = 0; i < 20; i++) if ((await search(student, 'Royal Embassy')).status === 429) limited++;
  assert.ok(limited > 0, 'some requests were limited');
  assert.equal((await search(other, 'Royal Embassy')).status, 200, 'another user is unaffected');
});

test('reverse geocoding: a saved stop’s name when within 75 m, else an OSM label', async () => {
  const near = await call(student, 'GET', '/geocode/reverse?lat=13.35250&lng=74.78730');
  assert.equal(near.status, 200);
  assert.deepEqual([near.data.label, near.data.source], ['Tiger Circle', 'stop']);

  const r = await call(other, 'GET', '/geocode/reverse?lat=13.3300&lng=74.8100');
  assert.equal(r.status, 200, r.data?.message);
  assert.equal(r.data.source, 'nominatim');
  assert.ok(r.data.label.length > 0);

  assert.equal((await call(other, 'GET', '/geocode/reverse?lat=15.49&lng=73.82')).status, 400, 'outside the area');
});

// The cache itself is checked exactly in mapCaches.test.js.
test('road route between two points', async () => {
  const q = '/geocode/route?from=13.34674,74.79434&to=13.36201,74.69786';
  const r = await call(other, 'GET', q);
  assert.equal(r.status, 200, r.data?.message);
  const { route } = r.data;
  assert.ok(route.distanceKm > 5 && route.durationMin > 0);
  assert.ok(route.coordinates.length >= 2);
  const again = await call(other, 'GET', q);
  assert.deepEqual(again.data.route, route, 'the same route again');
  assert.equal((await call(other, 'GET', '/geocode/route?from=1,2&to=3')).status, 400);
});
