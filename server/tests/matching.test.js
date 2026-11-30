// Unit tests for the matching maths (no server or database needed).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { locateOnLine, matchRoute, sliceLine, bboxConditions } from '../src/services/matching.service.js';
import { simplifyLine } from '../src/utils/geo.js';

// Helpers to build points a known number of metres apart near Manipal.
const LAT = 13.35;
const M_PER_DEG_LAT = 111195;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180);
const east = (metres) => 74.78 + metres / M_PER_DEG_LNG; // longitude `metres` east of 74.78
const north = (metres) => LAT + metres / M_PER_DEG_LAT; // latitude `metres` north of LAT

// A straight 2 km route heading east.
const LINE = [
  [east(0), LAT],
  [east(2000), LAT],
];

describe('locateOnLine', () => {
  test('distance to the line and position along it', () => {
    const r = locateOnLine(LINE, [east(500), north(100)]);
    assert.ok(Math.abs(r.distanceM - 100) < 0.5, `distance ${r.distanceM}`);
    assert.ok(Math.abs(r.alongM - 500) < 0.5, `along ${r.alongM}`);
    assert.ok(Math.abs(r.lengthM - 2000) < 0.5, `length ${r.lengthM}`);
  });

  test('a point past the end is measured to the end point', () => {
    const r = locateOnLine(LINE, [east(2300), LAT]);
    assert.ok(Math.abs(r.distanceM - 300) < 0.5);
    assert.ok(Math.abs(r.alongM - 2000) < 0.5);
  });

  test('"along" adds up across segments (an L-shaped route)', () => {
    // 1 km east, then 1 km north.
    const L = [
      [east(0), LAT],
      [east(1000), LAT],
      [east(1000), north(1000)],
    ];
    const r = locateOnLine(L, [east(1050), north(400)]); // 50 m east of the second leg
    assert.ok(Math.abs(r.distanceM - 50) < 0.5);
    assert.ok(Math.abs(r.alongM - 1400) < 1, `along ${r.alongM}`);
  });
});

describe('matchRoute: radius edge cases', () => {
  const pickup = (offsetM) => [east(200), north(offsetM)];
  const drop = [east(1800), LAT];

  test('exactly at the radius matches (inclusive)', () => {
    // 499.9 m, because the projection is accurate to centimetres, not exactly 0.
    const m = matchRoute(LINE, pickup(499.9), drop, 500);
    assert.equal(m.matched, true);
  });

  test('just inside matches, just outside does not', () => {
    assert.equal(matchRoute(LINE, pickup(499), drop, 500).matched, true);
    const out = matchRoute(LINE, pickup(501), drop, 500);
    assert.equal(out.matched, false);
    assert.equal(out.reason, 'pickup_too_far');
  });

  test('a drop outside the radius is reported as such', () => {
    const m = matchRoute(LINE, pickup(0), [east(1800), north(-600)], 500);
    assert.equal(m.matched, false);
    assert.equal(m.reason, 'drop_too_far');
  });

  test('the radius is a setting: the same trip matches with a bigger one', () => {
    assert.equal(matchRoute(LINE, pickup(700), drop, 500).matched, false);
    assert.equal(matchRoute(LINE, pickup(700), drop, 750).matched, true);
  });
});

describe('matchRoute: direction', () => {
  test('pickup before drop matches, with the segment length', () => {
    const m = matchRoute(LINE, [east(300), north(50)], [east(1300), north(-50)], 500);
    assert.equal(m.matched, true);
    assert.ok(Math.abs(m.segmentM - 1000) < 1, `segment ${m.segmentM}`);
    assert.equal(m.pickupDistanceM, 50);
    assert.equal(m.dropDistanceM, 50);
  });

  test('the same trip the other way round is rejected', () => {
    const m = matchRoute(LINE, [east(1300), LAT], [east(300), LAT], 500);
    assert.equal(m.matched, false);
    assert.equal(m.reason, 'wrong_direction');
  });

  test('pickup and drop at the same spot is rejected', () => {
    const m = matchRoute(LINE, [east(500), LAT], [east(500), north(20)], 500);
    assert.equal(m.reason, 'wrong_direction');
  });

  test('the whole route matches with the full length as segment', () => {
    const m = matchRoute(LINE, LINE[0], LINE[1], 500);
    assert.equal(m.matched, true);
    assert.ok(Math.abs(m.segmentM - m.lengthM) < 0.01);
  });
});

describe('sliceLine (the highlighted part of the route)', () => {
  test('starts and ends at the matched positions', () => {
    const part = sliceLine(LINE, 500, 1500);
    assert.equal(part.length, 2);
    assert.ok(Math.abs(part[0][0] - east(500)) < 1e-7); // about 1 cm
    assert.ok(Math.abs(part[1][0] - east(1500)) < 1e-7);
  });

  test('keeps the corner when the part spans two segments', () => {
    const L = [
      [east(0), LAT],
      [east(1000), LAT],
      [east(1000), north(1000)],
    ];
    const part = sliceLine(L, 500, 1500);
    assert.equal(part.length, 3);
    assert.deepEqual(part[1], L[1]);
  });
});

describe('simplifyLine', () => {
  test('drops points that are on (or very near) a straight line', () => {
    const wobbly = [
      [east(0), LAT],
      [east(500), north(3)],
      [east(1000), LAT],
      [east(1000), LAT], // duplicate
      [east(1500), north(-2)],
      [east(2000), LAT],
    ];
    assert.deepEqual(simplifyLine(wobbly, 15), [wobbly[0], wobbly[5]]);
  });

  test('keeps a real bend, within the tolerance', () => {
    const bend = [
      [east(0), LAT],
      [east(1000), north(30)],
      [east(2000), LAT],
    ];
    assert.equal(simplifyLine(bend, 15).length, 3);
    assert.equal(simplifyLine(bend, 50).length, 2);
  });
});

describe('bboxConditions (the database prefilter)', () => {
  test('grows the box by the radius in both directions', () => {
    const c = bboxConditions({ lat: LAT, lng: 74.78 }, 500);
    const padLat = 500 / M_PER_DEG_LAT;
    assert.ok(Math.abs(c['bbox.minLat'].$lte - (LAT + padLat)) < 1e-9);
    assert.ok(Math.abs(c['bbox.maxLat'].$gte - (LAT - padLat)) < 1e-9);
    // A degree of longitude is shorter here, so the longitude padding is bigger.
    assert.ok(c['bbox.minLng'].$lte - 74.78 > padLat);
  });
});
