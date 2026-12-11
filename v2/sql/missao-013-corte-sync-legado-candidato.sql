-- Missão 013: aplicar SOMENTE após validação dos clientes em homologação.
-- Não executar automaticamente nem em produção. Preserva registros e a função interna.
begin;
do $check$
begin
 if to_regclass('public.osm_study_progress') is null
  or not has_function_privilege('authenticated','public.osm_sync_study_progress_revision(text,uuid,integer,jsonb)','execute')
  or has_function_privilege('anon','public.osm_sync_study_progress_revision(text,uuid,integer,jsonb)','execute') then
   raise exception 'RPC por revisão não está disponível com as permissões esperadas.';
 end if;
 if exists (select 1 from public.osm_study_progress where jsonb_typeof(document->'draft:active')='object') then
   raise exception 'Há avaliações ativas no servidor; interromper a transição.';
 end if;
end $check$;
revoke execute on function public.osm_sync_study_progress(text,integer,jsonb) from public,anon,authenticated;
do $check$
begin
 if has_function_privilege('authenticated','public.osm_sync_study_progress(text,integer,jsonb)','execute')
 or has_function_privilege('anon','public.osm_sync_study_progress(text,integer,jsonb)','execute') then
  raise exception 'A RPC legada ainda está acessível.';
 end if;
end $check$;
commit;
-- NOTA: ausência de rascunho remoto não garante ausência de rascunho local.
-- Antes de executar, validar clientes, inventariar pendências locais, testar Auth real.
