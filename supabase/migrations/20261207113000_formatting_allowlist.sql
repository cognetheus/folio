-- Formatting allowlist: text alignment (paragraph, heading), textStyle (font family, font size,
-- colour) and highlight marks, and stricter link attributes (target _blank, rel
-- "noopener noreferrer nofollow", title up to 500 chars, class null).
-- Mirrors src/features/editor/formatting/constants.ts; a change there needs a matching migration.
-- Validation applies to new writes only; existing rows are untouched.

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
  c_marks constant text[] := array['bold', 'italic', 'underline', 'strike', 'code', 'link', 'textStyle', 'highlight'];
  -- Mirrors src/features/editor/formatting/constants.ts.
  c_aligns constant text[] := array['left', 'center', 'right', 'justify'];
  c_fonts constant text[] := array[
    'Arial, Helvetica, sans-serif', 'Georgia, serif', '''Times New Roman'', Times, serif',
    'Verdana, Geneva, sans-serif', '''Courier New'', Courier, monospace'
  ];
  c_font_sizes constant text[] := array['10px', '11px', '12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px'];
  c_text_colors constant text[] := array['#525b72', '#b91c1c', '#c2410c', '#15803d', '#0f766e', '#1d4ed8', '#4f46e5', '#7e22ce'];
  c_highlight_colors constant text[] := array['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa', '#e9d5ff'];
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
        when 'heading' then array['level', 'textAlign']
        when 'paragraph' then array['textAlign']
        when 'orderedList' then array['start', 'type']
        when 'codeBlock' then array['language']
        else array[]::text[]
      end;
      if exists (
        select 1 from jsonb_object_keys(v_attrs) as k(key) where not (k.key = any (v_allowed_attrs))
      ) then
        perform private.content_error('Node has an unsupported attribute.');
      end if;
      if v_type in ('paragraph', 'heading') and v_attrs ? 'textAlign'
         and jsonb_typeof(v_attrs -> 'textAlign') <> 'null'
         and (jsonb_typeof(v_attrs -> 'textAlign') <> 'string' or not ((v_attrs ->> 'textAlign') = any (c_aligns))) then
        perform private.content_error('Unsupported text alignment.');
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
            where a.key not in ('href', 'target', 'rel', 'class', 'title') or not (
              a.key = 'href'
              or jsonb_typeof(a.value) = 'null'
              or (a.key = 'target' and a.value = '"_blank"'::jsonb)
              or (a.key = 'rel' and a.value = '"noopener noreferrer nofollow"'::jsonb)
              or (a.key = 'title' and jsonb_typeof(a.value) = 'string' and char_length(a.value #>> '{}') <= 500)
            )
          ) then
            perform private.content_error('Link has an unsupported attribute.');
          end if;
        elsif v_mark_type in ('textStyle', 'highlight') then
          if jsonb_typeof(v_mark_attrs) = 'object' and exists (
            select 1 from jsonb_each(v_mark_attrs) as a(key, value)
            where not (
              case
                when v_mark_type = 'textStyle' and a.key = 'fontFamily' then
                  jsonb_typeof(a.value) = 'null' or (jsonb_typeof(a.value) = 'string' and (a.value #>> '{}') = any (c_fonts))
                when v_mark_type = 'textStyle' and a.key = 'fontSize' then
                  jsonb_typeof(a.value) = 'null' or (jsonb_typeof(a.value) = 'string' and (a.value #>> '{}') = any (c_font_sizes))
                when v_mark_type = 'textStyle' and a.key = 'color' then
                  jsonb_typeof(a.value) = 'null' or (jsonb_typeof(a.value) = 'string' and (a.value #>> '{}') = any (c_text_colors))
                when v_mark_type = 'highlight' and a.key = 'color' then
                  jsonb_typeof(a.value) = 'null' or (jsonb_typeof(a.value) = 'string' and (a.value #>> '{}') = any (c_highlight_colors))
                else false
              end
            )
          ) then
            perform private.content_error('Unsupported text style.');
          end if;
        elsif v_mark_attrs is not null and jsonb_typeof(v_mark_attrs) = 'object' and v_mark_attrs <> '{}'::jsonb then
          perform private.content_error('Mark has an unsupported attribute.');
        end if;
      end loop;
    end if;
  end loop;
end;
$$;

revoke all on function private.assert_valid_content(jsonb) from public, anon, authenticated;
