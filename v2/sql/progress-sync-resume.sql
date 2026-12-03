-- Reabilitação após verificação e autorização. Preserva todas as linhas.
begin;
grant execute on function public.osm_sync_study_progress(text, integer, jsonb) to authenticated;
grant select on public.osm_study_progress to authenticated;
commit;
