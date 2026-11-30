// Express 4 does not catch errors thrown inside async route handlers
// (a rejected promise would be unhandled and the request would hang).
// Wrapping a handler forwards any error to next(), so it reaches the error handler.
//
//   router.get('/', asyncHandler(async (req, res) => { ... }));
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
