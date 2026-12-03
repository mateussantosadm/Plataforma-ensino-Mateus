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
const authSecurity = readFileSync(path.join(root, 'auth-security.js'), 'utf8');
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
      auth:{async getUser(){return ok({user});},onAuthStateChange(){},mfa:{async getAuthenticatorAssuranceLevel(){return ok({currentLevel:'aal1',nextLevel:'aal1'});}}},
      async rpc(name,args){
        if(name==='osm_sync_study_progress'){
          if(window.testProgressExchange)return ok(await window.testProgressExchange(args));
          return {data:null,error:{code:'PGRST202'}};
        }
        if(name==='osm_add_discipline'){
          window.testImports.push(args);
          if(window.testServerValidation)return {data:null,error:{code:'22023',message:'Conteúdo inválido. modules[1].id — erro de teste.'}};
          return ok('nova');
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
  const routeFixture = route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'study.invalid' && url.pathname === '/v2/') {
      return route.fulfill({contentType: 'text/html', body: html.replace(/ integrity="[^"]+"/, '')});
    }
    if (url.hostname === 'study.invalid' && url.pathname === '/v2/content-validation.js') {
      return route.fulfill({contentType: 'application/javascript', body: validator});
    }
    if (url.hostname === 'study.invalid' && /^\/v2\/progress-(?:backup|identity|state|sync)[.]js$/.test(url.pathname)) {
      return route.fulfill({contentType: 'application/javascript', body: readFileSync(path.join(root, path.basename(url.pathname)))});
    }
    if (url.hostname === 'study.invalid' && url.pathname === '/v2/auth-security.js') {
      return route.fulfill({contentType: 'application/javascript', body: authSecurity});
    }
    if (url.hostname === 'cdn.jsdelivr.net') {
      return route.fulfill({contentType: 'application/javascript', body: mock});
    }
    blocked.push(url.origin);
    return route.abort();
  };
  await ctx.route('**/*',routeFixture);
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

  await t.test('cópia em Meu espaço é baixada e restaura notas em armazenamento vazio', async () => {
    await invoke('personalGroup');
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', {name:'Baixar cópia'}).click();
    const download = await downloaded;
    assert.match(download.suggestedFilename(), /^progresso-v2-.*[.]json$/);
    const contents = readFileSync(await download.path());
    const transfer = JSON.parse(contents);
    const record = transfer.records.find(([name]) => name.endsWith(':learning-v1'));
    assert.ok(record);
    await page.evaluate(key => localStorage.removeItem(key), record[0]);
    await Promise.all([
      page.waitForEvent('dialog').then(dialog => dialog.accept()),
      page.locator('#progress-file').setInputFiles({name:'copia.json',mimeType:'application/json',buffer:contents})
    ]);
    await visible(heading(/Olá/));
    await invoke('personalGroup');
    await visible(page.getByText('Nota preservada', {exact:true}));
    await page.locator('#progress-file').setInputFiles({name:'invalido.json',mimeType:'application/json',buffer:Buffer.from('{')});
    await visible(page.getByText('Selecione uma cópia de progresso em formato JSON válido.'));
    await page.getByLabel('Frase-senha da cópia').fill('Frase longa de ensaio 0042');
    const protectedDownload = page.waitForEvent('download');
    await page.getByRole('button', {name:'Baixar cópia'}).click();
    const protectedBytes = readFileSync(await (await protectedDownload).path());
    assert.equal(JSON.parse(protectedBytes).version,1);
    assert.doesNotMatch(protectedBytes.toString(),/Nota preservada|synthetic-user/);
    await page.evaluate(key => localStorage.removeItem(key), record[0]);
    await page.getByLabel('Frase-senha da cópia').fill('Frase longa de ensaio 0042');
    await Promise.all([
      page.waitForEvent('dialog').then(dialog => dialog.accept()),
      page.locator('#progress-file').setInputFiles({name:'copia-cifrada.json',mimeType:'application/json',buffer:protectedBytes})
    ]);
    await visible(heading(/Olá/));
    await invoke('personalGroup');
    await visible(page.getByText('Nota preservada',{exact:true}));
  });

  await t.test('a anotação indica falha quando o navegador não consegue gravar', async () => {
    await invoke('review', 0);
    await page.locator('#chapter-note').fill('Alteração simulada sem espaço');
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value){
        if(key.endsWith(':learning-v1'))throw new DOMException('Armazenamento cheio','QuotaExceededError');
        return setItem.call(this,key,value);
      };
      window.addEventListener('restore-test-storage',()=>{Storage.prototype.setItem=setItem;},{once:true});
    });
    try {
      await Promise.all([page.waitForEvent('dialog').then(dialog => dialog.accept()),invoke('saveChapterNote')]);
      await visible(page.getByText('Anotação não gravada.', {exact:false}));
      assert.ok((await page.evaluate(() => localStorage.getItem(learnKey))).includes('Nota preservada'));
    } finally {
      await page.evaluate(() => window.dispatchEvent(new Event('restore-test-storage')));
    }
    await invoke('home');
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
    await visible(heading('Gerenciar conteúdos'));
    const file = page.locator('input[type=file]');
    const importButton = page.getByRole('button', {name:'Adicionar disciplina'});
    const input = value => ({name:'disciplina.json',mimeType:'application/json',buffer:Buffer.from(value)});
    await file.setInputFiles(input(packageJson(damaged)));
    await visible(page.getByText('Arquivo inválido.', {exact:false}));
    assert.equal(await importButton.isDisabled(), true);
    assert.equal(await page.evaluate(() => window.testImports.length), 0);
    await file.setInputFiles(input(packageJson(second)));
    await visible(page.getByText(/Validação local concluída. 800 questões/));
    await page.evaluate(() => {window.testServerValidation = true;});
    const accept = dialog => dialog.accept();
    page.on('dialog', accept);
    try {
      await importButton.click();
      await visible(page.getByText(/modules\[1\]\.id — erro de teste/));
      assert.equal(await importButton.isEnabled(), true);
      await page.evaluate(() => {window.testServerValidation = false;});
      await importButton.click();
      await visible(page.getByText('Nenhum arquivo selecionado.'));
    } finally {
      page.off('dialog', accept);
    }
    const imports = await page.evaluate(() => window.testImports);
    assert.equal(imports.length, 2);
    assert.deepEqual(imports.at(-1), {p_discipline:'Disciplina sintética',p_payload:second});
  });

  await t.test('duas abas offline preservam notas distintas e as duas versões da mesma nota', async()=>{
    const sameBrowser=await browser.newContext({serviceWorkers:'block',offline:true});
    let calls=0, pushes=0;
    const exchange=({p_generation,p_document})=>{
      calls++;
      if(p_document)pushes++;
      return {generation:p_generation+(p_document?1:0),document:null,at:null,accepted:!!p_document};
    };
    try{
      await sameBrowser.route('**/*',routeFixture);
      const [one,two]=await Promise.all([sameBrowser.newPage(),sameBrowser.newPage()]);
      await Promise.all([one,two].map(async page=>{
        await page.exposeFunction('testProgressExchange',exchange);
        await page.goto('https://study.invalid/v2/?state=student');
        await page.waitForFunction(()=>typeof progress==='object');
        await page.evaluate(()=>progress.ready);
      }));
      await sameBrowser.setOffline(true);
      await one.evaluate(()=>{
        void navigator.locks.request(KEY+':sync-v1',()=>new Promise(resolve=>{window.releaseTestLock=resolve;}));
      });
      await one.waitForFunction(()=>typeof window.releaseTestLock==='function');
      const edit=(page,chapter,value)=>page.evaluate(([index,text])=>{
        review(0,null,'rev',index);
        document.querySelector('#chapter-note').value=text;
        saveChapterNote();
      },[chapter,value]);
      await Promise.all([edit(one,0,'Edição da primeira aba'),edit(two,0,'Edição da segunda aba')]);
      await Promise.all([edit(one,1,'Nota independente A'),edit(two,2,'Nota independente B')]);
      await one.evaluate(()=>window.releaseTestLock());
      await Promise.all([one,two].map(page=>page.evaluate(()=>progress.reconcile())));
      const result=await two.evaluate(()=>{
        const journal=JSON.parse(localStorage.getItem(KEY+':sync-v1'));
        const versions=journal.conflicts['note:'+materialIds.chapters.get('c:0:0')];
        return {notes:Object.values(learn.notes),variants:[versions.local,...versions.alternatives].sort()};
      });
      assert.deepEqual(result.variants,['Edição da primeira aba','Edição da segunda aba']);
      assert.ok(result.notes.includes('Nota independente A')&&result.notes.includes('Nota independente B'));
      await two.evaluate(()=>personalGroup());
      await two.getByText('Anotação · versões diferentes',{exact:true}).click();
      const dialog=two.waitForEvent('dialog').then(item=>item.accept());
      await two.getByRole('button',{name:'Usar edição de outra aba'}).click();
      await dialog;
      await two.waitForFunction(()=>!Object.keys(syncView.conflicts).some(id=>id.startsWith('note:')));
      await one.evaluate(()=>progress.reconcile());
      assert.ok((await one.evaluate(()=>Object.values(learn.notes))).includes('Nota independente B'));
      await two.evaluate(()=>{
        review(0,null,'rev',3);
        document.querySelector('#chapter-note').value='Rascunho ainda no editor';
      });
      await edit(one,3,'Nota salva em paralelo');
      await one.evaluate(()=>progress.reconcile());
      await two.evaluate(()=>progress.reconcile());
      assert.equal(await two.locator('#chapter-note').inputValue(),'Rascunho ainda no editor');
      await two.evaluate(()=>{saveChapterNote();return progress.reconcile();});
      assert.ok(await two.evaluate(()=>Object.values(syncView.conflicts).some(conflict=>
        conflict.local==='Rascunho ainda no editor'&&conflict.alternatives.includes('Nota salva em paralelo'))));
      assert.equal(calls,0);
      await sameBrowser.setOffline(false);
      await Promise.all([one,two].map(page=>page.evaluate(()=>progress.run())));
      assert.equal(pushes,1);
      assert.equal(calls,1);
    }finally{await sameBrowser.close();}
  });

  await t.test('dois perfis sincronizam notas, rascunho e leitura após reconexão', async () => {
    let generation=0, remote={}, calls=0;
    const exchange=({p_generation,p_document})=>{
      calls++;
      const at='2026-12-03T12:00:00Z';
      if(generation!==p_generation)return {generation,document:remote,at,accepted:false};
      if(!p_document)return {generation,document:null,at,accepted:false};
      remote=p_document;generation++;
      return {generation,document:null,at,accepted:true};
    };
    const profiles=await Promise.all([browser.newContext(),browser.newContext({
      viewport:{width:320,height:720},isMobile:true,hasTouch:true
    })]);
    try{
      const [a,b]=await Promise.all(profiles.map(async context=>{
        await context.route('**/*',routeFixture);
        const p=await context.newPage();
        await p.exposeFunction('testProgressExchange',exchange);
        await p.clock.install();
        await p.goto('https://study.invalid/v2/?state=student');
        await p.waitForFunction(()=>typeof progress==='object');
        await p.clock.runFor(1100);
        await p.getByText('Progresso atualizado.', {exact:true}).waitFor();
        return p;
      }));
      await profiles[0].setOffline(true);
      await a.evaluate(()=>{
        review(0);
        document.querySelector('#chapter-note').value='Notas vindas de outro navegador';
        saveChapterNote();
        chapterDone();
        start(D.modules[0].questions.slice(0,20),'quiz',D.modules[0].title,0,false,false);
        selectOption(1);
      });
      const before=calls;
      await a.clock.runFor(16000);
      assert.equal(calls,before);
      await profiles[0].setOffline(false);
      await a.clock.runFor(5000);
      await a.getByText('Progresso atualizado.', {exact:true}).waitFor({timeout:6000}).catch(async error=>{
        const diagnostics=await a.evaluate(()=>({notice:syncView.label,online:navigator.onLine,
          visible:!document.hidden,journal:JSON.parse(localStorage.getItem(KEY+':sync-v1'))?.generation,
          conflicts:Object.keys(syncView.conflicts)}));
        throw new Error(JSON.stringify({diagnostics,calls,remote:Object.keys(remote)}),{cause:error});
      });
      assert.ok(Object.keys(remote).some(key=>key.startsWith('note:')));
      assert.ok(remote['draft:active']);
      assert.ok(remote['reader:last']);
      assert.ok(!JSON.stringify(remote['draft:active']).includes('Questão quiz'));
      await b.clock.runFor(120000);
      await b.getByRole('button',{name:'Continuar',exact:true}).waitFor();
      await b.getByRole('button',{name:'Continuar',exact:true}).click();
      await b.locator('#current-question').waitFor();
      assert.equal(await b.locator('.option.selected').count(),1);
      const complete = page => page.evaluate(()=>{
        for(let i=0;i<S.questions.length;i++){jump(i);selectOption(0);lock();}
        const id=S.attemptId;
        finish();
        return {id,history:perfHistory.find(entry=>entry.syncId===id)?.syncId};
      });
      const [aResult,bResult]=await Promise.all([complete(a),complete(b)]);
      assert.deepEqual(aResult,bResult);
      assert.equal(aResult.id,remote['draft:active'].attemptId);
      assert.equal(aResult.id,aResult.history);
      await b.evaluate(()=>{
        personalGroup();
        const key='note:synthetic';
        syncView={...syncView,conflicts:{[key]:{local:'W'.repeat(4000),remote:'Outro conteúdo'}}};
        progressDetails();
      });
      await b.getByText('Anotação · versões diferentes').click();
      assert.equal(await b.evaluate(()=>document.documentElement.scrollWidth),320);
      const control=await b.getByRole('button',{name:'Usar versão da nuvem'}).boundingBox();
      assert.ok(control.x>=0&&control.x+control.width<=320);
      await b.evaluate(()=>personalGroup());
      await b.getByText('Notas vindas de outro navegador',{exact:true}).waitFor();
      await b.getByRole('button',{name:'Retomar leitura salva'}).click();
      await b.locator('#reader-article').waitFor();
    }finally{
      await Promise.all(profiles.map(profile=>profile.close()));
    }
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
