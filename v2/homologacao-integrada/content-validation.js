'use strict';

const OsmContent = (() => {
  const maxBytes = 5_000_000;
  const maxGroups = 100;
  const maxQuestions = 200;
  const encoder = new TextEncoder();
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isText = value => typeof value === 'string' && value.trim().length > 0;
  const isPage = value => Number.isSafeInteger(value) && value >= 1;

  class ValidationError extends Error {
    constructor(path, reason) {
      super(`${path} — ${reason}`);
      this.path = path;
    }
  }

  function requireValue(condition, path, reason) {
    if (!condition) throw new ValidationError(path, reason);
  }

  function object(value, path) {
    requireValue(isObject(value), path, 'esperado um objeto.');
  }

  function array(value, path, min = 0, max = Infinity) {
    requireValue(Array.isArray(value), path, 'esperada uma lista.');
    if (value.length < min || value.length > max) {
      const amount = min === max ? `${min}` : max === Infinity ? `pelo menos ${min}` : `de ${min} a ${max}`;
      throw new ValidationError(path, `esperados ${amount} itens.`);
    }
  }

  function texts(value, path, required = [], optional = []) {
    object(value, path);
    for (const key of required) {
      requireValue(isText(value[key]), `${path}.${key}`, 'esperado texto não vazio.');
    }
    for (const key of optional) {
      requireValue(!Object.hasOwn(value, key) || typeof value[key] === 'string', `${path}.${key}`, 'esperado texto.');
    }
  }

  function textList(value, path, min = 0, max = Infinity) {
    array(value, path, min, max);
    value.forEach((text, index) => {
      requireValue(isText(text), `${path}[${index + 1}]`, 'esperado texto não vazio.');
    });
  }

  function entries(value, path, validate, min = 0, max = Infinity) {
    array(value, path, min, max);
    value.forEach((item, index) => validate(item, `${path}[${index + 1}]`));
  }

  function section(value, path) {
    texts(value, path, ['title'], ['slide', 'tip']);
    textList(value.paragraphs, `${path}.paragraphs`, 1);
  }

  function chapter(value, path) {
    texts(value, path, ['title'], ['summary']);
    entries(value.sections, `${path}.sections`, section, 1);
    if (Object.hasOwn(value, 'topics')) textList(value.topics, `${path}.topics`);
  }

  const outline = (value, path) => texts(value, path, ['label', 'text']);
  const examTip = (value, path) => texts(value, path, ['title', 'text'], ['category', 'source', 'slide']);

  function branch(value, path) {
    texts(value, path, ['title']);
    textList(value.points, `${path}.points`, 1);
  }

  function map(value, path) {
    texts(value, path, ['title', 'center'], ['subtitle', 'tip', 'source']);
    requireValue(isPage(value.page), `${path}.page`, 'esperado um número inteiro positivo seguro.');
    entries(value.branches, `${path}.branches`, branch, 1, 6);
  }

  function comparison(value, path) {
    object(value, path);
    textList(value.headers, `${path}.headers`, 2);
    entries(value.rows, `${path}.rows`, (row, rowPath) => comparisonRow(row, rowPath, value.headers.length));
  }

  function comparisonRow(row, path, width) {
    array(row, path, width, width);
    row.forEach((cell, index) => {
      requireValue(typeof cell === 'string', `${path}[${index + 1}]`, 'esperado texto.');
    });
  }

  function study(value, path) {
    texts(value, path, [], ['title', 'recap']);
    entries(value.chapters, `${path}.chapters`, chapter, 1);
    for (const [name, validate] of [['mindmap', outline], ['mapDiagrams', map], ['examTips', examTip]]) {
      if (Object.hasOwn(value, name)) entries(value[name], `${path}.${name}`, validate);
    }
    if (Object.hasOwn(value, 'comparison')) comparison(value.comparison, `${path}.comparison`);
  }

  function review(value, path) {
    texts(value, path, ['topic']);
    entries(value.items, `${path}.items`, (item, itemPath) => texts(item, itemPath, ['text', 'slide']));
  }

  function banks(payload, validateStudy) {
    object(payload, 'payload');
    array(payload.modules, 'modules', 1, maxGroups);
    array(payload.simulations, 'simulations', 1, maxGroups);
    const ids = new Set();
    for (const name of ['modules', 'simulations']) {
      payload[name].forEach((group, index) => {
        const path = `${name}[${index + 1}]`;
        const isModule = name === 'modules';
        texts(group, path, isModule ? ['title', 'intro', 'source'] : ['title']);
        requireValue(group.id === index, `${path}.id`, `esperado o número ${index}.`);
        if (isModule) {
          entries(group.review, `${path}.review`, review);
          if (validateStudy && Object.hasOwn(group, 'study')) study(group.study, `${path}.study`);
        }
        entries(group.questions, `${path}.questions`, (q, questionPath) => {
          texts(q, questionPath, ['stem', 'topic', 'why', 'correct'], validateStudy ? ['format', 'slide'] : []);
          requireValue(isText(q.id) || Number.isSafeInteger(q.id), `${questionPath}.id`, 'esperado texto não vazio ou número inteiro seguro.');
          const id = String(q.id);
          requireValue(!Object.hasOwn(Object.prototype, id), `${questionPath}.id`, 'identificador reservado.');
          requireValue(!ids.has(id), `${questionPath}.id`, 'questão com identificador repetido na disciplina.');
          ids.add(id);
          requireValue(Number.isInteger(q.module) && q.module >= 0 && q.module < payload.modules.length &&
            (!isModule || q.module === index), `${questionPath}.module`, 'módulo inválido para esta questão.');
          textList(q.options, `${questionPath}.options`, 5, 5);
          requireValue(new Set(q.options).size === 5, `${questionPath}.options`, 'as cinco alternativas devem ser distintas.');
          requireValue(q.options.includes(q.correct), `${questionPath}.correct`, 'o gabarito deve corresponder a uma alternativa.');
        }, 1, maxQuestions);
      });
    }
  }

  function disciplineName(value) {
    requireValue(isText(value), 'disciplina', 'informe o nome da disciplina.');
    const name = value.trim();
    requireValue([...name].length <= 100, 'disciplina', 'o nome deve ter até 100 caracteres.');
    return name;
  }

  function parseImport(text) {
    requireValue(encoder.encode(text).length <= maxBytes, 'arquivo', 'o JSON deve ter até 5 MB.');
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new ValidationError('arquivo', 'JSON inválido. Revise a sintaxe e selecione o arquivo novamente.');
    }
    object(data, 'payload');
    const wrapped = Object.hasOwn(data, 'payload');
    const suggestedName = Object.hasOwn(data, 'discipline') ? disciplineName(data.discipline) : '';
    const payload = wrapped ? data.payload : data;
    banks(payload, true);
    return {payload, suggestedName};
  }

  function validItems(value, validate) {
    if (!Array.isArray(value)) return [];
    return value.filter(item => {
      try {
        validate(item, 'material');
        return true;
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        return false;
      }
    });
  }

  function readableStudy(value) {
    if (!isObject(value)) return null;
    const chapters = Array.isArray(value.chapters) ? value.chapters.flatMap(item => {
      if (!isObject(item) || !isText(item.title)) return [];
      const sections = validItems(item.sections, section);
      if (!sections.length) return [];
      return [{
        ...item, sections,
        summary: typeof item.summary === 'string' ? item.summary : '',
        topics: Array.isArray(item.topics) ? item.topics.filter(isText) : [],
      }];
    }) : [];
    let table;
    const sourceTable = value.comparison;
    if (isObject(sourceTable) && Array.isArray(sourceTable.headers) &&
        sourceTable.headers.length >= 2 && sourceTable.headers.every(isText)) {
      const rows = validItems(sourceTable.rows, (row, path) => comparisonRow(row, path, sourceTable.headers.length));
      table = {...sourceTable, rows};
    }
    if (!chapters.length) return null;
    return {
      ...value, chapters, comparison: table,
      title: isText(value.title) ? value.title : '',
      recap: isText(value.recap) ? value.recap : '',
      mindmap: validItems(value.mindmap, outline),
      mapDiagrams: validItems(value.mapDiagrams, map),
      examTips: validItems(value.examTips, examTip),
    };
  }

  function forReading(payload) {
    banks(payload, false);
    const modules = payload.modules.map(module => {
      if (!Object.hasOwn(module, 'study')) return module;
      try {
        study(module.study, 'material');
        return Object.hasOwn(module.study, 'mindmap')
          ? module : {...module, study: {...module.study, mindmap: []}};
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        return {...module, study: readableStudy(module.study), incompleteStudy: true};
      }
    });
    return {...payload, modules};
  }

  return Object.freeze({ValidationError, maxBytes, disciplineName, parseImport, forReading, isPage});
})();
