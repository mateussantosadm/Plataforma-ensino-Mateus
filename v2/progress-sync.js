const OsmProgressSync = (() => {
  'use strict';

  const own = (object, key) => Object.hasOwn(object, key);
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const canonical = value => {
    if (Array.isArray(value)) return value.map(canonical);
    if (!isRecord(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  };
  const packed = value => JSON.stringify(canonical(value));
  const equal = (left, right) => packed(left) === packed(right);
  const lookup = (data, key) => own(data, key) ? data[key] : undefined;
  const maxBytes = 131072;

  function merge(base, local, remote, pending = {}, protectedIds = []) {
    const data = {...remote};
    const conflicts = Object.create(null);
    for (const key of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])) {
      const before = lookup(base, key), a = lookup(local, key), b = lookup(remote, key);
      if (equal(a, b)) continue;
      if (own(pending, key) || protectedIds.includes(key) || (!equal(a, before) && !equal(b, before))) {
        conflicts[key] = {local:a, remote:b};
      } else if (equal(a, before)) continue;
      if (a === undefined) delete data[key];
      else data[key] = a;
    }
    return {data, conflicts};
  }

  function make({storage, key, revision, snapshot, project, exchange, paint,
    online = () => navigator.onLine, visible = () => !document.hidden,
    now = Date.now, delay = setTimeout, cancel = clearTimeout, protect = () => [], validate = () => true, suspend = false}) {
    let previous = {}, timer, due, running = false, stopped = false, failures = 0;
    const empty = () => ({generation:0, base:{}, data:{}, conflicts:{}, at:null, revision, previous:{}});
    const load = () => JSON.parse(storage.getItem(key)) || empty();
    const keep = state => {
      const serialized = JSON.stringify(state);
      if (storage.getItem(key) !== serialized) storage.setItem(key,serialized);
    };
    const status = (label, state = empty()) => paint(label, state.at, state.conflicts);
    const quota = () => status('Sincronização pausada. Verifique o armazenamento deste navegador.');
    const stop = () => { stopped = true; cancel(timer); };

    function schedule(wait = 15000, replace = false) {
      if (stopped || suspend) return;
      if (timer !== undefined && (!replace || due <= now() + wait)) return;
      due = now() + wait;
      cancel(timer);
      timer = delay(() => { timer = undefined; void run(); }, wait);
    }

    function capture(queue = true) {
      const state = load();
      const next = snapshot();
      let changed = false;
      for (const id of new Set([...Object.keys(previous), ...Object.keys(next)])) {
        const value = lookup(next, id);
        if (equal(lookup(previous, id), value)) continue;
        state.data[id] = value === undefined ? null : value;
        if (own(state.conflicts, id)) state.conflicts[id].local = state.data[id];
        changed = true;
      }
      if (changed) {
        state.previous = next;
        keep(state);
      }
      previous = next;
      if (queue && changed) {
        status(online() ? 'Progresso salvo neste navegador. Sincronização pendente.' : 'Sem conexão. Progresso salvo neste navegador.', state);
        if (!failures) schedule(15000, true);
      }
      return state;
    }

    function save() {
      if (stopped) return;
      try { capture(); } catch { quota(); }
    }

    function apply(state) {
      const stored = storage.getItem(key);
      keep(state);
      try {
        project(state.data);
      } catch (error) {
        if (storage.getItem(key) === JSON.stringify(state)) {
          if (stored === null) storage.removeItem(key);
          else storage.setItem(key,stored);
        }
        throw error;
      }
      state.previous = snapshot();
      previous = state.previous;
      keep(state);
    }

    async function run() {
      if (stopped || running || !visible()) return;
      if (!online()) {
        try { status('Sem conexão. Progresso salvo neste navegador.', load()); } catch { quota(); }
        return;
      }
      running = true;
      cancel(timer);
      timer = undefined;
      try {
        const current = capture(false);
        const outbound = {...current.data};
        for (const id of Object.keys(current.conflicts)) {
          if (own(current.base,id)) outbound[id] = current.base[id];
          else delete outbound[id];
        }
        const changed = !equal(outbound,current.base);
        const tooBig = changed && new TextEncoder().encode(packed(outbound)).length > maxBytes;
        const sent = changed && !tooBig ? outbound : null;
        const result = await exchange(current.generation, sent);
        if (stopped) return;
        if (!isRecord(result) || !Number.isSafeInteger(result.generation) || result.generation < 0 ||
            (result.document !== null && (!isRecord(result.document) ||
              !Object.keys(result.document).every(id => /^(?:fav|note|done|err|flash|history|draft|reader):[A-Za-z0-9_:.~%+-]{1,800}$/.test(id)) ||
              !validate(result.document)))) {
          throw new Error('Resposta de sincronização inválida.');
        }
        const latest = capture(false);
        if (result.generation < latest.generation) {
          if (current.generation === latest.generation) {
            status('A versão no servidor recuou. Preserve a cópia local e solicite a revisão da recuperação.',latest);
          }
          return;
        }
        if (result.accepted && sent) {
          latest.base = sent;
        } else if (result.document !== null) {
          const remote = result.document;
          if (Object.keys(latest.base).some(id => !own(remote,id))) {
            throw new Error('A cópia da nuvem omitiu registros anteriores.');
          }
          const merged = merge(latest.base,latest.data,remote,latest.conflicts,protect());
          latest.base = remote;
          latest.data = merged.data;
          latest.conflicts = merged.conflicts;
        }
        if (!result.accepted && result.document === null && result.generation !== latest.generation) {
          throw new Error('Resposta de sincronização incompleta.');
        }
        latest.generation = result.generation;
        latest.at = result.at ? new Date(result.at).toLocaleString('pt-BR') : latest.at;
        apply(latest);
        failures = 0;
        const hasConflicts = Object.keys(latest.conflicts).length > 0;
        status(tooBig ? 'Limite da cópia na nuvem atingido. Os dados locais foram preservados.' :
          hasConflicts ? 'Há versões diferentes. Revise em Meu espaço.' :
          'Progresso atualizado.',latest);
        schedule(!tooBig && !hasConflicts && !equal(latest.base,latest.data) ? 15000 : 120000);
      } catch (error) {
        if (stopped) return;
        failures++;
        try {
          status(error.code === '42501' || error.code === 'PGRST202'
            ? 'Sincronização indisponível. A cópia local continua ativa.'
            : error.code === '22023'
              ? 'A nuvem recusou o tamanho ou a disciplina. Preserve a cópia local.'
              : 'Não foi possível sincronizar. A cópia local continua ativa.',load());
        } catch { quota(); }
        schedule(Math.min(900000, 30000 * 2 ** Math.min(failures-1,5)));
      } finally {
        running = false;
        if (!stopped && timer === undefined) schedule(120000);
      }
    }

    function resolve(id, takeRemote) {
      if (stopped) return;
      try {
        const state = capture(false);
        if (!own(state.conflicts,id)) return;
        if (takeRemote) {
          if (own(state.base,id)) state.data[id] = state.base[id];
          else delete state.data[id];
        } else if (!own(state.data,id) && own(state.base,id)) {
          state.data[id] = null;
        }
        delete state.conflicts[id];
        apply(state);
        status('Escolha salva. Sincronização pendente.',state);
        schedule(0,true);
      } catch { quota(); }
    }

    function resume() {
      if (stopped || suspend) return;
      const stamp = now();
      if (stamp - lastWake < 10000) return;
      lastWake = stamp;
      schedule(1000,true);
    }

    let lastWake = -Infinity;
    try {
      const state = load();
      previous = state.previous;
      if (state.revision !== revision) {
        // Preserve os dados do catálogo anterior e reaplique somente IDs estáveis.
        previous = snapshot();
        state.revision = revision;
        apply(state);
      } else capture(false);
      if (!suspend) {
        status('Progresso salvo neste navegador.',load());
        resume();
      }
    } catch {
      quota();
      stop();
    }
    return {save, run, resolve, resume, stop};
  }

  return {make, merge, packed};
})();
