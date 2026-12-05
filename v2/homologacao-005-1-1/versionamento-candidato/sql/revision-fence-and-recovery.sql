-- CANDIDATO NÃO INSTALADO: dependências progress-sync-auth.sql e discipline-manager.sql.
-- Antes de publicar, instalar e testar em ambiente autorizado; cutover separado.
begin;
create function osm_private.require_revision_student(p_key text) returns void
language plpgsql security invoker set search_path='' as $access$
begin
 if auth.uid() is null or public.osm_session_allowed() is distinct from true
  or osm_private.study_progress_mfa_allowed() is distinct from true
  or not exists(select 1 from public.osm_requests r where r.user_id=auth.uid() and r.status='approved') then
  raise exception 'Sessão de estudo não autorizada.' using errcode='42501';
 end if;
 if p_key is null or char_length(p_key)>128 or not exists(select 1 from public.osm_disciplines d where d.content_key=p_key and d.available) then
  raise exception 'Disciplina indisponível.' using errcode='22023';
 end if;
end
$access$;

-- Mesmo lock do gerenciador e da publicação editorial. O modo compartilhado permite sync concorrente.
create function osm_private.sync_study_revision(p_key text,p_revision uuid,p_generation integer,p_document jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='3s' as $sync$
declare old_document jsonb;
begin
 perform osm_private.require_revision_student(p_key);
 perform pg_advisory_xact_lock_shared(50505001);
 perform osm_private.require_revision_student(p_key);
 if p_revision is null or not exists(select 1 from public.osm_disciplines d where d.content_key=p_key and d.revision=p_revision and d.available) then
  raise exception 'Revisão desatualizada; preserve a avaliação local.' using errcode='40001';
 end if;
 -- Compartilha o lock por usuário com a função compare-and-set existente.
 if p_document is not null then
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,618759));
  select s.document into old_document from public.osm_study_progress s where s.user_id=auth.uid() and s.discipline_key=p_key;
  if jsonb_typeof(old_document->'draft:active')='object' and old_document#>>'{draft:active,revision}' is distinct from p_revision::text then
   raise exception 'Avaliação anterior exige recuperação explícita.' using errcode='55000';
  end if;
  if jsonb_typeof(p_document->'draft:active')='object' and p_document#>>'{draft:active,revision}' is distinct from p_revision::text then
   raise exception 'Rascunho de outra revisão.' using errcode='40001';
  end if;
 end if;
 return osm_private.osm_sync_study_progress(p_key,p_generation,p_document);
end
$sync$;

-- Lista exclusivamente versões publicadas desta disciplina; não retorna dados de outros alunos.
create function osm_private.question_history_revisions(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $history$
declare result jsonb;
begin
 perform osm_private.require_revision_student(p_key);
 select coalesce(jsonb_agg(jsonb_build_object('revision',v.revision,'saved_at',v.saved_at) order by v.saved_at desc),'[]'::jsonb) into result
 from osm_private.discipline_versions v where v.content_key=p_key and v.kind='publicada';
 return result;
end
$history$;

-- Recuperação somente leitura da tentativa do próprio usuário; não aceita user_id.
create function osm_private.recover_own_question_draft(p_key text,p_revision uuid,p_attempt text) returns jsonb
language plpgsql stable security definer set search_path='' as $recover$
declare draft jsonb; archived jsonb; ids text[]; qs jsonb;
begin
 perform osm_private.require_revision_student(p_key);
 if p_revision is null or p_attempt is null or p_attempt !~ '^[A-Za-z0-9_-]{1,80}$' then
  raise exception 'Tentativa inválida.' using errcode='22023';
 end if;
 select s.document->'draft:active' into draft from public.osm_study_progress s where s.user_id=auth.uid() and s.discipline_key=p_key;
 if jsonb_typeof(draft) is distinct from 'object' or draft->>'revision' is distinct from p_revision::text or draft->>'attemptId' is distinct from p_attempt
    or jsonb_typeof(draft->'positions') is distinct from 'array' then
  raise exception 'Avaliação não encontrada.' using errcode='22023';
 end if;
 if jsonb_array_length(draft->'positions') not between 1 and 800 or exists(select 1 from jsonb_array_elements(draft->'positions') r where jsonb_typeof(r) is distinct from 'array' or jsonb_typeof(r->0) is distinct from 'string' or r->>0 !~ '^[A-Za-z0-9_-]{1,80}$') then
  raise exception 'Avaliação incompatível.' using errcode='22023';
 end if;
 select array_agg(r->>0) into ids from jsonb_array_elements(draft->'positions') r;
 if cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise exception 'Questões repetidas.' using errcode='22023'; end if;
 select v.payload into archived from osm_private.discipline_versions v where v.content_key=p_key and v.revision=p_revision and v.kind='publicada';
 if not found then raise exception 'Revisão histórica indisponível.' using errcode='22023'; end if;
 select coalesce(jsonb_agg(q),'[]'::jsonb) into qs from (select value g from jsonb_array_elements(archived->'modules') union all select value from jsonb_array_elements(archived->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q where q->>'id'=any(ids);
 if jsonb_array_length(qs)<>cardinality(ids) or octet_length(qs::text)>5242880 then raise exception 'Questões históricas incompletas.' using errcode='22023'; end if;
 return jsonb_build_object('draft',draft,'questions',qs,'module_count',jsonb_array_length(archived->'modules'));
end
$recover$;

revoke all on function osm_private.require_revision_student(text),osm_private.sync_study_revision(text,uuid,integer,jsonb),osm_private.question_history_revisions(text),osm_private.recover_own_question_draft(text,uuid,text) from public,anon,authenticated;
grant execute on function osm_private.sync_study_revision(text,uuid,integer,jsonb),osm_private.question_history_revisions(text),osm_private.recover_own_question_draft(text,uuid,text) to authenticated;
create function public.osm_sync_study_progress_revision(p_key text,p_revision uuid,p_generation integer,p_document jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$ select osm_private.sync_study_revision(p_key,p_revision,p_generation,p_document) $$;
create function public.osm_question_history_revisions(p_key text)
returns jsonb language sql stable security invoker set search_path='' as $$ select osm_private.question_history_revisions(p_key) $$;
create function public.osm_recover_own_question_draft(p_key text,p_revision uuid,p_attempt text)
returns jsonb language sql stable security invoker set search_path='' as $$ select osm_private.recover_own_question_draft(p_key,p_revision,p_attempt) $$;
revoke all on function public.osm_sync_study_progress_revision(text,uuid,integer,jsonb),public.osm_question_history_revisions(text),public.osm_recover_own_question_draft(text,uuid,text) from public,anon,authenticated;
grant execute on function public.osm_sync_study_progress_revision(text,uuid,integer,jsonb),public.osm_question_history_revisions(text),public.osm_recover_own_question_draft(text,uuid,text) to authenticated;
-- A função antiga continua disponível durante a preparação. A proteção global só existe após
-- revogar sua execução, ativar a nova interface e testar todos os clientes; não fazer cutover agora.
-- A resolução definitiva do draft remoto antigo exige fluxo explícito de conclusão/arquivamento.
commit;
