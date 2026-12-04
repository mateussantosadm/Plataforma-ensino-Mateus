const OsmProgressState = (() => {
  'use strict';

  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  const oneOf = (value, allowed) => allowed.includes(value);
  const token = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  const name = value => typeof value === 'string' && value.length <= 4000;
  const attemptKinds = ['quiz','sim','custom','saved','errors'];

  function index(ids) {
    return new Map(Array.from(ids, ([local,id]) => [id,local]));
  }

  function connect(ids, revision) {
    const chapter = index(ids.chapters), map = index(ids.maps), flash = index(ids.flash);
    const questionKey = id => ids.questionIds.get(String(id));
    const question = new Map(Array.from(ids.questions, ([id,item]) => [questionKey(id),item]));
    // A marca persiste com o histórico local e segue no backup manual.
    async function tagHistory(entries) {
      await Promise.all(entries.filter(object).map(async entry => {
        if (!token(entry.syncId)) {
          const {syncId, ...values} = entry;
          entry.syncId = await OsmProgressIdentity.digest(['history',OsmProgressSync.packed(values)]);
        }
      }));
    }

    function stripDraft(value) {
      if (!object(value) || value.finished || !token(value.attemptId) || !Array.isArray(value.questions)) return null;
      const positions = value.questions.map(q => {
        const id = String(q.id), source = ids.questions.get(id);
        if (!source || !Array.isArray(q.options) || source.correct !== q.correct || source.stem !== q.stem) return null;
        const options = q.options.map(option => source.options.indexOf(option));
        if (options.some(i => i < 0) || new Set(options).size !== source.options.length ||
            options.length !== source.options.length) return null;
        return [id,options,source.options.indexOf(value.answers?.[id]),!!value.locked?.[id],!!value.flags?.[id]];
      });
      if (positions.some(item => !item)) return null;
      const {attemptId,type,title,origin,bankType,bankOrigin,timed,mix,index,elapsed} = value;
      return {revision,attemptId,type,title,origin,bankType,bankOrigin,timed,mix,index,elapsed,positions};
    }

    function resumeDraft(value, moduleCount) {
      if (!object(value) || value.revision !== revision || !token(value.attemptId) || !oneOf(value.type,['sim','quiz']) ||
          !name(value.title) || !integer(value.origin) || !integer(value.elapsed) ||
          typeof value.timed !== 'boolean' || typeof value.mix !== 'boolean' ||
          !integer(value.index) || !Array.isArray(value.positions) ||
          value.index >= value.positions.length || value.positions.length > ids.questions.size) return null;
      if (value.bankType !== undefined && !oneOf(value.bankType,attemptKinds)) return null;
      const origin = value.bankOrigin;
      if (value.bankType === 'custom' && (!object(origin) ||
        !Array.isArray(origin.modules) || !origin.modules.length ||
        !origin.modules.every(i => integer(i) && i < moduleCount) ||
        !oneOf(origin.quantity,[10,20,30,40]))) return null;
      if (value.bankType !== 'custom' && origin !== undefined && !integer(origin)) return null;
      const answers = Object.create(null), locked = Object.create(null), flags = Object.create(null), questions = [];
      const used = new Set();
      for (const row of value.positions) {
        if (!Array.isArray(row) || row.length !== 5) return null;
        const [id,order,answer,lock,flag] = row, source = ids.questions.get(id);
        if (!source || used.has(id) || !Array.isArray(order) || order.length !== source.options.length ||
            new Set(order).size !== order.length || order.some(i => !integer(i) || i >= order.length) ||
            (answer !== -1 && (!integer(answer) || answer >= order.length)) ||
            typeof lock !== 'boolean' || typeof flag !== 'boolean' || (lock && answer === -1)) return null;
        used.add(id);
        questions.push({...source,options:order.map(i => source.options[i])});
        if (answer !== -1) answers[id] = source.options[answer];
        if (lock) locked[id] = true;
        if (flag) flags[id] = true;
      }
      const {type,title,timed,mix,index,elapsed} = value;
      return {attemptId:value.attemptId,type,title,origin:value.origin,bankType:value.bankType, bankOrigin:origin,timed,mix,index,elapsed,
        questions,answers,locked,flags,finished:false,lastTick:Date.now()};
    }

    function readPosition(value) {
      if (!object(value) || !integer(value.scrollY) || value.scrollY > 10000000 ||
          !oneOf(value.tab,['theory','compare','map','tips','summary','flash'])) return null;
      const local = chapter.get(value.chapter);
      if (!local) return null;
      const [,i,j] = local.split(':').map(Number);
      const mapLocal = map.get(value.map);
      const [mapModule,mapIndex] = mapLocal ? mapLocal.split(':').slice(1).map(Number) : [-1,0];
      return {i,j,tab:value.tab,scrollY:value.scrollY,mapIndex:mapModule === i ? mapIndex : 0};
    }

    function snapshot({learn,history,draft,reader}) {
      const entries = [];
      for (const [key,value] of Object.entries(learn.favorites)) {
        const id = ids.chapters.get(key) || ids.maps.get(key);
        if (value === true && id) entries.push(['fav:'+key[0]+':'+id,true]);
        if (value === true && key.startsWith('q:') && ids.questions.has(key.slice(2))) entries.push(['fav:q:'+questionKey(key.slice(2)),true]);
      }
      for (const [key,value] of Object.entries(learn.notes)) if (ids.chapters.has(key) && name(value)) entries.push(['note:'+ids.chapters.get(key),value]);
      for (const [key,value] of Object.entries(learn.done)) if (ids.chapters.has(key) && value === true) entries.push(['done:'+ids.chapters.get(key),true]);
      for (const [key,value] of Object.entries(learn.errors)) if (ids.questions.has(key) && oneOf(value,['done','pending'])) entries.push(['err:'+questionKey(key),value]);
      for (const [key,value] of Object.entries(learn.flash)) if (ids.flash.has(key) && oneOf(value,['known','hard'])) entries.push(['flash:'+ids.flash.get(key),value]);
      for (const item of history) {
        if (!validHistory(item)) continue;
        entries.push(['history:'+item.syncId,item]);
      }
      if (draft) entries.push(['draft:active',draft]);
      if (reader) entries.push(['reader:last',reader]);
      return Object.fromEntries(entries);
    }

    function validHistory(item) {
      return object(item) && Object.keys(item).length === 7 && token(item.syncId) && integer(item.at) &&
        integer(item.elapsed) && name(item.title) && oneOf(item.type,['quiz','sim']) && name(item.kind) &&
        Array.isArray(item.items) && item.items.every(row =>
          object(row) && Object.keys(row).length === 4 && typeof row.id === 'string' && name(row.topic) && integer(row.module) && typeof row.correct === 'boolean');
    }

    function learned(data, original) {
      const result = {
        favorites:Object.fromEntries(Object.entries(original.favorites).filter(([key]) =>
          !ids.chapters.has(key) && !ids.maps.has(key) && !(key.startsWith('q:') && ids.questions.has(key.slice(2))))),
        notes:Object.fromEntries(Object.entries(original.notes).filter(([key]) => !ids.chapters.has(key))),
        done:Object.fromEntries(Object.entries(original.done).filter(([key]) => !ids.chapters.has(key))),
        errors:Object.fromEntries(Object.entries(original.errors).filter(([key]) => !ids.questions.has(key))),
        flash:Object.fromEntries(Object.entries(original.flash).filter(([key]) => !ids.flash.has(key))),
      };
      for (const [key,value] of Object.entries(data)) {
        const [kind,id,extra] = key.split(':');
        if (kind === 'fav' && value === true) {
          const local = id === 'q' && question.has(extra) ? 'q:'+question.get(extra).id :
            id === 'c' ? chapter.get(extra) : id === 'm' ? map.get(extra) : undefined;
          if (local) result.favorites[local] = true;
        }
        if (kind === 'note' && chapter.has(id) && name(value)) result.notes[chapter.get(id)] = value;
        if (kind === 'done' && chapter.has(id) && value === true) result.done[chapter.get(id)] = value;
        if (kind === 'err' && question.has(id) && oneOf(value,['done','pending'])) result.errors[question.get(id).id] = value;
        if (kind === 'flash' && flash.has(id) && oneOf(value,['known','hard'])) result.flash[flash.get(id)] = value;
      }
      return result;
    }

    function history(data, original) {
      const incomplete = original.filter(item => !validHistory(item));
      const merged = Object.entries(data).filter(([key,item]) => validHistory(item) && key === 'history:'+item.syncId)
        .map(([,item]) => item).sort((a,b) => a.at-b.at || a.syncId.localeCompare(b.syncId));
      return [...incomplete,...merged];
    }

    function validIncoming(data, moduleCount) {
      return Object.entries(data).every(([key,value]) => {
        const [kind,id,extra,...rest] = key.split(':');
        if (rest.length || !token(id)) return false;
        if (kind === 'fav') return ['c','m','q'].includes(id) && token(extra) && (value === null || value === true);
        if (extra !== undefined) return false;
        if (key === 'draft:active') {
          return value === null || (object(value) && token(value.attemptId) && name(value.revision) &&
            (value.revision !== revision || Boolean(resumeDraft(value,moduleCount))));
        }
        if (key === 'reader:last') {
          return value === null || (object(value) && Object.keys(value).length === 4 && token(value.chapter) &&
            (value.map === null || token(value.map)) && integer(value.scrollY) && value.scrollY <= 10000000 &&
            oneOf(value.tab,['theory','compare','map','tips','summary','flash']));
        }
        if (kind === 'note') return value === null || name(value);
        if (kind === 'done') return value === null || value === true;
        if (kind === 'err') return value === null || oneOf(value,['done','pending']);
        if (kind === 'flash') return value === null || oneOf(value,['known','hard']);
        if (kind === 'history') return value === null || (validHistory(value) && id === value.syncId);
        return false;
      });
    }

    return {snapshot, learned, history, tagHistory, stripDraft, resumeDraft, readPosition, validIncoming};
  }
  return {connect};
})();
