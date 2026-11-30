import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { geocodeLimiter, mapLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { geocodeQuerySchema } from '../validators/geocode.schemas.js';
import { lat, lng, latLngString } from '../validators/common.js';
import { searchPlaces, reverseGeocode } from '../services/nominatim.service.js';
import { getRoute } from '../services/osrm.service.js';

// Map helpers. All need a login, so strangers can't use our server as a free
// proxy to the OpenStreetMap services, and each user has a per-minute limit.
const router = Router();
router.use(requireAuth);

// GET /api/geocode/search?q=Manipal Lake -> places
router.get(
  '/search',
  geocodeLimiter,
  validate({ query: geocodeQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json({ ok: true, results: await searchPlaces(req.query.q) });
  })
);

// GET /api/geocode/reverse?lat=13.35&lng=74.78 -> { label }
router.get(
  '/reverse',
  mapLimiter,
  // Query values are text, so coerce to numbers, then apply the service-area limits.
  validate({ query: z.object({ lat: z.coerce.number().pipe(lat), lng: z.coerce.number().pipe(lng) }) }),
  asyncHandler(async (req, res) => {
    res.json({ ok: true, ...(await reverseGeocode(req.query.lat, req.query.lng)) });
  })
);

// GET /api/geocode/route?from=lat,lng&to=lat,lng -> road route from OSRM
// { coordinates: [[lng, lat], ...], distanceKm, durationMin, source }
router.get(
  '/route',
  mapLimiter,
  validate({ query: z.object({ from: latLngString, to: latLngString }) }),
  asyncHandler(async (req, res) => {
    const { from, to } = req.query;
    const route = await getRoute([
      [from.lng, from.lat],
      [to.lng, to.lat],
    ]);
    res.json({ ok: true, route });
  })
);

export default router;
