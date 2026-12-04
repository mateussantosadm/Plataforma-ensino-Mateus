-- V2. Execute antes, depois e após eventual reversão com ON_ERROR_STOP.
-- Transação somente leitura. Não chama RPCs nem exibe contas, sessões ou payloads.
begin isolation level repeatable read read only;
set local search_path = pg_catalog, public;

do $verify_rollout$
declare
  rollout regclass := to_regclass('osm_private.admin_mfa_rollout');
  registrations bigint;
begin
  if rollout is null then
    raise notice 'Etapa anterior à instalação, ou reversão concluída: tabela de exigência ausente.';
    return;
  end if;
  execute 'select count(*) from osm_private.admin_mfa_rollout' into registrations;
  if registrations <> 0 then
    raise exception 'Homologação interrompida: existem exigências administrativas de 2FA cadastradas.';
  end if;
  if not exists (select 1 from pg_class where oid = rollout and relrowsecurity)
     or has_table_privilege('anon', rollout, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
     or has_table_privilege('authenticated', rollout, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
     or has_any_column_privilege('anon', rollout, 'SELECT, INSERT, UPDATE, REFERENCES')
     or has_any_column_privilege('authenticated', rollout, 'SELECT, INSERT, UPDATE, REFERENCES') then
    raise exception 'A tabela de exigência não está privada conforme o esperado.';
  end if;
  raise notice 'Tabela de exigência privada, com RLS e zero inscrições.';
end;
$verify_rollout$;

-- O conteúdo das funções fica fora do relatório. As rotinas novas não existem na base.
with targets(signature) as (
  values
    ('osm_private.session_allowed()'), ('osm_private.is_approved_admin()'),
    ('osm_private.require_admin()'), ('osm_private.can_update_request(uuid)'),
    ('osm_private.access_details(uuid)'), ('osm_private.require_own_security()'),
    ('osm_private.own_sessions()'), ('osm_private.revoke_own_session(uuid)'),
    ('public.osm_admin_access_allowed()'), ('public.osm_access_details(uuid)'),
    ('public.osm_own_sessions()'), ('public.osm_revoke_own_session(uuid)'),
    ('public.osm_revoke_session(uuid)'), ('public.osm_remove_device(uuid,uuid)'),
    ('public.osm_add_discipline(text,jsonb)'), ('public.osm_delete_student(uuid,text)')
)
select t.signature, p.oid,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer, p.proconfig as function_settings,
       p.proacl as acl,
       has_function_privilege('anon', p.oid, 'EXECUTE') as execute_anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as execute_authenticated,
       encode(sha256(convert_to(pg_get_functiondef(p.oid), 'UTF8')), 'hex') as definition_sha256
from targets t left join pg_proc p on p.oid = to_regprocedure(t.signature)
order by t.signature;

select c.relname, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       c.relacl, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
left join pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname
where c.relname in ('osm_requests','osm_admins','osm_disciplines','osm_archive','osm_content')
order by c.relname, p.policyname;

-- As revisões, hashes e contagens das duas disciplinas devem permanecer idênticos.
select d.discipline, d.revision, d.available,
       encode(sha256(convert_to(d.payload::text, 'UTF8')), 'hex') as payload_sha256,
       (select coalesce(sum(jsonb_array_length(group_data -> 'questions')),0)
        from (
          select value as group_data from jsonb_array_elements(d.payload -> 'modules')
          union all
          select value from jsonb_array_elements(d.payload -> 'simulations')
        ) question_groups) as questions
from public.osm_disciplines d
order by d.discipline, d.content_key;

commit;
