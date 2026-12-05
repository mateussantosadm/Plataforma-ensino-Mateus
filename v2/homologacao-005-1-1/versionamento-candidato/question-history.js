/* Componente isolado de homologação. Nenhuma escrita em progresso ou catálogo. */
const OsmQuestionHistory = (() => {
  'use strict';
  const token = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
  const uuid = v => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  function references({activeIds,learn={},history=[]}) {
    const active=new Set(activeIds), ids=new Set();
    const add=id=>{if(token(id)&&!active.has(id))ids.add(id)};
    for(const [k,v] of Object.entries(learn.favorites||{}))if(v===true&&k.startsWith('q:'))add(k.slice(2));
    for(const [k,v] of Object.entries(learn.errors||{}))if(['done','pending'].includes(v))add(k);
    for(const attempt of history)for(const row of attempt?.items||[])add(row.id);
    return [...ids].sort();
  }
  async function load({rpc,key,revision,ids,activeIds=[]}) {
    if(typeof rpc!=='function'||typeof key!=='string'||!key||key.length>128||!uuid(revision)||!Array.isArray(ids)||ids.length>20||!ids.length||!ids.every(token))throw Error('Consulta histórica inválida.');
    const active=new Set(activeIds), requested=[...new Set(ids)];
    if(requested.some(id=>active.has(id)))throw Error('Questão ativa não pode ser consultada como arquivada.');
    const {data,error}=await rpc('osm_question_history',{p_key:key,p_revision:revision,p_ids:requested});
    if(error)throw Error('Não foi possível consultar o histórico. Os registros locais permanecem intactos.');
    if(data?.archive_revision!==revision||!Array.isArray(data.questions))throw Error('Resposta histórica inválida.');
    const seen=new Set();
    for(const q of data.questions){if(!requested.includes(q?.id)||seen.has(q.id)||typeof q.stem!=='string'||!Array.isArray(q.options)||q.options.length!==5||!q.options.every(x=>typeof x==='string')||!q.options.includes(q.correct)||typeof q.why!=='string')throw Error('Resposta histórica inválida.');seen.add(q.id)}
    return {revision,questions:structuredClone(data.questions),missing:requested.filter(id=>!seen.has(id))};
  }
  function render(container,result) {
    const doc=container.ownerDocument;
    const create=(tag,value)=>{const el=doc.createElement(tag);el.textContent=value;return el};
    const fragment=doc.createDocumentFragment();
    fragment.append(create('h2','Questões arquivadas — somente consulta'),create('p','Versão consultada: '+result.revision),create('p','A consulta não comprova a revisão em que a tentativa foi feita. Nenhum resultado é transferido para questões novas.'));
    for(const q of result.questions){const section=doc.createElement('section');section.append(create('h3',q.topic||q.id),create('p',q.stem));const ol=doc.createElement('ol');for(const option of q.options)ol.append(create('li',option));section.append(ol,create('p','Gabarito da versão arquivada: '+q.correct),create('p',q.why));fragment.append(section)}
    if(result.missing.length)fragment.append(create('p',result.missing.length+' registro(s) não localizado(s) nesta versão. O histórico não foi apagado.'));
    container.replaceChildren(fragment);
  }
  return {references,load,render};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=OsmQuestionHistory;
