-- Per-document page setup (size, orientation, margins, border, background), stored with the document
-- and saved through save_document so it shares the document's version and authorization rules.
-- Non-destructive: a nullable column (null = application defaults) and a backward compatible
-- save_document whose fourth argument defaults to null (null keeps the stored settings).
-- Mirrors src/features/documents/page-settings.ts (pageSettingsSchema) exactly.

alter table public.documents add column if not exists page_settings jsonb;

create or replace function private.assert_valid_page_settings(p_settings jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_margins jsonb;
  v_border jsonb;
  v_key text;
  v_w numeric;
  v_h numeric;
  v_tmp numeric;
begin
  if p_settings is null then
    return;
  end if;
  if jsonb_typeof(p_settings) is distinct from 'object' then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Page settings must be an object.';
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(p_settings) k)
     is distinct from array['backgroundColor', 'border', 'margins', 'orientation', 'size'] then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Page settings have missing or unknown keys.';
  end if;

  case p_settings->>'size'
    when 'A4' then v_w := 210; v_h := 297;
    when 'A3' then v_w := 297; v_h := 420;
    when 'A5' then v_w := 148; v_h := 210;
    when 'Letter' then v_w := 215.9; v_h := 279.4;
    when 'Legal' then v_w := 215.9; v_h := 355.6;
    else raise exception 'invalid_content' using errcode = '22023', detail = 'Unknown page size.';
  end case;
  if jsonb_typeof(p_settings->'size') <> 'string' then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Unknown page size.';
  end if;
  if jsonb_typeof(p_settings->'orientation') <> 'string'
     or p_settings->>'orientation' not in ('portrait', 'landscape') then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Unknown page orientation.';
  end if;
  if p_settings->>'orientation' = 'landscape' then
    v_tmp := v_w; v_w := v_h; v_h := v_tmp;
  end if;

  v_margins := p_settings->'margins';
  if jsonb_typeof(v_margins) is distinct from 'object' then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Margins must be an object.';
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(v_margins) k)
        is distinct from array['bottom', 'left', 'right', 'top'] then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Margins must have top, right, bottom and left.';
  end if;
  foreach v_key in array array['top', 'right', 'bottom', 'left'] loop
    if jsonb_typeof(v_margins->v_key) <> 'number'
       or (v_margins->>v_key)::numeric < 5 or (v_margins->>v_key)::numeric > 80 then
      raise exception 'invalid_content' using errcode = '22023', detail = 'Margins must be between 5 and 80 mm.';
    end if;
  end loop;
  if (v_margins->>'left')::numeric + (v_margins->>'right')::numeric > v_w - 40
     or (v_margins->>'top')::numeric + (v_margins->>'bottom')::numeric > v_h - 40 then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Margins leave too little room for content.';
  end if;

  v_border := p_settings->'border';
  if jsonb_typeof(v_border) is distinct from 'object' then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Border must be an object.';
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(v_border) k)
        is distinct from array['color', 'inset', 'style', 'width'] then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Border must have style, width, color and inset.';
  end if;
  if jsonb_typeof(v_border->'style') <> 'string'
     or v_border->>'style' not in ('none', 'solid', 'dashed', 'dotted') then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Unknown border style.';
  end if;
  if jsonb_typeof(v_border->'width') <> 'number'
     or (v_border->>'width')::numeric < 0.5 or (v_border->>'width')::numeric > 6 then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Border width must be between 0.5 and 6.';
  end if;
  if jsonb_typeof(v_border->'color') <> 'string'
     or v_border->>'color' not in ('#111337', '#525b72', '#4f46e5', '#7e22ce', '#b91c1c', '#15803d') then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Unsupported border colour.';
  end if;
  if jsonb_typeof(v_border->'inset') <> 'number'
     or (v_border->>'inset')::numeric < 0 or (v_border->>'inset')::numeric > 30 then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Border inset must be between 0 and 30 mm.';
  end if;

  if jsonb_typeof(p_settings->'backgroundColor') <> 'string'
     or p_settings->>'backgroundColor' not in ('#ffffff', '#fffbeb', '#f0f9ff', '#f0fdf4', '#faf5ff') then
    raise exception 'invalid_content' using errcode = '22023', detail = 'Unsupported page background.';
  end if;
end;
$$;

revoke all on function private.assert_valid_page_settings(jsonb) from public, anon, authenticated;

-- Drop the 3-argument version so PostgREST resolves save_document to a single function.
drop function if exists public.save_document(uuid, jsonb, integer);

create or replace function public.save_document(
  p_document_id uuid,
  p_content jsonb,
  p_expected_version integer,
  p_page_settings jsonb default null
)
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
  perform private.assert_valid_page_settings(p_page_settings);
  update public.documents
     set content = p_content,
         page_settings = coalesce(p_page_settings, page_settings),
         version = version + 1,
         updated_at = now()
   where id = p_document_id and version = p_expected_version
  returning * into v_doc;
  if found then
    return v_doc;
  end if;
  -- A retry of a save whose response was lost: the content (and page settings, when sent) are already
  -- stored, so nothing is overwritten.
  select * into v_doc from public.documents where id = p_document_id;
  if found and v_doc.content = p_content
     and (p_page_settings is null or v_doc.page_settings = p_page_settings) then
    return v_doc;
  end if;
  raise exception 'version_conflict' using errcode = 'PT409',
    detail = 'The document was changed by someone else. Reload to get the latest version.';
end;
$$;

revoke all on function public.save_document(uuid, jsonb, integer, jsonb) from public, anon;
grant execute on function public.save_document(uuid, jsonb, integer, jsonb) to authenticated;
