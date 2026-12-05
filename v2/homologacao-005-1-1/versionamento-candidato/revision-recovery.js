/* V2: recuperação local isolada, sem modificar o catálogo ou enviar dados. */
const OsmRevisionRecovery = (() => {
 'use strict';
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
 const integer=v=>Number.isSafeInteger(v)&&v>=0;
 const sameOptions=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(v=>b.includes(v));
 function valid(d){
  if(!record(d)||d.finished!==false||!['quiz','sim'].includes(d.type)||typeof d.title!=='string'||!integer(d.origin)||!integer(d.index)||!integer(d.elapsed)||typeof d.timed!=='boolean'||typeof d.mix!=='boolean'||!Array.isArray(d.questions)||!d.questions.length||d.questions.length>800||d.index>=d.questions.length||!record(d.answers)||!record(d.locked)||!record(d.flags))return false;
  const ids=new Map();
  for(const q of d.questions){if(!record(q)||!token(q.id)||ids.has(q.id)||!integer(q.module)||typeof q.topic!=='string'||typeof q.stem!=='string'||typeof q.why!=='string'||!Array.isArray(q.options)||q.options.length!==5||new Set(q.options).size!==5||!q.options.every(o=>typeof o==='string')||!q.options.includes(q.correct))return false;ids.set(q.id,q)}
  return Object.entries(d.answers).every(([id,a])=>ids.has(id)&&ids.get(id).options.includes(a))&&Object.entries(d.locked).every(([id,v])=>ids.has(id)&&typeof v==='boolean'&&(!v||Object.hasOwn(d.answers,id)))&&Object.entries(d.flags).every(([id,v])=>ids.has(id)&&typeof v==='boolean');
 }
 function classify(d,active,revision){
  if(d==null||d.finished===true)return 'none';
  if(!valid(d))return 'invalid';
  if(d.revision!==undefined&&(!token(d.revision)||d.revision!==revision))return 'legacy';
  const ids=new Map(active.map(q=>[q.id,q]));
  return d.questions.every(q=>{const a=ids.get(q.id);return a&&a.stem===q.stem&&a.correct===q.correct&&a.module===q.module&&a.topic===q.topic&&a.why===q.why&&sameOptions(a.options,q.options)})?'current':'legacy';
 }
 // Cópia sem sobrescrita. Nenhuma exclusão; se a quota falhar, o chamador bloqueia a transição.
 function archive(storage,key,kind,data){
  if(!['local','cloud'].includes(kind)||!record(data))throw Error('Registro de recuperação inválido.');
  const raw=JSON.stringify({kind,data});
  const prefix=key+':revision-recovery-v1:'+kind+':';
  const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>k?.startsWith(prefix));
  for(const k of keys)if(storage.getItem(k)===raw)return k;
  if(keys.length>=100)throw Error('Limite de registros de recuperação atingido.');
  const k=prefix+crypto.randomUUID();
  if(storage.getItem(k)!==null)throw Error('Colisão no arquivo de recuperação.');
  storage.setItem(k,raw);
  if(storage.getItem(k)!==raw)throw Error('Não foi possível verificar a cópia.');
  return k;
 }
 function list(storage,key){
  const prefix=key+':revision-recovery-v1:',rows=[];
  for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;try{const r=JSON.parse(storage.getItem(k));if(['local','cloud'].includes(r.kind)&&record(r.data))rows.push({key:k,...r})}catch{}}
  return rows;
 }
 function cloudIsStale(d,revision){return d!==null&&d!==undefined&&(!record(d)||d.revision!==revision)}
 return {valid,classify,archive,list,cloudIsStale};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=OsmRevisionRecovery;
