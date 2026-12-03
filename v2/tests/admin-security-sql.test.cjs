'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const migration = readFileSync(path.join(__dirname, '../sql/admin-security.sql'), 'utf8');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const admin=id(1), student=id(2), pending=id(3);
const adminSession=id(11), studentSession=id(12), pendingSession=id(13), secondSession=id(14), expired=id(15);

const baseline = `
  create role anon;
  create role authenticated;
  create schema auth;
  create schema osm_private;
  grant usage on schema auth, osm_private to authenticated;
  create function auth.jwt() returns jsonb language sql stable
  as $$ select coalesce(nullif(current_setting('test.jwt', true), '')::jsonb, '{}'::jsonb) $$;
  create function auth.uid() returns uuid language sql stable
  as $$ select (auth.jwt()->>'sub')::uuid $$;
  create table auth.users (id uuid primary key,last_sign_in_at timestamptz);
  create table auth.sessions (
    id uuid primary key,user_id uuid not null,created_at timestamptz default now(),
    refreshed_at timestamp,not_after timestamptz,user_agent text,ip inet,aal text
  );
  create table auth.mfa_factors (user_id uuid,factor_type text,status text);
  create table osm_private.session_devices (session_id uuid primary key,label text);
  create table osm_private.revoked_sessions (session_id uuid primary key references auth.sessions(id));
  create table public.osm_admins (user_id uuid primary key);
  create table public.osm_requests (user_id uuid primary key,status text);
  create table public.osm_disciplines (content_key text primary key,available boolean);
  create table public.osm_archive (archive_id uuid primary key);
  alter table osm_requests enable row level security;
  alter table osm_disciplines enable row level security;
  alter table osm_archive enable row level security;
  grant select on osm_requests,osm_disciplines,osm_archive to authenticated;
  grant update (status) on osm_requests to authenticated;
  create function osm_private.session_allowed() returns boolean
  language sql stable security definer set search_path='' as $$
    select exists (
      select 1 from auth.sessions s
      where s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid()
        and (s.not_after is null or s.not_after>now())
        and not exists(select 1 from osm_private.revoked_sessions r where r.session_id=s.id)
    )
  $$;
  create function public.osm_session_allowed() returns boolean language sql stable security definer
    set search_path='' as $$ select osm_private.session_allowed() $$;
  create function osm_private.is_approved_admin() returns boolean
  language sql stable security definer set search_path='' as $$
    select exists(select 1 from public.osm_admins a join public.osm_requests r using(user_id)
                  where a.user_id=auth.uid() and r.status='approved')
  $$;
  create function osm_private.require_admin() returns void
  language plpgsql security definer set search_path='' as $$
    begin
      if not osm_private.session_allowed() or not osm_private.is_approved_admin() then
        raise exception 'Acesso administrativo obrigatório' using errcode='42501';
      end if;
    end
  $$;
  create function osm_private.access_details(p_user uuid)
  returns table (
    session_id uuid,device text,user_agent text,ip text,created_at timestamptz,last_refresh timestamptz,
    last_sign_in timestamptz,aal text,is_current boolean,revoked boolean,expired boolean
  ) language plpgsql stable security definer set search_path='' as $$
    begin perform osm_private.require_admin(); end
  $$;
  revoke all on function osm_private.session_allowed(), osm_private.is_approved_admin(), osm_private.require_admin(),
    osm_private.access_details(uuid) from public;
  grant execute on function osm_private.session_allowed(), osm_private.is_approved_admin(),
    osm_private.access_details(uuid) to authenticated;
  create policy active_session_required on osm_requests as restrictive to authenticated
    using ((select osm_private.session_allowed())) with check ((select osm_private.session_allowed()));
  create policy active_session_required on osm_disciplines as restrictive to authenticated
    using ((select osm_private.session_allowed()));
  create policy active_session_required on osm_archive as restrictive to authenticated
    using ((select osm_private.session_allowed()));
  create policy requests_read on osm_requests for select to authenticated
    using (user_id=(select auth.uid()) or (select osm_private.is_approved_admin()));
  create policy requests_admin_update on osm_requests for update to authenticated
    using ((select osm_private.is_approved_admin()) and user_id<>(select auth.uid()))
    with check ((select osm_private.is_approved_admin()) and user_id<>(select auth.uid()));
  create policy disciplines_approved_read on osm_disciplines for select to authenticated
    using (available);
  create policy archive_admin_read on osm_archive for select to authenticated
    using ((select osm_private.is_approved_admin()));

  insert into auth.users (id) values ('${admin}'),('${student}'),('${pending}');
  insert into auth.sessions (id,user_id,not_after,refreshed_at,user_agent,ip,aal) values
    ('${adminSession}','${admin}',null,'2026-01-01 08:00:00','Navegador de teste','192.0.2.10','aal1'),
    ('${studentSession}','${student}',null,null,'Navegador de teste',null,'aal1'),
    ('${pendingSession}','${pending}',null,null,null,null,'aal1'),
    ('${secondSession}','${student}',null,null,null,null,'aal1'),
    ('${expired}','${student}',now()-interval '1 hour',null,null,null,'aal1');
  insert into osm_admins values ('${admin}');
  insert into osm_requests values ('${admin}','approved'),('${student}','approved'),('${pending}','pending');
  insert into osm_disciplines values ('ativa',true),('arquivada',false);
  insert into osm_archive values ('${id(21)}');
  insert into osm_private.session_devices values ('${studentSession}','Navegador de teste');
`;

test('PostgreSQL 17 — controle de sessão e MFA administrativo preparado sem ativação', async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  const rows=async(sql,parameters=[]) => (await db.query(sql,parameters)).rows;
  const single=async(sql,parameters=[]) => (await rows(sql,parameters))[0];
  const auth=(user,session,aal='aal1') => rows("select set_config('test.jwt',$1,false)",[JSON.stringify({sub:user,session_id:session,aal})]);
  const canAdmin=async()=> (await single('select public.osm_admin_access_allowed() allowed')).allowed;
  const deny=error=>error.code==='42501';

  await db.exec(baseline);
  await db.exec(migration);
  assert.ok((await single('show server_version_num')).server_version_num.startsWith('17'));

  await t.test('instalação mantém conta atual e não dá privilégios sobre a inscrição MFA', async()=>{
    assert.equal(Number((await single('select count(*) count from osm_private.admin_mfa_rollout')).count),0);
    await db.exec('set role authenticated');
    await auth(admin,adminSession);
    assert.equal(await canAdmin(),true);
    await assert.rejects(rows('select * from osm_private.admin_mfa_rollout'),deny);
    await assert.rejects(rows('select * from auth.mfa_factors'),deny);
    const [entry]=await rows('select * from osm_private.access_details($1)',[admin]);
    assert.equal(new Date(entry.last_refresh).toISOString(),'2026-01-01T08:00:00.000Z');
    await db.exec('set role anon');
    await assert.rejects(rows('select public.osm_admin_access_allowed()'),deny);
    await assert.rejects(rows('select * from public.osm_own_sessions()'),deny);
    await db.exec('reset role');
  });

  await t.test('etapa opt-in exige sessão AAL2 e fator verificado no servidor', async()=>{
    await rows("insert into auth.mfa_factors values ($1,'totp','verified'),($1,'totp','verified')",[admin]);
    await rows('insert into osm_private.admin_mfa_rollout values ($1,now())',[admin]);
    await db.exec('set role authenticated');
    await auth(admin,adminSession,'aal1');
    assert.equal(await canAdmin(),false);
    await assert.rejects(rows('select * from osm_private.access_details($1)',[admin]),deny);
    await assert.rejects(rows('select * from public.osm_own_sessions()'),deny);
    assert.equal((await rows('select * from osm_archive')).length,0);
    assert.deepEqual((await rows('select content_key from osm_disciplines')).map(x=>x.content_key),['ativa']);
    assert.deepEqual((await rows('select user_id from osm_requests')).map(x=>x.user_id),[admin]);
    assert.equal((await rows("update osm_requests set status='blocked' where user_id=$1 returning user_id",[student])).length,0);

    await auth(admin,adminSession,'aal2');
    assert.equal(await canAdmin(),true);
    assert.equal((await rows('select * from osm_archive')).length,1);
    assert.equal((await rows('select * from osm_disciplines')).length,2);
    assert.equal((await rows('select * from osm_requests')).length,3);
    assert.equal((await rows("update osm_requests set status='approved' where user_id=$1 returning user_id",[student])).length,1);
    await auth(admin,id(99),'aal2');
    assert.equal(await canAdmin(),false);
    await db.exec('reset role');
    await rows('delete from auth.mfa_factors where user_id=$1',[admin]);
    await db.exec('set role authenticated');
    await auth(admin,adminSession,'aal2');
    assert.equal(await canAdmin(),false);
    await db.exec('reset role');
  });

  await t.test('sessões pessoais só afetam sessões próprias de contas aprovadas', async()=>{
    await db.exec('set role authenticated');
    await auth(pending,pendingSession);
    await assert.rejects(rows('select * from public.osm_own_sessions()'),deny);
    await assert.rejects(rows('select public.osm_revoke_own_session($1)',[studentSession]),deny);
    await auth(student,studentSession);
    assert.equal(await canAdmin(),false);
    const sessions=await rows('select * from public.osm_own_sessions()');
    assert.deepEqual(sessions.map(s=>s.session_id),[studentSession,secondSession]);
    assert.equal(sessions[0].is_current,true);
    assert.ok(!Object.hasOwn(sessions[0],'ip'));
    const revoke=async session=> (await single('select public.osm_revoke_own_session($1) revoked',[session])).revoked;
    for(const unrelated of [adminSession,studentSession,expired,null])assert.equal(await revoke(unrelated),false);
    assert.equal(await revoke(secondSession),true);
    assert.equal(await revoke(secondSession),true);
    assert.deepEqual((await rows('select session_id from public.osm_own_sessions()')).map(s=>s.session_id),[studentSession]);
    await auth(student,secondSession);
    await assert.rejects(rows('select * from public.osm_own_sessions()'),deny);
    assert.equal((await rows('select * from public.osm_disciplines')).length,0);
    await db.exec('reset role');
  });
});


test('PostgreSQL 17 integrado protege sincronização e leitura quando a conta já tem TOTP',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  const sql=name=>readFileSync(path.join(__dirname,'../sql',name),'utf8');
  for(const script of [baseline,migration,sql('progress-sync.sql'),sql('progress-sync-auth.sql')])await db.exec(script);
  const rows=async(statement,params=[])=>(await db.query(statement,params)).rows;
  const auth=(user,session,aal='aal1')=>rows("select set_config('test.jwt',$1,false)",
    [JSON.stringify({sub:user,session_id:session,aal})]);
  const pull=async ()=>(await rows("select osm_sync_study_progress('ativa',0) as progress"))[0].progress;
  await db.exec('set role authenticated');
  await auth(student,studentSession);
  await rows("select osm_sync_study_progress('ativa',0,$1)",[{'note:chapter':'nota de teste'}]);
  assert.equal((await pull()).generation,1);
  await db.exec('reset role;revoke usage on schema osm_private from authenticated');
  await rows("insert into auth.mfa_factors values ($1,'totp','verified')",[student]);
  await db.exec('set role authenticated');
  await auth(student,studentSession);
  await assert.rejects(pull,{code:'42501'});
  assert.equal((await rows('select * from osm_study_progress')).length,0);
  await assert.rejects(rows("select osm_private.osm_sync_study_progress('ativa',0)"),{code:'42501'});
  // O esquema privado existe e a política pode chamar o helper sem expô-lo na API.
  await auth(student,studentSession,'aal2');
  assert.equal((await pull()).document['note:chapter'],'nota de teste');
  assert.equal((await rows('select * from osm_study_progress')).length,1);
  await auth(admin,adminSession,'aal1');
  assert.equal((await pull()).generation,0);
  await auth(pending,pendingSession,'aal2');
  await assert.rejects(pull,{code:'42501'});
  await db.exec('reset role');
  await rows('insert into osm_private.revoked_sessions values ($1)',[studentSession]);
  await db.exec('set role authenticated');
  await auth(student,studentSession,'aal2');
  await assert.rejects(pull,{code:'42501'});
  assert.equal((await rows('select * from osm_study_progress')).length,0);
  await db.exec('reset role;'+sql('progress-sync-pause.sql'));
  await db.exec('set role authenticated');
  await auth(admin,adminSession);
  await assert.rejects(pull,{code:'42501'});
  await db.exec('reset role;'+sql('progress-sync-resume.sql'));
  await db.exec('set role authenticated');
  assert.equal((await pull()).generation,0);
});
