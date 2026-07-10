-- Ledger + packing cloud sync (R3).
--
-- HOW TO APPLY: run this whole file ONCE in the Supabase Dashboard → SQL Editor.
-- It is idempotent (IF NOT EXISTS / CREATE OR REPLACE) so re-running is safe.
-- Until it is applied the app keeps ledger/packing local-only and degrades
-- silently (the client swallows "relation/column does not exist" errors).
--
-- Style notes: mirrors public.city_entries — id is TEXT (the locally generated
-- id doubles as the remote primary key), RLS is gated by public.is_city_member,
-- and updated_at is maintained by the shared public.touch_updated_at trigger.
-- Deletions use a deleted_at tombstone instead of hard deletes so other members
-- converge on real deletions (no more "gone from remote == deleted" guessing).

-- 1. Trip dates on cities (so joiners see the countdown / day-of-trip status).
alter table public.cities add column if not exists start_date text;
alter table public.cities add column if not exists end_date text;

-- 2. Shared money ledger.
create table if not exists public.city_expenses (
  id text primary key,
  city_id text not null references public.cities(id) on delete cascade,
  title text not null default '',
  amount_cents bigint not null default 0,
  currency text not null default 'CNY',
  note text,
  category text not null default '',
  payer text not null default '',
  participants jsonb not null default '[]'::jsonb,
  expense_date text,
  author_name text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Shared packing checklist.
create table if not exists public.city_packing_items (
  id text primary key,
  city_id text not null references public.cities(id) on delete cascade,
  label text not null default '',
  category text,
  checked boolean not null default false,
  assignee text,
  author_name text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.city_expenses enable row level security;
alter table public.city_packing_items enable row level security;

create index if not exists city_expenses_city_id_idx on public.city_expenses(city_id);
create index if not exists city_packing_items_city_id_idx on public.city_packing_items(city_id);

-- NOTE: intentionally NO touch_updated_at trigger here (unlike city_entries).
-- Sync uses last-write-wins keyed on updated_at, so the client's edit timestamp
-- must be authoritative. A server now() trigger would bias merges toward the
-- last device to push rather than the last device to actually edit. The client
-- always sends updated_at on every upsert, and defensively drop any stray
-- triggers from an earlier run.
drop trigger if exists touch_city_expenses_updated_at on public.city_expenses;
drop trigger if exists touch_city_packing_items_updated_at on public.city_packing_items;

-- 4. RLS — any city member can read/write/update/delete, mirroring city_entries.
drop policy if exists "expenses are readable by city members" on public.city_expenses;
create policy "expenses are readable by city members"
on public.city_expenses
for select
to authenticated
using (public.is_city_member(city_id));

drop policy if exists "expenses are writable by city members" on public.city_expenses;
create policy "expenses are writable by city members"
on public.city_expenses
for insert
to authenticated
with check (public.is_city_member(city_id));

drop policy if exists "expenses are updatable by city members" on public.city_expenses;
create policy "expenses are updatable by city members"
on public.city_expenses
for update
to authenticated
using (public.is_city_member(city_id))
with check (public.is_city_member(city_id));

drop policy if exists "expenses are deletable by city members" on public.city_expenses;
create policy "expenses are deletable by city members"
on public.city_expenses
for delete
to authenticated
using (public.is_city_member(city_id));

drop policy if exists "packing is readable by city members" on public.city_packing_items;
create policy "packing is readable by city members"
on public.city_packing_items
for select
to authenticated
using (public.is_city_member(city_id));

drop policy if exists "packing is writable by city members" on public.city_packing_items;
create policy "packing is writable by city members"
on public.city_packing_items
for insert
to authenticated
with check (public.is_city_member(city_id));

drop policy if exists "packing is updatable by city members" on public.city_packing_items;
create policy "packing is updatable by city members"
on public.city_packing_items
for update
to authenticated
using (public.is_city_member(city_id))
with check (public.is_city_member(city_id));

drop policy if exists "packing is deletable by city members" on public.city_packing_items;
create policy "packing is deletable by city members"
on public.city_packing_items
for delete
to authenticated
using (public.is_city_member(city_id));

-- 5. join_city_by_invite gains an optional nickname that is appended (deduped)
--    to cities.member_names, so joined friends land in the AA split roster.
--    The old single-arg version is dropped to avoid overload ambiguity; the
--    client falls back to the old signature when this migration is not applied.
drop function if exists public.join_city_by_invite(text);

create or replace function public.join_city_by_invite(
  invite_code_input text,
  member_name_input text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  target_city_id text;
  clean_name text;
begin
  if auth.uid() is null then
    raise exception 'Login required';
  end if;

  select id
  into target_city_id
  from public.cities
  where invite_code = upper(trim(invite_code_input))
  limit 1;

  if target_city_id is null then
    raise exception 'Invalid invite code';
  end if;

  insert into public.city_members (city_id, user_id, role)
  values (target_city_id, auth.uid(), 'member')
  on conflict (city_id, user_id) do nothing;

  clean_name := nullif(trim(coalesce(member_name_input, '')), '');

  if clean_name is not null then
    update public.cities
    set member_names = array_append(member_names, clean_name)
    where id = target_city_id
      and not (member_names @> array[clean_name]);
  end if;

  return target_city_id;
end;
$$;

grant execute on function public.join_city_by_invite(text, text) to authenticated;
