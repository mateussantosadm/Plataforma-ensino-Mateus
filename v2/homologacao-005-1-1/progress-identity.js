const OsmProgressIdentity = (() => {
  'use strict';

  const stable = /^[A-Za-z0-9_-]{1,80}$/;
  async function digest(parts) {
    const bytes = new TextEncoder().encode(JSON.stringify(parts));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash).slice(0,16), value => value.toString(16).padStart(2,'0')).join('');
  }
  function assigned(value, fallback) {
    return typeof value === 'string' && stable.test(value) ? value : fallback;
  }

  async function build(catalog, deck) {
    const chapters = new Map(), maps = new Map(), flash = new Map(), questions = new Map();
    const questionIds = new Map();
    const seen = new Set();
    function add(map, local, id, group) {
      const key = group + ':' + id;
      if (seen.has(key)) throw Error('O catálogo tem identificadores de estudo ambíguos.');
      seen.add(key);
      map.set(local,id);
    }
    await Promise.all(catalog.modules.map(async (module, i) => {
      const study = module.study;
      const anchor = module.title;
      if (!study) return;
      await Promise.all([
        ...study.chapters.map(async (chapter,j) => {
          const hash = await digest(['chapter',anchor,chapter.title]);
          add(chapters,'c:'+i+':'+j,assigned(chapter.progressId,hash),'chapter');
        }),
        ...(study.mapDiagrams||[]).map(async (map,j) => {
          const hash = await digest(['map',anchor,map.title,map.center]);
          add(maps,'m:'+i+':'+j,assigned(map.progressId,hash),'map');
        }),
        ...deck(i).map(async card => {
          const hash = await digest(['flash',anchor,card.front]);
          const aliases = study.progressFlashIds;
          add(flash,card.id,assigned(aliases && Object.hasOwn(aliases,hash) ? aliases[hash] : null,hash),'flash');
        })
      ]);
    }));
    await Promise.all([...catalog.modules,...catalog.simulations].flatMap(group => group.questions.map(async q => {
      const id = String(q.id);
      questions.set(id,q);
      add(questionIds,id,await digest(['question',id]),'question');
    })));
    // IDs permanecem iguais quando capítulos, mapas ou cartões mudam de posição.
    return {chapters,maps,flash,questions,questionIds};
  }

  // Carregue os metadados antes de renomear. No mapa de cartões, associe
  // o hash da nova pergunta ao valor antigo para preservar o vínculo.
  async function annotate(catalog, deck) {
    const ids = await build(catalog,deck);
    const copy = structuredClone(catalog);
    for (const [i,module] of copy.modules.entries()) {
      if (!module.study) continue;
      module.study.chapters.forEach((chapter,j) => {chapter.progressId = ids.chapters.get('c:'+i+':'+j);});
      (module.study.mapDiagrams||[]).forEach((map,j) => {map.progressId = ids.maps.get('m:'+i+':'+j);});
      const entries = await Promise.all(deck(i).map(async card => [
        await digest(['flash',module.title,card.front]),ids.flash.get(card.id)
      ]));
      module.study.progressFlashIds = Object.fromEntries(entries);
    }
    return copy;
  }

  return {build,digest,annotate};
})();
