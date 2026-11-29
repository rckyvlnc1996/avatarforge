-- Journey F (spec §16): one account can't read or change another account's private projects, assets or files.
-- Run by .github/workflows/db-tests.yml with `supabase test db` against a throwaway local Supabase.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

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

-- ---------- as user B ----------
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';

select is_empty($$ select id from public.projects where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'B cannot read A''s project');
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

-- ---------- anonymous ----------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select id from public.projects $$, '42501', null, 'anonymous visitors cannot read projects at all');

-- ---------- back to A: data untouched ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select is((select name from public.projects where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'A shirt', 'A''s project is unchanged');

select * from finish();
rollback;
