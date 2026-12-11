'use strict';
const assert = require('node:assert/strict');
const {mkdirSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');

const address = new URL(process.argv[2]);
const captures = process.argv[3];
const faults = [];
const outside = [];
const epoch = Date.UTC(2026,11,10,15);
let layoutChecks = 0;
if (captures) mkdirSync(captures,{recursive:true});

function url(theme,scene,contrast) {
  const next = new URL(address);
  next.searchParams.set('tema',theme);
  next.searchParams.set('limpo','1');
  if (scene) next.searchParams.set('tela',scene);
  if (contrast) next.searchParams.set('contraste',contrast);
  return next.href;
}

async function pageFor(browser,width,height) {
  const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce',hasTouch:width<760});
  page.setDefaultTimeout(4500);
  page.on('pageerror',error=>faults.push(error.message));
  await page.route('**/*',route=>{
    const request = new URL(route.request().url());
    if (request.origin===address.origin && request.pathname===address.pathname) return route.continue();
    outside.push(request.href);
    return route.abort();
  });
  return page;
}

function heading(page,name,level) {
  return page.getByRole('heading',{name,level,exact:true});
}

async function checkLayout(page,message) {
  const fits = await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1);
  assert.ok(fits,message);
  layoutChecks++;
}

async function capture(page,name) {
  if (!captures) return;
  await page.evaluate(()=>document.fonts.ready.then(()=>{}));
  await page.screenshot({path:join(captures,name+'.png')});
}

async function layouts(browser) {
  for (const theme of ['azul','rosa']) {
    for (const width of [320,390,768,1024,1280,1440,1920]) {
      const page = await pageFor(browser,width,width<760?844:1020);
      await page.goto(url(theme,'leitor'));
      await heading(page,'Planejamento estratégico',2).waitFor();
      await checkLayout(page,`Leitor ${theme} ${width}`);
      const margin = page.locator('.notebook-margin');
      await margin.waitFor();
      if (width>=1240) {
        const [main,notes] = await Promise.all([page.locator('#reader-article').boundingBox(),margin.boundingBox()]);
        assert.ok(notes.x>main.x && Math.abs(notes.y-main.y)<4);
      }
      if (width===390 || width===1440) await capture(page,`leitor-${theme}-${width}`);
      await page.goto(url(theme,'resultado'));
      await heading(page,'16 de 20 acertos',1).waitFor();
      await checkLayout(page,`Resultado ${theme} ${width}`);
      if (width===390 || width===1440) await capture(page,`resultado-${theme}-${width}`);
      const review = page.getByRole('button',{name:'Rever essas 3 questões'});
      await review.click();
      await page.locator('[data-screen=result-errors] #app').waitFor();
      assert.equal(await page.locator('.reviewcard details').count(),3);
      await checkLayout(page,`Questões erradas ${theme} ${width}`);
      await page.goto(url(theme,'prova'));
      assert.equal(await page.locator('#exam-limit').inputValue(),'30');
      await checkLayout(page,`Preparação ${theme} ${width}`);
      await page.getByRole('button',{name:'Começar avaliação'}).click();
      await page.locator('#clock').waitFor();
      await checkLayout(page,`Prova ${theme} ${width}`);
      if (width===390 || width===1440) await capture(page,`prova-${theme}-${width}`);
      await page.close();
    }
  }
}


async function readingSurfaces(browser, contrast, minimum) {
  const lowest = {};
  for (const theme of ['azul','rosa']) {
    const samples = [];
    for (const width of [390,1440]) {
      const page = await pageFor(browser,width,900);
      await page.goto(url(theme,undefined,contrast));
      await page.locator('.banner-photo-ready').waitFor();
      assert.equal(await page.locator('html').getAttribute('data-visual'),theme==='rosa'?'feminino':'masculino');
      async function assess(surface,text,label) {
        await page.locator(surface).first().waitFor();
        const {ratio,channels} = await page.locator(surface).first().evaluate((node,selector)=>{
          const rgb = value=>value.match(/\d+/g).slice(0,3).map(Number);
          const light = color=>color.map(byte=>byte/255)
            .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
          const channels = rgb(getComputedStyle(node).backgroundColor);
          const bg = light(channels);
          const fg = light(rgb(getComputedStyle(node.querySelector(selector)).color));
          return {ratio:bg<.6 || fg>.32?0:Number(((bg+.05)/(fg+.05)).toFixed(2)),channels};
        },text);
        assert.ok(ratio>=minimum,`${theme} ${width} ${label} ${ratio}`);
        const [red,green,blue]=channels;
        assert.ok(theme==='azul'?blue>green&&blue-red>=12:red>blue&&red-green>=10,
          `Matiz de leitura ${theme} em ${label}: ${channels.join(',')}`);
        samples.push(ratio);
        await checkLayout(page,`${label} ${theme} ${width}`);
      }
      await page.evaluate(()=>listing('quiz'));
      await assess('.modulecard','h3','Lista de quizzes');
      await assess('.modulecard','p','Descrição do quiz');
      await page.evaluate(()=>listing('sim'));
      await assess('.modulecard','h3','Lista de simulados');
      await page.evaluate(()=>review(0,null,'rev',1));
      await assess('.notebook-page','.study-part p','Texto do capítulo');
      await assess('.notebook-page','.reader-source','Fonte do capítulo');
      await page.getByRole('tab',{name:'Comparações'}).click();
      await assess('.reader-pane-card','p','Comparações');
      await assess('.compare-card','dd','Detalhe da comparação');
      await page.getByRole('tab',{name:'Dicas'}).click();
      await assess('.reader-pane-card','.reader-tip p','Dicas no capítulo');
      await page.getByRole('tab',{name:'Flashcards'}).click();
      await assess('.flash-paper','h2','Pergunta do flashcard');
      await page.getByRole('button',{name:'Revelar resposta'}).click();
      await assess('.flash-paper.is-answer','.flash-explanation','Resposta do flashcard');
      await page.evaluate(()=>examTipsHub());
      await page.locator('.exam-tip summary').first().click();
      await assess('.exam-tip','.tip-body p','Dicas para a prova');
      await page.evaluate(()=>quickHub());
      await assess('.editorial-quick-card','p','Revisão rápida');
      await page.evaluate(()=>prepare('quiz',0));
      await page.getByRole('button',{name:'Começar avaliação'}).click();
      await assess('.question-card','.question','Enunciado');
      await assess('.option','.option-text','Alternativas');
      await page.close();
    }
    lowest[theme]=Math.min(...samples);
  }
  console.log('Menor contraste de texto nas superfícies amostradas',contrast||'suave',JSON.stringify(lowest));
}

async function comparePalettes(browser) {
  for (const width of [320,390,768,1440]) {
    const page = await pageFor(browser,width,width<760?900:1020);
    for (const theme of ['azul','rosa']) {
      const addressWithControls = new URL(url(theme,'leitor'));
      addressWithControls.searchParams.delete('limpo');
      await page.goto(addressWithControls.href);
      const palette = page.getByLabel('Contraste',{exact:true});
      const article = page.locator('.notebook-page');
      await article.waitFor();
      const ink = () => article.evaluate(node=>getComputedStyle(node).color);
      const softInk = await ink();
      if (width===390 || width===1440) await capture(page,`suave-${theme}-${width}`);
      await palette.selectOption('strong');
      assert.notEqual(await ink(),softInk);
      await checkLayout(page,`Seletor de contraste ${theme} ${width}`);
      if (width===390 || width===1440) await capture(page,`reforcado-${theme}-${width}`);
      await palette.selectOption('soft');
      assert.equal(await ink(),softInk);
    }
    await page.close();
  }
}

async function readerAndResults(browser) {
  const page = await pageFor(browser,1440,1020);
  await page.goto(url('azul','leitor'));
  await heading(page,'Planejamento estratégico',2).waitFor();
  await page.getByRole('button',{name:'Exemplo de aplicação',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'reader-section-1');
  await page.locator('#chapter-note').fill('Anotação fictícia para testar a margem.');
  await page.getByRole('button',{name:'Salvar anotação',exact:true}).click();
  await page.getByText('Anotação salva neste navegador.').waitFor();
  await page.reload();
  assert.equal(await page.locator('#chapter-note').inputValue(),'Anotação fictícia para testar a margem.');
  await page.getByRole('tab',{name:'Mapa mental'}).click();
  await page.locator('.native-map').waitFor();
  await page.getByRole('tab',{name:'Flashcards'}).click();
  await page.locator('.flash-paper').first().waitFor();
  await page.goto(url('rosa','resultado'));
  await page.getByRole('button',{name:'Rever essas 3 questões'}).click();
  const cards=page.locator('.reviewcard details[open]');
  assert.equal(await cards.count(),3);
  assert.ok((await cards.nth(0).innerText()).includes('Resposta correta'));
  await cards.nth(0).getByRole('button',{name:'Estudar este conceito'}).click();
  await heading(page,'Planejamento estratégico',2).waitFor();
  await page.getByRole('button',{name:'Voltar às questões erradas'}).click();
  assert.equal(await cards.count(),3);
  await page.getByRole('button',{name:'Voltar ao resultado'}).click();
  await heading(page,'16 de 20 acertos',1).waitFor();
  await page.close();
}

async function startExam(page) {
  await page.goto(url('azul','prova'));
  await page.locator('#exam-limit').selectOption('15');
  await page.getByRole('button',{name:'Começar avaliação'}).click();
  assert.equal(await page.locator('#clock').textContent(),'15:00');
}

async function automaticSubmission(browser) {
  const page = await pageFor(browser,390,844);
  await page.clock.setFixedTime(epoch);
  await startExam(page);
  const answer=await page.evaluate(()=>S.questions[0].options.indexOf(S.questions[0].correct));
  await page.locator('.option').nth(answer).click();
  await page.getByRole('button',{name:/Marcar/}).first().click();
  await page.locator('.exam-sheet summary').click();
  await page.getByRole('button',{name:'Questão 1, respondida, marcada para voltar'}).waitFor();
  await page.getByRole('button',{name:'Questão 2, em branco'}).click();
  await page.getByRole('button',{name:'Sair e salvar'}).click();
  await page.goto(url('azul'));
  await page.clock.setFixedTime(epoch+14*60000);
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  assert.equal(await page.locator('#clock').textContent(),'01:00');
  assert.match(await page.locator('.question-number').innerText(),/2 de 20/);
  await page.clock.setFixedTime(epoch+16*60000);
  await heading(page,'1 de 20 acertos',1).waitFor();
  await page.getByText('Tempo encerrado. A avaliação foi entregue automaticamente.').waitFor();
  assert.deepEqual(await page.locator('.assessment-counts dd').allTextContents(),['1','0','19']);
  assert.equal(await page.locator('.attempt-priority').count(),0);
  assert.deepEqual(await page.evaluate(()=>[read(perfKey).length,read(KEY).elapsed,Object.keys(learn.errors).length]),[1,900,0]);
  await page.goto(url('azul'));
  await page.getByRole('button',{name:'Ver resultado',exact:true}).click();
  await heading(page,'1 de 20 acertos',1).waitFor();
  assert.equal(await page.evaluate(()=>read(perfKey).length),1);
  await page.close();
}

async function manualAndStandard(browser) {
  const page = await pageFor(browser,1024,840);
  await page.clock.setFixedTime(epoch);
  await page.goto(url('rosa'));
  await page.evaluate(()=>customSetup());
  await page.locator('#exam-limit').selectOption('30');
  await page.locator('#custom-start').click();
  await page.locator('#clock').waitFor();
  await page.getByRole('button',{name:/Finalizar simulado/}).click();
  await page.getByText(/20 questões em branco/).waitFor();
  await page.locator('#dialog-yes').click();
  await heading(page,'0 de 20 acertos',1).waitFor();
  assert.deepEqual(await page.locator('.assessment-counts dd').allTextContents(),['0','0','20']);
  await page.evaluate(()=>prepare('sim',0));
  await page.getByRole('button',{name:'Começar avaliação'}).click();
  assert.equal(await page.locator('.exam-sheet').count(),0);
  assert.equal(await page.locator('.finish-compact').isDisabled(),true);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--no-proxy-server','--disable-background-networking']});
  try {
    await layouts(browser);
    await readingSurfaces(browser,null,4.5);
    await readingSurfaces(browser,'reforcado',7);
    await comparePalettes(browser);
    await readerAndResults(browser);
    await automaticSubmission(browser);
    await manualAndStandard(browser);
    assert.deepEqual(faults,[]);
    assert.deepEqual(outside,[]);
    console.log(`Chromium ${browser.version()}: ${layoutChecks} layouts, leitor, questões da tentativa, prazo após recarga e simulados. Sem exceções ou chamadas externas.`);
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
