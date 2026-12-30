-- Additive upgrade: delegated admins; email-confirmed role changes; no existing role changes.
begin;
create table notflow_private.admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 granted_at timestamptz not null default now()
);
alter table notflow_private.admins enable row level security;
revoke all on notflow_private.admins from public,anon,authenticated,service_role;
create table notflow_private.role_requests (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 target_id uuid not null references auth.users(id) on delete cascade,
 owner_email_hash text not null,
 target_email_hash text not null,
 action text not null check(action in ('grant_admin','revoke_admin','transfer_owner')),
 stage text not null check(stage in ('owner','recipient')),
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 requested_at timestamptz not null default now(),
 expires_at timestamptz not null
);
alter table notflow_private.role_requests enable row level security;
revoke all on notflow_private.role_requests from public,anon,authenticated,service_role;
alter table notflow_private.admin_audit drop constraint admin_audit_action_check;
alter table notflow_private.admin_audit add constraint admin_audit_action_check check(action in ('block','unblock','delete','grant_admin','revoke_admin','transfer_owner'));
create function notflow_private.admin_role()
returns text language sql stable security definer set search_path='' as $$
 select case when not notflow_private.is_enabled() then 'member'
 when exists(select 1 from notflow_private.owners where user_id=auth.uid()) then 'owner'
 when exists(select 1 from notflow_private.admins where user_id=auth.uid()) then 'admin'
 else 'member' end
$$;
create function public.notflow_admin_role()
returns text language sql stable security invoker set search_path='' as $$select notflow_private.admin_role()$$;
create function notflow_private.require_admin()
returns void language plpgsql stable security definer set search_path='' as $$
begin if notflow_private.admin_role() not in ('owner','admin') then raise exception 'Forbidden' using errcode='42501'; end if; end $$;
revoke all on function notflow_private.admin_role(),public.notflow_admin_role(),notflow_private.require_admin() from public,anon,authenticated;
grant execute on function notflow_private.admin_role(),public.notflow_admin_role() to authenticated;
create or replace function notflow_private.dashboard(p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d date := (now() at time zone 'Asia/Ho_Chi_Minh')::date; start_day date;
begin
  perform notflow_private.require_admin();
  if p_days is null or p_days not in (7,30,90) then raise exception 'Invalid period' using errcode='22023'; end if;
  start_day := d - (p_days-1);
  return jsonb_build_object(
    'accounts',(select count(*) from auth.users),
    'verified',(select count(*) from auth.users where email_confirmed_at is not null),
    'blocked',(select count(*) from notflow_private.blocks),
    'new_accounts',(select count(*) from auth.users where created_at >= (start_day::timestamp at time zone 'Asia/Ho_Chi_Minh')),
    'visits',(select coalesce(sum(visits),0) from notflow_private.visit_daily where day>=start_day),
    'today',(select coalesce(sum(visits),0) from notflow_private.visit_daily where day=d),
    'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',x.day,'visits',x.visits) order by x.day),'[]'::jsonb)
      from (select (start_day+i)::date as day,coalesce(sum(v.visits),0) visits from generate_series(0,p_days-1) i left join notflow_private.visit_daily v on v.day=start_day+i group by start_day+i) x),
    'sources',(select coalesce(jsonb_object_agg(source,total),'{}'::jsonb) from (select source,sum(visits) total from notflow_private.visit_daily where day>=start_day group by source) x),
    'devices',(select coalesce(jsonb_object_agg(device,total),'{}'::jsonb) from (select device,sum(visits) total from notflow_private.visit_daily where day>=start_day group by device) x),
    'regions',(select coalesce(jsonb_object_agg(region,total),'{}'::jsonb) from (select region,sum(visits) total from notflow_private.visit_daily where day>=start_day group by region) x)
  );
end $$;

create or replace function notflow_private.admin_users(p_search text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform notflow_private.require_admin();
  if p_offset is null or p_offset<0 or p_search is null or length(p_search)>254 then raise exception 'Invalid filter' using errcode='22023'; end if;
  with matches as (
    select u.id user_id,u.email::text email,left(coalesce(nullif(w.payload->>'name',''),nullif(u.raw_user_meta_data->>'name',''),'Chưa đặt tên'),100) display_name,
      u.created_at registered_at,u.last_sign_in_at,u.email_confirmed_at is not null verified,
      b.user_id is not null blocked,o.user_id is not null owner,ad.user_id is not null admin
    from auth.users u left join public.notflow_workspaces w on w.user_id=u.id
    left join notflow_private.blocks b on b.user_id=u.id left join notflow_private.owners o on o.user_id=u.id left join notflow_private.admins ad on ad.user_id=u.id
    where strpos(lower(coalesce(u.email,'')||' '||coalesce(w.payload->>'name',u.raw_user_meta_data->>'name','')),lower(p_search))>0 or p_search=''
  ), page as (select * from matches order by registered_at desc,user_id limit 50 offset p_offset)
  select jsonb_build_object('total',(select count(*) from matches),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by registered_at desc,user_id) from page),'[]'::jsonb)) into result;
  return result;
end $$;

create or replace function notflow_private.admin_log(p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform notflow_private.require_admin();
  if p_offset is null or p_offset<0 then raise exception 'Invalid offset'; end if;
  return jsonb_build_object('total',(select count(*) from notflow_private.admin_audit),
    'rows',coalesce((select jsonb_agg(to_jsonb(x) order by id desc) from
      (select a.id,a.at,a.action,a.actor_id,a.target_id,u.email::text actor_email,t.email::text target_email
       from notflow_private.admin_audit a left join auth.users u on u.id=a.actor_id left join auth.users t on t.id=a.target_id
       order by a.id desc limit 50 offset p_offset) x),'[]'::jsonb));
end $$;

create or replace function notflow_private.admin_set_block(target_id uuid,should_block boolean)
returns void language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
  perform pg_advisory_xact_lock(51622701);
  perform notflow_private.require_admin();
  if target_id is null or should_block is null then raise exception 'Invalid target'; end if;
  perform 1 from auth.users where id=target_id for update;
  if not found then raise exception 'Account not found'; end if;
  if target_id=auth.uid() or (exists(select 1 from notflow_private.owners where user_id=target_id) or exists(select 1 from notflow_private.admins where user_id=target_id)) then raise exception 'Cannot modify owner' using errcode='42501'; end if;
  if should_block then
    insert into notflow_private.blocks(user_id) values(target_id) on conflict do nothing;
  else
    delete from notflow_private.blocks where user_id=target_id;
  end if;
  get diagnostics changed=row_count;
  if changed>0 then
    insert into notflow_private.admin_audit(actor_id,target_id,action) values(auth.uid(),target_id,case when should_block then 'block' else 'unblock' end);
  end if;
end $$;

create or replace function notflow_private.admin_delete(target_id uuid,confirm_email text)
returns void language plpgsql security definer set search_path='' as $$
declare actual_email text;
begin
  perform pg_advisory_xact_lock(51622701);
  perform notflow_private.require_admin();
  if target_id is null or confirm_email is null then raise exception 'Invalid target'; end if;
  select email into actual_email from auth.users where id=target_id for update;
  if not found or actual_email is null or actual_email<>confirm_email then raise exception 'Email confirmation mismatch'; end if;
  if target_id=auth.uid() or (exists(select 1 from notflow_private.owners where user_id=target_id) or exists(select 1 from notflow_private.admins where user_id=target_id)) then raise exception 'Cannot delete owner' using errcode='42501'; end if;
  -- Auth/user/workspace foreign keys cascade. is_enabled also checks existence, denying stale JWTs.
  delete from auth.users where id=target_id;
  insert into notflow_private.admin_audit(actor_id,target_id,action) values(auth.uid(),target_id,'delete');
end $$;

-- A dedicated server credential may request/preview/confirm a challenge.
-- Both user identities are locked and email addresses revalidated on every step.
create function notflow_private.role_action(
 p_actor uuid,p_email text,p_step text,p_action text,p_target uuid,
 p_hash text,p_next_hash text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r notflow_private.role_requests%rowtype;
 v_owner uuid; v_target uuid; v_action text;
 v_owner_email text; v_target_email text;
 v_owner_hash text; v_target_hash text; v_stage text; v_status text;
begin
 if p_actor is null or p_email is null or p_step is null or p_step not in ('request','preview','confirm')
    or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('code','invalid'); end if;
 -- Serialize role changes and admin mutations. No role check is made from user metadata.
 perform pg_advisory_xact_lock(51622701);
 if p_step='request' then
   if p_action is null or p_action not in ('grant_admin','revoke_admin','transfer_owner') or p_target is null or p_target=p_actor then
     return jsonb_build_object('code','invalid'); end if;
   v_owner=p_actor; v_target=p_target; v_action=p_action; v_stage='owner';
 else
   select * into r from notflow_private.role_requests where token_hash=p_hash for update;
   if not found or r.expires_at<=now() then return jsonb_build_object('code','invalid'); end if;
   v_owner=r.owner_id; v_target=r.target_id; v_action=r.action; v_stage=r.stage;
   if (v_stage='owner' and p_actor<>v_owner) or (v_stage='recipient' and p_actor<>v_target) then return jsonb_build_object('code','invalid'); end if;
 end if;
 -- Deterministic row locks coordinate with account deletion.
 perform 1 from auth.users where id in (v_owner,v_target) order by id for update;
 select email into v_owner_email from auth.users where id=v_owner and email_confirmed_at is not null and not is_anonymous;
 select email into v_target_email from auth.users where id=v_target and email_confirmed_at is not null and not is_anonymous;
 if v_owner_email is null or v_target_email is null
    or lower(p_email)<>lower(case when v_stage='owner' then v_owner_email else v_target_email end)
    or not exists(select 1 from notflow_private.owners where user_id=v_owner)
    or exists(select 1 from notflow_private.owners where user_id=v_target)
    or exists(select 1 from notflow_private.blocks where user_id in (v_owner,v_target))
    or (v_action='grant_admin' and exists(select 1 from notflow_private.admins where user_id=v_target))
    or (v_action='revoke_admin' and not exists(select 1 from notflow_private.admins where user_id=v_target)) then
    return jsonb_build_object('code','forbidden'); end if;
 v_owner_hash=encode(sha256(convert_to(lower(v_owner_email),'UTF8')),'hex');
 v_target_hash=encode(sha256(convert_to(lower(v_target_email),'UTF8')),'hex');
 if p_step='request' then
   select * into r from notflow_private.role_requests where owner_id=v_owner for update;
   if found and r.requested_at>now()-interval '60 seconds' then return jsonb_build_object('code','rate_limited'); end if;
   insert into notflow_private.role_requests(owner_id,target_id,owner_email_hash,target_email_hash,action,stage,token_hash,requested_at,expires_at)
   values(v_owner,v_target,v_owner_hash,v_target_hash,v_action,'owner',p_hash,now(),now()+interval '15 minutes')
   on conflict(owner_id) do update set target_id=excluded.target_id,owner_email_hash=excluded.owner_email_hash,target_email_hash=excluded.target_email_hash,
    action=excluded.action,stage=excluded.stage,token_hash=excluded.token_hash,requested_at=excluded.requested_at,expires_at=excluded.expires_at;
   return jsonb_build_object('code','send','email',v_owner_email);
 end if;
 if r.owner_email_hash<>v_owner_hash or r.target_email_hash<>v_target_hash then return jsonb_build_object('code','invalid'); end if;
 if p_step='preview' then
   return jsonb_build_object('code','ready','stage',v_stage,'action',v_action,'ownerEmail',v_owner_email,'targetEmail',v_target_email);
 end if;
 if v_stage='owner' and v_action<>'revoke_admin' then
   if p_next_hash is null or p_next_hash !~ '^[0-9a-f]{64}$' or p_next_hash=p_hash then return jsonb_build_object('code','invalid'); end if;
   update notflow_private.role_requests set stage='recipient',token_hash=p_next_hash,expires_at=now()+interval '15 minutes' where owner_id=v_owner;
   return jsonb_build_object('code','send_recipient','email',v_target_email);
 end if;
 if v_action='grant_admin' and v_stage='recipient' then
   insert into notflow_private.admins(user_id) values(v_target);
 elsif v_action='revoke_admin' and v_stage='owner' then
   delete from notflow_private.admins where user_id=v_target;
 elsif v_action='transfer_owner' and v_stage='recipient' then
   -- Insert new owner BEFORE removing old. Atomic, no ownerless state.
   insert into notflow_private.owners(user_id) values(v_target);
   delete from notflow_private.admins where user_id in (v_owner,v_target);
   delete from notflow_private.owners where user_id=v_owner;
 else return jsonb_build_object('code','invalid');
 end if;
 insert into notflow_private.admin_audit(actor_id,target_id,action) values(v_owner,v_target,v_action);
 delete from notflow_private.role_requests where owner_id=v_owner;
 return jsonb_build_object('code','completed','action',v_action);
end $$;
create function public.notflow_role_action(p_actor uuid,p_email text,p_step text,p_action text,p_target uuid,p_hash text,p_next_hash text)
returns jsonb language sql security invoker set search_path='' as $$
 select notflow_private.role_action(p_actor,p_email,p_step,p_action,p_target,p_hash,p_next_hash)
$$;
revoke all on function public.notflow_role_action(uuid,text,text,text,uuid,text,text),notflow_private.role_action(uuid,text,text,text,uuid,text,text) from public,anon,authenticated;
grant usage on schema notflow_private to service_role;
grant execute on function public.notflow_role_action(uuid,text,text,text,uuid,text,text),notflow_private.role_action(uuid,text,text,text,uuid,text,text) to service_role;
commit;
