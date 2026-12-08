// Local fixtures. No credentials, student records or academic packages.
(() => {
  const params = new URLSearchParams(location.search);
  const mode = params.get('estado') || 'admin';
  const user = {id: 'preview-mateus-user'};
  const admin = !['aluno', 'pendente'].includes(mode);
  const status = mode === 'pendente' ? 'pending' : 'approved';
  const ok = data => ({data, error: null});
  const unavailable = () => ({data: null, error: {message: 'Ação indisponível na demonstração local.'}});
  const sessionKey = 'mateus-preview-signed-out';
  let signedIn = !['entrada', 'cadastro'].includes(mode);
  try {signedIn = signedIn && sessionStorage.getItem(sessionKey) !== '1';} catch {}
  let online = true;
  const catalog = [
    {content_key: 'demo-metodos', discipline: 'Métodos de Estudo', revision: 'preview-1', available: true},
    {content_key: 'demo-organizacao', discipline: 'Organização da Rotina', revision: 'preview-1', available: true},
  ];
  const lessonTitles = [
    ['Aprendizagem ativa', 'Prática de recuperação', 'Revisão espaçada', 'Leitura com propósito'],
    ['Planejamento semanal', 'Blocos de concentração', 'Prioridades do dia', 'Revisão da rotina'],
  ];
  const paragraphs = [
    'Tente explicar a ideia principal com suas palavras. Em seguida, compare sua explicação com o material e identifique a parte que ainda precisa de atenção.',
    'Reserve alguns minutos ao final da sessão para registrar o que você conseguiu explicar e o que gostaria de rever. Volte às dúvidas em um horário diferente.',
  ];
  const userRows = [
    {...user, user_id: user.id, name: 'Marina', email: 'marina@example.invalid', status, requested_at: '2026-12-07T13:00:00Z'},
    {user_id: 'preview-demo-2', name: 'Estudante DEMO', email: 'estudante@example.invalid', status: 'pending', requested_at: '2026-12-06T13:00:00Z'},
  ];
  const questions = (key, group, title) => Array.from({length: 24}, (_, i) => ({
    id: key + '-' + group + '-' + i, module: group % 4, topic: title, format: 'Questão objetiva', slide: '1',
    stem: `Durante uma sessão sobre ${title.toLocaleLowerCase('pt-BR')}, uma estudante quer descobrir se entendeu o material. Qual estratégia fornece um indício concreto de aprendizagem?`,
    options: ['Reler o mesmo trecho várias vezes.', 'Explicar a ideia com suas próprias palavras.', 'Copiar todo o texto no caderno.', 'Aumentar o tempo sem definir um objetivo.', 'Trocar de tema antes de concluir a explicação.'],
    correct: 'Explicar a ideia com suas próprias palavras.',
    why: 'Reformular o conteúdo ajuda a perceber o que se consegue recuperar da memória e quais pontos ainda exigem revisão.',
  }));
  function payload(item) {
    const titles = lessonTitles[catalog.indexOf(item)];
    const modules = titles.map((title, id) => ({
      id, title, intro: 'Exemplo para experimentar a leitura e a prática na prévia.', source: 'Demonstração visual',
      questions: questions(item.content_key, id, title),
      review: [{topic: title, items: [{text: paragraphs[0], slide: '1'}]}],
      study: {
        title, recap: paragraphs[1],
        chapters: ['Ideia central', 'Aplicação guiada', 'Antes de revisar', 'Exercício de síntese'].map((chapter, i) => ({
          title: chapter, summary: paragraphs[0], topics: [title],
          sections: ['Como começar', 'O que observar', 'Experimente em casa'].map(section => ({
            title: section, slide: String(i + 1), paragraphs,
            tip: 'Anote uma pergunta que você gostaria de responder sem consultar o texto.',
          })),
        })),
        mindmap: [{label: 'Ideia central', text: paragraphs[0]}],
        mapDiagrams: [{page: 1, title: 'Do estudo à revisão', center: title, branches:
          ['Planejar', 'Ler', 'Explicar', 'Praticar', 'Revisar', 'Ajustar'].map(title => ({
            title, points: ['Escolha um objetivo.', 'Registre o que aprendeu.'],
          })),
        }],
        examTips: [{category: 'Aplicação', title: 'Leia primeiro a pergunta', text: 'Identifique o que o enunciado pede antes de comparar alternativas.'}],
        comparison: {headers: ['Estratégia', 'Quando usar', 'Como verificar'], rows: [
          ['Leitura guiada', 'No primeiro contato', 'Liste as ideias centrais.'],
          ['Recuperação ativa', 'Depois de estudar', 'Explique a ideia sem consultar.'],
          ['Revisão espaçada', 'Após um intervalo', 'Reavalie as suas perguntas.'],
        ]},
      },
    }));
    return {modules, simulations: ['Integração de técnicas', 'Organização e revisão'].map((title, id) => ({
      id, title, questions: questions(item.content_key, id + 4, title),
    }))};
  }

  function reply(table, fields, criteria) {
    if (table === 'osm_admins') return ok(admin ? {user_id: user.id} : null);
    if (table === 'osm_requests') {
      return ok(criteria.user_id ? userRows[0] : userRows);
    }
    if (table === 'osm_disciplines') {
      if (!fields.startsWith('payload')) return ok(catalog);
      const item = catalog.find(row => row.content_key === criteria.content_key);
      return ok({...item, payload: payload(item)});
    }
    return ok([]);
  }
  window.supabase = {createClient: () => ({
    auth: {
      async getUser() {
        if (mode === 'carregando') return new Promise(() => {});
        if (!online) return unavailable();
        return ok({user: signedIn ? user : null});
      },
      onAuthStateChange() {},
      async signUp() {return ok({session: null});},
      async signInWithPassword() {
        signedIn = true;
        try {sessionStorage.removeItem(sessionKey);} catch {}
        return ok({session: true});
      },
      async signOut() {
        signedIn = false;
        try {sessionStorage.setItem(sessionKey, '1');} catch {}
        return ok(null);
      },
    },
    async rpc(name) {
      if (['osm_access_details', 'osm_list_devices'].includes(name)) return ok([]);
      if (['osm_request_access', 'osm_session_allowed', 'osm_register_device'].includes(name)) return ok(true);
      return unavailable();
    },
    from(table) {
      let fields, mutation = false;
      const criteria = {};
      const query = {
        select(value) {fields = value; return query;},
        eq(key, value) {criteria[key] = value; return query;},
        order() {return query;},
        update() {mutation = true; return query;},
        async single() {return mutation ? unavailable() : reply(table, fields, criteria);},
        then(resolve, reject) {return query.single().then(resolve, reject);},
      };
      query.maybeSingle = query.single;
      return query;
    },
  })};

  const theme = params.get('tema') === 'rosa' ? 'feminino' : 'masculino';
  try {
    const key = 'mateus-appearance-v2:' + user.id;
    if (params.has('tema') || !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(theme));
  } catch {
    // The application offers its theme chooser when browser storage is unavailable.
  }
  if (mode === 'cadastro') {
    const watch = new MutationObserver(() => {
      const button = document.querySelector('#switch');
      if (button) {watch.disconnect(); button.click();}
    });
    watch.observe(document.body, {subtree: true, childList: true});
  }
  if (mode === 'conexao') {
    const watch = new MutationObserver(() => {
      if (document.documentElement.dataset.screen === 'home') {
        watch.disconnect();
        online = false;
        window.dispatchEvent(new Event('online'));
      }
    });
    watch.observe(document.documentElement, {attributes: true, attributeFilter: ['data-screen']});
  }
})();
