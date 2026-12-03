'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../progress-backup.js'), 'utf8');
const backup = vm.runInNewContext(source + '\nOsmProgressBackup', {TextEncoder,TextDecoder,crypto,btoa,atob});
const personal = 'mateus-disciplina:primeira:estudante:learning-v1';
const history = 'mateus-disciplina:segunda:estudante:performance-v1';
const theme = 'mateus-theme-465:estudante';
const cycle = 'mateus-osm-v3-2:estudante:sorteio-v1:quiz-0';
const notes = {notes:{'c:0:1':'Anotação com < e >'}, favorites:{'q:45':true}, done:{'c:0:1':true},
  errors:{45:'pending'}, flash:{'card-1':'hard'}};
const attempts = [{at:1000,title:'Quiz',type:'quiz',kind:'quiz',elapsed:18,
  items:[{id:'45',module:0,topic:'Tema',correct:false}]}];

function browser(entries = [], failOn) {
  const values = new Map(entries.map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { if (key === failOn) throw Error('quota'); values.set(key, value); },
    removeItem(key) { values.delete(key); }
  };
}

test('transfere dados das duas disciplinas, ciclo legado e tema sem incluir sessão ou outra conta', () => {
  const entries = [[personal,notes],[history,attempts],[theme,'light'],[cycle,{used:['q1',-4]}]];
  const source = browser([...entries,['sb-project-auth-token','token-sintetico'],
    ['mateus-disciplina:primeira:outro:learning-v1',notes],['mateus-disciplina:primeira:estudante',{answers:{}}],
    ['mateus-v2-browser-id','dispositivo']]);
  const text = backup.create(source,'estudante');
  assert.deepEqual(JSON.parse(text).records,entries);
  const target = browser();
  assert.equal(backup.restore(target,'estudante',text).restored,4);
  assert.equal(backup.create(target,'estudante'),text);
  assert.equal(backup.restore(target,'estudante',text).restored,0);
});

test('preserva registros diferentes do destino e restaura somente as chaves ausentes', () => {
  const text = backup.create(browser([[personal,notes],[theme,'light']]),'estudante');
  const target = browser([[theme,'dark']]);
  const result = backup.restore(target,'estudante',text);
  assert.equal(result.restored,1);
  assert.equal(result.conflicts,1);
  assert.equal(target.getItem(theme),'"dark"');
});

test('recusa arquivo incompatível, conta diferente, duplicata, chave alheia e dados inválidos sem gravar', () => {
  const text = backup.create(browser([[theme,'light'],[personal,notes]]),'estudante');
  const target = browser();
  assert.throws(() => backup.restore(target,'outro',text),/outra conta/);
  assert.throws(() => backup.restore(target,'estudante','x'.repeat(backup.maxBytes+1)),/limite/);
  assert.throws(() => backup.restore(target,'estudante','{'),/JSON válido/);
  for (const mutate of [
    x => {x.version = 2;},
    x => {x.records.push(x.records[0]);},
    x => {x.records.push(['sb-projeto-auth-token','valor']);},
    x => {x.records[1][1].notes['c:0:1'] = {};},
    x => {x.records[1][1].errors = JSON.parse('{"__proto__":"done"}');},
  ]) {
    const changed = JSON.parse(text);
    mutate(changed);
    assert.throws(() => backup.restore(target,'estudante',JSON.stringify(changed)));
    assert.equal(target.length,0);
  }
});

test('remove somente as novas gravações quando uma restauração ultrapassa a cota', () => {
  const text = backup.create(browser([[personal,notes],[history,attempts],[theme,'light']]),'estudante');
  const target = browser([[theme,'dark']],history);
  assert.throws(() => backup.restore(target,'estudante',text),/espaço disponível/);
  assert.equal(target.length,1);
  assert.equal(target.getItem(theme),'"dark"');
});

test('cifragem não revela dados, rejeita alteração e preserva a verificação de conta', async () => {
  const phrase='frase de ensaio com mais de doze caracteres';
  const text=backup.create(browser([[personal,notes]]),'estudante');
  const cipher=await backup.seal(text,phrase);
  assert.doesNotMatch(cipher,/Anotação|estudante/);
  assert.equal(await backup.unseal(cipher,phrase),text);
  assert.equal(await backup.unseal(text,''),text);
  await assert.rejects(backup.unseal(cipher,''),/Informe a frase/);
  await assert.rejects(backup.unseal(cipher,'senha diferente'),/incorreta ou arquivo/);
  const corrupted=JSON.parse(cipher);
  corrupted.cipher=(corrupted.cipher[0]==='A'?'B':'A')+corrupted.cipher.slice(1);
  await assert.rejects(backup.unseal(JSON.stringify(corrupted),phrase),/incorreta ou arquivo/);
  const target=browser();
  assert.throws(()=>backup.restore(target,'outra-conta',text),/outra conta/);
  assert.equal(target.length,0);
});

test('falha no segundo registro desfaz a primeira gravação sem apagar o anterior', () => {
  const target=browser([[personal,notes]],history);
  const previous=target.getItem(personal);
  assert.throws(()=>backup.writeRecords(target,[[personal,JSON.stringify({notes:{}})],[history,'[]']]),/quota/);
  assert.equal(target.getItem(personal),previous);
  assert.equal(target.getItem(history),null);
});
