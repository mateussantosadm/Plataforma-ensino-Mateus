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
      const alternatives = pending[key]?.alternatives;
      if (equal(a, b)) {
        if (alternatives?.length) conflicts[key] = {local:a, remote:b, alternatives};
        continue;
      }
      if (own(pending, key) || protectedIds.includes(key) || (!equal(a, before) && !equal(b, before))) {
        conflicts[key] = alternatives?.length ? {local:a, remote:b, alternatives} : {local:a, remote:b};
      } else if (equal(a, before)) continue;
      if (a === undefined) delete data[key];
      else data[key] = a;
    }
    return {data, conflicts};
  }

  function make({storage, key, revision, snapshot, project, exchange, paint,
    online = () => navigator.onLine, visible = () => !document.hidden,
    locks, tabId, now = Date.now, delay = setTimeout, cancel = clearTimeout, protect = () => [], validate = () => true, suspend = false}) {
    let previous = {}, timer, due, running = false, stopped = false, failures = 0;
    const empty = () => ({generation:0, base:{}, data:{}, conflicts:{}, at:null, revision, previous:{}});
    const prefix = key + ':pendente:';
    const outbox = prefix + tabId;
    const coordinated = Boolean(locks && tabId);
    const underLock = task => coordinated ? locks.request(key,task) : task();
    let ready;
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

    function appendEdits(next,origins = {}) {
      const pending = JSON.parse(storage.getItem(outbox)) || {};
      let changed = false;
      for (const id of new Set([...Object.keys(previous), ...Object.keys(next)])) {
        const last = lookup(previous,id) ?? null, value = lookup(next,id) ?? null;
        if (equal(last,value)) continue;
        const before = own(origins,id) ? origins[id] : last;
        pending[id] = {before:own(pending,id) ? pending[id].before : before,value};
        changed = true;
      }
      if (changed) storage.setItem(outbox,JSON.stringify(pending));
      return changed;
    }

    function drainEdits(state) {
      if (!coordinated) return state;
      if (state.revision !== revision) throw new Error('A disciplina foi atualizada em outra aba.');
      const pending = [];
      for (let index = 0; index < storage.length; index++) {
        const name = storage.key(index);
        if (!name?.startsWith(prefix)) continue;
        const raw = storage.getItem(name);
        if (raw !== null) pending.push([name,raw]);
      }
      if (!pending.length) return state;
      for (const [,raw] of pending) {
        for (const [id,edit] of Object.entries(JSON.parse(raw))) {
          const current = lookup(state.data,id) ?? null;
          if (equal(current,edit.value)) continue;
          const conflict = lookup(state.conflicts,id);
          const alternatives = [...(conflict?.alternatives || [])];
          if (!equal(current,edit.before) && !alternatives.some(value => equal(value,current))) {
            alternatives.push(current);
          }
          if (conflict || alternatives.length) {
            state.conflicts[id] = {local:edit.value,remote:lookup(state.base,id),alternatives};
          }
          state.data[id] = edit.value;
        }
      }
      keep(state);
      for (const [name,raw] of pending) {
        if (storage.getItem(name) === raw) storage.removeItem(name);
      }
      return state;
    }

    function capture(queue = true, origins) {
      const state = load();
      const next = snapshot();
      let changed = coordinated && appendEdits(next,origins);
      if (!coordinated) for (const id of new Set([...Object.keys(previous), ...Object.keys(next)])) {
        const value = lookup(next, id);
        if (equal(lookup(previous, id), value)) continue;
        state.data[id] = value === undefined ? null : value;
        if (own(state.conflicts, id)) state.conflicts[id].local = state.data[id];
        changed = true;
      }
      if (changed && !coordinated) {
        state.previous = next;
        keep(state);
      }
      previous = next;
      if (queue && changed && coordinated) void reconcile();
      if (queue && changed) {
        status(online() ? 'Progresso salvo neste navegador. Sincronização pendente.' : 'Sem conexão. Progresso salvo neste navegador.', state);
        if (!failures) schedule(15000, true);
      }
      return state;
    }

    function save(origins) {
      if (stopped) return;
      try { capture(true,origins); } catch { quota(); }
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

    async function reconcile() {
      if (stopped || !coordinated) return;
      try {
        await ready;
        await underLock(() => {
          if (stopped) return;
          const state = drainEdits(load());
          project(state.data);
          previous = snapshot();
          if (Object.keys(state.conflicts).length) status('Há versões diferentes. Revise em Meu espaço.',state);
        });
      } catch { quota(); }
    }

    async function run(ownsNetworkLock = false) {
      if (stopped || running || !visible()) return;
      if (!online()) {
        try { status('Sem conexão. Progresso salvo neste navegador.', load()); } catch { quota(); }
        return;
      }
      if (coordinated && !ownsNetworkLock) {
        try {
          await locks.request(key+':rede',{ifAvailable:true},lock => {
            if (lock) return run(true);
            schedule(15000);
          });
        } catch { quota(); }
        return;
      }
      running = true;
      cancel(timer);
      timer = undefined;
      try {
        if (ready) await ready;
        const current = await underLock(() => stopped ? null : drainEdits(capture(false)));
        if (!current || stopped) return;
        const outbound = {...current.data};
        for (const id of Object.keys(current.conflicts)) {
          if (own(current.base,id)) outbound[id] = current.base[id];
          else delete outbound[id];
        }
        const changed = !equal(outbound,current.base);
        const tooBig = changed && new TextEncoder().encode(packed(outbound)).length > maxBytes;
        const sent = changed && !tooBig ? outbound : null;
        if (coordinated && !sent && current.checkedAt && now() - current.checkedAt >= 0 &&
            now() - current.checkedAt < 90000) {
          status(Object.keys(current.conflicts).length ? 'Há versões diferentes. Revise em Meu espaço.' :
            'Progresso atualizado.',current);
          schedule(120000);
          return;
        }
        const result = await exchange(current.generation, sent);
        if (stopped) return;
        if (!isRecord(result) || !Number.isSafeInteger(result.generation) || result.generation < 0 ||
            (result.document !== null && (!isRecord(result.document) ||
              !Object.keys(result.document).every(id => /^(?:fav|note|done|err|flash|history|draft|reader):[A-Za-z0-9_:.~%+-]{1,800}$/.test(id)) ||
              !validate(result.document)))) {
          throw new Error('Resposta de sincronização inválida.');
        }
        await underLock(() => {
          if (stopped) return;
          const latest = drainEdits(capture(false));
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
          if (coordinated) latest.checkedAt = now();
          latest.at = result.at ? new Date(result.at).toLocaleString('pt-BR') : latest.at;
          apply(latest);
          failures = 0;
          const hasConflicts = Object.keys(latest.conflicts).length > 0;
          status(tooBig ? 'Limite da cópia na nuvem atingido. Os dados locais foram preservados.' :
            hasConflicts ? 'Há versões diferentes. Revise em Meu espaço.' :
            'Progresso atualizado.',latest);
          const stillPending = Object.keys(latest.data).some(id => !own(latest.conflicts,id) &&
            !equal(latest.data[id],lookup(latest.base,id)));
          schedule(!tooBig && stillPending ? 15000 : 120000);
        });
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

    async function resolve(id, takeRemote, alternative) {
      if (stopped) return;
      try {
        if (ready) await ready;
        await underLock(() => {
          if (stopped) return;
          const state = drainEdits(capture(false));
          if (!own(state.conflicts,id)) return;
          if (alternative !== undefined) {
            const choices = state.conflicts[id].alternatives || [];
            if (!choices.some(value => equal(value,alternative))) return;
            state.data[id] = alternative;
          } else if (takeRemote) {
            if (own(state.base,id)) state.data[id] = state.base[id];
            else delete state.data[id];
          } else if (!own(state.data,id) && own(state.base,id)) {
            state.data[id] = null;
          }
          delete state.conflicts[id];
          apply(state);
          status('Escolha salva. Sincronização pendente.',state);
          schedule(0,true);
        });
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
    function initialize() {
      if (stopped) return;
      const state = load();
      if (state.revision !== revision) {
        previous = snapshot();
        state.revision = revision;
        apply(state);
      } else if (coordinated && storage.getItem(key) !== null) {
        // Um registro projetado por outra aba não é uma edição desta aba.
        const image = snapshot();
        previous = Object.fromEntries(Object.entries(image).filter(([id]) => own(state.data,id)));
        appendEdits(image);
        project(drainEdits(state).data);
        previous = snapshot();
      } else {
        if (coordinated && storage.getItem(key) === null) previous = {};
        const initial = drainEdits(capture(false));
        if (coordinated) apply(initial);
      }
      if (!suspend) {
        status('Progresso salvo neste navegador.',load());
        resume();
      }
    }
    function initialFailure() { quota(); stop(); }
    if (coordinated) {
      previous = snapshot();
      ready = underLock(initialize).catch(initialFailure);
    } else {
      try { initialize(); } catch { initialFailure(); }
    }
    return {save, run, resolve, resume, stop, reconcile, ready};
  }

  return {make, merge, packed};
})();
