# Missão 005A — Gerenciador de disciplinas da V2

## Auditoria e implementação

A V2 já tinha importação integral por JSON, validação no navegador e em PostgreSQL e controle de disponibilidade. A navegação normal consulta os metadados disponíveis em `osm_disciplines` e baixa o conteúdo da disciplina escolhida. Mantivemos esse fluxo. Na auditoria somente leitura da produção, havia duas disciplinas ativas, duas cópias administrativas em `osm_archive` e nenhuma linha em `osm_content`. O acervo legado pode ser exportado pelo painel. As três tabelas existentes e suas políticas foram preservadas.

O gerenciador lista a situação das disciplinas e mostra os totais, datas, revisão, integridade estrutural e uma prévia do catálogo selecionado. Salvar cria um rascunho privado. **Aprovar e publicar** é uma operação administrativa separada. Atualizar uma disciplina arquivada mantém sua disponibilidade desligada. Antes de modificar o estado, o servidor guarda a revisão publicada e o rascunho anterior, quando existentes. Restaurar uma revisão cria um rascunho para nova aprovação. Arquivar e restaurar disponibilidade preservam a chave, a revisão do conteúdo e os dados dos estudantes. A operação não toca nas tabelas de progresso.

A RPC usa a verificação administrativa já instalada no projeto, trava curta durante alterações, comparação de revisão e validação do servidor. Rascunhos e versões ficam no schema privado com RLS e sem leitura ou escrita direta por usuários do aplicativo. Os atalhos antigos de importação e disponibilidade ficam suspensos durante o uso do novo gerenciador para que os clientes usem a validação e o histórico.

## Formato dos arquivos

- **Importação integral.** Use `{"discipline":"Nome","payload":{"modules":[...],"simulations":[...]}}` ou o payload direto. O nome pode ser preenchido no painel. Os grupos usam IDs numéricos sequenciais, começando em zero. Questões precisam de ID único na disciplina, módulo válido, cinco alternativas distintas e gabarito correspondente a uma delas. Outros campos seguem a validação da V2.
- **Teoria e Modo Aula.** Use `modules[].study.chapters[].sections[].paragraphs`. A interface atual usa esses parágrafos no leitor e na narração local. Use `study.recap` para o resumo, `study.mapDiagrams` para mapas e `study.examTips` para dicas. O painel não importa mídia externa.
- **Flashcards.** Além dos cartões derivados da teoria, `modules[].study.flashcards` aceita cartões autorais com `id`, `front` e `points`. `topic`, `source`, `tip` e `kind` são textos opcionais. O painel conta os cartões gerados e os importados com a mesma função usada na tela de estudos. IDs explícitos de cartões, capítulos e mapas são validados.
- **Atualização parcial.** Abra a disciplina e importe `{"patch":{"modules":[{"id":0,"study":{"recap":"Resumo revisto"}}]}}`. Também há `patch.simulations`. O patch substitui apenas os campos informados. Listas internas informadas são substituídas como unidade. Para incluir novos módulos ou cadernos, use uma importação integral da disciplina existente. O resultado completo passa pelas mesmas validações.
- **Proteção do progresso.** A edição normal preserva IDs, vínculos e posições legadas de material já publicado. Mudanças estruturais em capítulos, mapas ou cartões derivados de módulos existentes podem ser recusadas. É possível editar o texto existente, incluir cartões explícitos e adicionar módulos mantendo seus antecessores. Restaurar uma versão registrada mantém os dados dos estudantes e guarda a versão substituída. Se um item surgir apenas em uma versão posterior, seu progresso volta a aparecer quando essa versão estiver ativa.
- **Limites.** 5 MB por catálogo e 40 MiB lógicos para o conjunto de rascunhos e histórico. Ao atingir o limite a operação falha integralmente. Acompanhe o tamanho físico no plano gratuito.

## Ensaios

A suíte de 39 testes passou em Node, Chromium e PostgreSQL 17 isolado. Foram verificados JSON inválido, atualização parcial, cartões explícitos, erros do servidor, publicação, exportação da revisão, restauração, isolamento RLS, conflito de revisão, preservação do progresso e pausa/reversão. O painel foi validado em larguras de 390 e 1.280 px. Os catálogos reais, mantidos fora do Git, renderizaram as 1.600 questões, 360 flashcards, 25 mapas, 50 capítulos, 107 dicas, 12 quadros e 94 seções com rede interceptada.

O SQL foi instalado somente em `dgpfmaxvfjsdswgweddy`. O ensaio transacional no PostgreSQL hospedado passou na criação de rascunho, bloqueio de leitura do estudante, publicação, atualização com cópia, arquivamento e restauração. A transação foi revertida. Uma consulta posterior confirmou as duas revisões e os dois hashes originais, zero rascunhos e versões de ensaio e zero contas sintéticas restantes. O login hospedado pela nova interface ainda precisa ser confirmado em um navegador com acesso ao Supabase.

## Implantação e reversão

1. Use a cópia local de homologação com Python 3 em `http://127.0.0.1:4173/v2/`. Entre com um administrador de teste aprovado. O pacote fornece um JSON sintético de Marketing para aceitação. A interface publicada da homologação permanece como estava. Para gerenciar disciplinas neste projeto após a instalação do SQL, use a cópia nova.
2. Para produção, aguarde autorização expressa. Confirme o projeto e o backup cifrado, registre revisões e hashes, confirme o validador da Missão 002 e aplique `sql/discipline-manager.sql` antes de subir a interface. Repita os controles com contas descartáveis e preserve os catálogos reais.
3. Para reverter, volte a interface anterior e use `sql/discipline-manager-pause.sql`. Ele suspende a RPC nova e restaura os privilégios anteriores dos atalhos legados. As disciplinas, o progresso, os rascunhos e o histórico permanecem. A pausa não cancela uma publicação anterior. Se for preciso recuperar catálogo específico, valide sua revisão e restaure-a pelo histórico antes de pausar. Para reativar, use `sql/discipline-manager-resume.sql`.

A rodada posterior de homologação autônoma, com navegação real, Auth e restauração integral em ambiente descartável, está registrada no [relatório de homologação](homologacao-autonoma-005a.md).
