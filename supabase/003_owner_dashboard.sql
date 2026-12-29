-- NoTFlow v2.1. Additive migration for the existing NoTFlow project.
begin;
create table notflow_private.visit_daily (
  day date not null,
  source text not null check(source in ('direct','search','social','github','other')),
  device text not null check(device in ('desktop','mobile','tablet','other')),
  region text not null check(region in ('vn','asia','europe','america','oceania','africa','unknown')),
  visits bigint not null default 1 check(visits between 1 and 1000000),
  primary key(day,source,device,region)
);
create table notflow_private.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid not null,
  target_id uuid not null,
  action text not null check(action in ('block','unblock','delete'))
);
alter table notflow_private.visit_daily enable row level security;
alter table notflow_private.admin_audit enable row level security;
revoke all on notflow_private.visit_daily, notflow_private.admin_audit from public, anon, authenticated;
revoke all on sequence notflow_private.admin_audit_id_seq from public, anon, authenticated;
-- Only aggregate categories, never raw URL, IP, UA, account ID, or exact location.
create function notflow_private.record_visit(p_source text,p_device text,p_region text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_source is null or p_source not in ('direct','search','social','github','other')
    or p_device is null or p_device not in ('desktop','mobile','tablet','other')
    or p_region is null or p_region not in ('vn','asia','europe','america','oceania','africa','unknown') then
    raise exception 'Invalid visit categories' using errcode='22023';
  end if;
  insert into notflow_private.visit_daily(day,source,device,region)
  values ((now() at time zone 'Asia/Ho_Chi_Minh')::date,p_source,p_device,p_region)
  on conflict(day,source,device,region) do update set visits=least(notflow_private.visit_daily.visits+1,1000000);
end $$;
create function notflow_private.require_owner()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if not notflow_private.is_owner() or not notflow_private.is_enabled() then
    raise exception 'Forbidden' using errcode='42501';
  end if;
end $$;
create function notflow_private.dashboard(p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d date := (now() at time zone 'Asia/Ho_Chi_Minh')::date; start_day date;
begin
  perform notflow_private.require_owner();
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
create function notflow_private.admin_users(p_search text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform notflow_private.require_owner();
  if p_offset is null or p_offset<0 or p_search is null or length(p_search)>254 then raise exception 'Invalid filter' using errcode='22023'; end if;
  with matches as (
    select u.id user_id,u.email::text email,left(coalesce(nullif(w.payload->>'name',''),nullif(u.raw_user_meta_data->>'name',''),'Chưa đặt tên'),100) display_name,
      u.created_at registered_at,u.last_sign_in_at,u.email_confirmed_at is not null verified,
      b.user_id is not null blocked,o.user_id is not null owner
    from auth.users u left join public.notflow_workspaces w on w.user_id=u.id
    left join notflow_private.blocks b on b.user_id=u.id left join notflow_private.owners o on o.user_id=u.id
    where strpos(lower(coalesce(u.email,'')||' '||coalesce(w.payload->>'name',u.raw_user_meta_data->>'name','')),lower(p_search))>0 or p_search=''
  ), page as (select * from matches order by registered_at desc,user_id limit 50 offset p_offset)
  select jsonb_build_object('total',(select count(*) from matches),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by registered_at desc,user_id) from page),'[]'::jsonb)) into result;
  return result;
end $$;
-- Replace v2.0 block implementation so older clients also create audit records.
create or replace function notflow_private.admin_set_block(target_id uuid,should_block boolean)
returns void language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
  perform notflow_private.require_owner();
  if target_id is null or should_block is null then raise exception 'Invalid target'; end if;
  perform 1 from auth.users where id=target_id for update;
  if not found then raise exception 'Account not found'; end if;
  if target_id=auth.uid() or exists(select 1 from notflow_private.owners where user_id=target_id) then raise exception 'Cannot modify owner' using errcode='42501'; end if;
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
create function notflow_private.admin_delete(target_id uuid,confirm_email text)
returns void language plpgsql security definer set search_path='' as $$
declare actual_email text;
begin
  perform notflow_private.require_owner();
  if target_id is null or confirm_email is null then raise exception 'Invalid target'; end if;
  select email into actual_email from auth.users where id=target_id for update;
  if not found or actual_email is null or actual_email<>confirm_email then raise exception 'Email confirmation mismatch'; end if;
  if target_id=auth.uid() or exists(select 1 from notflow_private.owners where user_id=target_id) then raise exception 'Cannot delete owner' using errcode='42501'; end if;
  -- Auth/user/workspace foreign keys cascade. is_enabled also checks existence, denying stale JWTs.
  delete from auth.users where id=target_id;
  insert into notflow_private.admin_audit(actor_id,target_id,action) values(auth.uid(),target_id,'delete');
end $$;
create function notflow_private.admin_log(p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform notflow_private.require_owner();
  if p_offset is null or p_offset<0 then raise exception 'Invalid offset'; end if;
  return jsonb_build_object('total',(select count(*) from notflow_private.admin_audit),
    'rows',coalesce((select jsonb_agg(to_jsonb(x) order by id desc) from
      (select a.id,a.at,a.action,a.actor_id,a.target_id,u.email::text actor_email,t.email::text target_email
       from notflow_private.admin_audit a left join auth.users u on u.id=a.actor_id left join auth.users t on t.id=a.target_id
       order by a.id desc limit 50 offset p_offset) x),'[]'::jsonb));
end $$;

create function public.notflow_record_visit(p_source text,p_device text,p_region text)
returns void language sql security invoker set search_path='' as $$select notflow_private.record_visit(p_source,p_device,p_region)$$;
create function public.notflow_dashboard(p_days integer)
returns jsonb language sql stable security invoker set search_path='' as $$select notflow_private.dashboard(p_days)$$;
create function public.notflow_admin_users(p_search text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$select notflow_private.admin_users(p_search,p_offset)$$;
create function public.notflow_admin_delete(target_id uuid,confirm_email text)
returns void language sql security invoker set search_path='' as $$select notflow_private.admin_delete(target_id,confirm_email)$$;
create function public.notflow_admin_log(p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$select notflow_private.admin_log(p_offset)$$;

revoke all on function notflow_private.require_owner(),notflow_private.record_visit(text,text,text),notflow_private.dashboard(integer),notflow_private.admin_users(text,integer),notflow_private.admin_delete(uuid,text),notflow_private.admin_log(integer),
public.notflow_record_visit(text,text,text),public.notflow_dashboard(integer),public.notflow_admin_users(text,integer),public.notflow_admin_delete(uuid,text),public.notflow_admin_log(integer) from public,anon,authenticated;
grant usage on schema notflow_private to anon;
grant execute on function notflow_private.record_visit(text,text,text),public.notflow_record_visit(text,text,text) to anon,authenticated;
grant execute on function notflow_private.dashboard(integer),notflow_private.admin_users(text,integer),notflow_private.admin_delete(uuid,text),notflow_private.admin_log(integer),public.notflow_dashboard(integer),public.notflow_admin_users(text,integer),public.notflow_admin_delete(uuid,text),public.notflow_admin_log(integer) to authenticated;
commit;
