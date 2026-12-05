-- CANDIDATO DE HOMOLOGAÇÃO: NÃO EXECUTAR EM PRODUÇÃO.
-- Dependências: discipline-manager.sql e progress-sync-auth.sql.
-- Somente prévia administrativa e leitura histórica; não há ação de publicação.
begin;
create function osm_private.question_version_preview(p_key text, p_revision uuid, p_candidate jsonb, p_manifest jsonb)
returns jsonb language plpgsql security definer set search_path='' as $preview$
declare
 live public.osm_disciplines%rowtype;
 reconstructed jsonb;
 change jsonb;
 oldq jsonb;
 newq jsonb;
 group_path text[];
 qpath text[];
 old_ids text[] := '{}';
 new_ids text[] := '{}';
 oldid text;
 newid text;
 idx integer;
 group_index integer;
 groups_found integer;
 bank text;
 pending_count bigint;
 old_count bigint;
 candidate_count bigint;
begin
 if auth.uid() is null then raise exception 'Acesso administrativo obrigatório.' using errcode='42501'; end if;
 perform osm_private.require_admin();
 if p_key is null or char_length(p_key)>128 or p_revision is null or p_candidate is null or p_manifest is null
    or octet_length(p_candidate::text)>5242880 or octet_length(p_manifest::text)>5242880
    or jsonb_typeof(p_manifest) is distinct from 'object'
    or p_manifest->>'base_revision' is distinct from p_revision::text
    or jsonb_typeof(p_manifest->'changes') is distinct from 'array' then
  raise exception 'Manifesto ou revisão inválidos.' using errcode='22023';
 end if;
 if jsonb_array_length(p_manifest->'changes') not between 1 and 800 then
  raise exception 'Quantidade de trocas inválida.' using errcode='22023';
 end if;
 select * into live from public.osm_disciplines where content_key=p_key and available;
 if not found or live.revision is distinct from p_revision then
  raise exception 'Revisão publicada divergente.' using errcode='40001';
 end if;
 perform osm_private.validate_payload(live.discipline,p_candidate);
 perform osm_private.discipline_cards(p_candidate);
 reconstructed:=live.payload;
 for change in select value from jsonb_array_elements(p_manifest->'changes') loop
  oldq:=change->'old_question'; newq:=change->'new_question';
  oldid:=oldq->>'id'; newid:=newq->>'id';
  bank:=case change->>'bank' when 'quiz' then 'modules' when 'simulado' then 'simulations' end;
  if bank is null or jsonb_typeof(oldq->'id') is distinct from 'string' or jsonb_typeof(newq->'id') is distinct from 'string'
     or oldid !~ '^[A-Za-z0-9_-]{1,80}$' or newid !~ '^[A-Za-z0-9_-]{1,80}$'
     or oldid=newid or oldid=any(old_ids) or newid=any(new_ids)
     or oldq->'module' is distinct from newq->'module'
     or jsonb_typeof(change->'position') is distinct from 'number'
     or coalesce(change->>'position','') !~ '^(0|[1-9][0-9]{0,3})$' then
   raise exception 'Vínculo de troca inválido ou repetido.' using errcode='22023';
  end if;
  idx:=(change->>'position')::integer;
  select count(*),min((ordinality-1)::integer) into groups_found,group_index
  from jsonb_array_elements(live.payload->bank) with ordinality as g(item,ordinality)
  where g.item->'id'=change->'group_id';
  if groups_found<>1 then raise exception 'Banco de questões ambíguo.' using errcode='22023'; end if;
  group_path:=array[bank,group_index::text,'questions'];
  qpath:=group_path||array[idx::text];
  if live.payload#>qpath is distinct from oldq or reconstructed#>qpath is distinct from oldq
     or p_candidate#>qpath is distinct from newq then
   raise exception 'Conteúdo ou posição divergente.' using errcode='22023';
  end if;
  old_ids:=array_append(old_ids,oldid); new_ids:=array_append(new_ids,newid);
  reconstructed:=jsonb_set(reconstructed,qpath,newq,false);
 end loop;
 if reconstructed is distinct from p_candidate then
  raise exception 'Mudança fora do manifesto, inclusive material de estudo.' using errcode='22023';
 end if;
 if exists (select 1 from (select value g from jsonb_array_elements(live.payload->'modules') union all select value from jsonb_array_elements(live.payload->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q where q->>'id'=any(new_ids))
    or exists (select 1 from osm_private.discipline_versions v cross join lateral (select value g from jsonb_array_elements(v.payload->'modules') union all select value from jsonb_array_elements(v.payload->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q where v.content_key=p_key and q->>'id'=any(new_ids)) then
  raise exception 'Novo ID já utilizado na disciplina ou histórico.' using errcode='22023';
 end if;
 select count(*) into old_count from (select value g from jsonb_array_elements(live.payload->'modules') union all select value from jsonb_array_elements(live.payload->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q;
 select count(*) into candidate_count from (select value g from jsonb_array_elements(p_candidate->'modules') union all select value from jsonb_array_elements(p_candidate->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q;
 if old_count<>candidate_count then raise exception 'Quantidade ativa divergente.' using errcode='22023'; end if;
 -- Indicador agregado, sem identificar estudantes. Não detecta tentativas offline.
 select count(*) into pending_count from public.osm_study_progress s
 where s.discipline_key=p_key and jsonb_typeof(s.document->'draft:active')='object';
 return jsonb_build_object('base_revision',live.revision,'active',candidate_count,'retired',cardinality(old_ids),
  'retained',old_count-cardinality(old_ids),'cloud_drafts',pending_count,'publication_allowed',false,'writes',0);
end
$preview$;

-- Consulta pontual de uma versão publicada; não retorna rascunhos, contas ou progresso.
create function osm_private.question_history(p_key text,p_revision uuid,p_ids text[])
returns jsonb language plpgsql stable security definer set search_path='' as $history$
declare live_payload jsonb; archived_payload jsonb; result jsonb;
begin
 if auth.uid() is null or public.osm_session_allowed() is distinct from true
    or osm_private.study_progress_mfa_allowed() is distinct from true or not exists (
    select 1 from public.osm_requests r where r.user_id=auth.uid() and r.status='approved') then
  raise exception 'Sessão de estudo não autorizada.' using errcode='42501';
 end if;
 if p_key is null or char_length(p_key)>128 or p_revision is null or p_ids is null or array_ndims(p_ids) is distinct from 1
    or cardinality(p_ids) not between 1 and 20 or exists(select 1 from unnest(p_ids) i where i is null or i !~ '^[A-Za-z0-9_-]{1,80}$') then
  raise exception 'Consulta histórica inválida.' using errcode='22023';
 end if;
 select d.payload into live_payload from public.osm_disciplines d where d.content_key=p_key and d.available;
 if not found then raise exception 'Disciplina indisponível.' using errcode='22023'; end if;
 select v.payload into archived_payload from osm_private.discipline_versions v where v.content_key=p_key and v.revision=p_revision and v.kind='publicada';
 if not found then raise exception 'Versão publicada não encontrada.' using errcode='22023'; end if;
 with archived as (
  select q from (select value g from jsonb_array_elements(archived_payload->'modules') union all select value from jsonb_array_elements(archived_payload->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q
 ), active as (
  select q->>'id' id from (select value g from jsonb_array_elements(live_payload->'modules') union all select value from jsonb_array_elements(live_payload->'simulations')) a cross join lateral jsonb_array_elements(g->'questions') q
 ) select coalesce(jsonb_agg(q order by q->>'id'),'[]'::jsonb) into result from archived
 where q->>'id'=any(p_ids) and not exists(select 1 from active where active.id=q->>'id');
 return jsonb_build_object('archive_revision',p_revision,'questions',result);
end
$history$;
revoke all on function osm_private.question_version_preview(text,uuid,jsonb,jsonb),osm_private.question_history(text,uuid,text[]) from public,anon,authenticated;
grant execute on function osm_private.question_version_preview(text,uuid,jsonb,jsonb),osm_private.question_history(text,uuid,text[]) to authenticated;
create function public.osm_question_version_preview(p_key text,p_revision uuid,p_candidate jsonb,p_manifest jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select osm_private.question_version_preview(p_key,p_revision,p_candidate,p_manifest) $$;
create function public.osm_question_history(p_key text,p_revision uuid,p_ids text[])
returns jsonb language sql stable security invoker set search_path='' as $$ select osm_private.question_history(p_key,p_revision,p_ids) $$;
revoke all on function public.osm_question_version_preview(text,uuid,jsonb,jsonb),public.osm_question_history(text,uuid,text[]) from public,anon,authenticated;
grant execute on function public.osm_question_version_preview(text,uuid,jsonb,jsonb),public.osm_question_history(text,uuid,text[]) to authenticated;
commit;
