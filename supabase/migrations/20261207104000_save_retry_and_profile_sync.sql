-- Review fixes (2026-12-07):
-- 1. save_document is idempotent for a retried save: when the stored content already equals the
--    submitted content, the current row is returned instead of a false version_conflict.
-- 2. profiles.email follows auth.users.email changes.
-- 3. handle_new_user tolerates long display names and users without an email.

create or replace function public.save_document(p_document_id uuid, p_content jsonb, p_expected_version integer)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_doc public.documents;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not private.has_document_access(p_document_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.assert_valid_content(p_content);
  update public.documents
     set content = p_content, version = version + 1, updated_at = now()
   where id = p_document_id and version = p_expected_version
  returning * into v_doc;
  if found then
    return v_doc;
  end if;
  -- A retry of a save whose response was lost: the content is already stored, so nothing is overwritten.
  select * into v_doc from public.documents where id = p_document_id;
  if found and v_doc.content = p_content then
    return v_doc;
  end if;
  raise exception 'version_conflict' using errcode = 'PT409',
    detail = 'The document was changed by someone else. Reload to get the latest version.';
end;
$$;

revoke all on function public.save_document(uuid, jsonb, integer) from public, anon;
grant execute on function public.save_document(uuid, jsonb, integer) to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    return new;
  end if;
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)), 120)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function private.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null and new.email is distinct from old.email then
    update public.profiles set email = lower(new.email) where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function private.sync_profile_email();

revoke all on function private.sync_profile_email() from public, anon, authenticated;
