'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
test('não oferece exportação ou restauração manual ao aluno',()=>{
 assert.doesNotMatch(html, /progress-export|progress-import|progress-phrase|progress-file|mountProgressBackup|exportProgress\(|downloadProgress\(|Baixar cópia|Restaurar cópia/);
});
test('preserva sincronização, conflitos, leitura e proteção interna',()=>{
 for(const marker of ['OsmProgressBackup.create(', 'OsmProgressBackup.writeRecords(', 'OsmProgressSync.make(', 'id="sync-details"', 'Confirmar vínculo dos registros locais','Retomar leitura salva','osm_sync_study_progress','sync-recovery-v1']) assert.ok(html.includes(marker),marker);
 assert.doesNotMatch(html,/Os dados não são sincronizados entre dispositivos/);
 assert.match(html,/O progresso é sincronizado automaticamente/);
});
test('scripts inline continuam sintaticamente válidos',()=>{
 for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) if(match[1].trim()) new vm.Script(match[1]);
});
