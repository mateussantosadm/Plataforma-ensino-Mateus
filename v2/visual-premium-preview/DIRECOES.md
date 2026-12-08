# Capa editorial e Mesa de estudos

A demonstração coloca três layouts sobre os mesmos componentes, fotos e dados fictícios. Os botões **Original**, **Capa** e **Mesa** alternam a apresentação na tela em uso. Em **Opções**, é possível trocar entre os dois temas escuros e abrir os estados de entrada, cadastro, aprovação e carregamento.

| Direção | Painel | Leitura | Impacto e risco |
| --- | --- | --- | --- |
| **Capa editorial** | A foto ocupa um painel próprio à esquerda no desktop e acima da saudação no celular. Estudar abre o conjunto, seguido pelos quatro atalhos alinhados em um único bloco. | Títulos maiores e uma aba ativa com acabamento de papelaria. | Impacto alto na primeira tela e benefício médio para navegação. Risco baixo na prévia e médio para adoção até validar nomes longos e Safari. |
| **Mesa de estudos** | A fotografia ocupa uma capa vertical no desktop. O seletor e a lista de ações ficam ao lado. No celular, os atalhos viram linhas de largura inteira que preservam a ordem. | Página com margem de caderno e sinopse destacada. | Impacto alto no layout e benefício alto para percorrer as ações. Risco médio pela reorganização desktop e pelos recortes da fotografia. |

As duas direções reutilizam o seletor nativo, os menus, as rotas, o leitor, os flashcards e os fluxos de avaliação. A fumaça continua vinculada à fotografia original e respeita a preferência por movimento reduzido. As regras novas estão em `directions.css`, carregado pelo gerador da demonstração. O HTML da plataforma e os arquivos originais de imagem permanecem os da revisão anterior da branch.

## Capturas

Cada prancha contém Original, Capa e Mesa, nessa ordem, para o painel e o leitor.

| Tema | Celular | Desktop |
| --- | --- | --- |
| Azul-petróleo | [390 × 844](capturas/direcoes-azul-mobile.webp) | [1.440 × 1.000](capturas/direcoes-azul-desktop.webp) |
| Rosa e vinho | [390 × 844](capturas/direcoes-rosa-mobile.webp) | [1.440 × 1.000](capturas/direcoes-rosa-desktop.webp) |

A versão offline está no arquivo [central-mateus-previa.zip](central-mateus-previa.zip). Extraia e abra `central-mateus-direcoes.html`. O HTML incorpora as fotos e usa somente dados de demonstração. Para reconstruí-lo, execute `python3 v2/visual-premium-preview/build.py /tmp/central-mateus-direcoes.html`.

## Validação

- **614 verificações de layout** sem transbordamento horizontal de página, nos dois temas e nas duas direções, em 320, 390, 768, 1.024, 1.366 e 1.920 px.
- **37 de 37 testes da V2 passaram**. A demonstração também exercitou o comparador na mesma tela, a troca de temas, o teclado, o vapor, o leitor, os quiz e os fluxos de organização.
- **Zero exceções JavaScript e zero requisições externas** na varredura da demonstração.
- Na saudação amostrada em 320, 390, 768 e 1.440 px, as menores razões de contraste foram **11,24:1 e 9,71:1** em Capa e **8,20:1 e 5,69:1** em Mesa, na ordem azul e rosa.
- Com viewport de 390 px e CPU desacelerada 4× no Chromium, o primeiro conteúdo teve medianas de **192 ms** no Original, **184 ms** em Capa e **188 ms** em Mesa. O ensaio foi local, com sete carregamentos por direção e movimento reduzido. Hardware físico e outros navegadores ficaram fora da amostra.

O [relatório da revisão anterior](RELATORIO.md) mantém a auditoria por tela e as evidências das propostas anteriores. A direção **Original** permite retornar à aparência da base na demonstração. A seleção de Capa ou Mesa serve para avaliação visual antes de eventual adoção no aplicativo.
