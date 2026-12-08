'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const address = process.argv[2];
const evidence = process.argv[3];
if (!address) throw Error('Informe a URL local do HTML gerado.');

const widths = [320, 390, 768, 1024, 1366, 1920];
const themes = {azul: 'masculino', rosa: 'feminino'};
const errors = new Set();
const external = new Set();
const diagnostics = {layouts: 0, contrast: {}, performance: {}};
const correct = 'Explicar a ideia com suas próprias palavras.';

function url(params) {
  const result = new URL(address);
  for (const [key, value] of Object.entries(params)) result.searchParams.set(key, value);
  return result.href;
}

async function openPage(browser, width, height, motion = 'reduce') {
  const page = await browser.newPage({
    viewport: {width, height}, reducedMotion: motion, hasTouch: width < 760,
    isMobile: width < 760, serviceWorkers: 'block',
  });
  page.setDefaultTimeout(4500);
  page.on('pageerror', error => errors.add(error.message));
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === new URL(address).origin) return route.continue();
    external.add(route.request().url());
    return route.abort();
  });
  return page;
}

const run = (page, name, ...args) => page.evaluate(([fn, values]) => window[fn](...values), [name, args]);
const h1 = (page, name) => page.getByRole('heading', {name, level: 1, exact: typeof name === 'string'}).first();
const button = (page, name) => page.getByRole('button', {name, exact: typeof name === 'string'}).first();

async function layout(page, label) {
  const values = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
  }));
  assert.ok(values.scroll <= values.width + 1, `${label}: ${JSON.stringify(values)}`);
  diagnostics.layouts++;
}

async function showAdmin(page, name) {
  await page.locator('.site-menu summary').click();
  await page.locator(name === 'admin' ? '#admin-open' : '#content-open').click();
  await h1(page, name === 'admin' ? 'Painel administrativo' : 'Gerenciar conteúdos').waitFor();
}

async function completeQuiz(page, errors = 1) {
  await run(page, 'prepare', 'quiz', 0);
  await button(page, 'Começar avaliação').click();
  await button(page, new RegExp(correct.replace('.', '\\.'))).click();
  await page.locator('.confirm-choice').click();
  await page.locator('.option.right').waitFor();
  await page.evaluate(errors => {
    for (let n = 1; n < S.questions.length; n++) {
      jump(n);
      const question = S.questions[n];
      selectOption(n <= errors ? question.options.findIndex(o => o !== question.correct) : question.options.indexOf(question.correct));
      lock();
    }
  }, errors);
  await page.locator('.finish-compact').click();
  await page.locator('#dialog-yes').click();
  await h1(page, (20 - errors) + ' de 20 acertos').waitFor();
}

async function sweep(page, label) {
  for (const [name, action] of [
    ['painel', () => run(page, 'home')],
    ['estudar', () => run(page, 'studyGroup')],
    ['central', () => run(page, 'studyHub')],
    ['capítulo', () => run(page, 'review', 0)],
    ['comparações', () => run(page, 'studyTab', 'compare')],
    ['mapa', () => run(page, 'studyTab', 'map')],
    ['dicas', () => run(page, 'examTipsHub')],
    ['prática', () => run(page, 'practiceGroup')],
    ['lista de quizzes', () => run(page, 'listing', 'quiz')],
    ['seleção de simulados', () => run(page, 'OSM_VISUAL_SIMULADOS')],
    ['simulados gerais', () => run(page, 'listing', 'sim')],
    ['simulado personalizado', () => run(page, 'customSetup')],
    ['preparação', () => run(page, 'prepare', 'sim', 0)],
    ['questão', () => run(page, 'begin', 'sim', 0)],
    ['revisar', () => run(page, 'revisionGroup')],
    ['biblioteca de flashcards', () => run(page, 'flashHub')],
    ['flashcard', () => run(page, 'openFlash', 0)],
    ['resposta do flashcard', () => run(page, 'flashFlip')],
    ['revisão rápida', () => run(page, 'quickHub')],
    ['caderno de erros', () => run(page, 'errorsHub')],
    ['favoritos', () => run(page, 'savedHub')],
    ['desempenho', () => run(page, 'performanceHub')],
    ['meu espaço', () => run(page, 'personalGroup')],
    ['autorizações', () => showAdmin(page, 'admin')],
    ['conteúdos', () => showAdmin(page, 'contents')],
  ]) {
    await action();
    await layout(page, label + ' ' + name);
    if (name === 'questão') {
      await page.locator('.option').first().waitFor();
      assert.equal(await page.locator('.desktop-quiz-panel').count(), page.viewportSize().width >= 1024 ? 1 : 0);
      await page.evaluate(() => { S.finished = true; save(); });
    }
  }
}

async function journey(page, theme) {
  await page.goto(url({tema: theme, limpo: 1}));
  await page.locator('.banner-photo-ready').waitFor();
  const select = page.locator('#discipline-select');
  await select.selectOption('demo-organizacao');
  await page.waitForFunction(() => window.OSM_DISCIPLINE === 'Organização da Rotina');
  await page.locator('.banner-photo-ready').waitFor();
  await select.selectOption('demo-metodos');
  await page.waitForFunction(() => window.OSM_DISCIPLINE === 'Métodos de Estudo');
  await page.locator('#app .group-card').filter({has: page.getByRole('heading', {name:'Estudar',exact:true})}).click();
  await button(page, /^Central de Estudos/).click();
  await page.locator('.hub-search input').fill('proposito');
  assert.equal(await page.locator('.hub-module').count(), 1);
  await page.locator('.hub-module').click();
  await page.locator('#chapter-note').fill('Minha anotação de demonstração.');
  await run(page, 'saveChapterNote');
  await page.locator('#chapter-favorite').click();
  await page.getByRole('tab', {name:'Mapa mental'}).click();
  await page.locator('[data-map-action=expand]').click();
  await page.getByRole('dialog', {name:'Mapa mental em tela cheia'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.native-map-viewer.is-expanded').count(), 0);
  await page.reload();
  await page.getByRole('tab', {name:'Mapa mental',selected:true}).waitFor();
  await page.getByRole('tab', {name:'Teoria'}).click();
  assert.equal(await page.locator('#chapter-note').inputValue(), 'Minha anotação de demonstração.');
  await run(page, 'savedHub');
  assert.ok(await page.locator('#app').getByText('Ideia central', {exact: true}).count());
  await run(page, 'prepare', 'sim', 0);
  await button(page,'Começar avaliação').click();
  await page.locator('.option').first().waitFor();
  assert.equal(await page.evaluate(() => S.questions.length), 20);
  await page.evaluate(() => { S.finished = true; save(); });
  await run(page, 'customSetup');
  await page.locator('input[name=custom-qty][value="10"]').check();
  await page.locator('#custom-timed').check();
  await page.locator('#custom-start').click();
  await page.waitForFunction(() => window.document.documentElement.dataset.screen === 'question');
  assert.deepEqual(await page.evaluate(() => [S.questions.length,S.timed]), [10,true]);
  await page.evaluate(() => { S.finished = true; save(); });
  await completeQuiz(page);
  await layout(page, theme + ' resultado real');
  await run(page, 'errorsHub');
  assert.match(await page.locator('#app').innerText(), /1 pendente/);
  await run(page, 'flashHub');
  await button(page,/Estudar todos/).click();
  await button(page,'Revelar resposta').click();
  await button(page,/Já memorizei/).click();
  await run(page,'performanceHub');
  await button(page,'7 dias').click();
  assert.equal(await button(page,'7 dias').getAttribute('aria-pressed'), 'true');
  await page.locator('.perf-premium-chart').waitFor();
  await run(page,'personalGroup');
  await page.locator('#space-notebook').fill('Exemplo de nota pessoal.');
  await run(page,'spaceSaveNote');
  assert.equal(await page.locator('#space-notebook').inputValue(), 'Exemplo de nota pessoal.');
  await page.locator('.space-form input[name=task]').fill('Revisão de demonstração');
  await page.locator('.space-form button').click();
  await page.locator('.space-task label').click();
  assert.equal(await page.locator('.space-task input').isChecked(), true);
  await showAdmin(page, 'admin');
  await page.locator('.adminline summary').first().click();
  await page.getByText('Nenhuma sessão registrada.').waitFor();
  await showAdmin(page, 'contents');
  assert.equal(await page.getByRole('button', {name:'Adicionar disciplina'}).isDisabled(), true);
  await page.locator('.site-menu summary').click();
  await page.locator('#visual-appearance').click();
  const alternate = theme === 'azul' ? 'feminino' : 'masculino';
  await page.locator(`.visual-choice[data-choice="${alternate}"]`).click();
  assert.equal(await page.locator('html').getAttribute('data-visual'), alternate);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
}

async function checkControls(page) {
  await page.goto(url({tema:'azul'}));
  await page.locator('.banner-photo-ready').waitFor();
  await page.keyboard.press('Tab');
  const focus = await page.evaluate(() => {
    const target = document.activeElement;
    return [target.className, getComputedStyle(target).outlineWidth, getComputedStyle(target).outlineStyle];
  });
  assert.deepEqual(focus, ['brand','2px','solid']);
  const primaryAndNext = () => page.locator('#app .group-grid .group-card').evaluateAll(cards =>
    cards.slice(0,2).map(card => {
      const bounds = card.getBoundingClientRect();
      return {x:bounds.x, y:bounds.y, height:bounds.height};
    }));
  const [primary, next] = await primaryAndNext();
  assert.ok(next.x > primary.x && Math.abs(next.y - primary.y) < 2 && primary.height > next.height);
  await page.locator('#comparison summary').click();
  await page.locator('[data-compare=before]').click();
  assert.equal(await page.locator('style[data-refinement]').evaluateAll(styles => styles.every(style => style.sheet.disabled)), true);
  const [basePrimary, baseNext] = await primaryAndNext();
  assert.ok(Math.abs(baseNext.x - basePrimary.x) < 2 && baseNext.y > basePrimary.y);
  await page.locator('#comparison input[value=leitura]').check();
  assert.deepEqual(await page.locator('style[data-refinement]').evaluateAll(styles => styles.filter(s => !s.sheet.disabled).map(s => s.dataset.refinement)), ['leitura']);
  await page.locator('[data-compare=after]').click();
  assert.equal(await page.locator('style[data-refinement]').evaluateAll(styles => styles.every(style => !style.sheet.disabled)), true);
  const steam = await page.locator('.coffee-wisp').first().evaluate(el => getComputedStyle(el).animationName);
  assert.equal(steam, 'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await page.locator('.coffee-wisp').first().evaluate(el => getComputedStyle(el).animationName), 'banner-coffee-steam');
  await page.emulateMedia({reducedMotion:'reduce'});
}

async function contrast(page, label) {
  const scores = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    const luminance = css => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
        .map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
        .reduce((sum, c, i) => sum + c * [.2126,.7152,.0722][i], 0);
    };
    const style = getComputedStyle(document.body);
    const resolve = value => value.startsWith('--') ? style.getPropertyValue(value).trim() : value;
    return Object.fromEntries([
      ['texto/papel','--ink','--paper'], ['secundário/papel','--muted','--paper'],
      ['foco/fundo','--ink','--bg'], ['indicador/seleção','--accent','--soft'],
      ['CTA branco/primário','#fff','--primary']
    ].map(([name, fg, bg]) => {
      const values = [resolve(fg), resolve(bg)].map(luminance).sort((a,b) => b-a);
      return [name, Number(((values[0]+.05)/(values[1]+.05)).toFixed(2))];
    }));
  });
  for (const [item, value] of Object.entries(scores)) {
    const min = /indicador|foco/.test(item) ? 3 : 4.5;
    assert.ok(value >= min, `${label} ${item}: ${value}`);
  }
  diagnostics.contrast[label] = scores;
}

async function snapshot(page, name) {
  if (!evidence) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({path:path.join(evidence, name + '.png'), timeout:8000});
}

async function captures(browser) {
  if (!evidence) return;
  fs.mkdirSync(evidence, {recursive:true});
  for (const theme of Object.keys(themes)) {
    for (const [device, width, height] of [['mobile',390,844],['desktop',1440,1000]]) {
      for (const version of ['antes','depois']) {
        const page = await openPage(browser, width, height);
        await page.goto(url({tema:theme, versao:version, limpo:1}));
        await page.locator('.banner-photo-ready').waitFor();
        const prefix = `${theme}-${device}-${version}-`;
        await snapshot(page,prefix+'painel');
        await run(page,'review',0);
        await snapshot(page,prefix+'leitura');
        await run(page,'customSetup');
        await snapshot(page,prefix+'simulado');
        if (device === 'mobile') {
          await completeQuiz(page);
          await snapshot(page,prefix+'resultado');
        } else {
          for (const [day, errors] of [[5,7],[6,5],[8,1]]) {
            await page.clock.setFixedTime(new Date(Date.UTC(2026,11,day,15)));
            await completeQuiz(page,errors);
          }
          await run(page,'performanceHub');
          await snapshot(page,prefix+'desempenho');
        }
        await page.close();
      }
    }
  }
}

async function performance(browser) {
  for (const version of ['antes','depois']) {
    const page = await openPage(browser,390,844);
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', {rate:4});
    const timings = [];
    for (let i = 0; i < 7; i++) {
      await page.goto(url({limpo:1, versao:version, tema:i % 2 ? 'rosa' : 'azul', repeticao:i}));
      await page.locator('.banner-photo-ready').waitFor({timeout:8000});
      timings.push(await page.evaluate(() => {
        const entries = performance.getEntriesByType('paint');
        return Math.round(entries.find(e => e.name === 'first-contentful-paint')?.startTime ?? 0);
      }));
    }
    assert.ok(timings.every(Boolean), 'FCP ausente');
    diagnostics.performance[version] = {fcpMs:timings, median:timings.slice().sort((a,b) => a-b)[3]};
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    args: ['--disable-background-networking', '--no-proxy-server', '--no-sandbox'],
  });
  try {
    console.log('Chromium',browser.version());
    for (const [theme, visual] of Object.entries(themes)) {
      for (const width of widths) {
        const page = await openPage(browser,width,width < 760 ? 844 : 970);
        await page.goto(url({tema:theme,limpo:1}));
        await page.locator('.banner-photo-ready').waitFor();
        assert.equal(await page.locator('html').getAttribute('data-visual'), visual);
        if (width === 390) await contrast(page,theme);
        await sweep(page,`${theme} ${width}px`);
        console.log(`Layout: ${theme} ${width}px`);
        await page.close();
      }
    }
    for (const [theme,width] of [['azul',390],['rosa',1440]]) {
      const page = await openPage(browser,width,900);
      await journey(page,theme);
      console.log(`Fluxo interativo: ${theme} ${width}px`);
      await page.close();
    }
    const states = [['entrada','Entrar na plataforma'], ['cadastro','Solicitar acesso'],
      ['pendente','Aguardando aprovação'], ['carregando','Carregando disciplina'],
      ['conexao','Conexão instável. Tentando reconectar; sua leitura está salva.']];
    for (const width of [320,1440]) {
      const page = await openPage(browser,width,900);
      for (const [state, text] of states) {
        await page.goto(url({estado:state,limpo:1}));
        await page.getByText(text,{exact:true}).first().waitFor();
        await layout(page,state + ' ' + width);
        if (state === 'pendente') assert.equal(await page.evaluate(() => Boolean(window.OSM_DATA)),false);
      }
      if (width === 1440) await checkControls(page);
      await page.close();
    }
    await captures(browser);
    await performance(browser);
    assert.deepEqual([...errors], []);
    assert.deepEqual([...external], []);
    console.log(JSON.stringify(diagnostics,null,2));
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode=1;});
