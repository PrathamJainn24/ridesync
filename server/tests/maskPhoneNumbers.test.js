// Unit tests for hiding phone numbers in chat (no server needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskPhoneNumbers } from '../src/utils/maskPhoneNumbers.js';

const HIDDEN = '[number hidden]';

test('masks 10-digit numbers with or without spaces and dashes', () => {
  for (const phone of ['9876543210', '98765 43210', '98765-43210', '987-654-3210', '9 8 7 6 5 4 3 2 1 0', '98765 - 43210']) {
    const r = maskPhoneNumbers(`Call me on ${phone} ok`);
    assert.equal(r.text, `Call me on ${HIDDEN} ok`, phone);
    assert.equal(r.masked, true, phone);
  }
});

test('masks the +91 / 0 prefix together with the number', () => {
  for (const phone of ['+91 98765 43210', '+91-9876543210', '+919876543210', '919876543210', '09876543210', '0820-2571234']) {
    assert.equal(maskPhoneNumbers(phone).text, HIDDEN, phone);
  }
});

test('masks every number in a message', () => {
  const r = maskPhoneNumbers('Mine: 9876543210, or my friend: +91 91234 56789.');
  assert.equal(r.text, `Mine: ${HIDDEN}, or my friend: ${HIDDEN}.`);
});

test('leaves ordinary numbers alone', () => {
  for (const ok of [
    'Leaving at 10:30',
    'Rs 120 for 2 seats',
    'Meet on 2026-12-01',
    'Gate 2 in 15 min',
    'Room 123456789', // 9 digits: not a phone number
    'Seats 1 2 3',
  ]) {
    const r = maskPhoneNumbers(ok);
    assert.equal(r.text, ok, ok);
    assert.equal(r.masked, false, ok);
  }
});

test('says nothing was masked when nothing was', () => {
  assert.deepEqual(maskPhoneNumbers("I'm at the pickup point"), { text: "I'm at the pickup point", masked: false });
});
