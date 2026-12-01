# Instruções permanentes — Central de Estudos Mateus V2

## Limites obrigatórios
- Trabalhar exclusivamente na V2, em `v2/`. Nunca modificar o `index.html` da raiz, a V1, seu banco antigo ou sua publicação.
- Custo adicional obrigatoriamente zero. Não contratar serviços, planos, créditos, testes promocionais, APIs faturáveis ou add-ons; não alterar billing, não habilitar consumo pago. Usar somente ferramentas locais gratuitas, os limites gratuitos existentes e a franquia já disponível. Se um limite for atingido, interromper a ação e relatar.
- Não publicar dados pessoais, IPs, tokens, senhas, chaves secretas ou backups no repositório público. Usar somente chave publicável no cliente; nunca service_role.
- Não apagar usuários, sessões, disciplinas ou questões reais durante testes. Não enfraquecer RLS, aprovação manual, privilégios de administrador, revogação ou proteções de conta.
- Preservar 2 disciplinas e 1.600 questões (800 por disciplina, conforme inventário verificado em 01/12/2026), design, recursos pedagógicos e progresso local.
- Toda mudança de código deve ser feita em branch separada e apresentada para revisão via pull request. Não fazer merge automático, deploy em produção ou mutação do banco sem autorização específica.

## Contexto técnico
- Interface V2: `v2/index.html`, HTML/CSS/JavaScript estático; GitHub Pages e Supabase Free existentes.
- O painel administrativo deve exibir login, dispositivo, sistema, navegador, sessões e controles de acesso. Dados de modelo podem estar indisponíveis; não inventar.
- Banco V2: projeto `plataforma-ensino-v2`. Não usar o banco V1. Consultas administrativas ao banco somente com autorização e credenciais já disponíveis; nunca solicitar chaves privadas para o chat ou arquivos públicos.
- Não assumir que autenticação multifator, histórico permanente ou limite físico de aparelhos estão implementados: verificar.

## Primeira tarefa: auditoria técnica sem alterações de produção
1. Revisar autenticação, autorização, RLS/RPC, XSS, sessões, revogação, proteção contra exclusão indevida, registro de dispositivo e privacidade.
2. Revisar código e dependências, desempenho, responsividade, acessibilidade, fluxo de login, painel ADM e funcionalidades pedagógicas.
3. Validar sintaxe dos scripts, testar com mocks ou dados sintéticos quando possível e verificar integridade das questões se houver acesso autorizado ao banco. Não coletar dados pessoais em relatórios.
4. Entregar achados por gravidade com arquivo/linha, evidência, impacto, proposta de correção e teste. Distinguir o que foi testado do que não pôde ser verificado.
5. Não implementar correções nesta primeira auditoria; produzir relatório na branch de auditoria, sugerir prioridades e aguardar revisão antes de alterar comportamento.
