import { z } from 'zod';
import { notEmpty } from './common.js';

const price = z.number().min(50, 'Price looks too low').max(300, 'Price looks too high');

const radius = z.number().int('Use whole metres').min(100, 'At least 100 m').max(2000, 'At most 2000 m');

// PATCH /api/settings (admin)
export const updateSettingsSchema = z
  .object({ petrolPrice: price, dieselPrice: price, matchRadiusM: radius })
  .partial()
  .strict()
  .refine(notEmpty, 'Nothing to update');
