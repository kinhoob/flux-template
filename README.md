# Flux Template

Sistema completo para restaurante, pronto para virar o site de um cliente: cardápio digital, pedido por QR Code na mesa, delivery próprio, PDV de balcão, painel da equipe com fila de preparo, cozinha em kanban (KDS), mapa de mesas em tempo real, caixa por turno, estoque com ficha técnica e CMV, análise de vendas, impressão de comandas e tickets, promoções em banner e relatório de faturamento.

Feito a partir de um sistema real em produção, com a identidade genérica: tudo que muda de um restaurante para outro está em arquivos de configuração.

## Para usar com um cliente novo

1. **Identidade.** Edite [`public/brand.mjs`](public/brand.mjs): nome, slug, frase, cidade, endereço, horários, contatos, pedido mínimo, taxa de entrega e textos do hero.
2. **Imagens.** Troque `public/assets/logo.svg` e `public/assets/hero.svg` pelos arquivos do restaurante (podem ser `.png` ou `.jpg`; ajuste os caminhos em `brand.mjs`). As fotos dos produtos são enviadas pelo painel, sem código.
3. **Cores e fontes.** O tema é neutro (grafite, off-white e acento âmbar). Para mudar, ajuste as variáveis no topo de [`public/brand.css`](public/brand.css).
4. **Cardápio inicial.** Edite [`menu.mjs`](menu.mjs). Depois do primeiro acesso, produtos, preços e disponibilidade são editados pelo painel.
5. **Slug.** Se mudar o `slug` em `brand.mjs`, atualize também os redirecionamentos em [`vercel.json`](vercel.json).

## Rodar localmente

Instale as dependências com `npm ci` e execute `npm start` (Node.js 22.13 ou superior). Abra o [cardápio](http://127.0.0.1:3000/), o [delivery](http://127.0.0.1:3000/delivery) ou o [painel](http://127.0.0.1:3000/admin). A demonstração local dispensa senha, cria as mesas iniciais e usa o banco `data/flux.sqlite`.

- **Salão.** Em **Mesas**, gere, baixe ou imprima o QR de cada mesa. Pedidos feitos pelo QR chegam à fila com o número da mesa.
- **PDV.** Registre vendas de balcão, mesa e delivery. Você pode registrar o recebimento na hora ou mais tarde pelo próprio pedido.
- **Pedidos.** Acompanhe as filas **Pedidos das mesas**, **Delivery** e **Balcão**, imprima comandas pelo navegador e ative o alerta sonoro da equipe. No delivery, registre o despacho para atualizar o acompanhamento do cliente.
- **KDS.** A aba **Cozinha · KDS** mostra a produção em kanban (Recebidos, Em preparo, Prontos e, no delivery, Em rota), com filtro por canal, busca e cartões que mudam de cor conforme o tempo de espera passa da meta configurada.
- **Mesas.** O mapa do salão mostra cada mesa livre ou em atendimento e muda de cor quando a mesa fica muito tempo sem pedir (avisos configuráveis). Um pedido aberto pode ser movido de mesa pelo botão **Trocar mesa**, sem perder itens nem pagamentos.
- **Caixa.** Abra o caixa no início do turno com fundo e operador. Os recebimentos passam a contar para aquele caixa, com sangria, suprimento e fechamento com conferência do dinheiro esperado versus o contado. O histórico guarda os últimos fechamentos.
- **Estoque e CMV.** Cadastre ingredientes (custo por unidade, estoque e estoque mínimo) e monte a ficha técnica de cada prato. O sistema calcula o custo por prato, dá baixa automática no estoque a cada pedido entregue e alerta o que está abaixo do mínimo.
- **Análise.** A aba **Análise** compara o período (hoje, 7, 30 ou 90 dias, ou datas livres) com o período anterior: vendas, ticket médio, cancelamentos, CMV e margem, tempos de fila, preparo e entrega (média, mediana e P90), mapa de movimento por dia e hora, ranking de produtos e histórico de pedidos, tudo com exportação em CSV.
- **Faturamento.** Selecione o canal e as datas inicial e final. As vendas usam a data do pedido; os recebimentos, a data do lançamento. **Todos os canais** mostra as saídas gerais e o saldo do caixa. A exportação CSV usa os filtros aplicados.
- **Configurações do painel.** Em **Configurações**, ajuste a meta de tempo do KDS, os avisos de mesa parada e as colunas do kanban, sem tocar em código.
- **Gestão.** Edite produtos, fotos, preços, disponibilidade por canal, banners, mesas, taxa de entrega e dados da loja.
- **Rede (matriz).** O painel sem unidade selecionada (`/admin`, senha `FLUX_MANAGER_PASSWORD`) é o acesso do dono: abre o painel de qualquer unidade, cria unidades e mostra duas abas exclusivas. **Visão matriz** consolida faturamento, ticket médio, CMV, margem, despesas e cancelamentos de todas as unidades no período, com ranking por loja, situação do caixa de cada uma e gráfico diário da rede. **Catálogo central** edita nome, categoria, descrição e preço uma vez e replica para todas as unidades; ao salvar, a caixa "preço p/ todas" define se o preço é aplicado em toda a rede ou se os preços locais já ajustados são preservados. Produtos novos entram em todas as unidades automaticamente.
- **Papéis.** Cada unidade pode ter senhas com papéis diferentes: `gerente` (acesso completo à unidade) e `operador` (só opera: pedidos, KDS, mesas, PDV e recebimentos). A senha da matriz é sempre de dono e enxerga tudo.

## Publicar

Para operar fora do computador local, hospede com Node.js 22.13 ou superior, HTTPS e armazenamento persistente. Configure:

- `FLUX_UNIT_PASSWORDS`: objeto JSON com a chave igual ao slug da unidade (padrão `restaurante`). O valor pode ser uma senha de 12 a 256 caracteres (acesso de gerente) ou um objeto com senha e papel: `{"restaurante":{"senha":"senha-longa-e-segura","papel":"operador"},"filial":"outra-senha-longa"}`. Papéis: `gerente` (padrão) e `operador`.
- `FLUX_MANAGER_PASSWORD`: senha da matriz (dono), de 12 a 256 caracteres e distinta das senhas das unidades. Sem unidade selecionada em `/admin`, dá acesso à visão matriz, ao catálogo central e ao painel de qualquer unidade.
- `FLUX_PUBLIC_URL`: a origem HTTPS que os clientes abrirão.
- `FLUX_HOST`, `FLUX_PORT` e `FLUX_DB`: interface, porta e caminho do SQLite, se precisar mudar os padrões.
- `FLUX_FEATURES`: para clientes menores, liste as funções que ficam ativas, separadas por vírgula: `kds,mesas,caixa,financeiro,estoque,analise,promocoes,matriz,catalogo`. Vazio (padrão) ativa tudo. Funções fora da lista somem da navegação e as rotas correspondentes deixam de responder.

Faça backup regular do banco. Antes de receber pedidos reais, confirme no painel a taxa de entrega, revise a disponibilidade dos itens e teste a impressora. Pix, cartão e dinheiro são registros de recebimento; não há cobrança online.

### Postgres para volumes maiores

Para redes com muitas unidades, o servidor também roda em Postgres: instale o driver uma vez com `npm install pg` e aponte `FLUX_DATABASE_URL` para a conexão (`postgres://usuario:senha@host:5432/banco`). Um banco vazio recebe as tabelas, o cardápio inicial e as mesas automaticamente. SQLite e Turso continuam funcionando sem nenhuma dependência extra; a escolha é feita só pela variável de ambiente.

### Vercel com Turso

Importe este repositório na Vercel e conecte um banco Turso exclusivo do cliente. A integração fornece `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` (o servidor também aceita `FLUX_DATABASE_URL` e `FLUX_AUTH_TOKEN` para configuração manual). Configure `FLUX_UNIT_PASSWORDS` como variável sensível e `FLUX_PUBLIC_URL` com a origem de produção. Um banco novo recebe o cardápio inicial e as mesas automaticamente. Use um banco separado para prévias.
