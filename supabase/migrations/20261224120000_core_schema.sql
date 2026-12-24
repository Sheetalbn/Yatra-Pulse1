-- Yatra Pulse core schema: accounts, reference data, swipes, saved places, trips, groups, reports, prices.
-- Rules followed (supabase-postgres-best-practices): RLS on every table with (select auth.uid()); every foreign key
-- indexed; constraints in the database, not only in the app; lowercase identifiers; identity / uuid primary keys.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public;

-- ------------------------------------------------------------------ helpers
create or replace function private.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ------------------------------------------------------------------ profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  home_town text check (char_length(home_town) <= 60),
  prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object'),
  guest_migrated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 80))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- ------------------------------------------------------------------ reference data (public read, service-role write)
create table public.regions (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  status text not null check (status in ('live', 'planned'))
);
create table public.categories (
  id text primary key check (id ~ '^[a-z_]{2,30}$'),
  label text not null
);
create table public.destinations (
  id text primary key check (id ~ '^[a-z0-9-]{2,80}$'),
  region_id text not null references public.regions (id),
  category_id text not null references public.categories (id),
  name text not null check (char_length(name) between 1 and 120),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  short_desc text,
  data jsonb not null default '{}'::jsonb,
  data_status text not null default 'unverified' check (data_status in ('verified', 'community', 'unverified', 'sample')),
  updated_at timestamptz not null default now()
);
create index destinations_region_category_idx on public.destinations (region_id, category_id);
create index destinations_category_idx on public.destinations (category_id);

create table public.destination_images (
  id bigint generated always as identity primary key,
  destination_id text not null references public.destinations (id) on delete cascade,
  url text not null,
  credit text not null,
  licence text not null,
  source_url text,
  position smallint not null default 0
);
create index destination_images_destination_idx on public.destination_images (destination_id, position);

create table public.accessibility_facts (
  id bigint generated always as identity primary key,
  destination_id text not null references public.destinations (id) on delete cascade,
  attribute text not null,
  value text not null check (value in ('yes', 'partial', 'no', 'not_known')),
  confidence text not null default 'low' check (confidence in ('low', 'medium', 'high')),
  source text not null,
  confirmed_at date,
  unique (destination_id, attribute)
);

create table public.restaurants (
  id text primary key check (id ~ '^[a-z0-9-]{2,80}$'),
  region_id text not null references public.regions (id),
  destination_id text references public.destinations (id) on delete set null,
  name text not null,
  cuisines text[] not null default '{}',
  veg_only boolean not null default false,
  source_label text,
  as_of date
);
create index restaurants_region_idx on public.restaurants (region_id);
create index restaurants_destination_idx on public.restaurants (destination_id);

create table public.menu_items (
  id bigint generated always as identity primary key,
  restaurant_id text not null references public.restaurants (id) on delete cascade,
  name text not null,
  chapter text,
  price_inr integer check (price_inr between 0 and 100000),
  is_estimate boolean not null default false,
  veg boolean
);
create index menu_items_restaurant_idx on public.menu_items (restaurant_id);

create table public.price_benchmarks (
  id text primary key,
  region_id text not null references public.regions (id),
  item text not null,
  unit text not null,
  min_inr integer not null check (min_inr >= 0),
  max_inr integer not null,
  sample_size integer not null default 0 check (sample_size >= 0),
  source text not null,
  as_of date not null,
  check (max_inr >= min_inr)
);
create index price_benchmarks_region_idx on public.price_benchmarks (region_id);

-- ------------------------------------------------------------------ swipes and saved places
create table public.swipe_decisions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  destination_id text not null references public.destinations (id),
  decision text not null check (decision in ('save', 'skip')),
  client_id uuid not null unique,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index swipe_decisions_user_idx on public.swipe_decisions (user_id, created_at desc);
create index swipe_decisions_destination_idx on public.swipe_decisions (destination_id);

create table public.saved_places (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  destination_id text not null references public.destinations (id),
  created_at timestamptz not null default now(),
  primary key (user_id, destination_id)
);
create index saved_places_destination_idx on public.saved_places (destination_id);

-- ------------------------------------------------------------------ trips
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'My trip' check (char_length(title) <= 80),
  region_id text not null references public.regions (id),
  from_place text check (char_length(from_place) <= 60),
  start_date date,
  days smallint not null default 1 check (days between 1 and 14),
  budget_inr integer check (budget_inr >= 0),
  prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trips_user_idx on public.trips (user_id, updated_at desc);
create index trips_region_idx on public.trips (region_id);
create trigger trips_touch before update on public.trips for each row execute function private.touch_updated_at();

create table public.trip_items (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  day smallint not null check (day between 1 and 14),
  position smallint not null check (position >= 0),
  destination_id text references public.destinations (id),
  kind text not null check (kind in ('visit', 'meal', 'travel', 'note')),
  start_minute smallint check (start_minute between 0 and 1439),
  visit_minutes smallint check (visit_minutes between 0 and 720),
  note text check (char_length(note) <= 280),
  unique (trip_id, day, position) deferrable initially deferred
);
create index trip_items_destination_idx on public.trip_items (destination_id);

-- ------------------------------------------------------------------ group swipe
create table public.group_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  region_id text not null references public.regions (id),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 days'
);
create index group_sessions_owner_idx on public.group_sessions (owner_id);
create index group_sessions_region_idx on public.group_sessions (region_id);

create table public.group_members (
  session_id uuid not null references public.group_sessions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  joined_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create table public.group_votes (
  session_id uuid not null,
  user_id uuid not null default auth.uid(),
  destination_id text not null references public.destinations (id),
  vote text not null check (vote in ('save', 'skip')),
  voted_at timestamptz not null default now(),
  primary key (session_id, user_id, destination_id),
  foreign key (session_id, user_id) references public.group_members (session_id, user_id) on delete cascade
);
create index group_votes_destination_idx on public.group_votes (destination_id);

-- ------------------------------------------------------------------ reports and price observations
create table public.reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  destination_id text references public.destinations (id),
  kind text not null check (kind in ('access', 'price', 'closed', 'correction', 'other')),
  body jsonb not null default '{}'::jsonb,
  client_id uuid not null unique,
  status text not null default 'received' check (status in ('received', 'reviewing', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);
create index reports_user_idx on public.reports (user_id, created_at desc);
create index reports_destination_idx on public.reports (destination_id);

create table public.price_observations (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item text not null check (char_length(item) <= 60),
  amount_inr integer not null check (amount_inr between 1 and 100000),
  region_id text not null references public.regions (id),
  client_id uuid not null unique,
  observed_at timestamptz not null default now()
);
create index price_observations_item_idx on public.price_observations (region_id, item, observed_at desc);
create index price_observations_user_idx on public.price_observations (user_id);

-- ------------------------------------------------------------------ row level security
do $$ declare t text; begin
  foreach t in array array['profiles','regions','categories','destinations','destination_images','accessibility_facts',
    'restaurants','menu_items','price_benchmarks','swipe_decisions','saved_places','trips','trip_items',
    'group_sessions','group_members','group_votes','reports','price_observations'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- reference data: everyone reads; nobody but the service role writes (no write policies → denied)
do $$ declare t text; begin
  foreach t in array array['regions','categories','destinations','destination_images','accessibility_facts',
    'restaurants','menu_items','price_benchmarks'] loop
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
  end loop;
end $$;

create policy profiles_own on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy swipes_own_read on public.swipe_decisions for select to authenticated using (user_id = (select auth.uid()));
-- swipes are written only through record_swipe / undo_swipe
revoke insert, update, delete on public.swipe_decisions from anon, authenticated;

create policy saved_own on public.saved_places for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.saved_places from anon;

create policy trips_own on public.trips for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.trips from anon;

create or replace function private.owns_trip(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = t and user_id = (select auth.uid()))
$$;
create policy trip_items_own on public.trip_items for all to authenticated
  using ((select private.owns_trip(trip_id))) with check ((select private.owns_trip(trip_id)));
revoke all on public.trip_items from anon;

create or replace function private.is_member(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members where session_id = s and user_id = (select auth.uid()))
$$;
create policy groups_member_read on public.group_sessions for select to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_member(id)));
create policy groups_owner_update on public.group_sessions for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke insert, delete on public.group_sessions from anon, authenticated;  -- created through create_group
revoke all on public.group_sessions from anon;

create policy members_read on public.group_members for select to authenticated using ((select private.is_member(session_id)));
create policy members_leave on public.group_members for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.group_members from anon, authenticated;  -- joined through join_group / create_group
revoke all on public.group_members from anon;

create policy votes_read on public.group_votes for select to authenticated using ((select private.is_member(session_id)));
create policy votes_write on public.group_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_member(session_id)));
create policy votes_change on public.group_votes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.group_votes from anon;

create policy reports_own on public.reports for select to authenticated using (user_id = (select auth.uid()));
create policy reports_insert on public.reports for insert to authenticated with check (user_id = (select auth.uid()));
revoke update, delete on public.reports from anon, authenticated;
revoke all on public.reports from anon;

-- price observations are shared evidence: everyone signed in may read the amounts, never who reported them
create policy prices_read on public.price_observations for select to authenticated using (true);
create policy prices_insert on public.price_observations for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on public.price_observations from anon;
revoke select on public.price_observations from authenticated;
grant select (id, item, amount_inr, region_id, observed_at) on public.price_observations to authenticated;
revoke update, delete on public.price_observations from authenticated;

-- matches: places every member of a session voted 'save' on (runs with the caller's rights → RLS applies)
create view public.group_matches with (security_invoker = true) as
  select v.session_id, v.destination_id, count(*)::int as saves
  from public.group_votes v
  where v.vote = 'save'
  group by v.session_id, v.destination_id
  having count(*) = (select count(*) from public.group_members m where m.session_id = v.session_id);
revoke all on public.group_matches from anon;

-- ------------------------------------------------------------------ RPC functions
create or replace function public.record_swipe(p_destination_id text, p_decision text, p_client_id uuid)
returns public.swipe_decisions language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); row public.swipe_decisions;
begin
  if uid is null then raise exception 'sign in required' using errcode = 'P0001'; end if;
  select * into row from public.swipe_decisions where client_id = p_client_id;
  if found then
    if row.user_id <> uid then raise exception 'not your swipe' using errcode = 'P0001'; end if;
    return row;  -- retry of the same decision: return it, change nothing
  end if;
  insert into public.swipe_decisions (user_id, destination_id, decision, client_id)
  values (uid, p_destination_id, p_decision, p_client_id) returning * into row;
  if p_decision = 'save' then
    insert into public.saved_places (user_id, destination_id) values (uid, p_destination_id) on conflict do nothing;
  end if;
  return row;
end $$;

create or replace function public.undo_swipe(p_client_id uuid)
returns public.swipe_decisions language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); row public.swipe_decisions;
begin
  if uid is null then raise exception 'sign in required' using errcode = 'P0001'; end if;
  select * into row from public.swipe_decisions where client_id = p_client_id and user_id = uid for update;
  if not found then raise exception 'swipe not found' using errcode = 'P0001'; end if;
  if row.undone_at is null then
    update public.swipe_decisions set undone_at = now() where id = row.id returning * into row;
    if row.decision = 'save' then
      delete from public.saved_places where user_id = uid and destination_id = row.destination_id;
    end if;
  end if;
  return row;
end $$;

create or replace function public.create_group(p_region_id text, p_display_name text)
returns public.group_sessions language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); row public.group_sessions; c text; tries int := 0;
begin
  if uid is null then raise exception 'sign in required' using errcode = 'P0001'; end if;
  loop
    c := upper(substr(translate(encode(extensions.gen_random_bytes(8), 'base64'), '+/=', 'XYZ'), 1, 6));
    begin
      insert into public.group_sessions (code, owner_id, region_id) values (c, uid, p_region_id) returning * into row;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
    end;
  end loop;
  insert into public.group_members (session_id, user_id, display_name) values (row.id, uid, left(coalesce(nullif(trim(p_display_name), ''), 'Me'), 40));
  return row;
end $$;

create or replace function public.join_group(p_code text, p_display_name text)
returns public.group_sessions language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); row public.group_sessions;
begin
  if uid is null then raise exception 'sign in required' using errcode = 'P0001'; end if;
  select * into row from public.group_sessions where code = upper(trim(p_code)) and status = 'open' and expires_at > now();
  if not found then raise exception 'no open group with that code' using errcode = 'P0001'; end if;
  insert into public.group_members (session_id, user_id, display_name)
  values (row.id, uid, left(coalesce(nullif(trim(p_display_name), ''), 'Guest'), 40))
  on conflict (session_id, user_id) do update set display_name = excluded.display_name;
  return row;
end $$;

-- A guest's device data (saved ids + swipes) moves into the new account once. Unknown places are skipped.
create or replace function public.migrate_guest_data(p_payload jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); n int := 0; k int; s jsonb;
begin
  if uid is null then raise exception 'sign in required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.profiles where id = uid and guest_migrated_at is not null) then return 0; end if;
  insert into public.saved_places (user_id, destination_id)
    select uid, d.id from jsonb_array_elements_text(coalesce(p_payload -> 'saved', '[]'::jsonb)) as x(id)
    join public.destinations d on d.id = x.id
    on conflict do nothing;
  get diagnostics k = row_count; n := n + k;
  for s in select * from jsonb_array_elements(coalesce(p_payload -> 'swipes', '[]'::jsonb)) loop
    begin
      insert into public.swipe_decisions (user_id, destination_id, decision, client_id)
      select uid, d.id, s ->> 'decision', (s ->> 'client_id')::uuid from public.destinations d where d.id = s ->> 'destination_id'
      on conflict (client_id) do nothing;
      get diagnostics k = row_count; n := n + k;
    exception when others then null;  -- a malformed guest entry is skipped, never blocks the rest
    end;
  end loop;
  update public.profiles set guest_migrated_at = now() where id = uid;
  return n;
end $$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'sign in required' using errcode = 'P0001'; end if;
  delete from auth.users where id = uid;  -- cascades to every table that belongs to the user
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.record_swipe(text, text, uuid), public.undo_swipe(uuid), public.create_group(text, text),
  public.join_group(text, text), public.migrate_guest_data(jsonb), public.delete_my_account() from public, anon;
grant execute on function public.record_swipe(text, text, uuid), public.undo_swipe(uuid), public.create_group(text, text),
  public.join_group(text, text), public.migrate_guest_data(jsonb), public.delete_my_account() to authenticated;
grant usage on schema private to authenticated;
grant execute on function private.owns_trip(uuid), private.is_member(uuid) to authenticated;
