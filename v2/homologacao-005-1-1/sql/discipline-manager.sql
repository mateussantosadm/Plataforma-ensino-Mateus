-- V2. Instalar após validate-imported-content.sql. A instalação não altera catálogos existentes.
begin;
create table osm_private.discipline_drafts (
 content_key text primary key,
 revision uuid not null default gen_random_uuid(),
 base_revision uuid,
 discipline text not null,
 payload jsonb not null,
 opened boolean not null default true,
 restore_version uuid,
 updated_at timestamptz not null default now()
);
create table osm_private.discipline_versions (
 content_key text not null,
 revision uuid not null,
 discipline text not null,
 payload jsonb not null,
 kind text not null check (kind in ('publicada','rascunho')),
 saved_at timestamptz not null default now(),
 primary key (content_key,revision)
);
create table osm_private.discipline_manager_access (legacy_add boolean not null, legacy_availability boolean not null);
insert into osm_private.discipline_manager_access values (
 has_function_privilege('authenticated','public.osm_add_discipline(text,jsonb)','EXECUTE'),
 has_function_privilege('authenticated','public.osm_set_discipline_available(text,boolean)','EXECUTE')
);
alter table osm_private.discipline_drafts enable row level security;
alter table osm_private.discipline_versions enable row level security;
alter table osm_private.discipline_manager_access enable row level security;
revoke all on osm_private.discipline_drafts, osm_private.discipline_versions, osm_private.discipline_manager_access from public,anon,authenticated;
revoke execute on function public.osm_add_discipline(text,jsonb), public.osm_set_discipline_available(text,boolean) from public,anon,authenticated;

create function osm_private.discipline_cards(p_payload jsonb) returns void
language plpgsql security invoker set search_path='' as $cards$
declare m jsonb; c jsonb; cards jsonb; ids text[] := '{}'; id text; entry record; stable_ids text[] := '{}';
begin
 for m in select value from jsonb_array_elements(p_payload->'modules') loop
  for entry in
   select 'chapter:' kind,value from jsonb_array_elements(m #> '{study,chapters}')
   union all select 'map:',value from jsonb_array_elements(m #> '{study,mapDiagrams}')
  loop
   if entry.value ? 'progressId' then
    id := entry.value->>'progressId';
    if jsonb_typeof(entry.value->'progressId') is distinct from 'string' or id !~ '^[A-Za-z0-9_-]{1,80}$'
       or (entry.kind||id)=any(stable_ids) then
     raise exception 'Conteúdo inválido. progressId — identificador de capítulo ou mapa inválido ou repetido.' using errcode='22023';
    end if;
    stable_ids := array_append(stable_ids,entry.kind||id);
   end if;
  end loop;
  cards := m #> '{study,flashcards}';
  if cards is null then continue; end if;
  if jsonb_typeof(cards) is distinct from 'array' then
   raise exception 'Conteúdo inválido. study.flashcards — esperada uma lista.' using errcode='22023';
  end if;
  if jsonb_array_length(cards)>200 then
   raise exception 'Conteúdo inválido. study.flashcards — máximo de 200 por módulo.' using errcode='22023';
  end if;
  for c in select value from jsonb_array_elements(cards) loop
   id := c->>'id';
   if jsonb_typeof(c->'id') is distinct from 'string' or id !~ '^[A-Za-z0-9_-]{1,80}$' or id=any(ids)
      or jsonb_typeof(c->'front') is distinct from 'string' or (c->>'front') !~ '[^[:space:]]'
      or jsonb_typeof(c->'points') is distinct from 'array' then
    raise exception 'Conteúdo inválido. study.flashcards — confira ID único, pergunta e respostas.' using errcode='22023';
   end if;
   if jsonb_array_length(c->'points')=0 or exists (
    select 1 from jsonb_array_elements(c->'points') a(v)
    where jsonb_typeof(a.v)<>'string' or (a.v #>> '{}') !~ '[^[:space:]]'
   ) or exists (
    select 1 from jsonb_each(c) p where p.key in ('topic','tip','source','kind') and jsonb_typeof(p.value)<>'string'
   ) then
    raise exception 'Conteúdo inválido. study.flashcards — confira os textos e respostas.' using errcode='22023';
   end if;
   ids := array_append(ids,id);
  end loop;
 end loop;
end
$cards$;

-- Entradas posicionais usadas pelas notas, mapas e cartões derivados da V2.
create function osm_private.discipline_anchors(p_module jsonb) returns jsonb
language sql immutable security invoker set search_path='' as $anchors$
 select jsonb_build_array(
  p_module->'title',
  (select jsonb_agg(jsonb_build_array(c->'title',c->'progressId',
    (select jsonb_agg(jsonb_build_array(s->'title',jsonb_array_length(s->'paragraphs')) order by si)
     from jsonb_array_elements(c->'sections') with ordinality parts(s,si))) order by ci)
   from jsonb_array_elements(p_module #> '{study,chapters}') with ordinality chapters(c,ci)),
  (select jsonb_agg(jsonb_build_array(m->'page',m->'title',m->'progressId',
    (select jsonb_agg(b->'title' order by bi) from jsonb_array_elements(m->'branches') with ordinality branches(b,bi))) order by mi)
   from jsonb_array_elements(p_module #> '{study,mapDiagrams}') with ordinality maps(m,mi)),
  (select jsonb_agg(r->0 order by ri) from jsonb_array_elements(p_module #> '{study,comparison,rows}') with ordinality rows(r,ri)),
  (select jsonb_agg(n->'label' order by ni) from jsonb_array_elements(p_module #> '{study,mindmap}') with ordinality nodes(n,ni)),
  p_module #> '{study,progressFlashIds}'
 )
$anchors$;

create function osm_private.discipline_preserve_ids(p_old jsonb,p_new jsonb) returns void
language plpgsql security invoker set search_path='' as $ids$
begin
 if exists (
  select 1 from jsonb_array_elements(p_old->'modules') with ordinality m(item,n)
  where osm_private.discipline_anchors(m.item) is distinct from
   osm_private.discipline_anchors((p_new->'modules')->((m.n-1)::integer))
 ) or exists (
  with old_ids as (
   select q->>'id' id, q->'module' module, g->'id' bank, kind from
    (select value g,'m' kind from jsonb_array_elements(p_old->'modules') union all
     select value,'s' from jsonb_array_elements(p_old->'simulations')) a,
    lateral jsonb_array_elements(g->'questions') q
  ), new_ids as (
   select q->>'id' id, q->'module' module, g->'id' bank, kind from
    (select value g,'m' kind from jsonb_array_elements(p_new->'modules') union all
     select value,'s' from jsonb_array_elements(p_new->'simulations')) a,
    lateral jsonb_array_elements(g->'questions') q
  )
  select * from old_ids except select * from new_ids
 ) or exists (
  select 1 from jsonb_array_elements(p_old->'modules') with ordinality m(item,n),
   lateral jsonb_array_elements(m.item #> '{study,flashcards}') c
  where not exists (
   select 1 from jsonb_array_elements((p_new->'modules')->((m.n-1)::integer) #> '{study,flashcards}') f
   where (f->>'id',f->>'front') = (c->>'id',c->>'front')
  )
 ) then
  raise exception 'Conteúdo inválido. A atualização modifica identificadores ou posições com progresso associado.' using errcode='22023';
 end if;
end
$ids$;

create function osm_private.manage_disciplines(p_action text,p_key text,p_expected uuid,p_name text,p_payload jsonb,p_version uuid)
returns jsonb language plpgsql security definer set search_path='' as $manager$
declare
 live public.osm_disciplines%rowtype;
 draft osm_private.discipline_drafts%rowtype;
 saved osm_private.discipline_versions%rowtype;
 key text := p_key;
 new_revision uuid := gen_random_uuid();
 next_name text := btrim(p_name);
 next_payload jsonb := p_payload;
 baseline uuid;
 result jsonb;
begin
 if auth.uid() is null then raise exception 'Acesso administrativo obrigatório.' using errcode='42501'; end if;
 perform osm_private.require_admin();
 if p_action='list' then
  return jsonb_build_object('disciplines',coalesce((
   select jsonb_agg(to_jsonb(items) order by items.discipline) from (
    select coalesce(l.content_key,d.content_key) content_key,coalesce(l.discipline,d.discipline) discipline,
     l.available,l.revision,l.updated_at,case when d.opened then d.revision end draft_revision,
     case when d.opened then d.updated_at end draft_updated_at
    from public.osm_disciplines l full join osm_private.discipline_drafts d using(content_key)
    where l.content_key is not null or d.opened
   ) items
  ),'[]'::jsonb),'legacy',coalesce((
   select jsonb_agg(to_jsonb(a) order by a.archived_at desc) from
    (select archive_id,discipline,archived_at from public.osm_archive) a
  ),'[]'::jsonb));
 end if;
 if p_action='legacy' then
  select jsonb_build_object('discipline',a.discipline,'payload',a.payload,'updated_at',a.archived_at)
    into result from public.osm_archive a where a.archive_id=p_version;
  if result is null then raise exception 'Arquivo histórico indisponível.' using errcode='22023'; end if;
  return result;
 end if;
 if p_action not in ('detail','save','publish','archive','restore','restore_version') or p_action is null then
  raise exception 'Operação desconhecida.' using errcode='22023';
 end if;
 if p_action<>'detail' then
  perform pg_advisory_xact_lock(50505001);
  perform osm_private.require_admin();
 end if;
 if key is null and p_action='save' then key := gen_random_uuid()::text; end if;
 select * into live from public.osm_disciplines where content_key=key;
 select * into draft from osm_private.discipline_drafts where content_key=key;
 if live.content_key is null and draft.content_key is null and not (p_action='save' and p_key is null) then
  raise exception 'Disciplina indisponível.' using errcode='22023';
 end if;
 if p_version is not null then
  select * into saved from osm_private.discipline_versions where content_key=key and revision=p_version;
  if saved.revision is null then raise exception 'Versão indisponível.' using errcode='22023'; end if;
 end if;
 if p_action='detail' then
  if p_version is not null then return to_jsonb(saved); end if;
  return jsonb_build_object('published',case when live.content_key is not null then to_jsonb(live) end,
   'draft',case when draft.opened then to_jsonb(draft) end,'versions',coalesce((
    select jsonb_agg(to_jsonb(v) order by v.saved_at desc) from (
     select revision,discipline,kind,saved_at from osm_private.discipline_versions where content_key=key
    ) v
   ),'[]'::jsonb));
 end if;
 if p_action in ('save','restore_version','publish') and p_expected is distinct from
    (case when draft.opened then draft.revision else live.revision end) then
  raise exception 'A disciplina mudou em outra sessão. Reabra os detalhes antes de continuar.' using errcode='40001';
 end if;
 if p_action in ('archive','restore') then
  if live.content_key is null or p_expected is distinct from live.revision then
   raise exception 'A versão publicada mudou. Reabra os detalhes.' using errcode='40001';
  end if;
  if live.available=(p_action='restore') then return to_jsonb(live); end if;
 end if;
 if p_action='publish' and (draft.opened is distinct from true or draft.base_revision is distinct from live.revision) then
  raise exception 'O rascunho está desatualizado. Abra a revisão publicada e prepare o rascunho novamente.' using errcode='40001';
 end if;
 if p_action='restore_version' then
  if saved.revision is null then raise exception 'Escolha uma versão do histórico.' using errcode='22023'; end if;
  next_name:=saved.discipline; next_payload:=saved.payload;
 elsif p_action='publish' then
  next_name:=draft.discipline; next_payload:=draft.payload;
 end if;
 if p_action in ('save','restore_version','publish') then
  perform osm_private.validate_payload(next_name,next_payload);
  perform osm_private.discipline_cards(next_payload);
  if live.content_key is not null and (p_action='save' or (p_action='publish' and draft.restore_version is null)) then
   perform osm_private.discipline_preserve_ids(live.payload,next_payload);
  end if;
 end if;
 if live.content_key is not null then
  insert into osm_private.discipline_versions(content_key,revision,discipline,payload,kind)
  values(key,live.revision,live.discipline,live.payload,'publicada') on conflict do nothing;
 end if;
 if draft.opened then
  insert into osm_private.discipline_versions(content_key,revision,discipline,payload,kind)
  values(key,draft.revision,draft.discipline,draft.payload,'rascunho') on conflict do nothing;
 end if;
 if p_action in ('save','restore_version') then
  baseline:=live.revision;
  insert into osm_private.discipline_drafts(content_key,revision,base_revision,discipline,payload,opened,restore_version)
  values(key,new_revision,baseline,next_name,next_payload,true,case when p_action='restore_version' then p_version end)
  on conflict (content_key) do update set revision=excluded.revision,base_revision=excluded.base_revision,
   discipline=excluded.discipline,payload=excluded.payload,opened=true,restore_version=excluded.restore_version,updated_at=now();
 elsif p_action='publish' then
  insert into public.osm_disciplines(content_key,revision,discipline,payload,available)
  values(key,new_revision,next_name,next_payload,true)
  on conflict(content_key) do update set revision=excluded.revision,discipline=excluded.discipline,
   payload=excluded.payload,updated_at=now();
  update osm_private.discipline_drafts set opened=false,updated_at=now() where content_key=key;
 else
  update public.osm_disciplines set available=(p_action='restore'),updated_at=now() where content_key=key;
 end if;
 if ((select coalesce(sum(octet_length(payload::text)),0) from osm_private.discipline_versions) +
     (select coalesce(sum(octet_length(payload::text)),0) from osm_private.discipline_drafts))>41943040 then
  raise exception 'O histórico atingiu 40 MiB. Nenhuma alteração foi gravada.' using errcode='54000';
 end if;
 return jsonb_build_object('content_key',key,'revision',new_revision);
end
$manager$;

revoke all on function osm_private.discipline_cards(jsonb),osm_private.discipline_anchors(jsonb),
 osm_private.discipline_preserve_ids(jsonb,jsonb),osm_private.manage_disciplines(text,text,uuid,text,jsonb,uuid)
 from public,anon,authenticated;
grant execute on function osm_private.manage_disciplines(text,text,uuid,text,jsonb,uuid) to authenticated;
create function public.osm_manage_disciplines(p_action text,p_key text default null,p_expected uuid default null,
 p_name text default null,p_payload jsonb default null,p_version uuid default null)
returns jsonb language sql security invoker set search_path=''
as $$ select osm_private.manage_disciplines(p_action,p_key,p_expected,p_name,p_payload,p_version) $$;
revoke all on function public.osm_manage_disciplines(text,text,uuid,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.osm_manage_disciplines(text,text,uuid,text,jsonb,uuid) to authenticated;
commit;
