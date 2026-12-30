-- Isolated test fixtures only. Every change, including fixture deletion, rolls back.
begin;
insert into auth.users(id,email,email_confirmed_at,role,aud,created_at,updated_at) values
('f103f192-55a3-4fab-9d6d-25b47e400001','delete-test-a@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f192-55a3-4fab-9d6d-25b47e400002','delete-test-b@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f192-55a3-4fab-9d6d-25b47e400003','delete-test-owner@example.invalid',now(),'authenticated','authenticated',now(),now());
insert into notflow_private.owners values('f103f192-55a3-4fab-9d6d-25b47e400003');
insert into public.notflow_workspaces(user_id,payload) values
('f103f192-55a3-4fab-9d6d-25b47e400001','{"name":"A","tasks":[],"goals":[],"done":{},"focusOnly":false}'),
('f103f192-55a3-4fab-9d6d-25b47e400002','{"name":"B","tasks":[],"goals":[],"done":{},"focusOnly":false}');
set local role anon;
do $$begin
 begin perform public.notflow_self_delete_action('f103f192-55a3-4fab-9d6d-25b47e400001','delete-test-a@example.invalid',repeat('a',64),'request');
 raise exception 'anon direct RPC allowed'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
do $$begin
 begin perform public.notflow_self_delete_action('f103f192-55a3-4fab-9d6d-25b47e400001','delete-test-a@example.invalid',repeat('a',64),'confirm');
 raise exception 'authenticated direct RPC allowed'; exception when insufficient_privilege then null; end;
 begin perform * from notflow_private.deletion_requests; raise exception 'challenge table readable'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role service_role;
do $$ declare a constant uuid:='f103f192-55a3-4fab-9d6d-25b47e400001'; b constant uuid:='f103f192-55a3-4fab-9d6d-25b47e400002'; o constant uuid:='f103f192-55a3-4fab-9d6d-25b47e400003'; ae constant text:='delete-test-a@example.invalid'; be constant text:='delete-test-b@example.invalid'; h constant text:=repeat('a',64);
begin
 if public.notflow_self_delete_action(a,ae,h,'confirm')<>'invalid' then raise exception 'deletion without challenge'; end if;
 if public.notflow_self_delete_action(o,'delete-test-owner@example.invalid',h,'request')<>'forbidden' then raise exception 'owner not protected'; end if;
 if public.notflow_self_delete_action(a,ae,h,'request')<>'ready' then raise exception 'request failed'; end if;
 if public.notflow_self_delete_action(a,ae,repeat('b',64),'request')<>'rate_limited' then raise exception 'cooldown missing'; end if;
 if public.notflow_self_delete_action(a,ae,repeat('b',64),'confirm')<>'invalid' then raise exception 'wrong secret accepted'; end if;
 if public.notflow_self_delete_action(b,be,h,'confirm')<>'invalid' then raise exception 'cross-account confirmation accepted'; end if;
 if public.notflow_self_delete_action(a,be,h,'confirm')<>'forbidden' then raise exception 'email mismatch accepted'; end if;
 if public.notflow_self_delete_action(a,ae,h,'preview')<>'ready' then raise exception 'valid preview failed'; end if;
end $$;
reset role;
update notflow_private.deletion_requests set expires_at=now()-interval '1 second' where user_id='f103f192-55a3-4fab-9d6d-25b47e400001';
set local role service_role;
do $$begin
 if public.notflow_self_delete_action('f103f192-55a3-4fab-9d6d-25b47e400001','delete-test-a@example.invalid',repeat('a',64),'confirm')<>'invalid' then raise exception 'expired token accepted'; end if;
end$$;
reset role;
update notflow_private.deletion_requests set expires_at=now()+interval '1 minute' where user_id='f103f192-55a3-4fab-9d6d-25b47e400001';
set local role service_role;
do $$declare a constant uuid:='f103f192-55a3-4fab-9d6d-25b47e400001'; ae constant text:='delete-test-a@example.invalid';
begin
 if public.notflow_self_delete_action(a,ae,repeat('a',64),'confirm')<>'deleted' then raise exception 'valid confirmation not deleted'; end if;
 if public.notflow_self_delete_action(a,ae,repeat('a',64),'confirm')<>'forbidden' then raise exception 'replay accepted'; end if;
end$$;
reset role;
do $$begin
 if exists(select 1 from auth.users where id='f103f192-55a3-4fab-9d6d-25b47e400001') or exists(select 1 from public.notflow_workspaces where user_id='f103f192-55a3-4fab-9d6d-25b47e400001') or exists(select 1 from notflow_private.deletion_requests where user_id='f103f192-55a3-4fab-9d6d-25b47e400001') then raise exception 'cascade failed'; end if;
 if not exists(select 1 from public.notflow_workspaces where user_id='f103f192-55a3-4fab-9d6d-25b47e400002') then raise exception 'other user affected'; end if;
 if not exists(select 1 from notflow_private.admin_audit where actor_id='f103f192-55a3-4fab-9d6d-25b47e400001' and target_id=actor_id and action='delete') then raise exception 'missing audit'; end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e400001',true);
do $$begin if public.notflow_is_enabled() then raise exception 'stale token still authorized'; end if;end$$;
reset role;
rollback;
select 'PASS: service-only, owner protection, email and account binding, cooldown, expiry, preview, deletion, replay denial, cascade, isolation, stale-token denial, audit' as result;
