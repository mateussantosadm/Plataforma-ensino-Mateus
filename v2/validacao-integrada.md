# Missão 004.3 — Validação integrada da V2

Base revisada `9c078a7`, na branch da PR #5. A V1, a rota legada, a homologação publicada, o validador de conteúdo, o SQL administrativo e as branches das PRs #2 e #4 permanecem intactos. A produção ficou fora do ensaio.

## Correções desta revisão

- **Concorrência local.** Cada aba grava suas alterações em uma fila própria antes de aguardar o bloqueio do navegador. Web Locks coordena a atualização do estado compartilhado por conta e disciplina. Alterações independentes são reunidas. Quando abas modificam a mesma anotação, o painel mantém as versões e pede uma escolha. O editor preserva texto ainda em digitação se outra aba gravar uma versão. O rascunho da avaliação usa a cópia compacta da última gravação daquela aba.
- **Concorrência de rede.** Um segundo bloqueio evita que abas do mesmo perfil façam chamadas simultâneas da mesma conta e disciplina. Leituras recentes sem alterações são reaproveitadas por até 90 segundos. Entre perfis ou dispositivos, o PostgreSQL continua comparando a geração antes de aceitar a gravação. A cópia manual continua disponível em navegadores sem Web Locks, onde a sincronização automática fica desativada.
- **MFA e revogação.** A interface interrompe a sincronização quando o servidor informa que a sessão foi revogada, inclusive se a saída pelo Auth falhar. O SQL complementar fecha a diferença entre a interface e o acesso direto aos dados. Se o usuário tem TOTP verificado, exige AAL2 na leitura por RLS e na RPC de progresso. Contas sem TOTP continuam usando AAL1. As regras administrativas e o cadastro voluntário continuam como na Missão 003.
- **Cópias.** O download manual consolida as edições locais pendentes antes de exportar. A cópia cifrada por frase-senha continua compatível com sua restauração na mesma conta. Versões concorrentes ainda não escolhidas ficam na fila ou no estado local de conflitos. Resolva o conflito antes de confiar em uma exportação para transferir aquela anotação.

## Verificado

| Ensaio | Resultado |
| --- | --- |
| Suíte original e revisão | 69 testes aprovados na base integrada e 72 após as correções, em Node, Chromium e PostgreSQL 17 isolado. |
| Duas abas no mesmo perfil | Notas independentes, duas versões da mesma nota, edição ainda no campo e resolução pelo painel. O ensaio desconectado verificou a ausência de chamadas antes da reconexão. Após a reconexão, as abas compartilharam uma gravação. |
| Dois dispositivos simulados | Perfis Chromium independentes sincronizaram nota, posição de leitura e rascunho após reconexão. O mesmo rascunho concluído nos dois perfis preservou um único ID de histórico. O ensaio incluiu emulação móvel a 320 px. |
| Auth, MFA e revogação | A suíte integrada verificou o desafio no navegador, AAL1 sem fator, exigência de AAL2 após cadastrar TOTP, recusa de conta pendente, isolamento entre contas e revogação com sincronização em andamento. O ensaio do SQL incluiu pausa e retomada. |
| Supabase hospedado de homologação | Consulta somente leitura confirmou duas disciplinas de teste, RPCs de sincronização e sessões instaladas, RLS ativa, sem execução anônima nem escrita direta por `authenticated`, zero inscrições em MFA administrativo obrigatório e zero linhas de progresso. A tabela vazia, incluindo índices, media 32 KiB nesta consulta. |
| Integridade pedagógica | Foram renderizados os dois catálogos reais com rede interceptada. Conferidos 1.600 questões, 360 flashcards, 25 mapas, 50 capítulos, 107 dicas, 12 quadros e 94 seções, além dos IDs de questões, cartões, capítulos e mapas. Reordenação preserva IDs. Renomeações editoriais ainda exigem conservar os metadados explícitos. |
| Exportação e recuperação | O Chromium baixou e restaurou a cópia cifrada. A suíte recusou frase incorreta, arquivo alterado ou outra conta. Em GnuPG, cifragem, SHA-256 e decifragem de uma amostra sintética passaram. A amostra não representa um dump completo. |
| Consumo | A rajada local de 30 edições, cerca de 90 KiB, continua agrupada. As cotas são de 128 KiB por disciplina e 256 KiB por conta. O cenário de 200 estudantes continua estimado em 9,4 MiB lógicos e cerca de 740 MiB mensais de tráfego de sincronização, além do catálogo e do Auth. |

## Homologação manual pendente

1. Guarde o backup cifrado em local privado e ensaie a recuperação integral em um projeto descartável. A amostra GnuPG acima validou o mecanismo de cifragem e verificação. O ensaio integral deve incluir dependências de esquema, Auth, Storage e hashes, conforme os roteiros anteriores.
2. Após autorização, aplique `sql/progress-sync-auth.sql` **na homologação**, onde o SQL inicial já está instalado. O complemento preserva linhas e a assinatura pública da RPC. Ele move a implementação para `osm_private` e adiciona a verificação de MFA à política de leitura e ao endpoint público. Se houver regressão, `sql/progress-sync-pause.sql` suspende o acesso sem apagar linhas. A retomada com `sql/progress-sync-resume.sql` conserva a proteção de MFA.
3. Antes de abrir a versão integrada, aponte uma cópia local somente para o projeto de homologação e use a chave publicável desse projeto. Autorize `http://127.0.0.1:4173/v2/` e `http://127.0.0.1:4173/v2/?recuperar=1`. Teste com conta descartável e mantenha a exigência administrativa desativada. Valide e-mail PKCE, cadastro de fator principal e reserva, recuperação e revogação com uma leitura ou escrita em andamento. O acesso direto ao endpoint Auth hospedado retornou bloqueio de rede no executor. O complemento SQL desta PR ainda não foi aplicado.
4. Repita o ensaio em dois aparelhos físicos, incluindo Safari/iOS ou Android, com duas abas, interrupção de rede e armazenamento temporário. Confira a cópia cifrada, o apoio de Web Locks e o consumo em painel de uso. A validação publicada nesta PR cobre emulação de dispositivos e metadados do banco hospedado.
