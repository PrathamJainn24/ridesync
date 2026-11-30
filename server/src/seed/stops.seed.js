// Loads the stops in stops.data.js into MongoDB as approved stops.
//
//   npm run seed:stops            adds stops that don't exist yet (safe to re-run)
//   npm run seed:stops -- --force also overwrites existing stops with the file's
//                                 values (undoes any edits an admin made)
//
// Matching is by name, ignoring case, so re-running never creates duplicates,
// and it never touches student suggestions with other names.
//
// Aliases are always merged in ($addToSet), even without --force: new
// aliases in the file reach existing stops, and aliases an admin added stay.
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { Stop, toGeoPoint, NAME_COLLATION } from '../models/Stop.js';
import { Settings } from '../models/Settings.js';
import { stopSchema } from '../validators/stop.schemas.js';
import { STOPS } from './stops.data.js';

const force = process.argv.includes('--force');

await connectDB();
// Make the database's indexes match the model: creates missing ones (2dsphere,
// unique visible name) and drops ones the model no longer has (the old name_1).
const dropped = await Stop.syncIndexes();
if (dropped.length) console.log(`Dropped old indexes: ${dropped.join(', ')}`);

let added = 0;
let updated = 0;
const skipped = [];
for (const raw of STOPS) {
  // Run the same validation the API uses, so bad seed data fails loudly.
  const { lat, lng, aliases = [], ...fields } = stopSchema.parse(raw);
  const doc = { ...fields, location: toGeoPoint({ lat, lng }) };

  // Find the seeded copy by name: seeded stops are the ones with no createdBy.
  // (Since names only need to be unique among visible stops, a student's
  // stop or a hidden stop could share a name; we must not touch those.)
  //
  // approved: true is only set when the stop is first inserted, so even
  // --force never un-hides a stop an admin hid.
  //
  // MongoDB refuses two operators on the same field, so aliases are kept out
  // of doc and handled only by $addToSet ($each = add every item, skip ones
  // already there). On insert, $addToSet creates the array.
  //
  // timestamps: false stops Mongoose adding "updatedAt = now" to every update,
  // which would make every stop count as "updated" on every run. We set the
  // timestamps ourselves: both on insert, updatedAt when --force changes it.
  const now = new Date();
  const onInsert = { approved: true, createdAt: now, ...(force ? {} : { ...doc, updatedAt: now }) };
  try {
    const result = await Stop.updateOne(
      { name: fields.name, createdBy: { $exists: false } },
      {
        ...(force && { $set: { ...doc, updatedAt: now } }),
        $setOnInsert: onInsert,
        $addToSet: { aliases: { $each: aliases } },
      },
      { upsert: true, collation: NAME_COLLATION, timestamps: false }
    );
    if (result.upsertedCount) added++;
    else if (result.modifiedCount) updated++;
  } catch (err) {
    // 11000 = duplicate key: a student's visible stop already has this name.
    if (err.code !== 11000) throw err;
    skipped.push(fields.name);
  }
}

await Settings.getGlobal(); // creates default fuel prices if missing

const unchanged = STOPS.length - added - updated - skipped.length;
console.log(`Stops: ${added} added, ${updated} updated, ${unchanged} unchanged (${STOPS.length} in file).`);
if (skipped.length) {
  console.log(`Skipped (a visible stop added by a user already has the name): ${skipped.join(', ')}`);
}
await mongoose.disconnect();
