import { paymentNames } from './ops.js';

const measures = ['un','g','kg','ml','l'];
const dayFmt = new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit'});
const timeFmt = new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'});
const minutesOf = created => Math.max(0,Math.floor((Date.now()-Date.parse(created.replace(' ','T')+'Z'))/60000));
const elapsed = minutes => minutes<1 ? 'agora' : minutes<60 ? minutes+' min' : Math.floor(minutes/60)+'h'+String(minutes%60).padStart(2,'0');

export function createPanels({escape,attr,brl,button,opt,field,dateLabel,channels,statuses,api,staffPath,notice}) {
  const inv = {product:0};
  const ana = {from:'',to:'',category:'',shift:'all',shiftFrom:18,shiftTo:23,target:20,page:1};
  const localISO = date => date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');

  // ---------- KDS ----------
  const kdsFlow = order => order.channel==='delivery' ? ['received','preparing','ready','dispatch'] : ['received','preparing','ready'];
  const kdsNext = {received:['preparing','Iniciar preparo'],preparing:['ready','Pronto'],ready:['dispatch','Saiu p/ entrega'],dispatch:['delivered','Entregue']};
  function kdsCard(order, target) {
    const mins = minutesOf(order.created);
    const tone = order.status==='received' || order.status==='preparing' ? (mins>target ? 'alert' : mins>target/2 ? 'warn' : '') : '';
    const flow = kdsFlow(order);
    const next = order.channel==='delivery' && order.status==='ready' ? kdsNext.ready :
      order.status==='dispatch' ? kdsNext.dispatch : kdsNext[order.status];
    const items = order.items.map(i=>'<li><b>'+i.quantity+'×</b> '+escape(i.name)+'</li>').join('');
    return '<article class="kds-card '+tone+'"><header><strong>#'+order.id+'</strong>'+
      '<span class="kds-time">'+elapsed(mins)+'</span></header>'+
      '<p class="kds-where">'+escape(channels[order.channel]||({counter:'Balcão',dispatch:'Entrega'})[order.channel]||order.channel)+(order.table_label?' · Mesa '+escape(order.table_label):'')+'</p>'+
      '<p class="kds-customer">'+escape(order.customer)+'</p><ul>'+items+'</ul>'+
      (order.notes?'<p class="kds-notes">'+escape(order.notes)+'</p>':'')+
      (next?button(next[1],'status','data-id="'+order.id+'" data-status="'+next[0]+'"','mini kds-advance'):'')+'</article>';
  }
  function kds(data, filter={channel:'all',q:''}) {
    const panel = data.panel || {kdsTarget:20,kdsDelivered:false};
    const match = o => (filter.channel==='all' ||
        (filter.channel==='tables' ? ['table','waiter'].includes(o.channel) : o.channel===filter.channel)) &&
      (!filter.q || (o.customer+' #'+o.id+' '+(o.table_label||'')).toLowerCase().includes(filter.q.toLowerCase()));
    const open = data.orders.filter(o=>!['delivered','cancelled'].includes(o.status) && match(o));
    const cols = [
      ['received','Recebidos'],['preparing','Em preparo'],['ready','Prontos'],
      ...(data.unit.delivery?[['dispatch','Em rota']]:[])
    ].map(([status,label])=>({status,label,orders:open.filter(o=>o.status===status)}));
    if (panel.kdsDelivered) cols.push({status:'delivered',label:'Entregues',
      orders:data.orders.filter(o=>o.status==='delivered' && match(o)).slice(0,10)});
    return '<div class="kds-filters row"><label>Canal<select id="kds-channel">'+
      opt('all','Todos',filter.channel)+opt('tables','Mesas',filter.channel)+opt('counter','Balcão',filter.channel)+
      (data.unit.delivery?opt('delivery','Delivery',filter.channel):'')+'</select></label>'+
      field('Buscar','kds-q',filter.q,'type="search" id="kds-q" placeholder="Cliente, mesa ou nº do pedido"')+
      '<span class="pill">Meta '+panel.kdsTarget+' min</span></div>'+kdsBoard(data,filter);
  }
  function kdsBoard(data, filter={channel:'all',q:''}) {
    const panel = data.panel || {kdsTarget:20,kdsDelivered:false};
    const match = o => (filter.channel==='all' ||
        (filter.channel==='tables' ? ['table','waiter'].includes(o.channel) : o.channel===filter.channel)) &&
      (!filter.q || (o.customer+' #'+o.id+' '+(o.table_label||'')).toLowerCase().includes(filter.q.toLowerCase()));
    const open = data.orders.filter(o=>!['delivered','cancelled'].includes(o.status) && match(o));
    const cols = [
      ['received','Recebidos'],['preparing','Em preparo'],['ready','Prontos'],
      ...(data.unit.delivery?[['dispatch','Em rota']]:[])
    ].map(([status,label])=>({status,label,orders:open.filter(o=>o.status===status)}));
    if (panel.kdsDelivered) cols.push({status:'delivered',label:'Entregues',
      orders:data.orders.filter(o=>o.status==='delivered' && match(o)).slice(0,10)});
    return '<div class="kds-board" id="staff-kds">'+cols.map(col=>'<section class="kds-column"><h3>'+col.label+
      ' <span class="kds-count">'+col.orders.length+'</span></h3>'+
      (col.orders.length?col.orders.map(o=>kdsCard(o,panel.kdsTarget)).join(''):'<p class="kds-empty">Vazio</p>')+'</section>').join('')+'</div>';
  }

  // ---------- Mesas ----------
  function tableMap(data) {
    const panel = data.panel || {tableWarn:30,tableAlert:60};
    const cards = data.tables.map(t=>{
      const st = (data.tableStatus||{})[t.id] || {open:0,lastMinutes:null};
      const tone = !t.active ? 'off' : st.open===0 ? 'free' :
        st.lastMinutes===null ? 'ok' : st.lastMinutes>=panel.tableAlert ? 'alert' : st.lastMinutes>=panel.tableWarn ? 'warn' : 'ok';
      const label = !t.active ? 'Desativada' : st.open===0 ? 'Livre' :
        st.open+' pedido(s) · último há '+elapsed(st.lastMinutes??0);
      const openOrders = data.orders.filter(o=>o.table_id===t.id && !['delivered','cancelled'].includes(o.status));
      return '<article class="table-card '+tone+'"><header><strong>Mesa '+escape(t.label)+'</strong>'+
        '<span class="table-dot" aria-hidden="true"></span></header><p>'+label+'</p>'+
        (openOrders.length?'<ul class="table-orders">'+openOrders.map(o=>'<li>#'+o.id+' · '+escape(o.customer)+' · '+brl(o.total)+
          ' '+button('Trocar mesa','move-table','data-id="'+o.id+'"','outline mini')+'</li>').join('')+'</ul>':'')+
        '<div class="row">'+(t.active?button('QR Code','qr','data-id="'+t.id+'"','outline mini'):'')+
        button(t.active?'Desativar':'Ativar','table-toggle','data-id="'+t.id+'"','outline mini')+'</div></article>';
    }).join('');
    const legend = '<div class="row table-legend"><span><i class="table-dot free"></i>Livre</span>'+
      '<span><i class="table-dot ok"></i>Em atendimento</span>'+
      '<span><i class="table-dot warn"></i>'+panel.tableWarn+'+ min sem pedir</span>'+
      '<span><i class="table-dot alert"></i>'+panel.tableAlert+'+ min sem pedir</span></div>';
    return '<div id="tables-map-wrap">'+legend+'<div class="table-grid" id="tables-map">'+cards+'</div></div>';
  }

  // ---------- Caixa ----------
  function cash() {
    return '<div id="cash-panel" class="stack"><p class="subtle">Carregando caixa…</p></div>';
  }
  async function refreshCash(el) {
    const c = await api(staffPath('cash'));
    const money = v => brl(v||0);
    const diff = (s,t) => s.counted===null ? '' : (s.counted - t.expectedCash);
    let html = '';
    if (!c.open) {
      html += '<section class="panel cash-status closed"><h3>Caixa fechado</h3>'+
        '<p class="subtle">Abra o caixa para vincular os recebimentos ao turno.</p>'+
        '<form data-form="cash-open" class="cash-form">'+field('Fundo de caixa (R$)','initial','0','type="number" min="0" step="0.01" required')+
        field('Operador','operator','','maxlength="80"')+'<button class="button">Abrir caixa</button><p class="error" role="alert"></p></form></section>';
    } else {
      const s = c.open, t = c.totals;
      html += '<section class="panel cash-status open"><div class="row bar"><h3>Caixa aberto · #'+s.id+'</h3>'+
        '<span class="pill">Desde '+dateLabel(s.opened)+(s.opened_by?' · '+escape(s.opened_by):'')+'</span></div>'+
        '<div class="grid finance">'+
        '<div><span>Fundo inicial</span><strong>'+money(s.initial)+'</strong></div>'+
        Object.entries(paymentNames).map(([m,label])=>'<div><span>'+label+'</span><strong>'+money(t.byMethod[m]?.total)+'</strong></div>').join('')+
        '<div><span>Total recebido</span><strong>'+money(t.total)+'</strong></div></div>'+
        '<p class="subtle">Dinheiro esperado em gaveta: <strong>'+money(t.expectedCash)+'</strong>'+
        (t.sangria?' · Sangrias: '+money(t.sangria):'')+(t.suprimento?' · Suprimentos: '+money(t.suprimento):'')+'</p>'+
        '<div class="split"><form class="panel" data-form="cash-move"><h3>Sangria / suprimento</h3>'+
        '<label>Tipo<select name="kind">'+opt('sangria','Sangria (retirada)')+opt('suprimento','Suprimento (reforço)')+'</select></label>'+
        field('Valor (R$)','amount','','type="number" min="0.01" step="0.01" required')+
        field('Motivo','note','','maxlength="160"')+'<button class="button">Registrar</button><p class="error" role="alert"></p></form>'+
        '<form class="panel" data-form="cash-close"><h3>Fechar caixa</h3>'+
        '<p class="subtle">Esperado em dinheiro: <strong>'+money(t.expectedCash)+'</strong></p>'+
        field('Dinheiro contado (R$)','counted','','type="number" min="0" step="0.01" required')+
        field('Operador','operator','','maxlength="80"')+
        field('Observações','note','','maxlength="300"')+
        '<button class="button">Fechar caixa</button><p class="error" role="alert"></p></form></div></section>';
    }
    html += '<section class="panel"><h3>Últimos fechamentos</h3>'+(c.history.length?
      '<div class="table-scroll"><table class="data-table"><thead><tr><th>Caixa</th><th>Abertura</th><th>Fechamento</th><th>Vendas</th><th>Esperado (dinheiro)</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>'+
      c.history.map(s=>{
        const t = c.historyTotals[s.id], d = diff(s,t);
        return '<tr><td>#'+s.id+'</td><td>'+dateLabel(s.opened)+'</td><td>'+dateLabel(s.closed)+'</td><td>'+money(t.total)+'</td>'+
          '<td>'+money(t.expectedCash)+'</td><td>'+(s.counted===null?'—':money(s.counted))+'</td>'+
          '<td class="'+(d<0?'neg':d>0?'pos':'')+'">'+(s.counted===null?'—':money(d))+'</td></tr>';
      }).join('')+'</tbody></table></div>':'<p>Nenhum caixa fechado ainda.</p>')+'</section>';
    el.innerHTML = html;
  }

  // ---------- Estoque + CMV ----------
  function inventory() {
    return '<div id="inventory-panel" class="stack"><p class="subtle">Carregando estoque…</p></div>';
  }
  const recipeCost = (lines=[]) => lines.reduce((n,l)=>n+l.quantity*l.cost,0);
  async function refreshInventory(el, data) {
    const result = await api(staffPath('inventory'));
    const low = result.ingredients.filter(i=>i.stock<=i.min_stock);
    const products = data.catalog.filter(p=>data.products.some(l=>l.id===p.id));
    if (!inv.product || !products.some(p=>p.id===inv.product)) inv.product = products[0]?.id || 0;
    const product = products.find(p=>p.id===inv.product);
    const listing = product && data.products.find(l=>l.id===product.id);
    const lines = result.recipes[inv.product] || [];
    const cost = recipeCost(lines);
    el.innerHTML =
      (low.length?'<section class="panel stock-alert"><h3>Estoque baixo</h3>'+
        low.map(i=>'<div class="line"><span>'+escape(i.name)+'</span><strong>'+i.stock+' '+i.measure+' (mín. '+i.min_stock+')</strong></div>').join('')+'</section>':'')+
      '<div class="split"><section class="panel"><h3>Ingredientes</h3>'+
      (result.ingredients.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Ingrediente</th><th>Custo</th><th>Estoque</th><th></th></tr></thead><tbody>'+
        result.ingredients.map(i=>'<tr class="'+(i.stock<=i.min_stock?'low':'')+'"><td>'+escape(i.name)+'</td>'+
          '<td>'+brl(i.cost)+'/'+i.measure+'</td><td>'+i.stock+' '+i.measure+'</td>'+
          '<td class="row">'+button('Ajustar','stock-adjust','data-id="'+i.id+'"','outline mini')+
          button('Editar','ingredient-edit','data-id="'+i.id+'"','outline mini')+
          button('Remover','ingredient-remove','data-id="'+i.id+'"','outline mini')+'</td></tr>').join('')+
        '</tbody></table></div>':'<p>Cadastre o primeiro ingrediente.</p>')+'</section>'+
      '<form class="panel" data-form="ingredient"><h3 id="ingredient-form-title">Novo ingrediente</h3>'+
      '<input type="hidden" name="id" value="">'+field('Nome','name','','required maxlength="80"')+
      '<label>Unidade<select name="measure">'+measures.map(m=>opt(m,m)).join('')+'</select></label>'+
      field('Custo por unidade (R$)','cost','','type="number" min="0" step="0.01" required')+
      field('Estoque mínimo','minStock','0','type="number" min="0" step="0.01"')+
      '<button class="button">Salvar ingrediente</button><p class="error" role="alert"></p></form></div>'+
      '<section class="panel"><h3>Ficha técnica (CMV por prato)</h3>'+
      '<label>Prato<select id="recipe-product">'+products.map(p=>opt(p.id,p.name,inv.product)).join('')+'</select></label>'+
      (product?'<p class="subtle">Preço de venda: '+brl(listing?.price||0)+' · Custo da ficha: <strong>'+brl(cost)+'</strong> · Margem: <strong>'+brl((listing?.price||0)-cost)+'</strong></p>'+
      '<form data-form="recipe"><input type="hidden" name="product" value="'+product.id+'">'+
      '<input type="hidden" name="lines" value=\''+attr(JSON.stringify(lines.map(l=>({ingredient:l.ingredient,quantity:l.quantity}))))+'\'>'+
      '<div id="recipe-lines">'+(lines.length?lines.map((l,n)=>'<div class="line"><span>'+l.quantity+' '+l.measure+' · '+escape(l.ingredient_name)+'</span><strong>'+brl(l.quantity*l.cost)+'</strong></div>').join(''):'<p class="subtle">Sem ingredientes na ficha.</p>')+'</div>'+
      '<div class="row recipe-add"><label>Ingrediente<select name="ingredient">'+result.ingredients.map(i=>opt(i.id,i.name+' ('+i.measure+')')).join('')+'</select></label>'+
      field('Quantidade','quantity','','type="number" min="0.001" step="0.001" required')+'</div>'+
      '<div class="row">'+button('Adicionar à ficha','recipe-add','','outline mini')+button('Limpar ficha','recipe-clear','','outline mini')+
      '<button class="button mini">Salvar ficha</button></div><p class="error" role="alert"></p></form>':'<p>Cadastre um produto no cardápio.</p>')+'</section>';
    el.dataset.ingredients = JSON.stringify(result.ingredients.map(i=>({id:i.id,name:i.name,measure:i.measure,cost:i.cost,minStock:i.min_stock})));
    el.dataset.recipe = JSON.stringify(lines.map(l=>({ingredient:l.ingredient,quantity:l.quantity})));
  }

  // ---------- Análise ----------
  function analytics(data) {
    const today = localISO(new Date());
    ana.from = ana.from || today; ana.to = ana.to || today; ana.target = data.panel?.kdsTarget || 20;
    const categories = [...new Set(data.catalog.map(p=>p.category).filter(Boolean))];
    const quick = [['today','Hoje'],['7','7 dias'],['30','30 dias'],['90','90 dias']];
    return '<div class="panel ana-filters"><div class="row ana-quick">'+quick.map(([k,l])=>
        button(l,'ana-period','data-period="'+k+'"','outline mini')).join('')+'</div>'+
      '<form data-form="analytics" class="row ana-form">'+field('De','from',ana.from,'type="date" required')+
      field('Até','to',ana.to,'type="date" required')+
      '<label>Categoria<select name="category">'+opt('','Todas',ana.category)+categories.map(c=>opt(c,c,ana.category)).join('')+'</select></label>'+
      '<label>Horário<select name="shift">'+opt('all','Todos',ana.shift)+opt('lunch','Almoço (11h–17h)',ana.shift)+
      opt('night','Noite (17h–00h)',ana.shift)+opt('dawn','Madrugada (00h–06h)',ana.shift)+opt('custom','Personalizado',ana.shift)+'</select></label>'+
      field('Meta fila/preparo (min)','target',ana.target,'type="number" min="1" max="180"')+
      '<button class="button">Aplicar</button><p class="error" role="alert"></p></form></div>'+
      '<div id="analytics-panel" class="stack"><p class="subtle">Carregando análise…</p></div>';
  }
  const anaQuery = extra => staffPath('analytics')+'&from='+ana.from+'&to='+ana.to+'&tz='+new Date().getTimezoneOffset()+
    '&target='+ana.target+(ana.category?'&category='+encodeURIComponent(ana.category):'')+
    (ana.shift!=='all'?'&shift='+ana.shift:'')+(extra||'');
  const growth = (now,prev) => !prev ? '<span class="subtle">sem base</span>' :
    '<span class="'+(now>=prev?'pos':'neg')+'">'+((now-prev)/prev*100).toFixed(1).replace('.',',')+'%</span>';
  async function refreshAnalytics(el) {
    const r = await api(anaQuery('&page='+ana.page));
    const k = r.kpis;
    const maxDay = Math.max(1,...r.daily.map(d=>Math.max(d.sales,d.prevSales)));
    const bars = r.daily.map(d=>'<div class="ana-bar" title="'+d.date+': '+brl(d.sales)+' (anterior: '+brl(d.prevSales)+')">'+
      '<i style="height:'+Math.round(d.sales/maxDay*100)+'%"></i><b style="height:'+Math.round(d.prevSales/maxDay*100)+'%"></b>'+
      '<span>'+dayFmt.format(new Date(d.date+'T12:00:00'))+'</span></div>').join('');
    const maxHeat = Math.max(1,...r.heat.flat());
    const weekdays = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
    const heat = '<table class="ana-heat"><thead><tr><th></th>'+Array.from({length:24},(_,h)=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+
      r.heat.map((row,d)=>'<tr><th>'+weekdays[d]+'</th>'+row.map(v=>'<td class="h'+(v===0?0:Math.ceil(v/maxHeat*4))+'" title="'+weekdays[d]+': '+v+' pedidos">'+(v||'')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    const stat = (label,s)=>'<div><span>'+label+'</span><strong>'+(s.n?s.avg+' min':'—')+'</strong>'+
      '<small>'+(s.n?('med '+s.median+' · p90 '+s.p90+' · n='+s.n):'sem amostras')+'</small></div>';
    const t = r.times;
    el.innerHTML =
      '<section class="panel"><h3>Visão geral <span class="subtle">'+r.range.from+' → '+r.range.to+' vs período anterior</span></h3>'+
      '<div class="grid finance">'+
      '<div><span>Vendas de itens</span><strong>'+brl(k.sales)+'</strong><small>'+growth(k.sales,k.prevSales)+'</small></div>'+
      '<div><span>Pedidos entregues</span><strong>'+k.orders+'</strong><small>'+growth(k.orders,k.prevOrders)+'</small></div>'+
      '<div><span>Ticket médio</span><strong>'+brl(k.ticket)+'</strong><small>'+growth(k.ticket,k.prevTicket)+'</small></div>'+
      '<div><span>Cancelamento</span><strong>'+(k.cancelRate*100).toFixed(1).replace('.',',')+'%</strong><small>'+k.cancelled+' de '+k.received+'</small></div>'+
      '<div><span>CMV</span><strong>'+brl(k.cmv)+'</strong><small>'+(k.sales?(k.cmv/k.sales*100).toFixed(1).replace('.',',')+'% das vendas':'—')+'</small></div>'+
      '<div><span>Margem</span><strong>'+brl(k.margin)+'</strong><small>'+growth(k.margin,k.prevSales?k.prevSales:null)+'</small></div>'+
      (r.fees?'<div><span>Taxas de entrega</span><strong>'+brl(r.fees.total)+'</strong><small>'+r.fees.count+' pedidos</small></div>':'')+
      '</div><div class="row ana-export">'+['summary','ranking','orders'].map(kind=>
        '<a class="button outline mini" href="/api/'+anaQuery('&csv='+kind)+'">CSV '+({summary:'resumo',ranking:'ranking',orders:'pedidos'})[kind]+'</a>').join('')+'</div></section>'+
      '<section class="panel"><h3>Vendas por dia</h3><div class="ana-chart">'+bars+'</div>'+
      '<p class="subtle">Barra cheia: período atual · contorno: período anterior</p></section>'+
      '<div class="split"><section class="panel"><h3>Tempos da operação</h3><div class="grid finance">'+
      stat('Fila (receber → preparo)',t.queue)+stat('Preparo',t.prep)+stat('Espera p/ entrega',t.delivery)+
      '<div><span>Acima da meta</span><strong>'+t.aboveTarget+'</strong><small>amostras > '+ana.target+' min</small></div></div></section>'+
      '<section class="panel"><h3>Movimento por dia e hora</h3><div class="table-scroll">'+heat+'</div></section></div>'+
      '<section class="panel"><h3>Ranking de produtos</h3>'+(r.ranking.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Produto</th><th>Un.</th><th>Vendido</th><th>CMV</th><th>Margem</th><th>Canc.</th></tr></thead><tbody>'+
      r.ranking.map(p=>'<tr><td>'+escape(p.name)+'</td><td>'+p.quantity+'</td><td>'+brl(p.value)+'</td><td>'+brl(p.cost)+'</td><td>'+brl(p.margin)+'</td><td>'+p.cancelled+'</td></tr>').join('')+
      '</tbody></table></div>':'<p>Sem vendas no período.</p>')+'</section>'+
      '<section class="panel"><h3>Histórico de pedidos</h3>'+(r.history.orders.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>#</th><th>Data</th><th>Canal</th><th>Cliente</th><th>Situação</th><th>Total</th></tr></thead><tbody>'+
      r.history.orders.map(o=>'<tr><td>'+o.id+'</td><td>'+timeFmt.format(new Date(o.created.replace(' ','T')+'Z'))+' '+dayFmt.format(new Date(o.created.replace(' ','T')+'Z'))+'</td>'+
        '<td>'+escape(channels[o.channel]||({counter:'Balcão'})[o.channel]||o.channel)+'</td><td>'+escape(o.customer)+'</td><td>'+escape(statuses[o.status]||o.status)+'</td><td>'+brl(o.total)+'</td></tr>').join('')+
      '</tbody></table></div>':'<p>Nenhum pedido no período.</p>')+
      (r.history.pages>1?'<div class="row ana-pages">'+button('← Anterior','ana-page','data-page="'+(ana.page-1)+'"','outline mini'+(ana.page<=1?' disabled':''))+
        '<span>Página '+r.history.page+' de '+r.history.pages+'</span>'+
        button('Próxima →','ana-page','data-page="'+(ana.page+1)+'"','outline mini'+(ana.page>=r.history.pages?' disabled':''))+'</div>':'')+'</section>';
  }

      // ---------- Matriz ----------
  let matrixDays = 0;
  function matrix() {
    const quick = [[0,'Hoje'],[6,'7 dias'],[29,'30 dias'],[89,'90 dias']];
    return '<div class="panel ana-filters"><div class="row ana-quick">'+quick.map(([d,l])=>
      button(l,'matrix-period','data-days="'+d+'" aria-pressed="'+(d===matrixDays)+'"','outline mini')).join('')+'</div></div>'+
      '<div id="matrix-panel" class="stack"><p class="subtle">Carregando visão matriz…</p></div>';
  }
  async function refreshMatrix(el) {
    const to = localISO(new Date());
    const from = localISO(new Date(Date.now()-matrixDays*864e5));
    const r = await api(staffPath('matrix')+'&from='+from+'&to='+to+'&tz='+new Date().getTimezoneOffset());
    const t = r.totals;
    const pct = v => (v*100).toFixed(1).replace('.',',')+'%';
    const maxDay = Math.max(1,...r.daily.map(d=>d.sales));
    const bars = r.daily.map(d=>'<div class="ana-bar" title="'+d.date+': '+brl(d.sales)+'">'+
      '<i style="height:'+Math.round(d.sales/maxDay*100)+'%"></i>'+
      '<span>'+dayFmt.format(new Date(d.date+'T12:00:00'))+'</span></div>').join('');
    el.innerHTML =
      '<section class="panel"><h3>Rede consolidada <span class="subtle">'+r.range.from+' → '+r.range.to+'</span></h3>'+
      '<div class="grid finance">'+
      '<div><span>Faturamento</span><strong>'+brl(t.sales)+'</strong><small>'+t.orders+' pedidos</small></div>'+
      '<div><span>Ticket médio</span><strong>'+brl(t.ticket)+'</strong><small>rede</small></div>'+
      '<div><span>CMV</span><strong>'+brl(t.cmv)+'</strong><small>'+(t.sales?pct(t.cmv/t.sales)+' das vendas':'—')+'</small></div>'+
      '<div><span>Margem</span><strong>'+brl(t.margin)+'</strong><small>após CMV</small></div>'+
      '<div><span>Despesas</span><strong>'+brl(t.expenses)+'</strong><small>no período</small></div>'+
      '<div><span>Cancelamento</span><strong>'+pct(t.cancelRate)+'</strong><small>'+t.cancelled+' de '+t.received+'</small></div>'+
      '</div></section>'+
      '<section class="panel"><h3>Unidades no período</h3>'+(r.units.length?'<div class="table-scroll"><table class="data-table"><thead><tr><th>Unidade</th><th>Pedidos</th><th>Faturamento</th><th>Ticket</th><th>CMV</th><th>Margem</th><th>Despesas</th><th>Canc.</th><th>Caixa</th></tr></thead><tbody>'+
      r.units.map(u=>'<tr><td>'+escape(u.name)+'</td><td>'+u.orders+'</td><td>'+brl(u.sales)+'</td><td>'+brl(u.ticket)+'</td><td>'+brl(u.cmv)+'</td><td>'+brl(u.margin)+'</td><td>'+brl(u.expenses)+'</td><td>'+(u.cancelRate*100).toFixed(0)+'%</td><td>'+(u.cashOpen?'<span class="pos">aberto</span>':'<span class="subtle">fechado</span>')+'</td></tr>').join('')+
      '</tbody></table></div>':'<p>Nenhuma unidade cadastrada.</p>')+'</section>'+
      '<section class="panel"><h3>Faturamento da rede por dia</h3><div class="ana-chart">'+bars+'</div></section>';
  }

  // ---------- Catálogo central ----------
  function catalog() {
    return '<div id="catalog-panel" class="stack"><p class="subtle">Carregando catálogo…</p></div>';
  }
  async function refreshCatalog(el) {
    const r = await api(staffPath('catalog'));
    el.innerHTML =
      '<section class="panel"><h3>Novo produto para toda a rede</h3>'+
      '<form data-form="catalog-new" class="row ana-form">'+field('Nome','name','','required maxlength="120"')+
      field('Categoria','category','','maxlength="60"')+field('Descrição','description','','maxlength="300"')+
      field('Preço (R$)','price','','type="number" min="0" step="0.01" required')+
      '<button class="button">Adicionar em todas as unidades</button><p class="error" role="alert"></p></form></section>'+
      '<section class="panel"><h3>Produtos da rede <span class="subtle">'+r.units.length+' unidades</span></h3>'+(r.products.length?'<div class="table-scroll"><table class="data-table catalog-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Preço (R$)</th><th>Unidades</th><th></th></tr></thead><tbody>'+
      r.products.map(p=>'<tr><td colspan="5" class="catalog-cell"><form data-form="catalog-row" class="row catalog-edit">'+
        '<input type="hidden" name="id" value="'+p.id+'">'+
        '<input name="name" value="'+attr(p.name)+'" required maxlength="120" title="Nome do produto">'+
        '<input name="category" value="'+attr(p.category)+'" maxlength="60" title="Categoria">'+
        '<input name="description" value="'+attr(p.description)+'" maxlength="300" placeholder="Descrição" title="Descrição">'+
        '<input name="price" type="number" min="0" step="0.01" value="'+(p.maxPrice===null?'':(p.maxPrice/100).toFixed(2))+'" title="Preço em R$">'+
        '<span class="subtle">'+p.units+' un.</span>'+
        '<label class="subtle" title="Aplicar o preço em todas as unidades"><input type="checkbox" name="applyAll" checked> preço p/ todas</label>'+
        '<button class="button mini">Salvar</button><p class="error" role="alert"></p></form></td></tr>').join('')+
      '</tbody></table></div>':'<p>Nenhum produto cadastrado.</p>')+'</section>';
  }

  return {
    kds, kdsBoard, tableMap, cash, refreshCash, inventory, refreshInventory, analytics, refreshAnalytics,
    matrix, refreshMatrix, catalog, refreshCatalog,
    setMatrixDays(days) { matrixDays = days; },
    anaState: ana, anaQuery, invState: inv,
    anaPeriod(key) {
      const now = new Date();
      if (key==='today') ana.from = ana.to = localISO(now);
      else { ana.from = localISO(new Date(now.getTime()-(Number(key)-1)*864e5)); ana.to = localISO(now); }
      ana.page = 1;
    },
    setAnalytics(input) {
      if (input.from>input.to) throw new Error('A data inicial deve vir antes da data final.');
      Object.assign(ana,{from:input.from,to:input.to,category:input.category,shift:input.shift,
        target:Number(input.target)||20,page:1});
    },
    kdsFilter(data) {
  return {channel:document.querySelector('#kds-channel')?.value||'all', q:document.querySelector('#kds-q')?.value||''};
    }
  };
}
