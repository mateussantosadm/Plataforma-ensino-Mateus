# Prévia do caderno, do resultado e do modo prova

A branch parte do commit oficial `46f8afbf744f0f4b44b684f25388647e7029c069`. A demonstração usa conteúdo e contas fictícias. Os atalhos da barra inferior abrem o leitor, um resultado de exemplo e a preparação do simulado. **Tema** abre o seletor original da V2.

## Conforto nas áreas de leitura

Azul-petróleo e vinho continuam no entorno da aplicação. O capítulo, os cartões de quizzes e as faces dos flashcards recebem superfícies foscas em azul muito claro ou rosa muito claro, conforme o tema, com texto escuro. O mesmo contraste aparece onde há texto corrido nas questões, dicas e gabarito. O placar e a ação principal de revisão preservam a composição anterior.

- [Azul-claro e rosa-claro lado a lado](capturas/tons-suaves.webp)
- [Comparação no tema azul-petróleo](capturas/leitura-azul.webp)
- [Comparação no tema rosa e vinho](capturas/leitura-rosa.webp)

Na barra da demonstração, o seletor **Contraste** alterna entre **Suave** e **Mais contraste** sem sair da tela atual. A segunda opção mantém a cor clara de cada tema, escurece textos e botões e separa visualmente os cartões de quizzes e flashcards com uma linha lateral. O seletor e a segunda opção estão disponíveis na demonstração.

- [Comparar as duas opções no celular](capturas/contraste-celular.webp)
- [Comparar as duas opções no desktop](capturas/contraste-desktop.webp)

## Prévia e capturas

- [Leitor e resultado lado a lado](capturas/leitor-e-resultado.webp)
- [Leitor no desktop](capturas/leitor-desktop.webp) e [leitor no celular](capturas/leitor-celular.webp)
- [Resultado no celular](capturas/resultado-celular.webp) e [folha de respostas do modo prova](capturas/modo-prova-celular.webp)
- [HTML independente em ZIP](central-mateus-caderno-e-prova.zip). Extraia e abra `central-mateus-caderno-e-prova.html`.

## Alterações

- **Leitor**. A página de teoria ganha índice do capítulo, superfície de caderno, destaques para exemplos e fonte Literata nos títulos. Em telas largas, as anotações e dicas ficam na margem. No celular, as dicas aparecem junto ao texto e as anotações são acessíveis após o capítulo. A mesma nota e as mesmas marcações continuam disponíveis nas outras áreas porque usam os dados já gravados pela V2.
- **Resultado**. Pontuação, tempo, acertos e questões em branco ficam separados. O atalho da matéria com mais erros abre apenas as respostas incorretas daquela tentativa, com justificativa e acesso ao capítulo correspondente. O gabarito completo segue disponível no resultado.
- **Modo prova opcional**. Nos simulados gerais e personalizados, o aluno escolhe 15, 30, 45, 60 ou 90 minutos. A folha mostra itens respondidos, em branco e marcados para voltar. O prazo continua após recarga ou saída da tela. A entrega usa as respostas registradas até o prazo. O aluno também pode entregar antes com confirmação. Nas avaliações sem limite, a regra de conclusão integral continua vigente.
- **Escopo**. O trabalho de produto ficou em `v2/index.html`, na folha `v2/caderno-prova.css` e na fonte local com licença OFL. Os testes foram atualizados para os componentes vigentes e receberam uma verificação da demonstração. O ambiente de teste usa exemplos locais e o pacote de demonstração bloqueia conexões externas.

## Validação

Os **37 testes da V2** passaram. A prévia foi executada no Chromium em **190 verificações de layout** nos dois temas, de 320 a 1.920 px, sem transbordamento horizontal, exceções de JavaScript ou conexões externas. A verificação navegou entre capítulo, mapa mental e flashcards, salvou anotações, revisou apenas os erros da tentativa e voltou ao resultado. Também confirmou a entrega automática após sair e recarregar, um único registro de histórico para a tentativa testada, a entrega antecipada do personalizado e a regra original do simulado sem limite. Nas superfícies de leitura amostradas, o menor contraste na opção Suave foi **5,66:1 no azul** e **5,91:1 no rosa**. Na opção Mais contraste, o menor valor foi **8,55:1 no azul** e **9,14:1 no rosa**. As medições cobrem títulos e descrições das listas, texto e fonte de capítulo, comparações, dicas, as duas faces dos flashcards, enunciados e alternativas. Contas reais e outros navegadores ficaram fora dos testes.

Para gerar a demonstração, execute `python3 v2/caderno-modo-prova-preview/build.py /tmp/central-mateus-caderno-e-prova.html`. Sirva esse HTML em HTTP local e passe a URL a `node v2/caderno-modo-prova-preview/check.cjs`. O argumento seguinte pode apontar para uma pasta de capturas. A fonte local é um subconjunto de Literata para caracteres latinos, com licença incluída no HTML e no repositório.
