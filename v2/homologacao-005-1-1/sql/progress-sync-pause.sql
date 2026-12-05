-- Reversão operacional. Preserva todas as linhas para recuperação posterior.
begin;
revoke execute on function public.osm_sync_study_progress(text, integer, jsonb) from authenticated;
revoke select on public.osm_study_progress from authenticated;
commit;
