-- Production-safe fixture test: all writes rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,role,aud,created_at,updated_at) values
('f103f192-55a3-4fab-9d6d-25b47e000001','v21-test-a@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f192-55a3-4fab-9d6d-25b47e000002','v21-test-b@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f192-55a3-4fab-9d6d-25b47e000003','v21-test-owner@example.invalid',now(),'authenticated','authenticated',now(),now());
insert into notflow_private.owners values ('f103f192-55a3-4fab-9d6d-25b47e000003');
insert into public.notflow_workspaces(user_id,payload) values ('f103f192-55a3-4fab-9d6d-25b47e000001','{"name":"TEST A","tasks":[{"secret":"PRIVATE TEST"}],"goals":[],"done":{},"focusOnly":false}');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$begin
 perform public.notflow_record_visit('direct','desktop','vn');
 begin perform public.notflow_dashboard(7); raise exception 'Anon dashboard allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_users('',0); raise exception 'Anon list allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_delete('f103f192-55a3-4fab-9d6d-25b47e000001','v21-test-a@example.invalid'); raise exception 'Anon delete allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_log(0); raise exception 'Anon audit allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_record_visit('evil','desktop','vn'); raise exception 'Invalid category allowed'; exception when invalid_parameter_value then null; end;
end$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000002',true);
do $$begin
 if exists(select 1 from public.notflow_workspaces where user_id='f103f192-55a3-4fab-9d6d-25b47e000001') then raise exception 'B can see A'; end if;
 begin perform public.notflow_dashboard(7); raise exception 'Non-owner dashboard allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_users('',0); raise exception 'Non-owner list allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_set_block('f103f192-55a3-4fab-9d6d-25b47e000001',true); raise exception 'Non-owner block allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_delete('f103f192-55a3-4fab-9d6d-25b47e000001','v21-test-a@example.invalid'); raise exception 'Non-owner delete allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_log(0); raise exception 'Non-owner audit allowed'; exception when insufficient_privilege then null; end;
 begin perform * from notflow_private.visit_daily; raise exception 'Non-owner raw visits allowed'; exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000003',true);
do $$declare r jsonb;begin
 r:=public.notflow_admin_users('v21-test-a@example.invalid',0);
 if (r->>'total')::int<>1 or r->'rows'->0->>'display_name'<>'TEST A' or r::text like '%PRIVATE TEST%' then raise exception 'Metadata isolation failed'; end if;
 if exists(select 1 from public.notflow_workspaces where user_id='f103f192-55a3-4fab-9d6d-25b47e000001') then raise exception 'Owner can see private workspace'; end if;
 if (public.notflow_dashboard(7)->>'today')::bigint<1 then raise exception 'Visit not counted'; end if;
 begin perform public.notflow_admin_set_block(auth.uid(),true); raise exception 'Owner self block permitted'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_delete(auth.uid(),'v21-test-owner@example.invalid'); raise exception 'Owner self delete permitted'; exception when insufficient_privilege then null; end;
 perform public.notflow_admin_set_block('f103f192-55a3-4fab-9d6d-25b47e000001',true);
end$$;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000001',true);
do $$begin if public.notflow_is_enabled() or exists(select 1 from public.notflow_workspaces) then raise exception 'Block failed'; end if; end$$;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000003',true);
select public.notflow_admin_set_block('f103f192-55a3-4fab-9d6d-25b47e000001',false);
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000001',true);
do $$begin if not public.notflow_is_enabled() or not exists(select 1 from public.notflow_workspaces) then raise exception 'Unblock failed'; end if; end$$;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000003',true);
select public.notflow_admin_delete('f103f192-55a3-4fab-9d6d-25b47e000001','v21-test-a@example.invalid');
do $$begin if (public.notflow_admin_users('v21-test-a@example.invalid',0)->>'total')::int<>0 then raise exception 'Delete failed'; end if;
 if (select count(*) from jsonb_array_elements(public.notflow_admin_log(0)->'rows') a where a->>'target_id'='f103f192-55a3-4fab-9d6d-25b47e000001')<>3 then raise exception 'Audit failed'; end if; end$$;
select set_config('request.jwt.claim.sub','f103f192-55a3-4fab-9d6d-25b47e000001',true);
do $$begin if public.notflow_is_enabled() then raise exception 'Deleted JWT enabled'; end if;end$$;
reset role;
do $$begin if exists(select 1 from public.notflow_workspaces where user_id='f103f192-55a3-4fab-9d6d-25b47e000001') then raise exception 'Workspace not deleted'; end if; end$$;
rollback;
select 'PASS: owner dashboard, metadata only, analytics, anon/member denial, block, unblock, delete, audit, stale token denial' as result;
