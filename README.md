# Flux Template

Sistema completo para restaurante, pronto para virar o site de um cliente: cardápio digital, pedido por QR Code na mesa, delivery próprio, PDV de balcão, painel da equipe com fila de preparo, impressão de comandas e tickets, promoções em banner e relatório de faturamento.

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
- **Faturamento.** Selecione o canal e as datas inicial e final. As vendas usam a data do pedido; os recebimentos, a data do lançamento. **Todos os canais** mostra as saídas gerais e o saldo do caixa. A exportação CSV usa os filtros aplicados.
- **Gestão.** Edite produtos, fotos, preços, disponibilidade por canal, banners, mesas, taxa de entrega e dados da loja.

## Publicar

Para operar fora do computador local, hospede com Node.js 22.13 ou superior, HTTPS e armazenamento persistente. Configure:

- `FLUX_UNIT_PASSWORDS`: objeto JSON com a chave igual ao slug da unidade (padrão `restaurante`) e uma senha de 12 a 256 caracteres. Exemplo: `{"restaurante":"senha-longa-e-segura"}`.
- `FLUX_PUBLIC_URL`: a origem HTTPS que os clientes abrirão.
- `FLUX_HOST`, `FLUX_PORT` e `FLUX_DB`: interface, porta e caminho do SQLite, se precisar mudar os padrões.

Faça backup regular do banco. Antes de receber pedidos reais, confirme no painel a taxa de entrega, revise a disponibilidade dos itens e teste a impressora. Pix, cartão e dinheiro são registros de recebimento; não há cobrança online.

### Vercel com Turso

Importe este repositório na Vercel e conecte um banco Turso exclusivo do cliente. A integração fornece `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` (o servidor também aceita `FLUX_DATABASE_URL` e `FLUX_AUTH_TOKEN` para configuração manual). Configure `FLUX_UNIT_PASSWORDS` como variável sensível e `FLUX_PUBLIC_URL` com a origem de produção. Um banco novo recebe o cardápio inicial e as mesas automaticamente. Use um banco separado para prévias.
