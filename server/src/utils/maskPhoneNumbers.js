// Hides phone-number-like text in chat messages, so the in-app chat stays
// the only way riders and drivers coordinate (no numbers are shared).
//
// What counts as a phone number: a run of 10 or more digits, where the
// digits may be separated by spaces or dashes, optionally starting with "+".
// That covers:
//   9876543210   98765 43210   98765-43210   +91 98765 43210   0820-2571234
// and leaves ordinary numbers alone:
//   "10:30"   "Rs 120 for 2 seats"   "2026-12-01" (8 digits)   "123456789" (9)
//
// Limits (good to know for the viva): it can't catch numbers written in
// words ("nine eight seven...") or split by other characters (dots,
// brackets, letters). It's a nudge, not a guarantee.

const MASK = '[number hidden]';

// \+?            optional "+" (as in +91)
// \d             a digit
// (?:[\s-]*\d)*  more digits, each optionally after spaces or dashes
const DIGIT_RUN = /\+?\d(?:[\s-]*\d)*/g;
const MIN_DIGITS = 10;

// Returns { text, masked } where masked says whether anything was hidden.
export function maskPhoneNumbers(input) {
  let masked = false;
  const text = input.replace(DIGIT_RUN, (run) => {
    const digits = run.replace(/\D/g, '').length; // count only the digits
    if (digits < MIN_DIGITS) return run; // an ordinary number: keep it
    masked = true;
    return MASK;
  });
  return { text, masked };
}
