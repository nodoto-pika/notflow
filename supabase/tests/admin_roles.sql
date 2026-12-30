-- All tests use synthetic accounts in a rollback-only transaction.
begin;
insert into auth.users(id,email,email_confirmed_at,role,aud,created_at,updated_at) values
('f103f192-55a3-4fab-9d6d-25b47e500001','role-owner@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f192-55a3-4fab-9d6d-25b47e500002','role-admin@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f192-55a3-4fab-9d6d-25b47e500003','role-member@example.invalid',now(),'authenticated','authenticated',now(),now());
insert into notflow_private.owners values('f103f192-55a3-4fab-9d6d-25b47e500001');
set local role authenticated;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e500003',true);
do $$begin
 if public.notflow_admin_role()<>'member' then raise exception 'member incorrect';end if;
 begin perform public.notflow_role_action(auth.uid(),'role-member@example.invalid','request','grant_admin','f103f192-55a3-4fab-9d6d-25b47e500002',repeat('a',64),null);raise exception 'direct RPC allowed';exception when insufficient_privilege then null;end;
 begin perform public.notflow_dashboard(7);raise exception 'member dashboard allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role service_role;
do $$declare o constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500001';a constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500002';m constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500003';oe constant text:='role-owner@example.invalid';ae constant text:='role-admin@example.invalid';h constant text:=repeat('a',64);h2 constant text:=repeat('b',64);
begin
 if public.notflow_role_action(m,'role-member@example.invalid','request','grant_admin',a,h,null)->>'code'<>'forbidden' then raise exception 'member grant allowed';end if;
 if public.notflow_role_action(o,oe,'request','grant_admin',a,h,null)->>'code'<>'send' then raise exception 'request failed';end if;
 if public.notflow_role_action(a,ae,'confirm',null,null,h,h2)->>'code'<>'invalid' then raise exception 'wrong actor allowed';end if;
 if public.notflow_role_action(o,oe,'confirm',null,null,h,h2)->>'code'<>'send_recipient' then raise exception 'owner step failed';end if;
 if public.notflow_role_action(o,oe,'confirm',null,null,h,h2)->>'code'<>'invalid' then raise exception 'replay allowed';end if;
 if public.notflow_role_action(a,ae,'preview',null,null,h2,null)->>'code'<>'ready' then raise exception 'preview failed';end if;
 if public.notflow_role_action(a,ae,'confirm',null,null,h2,null)->>'code'<>'completed' then raise exception 'recipient step failed';end if;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e500002',true);
do $$begin
 if public.notflow_admin_role()<>'admin' then raise exception 'admin not granted';end if;
 perform public.notflow_dashboard(7);
 perform public.notflow_admin_set_block('f103f192-55a3-4fab-9d6d-25b47e500003',true);
 perform public.notflow_admin_set_block('f103f192-55a3-4fab-9d6d-25b47e500003',false);
 begin perform public.notflow_admin_set_block('f103f192-55a3-4fab-9d6d-25b47e500001',true);raise exception 'owner block allowed';exception when insufficient_privilege then null;end;
 begin perform public.notflow_admin_delete('f103f192-55a3-4fab-9d6d-25b47e500001','role-owner@example.invalid');raise exception 'owner delete allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role service_role;
do $$declare o constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500001';a constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500002';oe constant text:='role-owner@example.invalid';ae constant text:='role-admin@example.invalid';h constant text:=repeat('c',64);
begin
 if public.notflow_role_action(a,ae,'request','transfer_owner',o,h,null)->>'code'<>'forbidden' then raise exception 'admin transfer allowed';end if;
 if public.notflow_role_action(o,oe,'request','revoke_admin',a,h,null)->>'code'<>'send' then raise exception 'revoke request failed';end if;
 if public.notflow_role_action(o,oe,'confirm',null,null,h,null)->>'code'<>'completed' then raise exception 'revoke failed';end if;
 if public.notflow_role_action(o,oe,'request','transfer_owner',a,repeat('d',64),null)->>'code'<>'send' then raise exception 'transfer request failed';end if;
end$$;
reset role;
-- Expire first transfer, verify no transfer occurs, then restore within rollback fixture.
update notflow_private.role_requests set expires_at=now()-interval '1 second' where owner_id='f103f192-55a3-4fab-9d6d-25b47e500001';
set local role service_role;
do $$begin
 if public.notflow_role_action('f103f192-55a3-4fab-9d6d-25b47e500001','role-owner@example.invalid','confirm',null,null,repeat('d',64),repeat('e',64))->>'code'<>'invalid' then raise exception 'expired accepted';end if;
end$$;
reset role;
update notflow_private.role_requests set expires_at=now()+interval '1 minute' where owner_id='f103f192-55a3-4fab-9d6d-25b47e500001';
set local role service_role;
do $$declare o constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500001';a constant uuid:='f103f192-55a3-4fab-9d6d-25b47e500002';h constant text:=repeat('d',64);h2 constant text:=repeat('e',64);
begin
 if public.notflow_role_action(o,'role-owner@example.invalid','confirm',null,null,h,h2)->>'code'<>'send_recipient' then raise exception 'transfer first step failed';end if;
 if public.notflow_role_action(a,'role-admin@example.invalid','confirm',null,null,h2,null)->>'code'<>'completed' then raise exception 'transfer second step failed';end if;
end$$;
reset role;
do $$begin
 if exists(select 1 from notflow_private.owners where user_id='f103f192-55a3-4fab-9d6d-25b47e500001') or not exists(select 1 from notflow_private.owners where user_id='f103f192-55a3-4fab-9d6d-25b47e500002') then raise exception 'transfer incorrect';end if;
 if not exists(select 1 from auth.users where id='f103f192-55a3-4fab-9d6d-25b47e500001') then raise exception 'old account unexpectedly deleted';end if;
 if (select count(*) from notflow_private.admin_audit where actor_id='f103f192-55a3-4fab-9d6d-25b47e500001' and action in ('grant_admin','revoke_admin','transfer_owner'))<>3 then raise exception 'audit missing';end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e500001',true);
do $$begin
 if public.notflow_admin_role()<>'member' then raise exception 'old owner retains role';end if;
 begin perform public.notflow_dashboard(7);raise exception 'old owner still allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e500002',true);
do $$begin
 begin perform public.notflow_admin_delete('f103f192-55a3-4fab-9d6d-25b47e500001','role-owner@example.invalid');raise exception 'Former owner admin-deleted';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role service_role;
do $$begin
 if public.notflow_self_delete_action('f103f192-55a3-4fab-9d6d-25b47e500001','role-owner@example.invalid',repeat('f',64),'request')<>'ready' then raise exception 'former owner cannot request self-deletion';end if;
 if public.notflow_self_delete_action('f103f192-55a3-4fab-9d6d-25b47e500001','role-owner@example.invalid',repeat('f',64),'confirm')<>'deleted' then raise exception 'former owner cannot confirm self-deletion';end if;
end$$;
reset role;
rollback;
select 'PASS: member denial; server-only RPC; two-party grant; replay denial; admin protections; revoke; transfer expiry; atomic transfer; audit; old owner loses access; former owner email-only self-deletion' as result;
