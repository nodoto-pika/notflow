-- Qualify the target UUID to avoid column ambiguity.
begin;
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
  if exists(select 1 from notflow_private.admin_audit a where a.actor_id=$1 and a.action='transfer_owner') then raise exception 'Former owner must self-delete with email confirmation' using errcode='42501'; end if;
  -- Auth/user/workspace foreign keys cascade. is_enabled also checks existence, denying stale JWTs.
  delete from auth.users where id=target_id;
  insert into notflow_private.admin_audit(actor_id,target_id,action) values(auth.uid(),target_id,'delete');
end $$;
commit;
