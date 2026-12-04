-- Aplicar depois de progress-sync.sql. Não altera fatores, contas ou configuração do Auth.
begin;

create function osm_private.study_progress_mfa_allowed()
returns boolean
language sql stable security definer
set search_path = ''
as $mfa$
  select auth.uid() is not null and (
    coalesce(auth.jwt() ->> 'aal' = 'aal2', false) or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = auth.uid() and f.factor_type = 'totp' and f.status = 'verified'
    )
  )
$mfa$;

revoke all on function osm_private.study_progress_mfa_allowed() from public, anon, authenticated;
grant execute on function osm_private.study_progress_mfa_allowed() to authenticated;

alter policy read_own_study_progress on public.osm_study_progress using (
  user_id = (select auth.uid()) and (select public.osm_session_allowed())
  and (select osm_private.study_progress_mfa_allowed())
  and exists (
    select 1 from public.osm_requests r
    where r.user_id = (select auth.uid()) and r.status = 'approved'
  )
);

-- Mantém o mecanismo compare-and-set e as cotas já instalados, sob o mesmo contrato público.
alter function public.osm_sync_study_progress(text, integer, jsonb) set schema osm_private;
revoke all on function osm_private.osm_sync_study_progress(text, integer, jsonb) from public, anon, authenticated;

create function public.osm_sync_study_progress(p_discipline text, p_generation integer, p_document jsonb default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $sync$
begin
  if not osm_private.study_progress_mfa_allowed() then
    raise exception 'Confirme o segundo fator para sincronizar o progresso.' using errcode = '42501';
  end if;
  return osm_private.osm_sync_study_progress(p_discipline, p_generation, p_document);
end;
$sync$;

revoke all on function public.osm_sync_study_progress(text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.osm_sync_study_progress(text, integer, jsonb) to authenticated;
commit;
