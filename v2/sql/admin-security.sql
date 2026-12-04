-- V2. Aplicar somente após homologação e autorização. Nenhuma conta é ativada para MFA.
begin;

-- A substituição pressupõe as funções da V2 e preserva seus privilégios existentes.
do $preflight$
begin
  perform 'osm_private.is_approved_admin()'::regprocedure,
          'osm_private.require_admin()'::regprocedure,
          'osm_private.access_details(uuid)'::regprocedure;
end;
$preflight$;

create table osm_private.admin_mfa_rollout (
  user_id uuid primary key references public.osm_admins(user_id) on delete cascade,
  recovery_validated_at timestamptz not null
);
alter table osm_private.admin_mfa_rollout enable row level security;
revoke all on osm_private.admin_mfa_rollout from public, anon, authenticated;

-- A sessão deve existir no Auth e a autorização e o nível vêm do servidor.
-- Sem inscrição explícita na tabela privada, mantém a regra administrativa anterior.
create or replace function osm_private.is_approved_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $function$
  select osm_private.session_allowed()
     and exists (
       select 1 from public.osm_admins a
       join public.osm_requests r using (user_id)
       where a.user_id = auth.uid() and r.status = 'approved'
     )
     and (
       not exists (select 1 from osm_private.admin_mfa_rollout where user_id = auth.uid())
       or (
         coalesce(auth.jwt() ->> 'aal' = 'aal2', false)
         and exists (
           select 1 from auth.mfa_factors f
           where f.user_id = auth.uid() and f.factor_type = 'totp' and f.status = 'verified'
         )
       )
     )
$function$;

create or replace function osm_private.require_admin()
returns void
language plpgsql security definer
set search_path = ''
as $function$
begin
  if not osm_private.is_approved_admin() then
    raise exception 'Acesso administrativo não autorizado.' using errcode = '42501';
  end if;
end;
$function$;

-- As políticas de solicitações já usam is_approved_admin, diretamente ou via can_update_request.
alter policy archive_admin_read on public.osm_archive
  using ((select osm_private.is_approved_admin()));
alter policy disciplines_approved_read on public.osm_disciplines
  using (
    (available and exists (
      select 1 from public.osm_requests r
      where r.user_id = (select auth.uid()) and r.status = 'approved'
    ))
    or (select osm_private.is_approved_admin())
  );

create function public.osm_admin_access_allowed()
returns boolean
language sql stable security invoker
set search_path = ''
as $function$
  select osm_private.is_approved_admin()
$function$;
revoke all on function public.osm_admin_access_allowed() from public, anon, authenticated;
grant execute on function public.osm_admin_access_allowed() to authenticated;

-- Corrige o campo exibido como renovação, preservando a assinatura e a autorização da RPC.
create or replace function osm_private.access_details(p_user uuid)
returns table (
  session_id uuid, device text, user_agent text, ip text,
  created_at timestamptz, last_refresh timestamptz, last_sign_in timestamptz,
  aal text, is_current boolean, revoked boolean, expired boolean
)
language plpgsql stable security definer
set search_path = ''
as $function$
begin
  perform osm_private.require_admin();
  return query
  select s.id, coalesce(d.label, 'Aparelho não identificado'), s.user_agent, host(s.ip),
         s.created_at, s.refreshed_at at time zone 'UTC', u.last_sign_in_at, s.aal::text,
         s.id::text = auth.jwt() ->> 'session_id', r.session_id is not null,
         s.not_after is not null and s.not_after <= now()
  from auth.sessions s
  join auth.users u on u.id = s.user_id
  left join osm_private.session_devices d on d.session_id = s.id
  left join osm_private.revoked_sessions r on r.session_id = s.id
  where s.user_id = p_user
  order by s.created_at desc limit 100;
end;
$function$;

-- Acesso pessoal. Nenhuma RPC pública recebe o identificador de outro usuário.
create function osm_private.require_own_security()
returns void
language plpgsql stable security invoker
set search_path = ''
as $function$
begin
  if not osm_private.session_allowed() or not exists (
    select 1 from public.osm_requests where user_id = auth.uid() and status = 'approved'
  ) then
    raise exception 'Sessão aprovada obrigatória.' using errcode = '42501';
  end if;
  if auth.jwt() ->> 'aal' is distinct from 'aal2' and exists (
    select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'
  ) then
    raise exception 'Confirme o segundo fator para gerenciar sessões.' using errcode = '42501';
  end if;
end;
$function$;
revoke all on function osm_private.require_own_security() from public, anon, authenticated;

create function osm_private.own_sessions()
returns table (
  session_id uuid, device text, user_agent text, created_at timestamptz,
  last_refresh timestamptz, is_current boolean
)
language plpgsql stable security definer
set search_path = ''
as $function$
begin
  perform osm_private.require_own_security();
  return query
  select s.id, d.label, s.user_agent, s.created_at,
         s.refreshed_at at time zone 'UTC', s.id::text = auth.jwt() ->> 'session_id'
  from auth.sessions s
  left join osm_private.session_devices d on d.session_id = s.id
  where s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > now())
    and not exists (select 1 from osm_private.revoked_sessions r where r.session_id = s.id)
  order by (s.id::text = auth.jwt() ->> 'session_id') desc, s.created_at desc
  limit 100;
end;
$function$;

create function osm_private.revoke_own_session(p_session uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $function$
begin
  perform osm_private.require_own_security();
  if p_session is null or p_session::text = auth.jwt() ->> 'session_id' then
    return false;
  end if;
  perform 1 from auth.sessions
  where id = p_session and user_id = auth.uid() and (not_after is null or not_after > now())
  for update;
  if not found then return false; end if;
  insert into osm_private.revoked_sessions (session_id) values (p_session) on conflict do nothing;
  return true;
end;
$function$;

create function public.osm_own_sessions()
returns table (
  session_id uuid, device text, user_agent text, created_at timestamptz,
  last_refresh timestamptz, is_current boolean
)
language sql stable security invoker
set search_path = ''
as $function$
  select * from osm_private.own_sessions()
$function$;

create function public.osm_revoke_own_session(p_session uuid)
returns boolean
language sql security invoker
set search_path = ''
as $function$
  select osm_private.revoke_own_session(p_session)
$function$;

revoke all on function osm_private.own_sessions(), osm_private.revoke_own_session(uuid),
  public.osm_own_sessions(), public.osm_revoke_own_session(uuid) from public, anon, authenticated;
grant execute on function osm_private.own_sessions(), osm_private.revoke_own_session(uuid),
  public.osm_own_sessions(), public.osm_revoke_own_session(uuid) to authenticated;

commit;
