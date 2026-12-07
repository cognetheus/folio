-- v2: share roles (editor / viewer), nested content validation, stable seed keys.
--
-- Non-destructive and backward compatible with the previously deployed app:
--   * existing shares become 'editor' (the only behaviour that existed before);
--   * share_document keeps its named arguments and gains p_role (default 'editor');
--   * content validation applies to new writes only (no table CHECK), so existing rows are untouched.

-- ---------------------------------------------------------------------------
-- 1. Share roles
-- ---------------------------------------------------------------------------

alter table public.document_shares
  add column if not exists role text not null default 'editor';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'document_shares_role_check' and conrelid = 'public.document_shares'::regclass
  ) then
    alter table public.document_shares
      add constraint document_shares_role_check check (role in ('editor', 'viewer'));
  end if;
end;
$$;

-- The caller's role on a document: 'owner' | 'editor' | 'viewer', or null without access.
create or replace function private.document_role(p_document_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when d.owner_id = (select auth.uid()) then 'owner' else s.role end
  from public.documents d
  left join public.document_shares s
    on s.document_id = d.id and s.recipient_id = (select auth.uid())
  where d.id = p_document_id
    and (d.owner_id = (select auth.uid()) or s.recipient_id is not null);
$$;

-- ---------------------------------------------------------------------------
-- 2. Nested content validation
--
-- Allowlist derived from the real editor schema (getSchema(documentExtensions),
-- StarterKit with headings 1..3):
--   nodes: doc, paragraph, heading{level}, blockquote, bulletList, orderedList{start,type},
--          listItem, codeBlock{language}, horizontalRule, hardBreak, text
--   marks: bold, italic, underline, strike, code
-- plus a 'link' mark (href restricted to http:, https:, mailto:) so links can be enabled later
-- without a schema change. Unknown node/mark types, unknown attributes, misplaced nodes,
-- empty text nodes, excessive depth or node count are rejected with invalid_content.
-- ---------------------------------------------------------------------------

create or replace function private.content_error(p_detail text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  raise exception 'invalid_content' using errcode = '22023', detail = p_detail;
end;
$$;

create or replace function private.assert_valid_content(p_content jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_max_depth constant integer := 40;
  c_max_nodes constant integer := 100000;
  c_blocks constant text[] := array[
    'paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'codeBlock', 'horizontalRule'
  ];
  c_marks constant text[] := array['bold', 'italic', 'underline', 'strike', 'code', 'link'];
  r record;
  v_count integer := 0;
  v_type text;
  v_attrs jsonb;
  v_allowed_attrs text[];
  v_mark jsonb;
  v_mark_type text;
  v_mark_attrs jsonb;
  v_value jsonb;
begin
  -- Top-level shape and size (unchanged contract).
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

  -- Walk the tree breadth-first; the walk stops one level below the depth limit.
  for r in
    with recursive tree(node, parent_type, depth) as (
      select p_content, null::text, 0
      union all
      select child.value, tree.node ->> 'type', tree.depth + 1
      from tree
      cross join lateral jsonb_array_elements(
        case
          when jsonb_typeof(tree.node) = 'object' and jsonb_typeof(tree.node -> 'content') = 'array'
            then tree.node -> 'content'
          else '[]'::jsonb
        end
      ) as child(value)
      where tree.depth <= c_max_depth
    )
    select tree.node, tree.parent_type, tree.depth from tree
  loop
    v_count := v_count + 1;
    if v_count > c_max_nodes then
      perform private.content_error('Document has too many nodes.');
    end if;
    if r.depth > c_max_depth then
      perform private.content_error('Document is nested too deeply.');
    end if;
    if jsonb_typeof(r.node) is distinct from 'object' then
      perform private.content_error('Every node must be an object.');
    end if;
    if exists (
      select 1 from jsonb_object_keys(r.node) as k(key)
      where k.key not in ('type', 'attrs', 'content', 'marks', 'text')
    ) then
      perform private.content_error('Node has an unsupported property.');
    end if;

    v_type := case when jsonb_typeof(r.node -> 'type') = 'string' then r.node ->> 'type' end;
    if v_type is null or not (v_type = any (c_blocks || array['doc', 'listItem', 'text', 'hardBreak'])) then
      perform private.content_error('Unsupported node type.');
    end if;

    -- Placement: which node types may appear inside which parent.
    if r.parent_type is null then
      if v_type <> 'doc' then
        perform private.content_error('The root node must be a doc.');
      end if;
    elsif not (
      case
        when r.parent_type in ('doc', 'blockquote', 'listItem') then v_type = any (c_blocks)
        when r.parent_type in ('bulletList', 'orderedList') then v_type = 'listItem'
        when r.parent_type in ('paragraph', 'heading') then v_type in ('text', 'hardBreak')
        when r.parent_type = 'codeBlock' then v_type = 'text'
        else false
      end
    ) then
      perform private.content_error('A node is not allowed in this position.');
    end if;

    -- Children.
    if r.node ? 'content' then
      if jsonb_typeof(r.node -> 'content') <> 'array' then
        perform private.content_error('Node content must be an array.');
      end if;
      if v_type in ('text', 'hardBreak', 'horizontalRule') and jsonb_array_length(r.node -> 'content') > 0 then
        perform private.content_error('Leaf nodes cannot have content.');
      end if;
    end if;

    -- Text.
    if v_type = 'text' then
      if jsonb_typeof(r.node -> 'text') is distinct from 'string' or (r.node ->> 'text') = '' then
        perform private.content_error('Text nodes must have non-empty text.');
      end if;
    elsif r.node ? 'text' then
      perform private.content_error('Only text nodes can have text.');
    end if;

    -- Attributes.
    v_attrs := r.node -> 'attrs';
    if v_attrs is not null and jsonb_typeof(v_attrs) <> 'null' then
      if jsonb_typeof(v_attrs) <> 'object' then
        perform private.content_error('Node attributes must be an object.');
      end if;
      v_allowed_attrs := case v_type
        when 'heading' then array['level']
        when 'orderedList' then array['start', 'type']
        when 'codeBlock' then array['language']
        else array[]::text[]
      end;
      if exists (
        select 1 from jsonb_object_keys(v_attrs) as k(key) where not (k.key = any (v_allowed_attrs))
      ) then
        perform private.content_error('Node has an unsupported attribute.');
      end if;
      if v_type = 'heading' and v_attrs ? 'level' then
        v_value := v_attrs -> 'level';
        if jsonb_typeof(v_value) <> 'number' or v_value::numeric not in (1, 2, 3) then
          perform private.content_error('Heading level must be 1, 2 or 3.');
        end if;
      elsif v_type = 'orderedList' then
        v_value := v_attrs -> 'start';
        if v_value is not null and jsonb_typeof(v_value) <> 'null' and (
             jsonb_typeof(v_value) <> 'number'
             or v_value::numeric <> trunc(v_value::numeric)
             or abs(v_value::numeric) > 1000000000) then
          perform private.content_error('List start must be an integer.');
        end if;
        v_value := v_attrs -> 'type';
        if v_value is not null and jsonb_typeof(v_value) <> 'null'
           and (jsonb_typeof(v_value) <> 'string' or (v_attrs ->> 'type') not in ('1', 'a', 'A', 'i', 'I')) then
          perform private.content_error('Unsupported list numbering type.');
        end if;
      elsif v_type = 'codeBlock' then
        v_value := v_attrs -> 'language';
        if v_value is not null and jsonb_typeof(v_value) <> 'null'
           and (jsonb_typeof(v_value) <> 'string' or (v_attrs ->> 'language') !~ '^[A-Za-z0-9_+#.-]{1,64}$') then
          perform private.content_error('Unsupported code block language.');
        end if;
      end if;
    end if;

    -- Marks (inline nodes only, never inside a code block).
    if r.node ? 'marks' then
      if jsonb_typeof(r.node -> 'marks') <> 'array' then
        perform private.content_error('Marks must be an array.');
      end if;
      if jsonb_array_length(r.node -> 'marks') > 0
         and (v_type not in ('text', 'hardBreak') or r.parent_type = 'codeBlock') then
        perform private.content_error('Marks are not allowed on this node.');
      end if;
      for v_mark in select m.value from jsonb_array_elements(r.node -> 'marks') as m(value) loop
        if jsonb_typeof(v_mark) <> 'object'
           or jsonb_typeof(v_mark -> 'type') is distinct from 'string'
           or exists (select 1 from jsonb_object_keys(v_mark) as k(key) where k.key not in ('type', 'attrs')) then
          perform private.content_error('Marks must be objects with a type.');
        end if;
        v_mark_type := v_mark ->> 'type';
        if not (v_mark_type = any (c_marks)) then
          perform private.content_error('Unsupported mark type.');
        end if;
        v_mark_attrs := v_mark -> 'attrs';
        if v_mark_attrs is not null and jsonb_typeof(v_mark_attrs) not in ('null', 'object') then
          perform private.content_error('Mark attributes must be an object.');
        end if;
        if v_mark_type = 'link' then
          if v_mark_attrs is null or jsonb_typeof(v_mark_attrs) <> 'object'
             or jsonb_typeof(v_mark_attrs -> 'href') is distinct from 'string'
             or (v_mark_attrs ->> 'href') !~* '^(https?://|mailto:)'
             or (v_mark_attrs ->> 'href') ~ '[[:cntrl:][:space:]]'
             or char_length(v_mark_attrs ->> 'href') > 2048 then
            perform private.content_error('Links must use an http, https or mailto address.');
          end if;
          if exists (
            select 1 from jsonb_each(v_mark_attrs) as a(key, value)
            where not (
              a.key = 'href'
              or (a.key = 'class' and jsonb_typeof(a.value) = 'null')
              or (a.key in ('target', 'rel', 'title')
                  and (jsonb_typeof(a.value) = 'null'
                       or (jsonb_typeof(a.value) = 'string' and char_length(a.value #>> '{}') <= 200)))
            )
          ) then
            perform private.content_error('Link has an unsupported attribute.');
          end if;
        elsif v_mark_attrs is not null and jsonb_typeof(v_mark_attrs) = 'object' and v_mark_attrs <> '{}'::jsonb then
          perform private.content_error('Mark has an unsupported attribute.');
        end if;
      end loop;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Role-aware mutations
-- ---------------------------------------------------------------------------

-- Owner or editor only. The role check precedes the idempotent-retry path, so a viewer can never succeed.
create or replace function public.save_document(p_document_id uuid, p_content jsonb, p_expected_version integer)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_doc public.documents;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_role := private.document_role(p_document_id);
  if v_role is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_role not in ('owner', 'editor') then
    raise exception 'forbidden' using errcode = '42501',
      detail = 'You have view-only access to this document.';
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

drop function if exists public.share_document(uuid, text);

-- Owner only. Sharing again with the same person updates their role.
create or replace function public.share_document(
  p_document_id uuid,
  p_recipient_email text,
  p_role text default 'editor'
)
returns public.document_shares
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_recipient uuid;
  v_share public.document_shares;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_role := private.document_role(p_document_id);
  if v_role is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_role <> 'owner' then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can share a document.';
  end if;
  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception 'invalid_role' using errcode = '22023', detail = 'Role must be editor or viewer.';
  end if;
  select id into v_recipient from public.profiles
   where email = lower(btrim(coalesce(p_recipient_email, '')));
  if v_recipient is null then
    raise exception 'invalid_recipient' using errcode = '22023', detail = 'No Folio user has that email address.';
  end if;
  if v_recipient = v_uid then
    raise exception 'invalid_recipient' using errcode = '22023', detail = 'You already own this document.';
  end if;
  insert into public.document_shares (document_id, recipient_id, granted_by, role)
  values (p_document_id, v_recipient, v_uid, p_role)
  on conflict (document_id, recipient_id) do update set role = excluded.role
  returning * into v_share;
  return v_share;
end;
$$;

-- Owner only. Changes the role of an existing share.
create or replace function public.set_share_role(p_document_id uuid, p_recipient_id uuid, p_role text)
returns public.document_shares
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_share public.document_shares;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_role := private.document_role(p_document_id);
  if v_role is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_role <> 'owner' then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can change access.';
  end if;
  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception 'invalid_role' using errcode = '22023', detail = 'Role must be editor or viewer.';
  end if;
  update public.document_shares
     set role = p_role
   where document_id = p_document_id and recipient_id = p_recipient_id
  returning * into v_share;
  if not found then
    raise exception 'not_found' using errcode = 'P0002', detail = 'That person does not have access.';
  end if;
  return v_share;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Stable seed keys for demo provisioning
-- ---------------------------------------------------------------------------

alter table public.documents add column if not exists seed_key text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'documents_seed_key_key' and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents add constraint documents_seed_key_key unique (seed_key);
  end if;
end;
$$;

update public.documents d
   set seed_key = 'alice-q3-launch-plan'
 where d.id = (
     select d2.id from public.documents d2
     join public.profiles p on p.id = d2.owner_id
     where p.email = 'alice@folio.example' and d2.title = 'Q3 Launch Plan (shared with Bob)'
     order by d2.created_at, d2.id
     limit 1
   )
   and not exists (select 1 from public.documents x where x.seed_key = 'alice-q3-launch-plan');

update public.documents d
   set seed_key = 'bob-research-notes'
 where d.id = (
     select d2.id from public.documents d2
     join public.profiles p on p.id = d2.owner_id
     where p.email = 'bob@folio.example' and d2.title = 'Bob''s research notes'
     order by d2.created_at, d2.id
     limit 1
   )
   and not exists (select 1 from public.documents x where x.seed_key = 'bob-research-notes');

-- ---------------------------------------------------------------------------
-- 5. Execution privileges
-- ---------------------------------------------------------------------------

revoke all on function private.document_role(uuid) from public, anon, authenticated;
revoke all on function private.content_error(text) from public, anon, authenticated;
revoke all on function private.assert_valid_content(jsonb) from public, anon, authenticated;

revoke all on function public.save_document(uuid, jsonb, integer) from public, anon;
revoke all on function public.share_document(uuid, text, text) from public, anon;
revoke all on function public.set_share_role(uuid, uuid, text) from public, anon;

grant execute on function public.save_document(uuid, jsonb, integer) to authenticated;
grant execute on function public.share_document(uuid, text, text) to authenticated;
grant execute on function public.set_share_role(uuid, uuid, text) to authenticated;
