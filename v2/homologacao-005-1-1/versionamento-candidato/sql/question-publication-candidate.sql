-- CANDIDATO OFFLINE: não executar no Supabase antes de autorização e homologação.
-- Dependências: discipline-manager.sql, progress-sync-auth.sql, question-versioning-preview.sql.
-- Sem RPC público, sem concessão de EXECUTE e sem aprovação inicial.
begin;
create table osm_private.question_publication_approvals (
 content_key text not null,
 base_revision uuid not null,
 candidate_sha256 text not null check (candidate_sha256 ~ '^[0-9a-f]{64}$'),
 manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
 expected_changes integer not null check (expected_changes between 1 and 800),
 consumed_revision uuid,
 published_mapping jsonb,
 primary key(content_key,base_revision)
);
alter table osm_private.question_publication_approvals enable row level security;
revoke all on osm_private.question_publication_approvals from public,anon,authenticated,service_role;

create function osm_private.publish_question_revision(p_key text,p_revision uuid,p_candidate jsonb,p_manifest jsonb,p_confirmation text)
returns jsonb language plpgsql security invoker set search_path='' set lock_timeout='3s' as $publish$
declare
 live public.osm_disciplines%rowtype;
 approval osm_private.question_publication_approvals%rowtype;
 preview jsonb;
 next_revision uuid := gen_random_uuid();
 changed integer;
 mapping jsonb;
begin
 if auth.uid() is null or auth.jwt()->>'aal' is distinct from 'aal2' then
  raise exception 'Administração com MFA obrigatória.' using errcode='42501';
 end if;
 perform osm_private.require_admin();
 if p_key is null or char_length(p_key)>128 or p_revision is null or p_confirmation is distinct from ('PUBLICAR:'||p_revision::text)
    or p_candidate is null or p_manifest is null or octet_length(p_candidate::text)>5242880 or octet_length(p_manifest::text)>5242880 then
  raise exception 'Confirmação, revisão ou conteúdo inválido.' using errcode='22023';
 end if;
 -- Ordem compartilhada com o gerenciador. Não bloquear em espera indefinida.
 perform pg_advisory_xact_lock(50505001);
 lock table public.osm_disciplines, osm_private.discipline_drafts, osm_private.discipline_versions,
  public.osm_study_progress, osm_private.question_publication_approvals in share row exclusive mode;
 perform osm_private.require_admin();
 select * into approval from osm_private.question_publication_approvals
  where content_key=p_key and base_revision=p_revision and consumed_revision is null;
 if not found then raise exception 'Publicação não autorizada.' using errcode='42501'; end if;
 if approval.candidate_sha256 is distinct from encode(sha256(convert_to(p_candidate::text,'UTF8')),'hex')
    or approval.manifest_sha256 is distinct from encode(sha256(convert_to(p_manifest::text,'UTF8')),'hex') then
  raise exception 'Conteúdo diverge da aprovação.' using errcode='22023';
 end if;
 select * into live from public.osm_disciplines where content_key=p_key and available;
 if not found or live.revision is distinct from p_revision then raise exception 'Revisão divergente.' using errcode='40001'; end if;
 if exists(select 1 from osm_private.discipline_drafts where content_key=p_key and opened) then
  raise exception 'Há rascunho editorial aberto.' using errcode='55000';
 end if;
 -- Revalidar todo o manifesto SOB os bloqueios; o gerenciador normal permanece intacto.
 preview:=osm_private.question_version_preview(p_key,p_revision,p_candidate,p_manifest);
 if (preview->>'retired')::integer is distinct from approval.expected_changes then
  raise exception 'Quantidade de trocas divergente.' using errcode='22023';
 end if;
 if (preview->>'cloud_drafts')::bigint is distinct from 0::bigint then
  raise exception 'Há avaliações em andamento na nuvem.' using errcode='55000';
 end if;
 -- Guardar o conteúdo anterior integral. Não sobrescrever arquivo histórico existente.
 insert into osm_private.discipline_versions(content_key,revision,discipline,payload,kind)
 values(p_key,p_revision,live.discipline,live.payload,'publicada') on conflict do nothing;
 if not exists(select 1 from osm_private.discipline_versions v where v.content_key=p_key and v.revision=p_revision
               and v.discipline=live.discipline and v.payload=live.payload and v.kind='publicada') then
  raise exception 'Arquivo anterior divergente.' using errcode='22023';
 end if;
 select jsonb_agg(jsonb_build_object('old_id',c->'old_question'->>'id','new_id',c->'new_question'->>'id',
  'bank',c->'bank','group_id',c->'group_id','position',c->'position') order by ordinality) into mapping
 from jsonb_array_elements(p_manifest->'changes') with ordinality as a(c,ordinality);
 if ((select coalesce(sum(octet_length(payload::text)),0) from osm_private.discipline_versions)
     +(select coalesce(sum(octet_length(payload::text)),0) from osm_private.discipline_drafts)
     +(select coalesce(sum(octet_length(published_mapping::text)),0) from osm_private.question_publication_approvals)
     +octet_length(mapping::text))>41943040 then
  raise exception 'Histórico excede 40 MiB.' using errcode='54000';
 end if;
 update public.osm_disciplines set revision=next_revision,payload=p_candidate,updated_at=now()
 where content_key=p_key and revision=p_revision and available;
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Atualização concorrente.' using errcode='40001'; end if;
 update osm_private.question_publication_approvals set consumed_revision=next_revision,published_mapping=mapping
 where content_key=p_key and base_revision=p_revision and consumed_revision is null;
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Aprovação consumida.' using errcode='40001'; end if;
 return jsonb_build_object('base_revision',p_revision,'revision',next_revision,'retired',preview->'retired','active',preview->'active');
 -- Qualquer exceção propaga: arquivo, catálogo e aprovação sofrem rollback juntos.
end
$publish$;
revoke all on function osm_private.publish_question_revision(text,uuid,jsonb,jsonb,text) from public,anon,authenticated,service_role;
-- NÃO adicionar GRANT, RPC público ou linhas de aprovação nesta etapa.
-- Antes de liberar: revisão acadêmica, sincronização com fence de revisão, recuperação de drafts offline,
-- testes reais de concorrência/RLS/MFA e autorização específica. A contagem cloud_drafts não detecta offline.
commit;
