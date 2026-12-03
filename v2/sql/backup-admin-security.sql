-- Gerador de reversão. Execute antes de admin-security.sql na conexão V2 conferida.
-- Use psql -X -qAt -v ON_ERROR_STOP=1 para guardar a única célula resultante.
begin isolation level repeatable read read only;
set local search_path = pg_catalog, public;

do $preflight$
begin
  if to_regclass('osm_private.admin_mfa_rollout') is not null then
    raise exception 'A migração já está instalada. Preserve o backup obtido antes da instalação.';
  end if;
  if (
    select count(*) from pg_catalog.pg_policies
    where schemaname = 'public' and qual is not null
      and (tablename, policyname) in (
        ('osm_archive', 'archive_admin_read'),
        ('osm_disciplines', 'disciplines_approved_read')
      )
  ) <> 2 then
    raise exception 'As duas políticas da V2 são necessárias para gerar a reversão.';
  end if;
end;
$preflight$;

with signatures(signature, ord) as (
  values ('osm_private.is_approved_admin()', 1),
         ('osm_private.require_admin()', 2),
         ('osm_private.access_details(uuid)', 3)
), definitions as (
  select string_agg(rtrim(pg_catalog.pg_get_functiondef(signature::regprocedure), E' \r\n\t;')
                    || ';', E'\n\n' order by ord) as ddl
  from signatures
), policies as (
  select string_agg(format('alter policy %I on %I.%I using (%s);', policyname, schemaname, tablename, qual),
                    E'\n' order by tablename, policyname) as ddl
  from pg_catalog.pg_policies
  where schemaname = 'public'
    and (tablename, policyname) in (
      ('osm_archive', 'archive_admin_read'),
      ('osm_disciplines', 'disciplines_approved_read')
    )
)
select $preamble$
-- Reversão da Missão 003.1 capturada antes da instalação.
-- Somente no projeto de origem e após autorização.
begin;
set local search_path = pg_catalog, public;

do $guard$
begin
  perform 'osm_private.is_approved_admin()'::regprocedure,
          'osm_private.require_admin()'::regprocedure,
          'osm_private.access_details(uuid)'::regprocedure;
  if to_regclass('osm_private.admin_mfa_rollout') is null then
    raise exception 'A migração não foi encontrada. Compare o estado com a captura anterior.';
  end if;
  lock table osm_private.admin_mfa_rollout in access exclusive mode;
  if exists (select 1 from osm_private.admin_mfa_rollout) then
    raise exception 'Há exigências de 2FA registradas. A reversão automática foi interrompida.';
  end if;
end;
$guard$;

$preamble$ || definitions.ddl || E'\n\n' || policies.ddl || $cleanup$

drop function if exists public.osm_admin_access_allowed();
drop function if exists public.osm_own_sessions();
drop function if exists public.osm_revoke_own_session(uuid);
drop function if exists osm_private.own_sessions();
drop function if exists osm_private.revoke_own_session(uuid);
drop function if exists osm_private.require_own_security();
drop table osm_private.admin_mfa_rollout;

commit;
$cleanup$ as sql_de_reversao
from definitions cross join policies;

commit;
