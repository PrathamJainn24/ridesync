# RideSync: Phase Plan (Scratch to Delivered)

Total: about 6 to 7 weeks, working solo or in a pair. Every phase ends with a **demoable checkpoint** and an **exit checklist**. Do not start the next phase until the checklist is green.

---

## Phase 0: Setup and Foundations (Days 1-2)
**Goal:** A running skeleton on both sides, with the repo ready for daily commits.

- [ ] `git init`, push to GitHub, protect `main`, work on feature branches
- [ ] `cd server && npm install`, `cd client && npm install`
- [ ] Copy `.env.example` to `.env` in both folders
- [ ] Create a free MongoDB Atlas cluster, or run MongoDB locally
- [ ] Express boots, connects to Mongo, `GET /api/health` returns `{ ok: true }`
- [ ] React boots with Vite and the proxy works (`/api/health` from the client)
- [ ] Central error handler, `ApiError`, `asyncHandler`, and Zod validation middleware
- [ ] Decide the UI library or CSS approach (plain CSS, Tailwind, or MUI) and stick to it

**Checkpoint:** the client page shows "API: OK".

---

## Phase 1: Authentication and Users (Week 1)
**Goal:** Only verified college students can sign in.

- [ ] `User` model: name, email, passwordHash, gender, emergencyContact, verified, ratingAvg, ratingCount
- [ ] Register (restricted to `ALLOWED_EMAIL_DOMAIN`), login, logout
- [ ] Email verification link (Nodemailer, with Ethereal or Mailtrap in dev)
- [ ] JWT in an httpOnly cookie, with `auth` and `role` middleware
- [ ] Rate limiting on auth routes
- [ ] React: Login, Register, VerifyEmail pages, `AuthContext`, `ProtectedRoute`
- [ ] Profile page (edit emergency contact)

**Checkpoint:** register, verify by email, log in, see a protected page.

---

## Phase 2: Places, Maps and Pricing (Week 1-2)
**Goal:** A shared map of campus places, a map pin picker, and a fair fuel-based fare.

- [ ] `Stop` model (shown as "popular places"): name, area, type (college, campus_area, hangout, food, transport_hub, landmark, residence, shop), optional `aliases[]`, GeoJSON `location` with a `2dsphere` index, `approved` (= visible), `createdBy`
- [ ] `seed/stops.seed.js` with real stops near campus, coordinates looked up on OpenStreetMap (never guessed)
- [ ] **Instant stops:** any logged-in student can add a place (`POST /stops`) and use it immediately; there is no approval queue
  - Map pin picker (Leaflet, OSM tiles) with click-to-drop, drag, typed or pasted coordinates, "use my location", and a place-name search through the server (`GET /geocode/search`: Nominatim, 1 request/s, cached)
  - **Nearby check:** a `$near` query on the 2dsphere index finds visible stops within 75 m of the new pin; the server returns them with a 409, and the client asks "Did you mean X?" (use X, or create anyway with `ignoreNearby`)
  - Safeguards: at most 10 new stops per student per 24 hours (admins exempt), coordinates inside `SERVICE_AREA`, name 2 to 80 characters, names unique (ignoring case) among visible stops
- [ ] Admin cleanup (no approvals): edit, **hide** (`approved: false`) and delete stops. Rides store their own copy of each place, so hiding or deleting a stop never affects a ride
- [ ] `Settings` model (admin-editable): petrol and diesel prices, `matchRadiusM` (default 500 m)
- [ ] `pricing.service.js`: suggested fare = road distance x (fuel price / mileage) / (seats + 1), capped at 120%

**Checkpoint:** add a place on the map; it is instantly a quick pick for everyone.

---

## Phase 3: Ride Feed, Map Posting, Matching and Bookings (Week 2-3)
**Goal:** A tweet-style feed of ride offers; anyone can offer a ride or request a seat, and seats are never double-booked.

There are no driver or rider roles: any verified user can do both. Out of scope for now: "I need a ride" requests, notifications, live tracking, chat and settling up after the ride.

**Ride posts (offers)**
- [ ] `Ride`: `driver` (whoever posted it), `origin` and `destination` as free map points, each `{ label, location }` with the label from reverse geocoding (`GET /geocode/reverse`, which uses a saved stop's name within 75 m and Nominatim otherwise). Saved stops are optional "popular places" quick picks
- [ ] `note`: plain text, up to 280 characters after trimming, always rendered as text (never HTML)
- [ ] Road route from OSRM (`GET /geocode/route`: geometry, distance, duration; cached, 1 request/s). On posting, the simplified geometry (Ramer-Douglas-Peucker, 15 m) is stored as a GeoJSON `LineString` in `path`, with its bounding box in `bbox`
- [ ] Classification at posting time: the nearest saved stop (within 3 km) gives `destinationArea` and `destinationType`, so feed tabs filter on stored fields
- [ ] At most 10 posts per user per 24 hours; an admin can remove any post (status `removed`, bookings cancelled)
- [ ] Existing rides from the old stop-list design are converted by `npm run migrate:rides`

**Feed (home page)**
- [ ] Cards like tweets: poster name and rating, route in words ("Tiger Circle → Mangaluru Airport"), departure, seats left, fare, note, and Request seat (or "Yours")
- [ ] Tabs: All upcoming, Today, Tomorrow (India calendar days, UTC+5:30), Airport and stations, To Udupi, Around Manipal, Women-only
- [ ] Only future, scheduled rides with free seats, soonest first, with "Load more" using a cursor (last departure time + id), so new posts never cause repeats
- [ ] A post's detail page draws its route on a Leaflet map

**Posting (map composer)**
- [ ] Pickup and drop pins (current location by default, place search, popular places, click-to-drop), the road line, distance and duration, time, seats, vehicle, suggested fare (capped at 120%) and the note. Women-only is offered to female users

**Matching and search on the map**
- [ ] `matching.service.js` (pure, unit-tested): a ride matches when the rider's pickup and drop are both within `Settings.matchRadiusM` of the ride's `path`, and the pickup comes **before** the drop along it. Distances use a flat local projection: point-to-segment distance for "how far", and the distance along the line for "which comes first"
- [ ] Search prefilters in MongoDB (scheduled, time window, enough free seats, not your own ride, women-only visibility, and the route's `bbox` grown by the radius must contain both points), then runs the exact maths in JavaScript
- [ ] Each result returns the matched segment (length and coordinates, highlighted on the map) and the rider's fare
- [ ] **Rider fare:** the segment's share of the road distance through the same fuel formula, at the driver's price level, never above 120% of the segment's suggested fare or above the full price. A fixed quote; nothing is paid in the app

**Bookings**
- [ ] `Booking`: ride, rider, pickup and drop (with labels), seats, matched distance, fare, status (pending, accepted, declined, cancelled)
- [ ] Requesting from a card defaults to the ride's own start and end; the rider can move pickup and drop on the map, and the server checks the match again on every request
- [ ] Rules: you can't book your own ride; one active (pending or accepted) booking per rider per ride, enforced by a partial unique index
- [ ] **Atomic seats:** accepting runs `findOneAndUpdate({ _id, status: 'scheduled', seatsAvailable: { $gte: seats } }, { $inc: { seatsAvailable: -seats } })`, then marks the booking accepted only if it is still pending (undoing the seat change if not). Cancelling an accepted booking returns its seats; the status change guarantees this happens once
- [ ] Either side can cancel; the driver accepts or declines. Cancelling or removing a ride cancels its active bookings
- [ ] **Women-only on the server:** hidden from non-female users in the feed, tab, detail page and search, and booking is refused
- [ ] Pages: Feed, Search on map, + Post, ride detail, My rides (with incoming requests: Accept, Decline), My bookings
- [ ] Tests (`npm test`, Node's built-in runner): matching maths (radius edges, direction, segments), section classification and India-day boundaries, rider fare, booking rules, women-only enforcement, and the concurrency case (two accepts for the last seat at once: exactly one succeeds)

**Checkpoint:** two accounts, where one posts and the other finds the ride on the map, requests part of the route and gets accepted.

---

## Phase 4: Real-Time Updates, Notifications and Chat (Week 3-4)
**Goal:** Students coordinate in the app and never need to call; changes show up without refreshing.

**Real-time connection (Socket.io)**
- [ ] One HTTP server for Express and Socket.io; the Vite dev proxy forwards `/socket.io` with `ws: true`
- [ ] Each socket is authenticated from the same httpOnly login cookie as the API (`cookie-parser` on the handshake, then the shared `userFromToken`); unauthenticated connections are refused
- [ ] Rooms: `user:<id>` (joined on connect: notifications, unread badges) and `booking:<id>` (joined only after the server checks the user is that booking's rider or driver). Clients can't join rooms themselves
- [ ] The client reconnects automatically; every (re)connect re-fetches notifications, unread counts and any open chat, and rejoins the chat room

**Notifications**
- [ ] `Notification` model: user, type, text, link, read, createdAt. Stored (survives refresh and logout) and pushed live as `notification:new` with the server's unread count
- [ ] Created when: someone requests a seat on your ride; your request is accepted, declined or cancelled; a booking on your ride is cancelled; a ride you booked is cancelled or removed; a chat message arrives while you're not in that chat (one notification per chat, updated, not one per message)
- [ ] Navbar bell: unread count, dropdown of the latest 20, "Mark all as read", clicking opens the linked page
- [ ] Email notifications: out of scope for now

**Chat**
- [ ] `Message` model: booking, sender, text (plain text, trimmed, 1 to 500 characters), createdAt, readAt
- [ ] One chat per booking, between the ride's driver and the rider; writable while the ride is scheduled or active AND the booking is pending or accepted; read-only history once the ride is completed, cancelled or removed, or the booking is declined or cancelled
- [ ] Messages are sent with `POST /bookings/:id/messages` (validated, participants only, 30 per minute per user) and delivered live to the booking room; `PATCH /bookings/:id/messages/read` sets `readAt` and sends a "Seen" receipt
- [ ] Chat window with history, live messages, read receipts and quick replies ("I'm at the pickup point", "Running 5 minutes late", "Where are you?", "Thanks!"); unread badges on My bookings, My rides and their navbar links
- [ ] No phone numbers anywhere: there is no field for one, and the chat is the only way to coordinate. Phone-number-like text in messages (10 or more digits, optionally separated by spaces or dashes, with or without +91) is replaced by "[number hidden]" on the server before saving, and the sender is told
- [ ] Tests (socket.io-client): socket authentication, a stranger refused the booking room, a message reaching the other person live, history and unread counts, read receipts, the message rate limit, read-only chat after a decline or cancellation, phone-number masking, and notifications on request, accept, decline and cancel

**Checkpoint:** two browser windows chat live, and booking changes show up on the other side without a refresh.

---

## Phase 5: Ride Lifecycle and Live Tracking (Week 4)
**Goal:** Riders see the driver moving on a map, without any location history being kept.

**Ride lifecycle**
- [ ] `PATCH /rides/:id/start` (owner only): only while `scheduled`, from 30 minutes before departure until 6 hours after, in one atomic `findOneAndUpdate`; accepted riders are notified ("Your ride has started", linking to their live page)
- [ ] `PATCH /rides/:id/end` (owner only): `active` → `completed`; accepted riders are notified; pending requests are cancelled and those riders are told
- [ ] Start ride and End ride buttons on the owner's ride page

**Sharing the driver's location**
- [ ] On the owner's active ride page: `navigator.geolocation.watchPosition`, sending the newest position about every 5 seconds over the existing socket (`location:update`)
- [ ] Each update is validated with Zod (lat/lng inside `SERVICE_AREA`, optional heading and speed); the server checks the sender owns the ride and the ride is active, and accepts at most one update per user every 2 seconds
- [ ] Clear messages when location permission is denied or the position is unavailable; the Screen Wake Lock API keeps the screen on where supported; the page explains that sharing stops if the tab is closed or the phone locked

**Watching**
- [ ] Live room `ride:<id>`: joined only through `ride:watch`, after a server-side check (the owner, or a rider with an accepted booking)
- [ ] Only the last known position is kept, in server memory, and returned to anyone who joins mid-ride; no location history is stored, and it is deleted when the ride ends, is cancelled or is removed
- [ ] Rider's live page (`/bookings/:id/live`, from the notification and My bookings): route line, smoothly animated driver marker, the rider's pickup and drop, distance to the pickup and a rough ETA (straight line x 1.3 at 25 km/h); "Location paused" after 30 seconds without an update
- [ ] "Your driver is nearby" once per booking, when the driver is within 400 m of the pickup (claimed with an atomic update, so it can't be sent twice)
- [ ] Dev-only "Simulate driving" on the owner's page (only when `import.meta.env.DEV`): drives along the stored route at an adjustable speed using the same socket event; loaded with a dynamic `import()` that production builds drop entirely
- [ ] Tests (socket.io-client): owner-only updates, refused unless active, live room access (stranger and pending rider refused, accepted rider receives updates), last location for a late joiner, cleared on end, the rate limit, the start and end rules, and "driver is nearby" sent once

**Note:** browsers only allow geolocation (and the wake lock) on secure pages: `http://localhost` works in development, but the deployed site must use HTTPS.

**Checkpoint:** the driver drives (or simulates) the route, and the rider's map follows, with a "nearby" notification near the pickup.

---

## Phase 6: Ratings, Cost Summary and Repeating Rides (Week 5)
**Goal:** Trust (ratings), transparency (where the money went) and convenience (repeating commutes).

**Ratings**
- [ ] `Rating` model: ride, rater, rated, raterRole, score 1 to 5, optional comment (up to 200 characters, plain text, phone numbers masked as in chat)
- [ ] After a ride is completed, accepted riders rate the driver and the driver rates each accepted rider. Enforced on the server: only within 7 days of completion; never yourself; only people you shared an accepted booking with; one rating per (ride, rater, rated) via a unique index; no edits
- [ ] `ratingAvg`, `ratingCount` and `ratingTotal` on the User are updated in one atomic update (an update with an aggregation pipeline), so simultaneous ratings can't skew the average. The average and count are public (feed cards, ride pages, requests); comments are shown only to the rated person, on their profile, without saying who wrote them
- [ ] Completing a ride notifies the driver and accepted riders to rate; the rating page is reachable from the notification, My rides and My bookings

**Ride summary (cost transparency)**
- [ ] `GET /rides/:id/summary` for a completed ride, visible to the driver and accepted riders: distance, fuel cost (distance x fuel price when posted / mileage), people sharing (seats taken + the driver), and each accepted rider's quoted fare (riders see only their own fare by name)
- [ ] The driver sees a plain line comparing total fares with the fuel cost: the app is for sharing costs, not profit. Nothing is paid in the app

**Repeating rides**
- [ ] `RecurringRide` template: the ride fields (with the stored route and fare), time of day, days of the week, start and end date (at most 8 weeks ahead), status (active, paused, stopped). Created from the composer's "Repeat" option; at most 3 active or paused templates per user
- [ ] A node-cron job (Asia/Kolkata), run at server start and hourly, creates ordinary `Ride`s for the next 7 days. Idempotent: an upsert on (template, occurrenceDate) plus a partial unique index, so repeated or overlapping runs never duplicate a day. It reuses the template's route, so OSRM is not called again
- [ ] Generated rides don't count towards the 10-posts-a-day limit, and inherit women-only, so the usual server-side checks (feed, search, detail, booking) apply to them
- [ ] Template page with upcoming rides, Pause, Resume and Stop. Stopping cancels future rides that have no accepted bookings (pending requests are cancelled and those riders told); rides with accepted bookings are kept, because those riders were promised a seat, and the driver can still cancel them individually
- [ ] Tests: who can rate whom and when, one rating per pair, the 7-day window, average and count (including simultaneous ratings), comment visibility, the summary numbers, idempotent generation, the 8-week and 3-template limits, pause and resume, stopping a template, and women-only inheritance

**Checkpoint:** a weekday 8:30 commute appears on the feed every morning, and after a ride everyone can rate each other and see where the fuel money went.

---

## Design pass (after Phase 6)
A visual redesign of the client only: no behaviour, route or API changes.

- [x] Tokens in `client/src/index.css` (`:root`): ink, mist, surface, line, muted, teal, marigold, rose, plus darker teal-ink and rose-ink for text, because teal and rose on white fall short of WCAG AA; marigold always carries ink text
- [x] Bricolage Grotesque (headings, fares) and Figtree (body), bundled from npm via Fontsource (no font CDN)
- [x] Slim top bar with pill links; on screens under 700px a fixed bottom tab bar (Feed, Map, Post, My rides, Profile) and a "More" menu for the rest
- [x] The ride card (`RideTicket`): a vertical route spine with a teal line, and a marigold fare stub with a dashed edge; used on the feed, My rides, My bookings and search results; the whole card is one link
- [x] Consistent forms (visible labels, 44px touch targets, rose error text, 2px focus ring), primary, secondary and danger buttons, coloured status pills, chat bubbles (sent ink, received white), rounded map containers
- [x] Empty states with a next action, and skeleton blocks instead of "Loading…"
- [x] Works at 360px, `:focus-visible` everywhere, prefers-reduced-motion respected, one short fade-in per page

---

## Phase 7: Safety and Admin (Week 5-6)
**Goal:** Differentiating features for the evaluation.

- [ ] `ShareTripButton`: signed expiring token, public read-only `SharedTrip` page showing live location
- [ ] `SosButton`: log `SosEvent`, email the emergency contact with a map link
- [ ] Admin role: manage stops, deactivate users
- [ ] `AnalyticsCharts` (Recharts): popular routes, rides per week, peak hours
- [ ] `cleanup.job.js`: expire old rides and tokens

**Checkpoint:** SOS email arrives with a working map link.

---

## Phase 8: Hardening and QA (Week 6)
**Goal:** Nothing embarrassing happens during the demo.

- [ ] Input validation on every route (Zod)
- [ ] Helmet, CORS locked to `CLIENT_URL`, rate limits
- [ ] Authorization audit: can user A touch user B's booking, ride or messages?
- [ ] Mobile responsive pass on every page
- [ ] Loading, empty and error states everywhere
- [ ] Test on a real phone over the deployed URL
- [ ] Run the full flow end to end three times with fresh accounts

---

## Phase 9: Deployment and Delivery (Week 6-7)
**Goal:** A live URL and a polished submission.

- [ ] Deploy the server to Render or Railway, the client to Vercel, and the database on Atlas
- [ ] Set production env vars, enable HTTPS (required: browsers block geolocation and the screen wake lock on plain HTTP, so live tracking would not work; push needs it too)
- [ ] Seed production stops and create demo accounts
- [ ] README: overview, screenshots, architecture diagram, setup steps, API list
- [ ] Architecture, ER and sequence diagrams (booking flow, live tracking)
- [ ] Record a 2 to 3 minute demo video as a fallback
- [ ] Prepare the viva notes below

**Final checkpoint:** a stranger can open the live URL, sign up and complete a ride flow.

---

## Viva Cheat Sheet
1. **Double-booking prevention:** atomic conditional update on `seatsAvailable`.
2. **Matching:** the rider's pickup and drop must each be within the match radius of the ride's route line (point-to-segment distance), and the pickup must come first along the line. A bounding-box prefilter in MongoDB keeps the exact maths to a few candidates.
3. **Instant places without duplicates:** a `$near` query on the 2dsphere index finds stops within 75 m and asks "Did you mean X?", and a per-user daily limit stops spam. Rides copy each place's label and point, so hiding or deleting a stop never breaks a ride.
4. **Real-time and chat:** sockets are authenticated from the login cookie; a booking's chat room is joined only after a server-side check, and clients can't join rooms themselves. Messages go through the API (validation, rate limit), then are pushed live. After a reconnect, the client re-fetches what it missed.
5. **Live tracking:** watchPosition sends about every 5 s over the socket; the server checks the owner, that the ride is active, and a rate limit; only the last position is kept, in memory, and deleted when the ride ends; the live room is joined only after a server-side check.
6. **Why chat instead of calls:** privacy and zero cost, with quick replies for speed.
7. **Women-only enforcement:** server-side checks in the feed, search, detail page and booking.
8. **Share link security:** signed, expiring, read-only token.
9. **Scaling idea:** Redis adapter for Socket.io across instances, and a GeoJSON index for stop lookups.

## If Time Runs Short, Cut in This Order
1. Analytics charts
2. OSRM polylines (use straight lines)
3. Repeating rides
4. Web Push (keep email)

**Never cut:** auth, matching, atomic booking, chat, live tracking, SOS and deployment.
