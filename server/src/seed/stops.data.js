// Seed stops, with coordinates taken from OpenStreetMap (looked up 2026-11-30
// via Nominatim and Overpass). The comment on each line is the OSM object it
// came from, so you can check it: https://www.openstreetmap.org/<type>/<id>
//
// Places that could not be found on OSM are NOT here (no guessed pins).
// Add them later through the Admin page's map once you have checked a location.
//
// lat/lng here are normal map order; the seed script converts them to
// GeoJSON [lng, lat] for MongoDB. aliases are the short names students
// actually type; the stop picker's search matches them too.

export const STOPS = [
  // ---------- Manipal: colleges ----------
  { name: 'MIT (Manipal Institute of Technology)', area: 'Manipal', type: 'college', lat: 13.34674, lng: 74.79434, aliases: ['MIT'] }, // way/171870089 (campus centre)
  { name: 'KMC (Kasturba Medical College)', area: 'Manipal', type: 'college', lat: 13.35373, lng: 74.78913, aliases: ['KMC'] }, // way/133755116
  { name: 'MCHP (Manipal College of Health Professions)', area: 'Manipal', type: 'college', lat: 13.35628, lng: 74.78474, aliases: ['MCHP'] }, // way/1091930701
  { name: 'WGSHA (Welcomgroup Graduate School of Hotel Administration)', area: 'Manipal', type: 'college', lat: 13.35398, lng: 74.7909, aliases: ['WGSHA'] }, // way/1067055647
  { name: 'MSLS (School of Life Sciences)', area: 'Manipal', type: 'college', lat: 13.34507, lng: 74.78881, aliases: ['MSLS', 'SoLS'] }, // way/246982734

  // ---------- Manipal: MIT gates ----------
  { name: 'MIT Gate 2', area: 'Manipal', type: 'campus_area', lat: 13.34774, lng: 74.79319 }, // way/1493868576 "Gate 2" (Gate 2 Auto Stand is beside it)

  // ---------- Manipal: around campus ----------
  { name: 'Tiger Circle', area: 'Manipal', type: 'landmark', lat: 13.35241, lng: 74.78725, aliases: ['Tiger'] }, // way/1279985837
  { name: 'End Point', area: 'Manipal', type: 'hangout', lat: 13.37004, lng: 74.78483 }, // node/1828357312
  { name: 'Manipal Lake', area: 'Manipal', type: 'hangout', lat: 13.3423, lng: 74.78561 }, // way/120510755 (centre of the lake)
  { name: 'Manipal Bus Stand', area: 'Manipal', type: 'transport_hub', lat: 13.3516, lng: 74.78665 }, // node/1351124236 "Manipal Bus Stop"
  { name: 'KMC Greens', area: 'Manipal', type: 'campus_area', lat: 13.35348, lng: 74.78672 }, // way/186259462
  { name: 'Kasturba Hospital', area: 'Manipal', type: 'landmark', lat: 13.35381, lng: 74.79009 }, // node/6938695150
  { name: 'Dollops', area: 'Manipal', type: 'food', lat: 13.35176, lng: 74.78747 }, // node/2559569715
  { name: 'Mandavi Emerald', area: 'Manipal', type: 'hangout', lat: 13.35713, lng: 74.78359, aliases: ['Mandavi'] }, // way/588940857

  // ---------- Manipal: residences ----------
  { name: 'Royal Embassy', area: 'Manipal', type: 'residence', lat: 13.35629, lng: 74.78313 }, // way/1067057992
  { name: 'New International Hostel', area: 'Manipal', type: 'residence', lat: 13.35532, lng: 74.78494, aliases: ['NIH'] }, // way/410203313 "New International Hostel, Block A" (Blocks B and C are next to it)

  // ---------- Udupi ----------
  { name: 'Udupi Krishna Matha', area: 'Udupi', type: 'landmark', lat: 13.34117, lng: 74.752 }, // way/133179873
  { name: 'Udupi Railway Station', area: 'Udupi', type: 'transport_hub', lat: 13.3361, lng: 74.77076 }, // node/1422424831
  { name: 'Hangyo Ice Creams (Udupi)', area: 'Udupi', type: 'food', lat: 13.34026, lng: 74.7481 }, // node/1474305063

  // ---------- Around Udupi: coast and highway ----------
  { name: 'Malpe Beach', area: 'Around Udupi', type: 'hangout', lat: 13.36201, lng: 74.69786 }, // way/627844513
  { name: 'Kaup Beach', area: 'Around Udupi', type: 'hangout', lat: 13.21869, lng: 74.73885 }, // way/195721792 "Kapu Beach"
  { name: 'Brahmavar', area: 'Around Udupi', type: 'landmark', lat: 13.43369, lng: 74.74364 }, // node/459838905 "Brahmavara"

  // ---------- Mangaluru (long distance) ----------
  { name: 'Mangaluru International Airport', area: 'Mangaluru', type: 'transport_hub', lat: 12.95043, lng: 74.87225, aliases: ['Mangalore Airport', 'IXE'] }, // relation/20984353 (new terminal)
  { name: 'Mangaluru Central Railway Station', area: 'Mangaluru', type: 'transport_hub', lat: 12.8634, lng: 74.84324 }, // node/2671295574
  { name: 'Surathkal (NITK)', area: 'Mangaluru', type: 'landmark', lat: 13.01119, lng: 74.79606 }, // relation/10561893 (campus centre)
  { name: 'Forum Fiza Mall', area: 'Mangaluru', type: 'hangout', lat: 12.85798, lng: 74.83831 }, // way/284046121
  { name: 'City Centre Mall', area: 'Mangaluru', type: 'hangout', lat: 12.87125, lng: 74.84283 }, // way/132060062
];
