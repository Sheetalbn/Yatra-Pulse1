# Supabase (accounts, saved places, swipes, trips, groups, reports)

## What is here

- `migrations/20261224120000_core_schema.sql`: tables, constraints, indexes, Row Level Security, RPC functions.
- `seed.sql`: regions, categories, the 75 Puducherry places and price benchmarks, generated from the app's own data by
  `scripts/build_seed.mjs` (`node supabase/scripts/build_seed.mjs frontend`).
- `tests/`: database tests (migrations, RLS between users, idempotent swipes, undo, groups, guest migration, deletion).

## Test locally without Docker

Needs PostgreSQL 16 on 127.0.0.1:5432 and a superuser `yp_test` / `yp_test_local` (or set `YP_TEST_DSN`).

```
pip install "psycopg[binary]" pytest
python -m pytest -q supabase/tests
```

`tests/supabase_shim.sql` adds the roles and `auth.uid()` that Supabase provides, so policies behave as they do there.

## Connect a real project (free tier is enough)

1. Create a project at supabase.com.
2. `npx supabase link --project-ref <ref>` then `npx supabase db push` (applies the migration), then run `seed.sql` in
   the SQL editor (or `npx supabase db reset --linked` on an empty project).
3. Auth → Providers: turn on Email and Google (paste the Google OAuth client id and secret there, not in the app).
   Auth → URL configuration: add your site URL and `http://localhost:5173`.
4. Database → Replication: turn on Realtime for `group_votes` and `group_members`.
5. App (`frontend/.env`): `VITE_FEATURE_SUPABASE=true`, `VITE_SUPABASE_URL=...`, `VITE_SUPABASE_ANON_KEY=...` (anon key only).
6. FastAPI (`.env`): `SUPABASE_JWT_SECRET=...` (Project Settings → API → JWT secret). Never put it in the frontend.
7. Check: sign in, then open `<api>/api/me/verify` with the access token; it returns your user id.
