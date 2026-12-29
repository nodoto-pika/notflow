-- Run on a test/new project with PostgreSQL owner privileges.
-- Fixtures are random, fake account IDs; all changes are rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,role,aud,created_at,updated_at)
values
('f103f191-55a3-4fab-9d6d-25b47e000001','no-test-a@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f191-55a3-4fab-9d6d-25b47e000002','no-test-b@example.invalid',now(),'authenticated','authenticated',now(),now()),
('f103f191-55a3-4fab-9d6d-25b47e000003','no-test-owner@example.invalid',now(),'authenticated','authenticated',now(),now());
insert into notflow_private.owners values ('f103f191-55a3-4fab-9d6d-25b47e000003');
set local role authenticated;
select set_config('request.jwt.claim.sub','f103f191-55a3-4fab-9d6d-25b47e000001',true);
do $$
declare n integer;
begin
 if not public.notflow_is_enabled() or public.notflow_is_owner() then raise exception 'A account permissions wrong'; end if;
 insert into public.notflow_workspaces(user_id,payload) values (auth.uid(),'{"name":"A","tasks":[],"goals":[],"done":{},"focusOnly":false}');
 update public.notflow_workspaces set payload=jsonb_set(payload,'{name}','"A edited"') where user_id=auth.uid() and revision=1;
 get diagnostics n=row_count; if n<>1 then raise exception 'A update failed'; end if;
 if (select revision from public.notflow_workspaces where user_id=auth.uid())<>2 then raise exception 'Revision bump failed'; end if;
 update public.notflow_workspaces set payload=jsonb_set(payload,'{name}','"A old revision"') where user_id=auth.uid() and revision=1;
 get diagnostics n=row_count; if n<>0 then raise exception 'Stale revision allowed'; end if;
 begin perform public.notflow_admin_list(); raise exception 'A admin list unexpectedly allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_set_block('f103f191-55a3-4fab-9d6d-25b47e000002',true); raise exception 'A blocked other'; exception when insufficient_privilege then null; end;
 begin insert into public.notflow_workspaces(user_id,payload) values ('f103f191-55a3-4fab-9d6d-25b47e000002','{"name":"B impostor","tasks":[],"goals":[],"done":{},"focusOnly":false}'); raise exception 'A inserted B row'; exception when insufficient_privilege then null; end;
 begin insert into notflow_private.owners values (auth.uid()); raise exception 'A self-promoted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f103f191-55a3-4fab-9d6d-25b47e000002',true);
do $$
declare n integer;
begin
 if exists(select 1 from public.notflow_workspaces) then raise exception 'B can read A'; end if;
 update public.notflow_workspaces set payload=jsonb_set(payload,'{name}','"B attacking A"') where user_id='f103f191-55a3-4fab-9d6d-25b47e000001';
 get diagnostics n=row_count; if n<>0 then raise exception 'B can update A'; end if;
 insert into public.notflow_workspaces(user_id,payload) values (auth.uid(),'{"name":"B","tasks":[],"goals":[],"done":{},"focusOnly":false}');
 if (select count(*) from public.notflow_workspaces)<>1 then raise exception 'B record isolation failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','f103f191-55a3-4fab-9d6d-25b47e000003',true);
do $$
begin
 if not public.notflow_is_owner() then raise exception 'Owner privilege missing'; end if;
 if exists(select 1 from public.notflow_workspaces) then raise exception 'Owner app can see other workspaces'; end if;
 if not exists(select 1 from public.notflow_admin_list() where user_id='f103f191-55a3-4fab-9d6d-25b47e000002') then raise exception 'Owner list failed'; end if;
 perform public.notflow_admin_set_block('f103f191-55a3-4fab-9d6d-25b47e000002',true);
end $$;
select set_config('request.jwt.claim.sub','f103f191-55a3-4fab-9d6d-25b47e000002',true);
do $$
declare n integer;
begin
 if public.notflow_is_enabled() or exists(select 1 from public.notflow_workspaces) then raise exception 'Blocked B can still read'; end if;
 update public.notflow_workspaces set payload=jsonb_set(payload,'{name}','"Blocked"') where user_id=auth.uid();
 get diagnostics n=row_count; if n<>0 then raise exception 'Blocked B can update'; end if;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$
begin
 begin perform * from public.notflow_workspaces; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
 begin perform public.notflow_admin_list(); raise exception 'Anonymous admin access'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: isolation, owner metadata only, blocked user, anonymous denial, revision check' as result;
