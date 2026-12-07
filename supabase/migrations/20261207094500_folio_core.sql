-- Folio core schema: profiles, documents, document_shares.
-- Security model: tables are read through RLS; every mutation goes through
-- SECURITY DEFINER functions that check the caller explicitly.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null check (char_length(display_name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'Untitled document'
    check (char_length(btrim(title)) between 1 and 200),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb
    check (jsonb_typeof(content) = 'object' and content ->> 'type' = 'doc'),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists documents_owner_updated_idx
  on public.documents (owner_id, updated_at desc);

create table if not exists public.document_shares (
  document_id uuid not null references public.documents (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  granted_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, recipient_id)
);

create index if not exists document_shares_recipient_idx
  on public.document_shares (recipient_id);

-- ---------------------------------------------------------------------------
-- Helper functions (private schema is not exposed through the Data API).
-- SECURITY DEFINER so RLS policies can consult other tables without recursion.
-- ---------------------------------------------------------------------------

create or replace function private.is_document_owner(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_document_id and d.owner_id = (select auth.uid())
  );
$$;

create or replace function private.has_document_access(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_document_id and d.owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.document_shares s
    where s.document_id = p_document_id and s.recipient_id = (select auth.uid())
  );
$$;

-- True when the caller and p_profile_id are connected through a document
-- (owner <-> collaborator, or collaborators of the same document).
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
    left join public.document_shares s on s.document_id = d.id
    where (d.owner_id = (select auth.uid()) and s.recipient_id = p_profile_id)
       or (d.owner_id = p_profile_id and s.recipient_id = (select auth.uid()))
  ) or exists (
    select 1
    from public.document_shares mine
    join public.document_shares theirs on theirs.document_id = mine.document_id
    where mine.recipient_id = (select auth.uid()) and theirs.recipient_id = p_profile_id
  );
$$;

create or replace function private.assert_valid_content(p_content jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_content is null
     or jsonb_typeof(p_content) <> 'object'
     or p_content ->> 'type' is distinct from 'doc'
     or (p_content ? 'content' and jsonb_typeof(p_content -> 'content') <> 'array') then
    raise exception 'invalid_content' using errcode = '22023',
      detail = 'Content must be a Tiptap document object.';
  end if;
  if octet_length(p_content::text) > 2097152 then
    raise exception 'content_too_large' using errcode = '22023',
      detail = 'Document content exceeds the 2 MB limit.';
  end if;
end;
$$;

create or replace function private.normalize_title(p_title text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
begin
  if char_length(v_title) < 1 or char_length(v_title) > 200 then
    raise exception 'invalid_title' using errcode = '22023',
      detail = 'Title must be between 1 and 200 characters.';
  end if;
  return v_title;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profile provisioning from auth.users
-- ---------------------------------------------------------------------------

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Backfill profiles for users created before this migration.
insert into public.profiles (id, email, display_name)
select u.id, lower(u.email),
       coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(u.email, '@', 1))
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Row level security (read paths only; no direct writes for clients)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.documents enable row level security;
alter table public.document_shares enable row level security;

revoke all on public.profiles, public.documents, public.document_shares from anon, authenticated;
grant select on public.profiles, public.documents, public.document_shares to authenticated;
grant all on public.profiles, public.documents, public.document_shares to service_role;

drop policy if exists "profiles: read self or connected" on public.profiles;
create policy "profiles: read self or connected" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.is_connected_profile(id));

drop policy if exists "documents: read owned or shared" on public.documents;
create policy "documents: read owned or shared" on public.documents
  for select to authenticated
  using (owner_id = (select auth.uid()) or private.has_document_access(id));

drop policy if exists "shares: read as owner or recipient" on public.document_shares;
create policy "shares: read as owner or recipient" on public.document_shares
  for select to authenticated
  using (recipient_id = (select auth.uid()) or private.is_document_owner(document_id));

-- ---------------------------------------------------------------------------
-- Mutation API (exposed via PostgREST RPC)
-- Error contract: message is a stable machine key.
--   not_authenticated (42501) | not_found (P0002) | forbidden (42501)
--   invalid_title / invalid_content / content_too_large / invalid_recipient (22023)
--   version_conflict (PT409)
-- Inaccessible documents report not_found so existence is not leaked.
-- ---------------------------------------------------------------------------

create or replace function public.create_document(p_title text default 'Untitled document', p_content jsonb default null)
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
  if p_content is not null then
    perform private.assert_valid_content(p_content);
  end if;
  insert into public.documents (owner_id, title, content)
  values (
    v_uid,
    private.normalize_title(coalesce(p_title, 'Untitled document')),
    coalesce(p_content, '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb)
  )
  returning * into v_doc;
  return v_doc;
end;
$$;

create or replace function public.rename_document(p_document_id uuid, p_title text)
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
  select * into v_doc from public.documents where id = p_document_id;
  if not found or not private.has_document_access(p_document_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_doc.owner_id <> v_uid then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can rename a document.';
  end if;
  update public.documents
     set title = private.normalize_title(p_title), updated_at = now()
   where id = p_document_id
  returning * into v_doc;
  return v_doc;
end;
$$;

-- Optimistic concurrency: the update only applies when p_expected_version
-- matches the stored version; otherwise version_conflict is raised.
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
  if not found then
    raise exception 'version_conflict' using errcode = 'PT409',
      detail = 'The document was changed by someone else. Reload to get the latest version.';
  end if;
  return v_doc;
end;
$$;

create or replace function public.delete_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select owner_id into v_owner from public.documents where id = p_document_id;
  if not found or not private.has_document_access(p_document_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can delete a document.';
  end if;
  delete from public.documents where id = p_document_id;
end;
$$;

-- Idempotent: sharing twice with the same person returns the existing grant.
create or replace function public.share_document(p_document_id uuid, p_recipient_email text)
returns public.document_shares
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_recipient uuid;
  v_share public.document_shares;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select owner_id into v_owner from public.documents where id = p_document_id;
  if not found or not private.has_document_access(p_document_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can share a document.';
  end if;
  select id into v_recipient from public.profiles
   where email = lower(btrim(coalesce(p_recipient_email, '')));
  if v_recipient is null then
    raise exception 'invalid_recipient' using errcode = '22023', detail = 'No Folio user has that email address.';
  end if;
  if v_recipient = v_uid then
    raise exception 'invalid_recipient' using errcode = '22023', detail = 'You already own this document.';
  end if;
  insert into public.document_shares (document_id, recipient_id, granted_by)
  values (p_document_id, v_recipient, v_uid)
  on conflict (document_id, recipient_id) do nothing;
  select * into v_share from public.document_shares
   where document_id = p_document_id and recipient_id = v_recipient;
  return v_share;
end;
$$;

create or replace function public.revoke_document_share(p_document_id uuid, p_recipient_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select owner_id into v_owner from public.documents where id = p_document_id;
  if not found or not private.has_document_access(p_document_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_owner <> v_uid then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can revoke access.';
  end if;
  delete from public.document_shares
   where document_id = p_document_id and recipient_id = p_recipient_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execution privileges
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_document_owner(uuid) to authenticated;
grant execute on function private.has_document_access(uuid) to authenticated;
grant execute on function private.is_connected_profile(uuid) to authenticated;

revoke all on function public.create_document(text, jsonb) from public, anon;
revoke all on function public.rename_document(uuid, text) from public, anon;
revoke all on function public.save_document(uuid, jsonb, integer) from public, anon;
revoke all on function public.delete_document(uuid) from public, anon;
revoke all on function public.share_document(uuid, text) from public, anon;
revoke all on function public.revoke_document_share(uuid, uuid) from public, anon;

grant execute on function public.create_document(text, jsonb) to authenticated;
grant execute on function public.rename_document(uuid, text) to authenticated;
grant execute on function public.save_document(uuid, jsonb, integer) to authenticated;
grant execute on function public.delete_document(uuid) to authenticated;
grant execute on function public.share_document(uuid, text) to authenticated;
grant execute on function public.revoke_document_share(uuid, uuid) to authenticated;
