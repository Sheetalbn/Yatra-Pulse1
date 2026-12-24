# Yatra Pulse — data model proposal (PostgreSQL + PostGIS)

**For:** Sheetal (backend, database), Sanjay (menus and prices)
**Status:** proposal from the Improvements & Implementation Plan (§2.3, §2.4, §5.2, §14). Nothing here is built yet.
The current backend uses MongoDB; moving to PostgreSQL is a team decision. The frontend already
works with the shapes below, so either database can serve it if the API returns these fields.

Identity (email, password, Google) stays with the auth provider (Supabase Auth in the plan).
`users.id` is the provider's user id. Pictures and PDFs go to object storage; rows only keep the key.

## Conventions

- `id uuid primary key default gen_random_uuid()` on every table.
- `created_at timestamptz not null default now()`; `updated_at` where rows change.
- Money is `numeric(10,2)` plus `currency char(3) default 'INR'`.
- Migrations are versioned in Git (Alembic). Multi-step updates run in one transaction.

## Tables

```sql
create extension if not exists postgis;
create extension if not exists pgcrypto;

-- 1. Identity and profiles --------------------------------------------------------------
create table users (
  id              uuid primary key,                 -- = auth provider user id
  display_name    text not null check (length(display_name) between 1 and 80),
  role            text not null default 'traveller'
                  check (role in ('traveller','contributor','moderator','admin')),
  reputation      numeric(4,3) not null default 0.550 check (reputation between 0 and 1),
  home_city       text,
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz                       -- soft delete, then purge job
);

-- Optional, explained, editable, deletable (§3.2). No diagnoses: only requirements.
create table accessibility_profiles (
  user_id         uuid primary key references users(id) on delete cascade,
  requirements    text[] not null default '{}',     -- attribute keys, see taxonomy below
  updated_at      timestamptz not null default now()
);

-- 2. Places ---------------------------------------------------------------------------------
create table places (
  id              uuid primary key default gen_random_uuid(),
  canonical_name  text not null,
  category        text not null,
  address         text,
  geom            geography(Point, 4326) not null,
  data_status     text not null default 'unverified'
                  check (data_status in ('verified','community','demo','unverified')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index places_geom_gix on places using gist (geom);
create index places_name_trgm on places using gin (canonical_name gin_trgm_ops);  -- needs pg_trgm

-- Source records kept separately; one canonical place (§4.3).
create table place_sources (
  id              uuid primary key default gen_random_uuid(),
  place_id        uuid not null references places(id) on delete cascade,
  provider        text not null,                    -- 'osm','geoapify','magicpin','user'
  provider_ref    text not null,
  attribution     text,
  raw             jsonb,
  unique (provider, provider_ref)
);

-- Suggested corrections (name, address, pin, hours, duplicate). Applied only by a moderator.
create table place_corrections (
  id              uuid primary key,                 -- = client idempotency key
  place_id        uuid not null references places(id) on delete cascade,
  reporter_id     uuid references users(id) on delete set null,
  field           text not null check (field in ('name','address','location','hours','category','closed','duplicate')),
  value           text check (length(value) <= 200),
  note            text check (length(note) <= 280),
  moderation      text not null default 'pending' check (moderation in ('pending','accepted','rejected')),
  created_at      timestamptz not null default now()
);
create index pc_pending_idx on place_corrections (created_at) where moderation = 'pending';

-- Barriers seen on walking routes (§4.1). Separate from place facts: a place's access says nothing about the street.
create table route_observations (
  id              uuid primary key,                 -- = client idempotency key
  reporter_id     uuid references users(id) on delete set null,
  type            text not null check (type in ('steps','no_kerb_ramp','blocked_footpath','narrow','broken_surface','steep','flooding','no_footpath')),
  geom            geography(Point, 4326) not null,  -- rounded to ~11 m by the client
  note            text check (length(note) <= 280),
  observed_at     timestamptz not null,
  moderation      text not null default 'pending' check (moderation in ('pending','accepted','rejected')),
  created_at      timestamptz not null default now()
);
create index ro_geom_gix on route_observations using gist (geom);
create index ro_observed_idx on route_observations (observed_at desc);

-- 3. Accessibility facts, reports, votes, moderation -------------------------------------
-- One row per place + attribute: the CURRENT published fact.
create table place_accessibility_attributes (
  place_id        uuid not null references places(id) on delete cascade,
  attribute       text not null check (attribute in (
                    'step_free_entrance','ramp','door_width','parking_dropoff','lift','circulation',
                    'seating','accessible_toilet','shade','visual_support','hearing_support','quiet_space')),
  value           text not null default 'unknown' check (value in ('yes','no','partial','unknown')),
  detail          jsonb,                            -- e.g. {"gradient":"1:12","width_cm":90,"condition":"good"}
  source_type     text check (source_type in ('official','team_survey','community','estimate')),
  observed_at     timestamptz,
  verified_at     timestamptz,
  expires_at      timestamptz,                      -- observed/verified + 30 d (lift, ramp, toilet) or 365 d
  confirmations   int not null default 0 check (confirmations >= 0),
  disputes        int not null default 0 check (disputes >= 0),
  status          text not null default 'unverified' check (status in
                    ('current','needs_reconfirmation','outdated','disputed','unverified')),
  updated_at      timestamptz not null default now(),
  primary key (place_id, attribute),
  check (value <> 'unknown' or source_type is null)  -- unknown never carries a source
);
create index paa_status_idx on place_accessibility_attributes (status, expires_at);

-- Every individual observation. Never updated in place: history is the audit trail (§1.3, §1.4).
create table accessibility_reports (
  id              uuid primary key,                 -- = client idempotency key (see API contract)
  place_id        uuid not null references places(id) on delete cascade,
  reporter_id     uuid references users(id) on delete set null,
  attribute       text not null,
  value           text not null check (value in ('yes','no','partial')),
  kind            text not null check (kind in ('confirm','change')),
  note            text check (length(note) <= 280),
  detail          jsonb check (detail is null or jsonb_typeof(detail) = 'object'),  -- ramp gradient/width/condition, door width_cm, lift status, toilet details
  evidence_key    text,                             -- object-storage key, EXIF stripped
  evidence_consent boolean not null default false,
  check (evidence_key is null or evidence_consent),
  observed_at     timestamptz not null,
  submitted_at    timestamptz not null,
  received_at     timestamptz not null default now(),
  moderation      text not null default 'pending' check (moderation in ('pending','accepted','rejected')),
  check (observed_at <= received_at + interval '5 minutes')
);
create index ar_place_attr_idx on accessibility_reports (place_id, attribute, observed_at desc);
create index ar_moderation_idx on accessibility_reports (moderation) where moderation = 'pending';
create index ar_observed_idx on accessibility_reports (observed_at desc);
-- One report per fact per person per day (frontend: accessFacts.reportAllowed). The 20-a-day cap is checked in the service / Redis.
create unique index ar_one_per_day on accessibility_reports
  (reporter_id, place_id, attribute, ((received_at at time zone 'Asia/Kolkata')::date));

create table report_votes (
  report_id       uuid not null references accessibility_reports(id) on delete cascade,
  voter_id        uuid not null references users(id) on delete cascade,
  vote            text not null check (vote in ('confirm','dispute','reconfirm')),
  created_at      timestamptz not null default now(),
  primary key (report_id, voter_id)                 -- one vote per person per report
);

create table moderation_actions (
  id              uuid primary key default gen_random_uuid(),
  moderator_id    uuid not null references users(id),
  target_table    text not null,
  target_id       uuid not null,
  action          text not null check (action in ('accept','reject','merge','hide','restore','ban')),
  reason          text not null,
  created_at      timestamptz not null default now()
);

-- 4. Menus and prices (§5) ------------------------------------------------------------------
create table menus (
  id              uuid primary key default gen_random_uuid(),
  place_id        uuid not null references places(id) on delete cascade,
  source_type     text not null check (source_type in ('user_upload','restaurant_feed','permitted_public')),
  source_ref      text not null,                    -- URL or upload id
  usage_rights    text not null,
  collected_at    timestamptz not null,
  extraction_ver  text not null,
  review_status   text not null default 'pending' check (review_status in ('pending','published','rejected'))
);

create table menu_items (
  id                    uuid primary key default gen_random_uuid(),
  menu_id               uuid not null references menus(id) on delete cascade,
  place_id              uuid not null references places(id) on delete cascade,
  item_name             text not null,
  normalized_item_name  text not null,
  category              text,
  veg                   boolean,
  portion_description   text,
  price_amount          numeric(10,2) not null check (price_amount > 0),
  currency              char(3) not null default 'INR',
  confidence            numeric(4,3) check (confidence between 0 and 1),
  review_status         text not null default 'pending'
);
create index mi_norm_idx on menu_items (normalized_item_name);

create table price_observations (
  id                    uuid primary key default gen_random_uuid(),
  place_id              uuid not null references places(id) on delete cascade,
  normalized_item_name  text not null,
  price_amount          numeric(10,2) not null check (price_amount > 0),
  currency              char(3) not null default 'INR',
  source_type           text not null check (source_type in ('menu','receipt','user_report')),
  source_ref            text,
  observed_at           timestamptz not null
);
create index po_item_date_idx on price_observations (normalized_item_name, observed_at desc);

-- 5. Social (opt-in) and notifications ---------------------------------------------------
create table connections (
  user_a  uuid not null references users(id) on delete cascade,
  user_b  uuid not null references users(id) on delete cascade,
  state   text not null check (state in ('requested','accepted','blocked','muted')),
  created_at timestamptz not null default now(),
  primary key (user_a, user_b), check (user_a <> user_b)
);
create table community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references users(id) on delete set null,
  place_id uuid references places(id) on delete set null,
  body text not null check (length(body) <= 2000),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null,
  payload jsonb not null,
  delivered_at timestamptz,
  read_at timestamptz
);
```

## Rules the database or service must keep

| Rule | Where |
|---|---|
| Missing data is `unknown`, never `no`. | `value` default and check; API never fills gaps. |
| Freshness window: 30 days for lift, ramp, accessible toilet; 365 days for the rest. Past it: Needs reconfirmation; past two windows: Outdated. | Nightly job updates `status`; same rule as `src/utils/accessFacts.js`. |
| A change report never overwrites the fact. It adds a dispute; a moderator or N independent confirmations publish it. | Service layer, in one transaction with `moderation_actions`. |
| One vote per person per report. | `report_votes` primary key. |
| Price benchmark needs at least 3 comparable observations; under 10 it is "indicative". Fair maximum = min(max, 1.5 × median). | Same numbers as `src/utils/priceRules.js` and `src/api/team.js`. |
| Deleting an account removes profile and accessibility profile; reports stay without the reporter id. | `on delete set null` / `cascade`. |
| Evidence photos: EXIF stripped before storage, kept 180 days, then deleted. | Upload service + retention job. |
| Safety-critical changes (step-free entrance, ramp, door, lift, toilet) and any change to a known value start as `pending` and need a moderator. | Service layer; same list as `SAFETY_CRITICAL` in `accessFacts.js`. |
| Confirmations count once per person (independent confirmations only). | `count(distinct reporter_id)` in the fact update. |

## Region packs (Tamil Nadu item 1)

Files, not tables, in `regions/` (schema `regions/schema/region-pack.schema.json`). A pack has `schema_version` (semver),
`pack_version` (date, `YYYY.MM.DD`), `id`, `name`, `status` (`live` | `planned`), `kind`, `state`, `district`, `aliases`,
`timezone` (Asia/Kolkata), `currency` (INR), `languages`, `map` (center, zoom, bounds, search_rect, provenance), `labels`,
`transport`, `booking` and `datasets`: places, facilities, menus, benchmarks, tariffs, transport, bus_routes, areas,
accessibility, barriers, community, climate. Each dataset and the map carry `provenance` = {source, source_url, as_of,
verification: verified | community | unverified | sample | not_known, licence, note}. Rules: a planned pack holds no
data (every dataset `not_known`); a record without a source must be `not_known`; one region never fills gaps from another.
When this moves into the database every row gets `region_id` and the same provenance columns.

## Retention and deletion

| Data | Kept | Then |
|---|---|---|
| Evidence photos (object storage) | 180 days after the report is moderated | Deleted by the retention job; `evidence_key` set to null. |
| Rejected reports | 1 year | Deleted, keeping the `moderation_actions` row. |
| Accessibility reports (accepted) | While the place exists | Reporter id set to null on account deletion. |
| User profile, accessibility profile, connections, posts | Until the account is deleted | Deleted (`cascade`) within 30 days of the request. |
| Notifications | 90 days | Deleted. |
| Route observations | 1 year, or until a newer report at the same spot | Reporter id set to null on account deletion. |
| Place corrections | 1 year after review | Deleted, keeping the `moderation_actions` row. |
| Request logs | 30 days, no tokens, no passwords, IPs truncated | Deleted. |
| Price observations | Indefinitely (no personal data) | — |

## Freshness and confidence (same as the frontend)

```
expires_at   = (verified_at or observed_at) + window        window = 30 d (lift, ramp, toilet) else 365 d
confidence   = min(0.95, source_trust + 0.08 × confirmations) − 0.2 × disputes, then × 0.5^(age / window)
source_trust = official 0.85 · team_survey 0.75 · community 0.5 · estimate 0.3
```
