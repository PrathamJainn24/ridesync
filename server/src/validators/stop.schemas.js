import { z } from 'zod';
import { STOP_TYPES } from '../config/constants.js';
import { notEmpty, lat, lng } from './common.js';

const stopFields = {
  name: z.string().trim().min(2, 'Name is too short').max(80, 'Name is too long'),
  area: z.string().trim().min(2, 'Area is too short').max(60, 'Area is too long'),
  type: z.enum(STOP_TYPES, 'Choose a stop type'),
  lat, // both limited to SERVICE_AREA (see common.js)
  lng,
  // Optional nicknames. Duplicates (ignoring case) are dropped. No .default()
  // here: in Zod 4 a default would also fill in [] on a partial update and
  // wipe the aliases whenever an admin edits some other field.
  aliases: z
    .array(z.string().trim().min(1, 'Alias is empty').max(40, 'Alias is too long'))
    .max(10, 'At most 10 aliases')
    .transform((list) => list.filter((a, i) => list.findIndex((b) => b.toLowerCase() === a.toLowerCase()) === i))
    .optional(),
};

// The fields of a stop (also used by the seed script).
export const stopSchema = z.object(stopFields);

// POST /api/stops: anyone adding a stop. ignoreNearby = "I saw the
// 'Did you mean X?' prompt and still want a new stop". Visibility and
// createdBy are set by the server, never taken from the request.
export const createStopSchema = z.object({ ...stopFields, ignoreNearby: z.boolean().optional() });

// Admin editing a stop: any subset of fields, plus the approved (visible) flag.
export const updateStopSchema = z
  .object({ ...stopFields, approved: z.boolean() })
  .partial()
  .strict()
  .refine(notEmpty, 'Nothing to update')
  // A location needs both halves; changing only one would move the pin oddly.
  .refine((d) => ('lat' in d) === ('lng' in d), {
    message: 'Send lat and lng together',
    path: ['lat'],
  });
