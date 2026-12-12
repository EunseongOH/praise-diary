# December film preview (not production)

Build with `npm ci && node scripts/build-film.mjs`; output `dist-film`. Fixed simulated date: 2025-12-15 KST. 14 distinct fictional records dated Dec 1–14. Open `/?journey=film&reset=1` to reset only the filming scenario; `&speed=1` for normal speed. Write a new Dec 15 entry (title optional; blank by default) and save: real home save flow triggers the 15-day completion replay at 1.5x. No production auth, Firebase, analytics, or notification sending. Do not enter private records. Production target remains unchanged; do not merge this filming branch. Preview is not a public app launch.

Acceptance: build/typecheck; initial 14 distinct days, today writable and empty; save once -> 15; completion reward settles; refresh retains 15; reset returns to 14; 1x and 1.5x work; no production network requests; Android/iOS recording check.
