# Missão 013 — validação técnica, 05/12/2026

**Estado: candidato, não homologado para produção.** A execução aqui assume sincronização, segurança e testes. O visual fica com Codex; revisão pedagógica posterior.

## Resultado reproduzido
- Node local: 14/14 testes de backup/sincronização do candidato recuperado (progress-backup.test.cjs e progress-sync-local-subset.cjs). Inclui concorrência de réplicas, operação offline, resposta perdida, conflito, limites, identidade por revisão e preservação de registros.
- Node local: 27/27 testes de integridade de conteúdo do candidato (content-integrity-local-009.cjs).
- PostgreSQL remoto de homologação: 13/13 asserções em cenário com duas contas e três sessões sintéticas, rascunho de revogação da RPC antiga e rollback obrigatório do cenário. Verificou ACL, gravação, rejeição da RPC antiga, revisão incorreta, leitura em segundo dispositivo, geração obsoleta, isolamento por disciplina e conta, sessão alheia, conta pendente, revogação, MFA aal1 negado e aal2 permitido. Não substitui login com tokens emitidos pelo Auth.
- Produção: cinco tabelas públicas com RLS ativa; SELECT anônimo e UPDATE autenticado direto negados nessas cinco tabelas. Não há tabela osm_study_progress em produção.
- Homologação: função revisionada existente; a RPC antiga continua acessível fora do ensaio revertido. Havia duas linhas de progresso, sem rascunho ativo remoto naquele instante. Não inferir inexistência de pendências locais.

## Bloqueios e sequência de promoção
1. Recuperar e consolidar os arquivos finais do Codex (bundle exige commit-base; commit final não encontrado na consulta GitHub). O PR #10 é candidato anterior, não equivalente à entrega final.
2. Portar correções para branch candidata mantendo Visual 05 e os recursos existentes. Testar o navegador com duas contas descartáveis autorizadas. Acesso direto ao GitHub e Supabase no ambiente local falhou por DNS; não houve login Auth real nem confirmação de e-mail/TOTP.
3. Após validar clientes por revisão, testar e aplicar separadamente o SQL de corte legado em homologação. Nunca executar automaticamente em produção.
4. Confirmar sincronização real entre aparelhos, recuperação após perda de conexão, operações ADM, quiz/simulado, leituras, flashcards, favoritos, caderno de erros, notas, mapas, revisão rápida, histórico e tema. Verificar restauração e RLS/RPC.
5. Preparar delta de produção com migrações e rollback preservando catálogos, progresso, sessões e V1. Publicar somente após aprovação específica e homologação.

Não houve nesta missão mudança persistente em produção nem exclusão de dados. O catálogo de Marketing (840) continua ativo na V2 com OSM (800) e Planejamento (800). Não executar auditoria pedagógica de OSM.
