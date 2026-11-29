-- Cloud sync for collections (with membership), export history (metadata only) and Forge Academy progress.
-- `collections`, `collection_projects` and `exports` were created (unused) in 20261130090000_cloud_sync.sql, so they
-- are altered here, not recreated. Every statement is safe to re-run. Owner-only RLS on every table; anon gets nothing.
-- The merge rules live in the database too (triggers below), so a write based on an older read can never undo a
-- newer change from another device:
--   collection name: last writer wins on name_updated_at;
--   membership: per project, the latest added_at / removed_at are kept (a removal is a tombstone row);
--   academy progress: the furthest step is kept, completed once completed on any device.

-- ---------- collections ----------
create table if not exists public.collections (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.collections add column if not exists name_updated_at timestamptz not null default now();
alter table public.collections add column if not exists version integer not null default 1;
alter table public.collections add column if not exists deleted_at timestamptz;
alter table public.collections drop constraint if exists collections_version_check;
alter table public.collections add constraint collections_version_check check (version >= 1);
create index if not exists collections_owner_idx on public.collections (owner_id);

create or replace function public.collections_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  -- Last writer wins for the name: an older rename never replaces a newer one.
  if new.name_updated_at < old.name_updated_at then
    new.name := old.name;
    new.name_updated_at := old.name_updated_at;
  end if;
  return new;
end;
$$;
revoke all on function public.collections_before_update() from public, anon, authenticated;

drop trigger if exists collections_before_update on public.collections;
create trigger collections_before_update
  before update on public.collections
  for each row execute function public.collections_before_update();

-- ---------- collection_projects (membership; removed rows stay as tombstones) ----------
create table if not exists public.collection_projects (
  collection_id uuid not null references public.collections (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  position integer not null default 0,
  primary key (collection_id, project_id)
);
alter table public.collection_projects add column if not exists added_at timestamptz default now();
alter table public.collection_projects add column if not exists removed_at timestamptz;
alter table public.collection_projects add column if not exists updated_at timestamptz not null default now();
alter table public.collection_projects drop constraint if exists collection_projects_clock_check;
alter table public.collection_projects add constraint collection_projects_clock_check check (added_at is not null or removed_at is not null);
create index if not exists collection_projects_owner_idx on public.collection_projects (owner_id);
create index if not exists collection_projects_project_idx on public.collection_projects (project_id);

create or replace function public.collection_projects_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.owner_id := old.owner_id;
  new.collection_id := old.collection_id;
  new.project_id := old.project_id;
  new.updated_at := now();
  -- Union with tombstones: keep the latest add and the latest removal (greatest() ignores nulls).
  new.added_at := greatest(old.added_at, new.added_at);
  new.removed_at := greatest(old.removed_at, new.removed_at);
  return new;
end;
$$;
revoke all on function public.collection_projects_before_update() from public, anon, authenticated;

drop trigger if exists collection_projects_before_update on public.collection_projects;
create trigger collection_projects_before_update
  before update on public.collection_projects
  for each row execute function public.collection_projects_before_update();

-- A membership row may only point at a collection its owner owns (the project check exists already).
create or replace function public.assert_collection_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.collections c where c.id = new.collection_id and c.owner_id = new.owner_id) then
    raise exception 'collection not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke all on function public.assert_collection_owner() from public, anon, authenticated;

drop trigger if exists collection_projects_collection_owner on public.collection_projects;
create trigger collection_projects_collection_owner before insert or update on public.collection_projects
  for each row execute function public.assert_collection_owner();

-- ---------- exports (metadata only; the files never leave the phone) ----------
create table if not exists public.exports (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  export_type text not null check (export_type in ('clothing', 'thumbnail', 'backup')),
  format text not null check (format in ('png', 'json')),
  file_name text not null check (char_length(file_name) <= 200),
  width integer,
  height integer,
  size_bytes integer not null check (size_bytes >= 0),
  validation jsonb,
  created_at timestamptz not null default now()
);
alter table public.exports drop constraint if exists exports_validation_size;
alter table public.exports add constraint exports_validation_size check (validation is null or pg_column_size(validation) <= 2000);
create index if not exists exports_project_idx on public.exports (project_id);
create index if not exists exports_owner_idx on public.exports (owner_id);

-- Export records never change once made: the owner can't be moved and the record stays as it was.
create or replace function public.exports_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  return new;
end;
$$;
revoke all on function public.exports_before_update() from public, anon, authenticated;

drop trigger if exists exports_before_update on public.exports;
create trigger exports_before_update
  before update on public.exports
  for each row execute function public.exports_before_update();

-- ---------- academy_progress (one row per user and tutorial) ----------
create table if not exists public.academy_progress (
  owner_id uuid not null references auth.users (id) on delete cascade,
  tutorial_id text not null check (tutorial_id ~ '^[a-z0-9-]{1,60}$'),
  step integer not null default 0 check (step between 0 and 1000),
  completed boolean not null default false,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, tutorial_id)
);

create or replace function public.academy_progress_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.owner_id := old.owner_id;
  new.tutorial_id := old.tutorial_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  -- Progress only moves forward: the furthest step, completed once completed anywhere.
  new.step := greatest(old.step, new.step);
  new.completed := old.completed or new.completed;
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function public.academy_progress_before_update() from public, anon, authenticated;

drop trigger if exists academy_progress_before_update on public.academy_progress;
create trigger academy_progress_before_update
  before update on public.academy_progress
  for each row execute function public.academy_progress_before_update();

-- ---------- Row Level Security: owners only ----------
do $$
declare
  t text;
begin
  foreach t in array array['collections', 'collection_projects', 'exports', 'academy_progress']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists "own rows read" on public.%I', t);
    execute format('create policy "own rows read" on public.%I for select to authenticated using (auth.uid() = owner_id)', t);
    execute format('drop policy if exists "own rows insert" on public.%I', t);
    execute format('create policy "own rows insert" on public.%I for insert to authenticated with check (auth.uid() = owner_id)', t);
    execute format('drop policy if exists "own rows update" on public.%I', t);
    execute format('create policy "own rows update" on public.%I for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id)', t);
    execute format('drop policy if exists "own rows delete" on public.%I', t);
    execute format('create policy "own rows delete" on public.%I for delete to authenticated using (auth.uid() = owner_id)', t);
  end loop;
end;
$$;
