# RideSync

Campus carpool app for students. Riders and drivers share rides along fixed
pickup points, coordinate through in-app chat (no phone calls, no phone numbers
exposed), and follow rides live on a map.

## Stack
React (Vite), Node.js, Express, MongoDB (Mongoose), Socket.io, Leaflet.

## Rules
- Follow docs/PHASES.md one phase at a time. Don't skip ahead.
- At the end of each phase: tell me how to run and test it, then wait for me
  to confirm before starting the next phase.
- Validate every route's input with Zod.
- Authorization is enforced on the server, never only in the UI.
- Seat booking must be atomic (conditional findOneAndUpdate) to prevent double-booking.
- Women-only rides are enforced on the server in both search and booking.
- Keep code simple and commented where the logic is non-obvious. I'm a student
  and must be able to explain every part in a viva.
- Use .env for secrets; never commit them.
