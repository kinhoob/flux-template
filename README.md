# Flux Template

Sistema completo para restaurante, pronto para virar o site de um cliente: atendente de WhatsApp com IA, cardápio digital, pedido por QR Code na mesa, delivery próprio, PDV de balcão, painel da equipe com fila de preparo, cozinha em kanban (KDS), mapa de mesas em tempo real, caixa por turno, estoque com ficha técnica e CMV, compras com sugestão de reposição, contas a pagar e receber com DRE, entregadores com acerto de turno, reservas de mesa, comissão de garçom, clientes com cashback e cupons de desconto, Pix com QR Code no pedido, análise de vendas, impressão de comandas e tickets, promoções em banner e relatório de faturamento.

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
- **Financeiro.** A aba **Financeiro** junta contas a pagar e a receber (com vencimento, categoria, pagamento e reabertura), o DRE do período (receita, CMV, margem bruta, saídas, contas quitadas e resultado) e o fluxo de caixa dos próximos 30 dias, com o dinheiro esperado em gaveta e as contas vencidas.
- **Compras.** A aba **Compras** cadastra fornecedores e pedidos de compra por ingrediente. Ao receber a compra, o estoque entra automaticamente (com histórico em movimentações) e o custo do ingrediente é atualizado. A **sugestão de compra** lista o que está abaixo do estoque mínimo e quanto comprar para voltar ao dobro do mínimo.
- **Entregadores.** A aba **Entregas** cadastra motoboys, distribui as entregas em andamento com a taxa de cada uma e faz o **acerto do período**: entregas, taxas a pagar ao entregador, dinheiro em espécie a recolher dele e total entregue.
- **Clientes e fidelidade.** Todo pedido com telefone entra na base de clientes. A aba **Clientes** mostra pedidos, total gasto, ticket médio, último pedido e saldo de cashback, com filtros de aniversariantes do mês, clientes sumidos (30+ dias) e clientes com saldo, além de um **ranking** dos dez melhores clientes (pedidos, total, ticket médio e pedidos por mês). O **cashback** é configurável em percentual (0% desliga): a cada pedido entregue o cliente acumula e pode usar como desconto no próximo pedido; cancelamentos devolvem o saldo usado. Os **níveis de fidelidade** bronze, prata e ouro são definidos pelo total gasto (faixas configuráveis) e multiplicam o cashback: prata acumula 1,5× e ouro 2×. Cada cliente tem **notas internas** (preferências, observações da equipe) e um botão **WhatsApp** que abre a conversa no aparelho da equipe com uma mensagem pronta configurável (variáveis `{nome}` e `{cashback}`); o envio é sempre manual, nunca automático.
- **Cupons.** Na aba **Promoções**, crie cupons de desconto em percentual ou valor fixo, com pedido mínimo, validade e **público** opcionais: todos, aniversariantes do mês, clientes sumidos (30+ dias) ou níveis prata e ouro. O cliente digita o código no checkout, o servidor valida o público pelo telefone e o desconto aparece no acompanhamento do pedido.
- **Reservas.** A aba **Reservas** agenda mesas por dia e horário, com nome, telefone, número de pessoas e mesa opcional, e acompanha o fluxo confirmada, sentou, no-show e cancelada.
- **Equipe e comissões.** A aba **Equipe** cadastra garçons com comissão percentual. O PDV e o lançamento de mesa permitem escolher o garçom, e o relatório do período mostra pedidos, vendas e comissão a pagar de cada um.
- **Avaliação pós-pedido.** Quando o pedido é entregue, a página de acompanhamento abre uma avaliação de 1 a 5 estrelas com comentário opcional (uma por pedido). A aba **Clientes** mostra a média geral e as últimas avaliações, e o pedido avaliado ganha um selo de estrelas na fila da equipe.
- **Atendente de WhatsApp com IA.** O restaurante atende os clientes no WhatsApp oficial (Meta Cloud API): a IA responde com mensagens curtas e humanizadas (personalidade e regras da casa configuráveis em **Configurações**), monta pedidos reais com cupom e cashback, informa o status do pedido, agenda reservas e envia o Pix copia e cola na hora. Cada mensagem do cliente é agrupada por alguns segundos antes da resposta, como uma pessoa digitando. Na aba **Atendimento**, a equipe acompanha todas as conversas ao vivo, assume qualquer uma (a IA pausa por um período configurável, padrão 12h) e devolve para a IA quando terminar. Pedidos criados pela IA chegam à fila com o selo **via WhatsApp**, e a conversa fica ligada ao cadastro do cliente no CRM. Cada unidade conecta o próprio número (ID do número no cadastro da unidade); as credenciais e o modelo de IA ficam em **Configurações**. Para testar sem WhatsApp, o botão **Simular conversa** na aba **Atendimento** abre um chat dentro do painel em que o gerente conversa com a IA como se fosse o cliente: usa o mesmo pipeline (personalidade, ações e cardápio), nada sai pelo WhatsApp, e os pedidos da simulação chegam à fila com os selos **simulação** e **demo**.
- **Pix no pedido.** Com a chave Pix da unidade preenchida em **Configurações**, o pedido de delivery com pagamento em Pix mostra ao cliente o QR Code e o código copia e cola com o valor exato, direto na tela de acompanhamento.
- **Gestão.** Edite produtos, fotos, preços, disponibilidade por canal, banners, mesas, taxa de entrega, chave Pix e dados da loja.
- **Dados de demonstração.** Em **Configurações → Dados de demonstração**, o botão **Gerar dados de demonstração** preenche o painel com clientes, pedidos em várias etapas (recebido, em preparo, pronto, em rota, entregues nos últimos dias com avaliações), reservas e despesas fictícios, com nomes e telefones de mentira. Serve para apresentar o sistema ou explorar o painel sem lançar nada na mão. Os pedidos de demonstração levam o selo **demo** na fila, e **Remover dados de demonstração** apaga tudo de uma vez, sem tocar nos dados reais.
- **Rede (matriz).** O painel sem unidade selecionada (`/admin`, senha `FLUX_MANAGER_PASSWORD`) é o acesso do dono: abre o painel de qualquer unidade, cria unidades e mostra duas abas exclusivas. **Visão matriz** consolida faturamento, ticket médio, CMV, margem, despesas e cancelamentos de todas as unidades no período, com ranking por loja, situação do caixa de cada uma e gráfico diário da rede. **Catálogo central** edita nome, categoria, descrição e preço uma vez e replica para todas as unidades; ao salvar, a caixa "preço p/ todas" define se o preço é aplicado em toda a rede ou se os preços locais já ajustados são preservados. Produtos novos entram em todas as unidades automaticamente.
- **Papéis.** Cada unidade pode ter senhas com papéis diferentes: `gerente` (acesso completo à unidade) e `operador` (só opera: pedidos, KDS, mesas, PDV e recebimentos). A senha da matriz é sempre de dono e enxerga tudo.

## Publicar

Para operar fora do computador local, hospede com Node.js 22.13 ou superior, HTTPS e armazenamento persistente. Configure:

- `FLUX_UNIT_PASSWORDS`: objeto JSON com a chave igual ao slug da unidade (padrão `restaurante`). O valor pode ser uma senha de 12 a 256 caracteres (acesso de gerente) ou um objeto com senha e papel: `{"restaurante":{"senha":"senha-longa-e-segura","papel":"operador"},"filial":"outra-senha-longa"}`. Papéis: `gerente` (padrão) e `operador`.
- `FLUX_MANAGER_PASSWORD`: senha da matriz (dono), de 12 a 256 caracteres e distinta das senhas das unidades. Sem unidade selecionada em `/admin`, dá acesso à visão matriz, ao catálogo central e ao painel de qualquer unidade.
- `FLUX_PUBLIC_URL`: a origem HTTPS que os clientes abrirão.
- `FLUX_HOST`, `FLUX_PORT` e `FLUX_DB`: interface, porta e caminho do SQLite, se precisar mudar os padrões.
- `FLUX_FEATURES`: para clientes menores, liste as funções que ficam ativas, separadas por vírgula: `kds,mesas,caixa,financeiro,estoque,analise,promocoes,matriz,catalogo,compras,motoboys,crm,reservas,equipe,atendimento`. Vazio (padrão) ativa tudo. Funções fora da lista somem da navegação e as rotas correspondentes deixam de responder.
- `FLUX_GEMINI_API_KEY`: chave do Google AI Studio (plano gratuito) usada pelo atendente de WhatsApp. Sem ela e sem chave salva no painel, o atendente registra as conversas mas não responde.
- `FLUX_TIMEZONE`: fuso horário que o atendente usa para saber o dia e a hora atuais (padrão `America/Recife`). Ajuste se o restaurante fica em outro fuso.

### Atendente de WhatsApp (Meta Cloud API)

Para ativar o atendente em produção:

1. Crie um app em [developers.facebook.com](https://developers.facebook.com) e adicione o produto **WhatsApp**. A Meta fornece um número de teste gratuito para desenvolver antes de conectar o número real do restaurante.
2. Defina `FLUX_GEMINI_API_KEY` com uma chave gratuita do [Google AI Studio](https://aistudio.google.com) — é a IA padrão do atendente (modelo `gemini-3.5-flash`). Em **Configurações → Atendente de WhatsApp**, preencha o token de acesso da Meta, um token de verificação que você inventa e o segredo do app. Os campos de IA (URL compatível com OpenAI, chave e modelo) ficam em branco para usar o Gemini; preencha-os só se quiser outro provedor.
3. No painel da Meta, configure o webhook com a URL `https://seu-dominio/api/wa/webhook` e o token de verificação escolhido, assinando o campo `messages`.
4. No cadastro de cada unidade, preencha o **ID do número no WhatsApp** (visível no painel da Meta) para ligar cada número à sua loja.

As mensagens têm verificação de assinatura (quando o segredo do app está preenchido) e deduplicação por ID. A Meta cobra por conversa conforme a categoria; o número de teste é gratuito e limitado a destinatários cadastrados.

Faça backup regular do banco. Antes de receber pedidos reais, confirme no painel a taxa de entrega, revise a disponibilidade dos itens e teste a impressora. Cartão e dinheiro são registros de recebimento; com a chave Pix configurada, o cliente paga pelo QR Code ou copia e cola gerado no próprio pedido (a confirmação do recebimento continua manual).

### Postgres para volumes maiores

Para redes com muitas unidades, o servidor também roda em Postgres: instale o driver uma vez com `npm install pg` e aponte `FLUX_DATABASE_URL` para a conexão (`postgres://usuario:senha@host:5432/banco`). Um banco vazio recebe as tabelas, o cardápio inicial e as mesas automaticamente. SQLite e Turso continuam funcionando sem nenhuma dependência extra; a escolha é feita só pela variável de ambiente.

### Vercel com Turso

Importe este repositório na Vercel e conecte um banco Turso exclusivo do cliente. Ao conectar, use o prefixo `TURSO_DATABASE` para as variáveis: a integração cria `TURSO_DATABASE_URL` e `TURSO_DATABASE_TURSO_AUTH_TOKEN`, que o servidor lê automaticamente (ele também aceita `TURSO_AUTH_TOKEN`, `TURSO_DATABASE_AUTH_TOKEN` e o par manual `FLUX_DATABASE_URL`/`FLUX_AUTH_TOKEN`). Configure `FLUX_UNIT_PASSWORDS` como variável sensível e `FLUX_PUBLIC_URL` com a origem de produção. Um banco novo recebe o cardápio inicial e as mesas automaticamente. Use um banco separado para prévias.
