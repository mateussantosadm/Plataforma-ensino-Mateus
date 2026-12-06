'use strict';
// Maintenance-only generator. No connection, execution, credentials or public RPC.
// Run the generated SELECT first. Do not run maintenance SQL without explicit approval,
// deployed compatible frontend/server, verified backup and completed real-Auth tests.
const quote=s=>"'"+String(s).replace(/'/g,"''")+"'";
function config(d,candidate,expectedRevision,contentKey){
 if(!['Administração de Marketing','Planejamento Orçamentário'].includes(d.discipline))throw Error('Scope');
 if(!/^[0-9a-f-]{36}$/.test(expectedRevision)||!contentKey||!d.baseHash.match(/^[0-9a-f]{32}$/))throw Error('Baseline');
 if(candidate.discipline!==d.discipline)throw Error('Discipline mismatch');
 const lookup=new Map();
 for(const bank of ['modules','simulations'])candidate.payload[bank].forEach((g,i)=>g.questions.forEach((q,j)=>lookup.set(String(q.id),{q,bank,group:i,position:j})));
 const seen=new Set(),changes=d.mappings.map(m=>{
   const x=lookup.get(m.newId);
   if(!x||x.bank!==m.bank||x.group!==m.group||x.position!==m.position||x.q.module!==m.module||seen.has(m.oldId))throw Error('Mapping mismatch '+m.oldId);
   seen.add(m.oldId);
   return {old_id:m.oldId,new_id:m.newId,bank:m.bank,group_no:m.group,pos:m.position,module_no:m.module,replacement:x.q};
 });
 if(changes.length!==(d.discipline==='Administração de Marketing'?365:27))throw Error('Unexpected changes');
 return {discipline:d.discipline,key:contentKey,revision:expectedRevision,hash:d.baseHash,total:d.total,changes};
}
function cte(c){
 const changes=quote(JSON.stringify(c.changes))+'::jsonb';
 const rebuild=bank=>"(select jsonb_agg(jsonb_set(g.item,'{questions}',(select jsonb_agg(coalesce(ch.replacement,q.item) order by q.n) from jsonb_array_elements(g.item->'questions') with ordinality q(item,n) left join changes ch on ch.bank="+quote(bank)+" and ch.group_no=g.n-1 and ch.pos=q.n-1 and ch.old_id=q.item->>'id') ) order by g.n) from jsonb_array_elements(l.payload->"+quote(bank)+") with ordinality g(item,n))";
 return "with live as (select * from public.osm_disciplines where content_key="+quote(c.key)+" and discipline="+quote(c.discipline)+"), changes as (select * from jsonb_to_recordset("+changes+") as c(old_id text,new_id text,bank text,group_no int,pos int,module_no int,replacement jsonb)), old_items as (select bank,g.n-1 as group_no,q.n-1 as pos,q.item from live l cross join lateral (values ('modules',l.payload->'modules'),('simulations',l.payload->'simulations')) b(bank,items) cross join lateral jsonb_array_elements(b.items) with ordinality g(item,n) cross join lateral jsonb_array_elements(g.item->'questions') with ordinality q(item,n)), rebuilt as (select l.*,jsonb_set(jsonb_set(l.payload,'{modules}',"+rebuild('modules')+"),'{simulations}',"+rebuild('simulations')+") as next_payload from live l), checks as (select l.content_key,l.discipline,l.revision,l.payload,l.next_payload,l.available,md5(l.payload::text)="+quote(c.hash)+" as base_hash_ok,l.revision="+quote(c.revision)+"::uuid as revision_ok,(select count(*) from old_items)="+c.total+" as inventory_ok,(select count(*) from changes c join old_items o on c.bank=o.bank and c.group_no=o.group_no and c.pos=o.pos and c.old_id=o.item->>'id' and c.module_no=(o.item->>'module')::int where c.new_id=c.replacement->>'id' and c.module_no=(c.replacement->>'module')::int)="+c.changes.length+" as mapping_ok,not exists(select 1 from changes c join old_items o on c.new_id=o.item->>'id') as no_collision,not exists(select 1 from osm_private.discipline_drafts d where d.content_key=l.content_key and d.opened) as no_admin_draft,not exists(select 1 from public.osm_study_progress p where p.discipline_key=l.content_key and jsonb_typeof(p.document->'draft:active')='object') as no_active_attempt,not exists(select 1 from osm_private.discipline_versions v where v.content_key=l.content_key and v.revision=l.revision and (v.payload is distinct from l.payload or v.discipline is distinct from l.discipline)) as archive_consistent from rebuilt l) ";
}
function preflight(c){return cte(c)+"select discipline,base_hash_ok,revision_ok,inventory_ok,mapping_ok,no_collision,no_admin_draft,no_active_attempt,archive_consistent,available,md5(next_payload::text) as candidate_hash,(base_hash_ok and revision_ok and inventory_ok and mapping_ok and no_collision and no_admin_draft and no_active_attempt and archive_consistent and available) as ready_for_review from checks";}
function migration(configs){
 if(configs.length!==2||new Set(configs.map(c=>c.discipline)).size!==2)throw Error('Both disciplines required');
 // Offline reviewed one-time maintenance script, never expose as an RPC.
 // Existing management and sync functions use this same advisory lock.
 let sql="BEGIN;\nSET LOCAL lock_timeout = '3s';\nSELECT pg_advisory_xact_lock(50505001);\nLOCK TABLE public.osm_disciplines, public.osm_study_progress, osm_private.discipline_drafts, osm_private.discipline_versions IN SHARE ROW EXCLUSIVE MODE;\n";
 for(const c of configs){
 sql+="DO $migration$ DECLARE r record; new_rev uuid; BEGIN\n"+cte(c)+"SELECT * INTO STRICT r FROM checks;\nIF NOT (r.base_hash_ok AND r.revision_ok AND r.inventory_ok AND r.mapping_ok AND r.no_collision AND r.no_admin_draft AND r.no_active_attempt AND r.archive_consistent AND r.available) THEN RAISE EXCEPTION 'Blocked catalog migration'; END IF;\nPERFORM osm_private.validate_payload(r.discipline,r.next_payload);\nPERFORM osm_private.discipline_cards(r.next_payload);\nINSERT INTO osm_private.discipline_versions(content_key,revision,discipline,payload,kind) VALUES(r.content_key,r.revision,r.discipline,r.payload,'publicada') ON CONFLICT DO NOTHING;\nnew_rev:=gen_random_uuid();\nUPDATE public.osm_disciplines SET payload=r.next_payload,revision=new_rev,updated_at=now() WHERE content_key=r.content_key AND revision=r.revision;\nIF NOT FOUND THEN RAISE EXCEPTION 'Concurrent catalog change'; END IF;\nINSERT INTO osm_private.discipline_versions(content_key,revision,discipline,payload,kind) VALUES(r.content_key,new_rev,r.discipline,r.next_payload,'publicada');\nEND $migration$;\n";
 }
 sql+="DO $limit$ BEGIN IF ((SELECT coalesce(sum(octet_length(payload::text)),0) FROM osm_private.discipline_versions)+(SELECT coalesce(sum(octet_length(payload::text)),0) FROM osm_private.discipline_drafts))>41943040 THEN RAISE EXCEPTION 'History quota exceeded'; END IF; END $limit$;\n";
 // Default is rollback; explicit human change required after approval.
 return sql+"ROLLBACK; -- REVIEW ONLY: never replace with COMMIT without explicit approval and tested recovery.\n";
}
if(typeof module!=='undefined')module.exports={config,preflight,migration};
