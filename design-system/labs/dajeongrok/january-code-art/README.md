# January 2027 · Sheep and Sun / glyph rendering study

Status: isolated visual lab, NOT a shipped artwork. Open index.html directly in a browser. No dependencies, auth, persistence or network calls. Main and the December renderer are intentionally untouched.

## Design hypothesis
Use the user-supplied left-facing sheep / upper-right sun composition and colored ASCII art as a construction method. Geometry is sampled, not painted: every visible mark in the artwork canvas is a character from the supplied diary body, with source entry ID and code-point index. No fixed outline/image, invented praise, or decorative substitute glyphs. Fictional records only in lab.

A: regular character grid. B: contour emphasis and tangent rotation. C: irregular volume with curve emphasis. Stage proposal (not approved): lower sheep first, upper sheep and then concentric sun/rays. 15 distinct dates capped in this study. Same-date entries fill reserved slots, preserving primary glyph positions until saturation. Edits/deletion regenerate from current inputs. Small drift and new-glyph fade; reduced motion disables both.

## Local browser verification (Chromium)
- Three modes render; 0 days = zero glyphs.
- 5-day C mode 665 glyphs, adding a same-date 17-character body -> 682 glyphs, still 5 days, all existing glyph assignments retained.
- Each rendered glyph equals the indexed code point in its source entry.
- Deleting current-date entries reduces to four dates and no deleted source ID remains.
- Clearing all records -> zero glyphs; replacing with typed body -> only local entry ID.
- 0–15-day playback finishes; no browser page errors.
- No production CI, Toss WebView or performance profiling performed.

## Before enabling 2027-01/sheep-v1
- Refine face, horn, wool contour, sun rays, small-view legibility, per-day emergence (especially day 1), motion direction and color palette with user review. This is not an approved visual.
- Extract deterministic layout/source assignment from HTML to typed renderer + unit tests. Use DiaryEntry.body only, filter artworkExcluded, sort by entryDate/createdAt/id, preserve exact original offsets (graphemes vs code points), handle punctuation/emoji/font fallback. No synthetic records in real rendering. Lab repeats actual source glyphs; density cap and allocation beyond day 15 require a decision and validation.
- Design behavior for all 31 January dates (lab slider ends at day 15), >15 dates, short/long entries, same-date saturation, late records, edits and partial deletion, stable identities after insertions, month closure.
- Implement ArtworkRendererProps including tile, preview, playback and onPlaybackState; respect reduced motion and viewport lifecycle. Optimize canvas with cached glyph atlas or equivalent if profiling requires it, DPR scaling, stop animation offscreen. Validate real device and fallback.
- Add fictional January preview fixtures and prefetch only after same real renderer is ready. Registry currently has planned/null; keep release planned until reviewed. Use ArtworkSlot across home/save/collection/intro, not legacy GraphicArtwork. Generalize snowflake-only loading copy. Verify archive/milestone/final snapshots and analytics without exposing diary text.
- Run typecheck, full check, regression/E2E and Toss QA before any main merge or deployment.
