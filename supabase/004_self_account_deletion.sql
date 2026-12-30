-- Additive: a user must have a live session AND a one-time secret delivered via email.
begin;
create table notflow_private.deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table notflow_private.deletion_requests enable row level security;
revoke all on notflow_private.deletion_requests from public,anon,authenticated,service_role;

-- Only the dedicated Edge Function may call this via its server credential.
-- The function obtains p_user and p_email from a verified live Auth session,
-- never accepts them from the browser, and generates the random secret itself.
create function notflow_private.self_delete_action(p_user uuid,p_email text,p_token_hash text,p_action text)
returns text language plpgsql security definer set search_path='' as $$
declare v_email text; v_email_hash text; r notflow_private.deletion_requests%rowtype;
begin
  if p_user is null or p_email is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_action is null or p_action not in ('request','preview','confirm') then return 'invalid'; end if;
  select u.email into v_email from auth.users u where u.id=p_user and u.email_confirmed_at is not null and not u.is_anonymous for update;
  if not found or v_email is null or lower(v_email)<>lower(p_email)
    or exists(select 1 from notflow_private.owners where user_id=p_user)
    or exists(select 1 from notflow_private.blocks where user_id=p_user) then return 'forbidden'; end if;
  v_email_hash := encode(sha256(convert_to(lower(v_email),'UTF8')),'hex');
  select * into r from notflow_private.deletion_requests where user_id=p_user for update;
  if p_action='request' then
    if found and r.requested_at > now()-interval '60 seconds' then return 'rate_limited'; end if;
    insert into notflow_private.deletion_requests(user_id,email_hash,token_hash,requested_at,expires_at)
    values(p_user,v_email_hash,p_token_hash,now(),now()+interval '15 minutes')
    on conflict(user_id) do update set email_hash=excluded.email_hash,token_hash=excluded.token_hash,requested_at=excluded.requested_at,expires_at=excluded.expires_at;
    return 'ready';
  end if;
  if not found or r.expires_at<=now() or r.email_hash<>v_email_hash or r.token_hash<>p_token_hash then return 'invalid'; end if;
  if p_action='preview' then return 'ready'; end if;
  -- The same transaction removes the Auth user, session/identity records,
  -- personal workspace and the single-use challenge via existing foreign keys.
  -- Old access JWTs cannot access data because is_enabled checks auth.users.
  delete from auth.users where id=p_user;
  insert into notflow_private.admin_audit(actor_id,target_id,action) values(p_user,p_user,'delete');
  return 'deleted';
end $$;
create function public.notflow_self_delete_action(p_user uuid,p_email text,p_token_hash text,p_action text)
returns text language sql security invoker set search_path='' as
$$select notflow_private.self_delete_action(p_user,p_email,p_token_hash,p_action)$$;
revoke all on function notflow_private.self_delete_action(uuid,text,text,text),public.notflow_self_delete_action(uuid,text,text,text) from public,anon,authenticated;
grant usage on schema notflow_private to service_role;
grant execute on function notflow_private.self_delete_action(uuid,text,text,text),public.notflow_self_delete_action(uuid,text,text,text) to service_role;
commit;
