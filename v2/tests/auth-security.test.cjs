'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {after, before, test} = require('node:test');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const origin = 'https://study.invalid';
const sdk = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';

function mock(config) {
  const user = {id: 'isolated-uuid'};
  const ok = data => ({data, error:null});
  let signedIn = config.signedIn && !sessionStorage.getItem('mockSignedOut');
  let current = 'aal1', callback, pending;
  const verified = config.mfa ? [{id:'main',friendly_name:'Principal',factor_type:'totp',status:'verified'},
    {id:'backup',friendly_name:'Reserva',factor_type:'totp',status:'verified'}] : [];
  const other = {session_id:'other',device:'Navegador secundário',is_current:false};
  let ownSessions = [{session_id:'current',device:'Navegador atual',is_current:true}, other];
  const events = (name, value = null) => {
    const trace = JSON.parse(sessionStorage.getItem('mockEvents') || '[]');
    sessionStorage.setItem('mockEvents', JSON.stringify([...trace, [name, value]]));
  };
  const q = {id:'q1',module:0,stem:'Enunciado',topic:'Tema',why:'Explicação',correct:'A',options:['A','B','C','D','E']};
  const payload = {modules:[{id:0,title:'Estudos',intro:'Intro',source:'Fonte',review:[],questions:[q]}],
    simulations:[{id:0,title:'Simulado',questions:[{...q,id:'s1'}]}]};
  const discipline = {content_key:'discipline',discipline:'Disciplina sintética',revision:'r1',available:true,payload};
  window.supabase = {createClient(_url, _key, options) {
    events('flow', options.auth.flowType);
    return {
      auth:{
        async getUser(){return ok({user:signedIn ? user : null});},
        onAuthStateChange(fn){
          callback = fn;
          if(config.recovery && signedIn) setTimeout(()=>callback('PASSWORD_RECOVERY',{user}), 40);
        },
        async signInWithPassword(){signedIn=true;events('sign-in');return ok({session:{user}});},
        async signOut({scope}){
          events('sign-out',scope);
          if(window.mockLogoutFailure)return {data:null,error:{code:'test_failure'}};
          signedIn=false;
          sessionStorage.setItem('mockSignedOut','1');
          callback?.('SIGNED_OUT');
          return ok(null);
        },
        async resetPasswordForEmail(_email,{redirectTo}){
          events('reset',redirectTo);
          return {error:{code:'simulated_response'}};
        },
        async updateUser({password}){
          events('update-password',password.length);
          return ok({user});
        },
        mfa:{
          async getAuthenticatorAssuranceLevel(){
            return ok({currentLevel:current,nextLevel:verified.length ? 'aal2' : 'aal1'});
          },
          async listFactors(){return ok({totp:verified,all:pending ? [...verified,pending] : verified});},
          async enroll({factorType,friendlyName}){
            events('enroll',factorType);
            pending={id:'new',friendly_name:friendlyName,factor_type:'totp',status:'unverified'};
            return ok({id:pending.id,totp:{secret:'CHAVE-FICTICIA-APENAS-NO-TESTE'}});
          },
          async challengeAndVerify({factorId,code}){
            events('verify',factorId);
            if(code!=='123456') return {data:null,error:{code:'mfa_verification_failed'}};
            if(pending?.id===factorId){verified.push({...pending,status:'verified'});pending=null;}
            current='aal2';
            callback?.('MFA_CHALLENGE_VERIFIED',{user});
            return ok({});
          },
          async unenroll({factorId}){
            events('unenroll',factorId);
            if(pending?.id===factorId)pending=null;
            return ok({});
          },
        }
      },
      async rpc(name,args){
        events(name,args||null);
        if(name==='osm_session_allowed') return ok(!config.revoked&&!sessionStorage.getItem('mockRevoked'));
        if(name==='osm_sync_study_progress'){
          if(window.mockProgressHold)await new Promise(resolve=>{window.releaseMockProgress=resolve;});
          return ok({generation:0,at:null,document:null,accepted:false});
        }
        if(name==='osm_admin_access_allowed'){
          if(config.adminError)return {data:null,error:{code:config.adminError}};
          return ok(config.role==='admin' && config.serverAdmin!==false);
        }
        if(name==='osm_own_sessions')return ok(ownSessions);
        if(name==='osm_revoke_own_session'){
          ownSessions=ownSessions.filter(s=>s.session_id!==args.p_session);return ok(true);
        }
        return ok(true);
      },
      from(table){
        let fields;
        const response=()=>{
          events('select:'+table,fields);
          if(table==='osm_admins')return ok(config.role==='admin' ? {user_id:user.id} : null);
          if(table==='osm_requests')return ok({name:'Conta de teste',status:config.role==='pending'?'pending':'approved'});
          if(table==='osm_disciplines')return fields.startsWith('payload')?ok(discipline):ok([discipline]);
          return ok([]);
        };
        const chain={
          select(f){fields=f;return chain;},eq(){return chain;},order(){return chain;},
          single(){return Promise.resolve(response());},maybeSingle(){return chain.single();},
          then(yes,no){return chain.single().then(yes,no);},
        };
        return chain;
      }
    };
  }};
}

let browser;
before(async()=>{
  browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    headless:true,args:['--disable-background-networking','--no-sandbox'],
  });
});
after(()=>browser?.close());

async function launch(t, config, suffix='') {
  const context=await browser.newContext({offline:true,serviceWorkers:'block'});
  t.after(()=>context.close());
  const unexpected=[], errors=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin&&url.pathname==='/v2/')return route.fulfill({
      contentType:'text/html; charset=utf-8',body:html.replace(/ integrity="[^"]+"/,''),
    });
    if(url.origin===origin&&['/v2/content-validation.js','/v2/auth-security.js','/v2/progress-backup.js','/v2/progress-identity.js','/v2/progress-state.js','/v2/progress-sync.js'].includes(url.pathname)){
      return route.fulfill({contentType:'application/javascript',body:readFileSync(path.join(root,path.basename(url.pathname)))});
    }
    if(url.href===sdk)return route.fulfill({contentType:'application/javascript',
      body:'('+mock.toString()+')('+JSON.stringify(config)+');'});
    unexpected.push(url.href);
    return route.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>{assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);});
  await page.goto(origin+'/v2/'+suffix);
  return page;
}

const trace = page => page.evaluate(()=>JSON.parse(sessionStorage.getItem('mockEvents') || '[]'));
const heading = (page, title) => page.getByRole('heading',{name:title,exact:true});
async function menu(page, selector) {
  await page.locator('.site-menu summary').click();
  await page.locator(selector).click();
}

test('AAL1 sem cadastro continua atendendo a conta administrativa atual', async t=>{
  const page=await launch(t,{role:'admin',signedIn:true});
  await heading(page,'Olá, Conta!').waitFor();
  await page.locator('.site-menu summary').click();
  assert.equal(await page.locator('#admin-open').isVisible(),true);
  assert.ok((await trace(page)).some(([name])=>name==='osm_admin_access_allowed'));
});

test('a autorização booleana do servidor controla os dois acessos administrativos', async t=>{
  const page=await launch(t,{role:'admin',signedIn:true,serverAdmin:false});
  await heading(page,'Olá, Conta!').waitFor();
  assert.ok(await page.locator('#admin-open').getAttribute('hidden')!==null);
  assert.ok(await page.locator('#content-open').getAttribute('hidden')!==null);
});

test('somente RPC ausente preserva a compatibilidade com a versão anterior do servidor', async t=>{
  const older=await launch(t,{role:'admin',signedIn:true,adminError:'PGRST202'});
  await heading(older,'Olá, Conta!').waitFor();
  assert.equal(await older.locator('#admin-open').getAttribute('hidden'),null);
  const failed=await launch(t,{role:'admin',signedIn:true,adminError:'42883'});
  await heading(failed,'Não foi possível verificar o acesso').waitFor();
  assert.ok(await failed.locator('#admin-open').getAttribute('hidden')!==null);
});

test('login com TOTP impede inicialização até verificar o fator de reserva', async t=>{
  const page=await launch(t,{role:'admin',mfa:true});
  await page.locator('#email').fill('teste@example.invalid');
  await page.locator('#password').fill('senha-apenas-no-teste');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await heading(page,'Confirme o segundo fator').waitFor();
  assert.equal(await page.evaluate(()=>!!window.OSM_DATA),false);
  assert.ok(!(await trace(page)).some(([name])=>name==='osm_request_access'||name==='osm_sync_study_progress'));
  await page.locator('#totp-factor').selectOption('backup');
  await page.locator('#totp-code').fill('654321');
  await page.getByRole('button',{name:'Confirmar código'}).click();
  await page.getByText(/Código inválido, expirado/).waitFor();
  await page.locator('#totp-code').fill('123456');
  await page.getByRole('button',{name:'Confirmar código'}).click();
  await heading(page,'Olá, Conta!').waitFor();
  assert.ok((await trace(page)).some(([name,value])=>name==='verify'&&value==='backup'));
  await page.context().setOffline(false);
  await page.waitForFunction(()=>typeof progress==='object');
  await page.evaluate(()=>progress.run());
  await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('mockEvents')).some(([name])=>name==='osm_sync_study_progress'));
});

test('cadastro voluntário remove a chave do DOM após confirmar e preserva o último fator', async t=>{
  const page=await launch(t,{role:'admin',signedIn:true});
  await heading(page,'Olá, Conta!').waitFor();
  await menu(page,'#account-security-open');
  await page.locator('#totp-name').fill('Autenticador de teste');
  await page.getByRole('button',{name:'Adicionar autenticador'}).click();
  await page.getByText('CHAVE-FICTICIA-APENAS-NO-TESTE').waitFor();
  await page.locator('#totp-code').fill('123456');
  await page.getByRole('button',{name:'Verificar e ativar'}).click();
  await page.getByText('1 autenticador(es) verificado(s).').waitFor();
  assert.equal(await page.getByText('CHAVE-FICTICIA-APENAS-NO-TESTE').count(),0);
  assert.equal(await page.getByRole('button',{name:'Remover autenticador'}).count(),0);
  const saved=await page.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  assert.ok(!saved.includes('CHAVE-FICTICIA-APENAS-NO-TESTE'));
});

test('recuperação usa PKCE, mensagem neutra e destino fixo na V2', async t=>{
  const page=await launch(t,{role:'student'});
  await page.getByRole('button',{name:'Esqueci a senha'}).click();
  await page.locator('#reset-email').fill('teste@example.invalid');
  await page.getByRole('button',{name:'Solicitar link de recuperação'}).click();
  await page.getByText(/Se a conta puder receber/).waitFor();
  const events=await trace(page);
  assert.ok(events.some(([name,value])=>name==='flow'&&value==='pkce'));
  assert.ok(events.some(([name,value])=>name==='reset'&&value===origin+'/v2/?recuperar=1'));
});

test('marcador de recuperação sem evento do Auth não autoriza troca nem libera conteúdo', async t=>{
  const page=await launch(t,{role:'admin',signedIn:true},'?recuperar=1&code=callback-de-teste');
  await page.getByText(/O link de recuperação está inválido/).waitFor();
  assert.equal(await page.locator('#new-password').count(),0);
  assert.equal(await page.evaluate(()=>!!window.OSM_DATA),false);
});

test('o evento PKCE recebido após a checagem inicial abre o formulário de senha', async t=>{
  const page=await launch(t,{role:'student',signedIn:true,recovery:true},'?recuperar=1&code=callback-de-teste');
  await page.locator('#new-password').waitFor();
  await page.locator('#new-password').fill('Senha-ficticia-de-teste');
  await page.locator('#confirm-password').fill('Confirmacao-diferente');
  await page.getByRole('button',{name:'Salvar nova senha'}).click();
  await page.getByText(/As senhas devem coincidir/).waitFor();
  assert.ok(!(await trace(page)).some(([name])=>name==='update-password'));
});

test('recuperação confirmada exige TOTP e encerra as sessões ao atualizar a senha', async t=>{
  const page=await launch(t,{role:'admin',signedIn:true,recovery:true,mfa:true},'?recuperar=1&code=callback-de-teste');
  await heading(page,'Confirme o segundo fator').waitFor();
  await page.locator('#totp-code').fill('123456');
  await page.getByRole('button',{name:'Confirmar código'}).click();
  await heading(page,'Redefinir senha').waitFor();
  assert.equal(await page.evaluate(()=>!!window.OSM_DATA),false);
  await page.locator('#new-password').fill('Senha-isolada-de-teste');
  await page.locator('#confirm-password').fill('Senha-isolada-de-teste');
  await page.getByRole('button',{name:'Salvar nova senha'}).click();
  await page.waitForURL(origin+'/v2/');
  await heading(page,'Entrar na plataforma').waitFor();
  const events=await trace(page);
  assert.ok(events.some(([name])=>name==='update-password'));
  assert.ok(events.some(([name,value])=>name==='sign-out'&&value==='global'));
  assert.ok(!events.some(([name])=>name==='osm_request_access'));
});

test('controle de sessões protege a atual e revoga somente a outra selecionada', async t=>{
  const page=await launch(t,{role:'student',signedIn:true});
  await heading(page,'Olá, Conta!').waitFor();
  await menu(page,'#account-security-open');
  await page.getByText('Sessão atual',{exact:true}).waitFor();
  const controls=page.getByRole('button',{name:'Encerrar acesso à V2'});
  assert.equal(await controls.count(),1);
  page.once('dialog',dialog=>dialog.accept());
  await controls.click();
  await page.getByText('Navegador secundário').waitFor({state:'detached'});
  const calls=(await trace(page)).filter(([name])=>name==='osm_revoke_own_session');
  assert.deepEqual(calls,[['osm_revoke_own_session',{p_session:'other'}]]);
});

test('sessão já revogada encerra acesso e não busca o catálogo', async t=>{
  const page=await launch(t,{role:'admin',signedIn:true,revoked:true});
  await heading(page,'Entrar na plataforma').waitFor();
  const events=await trace(page);
  assert.ok(events.some(([name,value])=>name==='sign-out'&&value==='local'));
  assert.ok(!events.some(([name])=>name==='select:osm_disciplines'));
});


test('uma revogação fecha a sincronização aberta mesmo com erro no logout do Auth',async t=>{
  const page=await launch(t,{role:'student',signedIn:true});
  await heading(page,'Olá, Conta!').waitFor();
  await page.waitForFunction(()=>typeof progress==='object');
  await page.context().setOffline(false);
  await page.evaluate(()=>{window.mockProgressHold=true;void progress.run();});
  await page.waitForFunction(()=>typeof window.releaseMockProgress==='function');
  const navigated=page.waitForEvent('framenavigated');
  await page.evaluate(()=>{
    sessionStorage.setItem('mockRevoked','1');
    window.mockLogoutFailure=true;
    window.dispatchEvent(new Event('online'));
  });
  await navigated;
  await heading(page,'Entrar na plataforma').waitFor();
  const records=await trace(page);
  assert.equal(records.filter(([name])=>name==='osm_sync_study_progress').length,1);
  assert.equal(await page.evaluate(()=>Boolean(window.OSM_DATA)),false);
});
