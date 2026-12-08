# Validação da prévia visual — revisão 2

Os testes usaram Chromium 156.0.8078.79, duas disciplinas fictícias e nenhuma conexão com o Supabase. A base da comparação é o commit `46f8afbf744f0f4b44b684f25388647e7029c069`. O acesso à URL pública do GitHub Pages retornou HTTP 403 neste ambiente. As evidências usam a renderização da revisão confirmada no GitHub. [Plataforma publicada](https://mateussantosadm.github.io/Plataforma-ensino-Mateus/v2/)

## Resultados

| Área | Resultado |
| --- | --- |
| Regressão da V2 | **37/37 testes passaram**. Foram exercitados os testes preexistentes de sintaxe, validação e importação, comportamento isolado em PostgreSQL, rotas, navegação acadêmica e persistência local. O primeiro teste sobre a base mostrou seis falhas reportadas pela suíte devido a rotas de assets ausentes e interações desatualizadas com tema e flashcards. O ajuste da infraestrutura de teste está em commit separado. |
| Responsividade | **312 verificações sem transbordamento horizontal de página** em 320, 390, 768, 1.024, 1.366 e 1.920 px, nos temas azul-petróleo e rosa/vinho. A matriz cobre 25 telas ou estados autenticados por combinação, cinco estados de acesso/feedback em dois tamanhos e o resultado efetivo em dois fluxos. O novo teste também confirma a mudança de posição de Estudar ao alternar Antes e Depois no desktop. Mapas e tabelas mantêm suas áreas de navegação próprias. |
| Navegação e persistência | Troca entre as duas disciplinas fictícias e entre os dois temas escuros, busca, teoria, retomada do mapa, favorito, nota de capítulo, quiz com correção e resultado, início de simulado geral e personalizado, flashcards, desempenho por período, agenda, caderno pessoal e painéis administrativos. |
| JavaScript e isolamento | **Zero exceções de JavaScript e zero requisições externas** na varredura da prévia. O HTML gerado usa CSP com `connect-src 'none'` e contém somente configurações fictícias e imagens incorporadas. |
| Teclado e movimento | Conferência de foco visível, botões do comparador, expansão e fechamento do mapa por Escape. A fumaça do café animou com a preferência padrão e ficou estática com `prefers-reduced-motion: reduce`. |
| Acessibilidade automatizada | axe-core nas tags WCAG 2.0 e 2.1, níveis A e AA, em 20 combinações de tema/tela por versão. A base apresentou 34 ocorrências de divergência entre nome acessível e rótulo visível, concentradas na marca e nos sete dias de Meu espaço. A proposta teve **zero violações automáticas nessas amostras**. O axe deixou 377 ocorrências de contraste para verificação manual na proposta, sobretudo em fundos compostos e imagens. |
| Contraste | O texto principal sobre a superfície de referência mede **14,86:1** no azul e **15,16:1** no vinho. Branco sobre o primário mede **4,69:1** no azul e **6,33:1** no vinho. O filete ativo sobre a superfície selecionada mede **6,78:1** e **5,48:1**. A menor razão amostrada sob o texto da saudação em fotografias foi **8,66:1** no azul e **11,89:1** no rosa, em 320, 390, 768 e 1.440 px, com vapor pausado. |
| Desempenho | Em 390 px, CPU desacelerada 4×, sete carregamentos por variante, arquivo de teste local e movimento reduzido. Mediana de FCP **168 ms antes** e **160 ms depois**. A variação ficou dentro da dispersão das amostras e o ensaio não representa rede móvel nem teste de bateria. O HTML da aplicação cresceu 25.426 bytes brutos e 4.650 bytes com gzip. A proposta de produção não adiciona dependências, imagens, requisições ou animações contínuas. |

FCP significa o primeiro momento em que o navegador pinta conteúdo. Amostras em ms antes `276, 156, 172, 156, 168, 176, 168`. Depois `268, 168, 164, 148, 152, 152, 160`. O comparador usa o mesmo HTML independente e desativa os estilos propostos para a medição de antes, o que isola o efeito da aplicação dos estilos.

A matriz confirma o comportamento em Chromium com dados fictícios. Safari, Firefox, leitores de tela, dispositivo físico de entrada, credenciais reais, histórico de estudantes, as 2.440 questões de produção e a sincronização em rede ficaram fora da execução direta. As rotinas e os arquivos de dados existentes foram preservados por inspeção do diff. O navegador gerenciado bloqueia navegação por `file://`. O HTML independente foi executado no servidor local de testes, sem chamadas externas.

## Reprodução

Com Chromium e as ferramentas de teste do repositório disponíveis, gere a página com `python3 v2/visual-premium-preview/build.py /tmp/central-mateus-previa-revisao-2.html`. Sirva a pasta do arquivo em HTTP local e rode `node v2/visual-premium-preview/check.cjs URL_DA_PREVIA PASTA_DE_CAPTURAS`. O terceiro argumento é opcional. A suíte da V2 roda com `node --test v2/tests/*.test.cjs`.
