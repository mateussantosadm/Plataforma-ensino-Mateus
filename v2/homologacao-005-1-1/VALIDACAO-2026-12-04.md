# Registro de testes — 04/12/2026 — Missão 005.1.1

## Escopo
Candidato do PR #10, commit cdaf4bec01ec5710f1abcbc6fa959d65ff706e49. Main de referência: 08ad01f8ca4d4de6bd79df5167d210844d96eeaf. HTML local verificado pelo hash de blob 8660ef29b2a664a01460a6038af1d4c850c8cab2; seis módulos JS locais conferidos com hashes da árvore remota. Nenhuma alteração executável, banco, merge ou publicação nesta rodada.

## Evidências novas
- 9/9 testes Node de integração estática e mocks: sintaxe inline, isolamento de configuração/armazenamento, marcadores de segurança e sincronização, bloqueio de pendente, confirmação administrativa no servidor, RPC permitida, troca de conta/revogação, retomada do painel após publicação simulada e restauração simulada.
- 27/27 testes unitários do validador: parte executável sem dependências externas da suíte v2/tests/content-integrity.test.cjs, usando o HTML e validador do candidato.
- 6/6 verificações node --check dos módulos auth-security, content-validation, progress-backup, progress-identity, progress-state e progress-sync.
- Validação local dos arquivos históricos recuperados: OSM e Planejamento aceitos, 800 questões cada; equivalência à revisão oficial não demonstrada. Marketing editorial rejeitado por ausência de modules: converter offline, não importar diretamente.

## Banco de homologação preexistente (somente leitura)
Projeto ativo, PostgreSQL 17. 13 tabelas examinadas, todas com RLS habilitada. Funções de gerenciador, autorização, sessões e progresso presentes. Política de leitura do progresso exige identidade, sessão autorizada, aprovação e verificação MFA condicional. RPC pública de sincronização verifica MFA e delega a função privada que exige identidade/sessão/aprovação; execução da função privada negada a anon e authenticated. Escrita direta não concedida nas tabelas de progresso, rascunhos e versões. Funções administrativas verificadas exigem administrador aprovado e sessão. Nenhum fator obrigatório inscrito na tabela de rollout. Gerenciador presente, embora seu nome de migração não conste na listagem consultada: reconciliar histórico e definições antes de qualquer DDL. Não reaplicar SQL indiscriminadamente.

## Pendências e riscos
- ALTA: navegador bloqueou navegação local (ERR_BLOCKED_BY_ADMINISTRATOR em duas tentativas); nenhum teste de interface Chromium desta rodada aprovado. Não demonstrados Auth real, recuperação por e-mail, TOTP real, sessões em dois aparelhos, fluxos do gerenciador, nem PostgreSQL isolado (PGlite indisponível). Não publicar.
- ALTA: proteção de IDs impede substituição normal dos IDs antigos de questões. Planejar retenção de revisões e resolução do histórico antes de alterações no catálogo.
- MÉDIA: limite SQL atual de 128 KiB por disciplina e 256 KiB por conta: medir comportamento com três disciplinas, inclusive histórico e conflitos, sem aumentar limites sem análise de franquia.
- MÉDIA: a conversão de Marketing ainda precisa validar as 800 questões recuperadas, materiais autorais, duplicidade de cartões derivados e os complementos faltantes.
- PR permanece rascunho. Próxima tarefa: preparar ensaios reproduzíveis em ambiente local autorizado, converter catálogos offline em paralelo, sem publicar dados pedagógicos no GitHub público. Não criar projeto, gastar, aplicar SQL, alterar banco oficial ou mergear.

Custo adicional: zero. Nenhum dado de estudante, catálogo, segredo ou backup neste registro.
