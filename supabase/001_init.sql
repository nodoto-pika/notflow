-- Run once in a NEW, separate Supabase project as its owner. No service key in the browser.
begin;
create schema if not exists notflow_private;
revoke all on schema notflow_private from public, anon, authenticated;
grant usage on schema notflow_private to authenticated;

create table notflow_private.owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table notflow_private.blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  blocked_at timestamptz not null default now()
);
alter table notflow_private.owners enable row level security;
alter table notflow_private.blocks enable row level security;
revoke all on all tables in schema notflow_private from public, anon, authenticated;

create or replace function notflow_private.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from notflow_private.owners where user_id = (select auth.uid()))
$$;
create or replace function notflow_private.is_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and exists(select 1 from auth.users where id = (select auth.uid()) and email_confirmed_at is not null and not is_anonymous)
    and not exists(select 1 from notflow_private.blocks where user_id = (select auth.uid()))
$$;
revoke all on function notflow_private.is_owner(), notflow_private.is_enabled() from public, anon, authenticated;
grant execute on function notflow_private.is_owner(), notflow_private.is_enabled() to authenticated;

-- One versioned personal workspace per account; no policy grants cross-account access.
create table public.notflow_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint notflow_payload_format check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 5000000
    and payload ?& array['name','tasks','goals','done','focusOnly']
    and jsonb_typeof(payload->'name') = 'string'
    and jsonb_typeof(payload->'tasks') = 'array'
    and jsonb_typeof(payload->'goals') = 'array'
    and jsonb_typeof(payload->'done') = 'object'
    and jsonb_typeof(payload->'focusOnly') = 'boolean'
  )
);
alter table public.notflow_workspaces enable row level security;
revoke all on public.notflow_workspaces from public, anon, authenticated;
grant select on public.notflow_workspaces to authenticated;
grant insert(user_id,payload), update(payload) on public.notflow_workspaces to authenticated;
create policy notflow_own_read on public.notflow_workspaces for select to authenticated using (
  user_id = (select auth.uid()) and (select notflow_private.is_enabled())
);
create policy notflow_own_create on public.notflow_workspaces for insert to authenticated with check (
  user_id = (select auth.uid()) and revision = 1 and (select notflow_private.is_enabled())
);
create policy notflow_own_update on public.notflow_workspaces for update to authenticated using (
  user_id = (select auth.uid()) and (select notflow_private.is_enabled())
) with check (user_id = (select auth.uid()) and (select notflow_private.is_enabled()));

create function notflow_private.bump_revision() returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;
create trigger notflow_revision before update on public.notflow_workspaces
for each row execute function notflow_private.bump_revision();

-- Owner sees account metadata only, never personal schedules/goals via these RPCs.
create function notflow_private.admin_list()
returns table(user_id uuid, email text, registered_at timestamptz, last_sign_in_at timestamptz, verified boolean, blocked boolean, owner boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not notflow_private.is_owner() or not notflow_private.is_enabled() then raise exception 'Forbidden' using errcode='42501'; end if;
  return query select u.id, u.email::text, u.created_at, u.last_sign_in_at,
    u.email_confirmed_at is not null,
    exists(select 1 from notflow_private.blocks b where b.user_id=u.id),
    exists(select 1 from notflow_private.owners o where o.user_id=u.id)
    from auth.users u order by u.created_at desc limit 1000;
end;
$$;
create function notflow_private.admin_set_block(target_id uuid, should_block boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not notflow_private.is_owner() or not notflow_private.is_enabled() then raise exception 'Forbidden' using errcode='42501'; end if;
  if target_id is null or should_block is null or exists(select 1 from notflow_private.owners where user_id=target_id) then
    raise exception 'Cannot modify owner';
  end if;
  if should_block then
    insert into notflow_private.blocks(user_id) values(target_id) on conflict do nothing;
  else
    delete from notflow_private.blocks where user_id=target_id;
  end if;
end;
$$;
revoke all on function notflow_private.admin_list(), notflow_private.admin_set_block(uuid, boolean) from public, anon, authenticated;
grant execute on function notflow_private.admin_list(), notflow_private.admin_set_block(uuid, boolean) to authenticated;
-- Public wrappers use caller permissions; privileged implementations remain in non-exposed schema.
create function public.notflow_is_owner()
returns boolean language sql stable security invoker set search_path='' as $$ select notflow_private.is_owner() $$;
create function public.notflow_is_enabled()
returns boolean language sql stable security invoker set search_path='' as $$ select notflow_private.is_enabled() $$;
create function public.notflow_admin_list()
returns table(user_id uuid, email text, registered_at timestamptz, last_sign_in_at timestamptz, verified boolean, blocked boolean, owner boolean)
language sql stable security invoker set search_path='' as $$ select * from notflow_private.admin_list() $$;
create function public.notflow_admin_set_block(target_id uuid, should_block boolean)
returns void language sql security invoker set search_path='' as $$ select notflow_private.admin_set_block(target_id,should_block) $$;
revoke all on function public.notflow_is_owner(), public.notflow_is_enabled(), public.notflow_admin_list(), public.notflow_admin_set_block(uuid,boolean) from public, anon, authenticated;
grant execute on function public.notflow_is_owner(), public.notflow_is_enabled(), public.notflow_admin_list(), public.notflow_admin_set_block(uuid,boolean) to authenticated;
commit;
