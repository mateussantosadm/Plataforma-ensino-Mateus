# Validação final das Missões 004 e 004.1

Revisão da base `f5fd8af` sobre a `main` `c20b048`. A entrega reúne a auditoria de migração, a cópia manual e a sincronização automática da V2 oficial. A V1, a rota legada, o diretório de homologação, o validador de importação e seu SQL ficaram iguais à base. A PR #2 segue fora do histórico desta branch.

## Revisão e correções

| Prioridade | Achado e tratamento |
| --- | --- |
| Alta | O mesmo rascunho concluído em dois dispositivos podia receber dois IDs no histórico. O ID é criado ao iniciar ou ao migrar o rascunho legado, segue em sua cópia e identifica o resultado final. Duas conclusões divergentes do mesmo rascunho aparecem como conflito de um único registro. |
| Alta | Uma resposta da nuvem com valor incompatível ou um registro omitido podia substituir parte do estado local. O cliente valida tipos e vínculos antes de projetar a resposta. A RPC recusa tipos de primeiro nível incompatíveis e exige um marcador explícito para remover uma chave conhecida. A cópia divergente fica no navegador para revisão. |
| Alta | Falha de gravação após atualizar apenas uma das chaves locais podia deixar dados de gerações diferentes. A aplicação desfaz as alterações já feitas quando uma gravação falha e o controlador conserva a geração anterior. Se o navegador também falhar ao desfazer uma gravação, preserve a cópia local e revise os dados antes de repetir. |
| Média | O JSON exportado continha dados pessoais de estudo legíveis por quem tivesse o arquivo. O campo opcional de frase-senha permite cifrar no navegador com AES-GCM de 256 bits e frase derivada por PBKDF2-SHA256, 600.000 iterações, salt e IV aleatórios. A restauração mantém as verificações de conta e escopo. Sem frase-senha, o arquivo continua legível. Para importar históricos com os novos IDs, use o restaurador desta entrega. |
| Média | Texto longo de conflito podia sair da tela estreita. O texto agora quebra dentro do painel. A emulação móvel a 320 px confirmou os controles visíveis, e a suíte manteve a verificação de layout a 390 px. |

## Isolamento e compatibilidade

A leitura da tabela requer RLS, usuário aprovado, sessão ativa e proprietário igual a `auth.uid()`. Não há escrita direta para `authenticated` nem execução da RPC para `anon`. A RPC usa a identidade do token, `search_path` vazio, nomes qualificados para objetos da aplicação e um bloqueio transacional curto por conta. Ela valida aprovação, sessão, disciplina e geração. O ensaio usou dois UUIDs de teste, conta pendente, sessão revogada e chamada anônima. Os testes não consultaram a produção.

Questões mantêm a identidade do catálogo. As identidades de capítulos, mapas e cartões foram verificadas nos catálogos exportados e em teste de reordenação. Renomear materiais ou mudar a pergunta de um cartão requer manter os metadados explícitos conforme `sincronizacao-v2.md`. A identidade da disciplina depende da sua chave, que deve ser preservada nas revisões.

A análise estática da PR #2 confirmou o uso do mesmo contrato de sessão aprovada no banco. Há alterações sobrepostas em `v2/index.html` e em dois testes. Na futura integração, preserve o início da sincronização após autorização do catálogo e o encerramento na invalidação da sessão. Repita testes de sessão revogada, AAL1/AAL2, desligamento e troca de conta com ambas as mudanças em um projeto descartável. A compatibilidade combinada ainda não foi homologada.

## Resultados e capacidade

- A base somou 51 testes aprovados. A branch revisada somou 54, sem falhas. Os ensaios incluíram exportação e restauração cifradas, rejeição de frase incorreta ou arquivo alterado, falha de gravação, colisão de versões, recuperação offline e deduplicação do rascunho entre dois perfis.
- Os dois catálogos reais renderizaram 1.600 questões, 360 flashcards, 25 mapas mentais, 50 capítulos, 107 dicas, 12 quadros comparativos e 94 seções teóricas, sem acesso externo. Os catálogos, credenciais e dados pessoais ficam fora desta entrega.
- A rajada sintética de 30 alterações, cerca de 90 KiB, produziu uma gravação. A consulta seguinte enviou somente a geração. Os limites continuam em 128 KiB por disciplina e 256 KiB por conta. O piloto de 200 estudantes foi estimado em 9,4 MiB de dados lógicos e cerca de 740 MiB mensais de tráfego da sincronização, antes do consumo do restante da V2. A medição em produção e a folga real das cotas seguem pendentes.
- A validação móvel foi feita no Chromium emulado. Safari/iOS em aparelho físico, Supabase Auth e Data API hospedados, e a restauração integral de um dump cifrado exigem ensaio separado.

## Ordem de implantação e reversão

1. Em projeto descartável separado da homologação já existente, aplique `sql/progress-sync.sql` e rode `sql/progress-sync-verify.sql`. Confira os papéis, o isolamento e o comportamento offline com duas contas aprovadas, uma pendente e uma sessão revogada. Faça exportação, restauração e reversão com contas descartáveis e ensaie navegador móvel real.
2. Mediante autorização, registre o SHA e os hashes dos catálogos e faça o backup cifrado descrito em `migracao-v2.md`. Confira a recuperação fora da produção. Verifique os redirecionamentos e sessões atuais sem alterar a autenticação.
3. Durante a implantação autorizada, instale e verifique o SQL antes de publicar a V2. Observe versões conflitantes, tamanho e erros de sincronização. A abertura de uma nova aba offline continua dependente de Auth e do catálogo. Alterações ainda pendentes continuam dependentes do armazenamento local até o envio.
4. Para reversão, execute `sql/progress-sync-pause.sql`, verifique os privilégios com `sql/progress-sync-verify.sql` e, se necessário, reverta o frontend. Preserve a tabela e seus dados. Para reabilitar, use `sql/progress-sync-resume.sql` após novo ensaio. Se o banco voltar a uma geração anterior, mantenha as cópias locais em segurança e reconcilie os registros explicitamente.
