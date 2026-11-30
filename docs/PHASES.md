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

## Phase 2: Stops and Ride Posting (Week 1-2)
**Goal:** Drivers can publish rides along fixed campus and city stops.

- [ ] `Stop` model with GeoJSON `location` and a `2dsphere` index
- [ ] `seed/stops.seed.js` with 10 to 20 real stops near your campus
- [ ] `Ride` model: driver, ordered `route[]`, departureTime, seatsTotal, seatsAvailable, pricePerSeat, womenOnly, status
- [ ] Endpoints: `GET /stops`, `POST /rides`, `GET /rides/mine`, `PATCH /rides/:id/cancel`
- [ ] `pricing.service.js`: suggested fare = distance x fuel cost / (seats + 1), with a cap
- [ ] React: `StopPicker`, `RideForm` (ordered stop selection, time, seats, suggested price), MyRides page

**Checkpoint:** post a ride and see it in "My Rides".

---

## Phase 3: Search, Matching and Bookings (Week 2-3)
**Goal:** Riders find matching rides and book seats safely.

- [ ] `matching.service.js`: board stop before drop stop in `route`, time window, seats > 0, sort by time and driver rating
- [ ] `Booking` model and flow: request, accept or decline, cancel
- [ ] **Atomic seat handling:** `findOneAndUpdate({ _id, seatsAvailable: { $gt: 0 } }, { $inc: { seatsAvailable: -1 } })`
- [ ] Prevent duplicate bookings by the same rider on the same ride
- [ ] React: SearchRides with `SearchFilters`, `RideCard`, RideDetails, MyBookings
- [ ] Jest and Supertest: matching logic tests, plus a concurrency test with two simultaneous bookings for one seat

**Checkpoint:** two accounts, where one posts and the other searches, requests and gets accepted.

---

## Phase 4: Real-Time Layer, Chat and Notifications (Week 3-4)
**Goal:** Students coordinate in-app and never need to call.

- [ ] Socket.io server with JWT handshake auth and per-ride and per-booking rooms
- [ ] `Message` model and chat socket (send, history, read receipts)
- [ ] `ChatWindow` and `QuickReplies` ("I'm at the gate", "Running 5 min late")
- [ ] Real-time `booking:requested` and `booking:updated` events
- [ ] Email notifications for key events
- [ ] Web Push: service worker, VAPID keys, subscription endpoint
- [ ] `SocketContext` with reconnect handling

**Checkpoint:** two browser windows chat live and booking status updates without refresh.

---

## Phase 5: Live Tracking and Maps (Week 4)
**Goal:** Riders see the driver moving on a map.

- [ ] `useGeolocation` hook with throttling (one update per 5 seconds)
- [ ] `tracking.socket.js`: driver emits `driver:location`, accepted riders receive it
- [ ] Ride lifecycle: `scheduled`, `active`, `completed`, with start and end buttons
- [ ] `MapView`, `LiveMarker` (Leaflet and OSM tiles)
- [ ] `osrm.service.js` and `RoutePolyline` for real road routes between stops
- [ ] Cleanup on disconnect and when the ride ends

**Checkpoint:** the driver walks around with a phone and the rider's map follows.

---

## Phase 6: Ratings, Recurring Rides and Women-Only (Week 5)
**Goal:** Trust and convenience features.

- [ ] `Rating` model, rate after a completed ride (once per pair per ride), update `ratingAvg`
- [ ] Recurring rides: store a recurrence rule, `recurringRides.job.js` (node-cron) generates next-day instances
- [ ] Women-only rides: enforced **on the server** in search and booking, not only hidden in the UI
- [ ] Cost-split display on RideDetails

**Checkpoint:** a daily 8:30 AM commute auto-appears each morning.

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
- [ ] Set production env vars, enable HTTPS (needed for geolocation and push)
- [ ] Seed production stops and create demo accounts
- [ ] README: overview, screenshots, architecture diagram, setup steps, API list
- [ ] Architecture, ER and sequence diagrams (booking flow, live tracking)
- [ ] Record a 2 to 3 minute demo video as a fallback
- [ ] Prepare the viva notes below

**Final checkpoint:** a stranger can open the live URL, sign up and complete a ride flow.

---

## Viva Cheat Sheet
1. **Double-booking prevention:** atomic conditional update on `seatsAvailable`.
2. **Matching:** array-index comparison of board and drop stops, plus time window and seat checks.
3. **Live tracking:** throttled geolocation, socket rooms, cleanup on disconnect.
4. **Why chat instead of calls:** privacy and zero cost, with quick replies for speed.
5. **Women-only enforcement:** server-side checks in both search and booking.
6. **Share link security:** signed, expiring, read-only token.
7. **Scaling idea:** Redis adapter for Socket.io across instances, and a GeoJSON index for stop lookups.

## If Time Runs Short, Cut in This Order
1. Analytics charts
2. OSRM polylines (use straight lines)
3. Recurring rides
4. Web Push (keep email)

**Never cut:** auth, matching, atomic booking, chat, live tracking, SOS and deployment.
