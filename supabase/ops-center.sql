
begin;
create table notflow_private.ops_config (id boolean primary key default true check(id), maintenance boolean not null default false, message text not null default '' check(length(message)<=300), changed_at timestamptz not null default now());
insert into notflow_private.ops_config default values;
create table notflow_private.ops_backups (target_id uuid not null references public.notflow_workspaces(user_id) on delete cascade, day date not null, saved_at timestamptz not null default now(), data jsonb not null, primary key(target_id,day));
create table notflow_private.ops_errors (reporter uuid not null references auth.users(id) on delete cascade, bucket timestamptz not null, code text not null check(code in ('js_error','promise_error','sync_error')), primary key(reporter,bucket,code));
create table notflow_private.ops_tickets (id uuid primary key default gen_random_uuid(), reporter uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), contact text not null check(length(contact)<=254), category text not null check(category in ('bug','account','suggestion','other')), body text not null check(length(body) between 5 and 1500), status text not null default 'new' check(status in ('new','working','closed')), updated_at timestamptz not null default now());
create table notflow_private.ops_audit (id bigint generated always as identity primary key, actor uuid not null, action text not null, at timestamptz not null default now());
alter table notflow_private.ops_config enable row level security; revoke all on notflow_private.ops_config from public,anon,authenticated,service_role;
alter table notflow_private.ops_backups enable row level security; revoke all on notflow_private.ops_backups from public,anon,authenticated,service_role;
alter table notflow_private.ops_errors enable row level security; revoke all on notflow_private.ops_errors from public,anon,authenticated,service_role;
alter table notflow_private.ops_tickets enable row level security; revoke all on notflow_private.ops_tickets from public,anon,authenticated,service_role;
alter table notflow_private.ops_audit enable row level security; revoke all on notflow_private.ops_audit from public,anon,authenticated,service_role;

insert into notflow_private.ops_backups(target_id,day,data) select user_id,(now() at time zone 'Asia/Ho_Chi_Minh')::date,payload from public.notflow_workspaces;
create function notflow_private.ops_guard_backup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'role') in ('anon','authenticated') and (select maintenance from notflow_private.ops_config where id) then
   raise exception 'Application maintenance' using errcode='55000';
 end if;
 if TG_OP='UPDATE' then
  if old.payload is distinct from new.payload then
   insert into notflow_private.ops_backups(target_id,day,data) values(old.user_id,(now() at time zone 'Asia/Ho_Chi_Minh')::date,old.payload) on conflict do nothing;
   delete from notflow_private.ops_backups where target_id=old.user_id and day < (now() at time zone 'Asia/Ho_Chi_Minh')::date-6;
  end if;
 end if;
 return new;
end $$;
revoke all on function notflow_private.ops_guard_backup() from public,anon,authenticated,service_role;
create trigger ops_guard_backup before insert or update on public.notflow_workspaces for each row execute function notflow_private.ops_guard_backup();
create function notflow_private.ops_initial_backup() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into notflow_private.ops_backups(target_id,day,data) values(new.user_id,(now() at time zone 'Asia/Ho_Chi_Minh')::date,new.payload) on conflict do nothing; return new; end $$;
revoke all on function notflow_private.ops_initial_backup() from public,anon,authenticated,service_role;
create trigger ops_initial_backup after insert on public.notflow_workspaces for each row execute function notflow_private.ops_initial_backup();
create function public.nf_ops_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('ok',true,'maintenance',maintenance,'message',message,'changed_at',changed_at) from notflow_private.ops_config where id
$$;
revoke all on function public.nf_ops_status() from public,anon,authenticated;
grant execute on function public.nf_ops_status() to anon,authenticated;
create function public.nf_ops_backup(p_day date default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=auth.uid();
result jsonb;
begin
 if not notflow_private.is_enabled() then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_day is null then
 select coalesce(jsonb_agg(jsonb_build_object('day',day,'saved_at',saved_at) order by day desc),'[]'::jsonb) into result from notflow_private.ops_backups where target_id=target and day >= (now() at time zone 'Asia/Ho_Chi_Minh')::date-6;
 return jsonb_build_object('ok',true,'items',result);
 end if;
 select data into result from notflow_private.ops_backups where target_id=target and day=p_day and day >= (now() at time zone 'Asia/Ho_Chi_Minh')::date-6;
 return jsonb_build_object('ok',result is not null,'data',result);
end $$;
revoke all on function public.nf_ops_backup(date) from public,anon,authenticated;
grant execute on function public.nf_ops_backup(date) to authenticated;
create function public.nf_ops_report(p_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();
begin
 
 if not (notflow_private.is_enabled()) or p_code is null or p_code not in ('js_error','promise_error','sync_error') then return jsonb_build_object('ok',false); end if;
 insert into notflow_private.ops_errors(reporter,bucket,code) values(actor_id,date_bin(interval '10 minutes',now(),timestamp with time zone '2000-01-01 00:00:00+00'),p_code) on conflict do nothing;
 delete from notflow_private.ops_errors where bucket<now()-interval '14 days';
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.nf_ops_report(text) from public,anon,authenticated;
grant execute on function public.nf_ops_report(text) to authenticated;
create function public.nf_ops_ticket(p_category text,p_contact text,p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();
tid uuid;
begin
 
 if not (notflow_private.is_enabled()) then return jsonb_build_object('ok',false,'code','auth'); end if;
 if p_category is null or p_category not in ('bug','account','suggestion','other') or p_contact is null or length(p_contact)>254 or (p_contact<>'' and p_contact !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') or p_body is null or length(trim(p_body)) not between 5 and 1500 then return jsonb_build_object('ok',false,'code','invalid'); end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text||'ops_ticket',0));
 if (select count(*) from notflow_private.ops_tickets where reporter=actor_id and created_at>now()-interval '24 hours')>=3 then return jsonb_build_object('ok',false,'code','limit'); end if;
 insert into notflow_private.ops_tickets(reporter,category,contact,body) values(actor_id,p_category,p_contact,trim(p_body)) returning id into tid;
 return jsonb_build_object('ok',true,'id',tid);
end $$;
revoke all on function public.nf_ops_ticket(text,text,text) from public,anon,authenticated;
grant execute on function public.nf_ops_ticket(text,text,text) to authenticated;

create function notflow_private.ops_mfa_ok(p_required boolean) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from auth.sessions x where x.user_id=auth.uid() and x.id::text=auth.jwt()->>'session_id' and (x.not_after is null or x.not_after>now()))
 and (coalesce(auth.jwt()->>'aal','aal1')='aal2' or (not p_required and not exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified')))
$$;
revoke all on function notflow_private.ops_mfa_ok(boolean) from public,anon,authenticated,service_role;
create function public.nf_ops_mfa_ok(p_required boolean default false) returns boolean language sql stable security definer set search_path='' as $$select notflow_private.ops_mfa_ok(p_required)$$;
revoke all on function public.nf_ops_mfa_ok(boolean) from public,anon,authenticated;
grant execute on function public.nf_ops_mfa_ok(boolean) to authenticated;

create function public.nf_ops_admin(p_op text,p_enabled boolean default null,p_message text default null,p_ticket uuid default null,p_status text default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not (notflow_private.admin_role()='owner' and notflow_private.ops_mfa_ok(true)) then return jsonb_build_object('ok',false,'code','forbidden'); end if;
 if p_op='maintenance' then
  if p_enabled is null or p_message is null or length(p_message)>300 then return jsonb_build_object('ok',false,'code','invalid'); end if;
  update notflow_private.ops_config set maintenance=p_enabled,message=trim(p_message),changed_at=now() where id;
  insert into notflow_private.ops_audit(actor,action) values(auth.uid(),case when p_enabled then 'maintenance_on' else 'maintenance_off' end);
 elsif p_op='ticket' then
  if p_ticket is null or p_status not in ('new','working','closed') then return jsonb_build_object('ok',false,'code','invalid'); end if;
  update notflow_private.ops_tickets set status=p_status,updated_at=now() where id=p_ticket;
  if not found then return jsonb_build_object('ok',false,'code','notfound'); end if;
  insert into notflow_private.ops_audit(actor,action) values(auth.uid(),'ticket_'||p_status);
 elsif p_op<>'overview' then return jsonb_build_object('ok',false,'code','invalid');
 end if;
 return jsonb_build_object('ok',true,'config',public.nf_ops_status(),
 'backups',(select count(*) from notflow_private.ops_backups where day >= (now() at time zone 'Asia/Ho_Chi_Minh')::date-6),
 'errors',(select coalesce(jsonb_agg(to_jsonb(x) order by x.day desc,x.code),'[]'::jsonb) from (select (bucket at time zone 'Asia/Ho_Chi_Minh')::date as day,code,count(*) as count from notflow_private.ops_errors where bucket>=now()-interval '7 days' group by 1,2) x),
 'tickets',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) from (select id,contact,category,body,status,created_at,updated_at from notflow_private.ops_tickets order by (status='closed'),created_at desc limit 60) x),
 'audit',(select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc),'[]'::jsonb) from (select action,at from notflow_private.ops_audit order by id desc limit 30) x));
end $$;
revoke all on function public.nf_ops_admin(text,boolean,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.nf_ops_admin(text,boolean,text,uuid,text) to authenticated;
commit;
