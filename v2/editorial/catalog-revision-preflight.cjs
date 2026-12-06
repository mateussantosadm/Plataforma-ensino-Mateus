'use strict';
// Offline preflight: never writes to Supabase, changes history or weakens the RPC.
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
  return v;
}
function same(a,b) { return JSON.stringify(canonical(a))===JSON.stringify(canonical(b)); }
function index(payload) {
  const m=new Map();
  for(const bank of ['modules','simulations']) {
    if(!Array.isArray(payload[bank])) throw Error('Invalid bank '+bank);
    payload[bank].forEach((g,i)=>{
      if(g.id!==i || !Array.isArray(g.questions)) throw Error('Invalid group '+bank+':'+i);
      g.questions.forEach((q,j)=>{
        const id=String(q.id);
        if(!id || m.has(id) || !Number.isInteger(q.module)) throw Error('Invalid or duplicate ID '+id);
        m.set(id,{bank,group:i,position:j,module:q.module,q});
      });
    });
  }
  return m;
}
function prepare(original,candidate,{prefix,total,expectedChanges}) {
  const old=index(original),next=index(candidate);
  if(old.size!==total||next.size!==total)throw Error('Unexpected inventory');
  for(const bank of ['modules','simulations']){
    const a=original[bank],b=candidate[bank];
    if(a.length!==b.length)throw Error('Group count changed');
    a.forEach((g,i)=>{
      const {questions:qa,...ga}=g,{questions:qb,...gb}=b[i];
      if(!same(ga,gb)||qa.length!==qb.length)throw Error('Study material or group changed');
    });
  }
  const mappings=[],unchanged=[];
  const position=(x,y)=>x.bank===y.bank&&x.group===y.group&&x.position===y.position&&x.module===y.module;
  for(const [id,x] of old){
    if(next.has(id)){
      const y=next.get(id);
      if(!position(x,y)||!same(x.q,y.q))throw Error('Existing ID changed: '+id);
      unchanged.push(id);continue;
    }
    const newId=prefix+id,y=next.get(newId);
    if(!y||old.has(newId)||!position(x,y))throw Error('Invalid replacement '+id);
    mappings.push({oldId:id,newId,bank:x.bank,group:x.group,position:x.position,module:x.module});
  }
  if(mappings.length!==expectedChanges||mappings.length+unchanged.length!==total)throw Error('Unexpected replacement count');
  if(new Set(mappings.map(x=>x.newId)).size!==mappings.length)throw Error('Repeated new ID');
  return {total,unchanged:unchanged.length,mappings};
}
// Preserve the history verbatim; classify only its presentation. Older entries may
// remain in the full archive, but retired/unknown questions never count as current mastery.
function historyView(history,payload) {
  const active=index(payload),current=[],legacy=[],invalid=[];
  for(const entry of history){
    if(!entry||!Array.isArray(entry.items)){invalid.push(entry);continue;}
    for(const item of entry.items){
      const target=active.get(String(item?.id));
      if(typeof item?.correct!=='boolean'||!target||item.module!==target.module){
        legacy.push({attemptId:entry.syncId,item});continue;
      }
      current.push({attemptId:entry.syncId,item});
    }
  }
  return {current,legacy,invalid};
}
if(typeof module!=='undefined') module.exports={prepare,historyView,index,same};
