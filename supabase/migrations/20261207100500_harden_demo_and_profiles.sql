-- Hardening after independent security review.

-- 1. Demo accounts are shared and their passwords are public. Prevent anyone who
--    signs in as a demo user from changing its password or email and locking
--    other reviewers out. GoTrue performs these updates as supabase_auth_admin
--    for both user and admin API calls, so the guard is unconditional; an
--    operator can bypass it in SQL with: set local folio.allow_demo_credential_change = 'on';
create or replace function private.guard_demo_credentials()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(old.email) in ('alice@folio.example', 'bob@folio.example', 'charlie@folio.example')
     and (new.encrypted_password is distinct from old.encrypted_password
          or new.email is distinct from old.email)
     and coalesce(current_setting('folio.allow_demo_credential_change', true), '') <> 'on' then
    raise exception 'demo_account_locked'
      using errcode = '42501', detail = 'Demo account credentials cannot be changed.';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_demo_credentials() from public, anon, authenticated;

drop trigger if exists guard_demo_credentials on auth.users;
create trigger guard_demo_credentials
  before update on auth.users
  for each row execute function private.guard_demo_credentials();

-- 2. Collaborators of the same document no longer see each other's profiles;
--    only owner <-> collaborator pairs are visible (needed for ownership labels
--    and the owner's share list).
create or replace function private.is_connected_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    join public.document_shares s on s.document_id = d.id
    where (d.owner_id = (select auth.uid()) and s.recipient_id = p_profile_id)
       or (d.owner_id = p_profile_id and s.recipient_id = (select auth.uid()))
  );
$$;
