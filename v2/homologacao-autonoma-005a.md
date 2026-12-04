# Homologação autônoma — Gerenciador de Disciplinas V2

## Parecer

O gerenciador passou pela homologação funcional com Chromium real, Supabase Auth GoTrue 2.177.0, PostgREST 12.2.12 e PostgreSQL 17.12 em contêineres descartáveis. Foi usada a cópia integrada da V2, com o mesmo código do painel da PR. A pilha de teste usou credenciais sintéticas, TLS local e a política de acesso da V2. O navegador não interceptou nem simulou respostas do Auth ou da API durante o ensaio de ponta a ponta.

O código está apto para revisão. A produção aguarda aprovação expressa. O proxy do executor bloqueou a conexão direta com o Auth hospedado de homologação antes do pedido HTTP. O conector autorizado confirmou a estrutura e as permissões do banco hospedado em consulta somente leitura. A equivalência ponta a ponta nesse domínio e a operação em aparelhos físicos permanecem fora das evidências.

## Resultados

| Escopo | Evidência |
| --- | --- |
| Login e permissões | Acesso real de administrador e estudante, senha incorreta recusada, cadastro pendente autenticado sem catálogo, RPC administrativa bloqueada para estudante, início de sessão com TOTP e acesso ao painel após o desafio. |
| Importação e publicação | JSON malformado e gabarito inválido bloqueados. A prévia mostrou os dados. Rascunho invisível para estudante, exportação igual à entrada e publicação mediante aprovação. |
| Atualização e versões | Patch com módulo inexistente recusado. O resumo mudou sem alterar as questões. Exportação da versão anterior verificada. A restauração criou rascunho e conservou a versão publicada até aprovação. O JSON final correspondeu à versão restaurada. |
| Arquivamento e progresso | A consulta direta ao catálogo e o seletor do estudante ocultaram a disciplina arquivada. A reativação preservou chave e revisão. A sessão do estudante recuperou anotação e capítulo concluído. Foi confirmada uma linha de progresso no PostgreSQL. |
| Navegação e visual | Navegação efetiva no leitor, mapa mental, resumo, flashcards e quiz concluído. Visual testado em 390 px, com emulação móvel e toque, e em 1.280 e 1.440 px no desktop. O fluxo da conta pendente também foi exercitado em 320 px. A barra, logotipo, paleta e componentes da V2 foram mantidos. |
| Console e rede | 280 respostas Auth/API observadas no ensaio final. Zero exceções JavaScript e zero falhas de rede inesperadas. As três mensagens de console corresponderam aos testes negativos previstos, com HTTP 400 para senha incorreta, 403 para operação administrativa por estudante e 404 para a RPC legada suspensa. |
| Backup externo | Dump integral da base sintética cifrado em fluxo com GnuPG, checksum SHA-256 verificado e restauração em outro banco isolado. Catálogos, versões, rascunhos e progresso coincidiram. O total de contas também coincidiu. Pausa e retomada conservaram os dados restaurados. |
| Regressão | 39 testes do repositório aprovados depois das correções. Os dois catálogos reais foram renderizados offline a partir de cópias privadas, em execução isolada separada. Permaneceram 1.600 questões, 360 flashcards, 25 mapas, 50 capítulos, 107 dicas, 12 quadros e 94 seções. |
| Homologação hospedada | Dois catálogos, zero rascunhos e versões de ensaio, RLS habilitada, execução anônima da RPC recusada e acesso direto aos históricos indisponível. A homologação hospedada foi apenas consultada nesta rodada. |

## Problemas corrigidos

- Após publicar, arquivar ou reativar uma disciplina, o seletor da sessão administrativa podia esperar o próximo ciclo periódico. O painel solicita agora uma checagem imediata pelo fluxo existente do catálogo.
- Ao publicar uma revisão ou arquivar a disciplina que estava em estudo, a recarga derrubava o contexto da gerência. A interface retoma os detalhes após recarga somente para a mesma conta autorizada.
- Os totais exibiam plurais com uma unidade e a lista lateral crescia junto com a prévia no desktop. A contagem flexiona corretamente e os painéis mantêm alturas independentes.

## Capturas e evidências

- [Validação de JSON](tests/evidencias-005a/01-validacao-json.png)
- [Prévia e contagens no desktop](tests/evidencias-005a/02-previa-integral-desktop.png)
- [Anotação e progresso no celular emulado](tests/evidencias-005a/03-estudo-mobile-anotacao.png)
- [Painel e histórico em tela estreita](tests/evidencias-005a/04-administracao-mobile-historico.png)
- [Disciplina arquivada](tests/evidencias-005a/05-disciplina-arquivada.png)
- [Versão restaurada como rascunho](tests/evidencias-005a/06-rollback-rascunho.png)
- [Desafio real de TOTP](tests/evidencias-005a/07-desafio-mfa.png)
- [Registro do fluxo Playwright](tests/evidencias-005a/fluxo-playwright.txt), [console e rede](tests/evidencias-005a/console-e-rede.json) e [backup e reversão](tests/evidencias-005a/backup-e-reversao.txt)

## Riscos e reversão

- O teste integral exercitou uma pilha Supabase descartável e a integração com o Auth local. O projeto hospedado pode ter diferenças de configuração, SMTP, política de sessão ou acesso de rede. Safari/iOS e Android em aparelho físico ficaram fora do alcance do executor. O uso do gerenciador não altera a autenticação nem os fluxos dos estudantes.
- Atualizações estruturais que deslocariam IDs posicionais de conteúdo publicado continuam bloqueadas. A proteção é deliberada para preservar marcações existentes. Use a documentação do formato quando preparar o conteúdo definitivo.
- A nova interface e a migração devem ser liberadas juntas após revisão e backup. A migração suspende as RPCs legadas de edição para evitar publicação fora do fluxo de aprovação. A reversão operacional é repor o frontend anterior e executar `v2/sql/discipline-manager-pause.sql` exclusivamente no projeto autorizado. O script suspende a RPC nova, restabelece os privilégios anteriores e conserva dados e histórico. A retomada usa `discipline-manager-resume.sql`.
- A pausa não desfaz revisões já aprovadas. Para reverter conteúdo, exporte o estado atual e restaure a revisão específica pelo histórico antes da pausa. Para recuperação integral, use a cópia cifrada conferida em instância descartável.
