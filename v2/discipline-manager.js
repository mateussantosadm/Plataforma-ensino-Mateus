'use strict';

const OsmDisciplineManager=(()=>{
 const text=value=>typeof value==='string'&&value.trim();
 const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 const fail=(path,message)=>{throw new OsmContent.ValidationError(path,message);};

 function mergePatch(base, patch){
  if(!base||!isObject(patch)||!Object.keys(patch).length||
     Object.keys(patch).some(key=>!['modules','simulations'].includes(key))){
   fail('patch','selecione uma disciplina e use módulos ou simulados.');
  }
  const next=structuredClone(base);
  for(const [bank,updates] of Object.entries(patch)){
   if(!Array.isArray(updates)||!updates.length)fail('patch.'+bank,'informe uma lista de grupos.');
   const touched=new Set();
   for(const item of updates){
    if(!isObject(item)||!Number.isInteger(item.id)||!next[bank][item.id]||touched.has(item.id))
     fail('patch.'+bank,'referência de grupo inválida ou duplicada.');
    touched.add(item.id);
    const allowed=bank==='modules'?['intro','source','questions','review','study']:['title','questions'];
    const entries=Object.entries(item).filter(([key])=>key!=='id');
    if(!entries.length||entries.some(([key])=>!allowed.includes(key)))fail('patch.'+bank,'campo de atualização desconhecido.');
    for(const [key,value] of entries){
     if(key==='study'){
      const studyKeys=['title','recap','chapters','mindmap','mapDiagrams','examTips','comparison','flashcards'];
      if(!isObject(value)||Object.keys(value).some(name=>!studyKeys.includes(name)))fail('patch.study','campo de material desconhecido.');
      next[bank][item.id].study={...next[bank][item.id].study,...value};
     }else next[bank][item.id][key]=value;
    }
   }
  }
  return next;
 }

 function parse(textFile,base){
  if(new TextEncoder().encode(textFile).length>OsmContent.maxBytes)fail('arquivo','o JSON deve ter até 5 MB.');
  let parsed;
  try{parsed=JSON.parse(textFile);}catch{fail('arquivo','JSON inválido. Revise a sintaxe.');}
  const patched=isObject(parsed)&&Object.hasOwn(parsed,'patch');
  if(patched&&Object.keys(parsed).some(key=>key!=='patch'))fail('patch','não combine alterações parciais e pacote integral.');
  const result=OsmContent.parseImport(patched?JSON.stringify(mergePatch(base,parsed.patch)):textFile);
  const ids=new Set(),stableIds=new Set();
  result.payload.modules.forEach((module,i)=>{
   for(const collection of ['chapters','mapDiagrams']){
    for(const [index,item] of (module.study?.[collection]||[]).entries()){
     if(!Object.hasOwn(item,'progressId'))continue;
     const id=item.progressId, composite=collection+':'+id;
     if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id)||stableIds.has(composite))
      fail('modules['+(i+1)+'].study.'+collection+'['+(index+1)+'].progressId','identificador inválido ou repetido.');
     stableIds.add(composite);
    }
   }
   const cards=module.study?.flashcards;
   if(cards===undefined)return;
   const path='modules['+(i+1)+'].study.flashcards';
   if(!Array.isArray(cards)||cards.length>200)fail(path,'esperada uma lista com até 200 cartões.');
   cards.forEach((c,j)=>{
    if(!isObject(c)||typeof c.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(c.id)||ids.has(c.id)||
       !text(c.front)||!Array.isArray(c.points)||!c.points.length||!c.points.every(text)||
       ['topic','tip','source','kind'].some(key=>Object.hasOwn(c,key)&&typeof c[key]!=='string')){
     fail(path+'['+(j+1)+']','informe ID único, pergunta e respostas em texto.');
    }
    ids.add(c.id);
   });
  });
  return {...result,patched};
 }

 function open({app,rpc,back,changed,initialKey=null}){
  const element=(tag,label,cls)=>{
   const node=document.createElement(tag);
   if(label!==undefined)node.textContent=label;
   if(cls)node.className=cls;
   return node;
  };
  const button=(label,fn,cls='btn secondary')=>{
   const node=element('button',label,cls);node.type='button';node.onclick=fn;return node;
  };
  const page=element('section',undefined,'card discipline-manager');
  const status=element('p','','small muted');status.setAttribute('role','status');
  const list=element('section',undefined,'discipline-list');
  const detail=element('section',undefined,'discipline-detail');
  const summary=element('p','','muted');
  const layout=element('div',undefined,'discipline-layout');
  page.append(element('h1','Gerenciar disciplinas'),summary,button('Voltar aos estudos',back),status,layout);
  layout.append(list,detail);
  app.replaceChildren(page);window.scrollTo(0,0);
  let selection=0, busy=false;
  async function call(action,input={}){
   const response=await rpc('osm_manage_disciplines',{p_action:action,...input});
   if(response.error)throw response.error;
   return response.data;
  }
  function report(error){
   status.textContent=error?.code==='42501'?'A operação exige autorização administrativa.':
    error?.code==='40001'?'A disciplina mudou em outra sessão. Reabra os detalhes antes de continuar.':
    error?.code==='PGRST202'?'Gerenciador indisponível neste ambiente. O SQL administrativo ainda não está acessível.':
    error?.code==='54000'?'O limite do histórico foi atingido. Nenhuma alteração foi gravada.':
    error?.code==='22023'||error instanceof OsmContent.ValidationError?error.message:'Não foi possível concluir a operação.';
  }
  async function action(name,input,success){
   if(busy)return;
   busy=true;status.textContent='Processando…';
   try{
    const result=await call(name,input);
    if(!page.isConnected)return;
    status.textContent=success;
    changed(name,result.content_key);
    if(page.isConnected)await refresh(result.content_key);
   }catch(error){report(error);}
   finally{busy=false;}
  }
  const date=value=>value?new Date(value).toLocaleString('pt-BR'):'Sem data';
  const state=item=>item.available===true?'Ativa':item.available===false?'Arquivada':'Rascunho';
  function download(value){
   const url=URL.createObjectURL(new Blob([JSON.stringify({discipline:value.discipline,payload:value.payload},null,2)],{type:'application/json'}));
   const link=element('a');link.href=url;link.download='disciplina-v2.json';page.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function preview(payload){
   const block=element('section',undefined,'discipline-preview');
   const labels={questions:'Questões',chapters:'Capítulos',flashcards:'Flashcards',maps:'Mapas mentais',
    tips:'Dicas',simulations:'Simulados',sections:'Seções de aula',summaries:'Resumos',modules:'Módulos'};
   const metrics=element('dl',undefined,'discipline-metrics');
   const persisted=OsmContent.forReading(payload);
   const values=OsmStudyMaterials.metrics(persisted);
   for(const [key,label] of Object.entries(labels)){
    const cell=element('div');cell.append(element('dt',label),element('dd',values[key]));metrics.append(cell);
   }
   block.append(metrics);
   for(const group of persisted.modules){
    const row=element('details');row.append(element('summary',group.title));
    if(group.intro)row.append(element('p',group.intro));
    if(group.study?.recap)row.append(element('p',group.study.recap));
    for(const chapter of group.study?.chapters||[]){
     const chapterView=element('details');chapterView.append(element('summary',chapter.title));
     if(chapter.summary)chapterView.append(element('p',chapter.summary));
     for(const part of chapter.sections){
      chapterView.append(element('h4',part.title));
      for(const paragraph of part.paragraphs)chapterView.append(element('p',paragraph));
     }
     row.append(chapterView);
    }
    const examples=element('ul');
    for(const question of group.questions.slice(0,3))examples.append(element('li',question.stem+' · Gabarito: '+question.correct));
    for(const map of group.study?.mapDiagrams?.slice(0,3)||[])examples.append(element('li','Mapa: '+map.title+' · '+map.center));
    for(const tip of group.study?.examTips?.slice(0,3)||[])examples.append(element('li','Dica: '+tip.title+' · '+tip.text));
    for(const card of OsmStudyMaterials.flashDeck(persisted,group.id).slice(0,3))examples.append(element('li','Cartão: '+card.front));
    row.append(element('p','Amostra de questões e materiais','small muted'),examples);
    block.append(row);
   }
   const simulations=element('details');
   simulations.append(element('summary','Cadernos de simulado'));
   for(const book of persisted.simulations)simulations.append(element('p',book.title+' · '+book.questions.length+' questões'));
   block.append(simulations);
   return block;
  }

  function editor(current,key,expected){
   const name=element('input');name.type='text';name.maxLength=100;name.id='discipline-name';name.value=current?.discipline||'';
   const file=element('input');file.type='file';file.id='discipline-file';file.accept='.json,application/json';
   const label=(target,title)=>{const label=element('label',title);label.htmlFor=target;return label;};
   const reportNode=element('p','Nenhum arquivo selecionado.','small muted');reportNode.setAttribute('role','status');
   const contents=element('div');
   let candidate=null, version=0;
   const save=button('Salvar rascunho',()=>{
    if(!candidate)return;
    try{
     const title=OsmContent.disciplineName(name.value);
     void action('save',{p_key:key,p_expected:expected,p_name:title,p_payload:candidate},'Rascunho salvo e validado no servidor.');
    }catch(error){reportNode.textContent=error.message;}
   },'btn');
   save.disabled=true;
   file.onchange=async()=>{
    const generation=++version;candidate=null;save.disabled=true;contents.replaceChildren();
    const requested=file.files[0];
    if(!requested){reportNode.textContent='Nenhum arquivo selecionado.';return;}
    reportNode.textContent='Validando arquivo…';
    try{
     if(requested.size>OsmContent.maxBytes)fail('arquivo','o JSON deve ter até 5 MB.');
     const parsed=parse(await requested.text(),current?.payload);
     if(generation!==version||!file.isConnected)return;
     if(parsed.suggestedName)name.value=parsed.suggestedName;
     contents.append(preview(parsed.payload));
     candidate=parsed.payload;save.disabled=false;
     reportNode.textContent='Validação local concluída. '+(parsed.patched?'Atualização parcial. ':'Pacote integral. ')+'Confira a pré-visualização e salve o rascunho para validar no servidor.';
    }catch(error){if(generation===version)reportNode.textContent=error instanceof OsmContent.ValidationError?'Arquivo inválido. '+error.message:'Não foi possível abrir o arquivo.';}
   };
   detail.append(element('h3','Importar JSON'),label(name.id,'Nome da disciplina'),name,label(file.id,'Arquivo JSON da disciplina'),file,reportNode,save,contents);
  }

  async function display(key){
   const request=++selection;
   detail.replaceChildren(element('p','Carregando detalhes…'));
   if(!key){detail.replaceChildren(element('h2','Nova disciplina'));editor(null,null,null);return;}
   try{
    const data=await call('detail',{p_key:key});
    if(request!==selection||!page.isConnected)return;
    const draft=data.draft, live=data.published, current=draft||live, expected=current.revision;
    detail.replaceChildren(element('h2',current.discipline),element('p',
     (live?state(live):'Ainda não publicada')+(draft?' · Rascunho aberto':'')+' · '+date(current.updated_at),'muted'),
     element('p','Revisão '+current.revision,'small'),button('Exportar '+(draft?'rascunho':'disciplina'),()=>download(current)));
    try{
     parse(JSON.stringify({discipline:current.discipline,payload:current.payload}));
     detail.append(element('p',draft?'Rascunho validado · aprovação pendente':'Validação estrutural concluída','small muted'),preview(current.payload));
    }catch(error){detail.append(element('p','Integridade do conteúdo: '+error.message,'notice'));}
    if(draft)detail.append(button(live?.available===false?'Aprovar revisão arquivada':'Aprovar e publicar',()=>{
     if(confirm(live?.available===false?'Publicar a revisão mantendo a disciplina arquivada?':'Aprovar esta revisão para os estudantes?'))
      void action('publish',{p_key:key,p_expected:expected},'Revisão aprovada.');
    },'btn'));
    if(live)detail.append(button(live.available?'Arquivar disciplina':'Restaurar disciplina',()=>{
     if(confirm(live.available?'Arquivar esta disciplina e preservar os conteúdos e o progresso?':'Disponibilizar esta disciplina novamente?'))
      void action(live.available?'archive':'restore',{p_key:key,p_expected:live.revision},'Disponibilidade atualizada.');
    }));
    if(data.versions.length){
     const history=element('section',undefined,'discipline-history');history.append(element('h3','Histórico de versões'));
     for(const item of data.versions){
      const row=element('div',undefined,'adminline');
      row.append(element('strong',item.discipline+' · '+item.kind),element('p',date(item.saved_at)+' · '+item.revision,'small muted'));
      row.append(button('Exportar versão',async()=>{try{download(await call('detail',{p_key:key,p_version:item.revision}));}catch(error){report(error);}}),
       button('Restaurar como rascunho',()=>{
        if(confirm('Preparar esta versão como rascunho para aprovação? A revisão atual será preservada.'))
         void action('restore_version',{p_key:key,p_version:item.revision,p_expected:expected},'Versão restaurada como rascunho.');
       }));
      history.append(row);
     }
     detail.append(history);
    }
    editor(current,key,expected);
   }catch(error){if(request===selection){detail.replaceChildren();report(error);}}
  }

  async function refresh(key){
   try{
    const data=await call('list');
    if(!page.isConnected)return;
    const items=data.disciplines;
    const count=(n,singular,plural)=>n+' '+(n===1?singular:plural);
    summary.textContent=[
     count(items.length,'disciplina','disciplinas'),
     count(items.filter(item=>item.available===true).length,'ativa','ativas'),
     count(items.filter(item=>item.available===false).length,'arquivada','arquivadas'),
     count(items.filter(item=>item.draft_revision).length,'rascunho aberto','rascunhos abertos'),
    ].join(' · ');
    list.replaceChildren(button('Nova disciplina',()=>void display(null),'btn'));
    for(const item of items){
     const row=element('section',undefined,'adminline');
     row.append(element('strong',item.discipline),element('p',state(item)+
      (item.available!==null&&item.draft_revision?' · Rascunho aberto':'')+' · '+date(item.updated_at||item.draft_updated_at),'small muted'),
      button('Abrir '+item.discipline,()=>void display(item.content_key)));
     list.append(row);
    }
    if(data.legacy.length){
     list.append(element('h3','Acervo legado'));
     for(const item of data.legacy)list.append(element('p',item.discipline+' · '+date(item.archived_at),'small'),
      button('Exportar arquivo legado',async()=>{try{download(await call('legacy',{p_version:item.archive_id}));}catch(error){report(error);}}));
    }
    await display(key);
   }catch(error){report(error);}
  }
  void refresh(initialKey);
 }
 return {parse,open};
})();
