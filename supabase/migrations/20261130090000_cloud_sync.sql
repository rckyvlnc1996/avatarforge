-- Milestone 10: cloud backup and sync for projects (spec §10–11, §13).
-- Local-first: the phone's IndexedDB stays the source of truth; these tables hold the cloud copy.
-- Every table is private to its owner (RLS on auth.uid()); anon gets nothing. Written to be safe to re-run.

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 60),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A profile row appears automatically when someone signs up. Minimal data: no real name or birthday is collected.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- projects ----------
-- `document` is the editable project JSON (schema in src/modules/core/schema.ts) without image bytes;
-- images live in Storage and are listed in public.assets. `version` is the cloud revision: the app updates a row
-- only "where version = the version it last saw", so a newer change from another device is never overwritten.
create table if not exists public.projects (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  project_type text not null default 'classic-clothing' check (char_length(project_type) <= 40),
  clothing_type text not null check (clothing_type in ('tshirt', 'shirt', 'pants')),
  schema_version integer not null check (schema_version between 1 and 1000),
  document jsonb not null,
  thumbnail_asset_id uuid,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint projects_document_size check (pg_column_size(document) <= 2000000)
);
create index if not exists projects_owner_updated_idx on public.projects (owner_id, updated_at desc);

-- Cloud history: the previous document is kept on every update (newest 20 per project), so a bad sync can be undone.
create table if not exists public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  version integer not null,
  document jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists project_versions_project_idx on public.project_versions (project_id, created_at desc);

create or replace function public.projects_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Owner and creation time never change; the server sets the update time.
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  if new.document is distinct from old.document then
    insert into public.project_versions (project_id, owner_id, version, document)
    values (old.id, old.owner_id, old.version, old.document);
    delete from public.project_versions
    where project_id = old.id
      and id not in (
        select id from public.project_versions where project_id = old.id order by created_at desc limit 20
      );
  end if;
  return new;
end;
$$;
revoke all on function public.projects_before_update() from public, anon, authenticated;

drop trigger if exists projects_before_update on public.projects;
create trigger projects_before_update
  before update on public.projects
  for each row execute function public.projects_before_update();

-- ---------- assets (images and drawings; bytes in the private "assets" Storage bucket) ----------
create table if not exists public.assets (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) <= 300),
  format text not null check (format in ('png', 'jpeg', 'webp')),
  width integer not null check (width between 1 and 8192),
  height integer not null check (height between 1 and 8192),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  asset_type text not null check (asset_type in ('image', 'paint', 'thumbnail', 'product')),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  constraint assets_path_owner check (split_part(storage_path, '/', 1) = owner_id::text)
);
create index if not exists assets_project_idx on public.assets (project_id);
create index if not exists assets_owner_idx on public.assets (owner_id);

-- ---------- exports (metadata only; files go to the user's phone, never to the cloud) ----------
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
create index if not exists exports_project_idx on public.exports (project_id);

-- ---------- collections ----------
create table if not exists public.collections (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists collections_owner_idx on public.collections (owner_id);

create table if not exists public.collection_projects (
  collection_id uuid not null references public.collections (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  position integer not null default 0,
  primary key (collection_id, project_id)
);

-- ---------- Row Level Security: owners only ----------
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'projects', 'project_versions', 'assets', 'exports', 'collections', 'collection_projects']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end;
$$;

drop policy if exists "own profile read" on public.profiles;
create policy "own profile read" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Same four policies for every table keyed by owner_id.
do $$
declare
  t text;
begin
  foreach t in array array['projects', 'assets', 'exports', 'collections', 'collection_projects']
  loop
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

-- Cloud history is read-only for users (the trigger writes it).
drop policy if exists "own versions read" on public.project_versions;
create policy "own versions read" on public.project_versions for select to authenticated using (auth.uid() = owner_id);

-- A row may only point at a project its owner owns.
create or replace function public.assert_project_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.owner_id = new.owner_id) then
    raise exception 'project not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke all on function public.assert_project_owner() from public, anon, authenticated;

drop trigger if exists assets_project_owner on public.assets;
create trigger assets_project_owner before insert or update on public.assets
  for each row execute function public.assert_project_owner();
drop trigger if exists exports_project_owner on public.exports;
create trigger exports_project_owner before insert or update on public.exports
  for each row execute function public.assert_project_owner();
drop trigger if exists collection_projects_owner on public.collection_projects;
create trigger collection_projects_owner before insert or update on public.collection_projects
  for each row execute function public.assert_project_owner();

-- ---------- Storage: private bucket, files only under "<user id>/..." ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assets', 'assets', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/json'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "assets: own files read" on storage.objects;
create policy "assets: own files read" on storage.objects for select to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "assets: own files insert" on storage.objects;
create policy "assets: own files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "assets: own files update" on storage.objects;
create policy "assets: own files update" on storage.objects for update to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'assets' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "assets: own files delete" on storage.objects;
create policy "assets: own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = auth.uid()::text);
