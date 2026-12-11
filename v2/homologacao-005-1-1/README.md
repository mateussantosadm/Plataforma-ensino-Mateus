# Missão 005.1.1 — candidato técnico isolado
NÃO MERGEAR, PUBLICAR OU EXECUTAR SQL. Esta pasta é um rascunho para ensaio local, sem alteração das páginas existentes nem do banco oficial. Nenhum dado real ou catálogo é incluído.

## Origens congeladas
- main: 08ad01f8ca4d4de6bd79df5167d210844d96eeaf, interface de homologação integrada já existente, inclusive retirada de exportação manual do estudante.
- PR #5: a329cab041a3e223abcd73237ed8e39ca442c9d0 (SQL de segurança e progresso).
- PR #9: 4683809a61adf3085f9daddf7671ffe5ce4bffdd (gerenciador e materiais).
- index.html: adaptação da homologação integrada, com armazenamento isolado por prefixo, gerenciador sujeito à confirmação de autorização administrativa no servidor e preservação dos mecanismos internos de sincronização.

## Estado e limites
O código é candidato, não homologado. O endpoint e a chave publicável são os mesmos da homologação integrada anterior, não do banco oficial. Não use credenciais de produção. Os SQLs são cópias exatas para revisão, não um instalador; não reexecutar migrações já instaladas. Antes de qualquer ensaio remoto, confirmar projeto, migrações, plano gratuito, contas descartáveis e autorização específica. Não criar novo projeto. Não aplicar DDL/DML em produção. Não tocar nas branches anteriores nem na V1.

## Aceitação pendente
- Confirmar compatibilidade das funções SQL, RLS, grants, MFA AAL2 e proteção de sessões no ambiente existente (somente leitura inicialmente).
- Executar suíte de navegador e PostgreSQL isolado com contas sintéticas, recuperação PKCE, TOTP, revogação, isolamento por conta, conflito entre abas e dois dispositivos, recuperação de progresso.
- Validar gerenciador: acesso negado a estudante e pendente; autorização novamente verificada; rascunho, publicação, arquivamento e rollback apenas em ensaio isolado.
- Revisar divergência entre preservação de IDs em discipline_preserve_ids e substituição editorial com novos IDs. Não contornar a proteção nem importar patches até definir retenção de revisões e vínculos de histórico.
- Testar os dois catálogos originais e candidato de Marketing fora do Git; revisar contagem de cartões gerados + autorais, conversão editorial, gabaritos e cobertura.
- Sem merge/deploy/produção até autorização expressa e evidências de regressão.

## Reversão
O candidato está em pasta nova. Abandonar o PR/branch não altera o ambiente oficial. Nenhuma migração aplicada nesta entrega.
