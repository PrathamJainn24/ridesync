// Unit tests for feed sections, destination classification and the rider
// fare (no server or database needed).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyDestination, startOfIndiaDay, sectionFilter, visibilityFilter } from '../src/services/feed.service.js';
import { riderFare, calculateFare } from '../src/services/pricing.service.js';

describe('classifyDestination', () => {
  const airport = { area: 'Mangaluru', type: 'transport_hub' };

  test('takes the nearest stop’s area and type', () => {
    assert.deepEqual(classifyDestination({ stop: airport, distanceM: 120 }), {
      destinationArea: 'Mangaluru',
      destinationType: 'transport_hub',
    });
  });

  test('up to 3 km counts; beyond that, or no stop at all, is "Other"', () => {
    assert.equal(classifyDestination({ stop: airport, distanceM: 3000 }).destinationArea, 'Mangaluru');
    assert.deepEqual(classifyDestination({ stop: airport, distanceM: 3001 }), { destinationArea: 'Other', destinationType: 'other' });
    assert.deepEqual(classifyDestination(null), { destinationArea: 'Other', destinationType: 'other' });
  });
});

describe('"today" in India time', () => {
  test('late evening UTC is already the next day in India', () => {
    // 20:00 UTC on 1 Dec = 01:30 IST on 2 Dec, so "today" starts at 2 Dec 00:00 IST.
    assert.equal(startOfIndiaDay(new Date('2026-12-01T20:00:00Z')).toISOString(), '2026-12-01T18:30:00.000Z');
  });

  test('one minute before Indian midnight is still the previous day', () => {
    assert.equal(startOfIndiaDay(new Date('2026-12-01T18:29:00Z')).toISOString(), '2026-11-30T18:30:00.000Z');
  });

  test('today and tomorrow filters cover exactly one India day each', () => {
    const now = new Date('2026-12-01T05:00:00Z'); // 10:30 IST on 1 Dec
    assert.deepEqual(sectionFilter('today', now), {
      departureTime: { $gte: new Date('2026-11-30T18:30:00Z'), $lt: new Date('2026-12-01T18:30:00Z') },
    });
    assert.deepEqual(sectionFilter('tomorrow', now), {
      departureTime: { $gte: new Date('2026-12-01T18:30:00Z'), $lt: new Date('2026-12-02T18:30:00Z') },
    });
  });
});

describe('section filters', () => {
  test('each tab filters on the stored classification', () => {
    assert.deepEqual(sectionFilter('all'), {});
    assert.deepEqual(sectionFilter('stations'), { destinationType: { $in: ['transport_hub'] } });
    assert.deepEqual(sectionFilter('udupi'), { destinationArea: { $in: ['Udupi'] } });
    assert.deepEqual(sectionFilter('manipal'), { destinationArea: { $in: ['Manipal'] } });
    assert.deepEqual(sectionFilter('women'), { womenOnly: true });
    assert.throws(() => sectionFilter('nope'));
  });

  test('women-only rides are filtered out for anyone not female', () => {
    assert.deepEqual(visibilityFilter({ gender: 'male' }), { womenOnly: false });
    assert.deepEqual(visibilityFilter({ gender: 'other' }), { womenOnly: false });
    assert.deepEqual(visibilityFilter({ gender: 'female' }), {});
  });
});

describe('riderFare (fare for the rider’s own segment)', () => {
  // 20 km, ₹100/L, 20 km/L, 3 seats: fuel ₹100, suggested ₹25 per seat.
  const ride = (pricePerSeat) => ({
    pricePerSeat,
    mileageKmpl: 20,
    seatsTotal: 3,
    pricing: { distanceKm: 20, fuelPricePerLitre: 100 },
  });

  test('same formula as posting', () => {
    assert.equal(calculateFare({ distanceKm: 20, fuelPricePerLitre: 100, mileageKmpl: 20, seatsTotal: 3 }).suggestedPrice, 25);
  });

  test('the whole route costs exactly the ride’s price', () => {
    assert.equal(riderFare({ ride: ride(25), segmentFraction: 1 }).farePerSeat, 25);
    assert.equal(riderFare({ ride: ride(30), segmentFraction: 1 }).farePerSeat, 30);
  });

  test('half the route costs half, at the driver’s price level', () => {
    const r = riderFare({ ride: ride(25), segmentFraction: 0.5 });
    assert.equal(r.segmentKm, 10);
    assert.equal(r.suggestedPerSeat, 13); // 12.5 rounded
    assert.equal(r.farePerSeat, 13);
    assert.equal(riderFare({ ride: ride(30), segmentFraction: 0.5 }).farePerSeat, 15); // 120% of 12.5
  });

  test('never more than 120% of the segment’s suggested fare', () => {
    // A price above the cap shouldn't exist, but the fare caps it anyway.
    assert.equal(riderFare({ ride: ride(50), segmentFraction: 0.5 }).farePerSeat, 15);
  });

  test('free rides stay free; seats multiply', () => {
    assert.equal(riderFare({ ride: ride(0), segmentFraction: 0.7 }).fare, 0);
    const r = riderFare({ ride: ride(25), segmentFraction: 1, seats: 2 });
    assert.equal(r.fare, 50);
  });
});
