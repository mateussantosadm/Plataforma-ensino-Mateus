/* V2 — protótipo offline. Não carrega no index, não escreve em storage nem banco. */
const OsmQuestionVersioning = (() => {
  'use strict';
  const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ?
    Object.fromEntries(Object.keys(v).sort().map(k => [k,canonical(v[k])])) : v;
  const equal = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  const clone = v => structuredClone(v);
  const requireOk = (condition,message) => { if (!condition) throw Error(message); };
  const token = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
  function locate(payload) {
    const rows = new Map();
    for (const [bank,groups] of [['quiz',payload.modules],['simulado',payload.simulations]]) {
      for (const group of groups) group.questions.forEach((question,position) => {
        requireOk(token(question.id) && !rows.has(question.id),'ID inválido ou duplicado');
        rows.set(question.id,{bank,group_id:group.id,position,question});
      });
    }
    return rows;
  }
  function withoutQuestions(payload) {
    const copy = clone(payload);
    for (const group of [...copy.modules,...copy.simulations]) delete group.questions;
    return copy;
  }
  function build({base, candidate, manifest, expectedRevision}) {
    requireOk(token(expectedRevision) && manifest.base_revision===expectedRevision,'Revisão base divergente');
    requireOk(Array.isArray(manifest.changes) && manifest.changes.length>0,'Manifesto vazio');
    requireOk(equal(withoutQuestions(base),withoutQuestions(candidate)),'Estrutura ou material de estudo alterado');
    const old = locate(base), active = locate(candidate), retired = new Map(), added = new Set();
    requireOk(old.size===active.size,'Quantidade de questões alterada');
    for (const row of manifest.changes) {
      const before = row.old_question, after = row.new_question;
      const a = old.get(before?.id), b = active.get(after?.id);
      requireOk(a && b && !retired.has(before.id) && !added.has(after.id),'Vínculo ausente ou repetido');
      requireOk(!active.has(before.id) && !old.has(after.id),'ID antigo reutilizado ou mantido no catálogo ativo');
      for (const loc of [a,b]) requireOk(loc.bank===row.bank && equal(loc.group_id,row.group_id) && loc.position===row.position,'Posição ou banco divergente');
      requireOk(equal(a.question,before) && equal(b.question,after) && equal(before.module,after.module),'Conteúdo do vínculo divergente');
      retired.set(before.id,clone(row)); added.add(after.id);
    }
    for (const [id,row] of old) if (!retired.has(id)) requireOk(equal(row,active.get(id)),'Questão não prevista alterada');
    for (const id of active.keys()) requireOk(old.has(id)||added.has(id),'Nova questão sem vínculo');
    const archived = id => retired.has(id) ? clone(retired.get(id)) : null;
    const archivedIds = () => [...retired.keys()];
    const stats = {active:active.size,retired:retired.size,retained:old.size-retired.size};
    // A relação antigo/novo é editorial; nunca uma equivalência de desempenho.
    async function preview({learn={},history=[],document={},localDraft=null,digest}) {
      requireOk(typeof digest==='function','Função de identidade V2 necessária');
      const records=[];
      for (const [id,row] of retired) {
        const key=await digest(['question',id]);
        const error=learn.errors?.[id], remoteError=document['err:'+key];
        const favorite=learn.favorites?.['q:'+id]===true, remoteFavorite=document['fav:q:'+key]===true;
        if (favorite || remoteFavorite || ['done','pending'].includes(error) || ['done','pending'].includes(remoteError)) {
          records.push({id,newId:row.new_question.id,question:clone(row.old_question),favorite,remoteFavorite,error:error??null,remoteError:remoteError??null});
        }
      }
      const attempts=[...history.map(a=>({source:'local',attempt:a})),...Object.entries(document).filter(([k,v])=>k.startsWith('history:')&&v).map(([,v])=>({source:'remote',attempt:v}))];
      // Não inferir a revisão da tentativa: o formato legado não a registra.
      const historical=attempts.flatMap(({source,attempt:a})=>(a?.items||[]).filter(i=>retired.has(i.id)).map(i=>({source,attemptId:a.syncId??null,archivedCatalogRevision:expectedRevision,item:clone(i)})));
      const cloudDraft=document['draft:active'];
      // Toda tentativa incompleta bloqueia a troca: nem mesmo as que contêm apenas IDs mantidos.
      const pending=Boolean((localDraft && !localDraft.finished)||cloudDraft);
      return {records,historical,blockedByDraft:pending,decision:pending?'finish_or_archive_draft':'review_required',
        // Não retorna nenhuma mutação nem novo estado de acertos.
        writes:0};
    }
    return {stats,archived,archivedIds,preview};
  }
  return {build};
})();
if (typeof module!=='undefined' && module.exports) module.exports=OsmQuestionVersioning;
