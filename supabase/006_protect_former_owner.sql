-- Former Owners may self-delete only through the existing email-confirmed flow.
begin;
create or replace function notflow_private.admin_users(p_search text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform notflow_private.require_admin();
  if p_offset is null or p_offset<0 or p_search is null or length(p_search)>254 then raise exception 'Invalid filter' using errcode='22023'; end if;
  with matches as (
    select u.id user_id,u.email::text email,left(coalesce(nullif(w.payload->>'name',''),nullif(u.raw_user_meta_data->>'name',''),'Chưa đặt tên'),100) display_name,
      u.created_at registered_at,u.last_sign_in_at,u.email_confirmed_at is not null verified,
      b.user_id is not null blocked,o.user_id is not null owner,ad.user_id is not null admin,exists(select 1 from notflow_private.admin_audit a where a.actor_id=u.id and a.action='transfer_owner') former_owner
    from auth.users u left join public.notflow_workspaces w on w.user_id=u.id
    left join notflow_private.blocks b on b.user_id=u.id left join notflow_private.owners o on o.user_id=u.id left join notflow_private.admins ad on ad.user_id=u.id
    where strpos(lower(coalesce(u.email,'')||' '||coalesce(w.payload->>'name',u.raw_user_meta_data->>'name','')),lower(p_search))>0 or p_search=''
  ), page as (select * from matches order by registered_at desc,user_id limit 50 offset p_offset)
  select jsonb_build_object('total',(select count(*) from matches),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by registered_at desc,user_id) from page),'[]'::jsonb)) into result;
  return result;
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
  if exists(select 1 from notflow_private.admin_audit where actor_id=target_id and action='transfer_owner') then raise exception 'Former owner must self-delete with email confirmation' using errcode='42501'; end if;
  -- Auth/user/workspace foreign keys cascade. is_enabled also checks existence, denying stale JWTs.
  delete from auth.users where id=target_id;
  insert into notflow_private.admin_audit(actor_id,target_id,action) values(auth.uid(),target_id,'delete');
end $$;
commit;
