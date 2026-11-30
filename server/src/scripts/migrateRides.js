// One-off migration: converts rides posted with the old design
// (route = list of stop ids) to the new one (origin, destination, path).
//
//   npm run migrate:rides
//
// For each old ride:
//   - origin = its first stop, destination = its last stop, using the stop
//     names as labels (copied, so later stop changes don't affect the ride)
//   - path = the OSRM road route through ALL its stops, so the route the
//     driver planned is kept exactly
//   - bbox, destination area/type and duration are filled in
//   - the old route field is removed
// Safe to run again: rides already converted are skipped.
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { Stop } from '../models/Stop.js';
import { getRoute } from '../services/osrm.service.js';
import { boundingBox } from '../utils/geo.js';
import { classifyDestination } from '../services/feed.service.js';
import { haversineKm } from '../utils/geo.js';

await connectDB();
// Use the raw collection: the Ride model no longer has a "route" field.
const rides = mongoose.connection.db.collection('rides');
const old = await rides.find({ route: { $exists: true } }).toArray();
console.log(`Found ${old.length} ride(s) to convert.`);

for (const ride of old) {
  const stops = await Stop.find({ _id: { $in: ride.route } });
  const byId = new Map(stops.map((s) => [s._id.toString(), s]));
  const ordered = ride.route.map((id) => byId.get(id.toString()));
  if (ordered.some((s) => !s)) {
    console.log(`  ${ride._id}: skipped, one of its stops no longer exists`);
    continue;
  }

  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const route = await getRoute(ordered.map((s) => s.location.coordinates));

  // Nearest visible stop to the destination, for the feed tabs.
  const [nearest] = await Stop.find({
    approved: true,
    location: { $near: { $geometry: last.location, $maxDistance: 3000 } },
  }).limit(1);
  const classification = classifyDestination(
    nearest ? { stop: nearest, distanceM: haversineKm(last.location.coordinates, nearest.location.coordinates) * 1000 } : null
  );

  await rides.updateOne(
    { _id: ride._id },
    {
      $set: {
        origin: { label: first.name, location: { type: 'Point', coordinates: first.location.coordinates } },
        destination: { label: last.name, location: { type: 'Point', coordinates: last.location.coordinates } },
        path: { type: 'LineString', coordinates: route.coordinates },
        bbox: boundingBox(route.coordinates),
        ...classification,
        note: ride.note ?? '',
        'pricing.durationMin': route.durationMin,
      },
      $unset: { route: '' },
    }
  );
  console.log(
    `  ${ride._id}: ${ordered.map((s) => s.name).join(' -> ')} => ${first.name} -> ${last.name} ` +
      `(${route.coordinates.length} path points via ${route.source}, ${classification.destinationArea}/${classification.destinationType})`
  );
}

await mongoose.disconnect();
