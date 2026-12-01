// Unit tests for the OSRM and Nominatim caches (no server needed).
// Instead of timing requests (which fails whenever the network is slow), we
// replace fetch with a fake that counts calls: a cached answer means the
// outside service was asked only once.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getRoute } from '../src/services/osrm.service.js';
import { searchPlaces } from '../src/services/nominatim.service.js';

const realFetch = globalThis.fetch;
let calls = [];

before(() => {
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/route/v1/')) {
      return {
        ok: true,
        json: async () => ({
          code: 'Ok',
          routes: [{ geometry: { coordinates: [[74.79434, 13.34674], [74.69786, 13.36201]] }, distance: 15500, duration: 1500 }],
        }),
      };
    }
    // Nominatim search
    return {
      ok: true,
      json: async () => [{ name: 'Royal Embassy', display_name: 'Royal Embassy, Manipal', lat: '13.35629', lon: '74.78313', osm_type: 'way', osm_id: 1 }],
    };
  };
});
after(() => {
  globalThis.fetch = realFetch;
});

test('OSRM: the same route twice calls OSRM once', async () => {
  calls = [];
  // Random points, so nothing from an earlier test run is already cached.
  const a = [74.79 + Math.random() / 1000, 13.34];
  const b = [74.7, 13.36 + Math.random() / 1000];
  const first = await getRoute([a, b]);
  const second = await getRoute([a, b]);
  assert.equal(calls.length, 1);
  assert.deepEqual(second, first);
  assert.equal(first.distanceKm, 15.5);
  assert.equal(first.source, 'osrm');
});

test('Nominatim: the same search twice (any case) calls Nominatim once', async () => {
  calls = [];
  const q = `royal embassy ${Math.random().toString(36).slice(2, 7)}`;
  const first = await searchPlaces(q);
  const second = await searchPlaces(q.toUpperCase());
  assert.equal(calls.length, 1);
  assert.deepEqual(second, first);
  assert.ok(calls[0].includes('User-Agent') === false, 'the User-Agent goes in a header, not the URL');
});
