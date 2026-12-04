-- Verificação somente leitura, após instalação ou pausa da sincronização.
begin read only;

select c.relrowsecurity as rls,
       has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') as anon_access,
       has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_read,
       has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE') as authenticated_write,
       has_function_privilege('anon', 'public.osm_sync_study_progress(text,integer,jsonb)', 'EXECUTE') as anon_rpc,
       has_function_privilege('authenticated', 'public.osm_sync_study_progress(text,integer,jsonb)', 'EXECUTE') as authenticated_rpc
from pg_class c
where c.oid = 'public.osm_study_progress'::regclass;

select policyname, roles, cmd, qual
from pg_policies
where schemaname='public' and tablename='osm_study_progress';

select count(*) as rows, count(distinct user_id) as accounts,
       coalesce(sum(octet_length(document::text)),0) as logical_bytes,
       coalesce(max(octet_length(document::text)),0) as largest_document,
       pg_total_relation_size('public.osm_study_progress') as physical_bytes
from public.osm_study_progress;

rollback;
