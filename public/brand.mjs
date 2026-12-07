// ============================================================================
// FLUX TEMPLATE — identidade do restaurante
// ----------------------------------------------------------------------------
// Este é o ÚNICO arquivo que define a identidade visual e os dados da loja.
// Para usar o template com um cliente novo, edite os valores abaixo, troque
// os arquivos em public/assets/ (logo.svg e hero.svg) e ajuste o cardápio
// inicial em menu.mjs. O painel (/admin) também permite editar nome,
// endereço, horários, taxa de entrega, produtos e banners depois, sem código.
//
// Se mudar o `slug`, atualize também o vercel.json (os redirecionamentos
// de /, /delivery e /admin usam o slug).
// ============================================================================

export const brand = {
  // Nome do restaurante, como aparece no topo, no loader e no ticket.
  name: 'Restaurante Exemplo',

  // Identificador curto, em minúsculas e sem acento. Vira o endereço:
  // seudominio.com/unidades/<slug>/cardapio
  slug: 'restaurante',

  // Frase curta exibida no topo do cardápio e no ticket.
  tagline: 'Comida boa, feita na hora',

  // Cidade/bairro exibidos no loader e no rodapé.
  city: 'Sua cidade',

  // Texto de apoio do hero (abaixo do nome).
  description: 'Pratos feitos na hora, com ingredientes frescos e aquele tempero da casa.',

  // Dados da unidade inicial (editáveis no painel depois).
  address: 'Rua Exemplo, 123 · Centro',
  hours: 'Todos os dias · 18h às 23h',

  // Contatos exibidos no rodapé. Deixe vazio ('') para não exibir.
  instagram: '', // ex.: 'https://www.instagram.com/seurestaurante/'
  whatsapp: '',  // ex.: 'https://wa.me/5581999999999'

  // Link de catálogo externo (iFood etc.). Deixe vazio para não exibir.
  // O painel também tem campo próprio para o link do iFood.
  externalMenu: '',

  // Imagens principais (troque os arquivos em public/assets/).
  logo: '/assets/logo.svg',
  hero: '/assets/hero.svg',
  heroAlt: 'Prato da casa',

  // Textos do selo giratório sobre a foto do hero.
  stampTop: 'Feito',
  stampBottom: 'na hora',

  // Frases da faixa animada (marquee) abaixo do hero.
  marquee: ['Feito na hora', 'Ingredientes frescos', 'Receitas da casa', 'Pedido na mesa'],

  // SEO e aparência do navegador.
  themeColor: '#141210',
  metaDescription: 'Cardápio digital, pedidos por QR Code na mesa e delivery.',

  // Pedido mínimo de delivery, em centavos (0 = sem mínimo).
  deliveryMinimum: 0,

  // Taxa de entrega inicial da unidade, em centavos (editável no painel).
  deliveryFee: 0,

  // Fuso horário usado nos relatórios de faturamento.
  timezone: 'America/Recife',

  // Quantidade de mesas criadas na primeira execução.
  initialTables: 6
};

if (typeof window !== 'undefined') window.FLUX_BRAND = brand;
