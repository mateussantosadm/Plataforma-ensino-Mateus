-- Substitui somente o validador privado chamado por osm_add_discipline.
-- A assinatura, o proprietário e os privilégios da função existente são preservados.
-- Revisar e aplicar separadamente. O script não modifica registros.
begin;

do $preflight$
begin
  if not exists (
    select 1 from pg_catalog.pg_proc
    where oid = pg_catalog.to_regprocedure('osm_private.validate_payload(text,jsonb)')
      and prorettype = 'pg_catalog.void'::regtype and not prosecdef
  ) then
    raise exception 'A função privada existente da V2 é necessária para aplicar esta correção.';
  end if;
end;
$preflight$;

create or replace function osm_private.validate_payload(p_discipline text, p_payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  rules constant jsonb := $rules$
  {
    "payload": {"type":"object","required":{"modules":"moduleList","simulations":"simulationList"}},
    "moduleList": {"type":"array","items":"module","min":1,"max":100},
    "simulationList": {"type":"array","items":"simulation","min":1,"max":100},
    "module": {"type":"object","required":{"id":"integer","title":"nonblank","intro":"nonblank","source":"nonblank","review":"reviewList","questions":"questionList"},"optional":{"study":"study"}},
    "simulation": {"type":"object","required":{"id":"integer","title":"nonblank","questions":"questionList"}},
    "questionList": {"type":"array","items":"question","min":1,"max":200},
    "question": {"type":"object","required":{"id":"questionId","module":"integer","stem":"nonblank","topic":"nonblank","why":"nonblank","correct":"nonblank","options":"options"},"optional":{"format":"text","slide":"text"}},
    "options": {"type":"array","items":"nonblank","min":5,"max":5},
    "reviewList": {"type":"array","items":"review"},
    "review": {"type":"object","required":{"topic":"nonblank","items":"reviewItems"}},
    "reviewItems": {"type":"array","items":"reviewItem"},
    "reviewItem": {"type":"object","required":{"text":"nonblank","slide":"nonblank"}},
    "study": {"type":"object","required":{"chapters":"chapterList"},"optional":{"title":"text","recap":"text","comparison":"comparison","mindmap":"outlineList","mapDiagrams":"mapList","examTips":"tipList"}},
    "chapterList": {"type":"array","items":"chapter","min":1},
    "chapter": {"type":"object","required":{"title":"nonblank","sections":"sectionList"},"optional":{"summary":"text","topics":"textList"}},
    "sectionList": {"type":"array","items":"section","min":1},
    "section": {"type":"object","required":{"title":"nonblank","paragraphs":"nonemptyTextList"},"optional":{"tip":"text","slide":"text"}},
    "outlineList": {"type":"array","items":"outline"},
    "outline": {"type":"object","required":{"label":"nonblank","text":"nonblank"}},
    "mapList": {"type":"array","items":"map"},
    "map": {"type":"object","required":{"page":"page","title":"nonblank","center":"nonblank","branches":"branchList"},"optional":{"subtitle":"text","tip":"text","source":"text"}},
    "branchList": {"type":"array","items":"branch","min":1,"max":6},
    "branch": {"type":"object","required":{"title":"nonblank","points":"nonemptyTextList"}},
    "tipList": {"type":"array","items":"examTip"},
    "examTip": {"type":"object","required":{"title":"nonblank","text":"nonblank"},"optional":{"category":"text","source":"text","slide":"text"}},
    "comparison": {"type":"object","required":{"headers":"headers","rows":"rows"}},
    "headers": {"type":"array","items":"nonblank","min":2},
    "rows": {"type":"array","items":"row"},
    "row": {"type":"array","items":"text"},
    "textList": {"type":"array","items":"nonblank"},
    "nonemptyTextList": {"type":"array","items":"nonblank","min":1},
    "text": {"type":"string","label":"texto"},
    "nonblank": {"type":"string","label":"texto não vazio"},
    "integer": {"type":"number","label":"número inteiro"},
    "page": {"type":"number","label":"número inteiro positivo seguro"},
    "questionId": {"label":"texto não vazio ou número inteiro seguro"}
  }
  $rules$::jsonb;
  reserved_ids constant text[] := array[
    '__proto__','constructor','__defineGetter__','__defineSetter__',
    '__lookupGetter__','__lookupSetter__','hasOwnProperty','isPrototypeOf',
    'propertyIsEnumerable','toLocaleString','toString','valueOf'
  ];
  whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  problem_path text;
  problem_reason text;
  module_count integer;
begin
  if p_discipline is null or length(btrim(p_discipline, whitespace)) not between 1 and 100 then
    raise exception 'Conteúdo inválido. disciplina — informe um nome de até 100 caracteres.' using errcode = '22023';
  end if;
  if octet_length(p_payload::text) > 5000000 then
    raise exception 'Conteúdo inválido. payload — o JSON deve ter até 5 MB.' using errcode = '22023';
  end if;

  -- Desce somente pelos campos conhecidos. Campos de metadados adicionais são preservados.
  with recursive nodes(path, value, rule_name) as (
    select ''::text, p_payload, 'payload'::text
    union all
    select n.path || child.segment, child.value, child.rule_name
    from nodes n
    cross join lateral (
      select '.' || f.key as segment, n.value -> f.key as value, f.value as rule_name
      from jsonb_each_text(coalesce(rules -> n.rule_name -> 'required', '{}'::jsonb)) f
      where jsonb_typeof(n.value) = 'object'
      union all
      select '.' || f.key, n.value -> f.key, f.value
      from jsonb_each_text(coalesce(rules -> n.rule_name -> 'optional', '{}'::jsonb)) f
      where jsonb_typeof(n.value) = 'object' and n.value ? f.key
      union all
      select '[' || a.position || ']', a.value, rules -> n.rule_name ->> 'items'
      from jsonb_array_elements(
        case when jsonb_typeof(n.value) = 'array' then n.value else '[]'::jsonb end
      ) with ordinality a(value, position)
      where rules -> n.rule_name ? 'items'
    ) child
  ),
  checked as (
    select coalesce(nullif(ltrim(n.path, '.'), ''), 'payload') as path,
      case
        when n.rule_name = 'questionId' then
          case jsonb_typeof(n.value)
            when 'string' then case when btrim(n.value #>> '{}', whitespace) = '' then 'esperado texto não vazio.' end
            when 'number' then case when (n.value::numeric <> trunc(n.value::numeric))
              or abs(n.value::numeric) > 9007199254740991 then 'esperado um número inteiro seguro.' end
            else 'esperado texto não vazio ou número inteiro seguro.'
          end
        when jsonb_typeof(n.value) is distinct from r.spec ->> 'type' then
          'esperado ' || coalesce(r.spec ->> 'label',
            case r.spec ->> 'type' when 'object' then 'um objeto' when 'array' then 'uma lista' end) || '.'
        when r.spec ->> 'type' = 'array' then
          case when jsonb_array_length(n.value) < (r.spec ->> 'min')::integer
              or jsonb_array_length(n.value) > (r.spec ->> 'max')::integer then
            case
              when r.spec ->> 'min' = r.spec ->> 'max' then 'esperados ' || (r.spec ->> 'min') || ' itens.'
              when r.spec ? 'max' then 'esperados de ' || (r.spec ->> 'min') || ' a ' || (r.spec ->> 'max') || ' itens.'
              else 'esperados pelo menos ' || (r.spec ->> 'min') || ' itens.'
            end
          end
        when n.rule_name = 'nonblank' and btrim(n.value #>> '{}', whitespace) = '' then 'esperado texto não vazio.'
        when n.rule_name = 'integer' then
          case when n.value::numeric <> trunc(n.value::numeric) then 'esperado um número inteiro.' end
        when n.rule_name = 'page' then
          case when n.value::numeric <> trunc(n.value::numeric)
              or n.value::numeric not between 1 and 9007199254740991 then 'esperado um número inteiro positivo seguro.' end
      end as reason
    from nodes n
    cross join lateral (select rules -> n.rule_name as spec) r
  )
  select path, reason into problem_path, problem_reason
  from checked
  where reason is not null
  order by path
  limit 1;

  if problem_reason is not null then
    raise exception 'Conteúdo inválido. % — %', problem_path, problem_reason using errcode = '22023';
  end if;

  module_count := jsonb_array_length(p_payload -> 'modules');
  with groups as (
    select kind, g.position, g.value, kind || '[' || g.position || ']' as path
    from (values ('modules'), ('simulations')) banks(kind)
    cross join lateral jsonb_array_elements(p_payload -> kind) with ordinality g(value, position)
  ),
  questions as (
    select g.kind, g.position as group_position, q.position as question_position, q.value,
      g.path || '.questions[' || q.position || ']' as path,
      case when jsonb_typeof(q.value -> 'id') = 'number'
        then ((q.value ->> 'id')::numeric)::bigint::text else q.value ->> 'id' end as id
    from groups g
    cross join lateral jsonb_array_elements(g.value -> 'questions') with ordinality q(value, position)
  ),
  repeated_ids as (
    select path, row_number() over (partition by id order by kind, group_position, question_position) as occurrence
    from questions
  ),
  problems as (
    select g.path || '.id' as path, 'esperado o número ' || (g.position - 1) || '.' as reason
    from groups g
    where g.value -> 'id' <> to_jsonb(g.position - 1)
    union all
    select q.path || '.module', 'módulo inválido para esta questão.'
    from questions q
    where (q.value -> 'module')::numeric not between 0 and module_count - 1
      or (q.kind = 'modules' and q.value -> 'module' <> to_jsonb(q.group_position - 1))
    union all
    select q.path || '.id', 'identificador reservado.'
    from questions q where q.id = any (reserved_ids)
    union all
    select path || '.id', 'questão com identificador repetido na disciplina.'
    from repeated_ids where occurrence = 2
    union all
    select q.path || '.options', 'as cinco alternativas devem ser distintas.'
    from questions q
    where (select count(distinct a.value) from jsonb_array_elements(q.value -> 'options') a) <> 5
    union all
    select q.path || '.correct', 'o gabarito deve corresponder a uma alternativa.'
    from questions q where not (q.value -> 'options' @> jsonb_build_array(q.value -> 'correct'))
    union all
    select g.path || '.study.comparison.rows[' || row.position || ']', 'esperada uma célula por cabeçalho.'
    from groups g
    cross join lateral jsonb_array_elements(
      case when g.kind = 'modules' then coalesce(g.value #> '{study,comparison,rows}', '[]'::jsonb)
        else '[]'::jsonb end
    ) with ordinality row(value, position)
    where jsonb_array_length(row.value) <> jsonb_array_length(g.value #> '{study,comparison,headers}')
  )
  select path, reason into problem_path, problem_reason from problems order by path limit 1;

  if problem_reason is not null then
    raise exception 'Conteúdo inválido. % — %', problem_path, problem_reason using errcode = '22023';
  end if;
end;
$function$;

commit;
