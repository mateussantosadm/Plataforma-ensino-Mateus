# Auditoria visual da Central de Estudos Mateus V2

A comparação navegável mais recente está em [Capa editorial e Mesa de estudos](DIRECOES.md). O relatório abaixo documenta a auditoria e a segunda revisão.

## Segunda revisão da prévia

O painel recebeu uma composição própria para desktop. Estudar abre o conjunto como um cartão vertical de papelaria e os quatro atalhos ficam ao lado em duas linhas. No celular, a capa cresce, o cartão Estudar ganha mais presença e os atalhos têm superfícies e ícones redesenhados. A Central e os capítulos passam a usar cabeçalhos editoriais maiores, abas mais distintas e um quadro para a sinopse. A tela de resultado também ganha um placar mais destacado.

Base oficial `46f8afbf744f0f4b44b684f25388647e7029c069` da `main`. Branch de homologação `visual-premium-preview`. A análise abrangeu a composição do HTML, a cascata de CSS, os JavaScripts de renderização visual, os quatro WebP da V2, o SVG do vapor e os componentes que aparecem após o acesso. As telas privadas foram analisadas a partir do código e renderizadas com dados de demonstração. [Base no GitHub](https://github.com/mateussantosadm/Plataforma-ensino-Mateus/tree/46f8afbf744f0f4b44b684f25388647e7029c069/v2)

## Diagnóstico

A V2 já tem uma direção visual reconhecível. As fotografias dão personalidade ao painel, o azul-petróleo e o rosa com vinho definem ambientes distintos e a combinação de papel, abas e marcadores liga o produto à experiência de estudar com um caderno. O seletor acetinado, a navegação lateral para desktop, o índice de capítulos e o flashcard com duas faces são as peças mais resolvidas.

As inconsistências aparecem principalmente na passagem do painel para fluxos utilitários. Módulos, formulários, indicadores e painéis alternam entre superfícies muito semelhantes e bordas muito marcadas. Elementos ativos dependem frequentemente do preenchimento. No desktop, o gráfico de desempenho ocupa apenas metade da linha, embora tenha espaço para respirar. Na faixa de notebooks, quatro cartões lado a lado disputam largura com a navegação. A versão atual merece uma avaliação mais alta em identidade que em legibilidade e consistência entre telas. As evidências abaixo indicam onde esse contraste aparece.

| Área auditada | Diagnóstico da versão oficial | Ajuste em avaliação |
| --- | --- | --- |
| Entrada e cadastro | Formulário curto, com hierarquia mais compacta que a do ambiente interno. A tela de entrada antecede a escolha do tema. | Cartão mais bem delimitado, título editorial, campos a 16 px e superfícies discretas de foco. |
| Painel principal e banners | A fotografia e o cartão Estudar formam a assinatura. Os quatro cartões secundários têm brilho e textura próximos entre si. Em notebooks há pouco espaço para as descrições. | Capa com maior presença fotográfica, Estudar como cartão de abertura e quatro atalhos em uma grade própria para desktop. Em celular, capa e cartões mais legíveis com a ordem original. |
| Menu personalizado | Perfil e seções estão claros. O fechamento é menor que as outras ações e os textos auxiliares ficam pequenos. | Fechamento de 44 px, legendas de 12 px, acabamento mais discreto e realce do item atual na navegação lateral. |
| Seletor de disciplinas | O cetim distingue o seletor dos cartões. O controle nativo sobreposto torna o foco pouco perceptível. | Foco no contorno externo do seletor e tratamento do truncamento do rótulo nas larguras estreitas. |
| Estudar e Central de Estudos | Os sumários numerados são reconhecíveis. O placeholder tem contraste menor e as linhas da grade competem com as bordas dos cartões. | Busca mais legível, títulos dos módulos maiores e superfícies com menos variação de borda. |
| Capítulos e conteúdo teórico | O índice, a sinopse e as abas permitem navegação direta. O título do capítulo e os intertítulos estão próximos visualmente. | Título editorial, até 66 caracteres de largura tipográfica no corpo, entrelinha de 1,75, intervalos entre seções e sublinhado na aba selecionada. |
| Mapas mentais | Há visão geral, zoom e modo expandido. Controles compactos competem por poucos pixels em telas móveis. | Alvos de zoom de 44 px e borda de enquadramento mais clara. O mapa segue com os mesmos controles e gesto de arrastar. |
| Dicas para a prova | Categorias, filtros e contagem já orientam a visita. A seção aberta tem pouca diferenciação lateral. | Filete de seleção no item aberto e superfície compartilhada com a leitura. |
| Praticar e quizzes | Os agrupamentos são claros. Na questão, enunciado longo e alternativa selecionada competem com outros metadados. | Medida de leitura no enunciado, alvos de 48 px nas alternativas, filete de seleção e barra de progresso estável. |
| Simulados gerais e personalizados | O menu possui boa hierarquia. Quantidade, conteúdos e preferências do personalizado precisam de mais separação. | Linhas finas entre etapas e indicação tátil e visual de opções marcadas, usando os mesmos controles nativos. |
| Resultados | O indicador percentual é forte. O comentário de cada questão e a ação de revisar podem parecer do mesmo nível. | Destaque horizontal no placar, área maior para abrir o gabarito e largura controlada em desktop. |
| Revisar, revisão rápida, erros e favoritos | A navegação reúne as ferramentas esperadas. Os estados vazios e as listas herdaram apresentações variadas. | Hierarquia nos cabeçalhos, superfície editorial na revisão rápida e consistência com os demais atalhos. As estruturas das listas e os vazios existentes foram mantidos. |
| Biblioteca e sessão de flashcards | O conceito de ficha e as duas faces já funcionam bem. Legendas e progresso são finos. | Pergunta em serifada de leitura, fonte maior para a origem e barra de sessão de 6 px. |
| Meu desempenho | Bom conjunto de métricas, histórico e recomendações. A evolução fica confinada a uma metade do painel em desktop. | Evolução em toda a largura, gráfico com altura controlada e destaque visual nos filtros e nas métricas. |
| Meu espaço | Agenda e caderno compartilham a mesma lógica de organização. A remoção de tarefa é compacta e a seleção do dia depende sobretudo da cor. | Contorno inferior no dia selecionado, superfícies mais uniformes e altura de 44 px no botão de remover. |
| Administração | As ações e os detalhes das contas estão disponíveis, mas a página é densa em larguras reduzidas. | Painel com largura limitada, botões com quebra de linha e espaçamento para abrir detalhes. As operações de acesso e de importação têm a implementação vigente. |
| Rodapé | A assinatura ondulada é própria da V2 e se repete em todos os contextos. Em páginas curtas, chama mais atenção que a nota institucional. | Opacidade menor na onda e espaçamento de texto uniforme. |
| Avisos e carregamento | O aviso de reconexão está disponível. O HTML inicial já contém uma mensagem de carregamento, normalmente escondida pela cascata. | Mensagem inicial visível durante a espera, caixa estável e aviso de conexão mais destacado. O vapor e os efeitos de entrada respeitam a preferência de movimento. |

## Propostas para homologar isoladamente

| Grupo da prévia | Impacto visual | Benefício | Risco técnico |
| --- | --- | --- | --- |
| **Superfícies e navegação** | Alto no painel. A saudação, a grade e o estado atual aparecem acima da dobra. | Médio. O cartão Estudar ganha prioridade na grade e os atalhos preservam a ordem de leitura. A navegação lateral indica melhor a posição. | Baixo a médio. A grade e a tipografia merecem conferência com nomes reais longos. |
| **Central e leitura** | Médio a alto em capítulos e flashcards. | Alto. Linhas com medida controlada, foco claro nas abas, mais espaço entre blocos e controles de mapa maiores atuam em tarefas frequentes. | Baixo a médio. A altura do texto depende da fonte de sistema e do comprimento dos conteúdos. |
| **Avaliações e organização** | Médio. O efeito é maior em resultados e no gráfico de desempenho. | Alto. Seleção, progresso e filtros ganham indicações mais fáceis de localizar. | Médio. Questões longas, gabaritos, gráficos com histórico e estados de simulado pedem homologação com amostras reais. |
| **Acesso, foco e feedback** | Médio. É visível na entrada, administração e espera. | Alto para navegação por teclado e uso durante conexão instável. | Baixo. São estilos e duas classes de apresentação nos painéis administrativos. |

A alternativa de manter a tipografia sem serifa em todo o painel é avaliada desativando **Superfícies e navegação**. Desative **Central e leitura** para comparar a leitura original com a nova medida e o novo tratamento da aba ativa. A comparação preserva a tela e a posição de navegação, permitindo observar a escolha no contexto em que ela é usada.

## Como avaliar e comparar

Para reproduzir especificamente a segunda revisão, baixe o [ZIP do commit ca189c4](https://github.com/mateussantosadm/Plataforma-ensino-Mateus/raw/ca189c435d9cd2a18fd66d5c6d3e620ddc4e4955/v2/visual-premium-preview/central-mateus-previa.zip), extraia e abra `central-mateus-previa-revisao-2.html`. O menu **Prévia 2** liga e desliga os quatro grupos e indica a versão ativa. **Antes** desliga todos. **Depois** ativa todos. Para trocar de tema, use **Minha conta → Escolher tema**. A prévia abre com um perfil administrativo fictício para permitir vistoriar as duas áreas de administração. No comparador, selecione **Estudante aprovado** para avaliar o menu comum, ou escolha entrada, cadastro, aprovação pendente, carregamento e aviso de conexão.

O arquivo independente incorpora as imagens e os estilos que utiliza. O navegador fica impedido de fazer conexões externas e as respostas de conta, catálogo e administração usam exemplos locais. Use dados fictícios caso experimente os formulários. Para gerar a mesma página a partir dos fontes, execute `python3 v2/visual-premium-preview/build.py /tmp/central-mateus-previa-revisao-2.html`.

### Capturas comparativas

Cada prancha mostra **antes à esquerda** e **depois à direita**, no mesmo tema, viewport e conjunto de dados. Painel e capítulo estão presentes nos quatro pares. As pranchas complementares mostram avaliação e desempenho.

- [Azul-petróleo no celular, 390 × 844](capturas/azul-mobile.webp)
- [Rosa e vinho no celular, 390 × 844](capturas/rosa-mobile.webp)
- [Azul-petróleo no desktop, 1.440 × 1.000](capturas/azul-desktop.webp)
- [Rosa e vinho no desktop, 1.440 × 1.000](capturas/rosa-desktop.webp)
- [Simulado personalizado e resultado em celular](capturas/avaliacoes-mobile.webp)
- [Simulado personalizado e Meu desempenho em desktop](capturas/avaliacoes-desktop.webp)

## Validação

A comprovação numérica e as limitações dos testes estão registradas em [VALIDACAO.md](VALIDACAO.md). A suíte original foi exercitada com o PostgreSQL isolado que o repositório usa em testes e com respostas simuladas no navegador. A prévia recebeu uma varredura adicional dos dois temas em celular, tablet, notebook e monitor grande, incluindo alternância das propostas e navegação por teclado.

## Arquivos e reversão

| Arquivos | Finalidade |
| --- | --- |
| `v2/index.html` | Bloco `visual-premium-refinement` em quatro seções, duas classes `admin-panel` e nomes acessíveis na marca e na agenda. |
| `v2/tests/content-integrity.test.cjs` e `v2/tests/legacy-route.test.cjs` | Adequação dos testes à seleção atual de tema, aos rótulos atuais de flashcards e às rotas de imagens e banner da base. |
| `v2/visual-premium-preview/build.py`, `demo-data.js` e `controls.html` | Geração da prévia autônoma, dados fictícios e controles de comparação. |
| `v2/visual-premium-preview/check.cjs` | Varredura de telas, fluxos, contraste, movimento e capturas em Chromium. |
| `v2/visual-premium-preview/RELATORIO.md`, `VALIDACAO.md`, `capturas/` e `central-mateus-previa.zip` | Relatório, evidências e página independente para baixar. |

Para reverter dentro da prévia, use **Antes** ou desative os grupos desejados. Para retirar os ajustes de um checkout, use `git revert f84901c af661c2 956cb38` na branch de avaliação. Esse conjunto retira a apresentação e os ajustes de nomes acessíveis, inclusive os controles atualizados da prévia. Para incorporar um subconjunto após aprovação, aplique as seções escolhidas do bloco CSS e mantenha as duas classes `admin-panel` se a proposta de acesso e feedback for aprovada. O material de avaliação e o ZIP podem permanecer na branch de revisão.

## Refinamentos futuros

1. **Leitura com conteúdo real longo.** Conferir capítulos densos, tabelas e nomes de módulos reais em 320 px, tablet na horizontal e desktop com zoom de 200%. Isso ajuda a decidir se convém um modo de foco para o leitor em uma missão futura.
2. **Validação em hardware móvel.** Medir tempo de carregamento, estabilidade, memória e consumo da fumaça em Android de entrada e Safari no iPhone. A simulação de CPU em Chromium fornece uma referência de laboratório.
3. **Estados vazios de revisão e administração.** Revisar individualmente as mensagens e os próximos passos de favoritos, histórico, erros e solicitações. Uma edição de conteúdo desses estados merece aprovação específica.
4. **Acessibilidade em tecnologias assistivas.** Conferir navegação por teclado e leitura de mensagens e mapas em NVDA e VoiceOver, incluindo avanço do foco em mudanças de tela e sequências longas de questões.
