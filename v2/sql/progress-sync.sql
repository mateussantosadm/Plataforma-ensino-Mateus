-- Missão 004.1. Execute apenas após autorização para o projeto V2.
begin;

create table public.osm_study_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  discipline_key text not null,
  generation integer not null default 1 check (generation > 0),
  document jsonb not null check (
    jsonb_typeof(document) = 'object' and octet_length(document::text) <= 131072
  ),
  changed_at timestamptz not null default clock_timestamp(),
  primary key (user_id, discipline_key)
);

alter table public.osm_study_progress enable row level security;
revoke all on public.osm_study_progress from public, anon, authenticated;
grant select on public.osm_study_progress to authenticated;

create policy read_own_study_progress on public.osm_study_progress
  for select to authenticated using (
    user_id = (select auth.uid()) and (select public.osm_session_allowed())
    and exists (
      select 1 from public.osm_requests r
      where r.user_id = (select auth.uid()) and r.status = 'approved'
    )
  );

-- Compare-and-set. O cliente não informa o dono e nenhum cliente escreve na tabela.
create function public.osm_sync_study_progress(p_discipline text, p_generation integer, p_document jsonb default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $sync$
declare
  owner_id uuid := auth.uid();
  old public.osm_study_progress%rowtype;
  used bigint;
  size_bytes integer;
  stamp timestamptz;
begin
  if owner_id is null or public.osm_session_allowed() is distinct from true or not exists (
    select 1 from public.osm_requests r where r.user_id = owner_id and r.status = 'approved'
  ) then
    raise exception 'Sessão de estudo não autorizada.' using errcode = '42501';
  end if;
  if p_generation is null or p_generation < 0 or p_discipline is null or char_length(p_discipline) > 128
     or not exists (select 1 from public.osm_disciplines d
                    where d.content_key::text = p_discipline and d.available) then
    raise exception 'Disciplina ou versão de sincronização inválida.' using errcode = '22023';
  end if;

  if p_document is not null then
    size_bytes := octet_length(p_document::text);
    if jsonb_typeof(p_document) <> 'object' or size_bytes > 131072 then
      raise exception 'A cópia desta disciplina excede 128 KiB ou tem formato inválido.' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_each(p_document) as records(key,value)
      where (records.key !~ '^(fav:[cmq]:|note:|done:|err:|flash:|history:)[A-Za-z0-9_-]{1,80}$'
          and records.key not in ('draft:active','reader:last'))
       or (records.value <> 'null'::jsonb and not case split_part(records.key,':',1)
         when 'fav' then records.value = 'true'::jsonb
         when 'done' then records.value = 'true'::jsonb
         when 'note' then jsonb_typeof(records.value) = 'string' and char_length(records.value #>> '{}') <= 4000
         when 'err' then records.value in ('"pending"'::jsonb,'"done"'::jsonb)
         when 'flash' then records.value in ('"hard"'::jsonb,'"known"'::jsonb)
         else jsonb_typeof(records.value) = 'object'
       end)
    ) then
      raise exception 'Registro de progresso incompatível.' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 618759));
  end if;

  select * into old from public.osm_study_progress
  where user_id = owner_id and discipline_key = p_discipline;

  if p_document is null or p_generation <> coalesce(old.generation, 0)
     or old.document = p_document then
    return jsonb_build_object('generation', coalesce(old.generation, 0), 'at', old.changed_at,
      'document', case when p_generation <> coalesce(old.generation, 0)
                       then coalesce(old.document, '{}'::jsonb) else null end,
      'accepted', p_document is not null and old.document is not distinct from p_document);
  end if;

  if exists (select 1 from jsonb_object_keys(old.document) as previous(key)
             where not (p_document ? previous.key)) then
    raise exception 'Remoções devem ser registradas explicitamente.' using errcode = '22023';
  end if;
  stamp := clock_timestamp();
  if old.changed_at > stamp - interval '2 seconds' then
    raise exception 'Aguarde antes da próxima gravação.' using errcode = '55000';
  end if;
  select coalesce(sum(octet_length(s.document::text)), 0) into used from public.osm_study_progress s
  where s.user_id = owner_id and s.discipline_key <> p_discipline;
  if used + size_bytes > 262144 then
    raise exception 'O limite de 256 KiB desta conta foi atingido.' using errcode = '22023';
  end if;

  insert into public.osm_study_progress (user_id, discipline_key, generation, document, changed_at)
  values (owner_id, p_discipline, p_generation + 1, p_document, stamp)
  on conflict (user_id, discipline_key) do update
  set generation = excluded.generation, document = excluded.document, changed_at = excluded.changed_at;
  return jsonb_build_object('generation', p_generation + 1, 'at', stamp,
                            'document', null, 'accepted', true);
end;
$sync$;

revoke all on function public.osm_sync_study_progress(text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.osm_sync_study_progress(text, integer, jsonb) to authenticated;
commit;
