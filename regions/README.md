# Region packs

One folder per destination. `index.json` lists them; each `region.json` follows `schema/region-pack.schema.json`
(schema version 1.x; `pack_version` is the date the pack's data was last changed, `YYYY.MM.DD`).

A pack is a **destination only**. Trip type and travel month are chosen separately and are not stored here.

## Rules
- Every configuration block and dataset carries `provenance`: `source`, `source_url`, `as_of`, `verification`
  (`verified` · `community` · `unverified` · `sample` · `not_known`) and `licence`.
- Missing data is `"status": "not_known"`. The app shows "Not known" / "Not surveyed"; it never falls back to another
  region's data (a Chennai price is never compared with Puducherry menus).
- `status: "live"` regions have data; `"planned"` regions are listed in Explore with honest empty states.
- Map `bounds` are a viewing window around the sourced centre, not an official boundary.

## Puducherry (live)
The first pack. Its values are exactly the app's previous constants (map, labels, bus booking links, ride-app
estimates, fallback fares), and a test checks they stay identical. Its large datasets stay where they were and are
referenced by `datasets.*.location` (`frontend:` = bundled in the app, `backend:` = repo file).

## Adding a region
1. Create `regions/<id>/region.json` with `status: "planned"` and every dataset `not_known`; add it to `index.json`.
2. Run the tests (`python -m pytest -q`, `node frontend/src/utils/selfTest.js`): both validate every pack.
3. Add data with sources; set datasets to `available`/`partial`; switch `status` to `live` when places exist.
No code change is needed for a planned region.

## Sources used
- Centres of the 11 planned regions: Wikidata P625 (CC0), retrieved 21 Dec 2026; QIDs in each pack.
