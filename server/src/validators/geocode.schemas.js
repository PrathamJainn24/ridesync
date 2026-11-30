import { z } from 'zod';

// GET /api/geocode/search?q=...
export const geocodeQuerySchema = z.object({
  q: z.string().trim().min(3, 'Type at least 3 characters').max(100, 'Search is too long'),
});
