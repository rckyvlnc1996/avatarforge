-- Milestone 6: Forge AI usage tracking, configurable plans and AI credit balances.
-- Users can READ their own rows only. All writes happen in the `ai-design` Edge Function with the service role
-- (which bypasses RLS) through the security-definer functions below, which only the service role may execute.

-- Plans are configuration, not code: change credits/limits here or in the dashboard. No prices are stored;
-- billing (if ever added) references an external provider id.
create table if not exists public.plans (
  id text primary key,
  name text not null,
  monthly_ai_credits integer not null check (monthly_ai_credits >= 0),
  requests_per_minute integer not null default 5 check (requests_per_minute between 1 and 120),
  billing_provider_ref text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.plans (id, name, monthly_ai_credits, requests_per_minute)
values ('free', 'Free', 20, 5)
on conflict (id) do nothing;

create table if not exists public.user_credits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_id text not null default 'free' references public.plans (id),
  balance integer not null default 0 check (balance >= 0),
  period_start timestamptz not null default date_trunc('month', now()),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id text,
  provider text not null,
  model text not null,
  prompt text not null check (char_length(prompt) <= 500),
  status text not null check (status in ('pending', 'succeeded', 'failed', 'rejected')),
  credits_used integer not null default 0 check (credits_used >= 0),
  output jsonb,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists ai_generations_user_created_idx on public.ai_generations (user_id, created_at desc);

alter table public.plans enable row level security;
alter table public.user_credits enable row level security;
alter table public.ai_generations enable row level security;

-- Read-only access for signed-in users; no insert/update/delete policies, so clients cannot write.
drop policy if exists "plans are readable" on public.plans;
create policy "plans are readable" on public.plans for select to authenticated using (active);

drop policy if exists "own credits readable" on public.user_credits;
create policy "own credits readable" on public.user_credits for select to authenticated using (auth.uid() = user_id);

drop policy if exists "own generations readable" on public.ai_generations;
create policy "own generations readable" on public.ai_generations for select to authenticated using (auth.uid() = user_id);

-- Creates the credit row on first use and refills it at the start of each month. Returns the row.
create or replace function public.ai_ensure_credits(p_user uuid)
returns public.user_credits
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.user_credits;
  monthly integer;
begin
  insert into public.user_credits (user_id, plan_id, balance)
  select p_user, 'free', p.monthly_ai_credits from public.plans p where p.id = 'free'
  on conflict (user_id) do nothing;

  select * into r from public.user_credits where user_id = p_user for update;
  if r.period_start < date_trunc('month', now()) then
    select monthly_ai_credits into monthly from public.plans where id = r.plan_id;
    update public.user_credits
      set balance = coalesce(monthly, 0), period_start = date_trunc('month', now()), updated_at = now()
      where user_id = p_user
      returning * into r;
  end if;
  return r;
end;
$$;

create or replace function public.ai_credit_status(p_user uuid)
returns table (plan_id text, balance integer, monthly_ai_credits integer, requests_per_minute integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.user_credits;
begin
  r := public.ai_ensure_credits(p_user);
  return query
    select r.plan_id, r.balance, p.monthly_ai_credits, p.requests_per_minute
    from public.plans p where p.id = r.plan_id;
end;
$$;

-- Atomically takes credits. Returns the new balance, or NULL when the balance is too low.
create or replace function public.ai_consume_credits(p_user uuid, p_amount integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_balance integer;
begin
  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  perform public.ai_ensure_credits(p_user);
  update public.user_credits
    set balance = balance - p_amount, updated_at = now()
    where user_id = p_user and balance >= p_amount
    returning balance into new_balance;
  return new_balance;
end;
$$;

create or replace function public.ai_refund_credits(p_user uuid, p_amount integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_amount <= 0 then
    return;
  end if;
  update public.user_credits set balance = balance + p_amount, updated_at = now() where user_id = p_user;
end;
$$;

-- Only the Edge Function (service role) may run the credit functions.
revoke all on function public.ai_ensure_credits(uuid) from public, anon, authenticated;
revoke all on function public.ai_credit_status(uuid) from public, anon, authenticated;
revoke all on function public.ai_consume_credits(uuid, integer) from public, anon, authenticated;
revoke all on function public.ai_refund_credits(uuid, integer) from public, anon, authenticated;
grant execute on function public.ai_ensure_credits(uuid) to service_role;
grant execute on function public.ai_credit_status(uuid) to service_role;
grant execute on function public.ai_consume_credits(uuid, integer) to service_role;
grant execute on function public.ai_refund_credits(uuid, integer) to service_role;
