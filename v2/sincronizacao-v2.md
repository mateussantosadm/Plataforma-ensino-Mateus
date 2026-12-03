# Missão 004.1 — Sincronização do progresso

Base `842a8da`, na branch local `missao-004-consolidacao-v2`. O recurso utiliza PostgreSQL, RLS e RPC no Supabase Free. A V1, a homologação, as políticas de autenticação e o conteúdo pedagógico permanecem nas suas versões originais. A PR #2 continua separada.

## Funcionamento

- A V2 mantém as chaves locais e a cópia manual. O registro sincronizado inclui favoritos, anotações, capítulos estudados, caderno de erros, classificação de flashcards e histórico de avaliações concluídas. Tema e ciclos de sorteio continuam no navegador e na cópia manual.
- A fila local retém a versão de referência, as mudanças pendentes e conflitos entre dispositivos. Cada gravação declara a revisão que leu. A RPC usa uma trava curta por conta para verificar a revisão e o limite de espaço. Uma resposta perdida pode ser reenviada sem duplicar a gravação. Exclusões viram marcadores no documento para evitar que uma cópia antiga as ressuscite automaticamente.
- Alterações em registros diferentes são combinadas. Dois valores diferentes para o mesmo registro aparecem em **Meu espaço**, com os valores local e remoto. Ambos permanecem disponíveis até a escolha explícita. O registro em conflito fica sem envio enquanto os outros continuam sincronizando. A variante local ainda não enviada depende do navegador que a criou.
- A avaliação em andamento armazena IDs, ordem das alternativas, respostas, estado e tempo. Enunciados e gabaritos ficam no catálogo. A retomada só é reconstruída na mesma revisão se todas as questões e alternativas continuarem válidas. Uma avaliação aberta no dispositivo fica protegida contra substituição automática. A posição é gravada por capítulo, aba do leitor, mapa e aproximação de rolagem. Use **Meu espaço → Retomar leitura salva**.
- Após um login e carregamento autorizados, a aba aberta mantém a edição offline e sincroniza quando a conexão volta. Abrir uma aba nova, recarregar offline e baixar uma disciplina ainda requerem Auth e catálogo hospedados. O recurso não dá acesso offline a um catálogo ainda não autorizado.
- Há consulta da disciplina aberta ao retornar à página e, em primeiro plano, a cada dois minutos quando ociosa. Mudanças são agrupadas por cerca de 15 segundos, com espera progressiva até 15 minutos após falhas repetidas. Quando a revisão é a mesma, a leitura retorna apenas metadados. O rodapé mostra o estado e **Meu espaço** mostra o horário da última gravação confirmada pelo servidor.

## Identificadores e migração local

- Questões usam o ID existente no catálogo, normalizado dentro da disciplina. Capítulos e mapas usam IDs explícitos `progressId` quando presentes. Nos catálogos anteriores, a referência inicial deriva de uma impressão SHA-256 de atributos identificadores, sem depender da posição. Os cartões usam a pergunta gerada como referência e aceitam IDs explícitos via `study.progressFlashIds`. O namespace da disciplina deriva de `content_key`.
- Antes de renomear ou mover um item para outro módulo, registre os IDs do catálogo válido com `await OsmProgressIdentity.annotate(D, flashDeck)` em um ambiente controlado com o catálogo oficial. Transfira os metadados para o JSON editorial conferido. Preserve `progressId` e, se a pergunta de um cartão mudar, associe a impressão da nova pergunta ao ID antigo. Preserve o ID das questões e a chave da disciplina. O procedimento gera uma cópia local e não altera o catálogo hospedado.
- As duas revisões já verificadas da Missão 004 permitem o vínculo inicial dos registros posicionais. Se outro catálogo tiver favoritos, notas ou cartões por posição e ainda não existir mapa local, a importação pede confirmação no **Meu espaço**. A cópia manual permanece disponível. Quando uma revisão diferente é detectada após a primeira sincronização, o navegador guarda uma cópia pessoal pré-revisão antes de reaplicar os vínculos por ID. Antes de editar conteúdo já publicado exporte o progresso, confira a correspondência e evite substituir a chave da disciplina.
- No piloto, baixe uma cópia manual antes de abrir a V2 atualizada. Teste uma conta antiga e uma nova. Versões antigas com uma disciplina homônima ou com posições divergentes exigem revisão manual. Um identificador duplicado ou ambíguo desativa a sincronização naquele catálogo e deixa a cópia local disponível.

## Segurança e estimativa Free

- A tabela tem RLS para leitura do próprio usuário aprovado e sessão válida. O cliente não tem privilégio direto de gravar. A RPC usa a identidade da sessão, reaplica aprovação e verificação de sessão e recusa disciplinas arquivadas. As permissões da PR #2 continuam independentes. Após a futura integração, repita o ensaio de sessão revogada e acesso com AAL1/AAL2, sem alterar a política vigente.
- O servidor limita o JSON a **128 KiB por disciplina e 256 KiB por conta**, em texto normalizado pelo PostgreSQL. A gravação consecutiva por disciplina também tem intervalo mínimo de dois segundos. Cópias acima do limite ficam no dispositivo e a interface avisa. A exclusão autorizada de uma conta remove o vínculo dos respectivos dados pelo relacionamento com Auth. O banco da V1 não recebe registros.
- Exemplo de piloto com 200 estudantes e duas disciplinas de 24 KiB cada resulta em cerca de 9,4 MiB de JSON lógico. No teto por conta seriam 50 MiB antes de índices, TOAST e versões de linhas. Com uma hora diária por estudante, cerca de 180 mil verificações mensais a 1 KiB total cada dariam 176 MiB. Quatro respostas completas por estudante/dia a 24 KiB acrescentariam cerca de 563 MiB mensais. Catálogos, Auth, PostgreSQL e os demais recursos compartilham suas cotas. A estimativa não mede o uso atual nem garante capacidade para 1.000 contas.
- O plano documenta 500 MB de banco e 5 GB de egress não cacheado, além da cota cacheada separada. Não é necessário Realtime, função de borda ou plano pago. Meça o uso físico da tabela e a diferença no tráfego antes de ampliar o piloto. O cliente ainda envia a cópia compacta daquela disciplina numa gravação, em vez de transmitir somente os campos alterados.

[Limite de banco](https://supabase.com/docs/guides/platform/database-size) · [Tráfego](https://supabase.com/docs/guides/storage/serving/bandwidth) · [RLS](https://supabase.com/docs/guides/database/secure-data)

## Implantação após autorização

1. Em projeto descartável autorizado e diferente da homologação preservada, confirme a estrutura V2, aplique `sql/progress-sync.sql` e execute `sql/progress-sync-verify.sql`. Use pares de contas e dois perfis por conta. Confira tabela com RLS, ausência de acesso anônimo e de gravação direta, além de leitura e RPC autenticadas. Não configure autenticação nova.
2. Ensaie leitura e notas antigas, desconexão e retomada, desmarcar favoritos, edição concorrente, avaliação interrompida, recuperação após falha e acesso de conta pendente ou sessão revogada. Confira a cópia manual e os sete totais pedagógicos. Use a inspeção de espaço em relatório privado.
3. Exporte a cópia criptografada da base e capture estado e revisões conforme `migracao-v2.md`. Só depois, com autorização para produção, aplique o SQL de atualização e as verificações antes de publicar o frontend da V2. Observe cotas, erros, conflitos e tamanho por conta durante o piloto.

## Reversão e recuperação

- Primeiro aplique `sql/progress-sync-pause.sql` na V2 autorizada. O aplicativo avisa que a sincronização está indisponível e continua trabalhando localmente. O SQL de pausa preserva a tabela e os dados. Verifique que leitura direta e RPC foram suspensas. Depois reverta os arquivos da interface se necessário, mantendo as chaves legadas e o catálogo.
- Antes de remover qualquer estrutura, guarde a tabela em um dump criptografado. Uma recuperação do servidor para geração anterior exige conferência e reconciliação explícita com os dispositivos, que sinalizam o recuo e preservam seus dados. Evite limpar armazenamento local ao investigar. Reative apenas após verificação, com `sql/progress-sync-resume.sql`.
- A cópia portátil da Missão 004 segue disponível. Ela inclui o histórico do navegador com o novo identificador. Para restaurar essas cópias, use o restaurador desta missão. Avaliações em andamento e posição de leitura são tratadas pela sincronização e não foram adicionadas à cópia manual.
- Não foram feitos testes em Supabase hospedado nesta missão. O piloto considera que cada conta usa seu próprio navegador e armazenamento. Abas simultâneas no mesmo perfil compartilham as chaves do navegador. Limpeza local anterior ao envio e edições sobre catálogos muito antigos ainda requerem a cópia manual e revisão humana.

## Evidências locais

- 51 testes aprovados em Node, Chromium e PostgreSQL 17 isolado. O teste de dois perfis verificou edição offline, reconexão, nota, posição de leitura e resposta em avaliação. O SQL foi exercitado com duas contas, sessão revogada, conta pendente, escrita concorrente, pausa e retomada.
- A medição sintética agrupou 30 alterações, cerca de 90 KiB, em uma gravação. O ciclo ocioso subsequente consultou somente a geração. O tempo local observado foi de 72 ms, sem estimar a latência do serviço hospedado.
- Os dois catálogos reais, mantidos fora do Git, renderizaram 1.600 questões, 360 flashcards, 25 mapas, 50 capítulos, 107 dicas, 12 quadros e 94 seções sem erros JavaScript nem requisições externas. Foram conferidos os identificadores de questões, cartões, capítulos e mapas.

A revisão de entrega está em `validacao-missoes-004.md`. Ela documenta o ID compartilhado do rascunho, a validação reforçada de projeções e o uso opcional de frase-senha nos arquivos exportados.
