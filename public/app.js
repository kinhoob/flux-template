import { createOperations, paymentNames } from './ops.js';
import { createPanels } from './panels.js';
import { brand } from './brand.mjs';

const main = document.querySelector('main');
const porto = false;
const flux = true;
const brandName = brand.name;
const modal = document.querySelector('dialog');
const params = new URLSearchParams(location.search);
const tableToken = params.get('mesa');
const [,section,slug,subpage] = location.pathname.replace(/\/$/,'').split('/');
const staff = section==='admin' || subpage==='admin' || params.has('painel');
const roster = section==='unidades' && !slug;
const statuses = {received:'Recebido',preparing:'Em preparo',ready:'Pronto',
  ...(flux?{dispatch:'Saiu para entrega'}:{}),delivered:'Entregue'};
const channels = {waiter:'Garçom',table:'QR da mesa',delivery:'Delivery'};
if (flux) { statuses.cancelled = 'Cancelado'; channels.counter = 'Balcão'; }
const state = {unit:Number(params.get('unit')) || 0,mode:subpage==='delivery' || params.get('modo')==='delivery' ? 'delivery' : 'salon',category:'',cart:new Map(),tab:'Pedidos'};
const unitPath = (unit,page='') => '/unidades/'+unit.slug+(page?'/'+page:'');
const staffPath = (action='') => 'staff'+(action?'/'+action:'')+'?'+(slug?'slug='+encodeURIComponent(slug):'');
const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const brl = cents => money.format(cents/100);
const orderDate = new Intl.DateTimeFormat('pt-BR',{timeZone:brand.timezone,dateStyle:'short',timeStyle:'short'});
const dateLabel = value => orderDate.format(new Date(value.replace(' ','T')+'Z'));
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr = escape;
const button = (label,action,extra = '',style = '') => '<button type="button" class="button '+style+'" data-action="'+action+'" '+extra+'>'+escape(label)+'</button>';
const opt = (value,label,selected) => '<option value="'+attr(value)+'" '+(value === selected ? 'selected' : '')+'>'+escape(label)+'</option>';
const checkbox = (name,label,on) => '<label><input type="checkbox" name="'+name+'" '+(on ? 'checked' : '')+'> '+escape(label)+'</label>';
const field = (label,name,value='',other='') => '<label>'+label+'<input name="'+name+'" value="'+attr(value)+'" '+other+'></label>';
const itemPhoto = (item,style='item-photo') => item.image ? '<img class="'+style+'" src="'+attr(item.image)+'" alt="" loading="lazy">' : '';
const lines = (items) => items.map(item => '<div class="line"><span class="item-line">'+itemPhoto(item)+
  '<span>'+item.quantity+' × '+escape(item.name)+'</span></span><strong>'+brl(item.quantity*item.price)+'</strong></div>').join('');
const nextStatus = status => ({received:'preparing',preparing:'ready',ready:'delivered'})[status];
const terminal = status => status==='delivered' || status==='cancelled';
const operations = flux ? createOperations({escape,brl,button,opt,field,dateLabel,channels}) : null;
const panels = flux ? createPanels({escape,attr,brl,button,opt,field,dateLabel,channels,statuses,api,staffPath,notice}) : null;
function staffView() {
  document.querySelector('#staff-content').innerHTML = staffPage();
  const pos = document.querySelector('[data-form="pos"]');
  if (pos) operations.refreshPos(pos,data);
  const cashPanel = document.querySelector('#cash-panel');
  if (cashPanel) panels.refreshCash(cashPanel).catch(error=>{ cashPanel.innerHTML='<p class="error">'+escape(error.message)+'</p>'; });
  const inventoryPanel = document.querySelector('#inventory-panel');
  if (inventoryPanel) panels.refreshInventory(inventoryPanel,data).catch(error=>{ inventoryPanel.innerHTML='<p class="error">'+escape(error.message)+'</p>'; });
  const analyticsPanel = document.querySelector('#analytics-panel');
  if (analyticsPanel) panels.refreshAnalytics(analyticsPanel).catch(error=>{ analyticsPanel.innerHTML='<p class="error">'+escape(error.message)+'</p>'; });
  const matrixPanel = document.querySelector('#matrix-panel');
  if (matrixPanel) panels.refreshMatrix(matrixPanel).catch(error=>{ matrixPanel.innerHTML='<p class="error">'+escape(error.message)+'</p>'; });
  const catalogPanel = document.querySelector('#catalog-panel');
  if (catalogPanel) panels.refreshCatalog(catalogPanel).catch(error=>{ catalogPanel.innerHTML='<p class="error">'+escape(error.message)+'</p>'; });
  for (const [id,refresh] of [['finance-panel','refreshFinance'],['purchasing-panel','refreshPurchasing'],['deliveries-panel','refreshDeliveries'],
    ['customers-panel','refreshCustomers'],['reservations-panel','refreshReservations'],['team-panel','refreshTeam'],['atendimento-panel','refreshAtendimento']]) {
    const panel = document.querySelector('#'+id);
    if (panel) panels[refresh](panel).catch(error=>{ panel.innerHTML='<p class="error">'+escape(error.message)+'</p>'; });
  }
}
const heading = (tag,title) => '<div><div class="eyebrow">'+escape(tag)+'</div><h2>'+escape(title)+'</h2></div>';
const tracking = {orders:[],selected:null,controller:null};
const trackingStorage = () => 'flux-tracking:'+(tableToken || data.unit.slug+':'+state.mode);
let audioContext, soundEnabled = false, seenUnit, newestOrder = 0;
function playOrderAlert() {
  if (audioContext?.state!=='running') return;
  const now = audioContext.currentTime;
  [660,880,1046].forEach((frequency,index)=>{
    const start = now+index*.13;
    const tone = audioContext.createOscillator();
    const volume = audioContext.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(.001,start);
    volume.gain.exponentialRampToValueAtTime(.15,start+.025);
    volume.gain.exponentialRampToValueAtTime(.001,start+.18);
    tone.connect(volume).connect(audioContext.destination);
    tone.start(start);
    tone.stop(start+.19);
  });
}
function checkNewOrders() {
  const id = data.unit?.id;
  const latest = data.orders?.[0]?.id || 0;
  if (seenUnit===id && latest>newestOrder) {
    if (soundEnabled) playOrderAlert();
    if (porto) notice('Novo pedido #'+latest+' · '+(data.orders[0].table_label ? 'Mesa '+data.orders[0].table_label : channels[data.orders[0].channel]));
  }
  newestOrder = seenUnit===id ? Math.max(newestOrder,latest) : latest;
  seenUnit = id;
}
function animateCart() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelector('#top-count').animate(
    [{transform:'scale(.85)'},{transform:'scale(1.42)',offset:.45},{transform:'scale(1)'}],{duration:420,easing:'ease-out'});
  document.querySelector('#cart-summary')?.animate(
    [{translate:'0 12px',opacity:.55},{translate:'0 -6px',opacity:1,offset:.6},{translate:'0 0',opacity:1}],{duration:400,easing:'ease-out'});
}
let data, notifyTimer;
function notice(text) {
  const el = document.querySelector('#notice');
  el.textContent = text;
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => { el.textContent = ''; },3500);
}
async function api(path,input) {
  const res = await fetch('/api/'+path, input === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const result = await res.json();
  if (!res.ok) throw Object.assign(new Error(result.error),{status:res.status});
  return result;
}
function show(html) {
  modal.setAttribute('aria-labelledby','modal-title');
  modal.innerHTML = '<div class="row bar"><h3 id="modal-title">'+escape(html.title)+'</h3>'+button('Fechar','close','','outline mini')+'</div>'+html.content;
  if (!modal.open) modal.showModal();
}
function updateCount() {
  const count = [...state.cart.values()].reduce((a,b)=>a+b,0);
  document.querySelector('#top-count').textContent = count;
  const summary = document.querySelector('#cart-summary');
  if (!summary) return;
  summary.hidden = !count;
  const subtotal = data.products.reduce((total,product)=>total+product.price*(state.cart.get(product.id)||0),0);
  summary.querySelector('strong').textContent = count+' '+(count===1?'item':'itens')+' · '+brl(subtotal);
}
function unitCards(units,admin=false) {
  return '<div class="grid unit-grid'+(admin?'':' public-units')+'">'+units.map(u=>'<article class="unit-card"><h3>'+escape(u.name)+'</h3>'+
    '<div class="unit-actions">'+(admin?'<a class="button outline mini" href="'+unitPath(u,'admin')+'">Abrir painel</a>':
      (u.salon?'<a class="button outline mini" aria-label="Cardápio de '+attr(u.name)+'" href="'+unitPath(u,'cardapio')+'">Cardápio</a>':'')+
      (u.delivery?'<a class="button mini" aria-label="Delivery de '+attr(u.name)+'" href="'+unitPath(u,'delivery')+'">Delivery</a>':''))+'</div>'+
    '<div class="unit-details">'+(u.address?'<p>'+escape(u.address)+'</p>':'')+(u.hours?'<p class="subtle">'+escape(u.hours)+'</p>':'')+'</div></article>').join('')+'</div>';
}
async function loadMenu() {
  const q = new URLSearchParams({mode:state.mode});
  if (state.unit) q.set('unit',state.unit);
  if (slug) q.set('slug',slug);
  if (tableToken) q.set('mesa',tableToken);
  data = await api('menu?'+q);
  state.unit = data.unit?.id || 0;
}
function landing(units) {
  main.innerHTML = '<div class="cream locations-page"><section class="section"><div class="section-head"><h2>'+escape(brand.name)+'</h2><p>'+escape(brand.tagline)+'</p></div>'+
    unitCards(units)+'</section></div>';
}
const bannerLink = (unit,banner) => '/api/banner?slug='+encodeURIComponent(unit.slug)+'&id='+banner.id;
function promotionCarousel() {
  const banners = data.banners || [];
  if (!banners.length) return '';
  state.activeBanner = 0;
  return '<section class="section promo-wrap" aria-label="Promoções da unidade"><div class="promo-carousel">'+
    '<img id="promo-slide" class="promo-banner" src="'+bannerLink(data.unit,banners[0])+'" alt="'+attr(banners[0].alt)+'">'+
    (banners.length>1?'<div class="promo-controls">'+
      button('Anterior','promo-prev','aria-label="Promoção anterior"','outline mini')+
      '<span id="promo-position" role="status">1 de '+banners.length+'</span>'+
      button('Próxima','promo-next','aria-label="Próxima promoção"','outline mini')+'</div>':'')+
    '</div></section>';
}
function advancePromotion(direction) {
  const total = data.banners.length;
  state.activeBanner = (state.activeBanner+direction+total)%total;
  const banner = data.banners[state.activeBanner];
  const image = document.querySelector('#promo-slide');
  image.src = bannerLink(data.unit,banner);
  image.alt = banner.alt;
  document.querySelector('#promo-position').textContent = (state.activeBanner+1)+' de '+total;
}
function kMarquee(phrases) {
  return phrases.concat(phrases).map(p=>'<span>'+p+'</span>').join('');
}
function storefront() {
  const u = data.unit;
  const delivery = state.mode==='delivery' && !tableToken;
  const canOrder = tableToken ? Boolean(u.salon) : delivery && u.delivery;
  const title = delivery?'Delivery':'Cardápio';
  document.title = title+' | '+brandName;
  main.innerHTML = '<div class="storefront"><section class="store-hero"><div class="store-hero-inner"><div class="store-intro">'+
    (porto||flux?'':'<a class="back-units" href="/unidades">Todas as unidades</a>')+'<div class="eyebrow">'+escape(tableToken?'Cardápio · Mesa '+data.table.label:delivery?'Delivery próprio':brand.tagline+(brand.city?' · '+brand.city:''))+'</div>'+
    '<h1>'+escape(brand.name)+' <em>'+escape(brand.tagline)+'</em></h1><p class="flux-lead">'+escape(brand.description)+'</p>'+'<div class="store-facts">'+
    [!tableToken && u.salon ? u.address : '',u.hours,delivery && u.delivery ? 'Entrega '+(u.fee ? brl(u.fee) : 'grátis') : '']
      .filter(Boolean).map(value=>'<span>'+escape(value)+'</span>').join('')+'</div>'+
    '<div class="flux-hero-actions"><a class="button" href="#cardapio">'+(canOrder?'Montar pedido':'Ver cardápio')+'</a>'+
      (!delivery && !tableToken && u.delivery?'<a class="button outline" href="/delivery">Pedir delivery</a>':'')+'</div>'+
      (delivery && brand.deliveryMinimum?'<p class="subtle">Pedido mínimo de '+brl(brand.deliveryMinimum)+' em produtos.</p>':!tableToken?'<p class="subtle">No salão, escaneie o QR Code da sua mesa para pedir.</p>':'')+
    '</div>'+'<figure class="store-photo"><img src="'+attr(brand.hero)+'" alt="'+attr(brand.heroAlt)+'" width="400" height="400" fetchpriority="high"><span class="k-stamp" aria-hidden="true"><svg class="k-stamp-ring" viewBox="0 0 140 140"><defs><path id="k-ring" d="M70,70 m-56,0 a56,56 0 1,1 112,0 a56,56 0 1,1 -112,0"/></defs><text><textPath href="#k-ring">'+escape((brand.name+' · '+brand.tagline+(brand.city?' · '+brand.city:'')).toUpperCase()+' · ')+'</textPath></text></svg><span class="k-stamp-disc">'+escape(brand.stampTop)+'<small>'+escape(brand.stampBottom)+'</small></span></span></figure></div></section>'+
    (brand.marquee.length?'<div class="k-mq a" aria-hidden="true"><div class="k-mq-row">'+kMarquee(brand.marquee.map(escape))+'</div></div>'+
      '<div class="k-mq b" aria-hidden="true"><div class="k-mq-row">'+kMarquee([brand.name,brand.tagline].filter(Boolean).flatMap(v=>[v,v]).map(escape))+'</div></div>':'')+
    '<section class="section track-area" id="order-tracker" aria-labelledby="tracking-title" hidden></section>'+
    promotionCarousel()+
    '<section class="section catalog" id="cardapio"></section>'+
    (canOrder?'<button id="cart-summary" class="button cart-summary" data-action="open-cart" hidden><span>Ver pedido</span><strong></strong></button>':'')+'</div>';
  document.querySelector('#top-order').hidden = !canOrder;
  document.querySelector('.top-visit').hidden = !document.querySelector('#top-order').hidden;
  renderMenu();
}

function productAddButton(item) {
  if (item.unavailable) return '<span class="tag-esgotado">Esgotado</span>';
  if (!tableToken && state.mode!=='delivery') return '';
  return button(state.cart.has(item.id)?'Adicionar mais':'Adicionar','add',
    'data-id="'+item.id+'" aria-label="Adicionar '+attr(item.name)+'"','mini product-add');
}
function productCard(item) {
  const image = item.image?'<img loading="lazy" decoding="async" class="product-img" alt="" src="'+attr(item.image)+'">':'';
  const photo = flux && image?'<button type="button" class="flux-photo-button" data-action="product-photo" data-id="'+item.id+
    '" aria-label="Ampliar foto de '+attr(item.name)+'">'+image+'</button>':image;
  return '<article class="card menu-product'+(item.unavailable?' menu-product-paused':'')+'">'+
    photo+
    '<div class="card-body"><h3>'+escape(item.name)+'</h3>'+(item.description?'<p>'+escape(item.description)+'</p>':'')+
    '<div class="row"><span class="price">'+brl(item.price)+'</span>'+productAddButton(item)+'</div></div></article>';
}
function openProductPhoto(item) {
  show({title:item.name,content:
    '<figure class="flux-photo-view"><img alt="'+attr(item.name)+'" src="'+attr(item.image)+'">'+
    '<figcaption hidden>Foto indisponível no momento.</figcaption></figure>'+
    (item.description?'<p class="flux-photo-description">'+escape(item.description)+'</p>':'')+
    '<div class="row bar flux-photo-details"><strong class="price">'+brl(item.price)+'</strong>'+productAddButton(item)+'</div>'});
}
function renderMenu() {
  const categories = [...new Set(data.products.map(item=>item.category))];
  if (!categories.includes(state.category)) state.category = '';
  const visibleCategories = state.category ? [state.category] : categories;
  document.querySelector('#cardapio').innerHTML =
    '<div class="section-head"><h2>'+ (flux && state.mode==='delivery' ? 'Escolha seu pedido' : 'Cardápio')+'</h2></div>'+
    (flux && categories.length?'<label class="flux-search">Buscar no cardápio<input id="menu-search" type="search" placeholder="Nome ou ingrediente" value="'+attr(state.search)+'"></label>':'')+
    (data.demo?'<p class="demo">Itens e preços de demonstração.</p>':'')+
    (categories.length?'<div class="category-filter" role="group" aria-label="Categorias">'+
      ['',...categories].map(cat=>button(cat||'Todos','category','data-cat="'+attr(cat)+'" aria-pressed="'+(cat===state.category)+'"','outline mini')).join('')+
      '</div>':'')+
    (!visibleCategories.length ? '<p>'+ (!data.unit[state.mode] ? (state.mode==='delivery'?'Delivery indisponível nesta unidade.':'Esta unidade atende somente por delivery.') : 'O cardápio está em atualização.')+'</p>' :
      visibleCategories.map(cat=>'<section class="menu-group"><h3>'+escape(cat)+'</h3><div class="grid product-grid">'+
        data.products.filter(item=>item.category===cat).map(productCard).join('')+'</div></section>').join(''))+
    (flux && categories.length?'<p id="menu-empty" hidden>Nenhum produto encontrado.</p>':'');
  if (flux && categories.length) filterMenuBySearch(state.search || '');
}
function filterMenuBySearch(search) {
  const normalized = value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
  const query = normalized(search);
  let matches = 0;
  for (const group of document.querySelectorAll('#cardapio .menu-group')) {
    let visible = 0;
    for (const card of group.querySelectorAll('.menu-product')) {
      card.hidden = !normalized(card.querySelector('.card-body').textContent).includes(query);
      if (!card.hidden) visible++;
    }
    group.hidden = !visible;
    matches += visible;
  }
  document.querySelector('#menu-empty').hidden = matches>0;
}
function choiceField() { return ''; }
function cart() {
  if (!state.cart.size && tracking.selected) {
    document.querySelector('#order-tracker').scrollIntoView();
    return;
  }
  if (!state.cart.size) return show({title:'Meu pedido',content:'<p>Seu carrinho está vazio.</p>'});
  const delivery = !tableToken && state.mode==='delivery';
  const products = data.products.filter(p=>state.cart.has(p.id));
  const fee = delivery ? data.unit.fee : 0;
  const total = products.reduce((sum,p)=>sum+p.price*state.cart.get(p.id),fee);
  show({title:'Meu pedido',content:'<form class="stack" data-form="checkout"><p class="subtle">'+escape(data.unit.name)+(tableToken?' · Mesa '+escape(data.table.label):' · Delivery')+'</p>'+
    '<div>'+products.map(p=>'<div class="line"><div class="item-line">'+itemPhoto(p)+'<div><strong>'+escape(p.name)+'</strong><br>'+brl(p.price*state.cart.get(p.id))+'</div></div><div class="row">'+
      button('−','minus','data-id="'+p.id+'" aria-label="Remover uma unidade de '+attr(p.name)+'"','outline icon')+state.cart.get(p.id)+
      button('+','plus','data-id="'+p.id+'" aria-label="Adicionar uma unidade de '+attr(p.name)+'"','outline icon')+'</div></div>'+choiceField(p,true)).join('')+'</div>'+
    field('Seu nome','customer','','required maxlength="80"')+
    field('Telefone com DDD','phone','','required type="tel" autocomplete="tel" maxlength="35"')+
    (delivery?field('Endereço completo com bairro','address','','required maxlength="300"'):'')+
    (flux && delivery?'<label>Forma de pagamento na entrega<select name="paymentPreference" required>'+
      operations.paymentOptions('Selecione')+'</select></label>':'')+
    (flux?field('Cupom de desconto (opcional)','coupon','','maxlength="40" style="text-transform:uppercase"'):'')+
    (flux && delivery?field('Cashback para usar (R$) · opcional','redeem','','type="number" min="0" step="0.01" inputmode="decimal"'):'')+
    '<label>Observações<textarea name="notes" rows="2" maxlength="500"></textarea></label>'+
    (delivery?'<div class="row bar"><span>Taxa de entrega</span>'+brl(fee)+'</div>':'')+
    (delivery && brand.deliveryMinimum && total-fee<brand.deliveryMinimum?'<p class="subtle">Adicione '+brl(brand.deliveryMinimum-total+fee)+' em produtos para atingir o pedido mínimo.</p>':'')+
    '<div class="row bar"><strong>Total</strong><strong class="price">'+brl(total)+'</strong></div><button class="button">Enviar pedido</button><p class="error" role="alert"></p></form>'});
}
function ratingBlock(order) {
  if (order.status!=='delivered') return '';
  if (order.rating) return '<div class="rating-box"><p class="subtle">Sua avaliação</p><p class="stars" aria-label="'+order.rating+' de 5 estrelas">'+'★'.repeat(order.rating)+'☆'.repeat(5-order.rating)+'</p>'+(order.ratingComment?'<p>'+escape(order.ratingComment)+'</p>':'')+'</div>';
  if (!order.canRate) return '';
  const picked = tracking.rating||0;
  return '<div class="rating-box"><p class="subtle">Como foi o seu pedido?</p><div class="stars-picker" role="group" aria-label="Nota de 1 a 5 estrelas">'+
    [1,2,3,4,5].map(n=>'<button type="button" class="star'+(n<=picked?' on':'')+'" data-action="rate-pick" data-stars="'+n+'" aria-pressed="'+(n<=picked)+'" aria-label="'+n+' estrela'+(n>1?'s':'')+'">★</button>').join('')+'</div>'+
    '<label>Comentário (opcional)<textarea id="rating-comment" maxlength="300" rows="2">'+escape(tracking.ratingComment||'')+'</textarea></label>'+
    '<button type="button" class="button mini" data-action="rate-send">Enviar avaliação</button><p class="error" role="alert"></p></div>';
}
function renderTracking(order, message='') {
  const box = document.querySelector('#order-tracker');
  box.hidden = false;
  if (order) tracking.latest = order;
  const focusPicker = document.activeElement?.id==='tracking-select';
  const focusDetails = document.activeElement?.matches('#order-tracker summary');
  const showDetails = box.querySelector('details')?.open;
  const picker = tracking.orders.length>1 ? '<label>Pedido<select id="tracking-select">'+
    tracking.orders.map(item=>opt(item.id,'Pedido #'+item.id,tracking.selected.id)).join('')+'</select></label>' : '';
  const header = '<div class="track-header"><div><div class="eyebrow">Pedido #'+tracking.selected.id+'</div><h2 id="tracking-title">Seu pedido</h2></div>'+picker+'</div>';
  if (!order) {
    box.innerHTML = '<article class="tracking-card">'+header+'<p role="status">'+escape(message)+'</p></article>';
    if (focusPicker) box.querySelector('#tracking-select')?.focus();
    return;
  }
  const statusList = Object.entries(statuses).filter(([id])=>
    (id!=='dispatch' || order.channel==='delivery') && (id!=='cancelled' || order.status==='cancelled')
  ).map(([id,label])=>{
    const event = order.events.find(e=>e.status===id);
    return '<li class="'+(event?'done':'')+'" '+(id===order.status?'aria-current="step"':'')+'>'+label+
      (event?'<small>'+dateLabel(event.time)+'</small>':'')+'</li>';
  }).join('');
  box.innerHTML = '<article class="tracking-card">'+header+'<p class="subtle">'+escape(order.customer)+' · '+escape(order.unit)+
    (order.table?' · Mesa '+escape(order.table):' · '+channels[order.channel])+' · '+dateLabel(order.created)+'</p>'+
    '<p role="status" class="tracking-state">'+statuses[order.status]+(message?' · '+escape(message):'')+'</p><ol class="steps">'+statusList+'</ol>'+
    '<details'+(showDetails?' open':'')+'><summary>Itens e total · '+brl(order.total)+'</summary>'+lines(order.items)+
    (order.discount?'<div class="line"><span>Desconto'+(order.coupon?' · '+escape(order.coupon):'')+'</span>−'+brl(order.discount)+'</div>':'')+
    (order.fee?'<div class="line"><span>Entrega</span>'+brl(order.fee)+'</div>':'')+'</details>'+
    (order.pix?'<div class="pix-box"><img class="pix-qr" src="'+order.pix.qr+'" alt="QR Code Pix de '+attr(brl(order.total))+'">'+
      '<p class="subtle">Pague '+brl(order.total)+' com Pix apontando a câmera do banco, ou copie o código:</p>'+
      '<label class="pix-copy">Pix copia e cola<input readonly onclick="this.select()" value="'+attr(order.pix.payload)+'"></label></div>':'')+
    ratingBlock(order)+
    '</article>';
  if (focusPicker) box.querySelector('#tracking-select')?.focus();
  if (focusDetails) box.querySelector('summary')?.focus();
}
async function watchOrder(entry, initial=null) {
  tracking.controller?.abort();
  const controller = new AbortController();
  tracking.controller = controller;
  tracking.selected = entry;
  let latest = initial;
  renderTracking(latest,'Conectando ao pedido…');
  const credentials = {headers:{Authorization:'Bearer '+entry.token},signal:controller.signal,cache:'no-store'};
  while (!controller.signal.aborted) {
    const stream = new AbortController();
    let inactivity = setTimeout(()=>stream.abort(),6000);
    try {
      const response = await fetch('/api/order-status',{...credentials,signal:AbortSignal.any([controller.signal,stream.signal])});
      if (controller.signal.aborted) return;
      if (response.ok && response.headers.get('Content-Type')?.includes('application/json')) {
        latest = await response.json();
        if (controller.signal.aborted) return;
        renderTracking(latest);
        if (terminal(latest.status)) return;
        await new Promise(resolve=>setTimeout(resolve,1800));
        continue;
      }
      if (!response.ok || !response.body || !response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
        await response.body?.cancel();
        throw new Error('Conexão indisponível');
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      try {
        while (!controller.signal.aborted) {
          const {done,value} = await reader.read();
          if (done || controller.signal.aborted) break;
          clearTimeout(inactivity);
          inactivity = setTimeout(()=>stream.abort(),26000);
          const rows = (pending+value).split('\n');
          pending = rows.pop();
          for (const row of rows) {
            if (!row) continue;
            latest = JSON.parse(row);
            renderTracking(latest);
            if (terminal(latest.status)) return;
          }
        }
      } finally { await reader.cancel().catch(()=>{}); }
    } catch {
      if (controller.signal.aborted) return;
    } finally { clearTimeout(inactivity); }
    if (controller.signal.aborted) return;
    try {
      const snapshot = await fetch('/api/order-status?format=json',credentials);
      if (snapshot.ok) {
        latest = await snapshot.json();
        if (controller.signal.aborted) return;
        renderTracking(latest);
        if (terminal(latest.status)) return;
      } else if (snapshot.status===404 && !latest) {
        renderTracking(null,'Este pedido não foi encontrado nesta prévia. Se ela foi reiniciada, a equipe pode confirmar o pedido.');
        return;
      } else renderTracking(latest,'Reconectando…');
    } catch {
      if (controller.signal.aborted) return;
      renderTracking(latest,'Reconectando…');
    }
    await new Promise(resolve=>setTimeout(resolve,1800));
  }
}
function orderScope() {
  if (state.tab==='Delivery') return data.orders.filter(o=>o.channel==='delivery');
  if (state.tab==='Balcão') return data.orders.filter(o=>o.channel==='counter');
  return data.orders.filter(o=>(!flux || o.channel==='table' || o.channel==='waiter') &&
    (!state.tableFilter || o.table_id===state.tableFilter));
}
const orderTabs = ['Pedidos','Delivery',...(flux?['Balcão']:[])];
const pollTabs = [...orderTabs,...(flux?['KDS','Mesas','Atendimento']:[])];
function orderCounts() {
  const counts = Object.fromEntries(Object.keys(statuses).map(status=>[status,0]));
  for (const order of orderScope()) counts[order.status]++;
  return counts;
}
function orderFilters() {
  const counts = orderCounts();
  return '<div class="row bar admin-filter-label"><strong>Etapas do pedido</strong>'+
    button('Ver todos','order-filter','data-status="" aria-pressed="'+(!state.orderFilter)+'"','outline mini')+'</div>'+
    '<div class="admin-stages" role="group" aria-label="Filtrar por status">'+
    Object.entries(statuses).map(([status,label])=>'<button type="button" data-action="order-filter" data-status="'+status+'" aria-pressed="'+
      (state.orderFilter===status)+'"><span class="stage-dot '+status+'"></span><span>'+label+'</span><strong data-count="'+status+'">'+counts[status]+'</strong></button>').join('')+
    '</div>';
}
function updateOrderFilters() {
  const counts = orderCounts();
  document.querySelectorAll('[data-count]').forEach(el=>{el.textContent=counts[el.dataset.count];});
}
function orderCard(o) {
  const next = flux && o.channel==='delivery' && o.status==='ready' ? 'dispatch' :
    o.status==='dispatch' ? 'delivered' : nextStatus(o.status);
  const action = {preparing:'Iniciar preparo',ready:'Marcar como pronto',dispatch:'Despachar entrega',delivered:'Marcar como entregue'}[next];
  const where = o.table_label ? 'Mesa '+escape(o.table_label) : escape(o.customer);
  const mins = Math.max(0,Math.floor((Date.now()-Date.parse(o.created.replace(' ','T')+'Z'))/60000));
  const target = data.panel?.kdsTarget || 20;
  const waiting = mins<1 ? 'agora' : mins<60 ? mins+' min' : Math.floor(mins/60)+'h'+String(mins%60).padStart(2,'0');
  const aging = o.status==='delivered' || o.status==='cancelled' ? '' :
    '<span class="order-aging '+(mins>target?'alert':mins>target/2?'warn':'ok')+'" title="Tempo de espera · meta de '+target+' min">'+(mins<1?waiting:'há '+waiting)+'</span>';
  const originTag = o.origin==='whatsapp' ? '<span class="order-origin wa" title="Pedido criado pela IA no WhatsApp">via whatsapp</span>' :
    o.origin==='simulador' ? '<span class="order-origin sim" title="Pedido de teste criado pelo simulador">simulação</span>' : '';
  return '<article class="panel admin-order" data-oid="'+o.id+'"><div class="row bar"><div><span class="order-number">#'+o.id+
    ' · <time datetime="'+attr(o.created.replace(' ','T')+'Z')+'">'+dateLabel(o.created)+'</time>'+aging+'</span><h3>'+where+'</h3></div>'+
    '<div class="order-flags"><span class="pill '+o.status+'">'+statuses[o.status]+'</span>'+originTag+'</div></div>'+
    '<div class="admin-order-items">'+lines(o.items)+'</div>'+
    '<details class="admin-order-details"><summary>Detalhes</summary>'+
    '<p class="subtle">'+channels[o.channel]+' · '+escape(o.customer)+'</p>'+
    '<p>Telefone '+(o.phone?'<a class="order-phone" href="tel:'+attr(o.phone.replace(/[^+\d]/g,''))+'">'+escape(o.phone)+'</a>':'indisponível')+'</p>'+
    (o.address?'<p>Endereço '+escape(o.address)+'</p>':'')+(o.notes?'<p>Observações: '+escape(o.notes)+'</p>':'')+
    (flux && o.payment_preference?'<p>Pagamento na entrega · '+escape(paymentNames[o.payment_preference])+'</p>':'')+
    (flux?operations.orderActions(o,data):'')+'</details>'+
    '<div class="row bar"><strong class="price">'+brl(o.total)+'</strong>'+
    (next?button(action,'status','data-id="'+o.id+'" data-status="'+next+'"','mini'):'')+'</div></article>';
}
function orders() {
  const queue = orderScope().filter(order=>!state.orderFilter || order.status===state.orderFilter)
    .sort((a,b) => a.created<b.created?-1:1);
  const showDispatch = flux && state.tab==='Delivery';
  const columns = state.orderFilter ? [state.orderFilter] :
    Object.keys(statuses).filter(s=>s!=='cancelled' && (s!=='dispatch' || showDispatch));
  const empty = !queue.length ? '<div class="admin-empty"><strong>Nenhum pedido '+(state.orderFilter?'nesta etapa':'no momento')+'</strong>'+
    (state.orderFilter?'':'<p>Os pedidos entram aqui assim que são enviados.</p>')+'</div>' : '';
  return empty+'<div class="order-board">'+columns.map(status=>{
    const items = queue.filter(o=>o.status===status);
    return '<section class="order-col'+(items.length?'':' empty')+'"><h3>'+statuses[status]+'<span class="kds-count">'+items.length+'</span></h3>'+
      (items.length?items.map(orderCard).join(''):'<p class="kds-empty">Nenhum pedido</p>')+'</section>';
  }).join('')+'</div>';
}
function unitForm(u = {}) {
  return '<form class="panel" data-form="unit"><input type="hidden" name="id" value="'+(u.id||'')+'">'+
    field('Nome','name',u.name,'required')+field('Endereço','address',u.address)+field('Horário','hours',u.hours)+
    field('Taxa de entrega (R$)','fee',(u.fee||0)/100,'type="number" min="0" step="0.01" required')+
    (flux?'':field('Link iFood','ifood',u.ifood,'type="url"'))+
    (flux?field('Chave Pix da unidade (opcional)','pix',u.pix,'maxlength="140" placeholder="CPF, CNPJ, telefone, e-mail ou chave aleatória"'):'')+
    (flux?field('ID do número no WhatsApp (Meta)','waPhoneId',u.wa_phone_id,'maxlength="40" placeholder="Ex.: 1555000111 · painel da Meta"'):'')+
    '<div class="checkboxes">'+checkbox('salon','Atendimento no salão',u.salon)+checkbox('delivery','Ativar delivery próprio',u.delivery)+'</div><button class="button">Salvar unidade</button><p class="error" role="alert"></p></form>';
}
function bannerForm() {
  const banners = data.banners || [];
  return '<div class="stack"><form class="panel" data-form="banner"><h3>Adicionar banner</h3>'+
    '<label>Imagem do banner<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required></label>'+
    field('Descrição da promoção','alt','','required maxlength="220"')+
    '<p class="subtle">JPG, PNG ou WebP de até 2 MB. Use uma imagem horizontal para divulgar a promoção no início do cardápio.</p>'+
    '<button class="button">Publicar banner</button><p class="error" role="alert"></p></form>'+
    (banners.length?'<section class="panel"><h3>Banners publicados</h3>'+banners.map(banner=>'<article class="promo-entry">'+
      '<img class="promo-banner" src="'+bannerLink(data.unit,banner)+'" alt="" loading="lazy"><div class="row bar"><span>'+escape(banner.alt)+'</span>'+
      button('Remover','remove-banner','data-id="'+banner.id+'" aria-label="Remover banner: '+attr(banner.alt)+'"','outline mini')+'</div></article>').join('')+'</section>':'')+
    '</div>';
}
function couponForm() {
  const coupons = data.coupons || [];
  const edit = coupons.find(c=>c.id===state.editCoupon) || null;
  return '<div class="stack"><form class="panel" data-form="coupon"><h3>'+(edit?'Editar cupom':'Criar cupom de desconto')+'</h3>'+
    '<input type="hidden" name="id" value="'+(edit?.id||'')+'">'+
    field('Código','code',edit?.code||'','required maxlength="40" style="text-transform:uppercase" placeholder="BEMVINDO10"')+
    '<label>Tipo<select name="kind">'+opt('percent','Percentual (%)',edit?.kind)+opt('fixed','Valor fixo (R$)',edit?.kind)+'</select></label>'+
    field('Valor','value',edit ? (edit.kind==='fixed' ? edit.value/100 : edit.value) : '','required type="number" min="1" step="0.01"')+
    field('Pedido mínimo em produtos (R$)','minTotal',edit ? edit.min_total/100 : '0','type="number" min="0" step="0.01"')+
    field('Validade (opcional)','until',edit?.until||'','type="date"')+
    '<label>Público<select name="audience">'+opt('all','Todos os clientes',edit?.audience)+opt('birthday','Aniversariantes do mês',edit?.audience)+opt('lapsed','Sumidos (30+ dias)',edit?.audience)+opt('vip','Níveis prata e ouro',edit?.audience)+'</select></label>'+
    '<button class="button">'+(edit?'Salvar cupom':'Criar cupom')+'</button><p class="error" role="alert"></p></form>'+
    (coupons.length?'<section class="panel"><h3>Cupons</h3>'+coupons.map(c=>'<div class="line"><span><strong>'+escape(c.code)+'</strong> · '+
      (c.kind==='percent'?c.value+'%':brl(c.value))+(c.min_total?' · mínimo '+brl(c.min_total):'')+(c.until?' · até '+c.until.split('-').reverse().join('/'):'')+
      ({birthday:' · aniversariantes',lapsed:' · sumidos',vip:' · prata/ouro'}[c.audience]||'')+
      '</span><div class="row"><span class="pill">'+(c.active?'Ativo':'Inativo')+'</span>'+
      button(c.active?'Desativar':'Ativar','coupon-toggle','data-id="'+c.id+'"','outline mini')+
      button('Editar','coupon-edit','data-id="'+c.id+'"','outline mini')+
      button('Remover','coupon-remove','data-id="'+c.id+'"','outline mini')+'</div></div>').join('')+'</section>':'')+'</div>';
}
function productsForm() {
  const p = state.editProduct ? data.catalog.find(product=>product.id===state.editProduct) : null;
  const listing = p && data.products.find(item=>item.id===p.id);
  return '<div class="split"><div class="panel"><h3>Catálogo</h3>'+button('Cadastrar produto','product','data-id="0"','outline mini')+
    data.catalog.map(item=>'<div class="line"><span class="item-line">'+itemPhoto(item)+'<span>'+escape(item.name)+' · '+brl(item.price)+(item.unavailable?' <span class="tag-paused">pausado</span>':'')+'</span></span>'+
    button(item.unavailable?'Reativar':'Pausar','pause-item','data-id="'+item.id+'" data-paused="'+(item.unavailable?'0':'1')+'" title="'+(item.unavailable?'Volta a aparecer no cardápio':'Some do cardápio sem apagar o produto')+'"','outline mini')+
    button('Editar','product','data-id="'+item.id+'"','outline mini')+'</div>').join('')+'</div>'+
    '<form class="panel" data-form="product"><h3>'+(p?'Editar produto':'Cadastrar produto')+'</h3>'+
    '<p class="subtle">As alterações valem somente para '+escape(data.unit.name)+'.</p>'+
    '<input type="hidden" name="id" value="'+(p?.id||'')+'">'+field('Nome','name',p?.name,'required')+field('Categoria','category',p?.category,'required')+
    field('Descrição','description',p?.description)+itemPhoto(p || {},'product-photo-preview')+
    '<label>Foto do produto <span class="subtle">JPG, PNG ou WebP de até 2 MB</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>'+
    (p?.image?'<div class="checkboxes">'+checkbox('removePhoto','Remover foto atual',false)+'</div>':'')+
    field('Preço nesta unidade (R$)','price',listing?listing.price/100:'','required type="number" min="0.01" step="0.01"')+
    '<div class="checkboxes">'+(data.unit.salon?checkbox('salon','Salão',listing?.salon ?? true):'')+checkbox('delivery','Delivery',listing?.delivery ?? !data.unit.salon)+'</div>'+
    '<button class="button">Salvar produto</button><p class="error" role="alert"></p></form></div>';
}
async function readImage(file) {
  if (!file?.size) return undefined;
  if (file.size>2*1024*1024) throw new Error('A imagem deve ter até 2 MB.');
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(reader.result);
    reader.onerror = ()=>reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
}
function staffContent() {
  if (!data.unit) {
    if (state.tab==='Matriz') return panels.matrix();
    if (state.tab==='Catálogo') return panels.catalog();
    return '<div class="stack">'+unitCards(data.units,true)+(data.manager?'<div class="stack compact"><h3>Nova unidade</h3>'+unitForm()+'</div>':'')+'</div>';
  }
  if (state.tab==='Configurações') return '<div class="compact">'+unitForm(data.unit)+
    (flux?'<form class="panel" data-form="panel"><h3>Painel e salão</h3>'+
    field('Meta de fila/preparo no KDS (min)','kdsTarget',data.panel?.kdsTarget ?? 20,'type="number" min="5" max="180" required')+
    field('Aviso de mesa parada (min)','tableWarn',data.panel?.tableWarn ?? 30,'type="number" min="5" max="240" required')+
    field('Alerta de mesa parada (min)','tableAlert',data.panel?.tableAlert ?? 60,'type="number" min="5" max="480" required')+
    '<div class="checkboxes">'+checkbox('kdsSound','Alerta sonoro de novo pedido ativado por padrão',data.panel?.kdsSound ?? true)+
    checkbox('kdsDelivered','Mostrar coluna de entregues no KDS',data.panel?.kdsDelivered ?? false)+'</div>'+
    '<button class="button">Salvar configurações do painel</button><p class="error" role="alert"></p></form>':'')+
    (flux && data.whatsapp?'<form class="panel" data-form="whatsapp"><h3>Atendente de WhatsApp (IA)</h3>'+
    '<p class="subtle">Credenciais da Meta Cloud API e do provedor de IA. O número de cada unidade é configurado no cadastro da unidade. '+
    'URL do webhook para configurar no app da Meta: <code>'+location.origin+'/api/wa/webhook</code></p>'+
    field('Token de acesso da Meta','waToken',data.whatsapp.token,'maxlength="300"')+
    field('Token de verificação do webhook','waVerifyToken',data.whatsapp.verifyToken,'maxlength="200"')+
    field('Segredo do app (assinatura das mensagens)','waAppSecret',data.whatsapp.appSecret,'maxlength="200"')+
    field('Pausa da IA após resposta da equipe (horas)','waPauseHours',data.whatsapp.pauseHours,'type="number" min="1" max="72" required')+
    field('Personalidade do atendente','waPersonality',data.whatsapp.personality,'maxlength="600" placeholder="Ex.: atendente simpático, fala curto, chama o cliente pelo nome"')+
    '<label>Regras da casa<textarea name="waRules" maxlength="1200" rows="3" placeholder="Ex.: não prometa desconto; se pedirem algo fora do cardápio, chame a equipe.">'+escape(data.whatsapp.rules||'')+'</textarea></label>'+
    '<p class="subtle">Em branco, o atendente usa o Gemini (plano gratuito) com a chave do servidor (FLUX_GEMINI_API_KEY) e o modelo gemini-3.5-flash.</p>'+
    field('URL da API de IA (compatível com OpenAI)','aiBaseUrl',data.whatsapp.aiBase,'maxlength="200" placeholder="https://generativelanguage.googleapis.com/v1beta/openai"')+
    field('Chave da API de IA','aiKey',data.whatsapp.aiKey,'maxlength="300" placeholder="Chave gratuita do Google AI Studio"')+
    field('Modelo','aiModel',data.whatsapp.aiModel,'maxlength="120" placeholder="gemini-3.5-flash"')+
    '<button class="button">Salvar atendente</button><p class="error" role="alert"></p></form>':'')+
    (flux?'<div class="panel"><h3>Dados de demonstração</h3>'+
    '<p class="subtle">Preenche o painel com clientes, pedidos em várias etapas, reservas e despesas fictícios, para testar e apresentar o sistema. '+
    'Eles ficam marcados com a etiqueta "demo" nos pedidos e saem de uma vez pelo botão abaixo, sem tocar em dados reais.</p>'+
    '<div class="row">'+button('Gerar dados de demonstração','demo-seed','','outline')+button('Remover dados de demonstração','demo-clear','','outline')+'</div></div>':'')+'</div>';
  if (state.tab==='Promoções') return '<div class="compact">'+bannerForm()+couponForm()+'</div>';
  if (flux && state.tab==='Financeiro') return panels.finance();
  if (flux && state.tab==='Compras') return panels.purchasing();
  if (flux && state.tab==='Entregas') return panels.deliveries();
  if (flux && state.tab==='Clientes') return panels.customers();
  if (flux && state.tab==='Atendimento') return panels.atendimento();
  if (flux && state.tab==='Reservas') return panels.reservations();
  if (flux && state.tab==='Equipe') return panels.team();
  if (orderTabs.includes(state.tab)) {
    const filter = state.tab==='Pedidos' && data.tables.length ? '<label class="table-filter">Filtrar por mesa<select id="table-filter">'+
      opt(0,flux?'Todas as mesas':'Todos os pedidos',state.tableFilter||0)+data.tables.map(t=>opt(t.id,'Mesa '+t.label,state.tableFilter)).join('')+'</select></label>' : '';
    return orderFilters()+filter+'<div id="staff-orders" class="order-results">'+orders()+'</div>';
  }
  if (state.tab==='Cardápio') return productsForm();
  if (flux && state.tab==='KDS') return panels.kds(data,panels.kdsFilter(data));
  if (flux && state.tab==='Caixa') return panels.cash();
  if (flux && state.tab==='Estoque') return panels.inventory();
  if (flux && state.tab==='Análise') return panels.analytics(data);
  if (flux && state.tab==='PDV') return operations.pos(data);
  if (flux && state.tab==='Faturamento') return operations.finance(data);
  if (state.tab==='Mesas') return '<div class="stack"><form class="panel compact" data-form="table"><h3>Cadastrar mesa</h3>'+field('Número ou nome','label','','required maxlength="35"')+
    '<button class="button">Cadastrar mesa</button><p class="error" role="alert"></p></form>'+
    '<section class="panel"><h3>Mapa do salão</h3>'+(flux?panels.tableMap(data):
    data.tables.map(t=>'<div class="line"><span>Mesa '+escape(t.label)+'</span><div class="row">'+(t.active?button('QR Code','qr','data-id="'+t.id+'"','mini'):'')+
    button(t.active?'Desativar':'Ativar','table-toggle','data-id="'+t.id+'"','outline mini')+'</div></div>').join(''))+'</section></div>';
  if (state.tab==='Garçom') return !data.tables.some(t=>t.active) ? '<p>Cadastre uma mesa ativa para lançar um pedido.</p>' :
    '<form class="panel compact" data-form="waiter"><label>Mesa<select name="tableId">'+data.tables.filter(t=>t.active).map(t=>opt(t.id,t.label)).join('')+'</select></label>'+
    field('Nome do cliente','customer','','required maxlength="80"')+field('Telefone com DDD','phone','','required type="tel" maxlength="35"')+'<h3>Itens do salão</h3>'+
    data.products.filter(p=>p.salon && !p.unavailable).map(p=>field(escape(p.name)+' · '+brl(p.price),'p'+p.id,0,'type="number" min="0" max="30"')+choiceField(p)).join('')+
    '<label>Observações<textarea name="notes" maxlength="500"></textarea></label><button class="button">Lançar pedido</button><p class="error" role="alert"></p></form>';
  const delivered = data.orders.filter(order=>order.status==='delivered');
  const sum = orders => orders.reduce((total,order)=>total+order.total,0);
  return '<section class="panel"><p class="subtle">Valores de todo o período. Os totais de pedidos entregues incluem as taxas de entrega.</p>'+
    '<div class="grid finance"><div><span>Pedidos entregues</span><strong>'+brl(sum(delivered))+'</strong></div>'+
    '<div><span>Delivery entregue</span><strong>'+brl(sum(delivered.filter(o=>o.channel==='delivery')))+'</strong></div>'+
    '<div><span>Pedidos em aberto</span><strong>'+brl(sum(data.orders.filter(o=>o.status!=='delivered')))+'</strong></div></div>'+
    '<h3>Itens pedidos</h3>'+(data.stats.length?data.stats.map(s=>'<div class="line"><strong>'+escape(s.name)+'</strong><span>'+s.quantity+' un.</span><span>'+brl(s.value)+'</span></div>').join(''):'<p>Os itens aparecem aqui quando houver pedidos.</p>')+'</section>';
}
const staffSections = {
  Pedidos:[flux?'Pedidos das mesas':'Pedidos','Filtre a fila por etapa ou mesa.'],
  Delivery:['Pedidos de delivery','Acompanhe as entregas desta unidade.'],
  Balcão:['Pedidos de balcão','Acompanhe as vendas de balcão registradas no PDV.'],
  Garçom:['Lançar pedido','Selecione a mesa e registre os itens consumidos.'],
  PDV:['Ponto de venda','Registre pedidos de balcão, mesa e delivery.'],
  Mesas:['Mesas e QR Codes','Cadastre as mesas e acesse o QR Code de cada uma.'],
  Cardápio:['Cardápio','Edite os itens, as fotos, os preços e a disponibilidade.'],
  Promoções:['Banners promocionais','Publique os banners que aparecem no início do cardápio e do delivery.'],
  Faturamento:['Faturamento',flux?'Acompanhe vendas, recebimentos e saídas por período.':'Consulte os valores dos pedidos entregues e em aberto.'],
  KDS:['Cozinha · KDS','Kanban de produção: recebidos, em preparo e prontos, com alerta de tempo.'],
  Caixa:['Caixa','Abertura, sangria, suprimento e fechamento do turno.'],
  Estoque:['Estoque e CMV','Ingredientes, ficha técnica dos pratos e custo por venda.'],
  Análise:['Análise de vendas','Indicadores do período, tempos da operação e ranking de produtos.'],
  Configurações:['Configurações','Edite endereço, horário, canais de atendimento e taxa de entrega.'],
  Unidades:['Unidades da rede','Todas as lojas, com acesso rápido ao painel de cada uma.'],
  Matriz:['Visão matriz','Faturamento, CMV e análise consolidada de todas as unidades.'],
  Catálogo:['Catálogo central','Edite uma vez e replique para todas as unidades.'],
  Financeiro:['Contas e DRE','Contas a pagar e receber, resultado do período e fluxo de caixa.'],
  Compras:['Compras e fornecedores','Pedidos de compra, entrada no estoque e sugestão de reposição.'],
  Entregas:['Entregadores','Distribua as entregas e faça o acerto do turno.'],
  Clientes:['Clientes e fidelidade','Base de clientes, aniversários, cashback e clientes sumidos.'],
  Reservas:['Reservas de mesa','Agenda do dia: confirmação, chegada e no-show.'],
  Equipe:['Equipe e comissões','Garçons, comissão por venda e relatório do período.'],
  Atendimento:['Atendimento no WhatsApp','A IA conversa com seus clientes no WhatsApp. Acompanhe, assuma ou devolva a conversa.']
};
const navIcons = {
  Pedidos:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  Delivery:'<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17h6l3-8h4M13 5h3l2 4"/>',
  Balcão:'<path d="M4 10h16v3a8 8 0 0 1-16 0z"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  PDV:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  KDS:'<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="5" height="13" rx="1"/>',
  Mesas:'<rect x="3" y="7" width="18" height="4" rx="1"/><path d="M5 11v8M19 11v8M9 19h6"/>',
  Cardápio:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M9 9h6M9 13h6"/>',
  Promoções:'<path d="M3 12l9-9h9v9l-9 9z"/><circle cx="16.5" cy="7.5" r="1.5"/>',
  Caixa:'<rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="12" cy="13" r="3"/><path d="M6 7V5h12v2"/>',
  Estoque:'<path d="M3 8l9-5 9 5v9l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v9"/>',
  Análise:'<path d="M4 20V10M10 20V4M16 20v-8"/><path d="M2 20h20"/>',
  Faturamento:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5.5 9.5v.01M18.5 14.5v.01"/>',
  Configurações:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
  Garçom:'<path d="M4 17h16M6 17a6 6 0 0 1 12 0M12 11V9M10 9h4"/>',
  Unidades:'<path d="M4 21V8l5-4 5 4v13M14 12h6v9M2 21h20"/><path d="M7 12h.01M7 16h.01"/>',
  Matriz:'<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
  Catálogo:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  Financeiro:'<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M7 14l4-4 3 3 5-6"/>',
  Compras:'<path d="M4 7h16l-1.5 12a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2z"/><path d="M8.5 10V6a3.5 3.5 0 0 1 7 0v4"/>',
  Entregas:'<circle cx="12" cy="6" r="3"/><path d="M12 9v4M12 13l-4 7M12 13l4 7"/><path d="M7 17h4"/>',
  Clientes:'<circle cx="9" cy="8" r="3"/><circle cx="17" cy="10" r="2"/><path d="M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6"/><path d="M15.5 14.5c2.6.4 4.5 2.6 4.5 5.5"/>',
  Atendimento:'<path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.7-1.2A9 9 0 1 0 12 3z"/><path d="M8.5 10.5h7M8.5 14h4.5"/>',
  Reservas:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
  Equipe:'<circle cx="12" cy="7" r="3"/><path d="M5 21c0-4 3-7 7-7s7 3 7 7"/><path d="M12 14v3M10.5 16h3"/>',
  'Operação':'<path d="M13 2L4.5 13.5H11l-1 8.5L18.5 10.5H12z"/>'
};
const navIcon = tab => '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(navIcons[tab]||'')+'</svg>';
const navChevron = '<svg class="nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
function navOpenGroups() {
  try { return new Set(JSON.parse(localStorage.getItem('flux-nav-open')||'[]')); } catch { return new Set(); }
}
function saveNavOpen() {
  try { localStorage.setItem('flux-nav-open',JSON.stringify([...main.querySelectorAll('.admin-nav-group.open')].map(g=>g.dataset.group))); } catch {}
}
function updateNavActive() {
  main.querySelectorAll('.admin-nav-group').forEach(g=>{
    const has = !!g.querySelector('[data-tab][aria-pressed="true"]');
    g.classList.toggle('has-active',has);
    if (has) { g.classList.add('open'); g.querySelector('.nav-parent')?.setAttribute('aria-expanded','true'); }
  });
}
function staffNavigation(groups) {
  const openGroups = navOpenGroups();
  const tabButton = tab=>{
    const name = tab==='Garçom'?'Lançar pedido':tab;
    return '<button type="button" class="button outline nav-tab" data-action="tab" data-tab="'+tab+'" aria-pressed="'+(tab===state.tab)+'" title="'+attr(name)+'">'+
      navIcon(tab)+'<span class="nav-label">'+escape(name)+'</span></button>';
  };
  return '<nav class="admin-nav" aria-label="Funções da unidade">'+
    '<button type="button" class="nav-toggle" title="Recolher ou expandir o menu"><span class="nav-toggle-icon">«</span><span class="nav-label">Recolher menu</span></button>'+
    groups.map(([label,tabs])=>{
      if (tabs.length===1) return tabButton(tabs[0]);
      const isOpen = openGroups.has(label) || tabs.includes(state.tab);
      return '<div class="admin-nav-group'+(isOpen?' open':'')+(tabs.includes(state.tab)?' has-active':'')+'" data-group="'+attr(label)+'">'+
        '<button type="button" class="button outline nav-parent" data-action="group" data-group="'+attr(label)+'" aria-expanded="'+isOpen+'" title="'+attr(label)+'">'+
        navIcon(label)+'<span class="nav-label">'+escape(label)+'</span>'+navChevron+'</button>'+
        '<div class="nav-children"><div class="nav-children-inner">'+tabs.map(tabButton).join('')+'</div></div></div>';
    }).join('')+'</nav>';
}
function staffPage() {
  const [title,description] = staffSections[state.tab];
  return '<header class="admin-section-head"><h2>'+title+'</h2><p>'+description+'</p></header>'+staffContent();
}
function staffHero(tag,title,actions='') {
  return '<section class="admin-hero"><div class="section admin-hero-inner"><div><div class="eyebrow">'+escape(tag)+'</div>'+
    '<h1>'+escape(title)+'</h1></div>'+(actions?'<div class="row">'+actions+'</div>':'')+'</div></section>';
}
async function refreshStaff(soft=false) {
  data = await api(staffPath());
  if (data.unit && !slug) { location.replace(unitPath(data.unit,'admin')); return; }
  state.unit = data.unit?.id || 0;
  checkNewOrders();
  if (soft) {
    const board = document.querySelector('#staff-orders');
    if (board) updateOrderFilters();
    if (board && data.unit && !board.contains(document.activeElement) && !modal.open) {
      const openIds = [...board.querySelectorAll('details[open]')].map(d=>d.closest('[data-oid]')?.dataset.oid).filter(Boolean);
      board.innerHTML = orders();
      openIds.forEach(id=>{ const d = board.querySelector('[data-oid="'+id+'"] details'); if (d) d.open = true; });
    }
    const kdsBoard = document.querySelector('#staff-kds');
    if (kdsBoard && !modal.open && !kdsBoard.contains(document.activeElement))
      kdsBoard.outerHTML = panels.kdsBoard(data,panels.kdsFilter(data));
    const map = document.querySelector('#tables-map-wrap');
    if (map && !modal.open && !map.contains(document.activeElement)) map.outerHTML = panels.tableMap(data);
    const waPanel = document.querySelector('#atendimento-panel');
    if (waPanel && !modal.open && !waPanel.contains(document.activeElement)) panels.refreshAtendimento(waPanel).catch(()=>{});
    return;
  }
  const feats = new Set(data.features||[]);
  const tabFeature = {KDS:'kds',Mesas:'mesas',Caixa:'caixa',Faturamento:'caixa',Estoque:'estoque','Análise':'analise','Promoções':'promocoes',
    Compras:'compras',Entregas:'motoboys',Clientes:'crm',Reservas:'reservas',Equipe:'equipe',Financeiro:'financeiro',Atendimento:'atendimento'};
  const operatorTabs = new Set(['Pedidos','Delivery','Balcão','PDV','KDS','Mesas']);
  let groups = data.unit ? (flux ? [
    ['Operação',['Pedidos','Delivery','Balcão','PDV','KDS',...(data.unit.salon?['Mesas','Reservas']:[]),'Entregas']],
    ['Atendimento',['Atendimento']],
    ['Clientes',['Clientes']],
    ['Cardápio',['Cardápio','Promoções','Estoque','Compras']],
    ['Financeiro',['Caixa','Faturamento','Financeiro','Análise']],
    ['Configurações',['Configurações','Equipe']]
  ] : [
    ['Operação',['Pedidos',...(data.unit.delivery?['Delivery']:[]),...(data.unit.salon?['Garçom','Mesas']:[]),'Entregas']],
    ['Atendimento',['Atendimento']],
    ['Clientes',['Clientes']],
    ['Cardápio',['Cardápio','Promoções']],
    ['Financeiro',['Financeiro','Faturamento']],
    ['Configurações',['Configurações','Equipe']]
  ]) : [['Unidades',['Unidades']],...(feats.has('matriz')?[['Matriz',['Matriz']]]:[]),...(feats.has('catalogo')?[['Catálogo',['Catálogo']]]:[])];
  groups = groups.map(([label,items])=>[label,items.filter(tab=>{
    if (data.role==='operador' && !operatorTabs.has(tab)) return false;
    const need = tabFeature[tab];
    return !need || feats.has(need);
  })]).filter(([,items])=>items.length);
  const tabs = groups.flatMap(([,items])=>items);
  if (!tabs.includes(state.tab)) state.tab = data.unit?'Pedidos':'Unidades';
  const actions = (data.unit?'<a class="button outline mini" href="'+unitPath(data.unit,data.unit.salon?'cardapio':'delivery')+'">Ver página pública</a>':'')+
    (data.unit?button(soundEnabled?'Desativar alerta sonoro':'Ativar alerta sonoro','sound','aria-pressed="'+soundEnabled+'"','outline mini'):'')+
    button('Sair','logout','','outline mini');
  main.innerHTML = staffHero(data.unit?'Painel da unidade':'Administração',data.unit?.name || 'Painéis das unidades',actions)+
    '<div class="section admin-content'+(groups.length?' admin-layout':'')+'">'+staffNavigation(groups)+
    '<section id="staff-content" class="admin-workspace">'+staffPage()+'</section></div>';
  const activeChip = main.querySelector('.admin-nav [aria-pressed="true"]');
  if (activeChip && matchMedia('(max-width:740px)').matches) activeChip.scrollIntoView({block:'nearest',inline:'center'});
  const layout = main.querySelector('.admin-layout');
  if (layout && localStorage.getItem('flux-nav-collapsed')==='1') layout.classList.add('nav-collapsed');
  const navToggle = main.querySelector('.nav-toggle');
  if (layout && navToggle) navToggle.addEventListener('click',()=>{
    const on = layout.classList.toggle('nav-collapsed');
    localStorage.setItem('flux-nav-collapsed',on?'1':'0');
  });
}
async function login() {
  const [{units},{demoAccess}] = await Promise.all([api('units'),api('session-info')]);
  const unit = units.find(u=>u.slug===slug);
  main.innerHTML = staffHero('Acesso da equipe',unit?.name || 'Painéis das unidades')+'<section class="section admin-content'+(porto?' porto-login':'')+'">'+
    (!slug?'<div class="stack">'+unitCards(units,true)+'<h3>Acesso da rede</h3><p class="subtle">Sem unidade selecionada, a senha é a da matriz (dono), que enxerga todas as lojas.</p>':'')+
    '<form class="panel compact" data-form="login">'+'<img class="admin-login-logo" src="'+attr(brand.logo)+'" alt="'+attr(brand.name)+'">'+field('Senha','password','','required type="password" autocomplete="current-password"')+
    '<div class="row"><button class="button">Entrar</button>'+(demoAccess?button('Entrar na demonstração','demo','','outline'):'')+'</div><p class="error" role="alert"></p></form>'+
    (!slug?'</div>':'')+'</section>';
}
function renderRecipeLines(form) {
  const panel = document.querySelector('#inventory-panel');
  const ingredients = JSON.parse(panel?.dataset.ingredients || '[]');
  let lines = [];
  try { lines = JSON.parse(form.elements.lines.value || '[]'); } catch {}
  form.querySelector('#recipe-lines').innerHTML = lines.length ? lines.map(l=>{
    const ing = ingredients.find(i=>i.id===l.ingredient) || {};
    return '<div class="line"><span>'+l.quantity+' '+(ing.measure||'')+' · '+escape(ing.name||'')+'</span><strong>'+brl((ing.cost||0)*l.quantity)+'</strong></div>';
  }).join('') : '<p class="subtle">Sem ingredientes na ficha.</p>';
}
function renderPurchaseLines(form) {
  const panel = document.querySelector('#purchasing-panel');
  const ingredients = JSON.parse(panel?.dataset.ingredients || '[]');
  let lines = [];
  try { lines = JSON.parse(form.elements.lines.value || '[]'); } catch {}
  form.querySelector('#purchase-lines').innerHTML = lines.length ? lines.map(l=>{
    const ing = ingredients.find(i=>i.id===l.ingredient) || {};
    return '<div class="line"><span>'+l.quantity+' '+(ing.measure||'')+' · '+escape(ing.name||'')+'</span><strong>'+brl(Math.round(l.cost*100*l.quantity))+'</strong></div>';
  }).join('') : '<p class="subtle">Sem itens na compra.</p>';
}
function fillPanelForm(panelId, dataset, idKey, id, formSelector, titleId, titlePrefix, mapFn) {
  const panel = document.querySelector(panelId);
  const row = JSON.parse(panel?.dataset[dataset] || '[]').find(x=>x.id===Number(id));
  const form = document.querySelector(formSelector);
  if (!row || !form) return false;
  mapFn(form, row);
  form.querySelector(titleId).textContent = titlePrefix+row.id;
  return true;
}
document.addEventListener('click',async event=>{
  const target = event.target.closest('button[data-action], #top-order');
  if (!target) return;
  const {action,id,cat,tab,status} = target.dataset;
  try {
    if (target.id==='top-order' || action==='open-cart') {
      cart();
    }
    if (action==='rate-pick') {
      tracking.rating = Number(target.dataset.stars);
      tracking.ratingComment = document.querySelector('#rating-comment')?.value || '';
      renderTracking(tracking.latest);
    }
    if (action==='rate-send') {
      const err = target.closest('.rating-box')?.querySelector('.error');
      const stars = tracking.rating||0;
      if (!stars) { if (err) err.textContent = 'Escolha de 1 a 5 estrelas.'; return; }
      const comment = document.querySelector('#rating-comment')?.value || '';
      const entry = tracking.latest;
      const resp = await fetch('/api/order-rating',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tracking.selected.token},body:JSON.stringify({rating:stars,comment})});
      if (!resp.ok) {
        const d = await resp.json().catch(()=>null);
        if (err) err.textContent = d?.error || 'Não foi possível enviar. Tente de novo.';
        return;
      }
      entry.rating = stars; entry.ratingComment = comment; entry.canRate = false;
      tracking.rating = 0; tracking.ratingComment = '';
      renderTracking(entry);
      notice('Obrigado pela avaliação!');
    }
    if (action==='close') modal.close();
    if (action==='product-photo') {
      const item = data.products.find(product=>product.id===Number(id));
      if (item?.image) openProductPhoto(item);
    }
    if (action==='category') {
      state.category=cat;
      renderMenu();
      [...main.querySelectorAll('#cardapio button[data-cat]')].find(button=>button.dataset.cat===cat)?.focus();
    }
    if (action==='demo') { await api('login',{slug,demo:true}); await refreshStaff(); }
    if (action==='logout') { await api('logout',{}); soundEnabled=false; seenUnit=undefined; await login(); }
    if (action==='sound') {
      if (!soundEnabled) {
        audioContext ||= new AudioContext();
        await audioContext.resume();
        soundEnabled = true;
        playOrderAlert();
      } else soundEnabled = false;
      target.textContent = soundEnabled?'Desativar alerta sonoro':'Ativar alerta sonoro';
      target.setAttribute('aria-pressed',String(soundEnabled));
    }
    if (action==='remove-banner') {
      await api(staffPath('banner'),{remove:true,id:Number(id)}); await refreshStaff(); notice('Banner removido.');
    }
    if (action==='promo-prev' || action==='promo-next') advancePromotion(action==='promo-next'?1:-1);
    if (['add','plus','minus'].includes(action)) {
      const key = Number(id);
      const draft = modal.querySelector('[data-form=checkout]') ? new FormData(modal.querySelector('[data-form=checkout]')) : null;
      const count = (state.cart.get(key)||0)+(action==='minus'?-1:1);
      if (count>0) state.cart.set(key,Math.min(count,30)); else state.cart.delete(key);
      updateCount();
      if (action==='add') {
        target.textContent = 'Adicionar mais';
        if (count<=30) animateCart();
        const item = data.products.find(product=>product.id===key);
        if (porto || flux) notice(count>30?'Limite de 30 unidades por item.':item.name+' adicionado ao pedido.');
        else mascotSays(count>30?'Esse item já chegou ao limite de 30 unidades.':item.name+' foi pra sua sacola!');
      }
      else {
        cart();
        if (draft) for (const [name,value] of draft) {
          const field = modal.querySelector('[name="'+name+'"]');
          if (field) field.value=value;
        }
        modal.querySelector('[data-action="'+action+'"][data-id="'+id+'"]')?.focus();
      }
    }
    if (action==='tab') {
      state.tab=tab; state.orderFilter='';
      staffView();
      main.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
      updateNavActive();
    }
    if (action==='group') {
      const wrap = target.closest('.admin-nav-group');
      const firstTab = wrap?.querySelector('[data-tab]')?.dataset.tab;
      const rail = main.querySelector('.admin-layout')?.classList.contains('nav-collapsed');
      if (wrap && firstTab) {
        if (!rail && wrap.classList.contains('has-active')) {
          const open = !wrap.classList.contains('open');
          wrap.classList.toggle('open',open);
          target.setAttribute('aria-expanded',String(open));
          saveNavOpen();
        } else {
          wrap.classList.add('open');
          target.setAttribute('aria-expanded','true');
          saveNavOpen();
          state.tab=firstTab; state.orderFilter='';
          staffView();
          main.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===firstTab)));
          updateNavActive();
        }
      }
    }
    if (action==='order-filter') {
      state.orderFilter = state.orderFilter===status ? '' : status;
      main.querySelectorAll('[data-action="order-filter"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.status===state.orderFilter)));
      document.querySelector('#staff-orders').innerHTML=orders();
    }
    if (action==='product') {
      state.editProduct=Number(id);
      document.querySelector('#staff-content').innerHTML=staffPage();
      document.querySelector('[data-form="product"] input[name="name"]').focus();
    }
    if (action==='pause-item') {
      target.disabled = true;
      try { await api(staffPath('product-pause'),{product:Number(id),paused:target.dataset.paused==='1'}); await refreshStaff(); }
      finally { target.disabled = false; }
    }
    if (action==='status') {
      target.disabled = true;
      try { await api(staffPath('status'),{id:Number(id),status}); await refreshStaff(); }
      finally { target.disabled = false; }
    }
    if (action==='qr') {
      const table = data.tables.find(t=>t.id===Number(id));
      const qr = '/api/'+staffPath('qr')+'&id='+table.id;
      show({title:data.unit.name+' · Mesa '+table.label,content:'<div class="stack"><img class="qr" alt="QR Code da mesa '+attr(table.label)+'" src="'+qr+'">'+
        '<a class="button outline" href="'+unitPath(data.unit,'cardapio')+'?mesa='+encodeURIComponent(table.token)+'" target="_blank" rel="noopener">Abrir cardápio da mesa</a>'+
        '<a class="button outline" download href="'+qr+'">Baixar QR Code</a>'+button('Imprimir','print')+'</div>'});
    }
    if (action==='print') window.print();
    if (flux && action==='order-print') {
      const order = data.orders.find(o=>o.id===Number(id));
      show({title:brand.name+' · Pedido #'+order.id,content:operations.ticket(order)});
    }
    if (flux && action==='order-payment') {
      show({title:'Pagamento · Pedido #'+id,content:'<form data-form="payment"><input type="hidden" name="id" value="'+Number(id)+'">'+
        '<label>Forma<select required name="method">'+operations.paymentOptions('Selecione')+'</select></label>'+
        '<button class="button">Confirmar recebimento</button><p class="error" role="alert"></p></form>'});
    }
    if (flux && action==='order-cancel') {
      show({title:'Cancelar pedido #'+id,content:'<form data-form="cancel"><input type="hidden" name="id" value="'+Number(id)+'">'+
        '<p>O pedido sairá da fila de preparo.</p><button class="button">Confirmar cancelamento</button><p class="error" role="alert"></p></form>'});
    }
    if (flux && action==='finance-export') operations.exportFinance(data);
    if (action==='table-toggle') {
      const table = data.tables.find(t=>t.id===Number(id));
      await api(staffPath('table'),{label:table.label,active:!table.active}); await refreshStaff();
    }
    if (flux && action==='move-table') {
      const order = data.orders.find(o=>o.id===Number(id));
      const options = data.tables.filter(t=>t.active && t.id!==order.table_id);
      if (!options.length) { notice('Não há outra mesa ativa.'); return; }
      show({title:'Trocar mesa · Pedido #'+order.id,content:'<form data-form="move-table"><input type="hidden" name="order" value="'+order.id+'">'+
        '<p>Mover o pedido de '+escape(order.customer)+' (Mesa '+escape(order.table_label||'?')+') para:</p>'+
        '<label>Nova mesa<select name="table">'+options.map(t=>opt(t.id,'Mesa '+t.label)).join('')+'</select></label>'+
        '<button class="button">Confirmar troca</button><p class="error" role="alert"></p></form>'});
    }
    if (flux && action==='stock-adjust') {
      const panel = document.querySelector('#inventory-panel');
      const ing = JSON.parse(panel?.dataset.ingredients || '[]').find(i=>i.id===Number(id));
      if (!ing) return;
      show({title:'Ajustar estoque · '+ing.name,content:'<form data-form="stock-adjust"><input type="hidden" name="ingredient" value="'+ing.id+'">'+
        '<p>Estoque atual: <strong>'+ing.stock+' '+ing.measure+'</strong></p>'+
        field('Quantidade (use negativo para saída)','delta','','type="number" step="0.001" required')+
        field('Motivo','reason','','maxlength="120"')+
        '<button class="button">Registrar ajuste</button><p class="error" role="alert"></p></form>'});
    }
    if (flux && action==='ingredient-edit') {
      const panel = document.querySelector('#inventory-panel');
      const ing = JSON.parse(panel?.dataset.ingredients || '[]').find(i=>i.id===Number(id));
      const form = document.querySelector('[data-form="ingredient"]');
      if (!ing || !form) return;
      form.elements.id.value = ing.id;
      form.elements.name.value = ing.name;
      form.elements.measure.value = ing.measure;
      form.elements.cost.value = (ing.cost/100).toFixed(2);
      form.elements.minStock.value = ing.minStock;
      form.querySelector('#ingredient-form-title').textContent = 'Editar ingrediente #'+ing.id;
      form.elements.name.focus();
    }
    if (flux && action==='ingredient-remove') {
      const panel = document.querySelector('#inventory-panel');
      const ing = JSON.parse(panel?.dataset.ingredients || '[]').find(i=>i.id===Number(id));
      if (!ing) return;
      show({title:'Remover ingrediente',content:'<form data-form="ingredient-remove"><input type="hidden" name="id" value="'+ing.id+'">'+
        '<p>Remover <strong>'+escape(ing.name)+'</strong>? A ficha técnica dos pratos que usam este ingrediente será ajustada.</p>'+
        '<button class="button">Confirmar remoção</button><p class="error" role="alert"></p></form>'});
    }
    if (flux && action==='coupon-toggle') { await api(staffPath('coupon'),{toggle:true,id:Number(id)}); await refreshStaff(); notice('Cupom atualizado.'); }
    if (flux && action==='coupon-remove') { await api(staffPath('coupon'),{remove:true,id:Number(id)}); state.editCoupon=0; await refreshStaff(); notice('Cupom removido.'); }
    if (flux && action==='coupon-edit') {
      state.editCoupon = Number(id);
      document.querySelector('#staff-content').innerHTML = staffPage();
      document.querySelector('[data-form="coupon"] input[name="code"]').focus();
    }
    if (flux && ['bill-pay','bill-reopen','bill-cancel','bill-remove'].includes(action)) {
      await api(staffPath('bill'),{id:Number(id),action:action.replace('bill-','')});
      panels.refreshFinance(document.querySelector('#finance-panel')).catch(()=>{});
      notice('Conta atualizada.');
    }
    if (flux && action==='bill-kind') {
      panels.fin.kind = target.dataset.kind;
      panels.refreshFinance(document.querySelector('#finance-panel')).catch(()=>{});
    }
    if (flux && action==='bill-edit') {
      if (fillPanelForm('#finance-panel','bills','id',id,'[data-form="bill"]','#bill-form-title','Editar conta #',(form,b)=>{
        form.elements.id.value=b.id; form.elements.kind.value=b.kind; form.elements.description.value=b.description;
        form.elements.amount.value=(b.amount/100).toFixed(2); form.elements.due.value=b.due; form.elements.category.value=b.category;
      })) document.querySelector('[data-form="bill"] input[name="description"]').focus();
    }
    if (flux && ['purchase-receive','purchase-cancel','purchase-remove'].includes(action)) {
      await api(staffPath('purchase'),{id:Number(id),action:action.replace('purchase-','')});
      panels.refreshPurchasing(document.querySelector('#purchasing-panel')).catch(()=>{});
      notice(action==='purchase-receive'?'Compra recebida no estoque.':'Compra atualizada.');
    }
    if (flux && action==='purchase-line-add') {
      const form = target.closest('form');
      const ingredient = Number(form.elements.ingredient.value);
      const quantity = Number(form.elements.quantity.value);
      const cost = Number(form.elements.cost.value);
      if (!ingredient || !(quantity>0) || !(cost>=0)) { notice('Selecione o ingrediente, a quantidade e o custo.'); return; }
      let lines = [];
      try { lines = JSON.parse(form.elements.lines.value || '[]'); } catch {}
      if (lines.some(l=>l.ingredient===ingredient)) { notice('Ingrediente já está na compra.'); return; }
      lines.push({ingredient,quantity,cost});
      form.elements.lines.value = JSON.stringify(lines);
      form.elements.quantity.value = ''; form.elements.cost.value = '';
      renderPurchaseLines(form);
    }
    if (flux && action==='purchase-line-clear') {
      const form = target.closest('form');
      form.elements.lines.value = '[]';
      renderPurchaseLines(form);
    }
    if (flux && action==='purchase-edit') {
      const panel = document.querySelector('#purchasing-panel');
      const p = JSON.parse(panel?.dataset.purchases || '[]').find(x=>x.id===Number(id));
      const form = document.querySelector('[data-form="purchase"]');
      if (!p || !form || p.status!=='open') return;
      form.elements.id.value = p.id;
      form.elements.supplier.value = p.supplier || '';
      form.elements.notes.value = p.notes;
      form.elements.lines.value = JSON.stringify(p.items.map(i=>({ingredient:i.ingredient,quantity:i.quantity,cost:i.cost/100})));
      renderPurchaseLines(form);
      form.querySelector('#purchase-form-title').textContent = 'Editar compra #'+p.id;
      form.scrollIntoView();
    }
    if (flux && action==='supplier-edit') {
      if (fillPanelForm('#purchasing-panel','suppliers','id',id,'[data-form="supplier"]','#supplier-form-title','Editar fornecedor #',(form,s)=>{
        form.elements.id.value=s.id; form.elements.name.value=s.name; form.elements.contact.value=s.contact; form.elements.phone.value=s.phone;
      })) document.querySelector('[data-form="supplier"] input[name="name"]').focus();
    }
    if (flux && action==='supplier-remove') {
      await api(staffPath('supplier'),{remove:true,id:Number(id)});
      panels.refreshPurchasing(document.querySelector('#purchasing-panel')).catch(()=>{});
      notice('Fornecedor removido.');
    }
    if (flux && action==='driver-edit') {
      if (fillPanelForm('#deliveries-panel','drivers','id',id,'[data-form="driver"]','#driver-form-title','Editar entregador #',(form,x)=>{
        form.elements.id.value=x.id; form.elements.name.value=x.name; form.elements.phone.value=x.phone; form.elements.active.checked=!!x.active;
      })) document.querySelector('[data-form="driver"] input[name="name"]').focus();
    }
    if (flux && action==='driver-remove') {
      await api(staffPath('driver'),{remove:true,id:Number(id)});
      panels.refreshDeliveries(document.querySelector('#deliveries-panel')).catch(()=>{});
      notice('Entregador removido.');
    }
    if (flux && action==='wa-open') {
      panels.waOpen(Number(id));
      panels.refreshAtendimento(document.querySelector('#atendimento-panel')).catch(()=>{});
    }
    if (flux && action==='wa-sim-open') {
      const r = await api(staffPath('simulator-open'),{});
      panels.waOpen(r.id);
      panels.refreshAtendimento(document.querySelector('#atendimento-panel')).catch(()=>{});
    }
    if (flux && action==='wa-sim-reset') {
      await api(staffPath('simulator-reset'),{});
      panels.refreshAtendimento(document.querySelector('#atendimento-panel')).catch(()=>{});
      notice('Simulação limpa. Comece de novo quando quiser.');
    }
    if (flux && action==='demo-seed') {
      await api(staffPath('demo-data'),{action:'seed'});
      await refreshStaff();
      notice('Dados de demonstração criados: clientes, pedidos, reservas e despesas fictícios.');
    }
    if (flux && action==='demo-clear') {
      await api(staffPath('demo-data'),{action:'clear'});
      await refreshStaff();
      notice('Dados de demonstração removidos.');
    }
    if (flux && action==='wa-mode') {
      await api(staffPath('conversation-mode'),{id:Number(id),mode:target.dataset.mode});
      panels.refreshAtendimento(document.querySelector('#atendimento-panel')).catch(()=>{});
      notice(target.dataset.mode==='ai'?'Conversa devolvida para a IA.':'Você assumiu a conversa. A IA pausou por enquanto.');
    }
    if (flux && action==='customer-filter') {
      panels.crm.filter = target.dataset.filter;
      panels.refreshCustomers(document.querySelector('#customers-panel')).catch(()=>{});
    }
    if (flux && action==='customer-edit') {
      const panel = document.querySelector('#customers-panel');
      const c = JSON.parse(panel?.dataset.customers || '[]').find(x=>x.id===Number(id));
      if (!c) return;
      show({title:'Editar cliente',content:'<form data-form="customer"><input type="hidden" name="id" value="'+c.id+'">'+
        field('Nome','name',c.name,'required maxlength="80"')+
        field('Aniversário (MM-DD)','birthday',c.birthday,'maxlength="5" placeholder="04-12" pattern="(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])"')+
        '<label>Notas internas<textarea name="notes" maxlength="500" rows="2" placeholder="Prefere sem cebola, sempre pede aos sábados…">'+escape(c.notes||'')+'</textarea></label>'+
        '<button class="button">Salvar cliente</button><p class="error" role="alert"></p></form>'});
    }
    if (flux && ['reservation-seated','reservation-cancelled','reservation-noshow','reservation-confirmed'].includes(action)) {
      await api(staffPath('reservation'),{id:Number(id),status:action.replace('reservation-','')});
      panels.refreshReservations(document.querySelector('#reservations-panel')).catch(()=>{});
      notice('Reserva atualizada.');
    }
    if (flux && action==='reservation-edit') {
      const panel = document.querySelector('#reservations-panel');
      const r = JSON.parse(panel?.dataset.reservations || '[]').find(x=>x.id===Number(id));
      const form = document.querySelector('[data-form="reservation"]');
      if (!r || !form) return;
      form.elements.id.value=r.id; form.elements.customer.value=r.customer; form.elements.phone.value=r.phone;
      form.elements.party.value=r.party; form.elements.starts.value=r.starts; form.elements.tableId.value=r.table_id||'';
      form.elements.notes.value=r.notes;
      form.querySelector('#reservation-form-title').textContent = 'Editar reserva #'+r.id;
      form.elements.customer.focus();
    }
    if (flux && action==='waiter-edit') {
      if (fillPanelForm('#team-panel','waiters','id',id,'[data-form="waiter"]','#waiter-form-title','Editar garçom #',(form,x)=>{
        form.elements.id.value=x.id; form.elements.name.value=x.name; form.elements.commission.value=x.commission; form.elements.active.checked=!!x.active;
      })) document.querySelector('[data-form="waiter"] input[name="name"]').focus();
    }
    if (flux && action==='waiter-remove') {
      await api(staffPath('waiter'),{remove:true,id:Number(id)});
      await refreshStaff();
      notice('Garçom removido.');
    }
    if (flux && action==='recipe-add') {
      const form = target.closest('form');
      const ingredient = Number(form.elements.ingredient.value);
      const quantity = Number(form.elements.quantity.value);
      if (!ingredient || !(quantity>0)) { notice('Selecione o ingrediente e a quantidade.'); return; }
      let lines = [];
      try { lines = JSON.parse(form.elements.lines.value || '[]'); } catch {}
      if (lines.some(l=>l.ingredient===ingredient)) { notice('Ingrediente já está na ficha.'); return; }
      lines.push({ingredient,quantity});
      form.elements.lines.value = JSON.stringify(lines);
      form.elements.quantity.value = '';
      renderRecipeLines(form);
    }
    if (flux && action==='recipe-clear') {
      const form = target.closest('form');
      form.elements.lines.value = '[]';
      renderRecipeLines(form);
    }
    if (flux && action==='matrix-period') {
      panels.setMatrixDays(Number(target.dataset.days));
      document.querySelectorAll('[data-action="matrix-period"]').forEach(b=>b.setAttribute('aria-pressed',String(b===target)));
      panels.refreshMatrix(document.querySelector('#matrix-panel')).catch(error=>notice(error.message));
    }
    if (flux && action==='ana-period') {
      panels.anaPeriod(target.dataset.period);
      const form = document.querySelector('[data-form="analytics"]');
      if (form) { form.elements.from.value = panels.anaState.from; form.elements.to.value = panels.anaState.to; }
      panels.refreshAnalytics(document.querySelector('#analytics-panel')).catch(error=>notice(error.message));
    }
    if (flux && action==='ana-page') {
      const page = Number(target.dataset.page);
      if (page>=1) { panels.anaState.page = page; panels.refreshAnalytics(document.querySelector('#analytics-panel')).catch(error=>notice(error.message)); }
    }
  } catch (error) { notice(error.message); }
});
if (flux) document.addEventListener('error',event=>{
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  if (image.matches('.flux-photo-view img')) {
    image.hidden = true;
    image.nextElementSibling.hidden = false;
  } else if (image.matches('.flux-photo-button img')) {
    image.hidden = true;
  }
},true);
if (flux) document.addEventListener('input',event=>{
  if (event.target.id==='kds-q') {
    const board = document.querySelector('#staff-kds');
    if (board) board.outerHTML = panels.kdsBoard(data,panels.kdsFilter(data));
    return;
  }
  if (event.target.id==='menu-search') {
    state.search = event.target.value;
    filterMenuBySearch(state.search);
  }
  const form = event.target.closest('[data-form="pos"]');
  if (form) operations.refreshPos(form,data,event.target.name==='channel');
});
document.addEventListener('change',event=>{
  if (flux && event.target.id==='kds-channel') {
    const board = document.querySelector('#staff-kds');
    if (board) board.outerHTML = panels.kdsBoard(data,panels.kdsFilter(data));
    return;
  }
  if (flux && event.target.id==='recipe-product') {
    panels.invState.product = Number(event.target.value);
    const panel = document.querySelector('#inventory-panel');
    if (panel) panels.refreshInventory(panel,data).catch(error=>notice(error.message));
    return;
  }
  if (event.target.id==='tracking-select') {
    const item = tracking.orders.find(order=>order.id===Number(event.target.value));
    if (item) void watchOrder(item);
    return;
  }
  if (event.target.id!=='table-filter') return;
  state.tableFilter = Number(event.target.value);
  updateOrderFilters();
  document.querySelector('#staff-orders').innerHTML = orders();
});
document.addEventListener('submit',async event=>{
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const kind = form.dataset.form, submit = form.querySelector('button:not([type=button])');
  const input = Object.fromEntries(new FormData(form));
  const errorText = form.querySelector('.error');
  submit.disabled = true; errorText.textContent = '';
  try {
    if (kind==='login') { await api('login',{...input,slug}); await refreshStaff(); }
    if (kind==='checkout') {
      const result = await api('orders',{...input,coupon:input.coupon||'',redeem:Math.round(Number(input.redeem||0)*100),
        unit:state.unit,channel:tableToken?'table':'delivery',tableToken,
        items:[...state.cart].map(([id,quantity])=>({id,quantity,choice:input['choice'+id]}))});
      const entry = {id:result.id,token:result.trackingToken || result.token};
      tracking.orders.unshift(entry);
      try { sessionStorage.setItem(trackingStorage(),JSON.stringify(tracking.orders)); } catch {}
      state.cart.clear();
      updateCount();
      renderMenu();
      modal.close();
      void watchOrder(entry,result);
      document.querySelector('#order-tracker').scrollIntoView();
      notice('Pedido #'+result.id+' recebido! Acompanhe o preparo aqui no cardápio.');
    }
    if (kind==='waiter') {
      const items = data.products.filter(p=>Number(input['p'+p.id])>0).map(p=>({id:p.id,quantity:Number(input['p'+p.id]),choice:input['choice'+p.id]}));
      const result = await api(staffPath('order'),{...input,items});
      state.tab='Pedidos'; await refreshStaff(); notice('Pedido #'+result.id+' recebido.');
    }
    if (kind==='pos') {
      const items = data.products.filter(p=>Number(input['p'+p.id])>0).map(p=>({id:p.id,quantity:Number(input['p'+p.id])}));
      const result = await api(staffPath('order'),{...input,items});
      state.tab=({delivery:'Delivery',counter:'Balcão',waiter:'Pedidos'})[result.channel];
      state.tableFilter=0; state.orderFilter='';
      await refreshStaff(); notice('Pedido #'+result.id+' registrado.');
      const printed = flux && data.orders.find(o=>o.id===result.id);
      if (printed) show({title:brand.name+' · Pedido #'+printed.id,content:operations.ticket(printed)});
    }
    if (kind==='payment' || kind==='cancel') {
      await api(staffPath(kind==='cancel'?'status':'payment'),{...input,status:'cancelled'});
      modal.close(); await refreshStaff();
      notice(kind==='cancel'?'Pedido cancelado.':'Recebimento registrado.');
    }
    if (kind==='finance') {
      operations.setFinanceFilters(input);
      await refreshStaff();
      document.querySelector('[data-form="finance"] button[type="submit"]')?.focus();
    }
    if (kind==='expense') {
      await api(staffPath('expense'),{description:input.description,amount:Math.round(Number(input.amount)*100)});
      await refreshStaff(); notice('Saída registrada.');
    }
    if (kind==='unit') { await api(staffPath('unit'),{...input,fee:Math.round(Number(input.fee)*100),salon:!!input.salon,delivery:!!input.delivery}); await refreshStaff(); notice('Unidade salva.'); }
    if (kind==='table') { await api(staffPath('table'),input); await refreshStaff(); notice('Mesa cadastrada.'); }
    if (kind==='banner') {
      const image = await readImage(input.image);
      await api(staffPath('banner'),{image,alt:input.alt}); await refreshStaff(); notice('Banner publicado.');
    }
    if (kind==='product') {
      const photo = await readImage(input.photo);
      await api(staffPath('product'),{...input,photo,removePhoto:!!input.removePhoto,price:Math.round(Number(input.price)*100),salon:!!input.salon,delivery:!!input.delivery});
      await refreshStaff(); notice('Produto salvo.');
    }
    if (flux && kind==='wa-sim') {
      await api(staffPath('simulator-message'),{text:input.text});
      panels.refreshAtendimento(document.querySelector('#atendimento-panel')).catch(()=>{});
    }
    if (flux && kind==='wa-reply') {
      await api(staffPath('conversation-reply'),{id:Number(input.id),text:input.text});
      panels.refreshAtendimento(document.querySelector('#atendimento-panel')).catch(()=>{});
      notice('Mensagem enviada no WhatsApp.');
    }
    if (flux && kind==='whatsapp') {
      await api(staffPath('panel'),{waToken:input.waToken,waVerifyToken:input.waVerifyToken,waAppSecret:input.waAppSecret,
        waPauseHours:Number(input.waPauseHours),waPersonality:input.waPersonality,waRules:input.waRules,
        aiBaseUrl:input.aiBaseUrl,aiKey:input.aiKey,aiModel:input.aiModel});
      await refreshStaff(); notice('Atendente de WhatsApp salvo.');
    }
    if (flux && kind==='panel') {
      await api(staffPath('panel'),{kdsTarget:Number(input.kdsTarget),tableWarn:Number(input.tableWarn),tableAlert:Number(input.tableAlert),
        kdsSound:!!input.kdsSound,kdsDelivered:!!input.kdsDelivered});
      await refreshStaff(); notice('Configurações do painel salvas.');
    }
    if (flux && kind==='move-table') {
      await api(staffPath('move-table'),{order:Number(input.order),table:Number(input.table)});
      modal.close(); await refreshStaff(); notice('Pedido movido de mesa.');
    }
    if (flux && kind==='cash-open' || flux && kind==='cash-move' || flux && kind==='cash-close') {
      await api(staffPath(kind),{...input,
        initial: input.initial!==undefined ? Math.round(Number(input.initial)*100) : undefined,
        amount: input.amount!==undefined ? Math.round(Number(input.amount)*100) : undefined,
        counted: input.counted!==undefined ? Math.round(Number(input.counted)*100) : undefined});
      panels.refreshCash(document.querySelector('#cash-panel')).catch(()=>{});
      notice(kind==='cash-open'?'Caixa aberto.':kind==='cash-close'?'Caixa fechado.':'Movimentação registrada.');
    }
    if (flux && kind==='ingredient') {
      await api(staffPath('ingredient'),{id:input.id?Number(input.id):undefined,name:input.name,measure:input.measure,
        cost:Math.round(Number(input.cost)*100),minStock:Number(input.minStock)||0});
      panels.refreshInventory(document.querySelector('#inventory-panel'),data).catch(()=>{});
      notice('Ingrediente salvo.');
    }
    if (flux && kind==='ingredient-remove') {
      await api(staffPath('ingredient'),{remove:true,id:Number(input.id)});
      modal.close();
      panels.refreshInventory(document.querySelector('#inventory-panel'),data).catch(()=>{});
      notice('Ingrediente removido.');
    }
    if (flux && kind==='stock-adjust') {
      await api(staffPath('stock'),{ingredient:Number(input.ingredient),delta:Number(input.delta),reason:input.reason});
      modal.close();
      panels.refreshInventory(document.querySelector('#inventory-panel'),data).catch(()=>{});
      notice('Estoque ajustado.');
    }
    if (flux && kind==='recipe') {
      let lines = [];
      try { lines = JSON.parse(input.lines || '[]'); } catch {}
      await api(staffPath('recipe'),{product:Number(input.product),lines});
      panels.refreshInventory(document.querySelector('#inventory-panel'),data).catch(()=>{});
      notice('Ficha técnica salva.');
    }
    if (flux && kind==='catalog-new') {
      await api(staffPath('catalog-save'),{name:input.name,category:input.category,description:input.description,
        price:Math.round(Number(input.price)*100)});
      panels.refreshCatalog(document.querySelector('#catalog-panel')).catch(()=>{});
      notice('Produto adicionado em todas as unidades.');
    }
    if (flux && kind==='catalog-row') {
      await api(staffPath('catalog-save'),{id:Number(input.id),name:input.name,category:input.category,description:input.description,
        price:input.price===''?null:Math.round(Number(input.price)*100),applyAll:!!input.applyAll});
      panels.refreshCatalog(document.querySelector('#catalog-panel')).catch(()=>{});
      notice('Produto atualizado na rede.');
    }
    if (flux && kind==='coupon') {
      await api(staffPath('coupon'),{id:input.id?Number(input.id):undefined,code:input.code,kind:input.kind,
        value:input.kind==='fixed'?Math.round(Number(input.value)*100):Number(input.value),
        minTotal:Math.round(Number(input.minTotal||0)*100),until:input.until||'',audience:input.audience||'all'});
      state.editCoupon=0; await refreshStaff(); notice('Cupom salvo.');
    }
    if (flux && kind==='customer') {
      await api(staffPath('customer'),{id:Number(input.id),name:input.name,birthday:input.birthday,notes:input.notes||''});
      modal.close();
      panels.refreshCustomers(document.querySelector('#customers-panel')).catch(()=>{});
      notice('Cliente salvo.');
    }
    if (flux && kind==='loyalty') {
      await api(staffPath('panel'),{loyalty:Number(input.loyalty),tierSilver:Math.round(Number(input.tierSilver||0)*100),tierGold:Math.round(Number(input.tierGold||0)*100)});
      panels.refreshCustomers(document.querySelector('#customers-panel')).catch(()=>{});
      notice('Fidelidade atualizada.');
    }
    if (flux && kind==='crm-message') {
      await api(staffPath('panel'),{crmMessage:input.crmMessage||''});
      panels.refreshCustomers(document.querySelector('#customers-panel')).catch(()=>{});
      notice('Mensagem de WhatsApp atualizada.');
    }
    if (flux && kind==='bill') {
      await api(staffPath('bill'),{id:input.id?Number(input.id):undefined,kind:input.kind,description:input.description,
        amount:Math.round(Number(input.amount)*100),due:input.due,category:input.category});
      panels.refreshFinance(document.querySelector('#finance-panel')).catch(()=>{});
      notice('Conta salva.');
    }
    if (flux && kind==='dre-period') {
      panels.fin.from=input.from; panels.fin.to=input.to;
      panels.refreshFinance(document.querySelector('#finance-panel')).catch(()=>{});
    }
    if (flux && kind==='supplier') {
      await api(staffPath('supplier'),{id:input.id?Number(input.id):undefined,name:input.name,contact:input.contact,phone:input.phone});
      panels.refreshPurchasing(document.querySelector('#purchasing-panel')).catch(()=>{});
      notice('Fornecedor salvo.');
    }
    if (flux && kind==='purchase') {
      let lines = [];
      try { lines = JSON.parse(input.lines || '[]'); } catch {}
      await api(staffPath('purchase'),{id:input.id?Number(input.id):undefined,supplier:Number(input.supplier)||null,
        notes:input.notes,items:lines.map(l=>({ingredient:l.ingredient,quantity:l.quantity,cost:Math.round(l.cost*100)}))});
      panels.refreshPurchasing(document.querySelector('#purchasing-panel')).catch(()=>{});
      notice('Compra salva.');
    }
    if (flux && kind==='driver') {
      await api(staffPath('driver'),{id:input.id?Number(input.id):undefined,name:input.name,phone:input.phone,active:!!input.active});
      panels.refreshDeliveries(document.querySelector('#deliveries-panel')).catch(()=>{});
      notice('Entregador salvo.');
    }
    if (flux && kind==='assign-driver') {
      await api(staffPath('assign-driver'),{order:Number(input.order),driver:Number(input.driver)||null,fee:Math.round(Number(input.fee||0)*100)});
      panels.refreshDeliveries(document.querySelector('#deliveries-panel')).catch(()=>{});
      notice('Entrega atribuída.');
    }
    if (flux && kind==='settlement') {
      panels.del.from=input.from; panels.del.to=input.to;
      panels.refreshDeliveries(document.querySelector('#deliveries-panel')).catch(()=>{});
    }
    if (flux && kind==='reservation') {
      await api(staffPath('reservation'),{id:input.id?Number(input.id):undefined,customer:input.customer,phone:input.phone,
        party:Number(input.party),starts:input.starts,tableId:Number(input.tableId)||null,notes:input.notes});
      panels.refreshReservations(document.querySelector('#reservations-panel')).catch(()=>{});
      notice('Reserva salva.');
    }
    if (flux && kind==='reservation-day') {
      panels.resv.day=input.day;
      panels.refreshReservations(document.querySelector('#reservations-panel')).catch(()=>{});
    }
    if (flux && kind==='waiter') {
      await api(staffPath('waiter'),{id:input.id?Number(input.id):undefined,name:input.name,active:!!input.active,commission:Number(input.commission||0)});
      await refreshStaff();
      notice('Garçom salvo.');
    }
    if (flux && kind==='commissions') {
      panels.teamState.from=input.from; panels.teamState.to=input.to;
      panels.refreshTeam(document.querySelector('#team-panel')).catch(()=>{});
    }
    if (flux && kind==='analytics') {
      panels.setAnalytics(input);
      panels.refreshAnalytics(document.querySelector('#analytics-panel')).catch(()=>{});
    }
  } catch(error) { errorText.textContent = error.message; }
  finally { submit.disabled = false; }
});
async function start() {
  if (staff) document.body.classList.add('admin-page');
  if (staff) {
    try { await refreshStaff(); } catch(error) { if ([401,403].includes(error.status)) await login(); else throw error; }
    setInterval(()=>{ if (slug && (porto || soundEnabled || pollTabs.includes(state.tab)) && document.querySelector('#staff-content')) refreshStaff(true).catch(()=>{}); },2200);
  } else if (slug || tableToken || state.unit) {
    await loadMenu();
    if (!subpage && !tableToken) { location.replace(unitPath(data.unit,data.unit.salon?'cardapio':'delivery')); return; }
    storefront();
    try { tracking.orders = JSON.parse(sessionStorage.getItem(trackingStorage()) || '[]'); } catch {}
    if (tracking.orders.length) void watchOrder(tracking.orders[0]);
  } else {
    const {units} = await api('units');
    if (roster) {
      document.title = 'Unidades | '+brandName;
      main.innerHTML = '<div class="cream locations-page"><section class="section"><div class="section-head">'+heading(brand.name,'Escolha sua unidade')+'</div>'+unitCards(units)+'</section></div>';
    } else landing(units);
  }
}
start().catch(error=>{ main.innerHTML='<section class="section compact"><p class="error">'+escape(error.message)+'</p><a class="button outline" href="/">Voltar ao início</a></section>'; });
