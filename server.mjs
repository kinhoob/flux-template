import { createServer } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createClient } from '@libsql/client/web';
import { brand } from './public/brand.mjs';
import { starterMenu } from './menu.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const config = key => process.env['FLUX_'+key];
const hosted = process.env.VERCEL === '1';
const databaseUrl = config('DATABASE_URL') || process.env.TURSO_DATABASE_URL;
const authToken = config('AUTH_TOKEN') || process.env.TURSO_AUTH_TOKEN;
if (hosted && (!databaseUrl || !authToken)) throw Error('Conecte o banco Turso ao projeto.');
const remote = databaseUrl ? createClient({url:databaseUrl,authToken}) : null;
const databasePath = config('DB');
if (!remote && !databasePath) mkdirSync(join(root,'data'),{recursive:true});
const local = remote ? null : new DatabaseSync(databasePath || join(root,'data','flux.sqlite'));
local?.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
const connection = new AsyncLocalStorage();
let localQueue = Promise.resolve();

async function execute(query,args,method) {
  const active = connection.getStore();
  if (remote) {
    const result = await (active || remote).execute({sql:query,args});
    if (method==='all') return result.rows;
    if (method==='get') return result.rows[0];
    return {changes:result.rowsAffected,lastInsertRowid:result.lastInsertRowid===undefined?undefined:Number(result.lastInsertRowid)};
  }
  if (!active) {
    let pending;
    do { pending = localQueue; await pending; } while (pending!==localQueue);
  }
  return local.prepare(query)[method](...args);
}
const sql = query => ({
  all:(...args)=>execute(query,args,'all'),
  get:(...args)=>execute(query,args,'get'),
  run:(...args)=>execute(query,args,'run')
});
async function exec(query) {
  if (remote) return (connection.getStore() || remote).executeMultiple(query);
  return local.exec(query);
}
async function transaction(work) {
  if (remote) {
    const tx = await remote.transaction('write');
    try { const result = await connection.run(tx,work); await tx.commit(); return result; }
    finally { tx.close(); }
  }
  const queued = localQueue;
  let release;
  localQueue = new Promise(resolve=>{release=resolve;});
  await queued;
  try {
    local.exec('BEGIN IMMEDIATE');
    try { const result = await connection.run(true,work); local.exec('COMMIT'); return result; }
    catch (error) { local.exec('ROLLBACK'); throw error; }
  } finally { release(); }
}
await transaction(async () => {
await exec(`
  CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS units (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, address TEXT NOT NULL DEFAULT '',
    hours TEXT NOT NULL DEFAULT '', delivery INTEGER NOT NULL DEFAULT 1,
    fee INTEGER NOT NULL DEFAULT 0, ifood TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, image TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS unit_banners (
    id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES units(id), mime TEXT NOT NULL, image BLOB NOT NULL, alt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS product_images (
    id TEXT PRIMARY KEY, mime TEXT NOT NULL, image BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS listings (
    unit INTEGER REFERENCES units(id), product INTEGER REFERENCES products(id), price INTEGER NOT NULL,
    salon INTEGER NOT NULL, delivery INTEGER NOT NULL, PRIMARY KEY(unit,product)
  );
  CREATE TABLE IF NOT EXISTS tables (
    id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES units(id), label TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, UNIQUE(unit,label)
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, unit INTEGER NOT NULL REFERENCES units(id),
    table_id INTEGER REFERENCES tables(id), channel TEXT NOT NULL, customer TEXT NOT NULL, address TEXT NOT NULL,
    phone TEXT NOT NULL, notes TEXT NOT NULL, total INTEGER NOT NULL, fee INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'received', created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS order_items (
    order_id INTEGER REFERENCES orders(id), product INTEGER REFERENCES products(id), name TEXT NOT NULL,
    price INTEGER NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(order_id, product)
  );
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), status TEXT NOT NULL, time TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS staff_sessions (id TEXT PRIMARY KEY, unit INTEGER REFERENCES units(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS staff_login_limits (address TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
`);
});
const token = () => randomBytes(18).toString('base64url');
const locations = [[brand.slug, brand.name, brand.address, brand.hours, 1, 1]];
const slugify = name => name.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
await transaction(async () => {
  if (!(await sql("SELECT name FROM pragma_table_info('unit_banners') WHERE name='id'").get())) {
    await exec(`
      ALTER TABLE unit_banners RENAME TO single_unit_banners;
      CREATE TABLE unit_banners (
        id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES units(id), mime TEXT NOT NULL, image BLOB NOT NULL, alt TEXT NOT NULL
      );
      INSERT INTO unit_banners (unit,mime,image,alt) SELECT unit,mime,image,alt FROM single_unit_banners;
      DROP TABLE single_unit_banners;
    `);
  }
  if (!(await sql("SELECT name FROM pragma_table_info('units') WHERE name='slug'").get())) {
    await exec("ALTER TABLE units ADD COLUMN slug TEXT; ALTER TABLE units ADD COLUMN salon INTEGER NOT NULL DEFAULT 1;");
    for (const {id,name} of (await sql('SELECT id,name FROM units').all())) {
      const known = locations.find(row => row[1]===name);
      (await sql('UPDATE units SET slug=? WHERE id=?').run(known?.[0] || (slugify(name) || 'unidade')+'-'+id,id));
    }
    await exec('CREATE UNIQUE INDEX units_slug ON units(slug)');
  }
  if (!(await sql("SELECT name FROM pragma_table_info('listings') WHERE name='name'").get())) {
    await exec('ALTER TABLE listings ADD COLUMN name TEXT; ALTER TABLE listings ADD COLUMN category TEXT; ALTER TABLE listings ADD COLUMN description TEXT; ALTER TABLE listings ADD COLUMN image TEXT;');
  }
  if (!(await sql("SELECT name FROM pragma_table_info('order_items') WHERE name='image'").get())) {
    await exec("ALTER TABLE order_items ADD COLUMN image TEXT NOT NULL DEFAULT ''");
  }
  if (!(await sql("SELECT name FROM pragma_table_info('orders') WHERE name='payment_preference'").get())) {
    await exec("ALTER TABLE orders ADD COLUMN payment_preference TEXT NOT NULL DEFAULT ''");
  }
  await exec(`
  CREATE TABLE IF NOT EXISTS receipts (
    order_id INTEGER PRIMARY KEY REFERENCES orders(id),
    method TEXT NOT NULL, amount INTEGER NOT NULL,
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES units(id),
    description TEXT NOT NULL, amount INTEGER NOT NULL,
    created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  `);
});
if (!(await sql("SELECT name FROM pragma_table_info('orders') WHERE name='cash_session'").get()))
  await exec('ALTER TABLE orders ADD COLUMN cash_session INTEGER');
if (!(await sql("SELECT name FROM pragma_table_info('receipts') WHERE name='cash_session'").get()))
  await exec('ALTER TABLE receipts ADD COLUMN cash_session INTEGER');
await exec(`
CREATE TABLE IF NOT EXISTS ingredients (
  id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES units(id),
  name TEXT NOT NULL, measure TEXT NOT NULL DEFAULT 'un',
  cost INTEGER NOT NULL DEFAULT 0, stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS recipes (
  product INTEGER NOT NULL REFERENCES products(id),
  ingredient INTEGER NOT NULL,
  quantity REAL NOT NULL, PRIMARY KEY (product, ingredient)
);
CREATE TABLE IF NOT EXISTS stock_moves (
  id INTEGER PRIMARY KEY, ingredient INTEGER NOT NULL,
  delta REAL NOT NULL, reason TEXT NOT NULL DEFAULT '', order_id INTEGER,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_moves_order ON stock_moves(ingredient, order_id) WHERE order_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS cash_sessions (
  id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES units(id),
  opened TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, opened_by TEXT NOT NULL DEFAULT '',
  initial INTEGER NOT NULL DEFAULT 0,
  closed TEXT, closed_by TEXT NOT NULL DEFAULT '', counted INTEGER, note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS cash_moves (
  id INTEGER PRIMARY KEY, session INTEGER NOT NULL REFERENCES cash_sessions(id),
  kind TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);
if (!(await sql('SELECT id FROM units LIMIT 1').get()) && config('SEED') !== '0') {
  await transaction(async () => {
    if ((await sql('SELECT id FROM units LIMIT 1').get())) return;
    (await sql("INSERT INTO settings VALUES ('demo','1')").run());
    for (const [slug,name,address,hours,salon,delivery] of locations) {
      const unit = (await sql('INSERT INTO units (slug,name,address,hours,salon,delivery,fee) VALUES (?,?,?,?,?,?,?)').run(slug,name,address,hours,salon,delivery,brand.deliveryFee)).lastInsertRowid;
      for (let n = 1; salon && n <= brand.initialTables; n++) (await sql('INSERT INTO tables (unit,label,token) VALUES (?,?,?)').run(unit, String(n).padStart(2, '0'), token()));
    }
    for (const [name, category, description, price, image=''] of starterMenu) {
      const product = (await sql('INSERT INTO products (name,category,description,image) VALUES (?,?,?,?)').run(name,category,description,image)).lastInsertRowid;
      (await sql('INSERT INTO listings (unit,product,price,salon,delivery) SELECT id,?,?,salon,delivery FROM units').run(product,price));
    }
  });
}
const credentials = new Map(Object.entries(JSON.parse(config('UNIT_PASSWORDS') || '{}')));
const passwords = [...credentials.values()];
if (passwords.some(p=>typeof p!=='string' || p.length<12 || p.length>256 || p.trim()!==p) || new Set(passwords).size!==passwords.length) {
  throw Error('Defina senhas distintas, de 12 a 256 caracteres, sem espaços nas extremidades.');
}
const orderStreams = new Map();
const steps = ['received','preparing','ready','delivered'];
const deliverySteps = ['received','preparing','ready','dispatch','delivered'];
const host = config('HOST') || '127.0.0.1';
const publicUrl = config('PUBLIC_URL');
const loopback = ['127.0.0.1','localhost','::1'].includes(host);
const demoAccess = !hosted && !passwords.length && loopback && !publicUrl && !!(await sql("SELECT value FROM settings WHERE name='demo'").get());
if (!passwords.length && (hosted || !loopback || publicUrl)) throw Error('Defina as senhas administrativas antes de expor o servidor.');
const check = (valid, message, status = 400) => { if (!valid) throw Object.assign(new Error(message), { status }); };
const clean = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const integer = (value, min, max) => { const n = Number(value); check(Number.isInteger(n) && n >= min && n <= max, 'Valor numérico inválido.'); return n; };
const required = (value, label, max) => { const t = clean(value,max); check(t, 'Preencha ' + label + '.'); return t; };
const paymentMethods = new Set(['pix','dinheiro','debito','credito']);
async function recordPayment(orderId, method, amount) {
  check(paymentMethods.has(method),'Selecione uma forma de pagamento.');
  check((await sql('INSERT OR IGNORE INTO receipts (order_id,method,amount) VALUES (?,?,?)').run(orderId,method,amount)).changes,
    'O pagamento já foi registrado.',409);
  const session = await sql('SELECT cs.id FROM cash_sessions cs JOIN orders o ON o.unit=cs.unit WHERE o.id=? AND cs.closed IS NULL').get(orderId);
  if (session) await sql('UPDATE receipts SET cash_session=? WHERE order_id=?').run(session.id,orderId);
}
async function panelSettings() {
  const rows = await sql("SELECT name,value FROM settings WHERE name LIKE 'panel.%'").all();
  const map = Object.fromEntries(rows.map(r=>[r.name,r.value]));
  return {
    kdsTarget: Math.min(180,Math.max(5,Number(map['panel.kdsTarget'])||20)),
    kdsSound: map['panel.kdsSound'] !== '0',
    kdsDelivered: map['panel.kdsDelivered'] === '1',
    tableWarn: Math.min(240,Math.max(5,Number(map['panel.tableWarn'])||30)),
    tableAlert: Math.min(480,Math.max(5,Number(map['panel.tableAlert'])||60))
  };
}
async function cashTotals(sessionId, initial) {
  const rows = await sql('SELECT method, COUNT(*) AS count, SUM(amount) AS total FROM receipts WHERE cash_session=? GROUP BY method').all(sessionId);
  const byMethod = Object.fromEntries(rows.map(r=>[r.method,{count:r.count,total:r.total}]));
  const moves = await sql('SELECT kind, COALESCE(SUM(amount),0) AS total FROM cash_moves WHERE session=? GROUP BY kind').all(sessionId);
  const sangria = moves.find(m=>m.kind==='sangria')?.total || 0;
  const suprimento = moves.find(m=>m.kind==='suprimento')?.total || 0;
  const total = rows.reduce((n,r)=>n+r.total,0);
  return {byMethod, count: rows.reduce((n,r)=>n+r.count,0), total, sangria, suprimento,
    expectedCash: initial + (byMethod.dinheiro?.total || 0) + suprimento - sangria};
}
function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = Math.ceil(p/100*sorted.length);
  return sorted[Math.min(sorted.length-1, Math.max(0, rank-1))];
}
function timeStats(samples) {
  const valid = samples.filter(v=>v>=0 && v<=1440).sort((a,b)=>a-b);
  const n = valid.length;
  const avg = n ? Math.round(valid.reduce((a,b)=>a+b,0)/n) : null;
  return {n, avg, median: percentile(valid,50), p90: percentile(valid,90)};
}
function link(value, ifood = false) {
  const raw = clean(value,1000);
  if (!raw) return '';
  let url;
  try { url = new URL(raw); } catch { check(false,'Informe um link HTTPS válido.'); }
  check(url.protocol === 'https:' && (!ifood || /(^|\.)ifood\.com\.br$/.test(url.hostname)), 'Informe um link HTTPS válido.');
  return url.href;
}
async function body(req, limit=64000) {
  let data = '';
  for await (const chunk of req) { data += chunk; check(data.length <= limit, 'Conteúdo muito grande.', 413); }
  try { const result = JSON.parse(data); check(result && typeof result === 'object','Dados inválidos.'); return result; }
  catch { check(false,'Dados inválidos.'); }
}
const units = async () => (await sql('SELECT * FROM units ORDER BY id').all());
const unitBySlug = async slug => (await sql('SELECT * FROM units WHERE slug=?').get(slug));
const bannersFor = async unit => (await sql('SELECT id,alt FROM unit_banners WHERE unit=? ORDER BY id').all(unit));
function isRasterImage(mime, bytes) {
  if (mime==='image/png') return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  if (mime==='image/jpeg') return bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
  return mime==='image/webp' && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP';
}
function uploadedImage(value) {
  const image = typeof value==='string' && value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  check(image,'Selecione uma imagem JPG, PNG ou WebP.');
  const mime = image[1];
  const bytes = Buffer.from(image[2],'base64');
  check(bytes.length<=2*1024*1024,'A imagem deve ter até 2 MB.',413);
  check(isRasterImage(mime,bytes),'O conteúdo da imagem não corresponde ao formato selecionado.');
  return {mime,bytes};
}
const listings = async (unit) => (await sql(`SELECT p.id, COALESCE(l.name,p.name) AS name,COALESCE(l.category,p.category) AS category,
  COALESCE(l.description,p.description) AS description,COALESCE(l.image,p.image) AS image,l.price,l.salon,l.delivery
  FROM listings l JOIN products p ON p.id=l.product WHERE l.unit=? ORDER BY p.id`).all(unit));
const tableByToken = async (key) => (await sql('SELECT * FROM tables WHERE token=? AND active=1').get(key));
const orderItems = async (id) => (await sql('SELECT name,price,quantity,image FROM order_items WHERE order_id=? ORDER BY product').all(id));
async function publicOrder(order) {
  check(order,'Pedido não encontrado.',404);
  const unit = (await sql('SELECT name FROM units WHERE id=?').get(order.unit));
  const table = order.table_id ? (await sql('SELECT label FROM tables WHERE id=?').get(order.table_id)) : null;
  return {
    id: order.id, status: order.status, total: order.total, fee: order.fee, channel: order.channel,
    customer: order.customer, unit: unit.name, table: table?.label ?? null, created: order.created, items: await orderItems(order.id),
    events: (await sql('SELECT status,time FROM events WHERE order_id=? ORDER BY id').all(order.id))
  };
}
async function streamOrder(res, order) {
  const snapshot = await publicOrder(order);
  res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});
  res.write(JSON.stringify(snapshot)+'\n');
  if (['delivered','cancelled'].includes(order.status)) { res.end(); return; }
  const listeners = orderStreams.get(order.id) || new Set();
  orderStreams.set(order.id,listeners);
  listeners.add(res);
  const heartbeat = setInterval(() => res.write('\n'),20000);
  res.on('close',() => {
    clearInterval(heartbeat);
    listeners.delete(res);
    if (!listeners.size) orderStreams.delete(order.id);
  });
}
async function publishOrder(id) {
  const listeners = orderStreams.get(id);
  if (!listeners?.size) return;
  const order = (await sql('SELECT * FROM orders WHERE id=?').get(id));
  const message = JSON.stringify(await publicOrder(order))+'\n';
  for (const response of listeners) {
    if (['delivered','cancelled'].includes(order.status)) response.end(message);
    else response.write(message);
  }
}
async function createOrder(input, staffUnit) {
  return await transaction(async () => {
    const channel = staffUnit ? (input.channel ? input.channel : 'waiter') : input.channel;
    check((staffUnit ? ['waiter','counter','delivery'] : ['table','delivery']).includes(channel), 'Canal inválido.');
    const table = channel === 'table' ? await tableByToken(clean(input.tableToken,100)) :
      channel === 'waiter' ? (await sql('SELECT * FROM tables WHERE id=? AND unit=? AND active=1').get(integer(input.tableId,1,1e9),staffUnit)) : null;
    check(['delivery','counter'].includes(channel) || table, 'Mesa indisponível.');
    const unit = (await sql('SELECT * FROM units WHERE id=?').get(table ? table.unit : staffUnit || integer(input.unit,1,1e9)));
    check(unit && (channel === 'delivery' ? unit.delivery : unit.salon), 'Unidade ou canal indisponível.');
    const customer = channel==='counter' ? clean(input.customer,80) || 'Balcão' : required(input.customer,'o nome',80);
    const address = channel === 'delivery' ? required(input.address,'o endereço',300) : '';
    const phone = staffUnit && channel!=='delivery' ? clean(input.phone,35) : required(input.phone,'o telefone',35);
    const digits = phone.replace(/\D/g,'');
    check(!phone || (/^\+?[\d ().-]+$/.test(phone) && /^(?:\d{10,11}|55\d{10,11})$/.test(digits)), 'Informe um telefone com DDD.');
    check(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 50,'Selecione os itens.');
    const available = new Map((await listings(unit.id)).filter(item => channel === 'delivery' ? item.delivery : item.salon).map(item => [item.id,item]));
    const selected = new Map();
    let total = channel === 'delivery' ? unit.fee : 0;
    for (const line of input.items) {
      check(line && typeof line === 'object','Item inválido.');
      const id = integer(line.id,1,1e9);
      const item = available.get(id);
      check(item && !selected.has(id),'Um dos itens está indisponível ou duplicado.');
      const quantity = integer(line.quantity,1,30);
      selected.set(id,{...item,quantity});
      total += item.price * quantity;
    }
    if (brand.deliveryMinimum && channel==='delivery')
      check(total-unit.fee>=brand.deliveryMinimum,'Pedido mínimo de R$ '+(brand.deliveryMinimum/100).toFixed(2).replace('.',',')+' em produtos para delivery.');
    const preference = clean(input.paymentPreference,20);
    check(!preference || paymentMethods.has(preference),'Forma de pagamento inválida.');
    const key = token();
    const {lastInsertRowid:id} = await sql('INSERT INTO orders (token,unit,table_id,channel,customer,address,phone,notes,total,fee) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(key,unit.id,table?.id ?? null,channel,customer,address,phone,clean(input.notes,500),total,channel === 'delivery' ? unit.fee : 0);
    for (const item of selected.values()) await sql('INSERT INTO order_items (order_id,product,name,price,quantity,image) VALUES (?,?,?,?,?,?)')
      .run(id,item.id,item.name,item.price,item.quantity,item.image);
    (await sql("INSERT INTO events (order_id,status) VALUES (?,'received')").run(id));
    if (preference) await sql('UPDATE orders SET payment_preference=? WHERE id=?').run(preference,id);
    const cashSession = (await sql('SELECT id FROM cash_sessions WHERE unit=? AND closed IS NULL').get(unit.id));
    if (cashSession) await sql('UPDATE orders SET cash_session=? WHERE id=?').run(cashSession.id,id);
    if (staffUnit && input.payment) await recordPayment(id,input.payment,total);
    return {...await publicOrder(await sql('SELECT * FROM orders WHERE id=?').get(id)),trackingToken:key};
  });
}
const staticFiles = {
  '/': ['index.html','text/html; charset=utf-8'],
  '/app.js':['app.js','text/javascript; charset=utf-8'],
  '/ops.js':['ops.js','text/javascript; charset=utf-8'],
  '/panels.js':['panels.js','text/javascript; charset=utf-8'],
  '/brand.mjs':['brand.mjs','text/javascript; charset=utf-8'],
  '/style.css':['style.css','text/css; charset=utf-8'],
  '/brand.css':['brand.css','text/css; charset=utf-8'],
  '/assets/logo.svg':['assets/logo.svg','image/svg+xml'],
  '/assets/hero.svg':['assets/hero.svg','image/svg+xml']
};
function respond(res, data, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(200, {'Content-Type':type,'Cache-Control':'no-store',...headers});
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}
const cookieName = 'flux_session';
function sessionId(req) {
  return req.headers.cookie?.match(new RegExp('(?:^|; )'+cookieName+'=([A-Za-z0-9_-]+)'))?.[1];
}
const matches = (input,value) => {
  if (!value) return false;
  const expected = Buffer.from(value);
  return input.length === expected.length && timingSafeEqual(input,expected);
};
export async function handleRequest(req,res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  try {
    const url = new URL(req.url,'http://localhost');
    const {pathname:path,searchParams:q} = url;
    const get = req.method === 'GET', post = req.method === 'POST';
    if (!get && req.headers.origin) {
      const expected = publicUrl ? new URL(publicUrl).host : req.headers.host;
      check(new URL(req.headers.origin).host === expected,'Origem inválida.',403);
    }
    if (get && ['/','/admin','/delivery'].includes(path)) {
      res.writeHead(302,{Location:'/unidades/'+brand.slug+'/'+({'/':'cardapio','/admin':'admin','/delivery':'delivery'}[path])+url.search});
      return res.end();
    }
    const isPage = /^\/(?:unidades(?:\/[a-z0-9-]+(?:\/(?:cardapio|delivery|admin))?)?|admin)\/?$/.test(path);
    if (get && (isPage || Object.hasOwn(staticFiles,path))) {
      const [file,type] = isPage ? staticFiles['/'] : staticFiles[path];
      return respond(res,readFileSync(join(root,'public',file)),type);
    }
    if (get && path === '/api/units') return respond(res,{units:await units()});
    if (get && /^\/api\/item-image\/[a-f0-9]{64}$/.test(path)) {
      const photo = (await sql('SELECT mime,image FROM product_images WHERE id=?').get(path.split('/').at(-1)));
      check(photo,'Foto não encontrada.',404);
      return respond(res,Buffer.from(photo.image),photo.mime,{'Cache-Control':'public, max-age=31536000, immutable'});
    }
    if (get && path === '/api/banner') {
      const unit = await unitBySlug(q.get('slug') || '');
      const id = q.has('id') ? integer(q.get('id'),1,Number.MAX_SAFE_INTEGER) : null;
      const banner = unit && (id ? (await sql('SELECT mime,image FROM unit_banners WHERE unit=? AND id=?').get(unit.id,id)) :
        (await sql('SELECT mime,image FROM unit_banners WHERE unit=? ORDER BY id LIMIT 1').get(unit.id)));
      check(banner,'Banner não encontrado.',404);
      return respond(res,Buffer.from(banner.image),banner.mime);
    }
    if (get && path === '/api/menu') {
      const table = q.has('mesa') ? await tableByToken(q.get('mesa')) : null;
      check(!q.has('mesa') || table,'QR Code de mesa indisponível.',404);
      if (table && q.has('slug')) check((await unitBySlug(q.get('slug')))?.id===table.unit,'Esta mesa pertence a outra unidade.',404);
      const unit = table ? await sql('SELECT * FROM units WHERE id=?').get(table.unit) : q.has('slug') ? await unitBySlug(q.get('slug')) :
        q.has('unit') ? await sql('SELECT * FROM units WHERE id=?').get(Number(q.get('unit'))) : (await units())[0];
      check(unit,'Unidade não encontrada.',404);
      const channel = q.get('mode') === 'delivery' && !table ? 'delivery' : 'salon';
      const products = unit[channel] ? (await listings(unit.id)).filter(item => item[channel]) : [];
      const demo = demoAccess;
      return respond(res,{unit,table:table ? {label:table.label} : null,products,demo,banners:await bannersFor(unit.id)});
    }
    if (post && path === '/api/orders') return respond(res,await createOrder(await body(req),false));
    if (get && path === '/api/order-status') {
      const key = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{24})$/)?.[1];
      const order = key && (await sql('SELECT * FROM orders WHERE token=?').get(key));
      check(order,'Pedido não encontrado.',404);
      if (hosted || q.get('format')==='json') return respond(res,await publicOrder(order));
      return await streamOrder(res,order);
    }
    if (get && path === '/api/session-info') return respond(res,{demoAccess});
    if (post && path === '/api/logout') {
      await sql('DELETE FROM staff_sessions WHERE id=?').run(sessionId(req) || '');
      return respond(res,{ok:true},undefined,{'Set-Cookie':cookieName+'=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'});
    }
    if (post && path === '/api/login') {
      const input = await body(req);
      const slug = clean(input.slug,100);
      const unit = slug ? await unitBySlug(slug) : null;
      const received = Buffer.from(clean(input.password,256));
      const demo = demoAccess && input.demo === true;
      const address = hosted ? String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0] :
        req.socket?.remoteAddress || 'local';
      const now = Date.now();
      const limit = await sql('SELECT count FROM staff_login_limits WHERE address=? AND until>?').get(address,now);
      check(demo || (limit?.count || 0)<10,'Muitas tentativas. Aguarde um minuto.',429);
      if ((slug && !unit) || !(demo || matches(received,slug ? credentials.get(slug) : managerPassword))) {
        await sql(`INSERT INTO staff_login_limits VALUES (?,1,?) ON CONFLICT(address) DO UPDATE SET
          count=CASE WHEN until<=? THEN 1 ELSE count+1 END,
          until=CASE WHEN until<=? THEN excluded.until ELSE until END`).run(address,now+60000,now,now);
        check(false,'Acesso inválido para este painel.',401);
      }
      const key = token();
      await transaction(async () => {
        await sql('DELETE FROM staff_sessions WHERE expires<=? OR id=?').run(now,sessionId(req) || '');
        await sql('INSERT INTO staff_sessions VALUES (?,?,?)').run(key,unit?.id ?? null,now+8*3600000);
        await sql('DELETE FROM staff_login_limits WHERE until<=?').run(now);
      });
      const secure = hosted || publicUrl?.startsWith('https:') ? '; Secure' : '';
      return respond(res,{ok:true},undefined,{'Set-Cookie':cookieName+'='+key+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800'+secure});
    }
    check(path.startsWith('/api/staff'), 'Página não encontrada.',404);
    const session = await sql('SELECT unit,expires FROM staff_sessions WHERE id=?').get(sessionId(req) || '');
    check(session?.expires>Date.now(),'Entre para acessar o painel.',401);
    const manager = session.unit === null;
    const unit = q.has('slug') ? await unitBySlug(q.get('slug')) : session.unit ? await sql('SELECT * FROM units WHERE id=?').get(session.unit) : null;
    if (q.has('slug')) check(unit,'Unidade não encontrada.',404);
    check(manager || unit?.id===session.unit,'Entre com o acesso desta unidade.',403);
    if (get && path === '/api/staff') {
      if (!unit) return respond(res,{units:await units(),manager});
      const tables = (await sql('SELECT * FROM tables WHERE unit=? ORDER BY label').all(unit.id));
      const rows = await sql(`SELECT o.id,o.table_id,o.channel,o.customer,o.address,o.phone,o.notes,o.total,o.fee,o.status,o.created,t.label AS table_label
        ,o.payment_preference
        FROM orders o LEFT JOIN tables t ON t.id=o.table_id WHERE o.unit=? ORDER BY o.id DESC`).all(unit.id);
      const items = await sql(`SELECT i.order_id,i.name,i.price,i.quantity,i.image FROM order_items i
        JOIN orders o ON o.id=i.order_id WHERE o.unit=? ORDER BY i.product`).all(unit.id);
      const byOrder = Map.groupBy(items,item=>item.order_id);
      const orders = rows.map(order=>({...order,items:byOrder.get(order.id)||[]}));
      const stats = (await sql("SELECT i.product, MAX(i.name) AS name,SUM(i.quantity) AS quantity,SUM(i.quantity*i.price) AS value FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.unit=? GROUP BY i.product ORDER BY quantity DESC").all(unit.id));
      const products = await listings(unit.id);
      const finance = {
        receipts:await sql('SELECT r.* FROM receipts r JOIN orders o ON o.id=r.order_id WHERE o.unit=? ORDER BY r.created DESC').all(unit.id),
        expenses:await sql('SELECT * FROM expenses WHERE unit=? ORDER BY id DESC').all(unit.id)
      };
      const now = Date.now();
      const tableStatus = {};
      for (const table of tables) {
        const open = orders.filter(o=>o.table_id===table.id && o.status!=='delivered' && o.status!=='cancelled');
        const last = orders.find(o=>o.table_id===table.id);
        tableStatus[table.id] = {open: open.length,
          lastMinutes: last ? Math.max(0,Math.floor((now-Date.parse(last.created.replace(' ','T')+'Z'))/60000)) : null};
      }
      const cash = await sql('SELECT * FROM cash_sessions WHERE unit=? AND closed IS NULL').get(unit.id);
      return respond(res,{unit,tables,tableStatus,orders,stats,products,catalog:products,manager,banners:await bannersFor(unit.id),panel:await panelSettings(),cash:cash||null,...finance});
    }
    if (post && path === '/api/staff/unit') {
      const input = await body(req);
      const name = required(input.name,'o nome da unidade',80);
      const values = [name,clean(input.address,240),clean(input.hours,120),Number(input.salon === true),
        Number(input.delivery === true),integer(input.fee,0,100000),link(input.ifood,true)];
      check(input.salon || input.delivery,'Selecione pelo menos um canal.');
      if (unit) (await sql('UPDATE units SET name=?,address=?,hours=?,salon=?,delivery=?,fee=?,ifood=? WHERE id=?').run(...values,unit.id));
      else {
        const slug = slugify(name);
        check(slug,'Informe um nome com letras ou números.');
        (await sql('INSERT INTO units (slug,name,address,hours,salon,delivery,fee,ifood) VALUES (?,?,?,?,?,?,?,?)').run(slug,...values));
      }
      return respond(res,{ok:true});
    }
    check(unit,'Selecione a unidade.',400);
    if (post && path === '/api/staff/banner') {
      const input = await body(req,2900000);
      if (input.remove===true) {
        const id = integer(input.id,1,Number.MAX_SAFE_INTEGER);
        check((await sql('DELETE FROM unit_banners WHERE unit=? AND id=?').run(unit.id,id)).changes,'Banner não encontrado nesta unidade.',404);
      } else {
        const {mime,bytes} = uploadedImage(input.image);
        await sql('INSERT INTO unit_banners (unit,mime,image,alt) VALUES (?,?,?,?)')
          .run(unit.id,mime,bytes,required(input.alt,'a descrição da promoção',220));
      }
      return respond(res,{ok:true});
    }
    if (get && path === '/api/staff/qr') {
      const table = (await sql('SELECT * FROM tables WHERE id=? AND unit=? AND active=1').get(Number(q.get('id')),unit.id));
      check(table,'Mesa indisponível.',404);
      const base = publicUrl || (hosted ? 'https://' : 'http://') + req.headers.host;
      const target = new URL('/unidades/'+unit.slug+'/cardapio',base);
      target.searchParams.set('mesa',table.token);
      return respond(res,await QRCode.toString(target.href,{type:'svg',margin:4}),'image/svg+xml');
    }
    if (post && path === '/api/staff/order') return respond(res,await createOrder(await body(req),unit.id));
    if (post && path === '/api/staff/payment') {
      const input = await body(req);
      await transaction(async () => {
        const order = await sql('SELECT id,total,status FROM orders WHERE id=? AND unit=?').get(integer(input.id,1,1e9),unit.id);
        check(order && order.status!=='cancelled','Pedido indisponível.',404);
        await recordPayment(order.id,input.method,order.total);
      });
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/expense') {
      const input = await body(req);
      await sql('INSERT INTO expenses (unit,description,amount) VALUES (?,?,?)')
        .run(unit.id,required(input.description,'a descrição',160),integer(input.amount,1,100000000));
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/status') {
      const input = await body(req);
      const id = integer(input.id,1,1e9);
      await transaction(async () => {
        const order = (await sql('SELECT status,channel FROM orders WHERE id=? AND unit=?').get(id,unit.id));
        check(order,'Pedido não encontrado.',404);
        const flow = order.channel==='delivery' ? deliverySteps : steps;
        const index = flow.indexOf(order.status);
        const cancelling = input.status==='cancelled' && index>=0 && order.status!=='delivered';
        if (cancelling) check(!(await sql('SELECT order_id FROM receipts WHERE order_id=?').get(id)), 'Pedido com pagamento registrado. Confira o recebimento antes de cancelar.',409);
        const next = cancelling ? 'cancelled' : index>=0 ? flow[index+1] : undefined;
        check(next && next === input.status,'O pedido já mudou de etapa.',409);
        (await sql('UPDATE orders SET status=? WHERE id=?').run(next,id));
        (await sql('INSERT INTO events (order_id,status) VALUES (?,?)').run(id,next));
        if (next==='delivered') {
          const lines = await sql(`SELECT r.ingredient, SUM(r.quantity*i.quantity) AS used FROM order_items i
            JOIN recipes r ON r.product=i.product WHERE i.order_id=? GROUP BY r.ingredient`).all(id);
          for (const line of lines) {
            const moved = (await sql('INSERT OR IGNORE INTO stock_moves (ingredient,delta,reason,order_id) VALUES (?,?,?,?)')
              .run(line.ingredient,-line.used,'Baixa do pedido #'+id,id)).changes;
            if (moved) await sql('UPDATE ingredients SET stock=MAX(0,stock-?) WHERE id=?').run(line.used,line.ingredient);
          }
        }
      });
      if (!hosted) await publishOrder(id);
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/table') {
      const input = await body(req);
      check(unit.salon,'Atendimento no salão indisponível.');
      const label = required(input.label,'o número ou nome da mesa',35);
      await sql('INSERT INTO tables (unit,label,token,active) VALUES (?,?,?,?) ON CONFLICT(unit,label) DO UPDATE SET active=excluded.active')
        .run(unit.id,label,token(),Number(input.active !== false));
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/product') {
      const input = await body(req,2900000);
      await transaction(async () => {
        let id = input.id ? integer(input.id,1,1e9) : null;
        const previous = id ? (await listings(unit.id)).find(item=>item.id===id) : null;
        if (id) check(previous,'Produto não encontrado nesta unidade.',404);
        let image = previous?.image || '';
        if (input.photo) {
          const {mime,bytes} = uploadedImage(input.photo);
          const hash = createHash('sha256').update(bytes).digest('hex');
          (await sql('INSERT OR IGNORE INTO product_images VALUES (?,?,?)').run(hash,mime,bytes));
          image = '/api/item-image/'+hash;
        } else if (input.removePhoto===true) image = '';
        else if (input.image!==undefined) image = link(input.image);
        const values = [required(input.name,'o nome do item',90),required(input.category,'a categoria',60),clean(input.description,350),image];
        if (!id) id = (await sql('INSERT INTO products (name,category,description,image) VALUES (?,?,?,?)').run(...values)).lastInsertRowid;
        await sql(`INSERT INTO listings (unit,product,price,salon,delivery,name,category,description,image) VALUES (?,?,?,?,?,?,?,?,?)
          ON CONFLICT(unit,product) DO UPDATE SET price=excluded.price,salon=excluded.salon,delivery=excluded.delivery,
          name=excluded.name,category=excluded.category,description=excluded.description,image=excluded.image`)
          .run(unit.id,id,integer(input.price,1,1000000),Number(input.salon === true),Number(input.delivery === true),...values);
      });
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/panel') {
      const input = await body(req);
      const entries = {
        'panel.kdsTarget': integer(input.kdsTarget ?? 20, 5, 180),
        'panel.kdsSound': input.kdsSound === false ? '0' : '1',
        'panel.kdsDelivered': input.kdsDelivered === true ? '1' : '0',
        'panel.tableWarn': integer(input.tableWarn ?? 30, 5, 240),
        'panel.tableAlert': integer(input.tableAlert ?? 60, 5, 480)
      };
      check(entries['panel.tableWarn'] <= entries['panel.tableAlert'],'O aviso da mesa deve ser menor que o alerta.');
      for (const [name,value] of Object.entries(entries))
        await sql('INSERT INTO settings VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value').run(name,value);
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/move-table') {
      const input = await body(req);
      const id = integer(input.order,1,1e9);
      const tableId = integer(input.table,1,1e9);
      await transaction(async () => {
        const order = await sql('SELECT id,status,table_id FROM orders WHERE id=? AND unit=?').get(id,unit.id);
        check(order,'Pedido não encontrado.',404);
        check(order.status!=='delivered' && order.status!=='cancelled','Pedido já encerrado.',409);
        const table = await sql('SELECT id FROM tables WHERE id=? AND unit=? AND active=1').get(tableId,unit.id);
        check(table,'Mesa indisponível.',404);
        check(order.table_id !== table.id,'O pedido já está nesta mesa.',409);
        await sql('UPDATE orders SET table_id=? WHERE id=?').run(table.id,id);
      });
      if (!hosted) await publishOrder(id);
      return respond(res,{ok:true});
    }
    if (get && path === '/api/staff/inventory') {
      const ingredients = await sql(`SELECT i.*, (SELECT COUNT(*) FROM recipes r WHERE r.ingredient=i.id) AS recipes
        FROM ingredients i WHERE i.unit=? ORDER BY i.name`).all(unit.id);
      const lines = await sql(`SELECT r.product, r.ingredient, r.quantity, i.name AS ingredient_name, i.measure, i.cost
        FROM recipes r JOIN ingredients i ON i.id=r.ingredient
        WHERE i.unit=? ORDER BY r.product, i.name`).all(unit.id);
      const recipes = {};
      for (const line of lines) (recipes[line.product] ??= []).push(line);
      return respond(res,{ingredients,recipes});
    }
    if (post && path === '/api/staff/ingredient') {
      const input = await body(req);
      if (input.remove === true) {
        const id = integer(input.id,1,1e9);
        check((await sql('DELETE FROM ingredients WHERE id=? AND unit=?').run(id,unit.id)).changes,'Ingrediente não encontrado.',404);
        await sql('DELETE FROM recipes WHERE ingredient=?').run(id);
        return respond(res,{ok:true});
      }
      const name = required(input.name,'o nome do ingrediente',80);
      const measure = clean(input.measure,10);
      check(['g','kg','ml','l','un'].includes(measure),'Unidade inválida (g, kg, ml, l ou un).');
      const cost = integer(input.cost,0,100000000);
      const minStock = Number(input.minStock) || 0;
      check(Number.isFinite(minStock) && minStock>=0 && minStock<=1e6,'Estoque mínimo inválido.');
      if (input.id) {
        const id = integer(input.id,1,1e9);
        check((await sql('UPDATE ingredients SET name=?,measure=?,cost=?,min_stock=? WHERE id=? AND unit=?')
          .run(name,measure,cost,minStock,id,unit.id)).changes,'Ingrediente não encontrado.',404);
      } else {
        await sql('INSERT INTO ingredients (unit,name,measure,cost,min_stock) VALUES (?,?,?,?,?)')
          .run(unit.id,name,measure,cost,minStock);
      }
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/stock') {
      const input = await body(req);
      const ingredient = integer(input.ingredient,1,1e9);
      const delta = Number(input.delta);
      check(Number.isFinite(delta) && delta!==0 && Math.abs(delta)<=1e6,'Quantidade inválida.');
      await transaction(async () => {
        const row = await sql('SELECT id,stock FROM ingredients WHERE id=? AND unit=?').get(ingredient,unit.id);
        check(row,'Ingrediente não encontrado.',404);
        check(row.stock + delta >= 0,'O estoque não pode ficar negativo.');
        await sql('UPDATE ingredients SET stock=stock+? WHERE id=?').run(delta,ingredient);
        await sql('INSERT INTO stock_moves (ingredient,delta,reason) VALUES (?,?,?)')
          .run(ingredient,delta,clean(input.reason,120) || (delta>0 ? 'Entrada manual' : 'Saída manual'));
      });
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/recipe') {
      const input = await body(req);
      const product = integer(input.product,1,1e9);
      check((await listings(unit.id)).some(item=>item.id===product),'Produto não encontrado nesta unidade.',404);
      const lines = Array.isArray(input.lines) ? input.lines.slice(0,50) : [];
      await transaction(async () => {
        await sql('DELETE FROM recipes WHERE product=?').run(product);
        const seen = new Set();
        for (const line of lines) {
          const ingredient = integer(line.ingredient,1,1e9);
          check(!seen.has(ingredient),'Ingrediente duplicado na ficha técnica.');
          seen.add(ingredient);
          check((await sql('SELECT id FROM ingredients WHERE id=? AND unit=?').get(ingredient,unit.id)),'Ingrediente não encontrado.',404);
          const quantity = Number(line.quantity);
          check(Number.isFinite(quantity) && quantity>0 && quantity<=1e6,'Quantidade inválida na ficha técnica.');
          await sql('INSERT INTO recipes VALUES (?,?,?)').run(product,ingredient,quantity);
        }
      });
      return respond(res,{ok:true});
    }
    if (get && path === '/api/staff/cash') {
      const open = await sql('SELECT * FROM cash_sessions WHERE unit=? AND closed IS NULL').get(unit.id);
      const history = await sql('SELECT * FROM cash_sessions WHERE unit=? AND closed IS NOT NULL ORDER BY id DESC LIMIT 15').all(unit.id);
      const historyTotals = {};
      for (const session of history) historyTotals[session.id] = await cashTotals(session.id, session.initial);
      return respond(res,{open: open||null, totals: open ? await cashTotals(open.id, open.initial) : null, history, historyTotals});
    }
    if (post && path === '/api/staff/cash-open') {
      const input = await body(req);
      check(!(await sql('SELECT id FROM cash_sessions WHERE unit=? AND closed IS NULL').get(unit.id)),'Já existe um caixa aberto nesta unidade.',409);
      await sql('INSERT INTO cash_sessions (unit,initial,opened_by) VALUES (?,?,?)')
        .run(unit.id,integer(input.initial,0,100000000),clean(input.operator,80));
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/cash-move') {
      const input = await body(req);
      const kind = input.kind==='suprimento' ? 'suprimento' : 'sangria';
      const session = await sql('SELECT id FROM cash_sessions WHERE unit=? AND closed IS NULL').get(unit.id);
      check(session,'Abra o caixa antes de registrar movimentações.',409);
      await sql('INSERT INTO cash_moves (session,kind,amount,note) VALUES (?,?,?,?)')
        .run(session.id,kind,integer(input.amount,1,100000000),clean(input.note,160));
      return respond(res,{ok:true});
    }
    if (post && path === '/api/staff/cash-close') {
      const input = await body(req);
      const session = await sql('SELECT * FROM cash_sessions WHERE unit=? AND closed IS NULL').get(unit.id);
      check(session,'Não há caixa aberto nesta unidade.',409);
      await sql("UPDATE cash_sessions SET closed=CURRENT_TIMESTAMP, closed_by=?, counted=?, note=? WHERE id=?")
        .run(clean(input.operator,80),integer(input.counted,0,100000000),clean(input.note,300),session.id);
      return respond(res,{ok:true});
    }
    if (get && path === '/api/staff/analytics') {
      const tzMin = Math.max(-840, Math.min(840, Math.trunc(Number(q.get('tz'))||0)));
      const loc = (tzMin>0 ? '-' : '+') + Math.abs(tzMin) + ' minutes';
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      const from = q.get('from')||'', to = q.get('to')||'';
      check(dateRe.test(from) && dateRe.test(to) && from<=to,'Período inválido.');
      const days = Math.round((Date.parse(to)-Date.parse(from))/864e5)+1;
      check(days>=1 && days<=93,'Selecione no máximo 93 dias.');
      const prevToDate = new Date(Date.parse(from)-864e5), prevFromDate = new Date(Date.parse(from)-days*864e5);
      const prevFrom = prevFromDate.toISOString().slice(0,10), prevTo = prevToDate.toISOString().slice(0,10);
      const category = clean(q.get('category'),60);
      const target = Math.max(1, Math.min(180, Number(q.get('target'))||20));
      let shiftFrom = null, shiftTo = null;
      const shift = q.get('shift');
      if (shift==='lunch') [shiftFrom,shiftTo] = [11,17];
      else if (shift==='night') [shiftFrom,shiftTo] = [17,24];
      else if (shift==='dawn') [shiftFrom,shiftTo] = [0,6];
      else if (shift==='custom') {
        shiftFrom = integer(q.get('shiftFrom'),0,23); shiftTo = integer(q.get('shiftTo'),1,24);
        check(shiftFrom!==shiftTo,'Horário inválido.');
      }
      const inShift = o => {
        if (shiftFrom===null) return true;
        const hour = Number(o.local_created.slice(11,13));
        return shiftFrom<shiftTo ? (hour>=shiftFrom && hour<shiftTo) : (hour>=shiftFrom || hour<shiftTo);
      };
      const rangeOrders = (a,b) => sql(`SELECT o.id,o.status,o.channel,o.total,o.fee,o.created,datetime(o.created,?) AS local_created
        FROM orders o WHERE o.unit=? AND date(datetime(o.created,?)) BETWEEN ? AND ?`).all(loc,unit.id,loc,a,b);
      const rangeItems = (a,b) => sql(`SELECT i.order_id,i.product,i.name,i.price,i.quantity,p.category
        FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN products p ON p.id=i.product
        WHERE o.unit=? AND date(datetime(o.created,?)) BETWEEN ? AND ?`).all(unit.id,loc,a,b);
      const orders = (await rangeOrders(from,to)).filter(inShift);
      const items = await rangeItems(from,to);
      const previous = (await rangeOrders(prevFrom,prevTo)).filter(inShift);
      const matchItem = category ? items.filter(i=>i.category===category) : items;
      const itemsByOrder = Map.groupBy(matchItem, i=>i.order_id);
      const delivered = orders.filter(o=>o.status==='delivered' && itemsByOrder.has(o.id));
      const cancelled = orders.filter(o=>o.status==='cancelled' && (!category || itemsByOrder.has(o.id)));
      const received = orders.filter(o=>!category || itemsByOrder.has(o.id));
      const sales = delivered.reduce((n,o)=>n+(itemsByOrder.get(o.id)||[]).reduce((s,i)=>s+i.price*i.quantity,0),0);
      const prevDelivered = previous.filter(o=>o.status==='delivered');
      const prevItems = await rangeItems(prevFrom,prevTo);
      const prevMatch = category ? prevItems.filter(i=>i.category===category) : prevItems;
      const prevByOrder = Map.groupBy(prevMatch, i=>i.order_id);
      const prevSalesOrders = prevDelivered.filter(o=>prevByOrder.has(o.id));
      const prevSales = prevSalesOrders.reduce((n,o)=>n+prevByOrder.get(o.id).reduce((s,i)=>s+i.price*i.quantity,0),0);
      const prevCancelled = previous.filter(o=>o.status==='cancelled').length;
      const recipeLines = await sql(`SELECT r.product, r.quantity, i.cost FROM recipes r JOIN ingredients i ON i.id=r.ingredient WHERE i.unit=?`).all(unit.id);
      const recipeCost = {};
      for (const line of recipeLines) recipeCost[line.product] = (recipeCost[line.product]||0) + line.quantity*line.cost;
      const cmv = delivered.reduce((n,o)=>n+(itemsByOrder.get(o.id)||[]).reduce((s,i)=>s+(recipeCost[i.product]||0)*i.quantity,0),0);
      const byProduct = new Map();
      for (const o of delivered) for (const i of itemsByOrder.get(o.id)||[]) {
        const row = byProduct.get(i.product) || {product:i.product,name:i.name,quantity:0,value:0,cancelled:0,cost:0};
        row.quantity += i.quantity; row.value += i.price*i.quantity; row.cost += (recipeCost[i.product]||0)*i.quantity;
        byProduct.set(i.product,row);
      }
      const allItemsByOrder = Map.groupBy(items, i=>i.order_id);
      for (const o of cancelled) for (const i of allItemsByOrder.get(o.id)||[]) {
        if (category && i.category!==category) continue;
        const row = byProduct.get(i.product) || {product:i.product,name:i.name,quantity:0,value:0,cancelled:0,cost:0};
        row.cancelled += i.quantity; byProduct.set(i.product,row);
      }
      const ranking = [...byProduct.values()].sort((a,b)=>b.value-a.value).map(r=>({...r,margin:r.value-r.cost}));
      const daily = {};
      for (const o of delivered) {
        const day = o.local_created.slice(0,10);
        daily[day] = (daily[day]||0) + (itemsByOrder.get(o.id)||[]).reduce((s,i)=>s+i.price*i.quantity,0);
      }
      const prevDaily = {};
      for (const o of prevSalesOrders) {
        const day = o.local_created.slice(0,10);
        prevDaily[day] = (prevDaily[day]||0) + prevByOrder.get(o.id).reduce((s,i)=>s+i.price*i.quantity,0);
      }
      const daysList = [];
      for (let n=0;n<days;n++) {
        const day = new Date(Date.parse(from)+n*864e5).toISOString().slice(0,10);
        const prevDay = new Date(Date.parse(prevFrom)+n*864e5).toISOString().slice(0,10);
        daysList.push({date:day, sales:daily[day]||0, prevSales:prevDaily[prevDay]||0});
      }
      const heat = Array.from({length:7},()=>Array(24).fill(0));
      for (const o of orders) {
        if (o.status==='cancelled') continue;
        const d = new Date(o.local_created.replace(' ','T'));
        heat[d.getDay()][Number(o.local_created.slice(11,13))]++;
      }
      const eventRows = await sql(`SELECT e.order_id,e.status,e.time AS created FROM events e JOIN orders o ON o.id=e.order_id
        WHERE o.unit=? AND date(datetime(o.created,?)) BETWEEN ? AND ?`).all(unit.id,loc,from,to);
      const byOrderEvents = Map.groupBy(eventRows, e=>e.order_id);
      const orderSet = new Set(delivered.map(o=>o.id));
      const queue=[], prep=[], delivery=[];
      for (const id of orderSet) {
        const first = {};
        for (const e of byOrderEvents.get(id)||[]) if (!(e.status in first)) first[e.status] = Date.parse(e.created.replace(' ','T')+'Z');
        if (first.received && first.preparing) queue.push((first.preparing-first.received)/60000);
        if (first.preparing && first.ready) prep.push((first.ready-first.preparing)/60000);
        if (first.ready && first.delivered) delivery.push((first.delivered-first.ready)/60000);
      }
      const times = {queue:timeStats(queue), prep:timeStats(prep), delivery:timeStats(delivery),
        aboveTarget: queue.filter(v=>v>target).length + prep.filter(v=>v>target).length};
      const page = Math.max(1, Math.trunc(Number(q.get('page'))||1));
      const historyOrders = received.slice().sort((a,b)=>b.id-a.id);
      const historyPage = historyOrders.slice((page-1)*20, page*20).map(o=>({...o, items:(allItemsByOrder.get(o.id)||[]).map(i=>({name:i.name,price:i.price,quantity:i.quantity}))}));
      const fees = category ? null : {total: delivered.reduce((n,o)=>n+o.fee,0), count: delivered.filter(o=>o.fee>0).length};
      const result = {
        range:{from,to,days}, previous:{from:prevFrom,to:prevTo},
        kpis:{sales, orders:delivered.length, ticket: delivered.length ? Math.round(sales/delivered.length) : 0,
          received: received.length, cancelled: cancelled.length,
          cancelRate: received.length ? cancelled.length/received.length : 0,
          cmv, margin: sales-cmv,
          prevSales, prevOrders: prevSalesOrders.length,
          prevTicket: prevSalesOrders.length ? Math.round(prevSales/prevSalesOrders.length) : 0,
          prevCancelRate: previous.length ? prevCancelled/previous.length : 0},
        fees, daily: daysList, heat, times, ranking,
        history:{page, pages: Math.max(1,Math.ceil(historyOrders.length/20)), total: historyOrders.length, orders: historyPage}
      };
      const csvKind = q.get('csv');
      if (csvKind) {
        const esc = v => '"'+String(v).replaceAll('"','""')+'"';
        let csv;
        if (csvKind==='orders') {
          csv = 'Pedido;Data;Canal;Situação;Itens;Total\n' + historyOrders.map(o=>
            [o.id, o.local_created, o.channel, o.status, (allItemsByOrder.get(o.id)||[]).map(i=>i.quantity+'x '+i.name).join(', '), (o.total/100).toFixed(2).replace('.',',')].map(esc).join(';')).join('\n');
        } else if (csvKind==='summary') {
          csv = ['Indicador;Período;Anterior','Vendas de itens;'+(result.kpis.sales/100).toFixed(2)+';'+(prevSales/100).toFixed(2),
            'Pedidos entregues;'+result.kpis.orders+';'+result.kpis.prevOrders,
            'Ticket médio;'+(result.kpis.ticket/100).toFixed(2)+';'+(result.kpis.prevTicket/100).toFixed(2),
            'Taxa de cancelamento;'+(result.kpis.cancelRate*100).toFixed(1)+'%;'+(result.kpis.prevCancelRate*100).toFixed(1)+'%',
            'CMV;'+(cmv/100).toFixed(2)+';','Margem;'+((sales-cmv)/100).toFixed(2)+';'].join('\n');
        } else {
          csv = 'Produto;Unidades entregues;Valor vendido;Custo (CMV);Margem;Unidades canceladas\n' + ranking.map(r=>
            [r.name, r.quantity, (r.value/100).toFixed(2).replace('.',','), (r.cost/100).toFixed(2).replace('.',','), (r.margin/100).toFixed(2).replace('.',','), r.cancelled].map(esc).join(';')).join('\n');
        }
        return respond(res, csv, 'text/csv; charset=utf-8');
      }
      return respond(res, result);
    }
    check(false,'Página não encontrada.',404);
  } catch (error) {
    const constraint = error.errcode === 2067 || error.errcode === 1555;
    const status = error.status || (constraint ? 409 : 500);
    if (status === 500) console.error(error);
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:status === 500 ? 'Falha interna. Tente novamente.' : constraint ? 'Já existe um cadastro com esse nome.' : error.message}));
  }
}

if (process.argv[1] && root && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(config('PORT') || 3000);
  createServer(handleRequest).listen(port,host,() => console.log(brand.name + ' • http://' + host + ':' + port));
}

