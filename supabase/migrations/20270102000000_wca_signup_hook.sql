-- ============================================================
-- "Before User Created" hook for WCA sign-in. NOT applied yet.
--
-- Run once in the Supabase SQL Editor, then turn it on under
-- Authentication → Hooks → Before User Created (Postgres function
-- public.hook_wca_signup). Do both BEFORE "Continue with WCA" goes live.
--
-- Why: the WCA doesn't tell Supabase that an email is verified, so when
-- someone signs in with the WCA and their email already has an account
-- here, Supabase makes a second account with no email. Nobody can use it,
-- and it keeps hold of their WCA login, so they could never link it to
-- their real account. This refuses that empty account before it is made.
--
-- It changes no tables, and every other kind of sign-up is let through.
-- Safe to run more than once.
-- ============================================================

begin;

create or replace function public.hook_wca_signup(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if event->'user'->'app_metadata'->>'provider' = 'custom:wca'
     and coalesce(event->'user'->>'email', '') = '' then
    -- lib/wca/account.ts looks for "belongs to an existing account".
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 422,
      'message', 'This WCA email already belongs to an existing account.'
    ));
  end if;
  return '{}'::jsonb;
end;
$$;

-- Only Supabase Auth may call it.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_wca_signup(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_wca_signup(jsonb) from authenticated, anon, public;

commit;
