"""Database tests: migrations, Row Level Security and the RPC functions, on a fresh database each run.

    python3 -m pytest -q supabase/tests          (needs a local PostgreSQL; see supabase/tests/README.md)

Users are simulated the way Supabase does it: SET ROLE authenticated + the JWT claims in 'request.jwt.claims'.
"""
import json
import os
import uuid
from pathlib import Path

import psycopg
import pytest

ROOT = Path(__file__).resolve().parents[1]
DSN = os.environ.get("YP_TEST_DSN", "postgresql://yp_test:yp_test_local@127.0.0.1:5432/postgres")
DB = "yp_rls_test"

A = "00000000-0000-4000-8000-00000000000a"
B = "00000000-0000-4000-8000-00000000000b"
C = "00000000-0000-4000-8000-00000000000c"


@pytest.fixture(scope="module")
def db():
    with psycopg.connect(DSN, autocommit=True) as admin:
        admin.execute(f"drop database if exists {DB} with (force)")
        admin.execute(f"create database {DB}")
    dsn = DSN.rsplit("/", 1)[0] + f"/{DB}"
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute((ROOT / "tests" / "supabase_shim.sql").read_text())
        for f in sorted((ROOT / "migrations").glob("*.sql")):
            conn.execute(f.read_text())
        conn.execute((ROOT / "seed.sql").read_text())
        for uid, mail in ((A, "a@example.com"), (B, "b@example.com"), (C, "c@example.com")):
            conn.execute("insert into auth.users (id, email, raw_user_meta_data) values (%s, %s, %s)",
                         (uid, mail, json.dumps({"full_name": mail.split("@")[0].upper()})))
    yield dsn


def as_user(dsn, uid):
    conn = psycopg.connect(dsn, autocommit=True)
    if uid is None:
        conn.execute("set role anon")
        conn.execute("select set_config('request.jwt.claims', %s, false)", (json.dumps({"role": "anon"}),))
    else:
        conn.execute("set role authenticated")
        conn.execute("select set_config('request.jwt.claims', %s, false)", (json.dumps({"sub": uid, "role": "authenticated"}),))
    return conn


def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


# ---------------------------------------------------------------- migrations + profiles
def test_new_user_gets_a_profile(db):
    with as_user(db, A) as a:
        row = one(a, "select display_name from profiles where id = %s", A)
        assert row == ("A",)


def test_public_reference_data_is_readable_by_guests(db):
    with as_user(db, None) as anon:
        assert one(anon, "select count(*) from destinations")[0] >= 10
        assert one(anon, "select count(*) from regions where status = 'live'")[0] == 1


def test_guests_cannot_write_reference_data(db):
    with as_user(db, None) as anon, pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon.execute("insert into regions (id, name, status) values ('x', 'X', 'live')")


# ---------------------------------------------------------------- RLS: private rows
def test_users_only_see_their_own_profile(db):
    with as_user(db, A) as a:
        assert one(a, "select count(*) from profiles")[0] == 1
        a.execute("update profiles set home_town = 'Hacked' where id = %s", (B,))
    with as_user(db, B) as b:
        assert one(b, "select home_town from profiles where id = %s", B) == (None,)


def test_swipe_is_idempotent_and_saves(db):
    cid = str(uuid.uuid4())
    with as_user(db, A) as a:
        r1 = one(a, "select id, decision from record_swipe('promenade-beach', 'save', %s)", cid)
        r2 = one(a, "select id, decision from record_swipe('promenade-beach', 'save', %s)", cid)
        assert r1 == r2  # same client id → same row, never a duplicate
        assert one(a, "select count(*) from swipe_decisions where client_id = %s", cid)[0] == 1
        assert one(a, "select count(*) from saved_places where destination_id = 'promenade-beach'")[0] == 1


def test_skip_does_not_save(db):
    with as_user(db, A) as a:
        one(a, "select id from record_swipe('white-town', 'skip', %s)", str(uuid.uuid4()))
        assert one(a, "select count(*) from saved_places where destination_id = 'white-town'")[0] == 0


def test_undo_reverses_a_save(db):
    cid = str(uuid.uuid4())
    with as_user(db, A) as a:
        one(a, "select id from record_swipe('serenity-beach', 'save', %s)", cid)
        assert one(a, "select count(*) from saved_places where destination_id = 'serenity-beach'")[0] == 1
        row = one(a, "select undone_at is not null from undo_swipe(%s)", cid)
        assert row == (True,)
        assert one(a, "select count(*) from saved_places where destination_id = 'serenity-beach'")[0] == 0
        # undo twice is harmless
        assert one(a, "select undone_at is not null from undo_swipe(%s)", cid) == (True,)


def test_cannot_read_or_undo_another_users_swipes(db):
    cid = str(uuid.uuid4())
    with as_user(db, A) as a:
        one(a, "select id from record_swipe('arikamedu', 'save', %s)", cid)
    with as_user(db, B) as b:
        assert one(b, "select count(*) from swipe_decisions")[0] == 0
        assert one(b, "select count(*) from saved_places")[0] == 0
        with pytest.raises(psycopg.errors.RaiseException):
            b.execute("select * from undo_swipe(%s)", (cid,))
        b.execute("delete from saved_places")  # RLS: touches none of A's rows
    with as_user(db, A) as a:
        assert one(a, "select count(*) from saved_places where destination_id = 'arikamedu'")[0] == 1


def test_cannot_write_rows_for_someone_else(db):
    with as_user(db, B) as b, pytest.raises(psycopg.errors.InsufficientPrivilege):
        b.execute("insert into saved_places (user_id, destination_id) values (%s, 'old-lighthouse')", (A,))


def test_guests_have_no_private_access(db):
    with as_user(db, None) as anon:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):  # private tables are closed to guests outright
            anon.execute("select count(*) from saved_places")
    with as_user(db, None) as anon:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):  # guests may not even call it
            anon.execute("select * from record_swipe('white-town', 'save', %s)", (str(uuid.uuid4()),))


def test_bad_input_is_rejected(db):
    with as_user(db, A) as a:
        with pytest.raises(psycopg.errors.CheckViolation):
            a.execute("select * from record_swipe('white-town', 'maybe', %s)", (str(uuid.uuid4()),))
        with pytest.raises(psycopg.errors.ForeignKeyViolation):
            a.execute("select * from record_swipe('no-such-place', 'save', %s)", (str(uuid.uuid4()),))


# ---------------------------------------------------------------- trips
def test_trips_are_private(db):
    with as_user(db, A) as a:
        tid = one(a, "insert into trips (title, region_id, days, start_date) values ('Pondy', 'puducherry', 2, current_date) returning id")[0]
        a.execute("insert into trip_items (trip_id, day, position, destination_id, kind, start_minute, visit_minutes) values (%s, 1, 0, 'white-town', 'visit', 540, 90)", (tid,))
    with as_user(db, B) as b:
        assert one(b, "select count(*) from trips")[0] == 0
        assert one(b, "select count(*) from trip_items")[0] == 0
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            b.execute("insert into trip_items (trip_id, day, position, kind) values (%s, 1, 1, 'note')", (tid,))


# ---------------------------------------------------------------- groups
def test_group_flow_votes_and_matches(db):
    with as_user(db, A) as a:
        sid, code = one(a, "select id, code from create_group('puducherry', 'Asha')")
        assert len(code) == 6
    with as_user(db, C) as c:  # not a member: sees nothing
        assert one(c, "select count(*) from group_sessions")[0] == 0
    with as_user(db, B) as b:
        assert one(b, "select id from join_group(%s, 'Bala')", code.lower())[0] == sid  # code is case-insensitive
        b.execute("insert into group_votes (session_id, destination_id, vote) values (%s, 'white-town', 'save'), (%s, 'arikamedu', 'skip')", (sid, sid))
    with as_user(db, A) as a:
        a.execute("insert into group_votes (session_id, destination_id, vote) values (%s, 'white-town', 'save'), (%s, 'arikamedu', 'save')", (sid, sid))
        matches = [r[0] for r in a.execute("select destination_id from group_matches where session_id = %s", (sid,))]
        assert matches == ["white-town"]
        assert one(a, "select count(*) from group_members where session_id = %s", sid)[0] == 2
    with as_user(db, C) as c:
        assert one(c, "select count(*) from group_matches")[0] == 0
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            c.execute("insert into group_votes (session_id, destination_id, vote) values (%s, 'white-town', 'save')", (sid,))


def test_wrong_group_code_is_refused(db):
    with as_user(db, C) as c, pytest.raises(psycopg.errors.RaiseException):
        c.execute("select * from join_group('ZZZZZZ', 'x')")


# ---------------------------------------------------------------- guest data migration + deletion
def test_guest_data_moves_to_the_account_once(db):
    payload = {"saved": ["sacred-heart", "old-lighthouse", "no-such-place"],
               "swipes": [{"destination_id": "sacred-heart", "decision": "save", "client_id": str(uuid.uuid4())}]}
    with as_user(db, C) as c:
        n = one(c, "select migrate_guest_data(%s)", json.dumps(payload))[0]
        assert n == 3  # 2 saved places + 1 swipe; the unknown place is skipped, not an error
        again = one(c, "select migrate_guest_data(%s)", json.dumps(payload))[0]
        assert again == 0
        assert sorted(r[0] for r in c.execute("select destination_id from saved_places")) == ["old-lighthouse", "sacred-heart"]


def test_reports_and_price_observations(db):
    cid = str(uuid.uuid4())
    with as_user(db, A) as a:
        a.execute("insert into reports (destination_id, kind, body, client_id) values ('white-town', 'correction', '{\"field\":\"shade\"}', %s)", (cid,))
        with pytest.raises(psycopg.errors.UniqueViolation):
            a.execute("insert into reports (destination_id, kind, body, client_id) values ('white-town', 'correction', '{}', %s)", (cid,))
        a.execute("insert into price_observations (item, amount_inr, region_id, client_id) values ('auto_min', 60, 'puducherry', %s)", (str(uuid.uuid4()),))
    with as_user(db, B) as b:
        assert one(b, "select count(*) from reports")[0] == 0
        assert one(b, "select count(*) from price_observations")[0] >= 1  # observations are shared, without user ids
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            b.execute("select user_id from price_observations")


def test_delete_my_account_removes_everything(db):
    with as_user(db, B) as b:
        one(b, "select id from record_swipe('white-town', 'save', %s)", str(uuid.uuid4()))
        b.execute("select delete_my_account()")
    with as_user(db, B) as b:
        assert one(b, "select count(*) from profiles")[0] == 0
        assert one(b, "select count(*) from saved_places")[0] == 0
    with psycopg.connect(db, autocommit=True) as admin:
        assert one(admin, "select count(*) from auth.users where id = %s", B)[0] == 0


def test_every_foreign_key_is_indexed(db):
    with psycopg.connect(db, autocommit=True) as admin:
        missing = admin.execute("""
            select conrelid::regclass, a.attname from pg_constraint c
            join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.connamespace = 'public'::regnamespace
              and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])""").fetchall()
        assert missing == []


def test_rls_is_on_for_every_public_table(db):
    with psycopg.connect(db, autocommit=True) as admin:
        off = admin.execute("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity").fetchall()
        assert off == []
