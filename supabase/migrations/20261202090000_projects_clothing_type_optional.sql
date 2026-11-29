-- 3D Accessory Studio: clothing_type only means something for classic clothing.
-- Classic-clothing rows keep the old rule (required, one of tshirt/shirt/pants); other project types (e.g. 'accessory')
-- may leave it NULL. Safe to re-run.

alter table public.projects alter column clothing_type drop not null;

-- Drop the original inline check from 20261130090000_cloud_sync.sql. Postgres normally names it
-- projects_clothing_type_check, but look it up instead of trusting the name: any CHECK on public.projects that
-- mentions clothing_type (other than the one this migration adds) goes.
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.projects'::regclass
      and con.contype = 'c'
      and con.conname <> 'projects_clothing_type_by_project_type'
      and pg_get_constraintdef(con.oid) like '%clothing_type%'
  loop
    execute format('alter table public.projects drop constraint %I', c.conname);
  end loop;
end
$$;

-- Accessory rows synced before this migration were stored as project_type 'classic-clothing' with a placeholder
-- 'tshirt'. Fix them from their document before adding the new check. The document itself is unchanged, so the
-- update trigger writes no cloud history row and the row version stays the same (devices don't re-download anything).
update public.projects
set project_type = 'accessory', clothing_type = null
where document ->> 'projectType' = 'accessory'
  and (project_type <> 'accessory' or clothing_type is not null);

alter table public.projects drop constraint if exists projects_clothing_type_by_project_type;
alter table public.projects add constraint projects_clothing_type_by_project_type check (
  case
    when project_type = 'classic-clothing' then clothing_type is not null and clothing_type in ('tshirt', 'shirt', 'pants')
    else clothing_type is null or clothing_type in ('tshirt', 'shirt', 'pants')
  end
);
