'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const {PGlite} = require('@electric-sql/pglite');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const validator = readFileSync(path.join(root, 'content-validation.js'), 'utf8');
const sql = readFileSync(path.join(root, 'sql/validate-imported-content.sql'), 'utf8');
const content = vm.runInNewContext(validator + '\nOsmContent', {TextEncoder});
const topic = "Preço 25% | 'análise' <em>como texto</em>";
const mapTitle = 'Mapa <em>como texto</em>';

function fixture(prefix, maps = [3, 2, 3, 2, 1, 2], chapters = [5, 4, 4, 4, 4, 4]) {
  const questions = (bank, group, count) => Array.from({length: count}, (_, i) => ({
    id: `${prefix}-${bank}-${group}-${i}`,
    module: bank === 'quiz' ? group : i % 6,
    stem: `Questão ${bank} / ${group + 1} / ${i + 1}`,
    topic, why: 'Justificativa sintética.', slide: '1', format: 'Questão objetiva',
    options: ['A', 'B', 'C', 'D', 'E'], correct: 'B',
  }));
  return {
    modules: maps.map((count, group) => ({
      id: group, title: `Módulo ${group + 1}`, intro: 'Introdução', source: 'Fonte sintética',
      questions: questions('quiz', group, 100),
      review: [{topic, items: [{text: 'Revisão em texto.', slide: '1'}]}],
      study: {
        title: `Módulo ${group + 1}`, recap: 'Resumo do módulo.',
        chapters: Array.from({length: chapters[group]}, (_, c) => ({
          title: `Capítulo ${c + 1}`, summary: 'Abertura.', topics: [topic],
          sections: Array.from({length: 3}, (_, s) => ({
            title: `Parte ${c + 1}.${s + 1}`, slide: '1', tip: 'Ponto de atenção.',
            paragraphs: [`Primeiro texto ${s + 1}.`, 'Segundo texto.', 'Terceiro texto.'],
          })),
        })),
        mindmap: [{label: 'Ideia', text: 'Síntese.'}],
        mapDiagrams: Array.from({length: count}, (_, m) => ({
          page: m + 1, title: m === 0 ? mapTitle : `Mapa ${m + 1}`, center: 'Centro',
          branches: Array.from({length: 6}, (_, b) => ({title: `Ramo ${m + 1}.${b + 1}`, points: ['Ponto.']})),
        })),
        comparison: {headers: ['Ideia', 'Critério'], rows: [['Linha', 'Valor']]},
        examTips: [{category: 'Conceito', title: 'Dica sintética', text: 'Texto da dica.'}],
      },
    })),
    simulations: Array.from({length: 4}, (_, i) => ({id: i, title: `Simulado ${i + 1}`, questions: questions('sim', i, 50)})),
  };
}

const first = fixture('alfa');
const second = fixture('beta', [2, 2, 2, 2, 2, 2], [4, 4, 4, 4, 4, 5]);
const invalidCases = [
  ['grupo nulo', p => {p.modules[0] = null;}, 'modules[1]'],
  ['grupos vazios', p => {p.simulations = [];}, 'simulations'],
  ['módulo com índice errado', p => {p.modules[1].id = 42;}, 'modules[2].id'],
  ['questão nula', p => {p.modules[0].questions[0] = null;}, 'modules[1].questions[1]'],
  ['questão repetida entre bancos', p => {p.simulations[0].questions[0].id = p.modules[0].questions[0].id;}, 'simulations[1].questions[1].id'],
  ['questão repetida com ID numérico e textual', p => {p.modules[0].questions[0].id = 42; p.simulations[0].questions[0].id = '42';}, 'simulations[1].questions[1].id'],
  ['identificador reservado', p => {p.modules[0].questions[0].id = 'constructor';}, 'modules[1].questions[1].id'],
  ['ID fora da faixa exata de inteiros', p => {p.modules[0].questions[0].id = 9007199254740992;}, 'modules[1].questions[1].id'],
  ['vínculo de módulo inválido', p => {p.modules[0].questions[0].module = 1;}, 'modules[1].questions[1].module'],
  ['vínculo de módulo textual', p => {p.simulations[0].questions[0].module = '0';}, 'simulations[1].questions[1].module'],
  ['gabarito fora das alternativas', p => {p.modules[0].questions[0].correct = 'F';}, 'modules[1].questions[1].correct'],
  ['alternativas repetidas', p => {p.modules[0].questions[0].options[4] = 'A';}, 'modules[1].questions[1].options'],
  ['alternativa em branco', p => {p.modules[0].questions[0].options[4] = ' \t';}, 'modules[1].questions[1].options[5]'],
  ['alternativa com apenas espaços Unicode', p => {p.modules[0].questions[0].options[4] = '\u00a0\u202f';}, 'modules[1].questions[1].options[5]'],
  ['revisão legada inválida', p => {p.modules[0].review[0].items[0].slide = {};}, 'modules[1].review[1].items[1].slide'],
  ['capítulo ausente', p => {p.modules[0].study.chapters = [];}, 'modules[1].study.chapters'],
  ['parágrafos ausentes', p => {delete p.modules[0].study.chapters[0].sections[0].paragraphs;}, 'modules[1].study.chapters[1].sections[1].paragraphs'],
  ['página textual', p => {p.modules[0].study.mapDiagrams[0].page = '1';}, 'modules[1].study.mapDiagrams[1].page'],
  ['página fracionária', p => {p.modules[0].study.mapDiagrams[0].page = 1.5;}, 'modules[1].study.mapDiagrams[1].page'],
  ['página zero', p => {p.modules[0].study.mapDiagrams[0].page = 0;}, 'modules[1].study.mapDiagrams[1].page'],
  ['mapa com ramos a mais', p => {p.modules[0].study.mapDiagrams[0].branches.push({title:'Extra',points:['Ponto']});}, 'modules[1].study.mapDiagrams[1].branches'],
  ['ramo sem pontos', p => {p.modules[0].study.mapDiagrams[0].branches[0].points = [];}, 'modules[1].study.mapDiagrams[1].branches[1].points'],
  ['quadro com largura inconsistente', p => {p.modules[0].study.comparison.rows[0].pop();}, 'modules[1].study.comparison.rows[1]'],
  ['quadro com célula não textual', p => {p.modules[0].study.comparison.rows[0][1] = {};}, 'modules[1].study.comparison.rows[1][2]'],
  ['dica sem texto', p => {delete p.modules[0].study.examTips[0].text;}, 'modules[1].study.examTips[1].text'],
];

function changed(mutate) {
  const payload = structuredClone(first);
  mutate(payload);
  return payload;
}

const packageJson = payload => JSON.stringify({discipline: 'Disciplina sintética', payload});

test('sintaxe, pacote direto, pacote envelopado e revisão legada', () => {
  for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
    if (script[1].trim()) new vm.Script(script[1]);
  }
  assert.equal(JSON.stringify(content.parseImport(JSON.stringify(first)).payload), JSON.stringify(first));
  assert.equal(JSON.stringify(content.parseImport(packageJson(second)).payload), JSON.stringify(second));
  const legacy = changed(p => {delete p.modules[0].study;});
  assert.equal(content.parseImport(packageJson(legacy)).payload.modules[0].study, undefined);
  assert.equal(JSON.stringify(content.forReading(first)), JSON.stringify(first));
  assert.equal(JSON.stringify(content.forReading(second)), JSON.stringify(second));
  const sparse = changed(p => {p.modules[0].study = {chapters:p.modules[0].study.chapters};});
  assert.equal(content.forReading(content.parseImport(packageJson(sparse)).payload).modules[0].study.mindmap.length, 0);
  const partial = changed(p => {p.modules[0].study.comparison.rows.push(['Linha incompleta']);});
  const [module] = content.forReading(partial).modules;
  assert.equal(module.incompleteStudy, true);
  assert.deepEqual(Array.from(module.study.comparison.rows, row => Array.from(row)), [['Linha','Valor']]);
});

for (const [name, mutate, location] of invalidCases) {
  test(`validação do cliente — ${name}`, () => {
    assert.throws(() => content.parseImport(packageJson(changed(mutate))), error =>
      error instanceof content.ValidationError && error.path === location);
  });
}

test('limite de bytes, JSON truncado e nome inválido', () => {
  assert.throws(() => content.parseImport(' '.repeat(content.maxBytes + 1)), /até 5 MB/);
  assert.throws(() => content.parseImport('{"payload":'), /JSON inválido/);
  assert.throws(() => content.disciplineName('\n\t'), /informe o nome/);
  assert.throws(() => content.disciplineName('x'.repeat(101)), /100 caracteres/);
});

test('PostgreSQL 17 isolado preserva a função, os privilégios e os dados válidos', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema osm_private');
    await assert.rejects(db.exec(sql), /função privada existente da V2/);
    await db.exec('rollback');
    await db.exec(`
      create role authenticated;
      create table public.osm_disciplines (discipline text, payload jsonb);
      create function osm_private.validate_payload(p_discipline text, p_payload jsonb)
      returns void language plpgsql security invoker set search_path = '' as $stub$ begin return; end; $stub$;
      revoke execute on function osm_private.validate_payload(text, jsonb) from public;
      create function osm_private.add_discipline(p_discipline text, p_payload jsonb)
      returns text language plpgsql security definer set search_path = '' as $shim$
      begin
        perform osm_private.validate_payload(p_discipline,p_payload);
        insert into public.osm_disciplines values (p_discipline,p_payload);
        return p_discipline;
      end; $shim$;
    `);
    const add = (name, payload) => db.query(
      'select osm_private.add_discipline($1, $2::jsonb) as value', [name, JSON.stringify(payload)]);
    const validate = (name, payload) => db.query(
      'select osm_private.validate_payload($1, $2::jsonb)', [name, JSON.stringify(payload)]);
    await add('Alfa', first);
    await add('Beta', second);
    const rows = async () => (await db.query(
      'select discipline, md5(payload::text) as hash from public.osm_disciplines order by discipline'
    )).rows;
    const definition = async () => (await db.query(`
      select oid, proowner, prosecdef, proconfig, proacl,
        has_function_privilege('authenticated', oid, 'EXECUTE') as authenticated
      from pg_proc where oid = 'osm_private.validate_payload(text, jsonb)'::regprocedure
    `)).rows;
    assert.match((await db.query('show server_version_num')).rows[0].server_version_num, /^17[0-9]+$/);
    const before = await rows();
    const privilegesBefore = await definition();
    await db.exec(sql);
    assert.deepEqual(await rows(), before);
    assert.deepEqual(await definition(), privilegesBefore);
    assert.equal(privilegesBefore[0].authenticated, false);
    await validate('Alfa', first);
    await validate('Beta', second);
    await validate('Legado', changed(p => {delete p.modules[0].study;}));
    await validate('Metadados', changed(p => {p.modules[0].study.chapters[0].extra = {label:'Preservado'};}));
    for (const [name, mutate, location] of invalidCases) {
      await assert.rejects(add(name, changed(mutate)), error =>
        error.code === '22023' && error.message.startsWith('Conteúdo inválido. ' + location + ' —'), name);
    }
    await assert.rejects(validate('   ', first), error => error.code === '22023' && /disciplina/.test(error.message));
    await assert.rejects(validate('Grande', {...first, extra: 'x'.repeat(5_000_000)}),
      error => error.code === '22023' && /até 5 MB/.test(error.message));
    await assert.rejects(validate('Inválido', null), error => error.code === '22023' && /payload/.test(error.message));
    assert.deepEqual(await rows(), before);
    const result = await add('Nova', changed(p => {p.modules[0].questions[0].id = 123;}));
    assert.equal(result.rows[0].value, 'Nova');
    assert.deepEqual((await rows()).filter(r => r.discipline !== 'Nova'), before);
  } finally {
    await db.close();
  }
});

function backend(payloads) {
  return `(() => {
    const data = ${JSON.stringify(payloads)};
    const state = new URLSearchParams(location.search).get('state') || 'admin';
    const status = state === 'pending' ? 'pending' : 'approved';
    const user = {id:'synthetic-user'};
    const ok = data => ({data,error:null});
    window.testImports = [];
    window.testServerValidation = false;
    const reply = (table, fields, criteria) => {
      if(table === 'osm_admins')return ok(state === 'admin' ? {user_id:user.id} : null);
      if(table === 'osm_requests')return ok({name:'Estudante sintético',status});
      if(table === 'osm_archive')return ok([]);
      if(table === 'osm_disciplines'){
        const list = [{content_key:'alfa',discipline:'Disciplina Alfa',revision:'a',available:true},
          {content_key:'beta',discipline:'Disciplina Beta',revision:'b',available:true}];
        if(!fields.startsWith('payload'))return ok(list);
        const item=list.find(x=>x.content_key===criteria.content_key);
        return ok({...item,payload:data[item.content_key]});
      }
      return ok(null);
    };
    window.supabase={createClient(){return {
      auth:{async getUser(){return ok({user});},onAuthStateChange(){}},
      async rpc(name,args){
        if(name==='osm_manage_disciplines'){
          if(state!=='admin')return {data:null,error:{code:'42501'}};
          const items=[{content_key:'alfa',discipline:'Disciplina Alfa',available:true,revision:'a'}];
          if(window.testDraft)items.push({content_key:'nova',discipline:window.testDraft.discipline,available:null,draft_revision:'d'});
          if(args.p_action==='list')return ok({disciplines:items,legacy:[]});
          if(args.p_action==='detail')return ok(args.p_key==='nova'
            ?{draft:window.testDraft,published:null,versions:[]}
            :{published:{...items[0],payload:data.alfa},draft:null,versions:[]});
          if(args.p_action==='save'){
            window.testImports.push(args);
            if(window.testServerValidation)return {data:null,error:{code:'22023',message:'Conteúdo inválido. modules[1].id — erro de teste.'}};
            window.testDraft={discipline:args.p_name,payload:args.p_payload,revision:'d'};
            return ok({content_key:'nova'});
          }
          if(args.p_action==='publish'){
            window.testPublished=true;
            return ok({content_key:'nova'});
          }
        }
        return ok(true);
      },
      from(table){
        let fields, criteria={};
        const builder={
          select(f){fields=f;return builder;},eq(key,value){criteria[key]=value;return builder;},
          order(){return builder;},single(){return Promise.resolve(reply(table,fields,criteria));},
          maybeSingle(){return builder.single();},
          then(yes,no){return builder.single().then(yes,no);},
        };
        return builder;
      }
    };}};
  })();`;
}

test('Chromium isolado — importação, renderização, navegação e progresso', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    headless: true, args: ['--disable-background-networking', '--no-sandbox', '--no-proxy-server'],
  });
  t.after(() => browser.close());
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
  const damaged = changed(p => {
    delete p.modules[0].study.chapters[0].sections[0].paragraphs;
    p.modules[0].study.chapters[0].summary = {invalid:true};
    p.modules[0].study.mapDiagrams[0].page = '1';
    p.modules[0].study.comparison = null;
    p.modules[1].study = {chapters:[{}]};
  });
  const unusable = changed(p => {p.modules[0].questions = [];});
  let mock = backend({alfa:first,beta:second});
  const blocked = [];
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'study.invalid' && url.pathname === '/v2/') {
      return route.fulfill({contentType: 'text/html', body: html});
    }
    if (url.hostname === 'study.invalid' && url.pathname === '/v2/content-validation.js') {
      return route.fulfill({contentType: 'application/javascript', body: validator});
    }
    if (url.hostname === 'study.invalid' && /^\/v2\/(?:study-materials[.]js|discipline-manager[.](?:js|css))$/.test(url.pathname)) {
      return route.fulfill({contentType:url.pathname.endsWith('css')?'text/css':'application/javascript',
        body:readFileSync(path.join(root,path.basename(url.pathname)))});
    }
    if (url.hostname === 'cdn.jsdelivr.net') {
      return route.fulfill({contentType: 'application/javascript', body: mock});
    }
    blocked.push(url.origin);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const visible = locator => locator.waitFor({state:'visible'});
  const heading = name => page.getByRole('heading', {name, exact:true}).first();
  const invoke = (fn, ...args) => page.evaluate(([name, values]) => window[name](...values), [fn, args]);
  const open = async (state = 'admin') => {
    await page.goto('https://study.invalid/v2/?state=' + state);
  };

  await t.test('estudante pendente continua sem conteúdo ou acesso administrativo', async () => {
    await open('pending');
    await visible(heading('Aguardando aprovação'));
    assert.equal(await page.evaluate(() => Boolean(window.OSM_DATA)), false);
    assert.equal(await page.locator('#admin-open').isVisible(), false);
  });

  await t.test('contagem das duas disciplinas, mapa, retomada, tema e nota local', async () => {
    await open();
    await visible(heading(/Olá/));
    const stats = () => page.evaluate(() => ({
      questions:allQuestions().length, flash:D.modules.reduce((n, _, i) => n + flashDeck(i).length, 0),
      maps:D.modules.flatMap(m => m.study.mapDiagrams).length, chapters:chapterCount(),
    }));
    assert.deepEqual(await stats(), {questions:800,flash:180,maps:13,chapters:25});
    await invoke('review', 0);
    await page.locator('#chapter-note').fill('Nota preservada');
    await invoke('saveChapterNote');
    await invoke('chapterDone');
    await page.getByRole('tab', {name:'Mapa mental'}).click();
    assert.equal(await page.locator('.native-map h2').textContent(), mapTitle);
    assert.equal(await page.locator('.native-map h2 em').count(), 0);
    assert.match(await page.locator('.native-map-head').textContent(), /MAPA 01/);
    assert.match(await page.locator('.native-map-head').textContent(), /Disciplina Alfa/);
    assert.equal(await page.locator('.native-map-node').count(), 6);
    await page.locator('[data-map-action=expand]').click();
    await visible(page.getByRole('dialog', {name:'Mapa mental em tela cheia'}));
    await page.keyboard.press('Escape');
    await page.reload();
    await visible(page.getByRole('tab', {name:'Mapa mental',selected:true}));
    await invoke('OSM_SWITCH_DISCIPLINE', 'beta');
    await visible(heading(/Olá/));
    assert.deepEqual(await stats(), {questions:800,flash:180,maps:12,chapters:25});
    assert.equal(await page.evaluate(() => Object.keys(learn.notes).length), 0);
    await invoke('OSM_SWITCH_DISCIPLINE', 'alfa');
    await page.waitForFunction(() => window.OSM_DISCIPLINE === 'Disciplina Alfa' && typeof window.home === 'function');
    assert.deepEqual(await page.evaluate(() => Object.values(learn.notes)), ['Nota preservada']);
    await invoke('home');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const oldTheme = await page.locator('html').getAttribute('data-theme');
    await invoke('toggleTheme');
    assert.notEqual(await page.locator('html').getAttribute('data-theme'), oldTheme);
  });

  await t.test('quiz e resultado abrem o tópico inteiro como texto', async () => {
    await invoke('prepare', 'quiz', 0);
    await page.getByRole('button', {name:'Começar avaliação'}).click();
    await visible(heading('Questão 1 de 20'));
    await page.evaluate(() => {
      const q = S.questions[0];
      selectOption(q.options.indexOf('A'));
      lock();
    });
    await page.getByRole('button', {name:'Revisar este conceito'}).click();
    assert.equal(await page.locator('.reader-focus strong').textContent(), topic);
    assert.equal(await page.locator('.reader-focus em').count(), 0);
    await page.getByRole('button', {name:'Voltar à questão'}).click();
    await page.evaluate(() => {
      for(let i=1;i<S.questions.length;i++){
        jump(i);
        selectOption(S.questions[i].options.indexOf('B'));
        lock();
      }
      finish();
    });
    await visible(heading('19 de 20 acertos'));
    await page.getByRole('button', {name:'Estudar →',exact:true}).click();
    assert.equal(await page.locator('.reader-focus strong').textContent(), topic);
    await invoke('flashHub');
    await visible(heading('Flashcards'));
    await page.getByRole('button', {name:'Estudar todos os cartões'}).click();
    await page.getByRole('button', {name:'Ver resposta'}).click();
    await page.getByRole('button', {name:'Já sei'}).click();
    await invoke('examTipsHub');
    await visible(heading('Dicas para a prova'));
    assert.equal(await page.locator('.exam-tip').count(), 6);
    const sizes = await page.evaluate(() => ({
      shared:attemptSize('sim', 0), custom:drawCustom({modules:[0,1],quantity:40}).length,
    }));
    assert.deepEqual(sizes, {shared:20,custom:40});
  });

  await t.test('painel rejeita conteúdo inválido, mostra erros e envia o JSON original', async () => {
    await page.locator('.site-menu summary').click();
    await page.locator('#content-open').click();
    await visible(heading('Gerenciar disciplinas'));
    const file = page.locator('input[type=file]');
    const importButton = page.getByRole('button', {name:'Salvar rascunho'});
    const input = value => ({name:'disciplina.json',mimeType:'application/json',buffer:Buffer.from(value)});
    await file.setInputFiles(input(packageJson(damaged)));
    await visible(page.getByText('Arquivo inválido.', {exact:false}));
    assert.equal(await importButton.isDisabled(), true);
    assert.equal(await page.evaluate(() => window.testImports.length), 0);
    await file.setInputFiles(input(packageJson(second)));
    await visible(page.getByText(/Validação local concluída/));
    await page.evaluate(() => {window.testServerValidation = true;});
    const accept = dialog => dialog.accept();
    page.on('dialog', accept);
    try {
      await importButton.click();
      await visible(page.getByText(/modules\[1\]\.id — erro de teste/));
      assert.equal(await importButton.isEnabled(), true);
      await page.evaluate(() => {window.testServerValidation = false;});
      await importButton.click();
      await visible(page.getByText('Rascunho salvo e validado no servidor.'));
      const downloadPromise=page.waitForEvent('download');
      await page.getByRole('button',{name:'Exportar rascunho'}).click();
      const downloaded=await downloadPromise;
      const exported=JSON.parse(readFileSync(await downloaded.path(),'utf8'));
      assert.deepEqual(exported.payload,second);
      await page.getByRole('button',{name:'Aprovar e publicar'}).click();
      await page.waitForFunction(()=>window.testPublished===true);
    } finally {
      page.off('dialog', accept);
    }
    const imports = await page.evaluate(() => window.testImports);
    assert.equal(imports.length, 2);
    assert.deepEqual(imports.at(-1), {p_action:'save',p_key:null,p_expected:null,p_name:'Disciplina sintética',p_payload:second});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await page.setViewportSize({width:1280,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),1280);
    await page.setViewportSize({width:390,height:844});
  });

  await t.test('material incompleto mantém partes válidas e oferece recuperação', async () => {
    mock = backend({alfa:damaged,beta:second});
    await open();
    await visible(heading(/Olá/));
    await invoke('review', 0);
    await visible(page.getByText('Parte deste material está indisponível.', {exact:false}));
    assert.equal(await page.locator('.study-part').count(), 2);
    await page.getByRole('tab', {name:'Mapa mental'}).click();
    assert.deepEqual(await page.locator('.native-map-switch button').allTextContents(), ['Mapa 2','Mapa 3']);
    await page.getByRole('tab', {name:'Comparações'}).click();
    await visible(page.getByText('Este módulo ainda não tem quadro comparativo disponível.'));
    await invoke('review', 1);
    await visible(page.getByText('Revisão em texto.'));
    mock = backend({alfa:unusable,beta:second});
    await open();
    await visible(heading('Disciplina indisponível'));
    await visible(page.getByRole('button', {name:'Tentar carregar novamente'}));
    await page.getByRole('button', {name:'Abrir Disciplina Beta'}).click();
    await visible(heading(/Olá/));
    assert.equal(await page.evaluate(() => window.OSM_DISCIPLINE), 'Disciplina Beta');
  });
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(blocked, []);
});

test('importação parcial mantém demais módulos, aceita cartões e recusa grupos inexistentes',()=>{
 const manager=vm.runInNewContext([validator,readFileSync(path.join(root,'study-materials.js'),'utf8'),
  readFileSync(path.join(root,'discipline-manager.js'),'utf8'),'({manager:OsmDisciplineManager,materials:OsmStudyMaterials})']
  .join('\n'),{TextEncoder,structuredClone});
 const patch={patch:{modules:[{id:0,study:{recap:'Resumo novo',
  flashcards:[{id:'cartao-marketing',front:'Conceito de marketing?',points:['Resposta sintética']}]}}]}};
 const parsed=manager.manager.parse(JSON.stringify(patch),first);
 assert.equal(parsed.payload.modules[0].study.recap,'Resumo novo');
 assert.equal(JSON.stringify(parsed.payload.modules[1]),JSON.stringify(first.modules[1]));
 assert.equal(manager.materials.metrics(parsed.payload).flashcards,181);
 patch.patch.modules[0].id=200;
 assert.throws(()=>manager.manager.parse(JSON.stringify(patch),first),/inválida ou duplicada/);
});

test('PostgreSQL 17 — edição editorial, permissões, backups, arquivo e reversão',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon; create role authenticated;
  create schema auth;create schema osm_private;
  grant usage on schema auth,osm_private to authenticated;
  create function auth.uid() returns uuid language sql stable
   as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
  create function osm_private.require_admin() returns void language plpgsql
   as $$ begin
     if auth.uid() is distinct from '00000000-0000-0000-0000-000000000001'::uuid then
      raise exception 'administrador obrigatório' using errcode='42501';
     end if;
    end $$;
  create function osm_private.validate_payload(p_discipline text,p_payload jsonb) returns void language plpgsql
   as $$ begin return;end $$;
  create table public.osm_disciplines(content_key text primary key,discipline text,payload jsonb,
   revision uuid default gen_random_uuid(),available boolean default true,created_at timestamptz default now(),updated_at timestamptz default now());
  create table public.osm_archive(archive_id uuid primary key,discipline text,content_key text,payload jsonb,archived_at timestamptz);
  create table public.osm_study_progress(content_key text, document jsonb);
  create function public.osm_add_discipline(text,jsonb) returns text language sql as $$ select 'old'::text $$;
  create function public.osm_set_discipline_available(text,boolean) returns boolean language sql as $$ select true $$;
  revoke all on function public.osm_add_discipline(text,jsonb),public.osm_set_discipline_available(text,boolean) from public;
  grant execute on function public.osm_add_discipline(text,jsonb),public.osm_set_discipline_available(text,boolean) to authenticated;
  alter table osm_disciplines enable row level security;
  grant select on osm_disciplines to authenticated;
  create policy study_read on osm_disciplines for select to authenticated using (available);
  insert into osm_study_progress values ('alfa','{"note":"Progresso preservado"}');
 `);
 await db.exec(sql);
 const file=name=>readFileSync(path.join(root,'sql',name),'utf8');
 await db.exec(file('discipline-manager.sql'));
 await db.query("insert into osm_disciplines(content_key,discipline,payload) values ('alfa','Original',$1)",[first]);
 const before=(await db.query("select revision,payload from osm_disciplines where content_key='alfa'")).rows[0];
 const rpc=async(action,key=null,expected=null,name=null,payload=null,version=null)=>
  (await db.query('select public.osm_manage_disciplines($1,$2,$3,$4,$5,$6) as data',[action,key,expected,name,payload,version])).rows[0].data;
 const identify=id=>db.query("select set_config('test.uid',$1,false)",[id]);
 const admin='00000000-0000-0000-0000-000000000001',student='00000000-0000-0000-0000-000000000002';
 await db.exec('set role authenticated');
 await identify(admin);
 const created=await rpc('save',null,null,'Marketing sintético',second);
 assert.ok(created.content_key);
 assert.equal((await rpc('list')).disciplines.length,2);
 await identify(student);
 await assert.rejects(rpc('list'),{code:'42501'});
 await assert.rejects(db.query('select * from osm_private.discipline_drafts'),{code:'42501'});
 assert.equal((await db.query("select count(*) as n from osm_disciplines")).rows[0].n,1);
 await identify(admin);
 await assert.rejects(rpc('publish',created.content_key,before.revision),{code:'40001'});
 await rpc('publish',created.content_key,created.revision);
 assert.equal((await rpc('detail',created.content_key)).published.available,true);
 const invalid=structuredClone(first);
 invalid.modules[0].questions[0].id='perde-id-original';
 await assert.rejects(rpc('save','alfa',before.revision,'Inválida',invalid),{code:'22023'});
 const revised=structuredClone(first);
 revised.modules[0].study.recap='Revisão do resumo';
 revised.modules[0].study.flashcards=[{id:'novo-cartao',front:'Pergunta',points:['Resposta']}];
 const draft=await rpc('save','alfa',before.revision,'Original',revised);
 assert.deepEqual((await rpc('detail','alfa')).published.payload,before.payload);
 await rpc('publish','alfa',draft.revision);
 const update=await rpc('detail','alfa');
 assert.equal(update.published.payload.modules[0].study.recap,'Revisão do resumo');
 assert.ok(update.versions.some(item=>item.revision===before.revision));
 assert.deepEqual((await rpc('detail','alfa',null,null,null,before.revision)).payload,before.payload);
 await rpc('archive','alfa',update.published.revision);
 await identify(student);
 assert.equal((await db.query("select content_key from osm_disciplines where content_key='alfa'")).rows.length,0);
 await identify(admin);
 await rpc('restore','alfa',update.published.revision);
 assert.equal((await rpc('detail','alfa')).published.revision,update.published.revision);
 const previous=await rpc('restore_version','alfa',update.published.revision,null,null,before.revision);
 await rpc('publish','alfa',previous.revision);
 assert.deepEqual((await rpc('detail','alfa')).published.payload,before.payload);
 await assert.rejects(db.query("select public.osm_add_discipline('entrada','{}')"),{code:'42501'});
 await db.exec('reset role;'+file('discipline-manager-pause.sql'));
 assert.equal((await db.query('select document from osm_study_progress')).rows[0].document.note,'Progresso preservado');
 assert.ok((await db.query('select count(*) as n from osm_private.discipline_versions')).rows[0].n>=3);
 await db.exec('set role authenticated');
 await assert.rejects(rpc('list'),{code:'42501'});
 await db.exec('reset role;'+file('discipline-manager-resume.sql'));
 await db.exec('set role authenticated');
 assert.equal((await rpc('list')).disciplines.length,2);
});
