const OsmProgressBackup = (() => {
  'use strict';

  const format = 'central-estudos-v2-progresso';
  const maxBytes = 10 * 1024 * 1024;
  const maxFileBytes = 4 * Math.ceil((maxBytes + 16) / 3) + 512;
  const encryptedFormat = format + '-cifrado';
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const bounded = (value, limit) => typeof value === 'string' && value.length <= limit;
  const count = value => Number.isSafeInteger(value) && value >= 0;
  const oneOf = (...values) => value => values.includes(value);
  const chapter = /^c:\d+:\d+$/;
  const saved = /^(?:[cm]:\d+:\d+|q:.+)$/su;
  const learning = {
    errors: [/.+/su, oneOf('pending', 'done')],
    favorites: [saved, oneOf(true)],
    done: [chapter, oneOf(true)],
    notes: [chapter, value => bounded(value, 4000)],
    flash: [/.+/su, oneOf('hard', 'known')]
  };

  function scope(key, userId) {
    if (key === 'mateus-theme-465:' + userId) return 'theme';
    const parts = key.split(':');
    const [prefix] = parts;
    let accountIndex;
    if (prefix === 'mateus-osm-v3-2') accountIndex = 1;
    else if (prefix === 'mateus-disciplina' && /^[a-zA-Z0-9_-]{1,128}$/.test(parts[1])) accountIndex = 2;
    else return null;
    if (parts[accountIndex] !== userId) return null;
    const suffix = parts.slice(accountIndex + 1).join(':');
    if (suffix === 'learning-v1' || suffix === 'performance-v1') return suffix;
    if (/^sorteio-v1:(?:sim-compartilhado|personalizado|quiz-\d+)$/.test(suffix)) return 'draw';
    return null;
  }

  function valid(type, value) {
    if (type === 'theme') return value === 'dark' || value === 'light';
    if (type === 'learning-v1') return record(value) && Object.entries(value).every(([kind, items]) => {
      if (!Object.hasOwn(learning, kind) || !record(items)) return false;
      const [pattern, check] = learning[kind];
      return Object.entries(items).every(([id, item]) =>
        !Object.hasOwn(Object.prototype, id) && pattern.test(id) && check(item));
    });
    if (type === 'draw') return record(value) && Object.keys(value).length === 1 &&
      Array.isArray(value.used) && value.used.every(id => Number.isSafeInteger(id) || typeof id === 'string');
    return Array.isArray(value) && value.every(attempt =>
      record(attempt) && (Object.keys(attempt).length === 6 ||
        (Object.keys(attempt).length === 7 && typeof attempt.syncId === 'string' &&
          /^[A-Za-z0-9_-]{1,80}$/.test(attempt.syncId))) &&
      count(attempt.at) && typeof attempt.title === 'string' &&
      ['sim','quiz'].includes(attempt.type) && typeof attempt.kind === 'string' &&
      count(attempt.elapsed) && Array.isArray(attempt.items) && attempt.items.every(item =>
        record(item) && Object.keys(item).length === 4 &&
        typeof item.id === 'string' && count(item.module) && typeof item.topic === 'string' &&
        typeof item.correct === 'boolean'));
  }

  function decode(raw, type) {
    let value;
    try { value = JSON.parse(raw); }
    catch { throw new Error('Há dados de estudo com JSON inválido.'); }
    if (!valid(type, value)) throw new Error('Há registros de estudo incompatíveis com esta versão.');
    return value;
  }

  function sizeChecked(text) {
    if (new TextEncoder().encode(text).length > maxBytes) {
      throw new Error('A cópia excede o limite de 10 MB.');
    }
    return text;
  }

  function create(storage, userId) {
    const records = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      const type = key && scope(key, userId);
      if (!type) continue;
      const raw = storage.getItem(key);
      if (raw !== null) records.push([key, decode(raw, type)]);
    }
    if (!records.length) throw new Error('Ainda não há dados de estudo para baixar neste navegador.');
    return sizeChecked(JSON.stringify({format, version: 1, userId, records}));
  }

  function restore(storage, userId, text) {
    let backup;
    sizeChecked(text);
    try { backup = JSON.parse(text); }
    catch { throw new Error('Selecione uma cópia de progresso em formato JSON válido.'); }
    if (!record(backup) || backup.format !== format || backup.version !== 1 ||
        !Array.isArray(backup.records) || !backup.records.length) {
      throw new Error('Este arquivo não é uma cópia de progresso compatível.');
    }
    if (backup.userId !== userId) throw new Error('Esta cópia pertence a outra conta.');

    const keys = new Set();
    const missing = [];
    const conflicts = [];
    for (const pair of backup.records) {
      if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string') {
        throw new Error('A cópia contém um registro inválido.');
      }
      const [key, value] = pair;
      const type = scope(key, userId);
      if (!type || keys.has(key) || !valid(type, value)) {
        throw new Error('A cópia contém registros inválidos, repetidos ou fora da sua conta.');
      }
      keys.add(key);
      const raw = JSON.stringify(value);
      const prior = storage.getItem(key);
      if (prior === null) missing.push([key, raw]);
      else if (JSON.stringify(decode(prior, type)) !== raw) conflicts.push(key);
    }

    const inserted = [];
    try {
      for (const [key, raw] of missing) {
        if (storage.getItem(key) !== null) {
          conflicts.push(key);
          continue;
        }
        storage.setItem(key, raw);
        inserted.push([key, raw]);
      }
    } catch {
      try {
        for (const [key, raw] of inserted.reverse()) {
          if (storage.getItem(key) === raw) storage.removeItem(key);
        }
      } catch {
        throw new Error('Não foi possível desfazer todas as gravações. Preserve a cópia e confira os dados antes de tentar de novo.');
      }
      throw new Error('O navegador interrompeu a gravação. Verifique o espaço disponível e tente novamente.');
    }
    return {restored: inserted.length, conflicts: conflicts.length};
  }

  // Restaura as chaves anteriores se uma projeção do servidor parar no meio.
  function writeRecords(storage, edits) {
    const previous = [];
    try {
      for (const [key,raw] of edits) {
        const before = storage.getItem(key);
        if (before === raw) continue;
        if (raw === null) storage.removeItem(key);
        else storage.setItem(key,raw);
        previous.push([key,before,raw]);
      }
    } catch (error) {
      for (const [key,before,raw] of previous.reverse()) {
        if (storage.getItem(key) !== raw) continue;
        if (before === null) storage.removeItem(key);
        else storage.setItem(key,before);
      }
      throw error;
    }
  }

  function toBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset,offset+8192));
    }
    return btoa(binary);
  }

  function fromBase64(value, limit) {
    if (typeof value !== 'string' || value.length > 4 * Math.ceil(limit / 3)) throw Error();
    const bytes = Uint8Array.from(atob(value),character => character.charCodeAt(0));
    if (bytes.length > limit) throw Error();
    return bytes;
  }

  async function backupKey(phrase, salt) {
    const raw = await crypto.subtle.importKey('raw',new TextEncoder().encode(phrase),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},raw,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }

  async function seal(text, phrase) {
    if (!phrase) return sizeChecked(text);
    if (phrase.length < 12 || phrase.length > 256) throw new Error('Use uma frase-senha de 12 a 256 caracteres.');
    const bytes = new TextEncoder().encode(sizeChecked(text));
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await backupKey(phrase,salt);
    const cipher = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes));
    return JSON.stringify({format:encryptedFormat,version:1,salt:toBase64(salt),iv:toBase64(iv),cipher:toBase64(cipher)});
  }

  async function unseal(text, phrase) {
    if (new TextEncoder().encode(text).length > maxFileBytes) throw new Error('O arquivo de cópia excede o limite permitido.');
    let envelope;
    try { envelope = JSON.parse(text); }
    catch { throw new Error('Selecione uma cópia de progresso em formato JSON válido.'); }
    if (envelope?.format !== encryptedFormat) return sizeChecked(text);
    if (envelope.version !== 1) throw new Error('Versão da cópia cifrada incompatível.');
    if (!phrase) throw new Error('Informe a frase-senha da cópia cifrada.');
    if (phrase.length > 256) throw new Error('Frase-senha inválida.');
    try {
      const salt = fromBase64(envelope.salt,16), iv = fromBase64(envelope.iv,12);
      if (salt.length !== 16 || iv.length !== 12) throw Error();
      const bytes = fromBase64(envelope.cipher,maxBytes+16);
      const key = await backupKey(phrase,salt);
      const plaintext = await crypto.subtle.decrypt({name:'AES-GCM',iv},key,bytes);
      return new TextDecoder('utf-8',{fatal:true}).decode(plaintext);
    } catch {
      throw new Error('Frase-senha incorreta ou arquivo cifrado alterado.');
    }
  }

  return {create, restore, writeRecords, seal, unseal, maxBytes, maxFileBytes};
})();
