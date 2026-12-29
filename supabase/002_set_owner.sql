-- ONLY run in SQL Editor as project owner, AFTER registering your personal account
-- and verifying the email. Replace the placeholder with your exact email.
insert into notflow_private.owners(user_id)
select id from auth.users where lower(email) = lower('YOUR_OWNER_EMAIL') and email_confirmed_at is not null
on conflict do nothing;
-- Should return exactly your account after the preceding insert:
select u.id, u.email from auth.users u join notflow_private.owners o on u.id=o.user_id;
