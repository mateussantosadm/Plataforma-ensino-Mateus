'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const root = path.resolve(__dirname,'..');
const load = name => readFileSync(path.join(root,name),'utf8');
const {sync,identity,adapter} = vm.runInNewContext(
  ['progress-sync.js','progress-identity.js','progress-state.js'].map(load).join('\n')+
  '\n({sync:OsmProgressSync,identity:OsmProgressIdentity,adapter:OsmProgressState})',
  {crypto,TextEncoder,structuredClone,setTimeout,clearTimeout});
const plain = data => JSON.parse(JSON.stringify(data));
function localStore() {
  const cache = new Map();
  return {
    getItem: key => cache.get(key) ?? null,
    setItem: (key,value) => cache.set(key,value),
    removeItem: key => cache.delete(key)
  };
}
function replica(exchange, data = {}, storage = localStore(), revision = 'a') {
  let working = structuredClone(data), connected = true, status;
  const settings = {storage,key:'progress',revision,exchange,suspend:true,
    visible:()=>true,online:()=>connected,snapshot:()=>structuredClone(working),
    project:next=>{working=plain(next);},paint:(label,at,issues)=>{status={label,at,issues:plain(issues)};}};
  const client = sync.make(settings);
  return {client,storage,setOnline:value=>{connected=value;},state:()=>working,status:()=>status,
    edit:(key,value)=>{working[key]=value;client.save();},
    delete:key=>{delete working[key];client.save();}};
}
function server() {
  let generation = 0, document = {}, calls = 0, fail = false;
  return {
    calls:()=>calls, loseAck:()=>{fail=true;},
    state:()=>document,
    exchange:async (g,data) => {
      calls++;
      const same = data && sync.packed(data) === sync.packed(document);
      const at = '2026-12-03T12:00:00Z';
      if(g !== generation)return {generation,at,document:structuredClone(document),accepted:!!same};
      if (!data || same) return {generation,at,document:null,accepted:!!same};
      document = plain(data); generation++;
      if(fail){fail=false;throw Error('conexão caiu após aceitar');}
      return {generation,at,document:null,accepted:true};
    }
  };
}

test('duas réplicas concorrentes preservam edições distintas e expõem edições conflitantes', async () => {
  const api=server(), a=replica(api.exchange), b=replica(api.exchange);
  a.edit('note:cap1','primeira'); b.edit('fav:q:item',true);
  await Promise.all([a.client.run(),b.client.run()]);
  await b.client.run(); await a.client.run();
  assert.deepEqual(api.state(),{'fav:q:item':true,'note:cap1':'primeira'});
  a.edit('note:cap1','A'); b.edit('note:cap1','B');
  await Promise.all([a.client.run(),b.client.run()]);
  assert.deepEqual(b.status().issues['note:cap1'],{local:'B',remote:'A'});
  await b.client.run(); assert.equal(api.state()['note:cap1'],'A');
  b.client.resolve('note:cap1',false);
  await b.client.run(); await a.client.run();
  assert.equal(a.state()['note:cap1'],'B');
});

test('offline, reinício após resposta perdida, remoção e cliente novo preservam o progresso', async () => {
  const api=server(), a=replica(api.exchange);
  a.setOnline(false); a.edit('note:cap1','offline');
  await a.client.run(); assert.equal(api.calls(),0);
  a.setOnline(true); api.loseAck(); await a.client.run();
  assert.match(a.status().label,/Não foi possível/);
  const restarted=replica(api.exchange,a.state(),a.storage);
  await restarted.client.run();
  assert.equal(api.state()['note:cap1'],'offline');
  assert.equal(Object.keys(restarted.status().issues).length,0);
  restarted.delete('note:cap1'); await restarted.client.run();
  assert.equal(api.state()['note:cap1'],null);
  const oldLocal=replica(api.exchange,{'note:cap1':'cópia anterior'});
  await oldLocal.client.run();
  assert.deepEqual(oldLocal.status().issues['note:cap1'],{local:'cópia anterior',remote:null});
});

test('uma alteração feita durante a requisição continua pendente e a cota faz apenas leitura', async () => {
  const api=server();
  let allow, request;
  const ready = new Promise(resolve=>{request=resolve;});
  const gate = new Promise(resolve=>{allow=resolve;});
  let first=true;
  const a=replica(async (rev,data)=>{
    if(first){first=false;request();await gate;}
    return api.exchange(rev,data);
  });
  a.edit('note:cap1','enviado');
  const running=a.client.run(); await ready;
  a.edit('note:cap1','nova versão'); allow(); await running; await a.client.run();
  assert.equal(api.state()['note:cap1'],'nova versão');
  a.edit('note:cap2','a'.repeat(132000)); await a.client.run();
  assert.match(a.status().label,/Limite/);
  assert.equal(a.state()['note:cap2'].length,132000);
  assert.equal(api.state()['note:cap2'],undefined);
});

test('IDs mantêm o vínculo após reordenação e metadados mantêm após renomear', async () => {
  const unit={modules:[{title:'Disciplina',questions:[],study:{
    chapters:[{title:'Teoria'},{title:'Estudo'}],
    mapDiagrams:[{title:'Mapa',center:'Centro'},{title:'Segundo',center:'Centro'}]
  }}],simulations:[]};
  const deck=()=>[{id:'card-1',front:'O quê?'},{id:'card-2',front:'Por quê?'}];
  const ids=await identity.build(unit,deck);
  const renamed=await identity.annotate(unit,deck);
  renamed.modules[0].study.chapters.reverse();
  renamed.modules[0].study.chapters[0].title='Estudo atualizado';
  renamed.modules[0].study.mapDiagrams.reverse();
  const newIds=await identity.build(renamed,()=>[{id:'outro',front:'Por quê?'}]);
  assert.equal(ids.chapters.get('c:0:1'),newIds.chapters.get('c:0:0'));
  assert.equal(ids.maps.get('m:0:1'),newIds.maps.get('m:0:0'));
  assert.equal(ids.flash.get('card-2'),newIds.flash.get('outro'));
  await assert.rejects(identity.build(unit,()=>[{id:'a',front:'Duplicado'},{id:'b',front:'Duplicado'}]),/ambíguos/);
});

test('rascunho omite material e recupera resposta apenas contra o mesmo catálogo', () => {
  const q={id:'q1',stem:'enunciado',correct:'certa',options:['certa','errada'],module:0};
  const ids={chapters:new Map(),maps:new Map(),flash:new Map(),questions:new Map([['q1',q]]),questionIds:new Map([['q1','stable-question']])};
  const state=adapter.connect(ids,'r1');
  const sample={attemptId:'tentativa-1',type:'quiz',title:'Teste',origin:0,bankType:'quiz',bankOrigin:0,timed:false,mix:true,
    index:0,elapsed:10,questions:[{...q,options:['errada','certa']}],answers:{q1:'errada'},locked:{},flags:{}};
  const encoded=plain(state.stripDraft(sample));
  assert.doesNotMatch(JSON.stringify(encoded),/enunciado|certa|errada/);
  assert.equal(state.resumeDraft(encoded,1).answers.q1,'errada');
  assert.equal(state.resumeDraft(encoded,1).attemptId,'tentativa-1');
  assert.equal(adapter.connect(ids,'r2').resumeDraft(encoded,1),null);
  encoded.positions[0][1]=[0,0];
  assert.equal(state.resumeDraft(encoded,1),null);
});

test('PostgreSQL isolado aplica RLS, CAS, cota, sessão aprovada e pausa reversível', async t => {
  const db=new PGlite();
  t.after(()=>db.close());
  const id1='00000000-0000-4000-8000-000000000001',id2='00000000-0000-4000-8000-000000000002';
  await db.exec(`
    create role anon;create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create function public.osm_session_allowed() returns boolean language sql stable
      as $$ select current_setting('test.session',true) = 'active' $$;
    create table public.osm_requests(user_id uuid,status text);
    create table public.osm_disciplines(content_key text,available boolean);
    grant usage on schema auth to authenticated;
    grant select on public.osm_requests to authenticated;
    insert into auth.users values ('${id1}'),('${id2}');
    insert into public.osm_requests values ('${id1}','approved'),('${id2}','approved');
    insert into public.osm_disciplines values ('alpha',true),('beta',true),('archived',false);
  `);
  await db.exec(load('sql/progress-sync.sql'));
  await db.exec(load('sql/progress-sync-verify.sql'));
  const auth=async (id,session='active')=>{
    await db.exec("reset role; set role authenticated;");
    await db.query("select set_config('test.uid',$1,false),set_config('test.session',$2,false)",[id,session]);
  };
  const send=async (generation,document=null,discipline='alpha')=>{
    const res=await db.query('select public.osm_sync_study_progress($1,$2,$3) as result',[discipline,generation,document]);
    return res.rows[0].result;
  };
  await auth(id1);
  assert.equal((await send(0,{'note:chapter':'local'})).generation,1);
  assert.equal((await send(0,{'note:chapter':'cópia concorrente'})).accepted,false);
  assert.equal((await send(0)).document['note:chapter'],'local');
  assert.equal((await send(0,{'note:chapter':'local'})).accepted,true);
  await assert.rejects(send(1,{'note:chapter':'rápido'}),{code:'55000'});
  await assert.rejects(send(1,{'note:chapter':'x'.repeat(131072)}),{code:'22023'});
  await assert.rejects(send(1,{'note:chapter':{wrong:'type'}}),{code:'22023'});
  await assert.rejects(send(1,{'reader:unknown':{}}),{code:'22023'});
  await assert.rejects(send(1,{}),/Remoções devem ser registradas/);
  await assert.rejects(send(0,{},'archived'),{code:'22023'});
  await assert.rejects(db.exec("update public.osm_study_progress set document='{}'"),{code:'42501'});
  await auth(id2);
  assert.equal((await db.query('select * from public.osm_study_progress')).rows.length,0);
  assert.equal((await send(0)).generation,0);
  await auth(id1,'revoked');
  await assert.rejects(send(1),{code:'42501'});
  assert.equal((await db.query('select * from public.osm_study_progress')).rows.length,0);
  await db.exec("reset role;set role anon;");
  await assert.rejects(send(0),{code:'42501'});
  await db.exec("reset role;update public.osm_requests set status='pending' where user_id='"+id2+"'");
  await auth(id2);
  await assert.rejects(send(0),{code:'42501'});
  await db.exec('reset role;'+load('sql/progress-sync-pause.sql'));
  await auth(id1);
  await assert.rejects(send(1),{code:'42501'});
  await db.exec('reset role;'+load('sql/progress-sync-resume.sql'));
  await auth(id1);
  assert.equal((await send(0)).document['note:chapter'],'local');
});

test('rajada agrupa gravações e ciclo ocioso consulta só a geração', async t => {
  let time=0, token=0;
  const timers = new Map(), storage=localStore(), api=server(), sends=[];
  let local={};
  const client=sync.make({storage,key:'perf',revision:'a',snapshot:()=>structuredClone(local),
    project:value=>{local=plain(value);},paint:()=>{},online:()=>true,visible:()=>true,
    now:()=>time,delay:(callback,wait)=>{const id=++token;timers.set(id,{callback,due:time+wait});return id;},
    cancel:id=>timers.delete(id),exchange:async (generation,data)=>{sends.push(data);return api.exchange(generation,data);}});
  const tick=async()=>{
    const [id,{callback,due}]=[...timers.entries()].sort((a,b)=>a[1].due-b[1].due)[0];
    timers.delete(id);time=due;callback();await new Promise(resolve=>setImmediate(resolve));
  };
  await tick();
  const start=performance.now();
  for(let i=0;i<30;i++){
    local['note:'+i]='x'.repeat(3000);
    client.save();
  }
  assert.equal(sends.length,1);
  await tick();
  assert.equal(sends.length,2);
  assert.equal(Object.keys(sends[1]).length,30);
  assert.ok(Buffer.byteLength(JSON.stringify(sends[1]))>90000);
  const elapsed=Math.round(performance.now()-start);
  await tick();
  assert.equal(sends.length,3);
  assert.equal(sends[2],null);
  client.stop();
  t.diagnostic('Rajada de 30 alterações e 90 KiB em '+elapsed+' ms localmente, uma gravação; o ciclo ocioso enviou apenas a geração.');
});

test('resposta inválida e projeção interrompida preservam a cópia pendente e sua geração', async () => {
  const storage=localStore();
  let working={'note:chapter':'nota original'};
  let state={generation:1,document:{'note:chapter':{wrong:true}},accepted:false,at:null};
  let fail=true, label;
  const identities={chapters:new Map(),maps:new Map(),flash:new Map(),questions:new Map(),questionIds:new Map()};
  const validator=adapter.connect(identities,'a');
  const client=sync.make({storage,key:'study',revision:'a',suspend:true,online:()=>true,visible:()=>true,
    validate:data=>validator.validIncoming(data,0),exchange:async()=>state,snapshot:()=>working,
    project:value=>{if(fail)throw Error('quota');working=plain(value);},paint:text=>{label=text;}});
  await client.run();
  assert.equal(JSON.parse(storage.getItem('study')).generation,0);
  assert.equal(working['note:chapter'],'nota original');
  assert.match(label,/Não foi possível/);
  state={generation:1,document:{'done:chapter':true},accepted:false,at:null};
  await client.run();
  assert.equal(JSON.parse(storage.getItem('study')).generation,0);
  fail=false;
  await client.run();
  assert.equal(JSON.parse(storage.getItem('study')).generation,1);
  assert.deepEqual(working,{'note:chapter':'nota original','done:chapter':true});
  state={generation:2,document:{},accepted:false,at:null};
  await client.run();
  assert.equal(JSON.parse(storage.getItem('study')).generation,1);
  assert.deepEqual(working,{'note:chapter':'nota original','done:chapter':true});
});
