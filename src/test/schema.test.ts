// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import schemaSql from '../../supabase/schema.sql?raw';

/**
 * Minimal stand-in for the parts of Supabase the schema depends on
 * (auth.users, auth.uid(), anon/authenticated roles).
 */
const SUPABASE_STUB = `
  create schema if not exists auth;
  create table if not exists auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
`;

const USER_ID = '00000000-0000-4000-8000-000000000001';

async function createDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(schemaSql);
  await db.query(`insert into auth.users (id, email) values ($1, 'user@example.com')`, [USER_ID]);
  return db;
}

async function fillLibrary(db: PGlite, count: number) {
  await db.query(
    `insert into public.user_media_lists
       (user_id, media_key, media_id, media_type, title, added_at, updated_at)
     select $1, 'movie:' || g, g, 'movie', 'Title ' || g, 1, 1
     from generate_series(1, $2::int) as g`,
    [USER_ID, count]
  );
}

const UPSERT_SQL = `
  insert into public.user_media_lists
    (user_id, media_key, media_id, media_type, title, season, episode, added_at, updated_at)
  values ($1, $2, $3, 'movie', 'Updated title', 1, 2, 1, 2)
  on conflict (user_id, media_key) do update
    set title = excluded.title, episode = excluded.episode, updated_at = excluded.updated_at
`;

describe('supabase/schema.sql — per-user media limit', () => {
  let db: PGlite;

  beforeEach(async () => {
    db = await createDb();
  });

  it('is safe to run twice (idempotent)', async () => {
    await expect(db.exec(schemaSql)).resolves.toBeDefined();
  });

  it('allows updating an existing title via upsert when the library is full', async () => {
    await fillLibrary(db, 1500);

    await expect(db.query(UPSERT_SQL, [USER_ID, 'movie:42', 42])).resolves.toBeDefined();

    const { rows } = await db.query<{ title: string; episode: number }>(
      `select title, episode from public.user_media_lists where user_id = $1 and media_key = 'movie:42'`,
      [USER_ID]
    );
    expect(rows[0]).toEqual({ title: 'Updated title', episode: 2 });
  });

  it('allows a bulk upsert of already stored titles when the library is full', async () => {
    await fillLibrary(db, 1500);

    await expect(
      db.query(
        `insert into public.user_media_lists
           (user_id, media_key, media_id, media_type, title, added_at, updated_at)
         select $1, 'movie:' || g, g, 'movie', 'Bulk ' || g, 1, 3
         from generate_series(1, 1500) as g
         on conflict (user_id, media_key) do update set title = excluded.title`,
        [USER_ID]
      )
    ).resolves.toBeDefined();
  });

  it('still rejects adding a brand-new title above the limit', async () => {
    await fillLibrary(db, 1500);

    await expect(db.query(UPSERT_SQL, [USER_ID, 'movie:99999', 99999])).rejects.toThrow(/1500/);
  });

  it('rejects a single batch insert exceeding 1500 rows on an empty library', async () => {
    await expect(fillLibrary(db, 1501)).rejects.toThrow(/1500/);

    const { rows } = await db.query<{ count: string }>(
      `select count(*) as count from public.user_media_lists where user_id = $1`,
      [USER_ID]
    );
    expect(Number(rows[0].count)).toBe(0);
  });

  it('accepts new titles below the limit', async () => {
    await fillLibrary(db, 10);
    await expect(db.query(UPSERT_SQL, [USER_ID, 'movie:500', 500])).resolves.toBeDefined();
  });
});
