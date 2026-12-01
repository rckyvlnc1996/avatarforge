-- Journey F (spec §16): one account can't read or change another account's private projects, assets or files,
-- collections, export history or Academy progress.
-- Run by .github/workflows/db-tests.yml with `supabase test db` against a throwaway local Supabase.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

-- Two users. The signup trigger should create their profiles.
insert into auth.users (id, email, aud, role, instance_id)
values
  ('11111111-1111-4111-8111-111111111111', 'a@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22222222-2222-4222-8222-222222222222', 'b@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

select is((select count(*)::int from public.profiles where id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222')), 2, 'signup creates profiles');

-- ---------- as user A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';

select lives_ok($$
  insert into public.projects (id, owner_id, name, clothing_type, schema_version, document)
  values ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'A shirt', 'shirt', 5, '{"name":"A shirt"}')
$$, 'A can create a project');

select lives_ok($$
  insert into public.assets (id, owner_id, project_id, storage_path, format, width, height, size_bytes, asset_type)
  values ('aaaaaaaa-0000-4000-8000-0000000000a1', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001',
          '11111111-1111-4111-8111-111111111111/aaaaaaaa-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-0000000000a1.png', 'png', 10, 10, 100, 'image')
$$, 'A can record an asset');

select lives_ok($$
  insert into storage.objects (bucket_id, name, owner)
  values ('assets', '11111111-1111-4111-8111-111111111111/aaaaaaaa-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-0000000000a1.png', '11111111-1111-4111-8111-111111111111')
$$, 'A can store a file in their own folder');

select throws_ok($$
  insert into public.projects (id, owner_id, name, clothing_type, schema_version, document)
  values ('aaaaaaaa-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'Pretend B', 'shirt', 5, '{}')
$$, '42501', null, 'A cannot create a project owned by B');

select lives_ok($$
  update public.projects set document = '{"name":"A shirt v2"}', version = 2 where id = 'aaaaaaaa-0000-4000-8000-000000000001'
$$, 'A can update their project');
select is((select count(*)::int from public.project_versions where project_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'update keeps the previous document in cloud history');

-- clothing_type is only required for classic clothing (20261202090000_projects_clothing_type_optional.sql).
select lives_ok($$
  insert into public.projects (id, owner_id, name, project_type, clothing_type, schema_version, document)
  values ('aaaaaaaa-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'A hat', 'accessory', null, 6, '{"projectType":"accessory"}')
$$, 'an accessory project may have no clothing type');
select throws_ok($$
  insert into public.projects (id, owner_id, name, project_type, clothing_type, schema_version, document)
  values ('aaaaaaaa-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'No type', 'classic-clothing', null, 6, '{}')
$$, '23514', null, 'a clothing project still needs a clothing type');
select throws_ok($$
  insert into public.projects (id, owner_id, name, project_type, clothing_type, schema_version, document)
  values ('aaaaaaaa-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111111', 'Bad type', 'accessory', 'hat', 6, '{}')
$$, '23514', null, 'an unknown clothing type is still rejected');

-- Game characters (Body Morph Studio) sync as project_type 'body' with no clothing type, like accessories.
select lives_ok($$
  insert into public.projects (id, owner_id, name, project_type, clothing_type, schema_version, document)
  values ('aaaaaaaa-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111111', 'A hero', 'body', null, 11, '{"projectType":"body","body":{"skin":"#e0ac69"}}')
$$, 'a game character project may have no clothing type');
select lives_ok($$
  update public.projects set document = '{"projectType":"body","body":{"skin":"#8d5524"}}', version = 2 where id = 'aaaaaaaa-0000-4000-8000-000000000006'
$$, 'A can update their game character');
select is((select count(*)::int from public.project_versions where project_id = 'aaaaaaaa-0000-4000-8000-000000000006'), 1, 'a game character update keeps cloud history too');

-- Collections, export history and Academy progress (20261201090000_library_sync.sql).
select lives_ok($$
  insert into public.collections (id, owner_id, name, name_updated_at)
  values ('aaaaaaaa-0000-4000-8000-0000000000c1', '11111111-1111-4111-8111-111111111111', 'Summer drop', '2026-12-01T10:00:00Z')
$$, 'A can create a collection');
select lives_ok($$
  insert into public.collection_projects (collection_id, project_id, owner_id, added_at)
  values ('aaaaaaaa-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', '2026-12-01T10:00:00Z')
$$, 'A can add their project to their collection');
select lives_ok($$
  insert into public.exports (id, owner_id, project_id, export_type, format, file_name, width, height, size_bytes)
  values ('aaaaaaaa-0000-4000-8000-0000000000e1', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'clothing', 'png', 'a-shirt.png', 585, 559, 1234)
$$, 'A can record an export');
select lives_ok($$
  insert into public.academy_progress (owner_id, tutorial_id, step, completed)
  values ('11111111-1111-4111-8111-111111111111', 'first-shirt', 3, false)
$$, 'A can save Academy progress');

-- The merge rules hold on the server too: an older rename, an older add or a lower step never wins.
update public.collections set name = 'Old name', name_updated_at = '2026-11-01T00:00:00Z' where id = 'aaaaaaaa-0000-4000-8000-0000000000c1';
select is((select name from public.collections where id = 'aaaaaaaa-0000-4000-8000-0000000000c1'), 'Summer drop', 'an older rename does not replace a newer name');
update public.collection_projects set removed_at = '2026-12-02T00:00:00Z' where collection_id = 'aaaaaaaa-0000-4000-8000-0000000000c1';
update public.collection_projects set added_at = '2026-11-01T00:00:00Z', removed_at = null where collection_id = 'aaaaaaaa-0000-4000-8000-0000000000c1';
select is((select removed_at from public.collection_projects where collection_id = 'aaaaaaaa-0000-4000-8000-0000000000c1'), '2026-12-02T00:00:00Z'::timestamptz, 'a removal (tombstone) is not undone by an older write');
update public.academy_progress set step = 1, completed = true where tutorial_id = 'first-shirt';
select results_eq(
  $$ select step, completed from public.academy_progress where tutorial_id = 'first-shirt' $$,
  $$ values (3, true) $$,
  'Academy progress keeps the furthest step and the completed flag'
);

-- ---------- as user B ----------
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';

select is_empty($$ select id from public.projects where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'B cannot read A''s project');
select is_empty($$ select id from public.projects where project_type = 'body' $$, 'B cannot read A''s game characters');
select is_empty($$ select id from public.assets $$, 'B cannot read A''s assets');
select is_empty($$ select id from public.project_versions $$, 'B cannot read A''s cloud history');
select is_empty($$ select id from public.profiles where id = '11111111-1111-4111-8111-111111111111' $$, 'B cannot read A''s profile');
select is_empty($$ select name from storage.objects where bucket_id = 'assets' $$, 'B cannot list A''s files');

select is_empty($$
  update public.projects set name = 'hacked' where id = 'aaaaaaaa-0000-4000-8000-000000000001' returning id
$$, 'B cannot update A''s project');
select is_empty($$
  delete from public.projects where id = 'aaaaaaaa-0000-4000-8000-000000000001' returning id
$$, 'B cannot delete A''s project');
-- Supabase blocks direct SQL deletes on storage.objects (files are deleted through the Storage API, which applies
-- this DELETE policy), so check the policy itself: only signed-in users, only inside their own folder.
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'assets: own files delete'
      and cmd = 'DELETE' and roles = array['authenticated']::name[]
      and qual like '%storage.foldername(name)%' and qual like '%auth.uid()%' and qual like '%''assets''%'
  ),
  'B cannot delete A''s files (Storage delete policy is limited to the owner''s folder)'
);

select throws_ok($$
  insert into storage.objects (bucket_id, name, owner)
  values ('assets', '11111111-1111-4111-8111-111111111111/sneaky.png', '22222222-2222-4222-8222-222222222222')
$$, '42501', null, 'B cannot write into A''s folder');

select throws_ok($$
  insert into public.assets (id, owner_id, project_id, storage_path, format, width, height, size_bytes, asset_type)
  values ('bbbbbbbb-0000-4000-8000-0000000000b1', '22222222-2222-4222-8222-222222222222', 'aaaaaaaa-0000-4000-8000-000000000001',
          '22222222-2222-4222-8222-222222222222/x.png', 'png', 10, 10, 100, 'image')
$$, '23503', null, 'B cannot attach an asset to A''s project');

select is_empty($$ select id from public.collections $$, 'B cannot read A''s collections');
select is_empty($$ select project_id from public.collection_projects $$, 'B cannot read A''s collection membership');
select is_empty($$ select id from public.exports $$, 'B cannot read A''s export history');
select is_empty($$ select tutorial_id from public.academy_progress $$, 'B cannot read A''s Academy progress');
select is_empty($$
  update public.collections set name = 'hacked', name_updated_at = '2030-01-01T00:00:00Z' where id = 'aaaaaaaa-0000-4000-8000-0000000000c1' returning id
$$, 'B cannot rename A''s collection');
select is_empty($$
  delete from public.collection_projects where collection_id = 'aaaaaaaa-0000-4000-8000-0000000000c1' returning project_id
$$, 'B cannot change A''s collection membership');
select is_empty($$
  delete from public.exports where id = 'aaaaaaaa-0000-4000-8000-0000000000e1' returning id
$$, 'B cannot delete A''s export history');
select is_empty($$
  update public.academy_progress set step = 0 where owner_id = '11111111-1111-4111-8111-111111111111' returning tutorial_id
$$, 'B cannot change A''s Academy progress');
select throws_ok($$
  insert into public.collections (id, owner_id, name) values ('bbbbbbbb-0000-4000-8000-0000000000c2', '11111111-1111-4111-8111-111111111111', 'Pretend A')
$$, '42501', null, 'B cannot create a collection owned by A');
select throws_ok($$
  insert into public.academy_progress (owner_id, tutorial_id, step) values ('11111111-1111-4111-8111-111111111111', 'first-pants', 1)
$$, '42501', null, 'B cannot write Academy progress for A');
select throws_ok($$
  insert into public.exports (id, owner_id, project_id, export_type, format, file_name, size_bytes)
  values ('bbbbbbbb-0000-4000-8000-0000000000e2', '22222222-2222-4222-8222-222222222222', 'aaaaaaaa-0000-4000-8000-000000000001', 'clothing', 'png', 'x.png', 1)
$$, '23503', null, 'B cannot attach an export to A''s project');
select lives_ok($$
  insert into public.projects (id, owner_id, name, clothing_type, schema_version, document)
  values ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'B pants', 'pants', 5, '{}')
$$, 'B can create their own project');
select throws_ok($$
  insert into public.collection_projects (collection_id, project_id, owner_id, added_at)
  values ('aaaaaaaa-0000-4000-8000-0000000000c1', 'bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', now())
$$, '23503', null, 'B cannot put their project into A''s collection');

-- ---------- anonymous ----------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select id from public.projects $$, '42501', null, 'anonymous visitors cannot read projects at all');
select throws_ok($$ select id from public.collections $$, '42501', null, 'anonymous visitors cannot read collections');
select throws_ok($$ select tutorial_id from public.academy_progress $$, '42501', null, 'anonymous visitors cannot read Academy progress');

-- ---------- back to A: data untouched ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select is((select name from public.projects where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'A shirt', 'A''s project is unchanged');
select is((select document -> 'body' ->> 'skin' from public.projects where id = 'aaaaaaaa-0000-4000-8000-000000000006'), '#8d5524', 'A''s game character is unchanged');
select is((select name from public.collections where id = 'aaaaaaaa-0000-4000-8000-0000000000c1'), 'Summer drop', 'A''s collection is unchanged');
select is((select count(*)::int from public.collection_projects where collection_id = 'aaaaaaaa-0000-4000-8000-0000000000c1'), 1, 'A''s collection membership is unchanged');
select is((select count(*)::int from public.exports), 1, 'A''s export history is unchanged');
select is((select step from public.academy_progress where tutorial_id = 'first-shirt'), 3, 'A''s Academy progress is unchanged');

select * from finish();
rollback;
