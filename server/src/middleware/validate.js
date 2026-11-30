import { ApiError } from '../utils/ApiError.js';

// Validates req.body, req.query and req.params against Zod schemas.
// Pass only the parts you need:
//
//   router.post('/rides', validate({ body: createRideSchema }), handler);
//
// On success the parsed data replaces the original, so the handler gets clean,
// typed values (e.g. "3" coerced to 3) with unknown fields stripped.
// On failure it responds 400 with a list of which fields are wrong.
export const validate = (schemas) => (req, res, next) => {
  const errors = [];

  for (const part of ['body', 'query', 'params']) {
    const schema = schemas[part];
    if (!schema) continue;

    const result = schema.safeParse(req[part]);
    if (result.success) {
      req[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        errors.push({ location: part, path: issue.path.join('.'), message: issue.message });
      }
    }
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Validation failed', errors));
  }
  next();
};
