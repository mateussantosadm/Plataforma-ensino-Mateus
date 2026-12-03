# Missão 004 — Consolidação da migração V2

Auditoria de 03/12/2026. Base da V2 oficial em `c20b048` da `main` e trabalho isolado na branch local `missao-004-consolidacao-v2`. Os dois commits posteriores a `16e270b` acrescentaram somente `v2/homologacao/`. A PR #2 está aberta e seu commit não é ancestral desta branch.

## Estrutura, dependências e estado da migração

| Componente | Verificação |
| --- | --- |
| V1 na raiz | Frontend e projeto Supabase próprios. A V2 oficial não referencia esse projeto nem carrega a página raiz. A V1 segue disponível e fora das alterações. |
| `teste-migracao.html` | Aviso estático que aponta para `./v2/`. Testado no prefixo do GitHub Pages, sem execução de código, navegação automática ou transferência de consulta, fragmento e referrer. |
| V2 oficial | `v2/index.html` concentra CSS, renderização, fluxos pedagógicos e cliente Supabase. `content-validation.js` valida a importação e tolera falhas parciais da biblioteca durante a leitura. A V2 lê o catálogo ativo em `osm_disciplines`. |
| Homologação | A cópia em `v2/homologacao/` usa outro projeto Supabase e carrega código próprio de autenticação. O diretório permanece idêntico à `main`. Como páginas do mesmo domínio compartilham armazenamento por origem, a separação dos registros de estudo depende dos IDs da conta e da disciplina. Os perfis de teste devem ser descartáveis. |
| Banco V2 | Em duas consultas somente leitura, confirmei cinco tabelas públicas e quatro privadas com RLS habilitada. Solicitações, administradores, disciplinas, arquivos e conteúdo legado têm políticas próprias e de sessão ativa. As RPCs cobrem autorização, cadastro de dispositivos, consulta e revogação de sessões e administração de estudantes e disciplinas. Nenhuma tabela de progresso foi encontrada. |
| Resíduos históricos | `osm_archive` tem duas cópias no banco **da V2**, exibidas à administração. A tabela `osm_content` continua com política de leitura, mas a V2 oficial consulta `osm_disciplines`. A finalidade de `osm_content` para outros clientes e integrações não foi verificada. As chaves `learning-v1`, `performance-v1` e `sorteio-v1` identificam versões dos formatos locais e devem ser preservadas. |
| Paridade de arquivos | V1, rota legada, homologação, validador de conteúdo, SQL da Missão 002 e configurações de autenticação permaneceram iguais à base. |

A migração do catálogo ativo é funcional e independente da V1. A migração do histórico do estudante entre origens, contas ou dispositivos não é automática. A aplicação usa conta e disciplina como parte da chave local. Uma conta com outro UUID ou uma disciplina reimportada com outra chave não é vinculada por título ou e-mail. O valor fixo usado como preferência de disciplina inicial ainda acopla a interface a um item do catálogo. A seleção é mantida por aba e tem fallback para a primeira disciplina disponível.

## Persistência e recuperação

| Informação | Estado atual na V2 | Cobertura da cópia portátil |
| --- | --- | --- |
| Favoritos, anotações, capítulos estudados, erros e avaliação dos flashcards | `localStorage` por conta e disciplina, no registro de aprendizado | Sim |
| Estatísticas e avaliações concluídas | `localStorage` por conta e disciplina. O histórico guarda respostas resumidas, com assunto, acerto e tempo. | Sim |
| Ciclos de sorteio das questões | `localStorage` por conta e disciplina | Sim |
| Tema | `localStorage` por conta. A abertura inicial deixa de gravar um padrão sem escolha explícita. | Sim |
| Avaliação em andamento | `localStorage` por conta e disciplina, com texto, alternativas e gabarito do catálogo, além de respostas e posição | Mantida no navegador de origem. Termine a avaliação antes da transferência para levar o resultado no histórico. |
| Disciplina selecionada e posição de leitura | `sessionStorage` por conta e aba. A posição valida o módulo e o título ao retomar. | Não |
| Filtros de desempenho, controles de voz e estado da tela | Memória da página | Não |
| Sessão, tokens e identificador do navegador | Gerenciados pelo Auth e pelo registro de dispositivo | Não |

O risco é **alto** ao limpar dados do site, navegar em modo privado, mudar de navegador, mudar o domínio ou perder o equipamento. O login recupera a autorização e o catálogo, mas não recupera o histórico local. Resultados também podem divergir em duas abas porque o estado de aprendizagem e o histórico são carregados em memória e gravados por registro inteiro. Capítulos, mapas e alguns flashcards têm referências posicionais, que podem apontar para outra unidade após reordenação do catálogo.

### Transferência ou recuperação pelo estudante

1. No navegador de origem, finalize a avaliação que deseja preservar no histórico. Use **Meu espaço → Cópia do progresso → Baixar cópia**. Confirme que o JSON foi baixado. Guarde-o em pasta privada, preferencialmente em armazenamento cifrado. O arquivo contém o identificador da conta, histórico e anotações.
2. No destino, entre na mesma conta e use **Restaurar cópia** antes de criar novo progresso. Feche outras abas da V2 durante o procedimento. O arquivo é validado antes de gravar e tem limite de 10 MB. Dados de outras contas, chaves externas, duplicatas e registros incompatíveis são recusados.
3. A restauração preenche somente chaves ausentes. Uma chave de aprendizado reúne várias categorias da disciplina, por isso um conflito preserva a chave inteira no destino. O resultado informa quantos registros foram restaurados e preservados. Para consultar um histórico divergente, abra a cópia em um perfil novo com a mesma conta. Guarde ambos os arquivos.
4. Depois de recarregar, confira favoritos, anotações, caderno de erros, desempenho e tema. Se faltar espaço no navegador, a restauração tenta desfazer as inserções daquela execução e mantém os dados anteriores. Se o navegador de origem se perder antes da exportação, os dados exclusivamente locais podem ser irrecuperáveis.

Também foi corrigida a mensagem de anotação quando a gravação no navegador falha e a identificação da origem das cópias históricas no painel.

## Sincronização futura no plano gratuito

Viável para volumes moderados, condicionada à medição real e a testes de concorrência. O plano Free documenta 500 MB de banco e 5 GB de tráfego não cacheado, com cota separada de 5 GB de tráfego cacheado. A capacidade é compartilhada com a aplicação. Como referência, 1.000 estudantes a 100 KiB de progresso por conta somam cerca de 98 MiB de dados lógicos, antes de índices e sobrecarga. Ler o conjunto completo uma vez por dia para cada conta consumiria cerca de 2,9 GiB em 30 dias, sem contar catálogo ou tentativas adicionais. A missão não mediu o consumo atual.

1. Começar pelas anotações, favoritos, capítulos e erros. Usar IDs estáveis de conteúdo e vínculo por conta e disciplina. Mapear as referências posicionais e registrar a revisão de origem antes de ligar registros entre revisões.
2. Sincronizar alterações em lotes, sem polling frequente, com fila local, identificador idempotente e revisão do servidor para rejeitar gravação concorrente. Representar remoções, inclusive desfavoritar. Para histórico de avaliações, gravar tentativas identificadas de forma única. Evitar enviar cópias completas e gabaritos por dispositivo.
3. Aplicar RLS por `auth.uid()`, exigir conta aprovada e sessão ativa nos acessos, e limitar a operação por disciplina disponível e pela propriedade da linha. Nenhum acesso administrativo em massa é necessário. Ensaiar duas contas, dois dispositivos offline, revogação, rejeição de acesso cruzado, conflitos e reversão para o funcionamento local.
4. Medir armazenamento, tráfego e frequência de gravação no piloto autorizado. Implantar a migração do navegador com prévia e exportação prévia. A ativação depende de trabalho separado no banco e de autorização.

[Limite de banco](https://supabase.com/docs/guides/platform/database-size) · [Cotas de tráfego](https://supabase.com/docs/guides/storage/serving/bandwidth) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Backup externo e recuperação da plataforma

- Registrar SHA publicado, revisão, hash e quantidade de cada disciplina, versão do PostgreSQL e estado das migrações. Manter fora do Git os catálogos, registros pessoais, valores sensíveis e cópias do banco.
- Em janela autorizada, usar um cliente PostgreSQL compatível e uma conexão SSL à V2 conferida, direta ou pelo pooler em modo sessão. Usar um serviço libpq privado, com senha fora da linha de comando. Para os schemas da aplicação, usar `pg_dump` com GnuPG e um destinatário conferido em canal separado. A chave privada de recuperação fica em outro local. Em Bash, a partir de uma pasta privada e em um nome novo:

  ```bash
  set -euo pipefail
  umask 077
  arquivo="v2-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
  teste_cifrado=$(mktemp .v2-dump.XXXXXX)
  trap 'rm -f -- "$teste_cifrado"' EXIT
  pg_dump --format=custom --schema=public --schema=osm_private |
    gpg --batch --yes --encrypt --recipient "$V2_BACKUP_RECIPIENT" --output "$teste_cifrado"
  test -s "$teste_cifrado"
  ln -- "$teste_cifrado" "$arquivo"
  sha256sum "$arquivo" > "$arquivo.sha256"
  ```

- Guardar cópia cifrada, checksum, manifesto e versão de código fora do projeto. O dump inclui dependências internas da aplicação, mas o schema `auth`, objetos do Storage, credenciais, configurações gerenciadas e progresso do navegador exigem procedimentos separados. Catalogar papéis, permissões, vínculo por UUID e dependências em Auth antes de preparar a restauração.
- Verificar `sha256sum -c "$arquivo.sha256"` e inspecionar com `gpg --decrypt "$arquivo" | pg_restore --list`. Preparar instância descartável com dependências e identidades de teste compatíveis. Ensaiar restauração transacional, conferir contagens, hashes, papéis, políticas e fluxos de acesso. Se apenas um catálogo precisar de recuperação, planejar a restauração seletiva depois de validar a revisão atual. O dump integral e sua recuperação não foram executados nesta missão.

[Backups do Supabase](https://supabase.com/docs/guides/platform/backups)

## Integridade dos materiais

O hash SHA-256 de `payload::text` de cada exportação real coincidiu com o hash calculado somente para leitura no PostgreSQL da produção. Os dois catálogos disponíveis mantiveram as revisões verificadas. Os arquivos reais foram usados somente como entrada em Chromium isolado, com o serviço substituído por um stub.

| Disciplina | Questões | Flashcards | Mapas | Capítulos | Dicas | Quadros | Seções |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Organização, Sistemas e Métodos | 800 | 180 | 13 | 25 | 48 | 6 | 35 |
| Planejamento Orçamentário | 800 | 180 | 12 | 25 | 59 | 6 | 59 |
| Total | 1.600 | 360 | 25 | 50 | 107 | 12 | 94 |

As questões incluem os bancos dos módulos e dos simulados. Os flashcards são gerados na interface a partir do catálogo e dos modelos locais. O teste percorreu todos os itens, comparou texto de capítulos e questões e verificou mapas, quadros e dicas, sem erro JavaScript ou requisição externa.

## Prioridades e pendências

1. **Alta.** Disponibilizar a cópia de progresso mediante revisão. Ensaiar recuperação de um dump em ambiente descartável e definir periodicidade e retenção das cópias. A exportação local depende de o navegador ainda possuir os dados.
2. **Alta.** Criar IDs estáveis de capítulos, mapas e cartões antes da sincronização. Tratar reimportação e mudança de revisão como migração explícita de dados. Implementar sincronização somente após o ensaio de autorização e concorrência.
3. **Média.** Versionar uma linha de base reproduzível do esquema V2 com metadados e migrações. Rastrear consumidores das tabelas `osm_content` e `osm_archive` e da RPC `osm_list_sessions` antes de qualquer remoção. O painel usa `osm_access_details` e `osm_list_devices`. A ausência de referência na V2 oficial não prova que uma função do banco está obsoleta.
4. **Média.** Separar renderização, estado e acesso ao banco em módulos menores. O frontend redefine a tela inicial e a navegação mais de uma vez. O helper `reviewTable` não tem chamadas no arquivo, e os favoritos reconstroem o índice de questões em múltiplas chamadas. Limpar com testes de comportamento. Fixar a versão e a integridade do SDK entregue via CDN em etapa coordenada com a PR #2, que está em homologação.
5. **Verificação manual posterior.** Testar a transferência em navegadores adicionais, medir limites do plano e revisar dependências da V1 e do arquivo histórico com usuários autorizados. Esta missão não exerceu o Auth hospedado nem confirmou consumidores externos das tabelas legadas.

## Resultado dos ensaios

- Suíte no Node, Chromium e PostgreSQL 17 isolado com **43 aprovados**, incluindo 6 verificações novas. Foram testados o download e a restauração pela interface, erro de anotação sob cota esgotada, separação de contas, conflitos, arquivos inválidos e recuperação de falha de gravação.
- Renderização integral dos dois catálogos reais em Chromium e comparação dos hashes com a consulta somente leitura da V2.
- `git diff --check` aprovado. V1, rota legada, homologação e SQL existentes preservados byte a byte. Sem merge, push, publicação, alteração de Auth ou gravação no banco de produção.
