// 產生給 Google 看的商品頁、品牌頁、月齡頁、類型頁、網站地圖（每天由 GitHub Actions 自動執行）
// 用法：node tools/build-pages.mjs            → 讀後台公開商品資料
//       node tools/build-pages.mjs data.json  → 用檔案測試
// 只公開：品名、品牌、售價、有沒有現貨、月齡、圖片。不含庫存數量、成本。
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAS = 'https://script.google.com/macros/s/AKfycbxD140v33ChZm1tQsuW1jbwd5R14QTGyeFHWBSU8zkg41ortc_9Zra3T4pF1lL-ZjyA/exec?page=json';
const cname = fs.existsSync(ROOT + '/CNAME') ? fs.readFileSync(ROOT + '/CNAME', 'utf8').trim() : '';
const BASE = cname ? `https://${cname}/` : 'https://promptkimo.github.io/lawsonselect_new/';
const SHOP = { name: '樂森良選', addr: '台南市北區和緯路二段336號', tel: '06-2511338' };
const MANIFEST = ROOT + '/tools/pages-manifest.json';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hash = (s, n = 10) => crypto.createHash('sha1').update(s).digest('hex').slice(0, n);
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const uniq = a => [...new Set(a)];

function thumb(u, w) {
  u = String(u || '');
  if (u.includes('drive.google.com/thumbnail')) return u.includes('sz=') ? u.replace(/sz=w\d+(-h\d+)?/i, 'sz=w' + w) : u + '&sz=w' + w;
  if (u.includes('lh3.googleusercontent.com')) return u.replace(/=w\d+(-h\d+)?(-[a-z]+)?$/i, '') + '=w' + w;
  if (u.includes('res.cloudinary.com') && u.includes('/upload/') && !u.includes('/upload/f_auto')) return u.replace('/upload/', `/upload/f_auto,q_auto,w_${w}/`);
  return u && !/^https?:/.test(u) ? BASE + u.replace(/^\.?\//, '') : u;
}
const inStock = p => Number(p.stock) > 0 || Number(p.clearStock) > 0;
const month = p => Number(p.minMonth) > 0 ? Number(p.minMonth) : 0;
const ageText = m => !m ? '' : (m % 12 === 0 ? (m / 12) + '歲以上' : m + '個月以上');

// 同品牌、同「合併群組」的口味合成一頁；其餘一項一頁
function toItems(data) {
  const groups = new Map(), out = [];
  for (const p of data.products) {
    if (!p.name || !(Number(p.price) > 0)) continue;
    const g = String(p.group || '').trim();
    if (!g) { out.push({ name: p.name.trim(), list: [p] }); continue; }
    const k = p.cat + '|' + g;
    if (!groups.has(k)) { const it = { name: g, list: [], key: k }; groups.set(k, it); out.push(it); }
    groups.get(k).list.push(p);
  }
  const seen = new Set();
  for (const it of out) {
    const a = it.list[0];
    if (it.key && it.list.length === 1) { it.name = a.name.trim(); }
    it.brand = String(a.cat || '').trim().replace(/[\/\\]/g, '／'); it.sub = String(a.subCat || '').trim();
    // 品名開頭重複寫品牌的（例如「童心好食館-鮮奶貓爪…」）拿掉，標題才不會唸兩次
    if (it.name.startsWith(it.brand)) it.name = it.name.slice(it.brand.length).replace(/^[\s\-－–:：]+/, '') || it.name;
    it.type = uniq(it.list.map(p => String(p.itemType || '').trim().replace(/[\/\\]/g, '／')).filter(Boolean));
    it.months = uniq(it.list.map(month).filter(Boolean)).sort((x, y) => x - y);
    const prices = it.list.map(p => Number(p.price)); it.lo = Math.min(...prices); it.hi = Math.max(...prices);
    it.ok = it.list.some(inStock);
    it.img = String((data.groupImages || {})[it.key] || '').trim() || (it.list.find(p => p.img && inStock(p)) || it.list.find(p => p.img) || {}).img || '';
    const code = String(a.barcode || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
    it.slug = it.key ? 's' + hash(it.key, 8) : (code ? code.toLowerCase() : 'n' + hash(it.brand + '|' + it.name, 8));
    if (seen.has(it.slug)) it.slug += '-' + hash(it.brand + '|' + it.name, 4);
    seen.add(it.slug);
    it.url = 'item/' + it.slug + '/';
    it.multi = it.list.length > 1; it.code = String(a.barcode || '').trim();
    it.deal = it.list.every(p => (data.yqMap || {})[p.name]) ? '永圻商品任兩件 95 折' : '';
  }
  return out;
}

const enc = p => p.split('/').map(encodeURIComponent).join('/');
const abs = p => BASE + enc(p);
const price = it => 'NT$' + it.lo + (it.hi !== it.lo ? '～' + it.hi : '');

function shell({ url, title, desc, img, body, data, up }) {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(abs(url))}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="樂森良選">
<meta property="og:locale" content="zh_TW">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(abs(url))}">
<meta property="og:image" content="${esc(img || BASE + 'img/og_share.jpg')}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="${up}tools/pages.css">
${data.map(ld).join('\n')}
</head>
<body>
<header class="top"><a class="logo" href="${up}">樂森良選</a><nav><a href="${up}catalog/">全部商品</a><a class="go" href="${up}">線上選購</a></nav></header>
<main>
${body}
</main>
<footer>
<p><b>線上選購，到店取貨免運費</b></p>
<p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent('樂森藥局 ' + SHOP.addr)}" rel="noopener">${SHOP.addr}</a>　<a href="tel:${SHOP.tel.replace(/\D/g, '')}">${SHOP.tel}</a></p>
<p class="small">價格與供貨以線上選購頁為準</p>
</footer>
</body>
</html>
`;
}
const crumbs = (up, arr) => `<p class="crumb"><a href="${up}">樂森良選</a>${arr.map(([n, u]) => ' › ' + (u ? `<a href="${up}${esc(enc(u))}">${esc(n)}</a>` : esc(n))).join('')}</p>`;
const crumbLd = arr => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['樂森良選', ''], ...arr].map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: abs(u) })) });
const card = (it, up) => `<a class="card" href="${up}${it.url}">${it.img ? `<img src="${esc(thumb(it.img, 300))}" alt="${esc(it.brand + ' ' + it.name)}" width="300" height="300" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<span class="noimg"></span>'}<span class="nm">${esc(it.name)}</span><span class="pr">${price(it)}${it.ok ? '' : '<i>補貨中</i>'}</span></a>`;
const cards = (list, up) => `<div class="grid">${list.map(it => card(it, up)).join('')}</div>`;

function itemPage(it, all) {
  const up = '../../', ages = it.months.map(ageText).join('、');
  const facts = [['品牌', `<a href="${up}${esc(enc('brand/' + it.brand + '/'))}">${esc(it.brand)}</a>`], ages && ['適用月齡', esc(ages) + '（以商品包裝標示為準）'], it.type.length && ['類型', it.type.map(t => `<a href="${up}${esc(enc('type/' + t + '/'))}">${esc(t)}</a>`).join('、')], it.multi && ['口味／規格', it.list.length + ' 種'], it.deal && ['優惠', it.deal], ['供貨', it.ok ? '有現貨' : '補貨中，可在選購頁登記到貨通知'], ['取貨', '線上選購，到店取貨免運費']].filter(Boolean);
  const title = `${it.name}｜${it.brand}｜樂森良選`;
  const flavors = it.multi ? it.list.map(p => p.name.trim()) : [];
  const desc = cut(`${it.brand}「${it.name}」${price(it)}${ages ? '，適用' + ages : ''}${flavors.length ? `，共 ${flavors.length} 種口味：${flavors.join('、')}` : ''}。台南樂森藥局線上選購、到店取貨免運費。`, 150);
  const img = thumb(it.img, 1000);
  const offer = p => ({ '@type': 'Offer', price: Number(p.price), priceCurrency: 'TWD', availability: 'https://schema.org/' + (inStock(p) ? 'InStock' : 'OutOfStock'), itemCondition: 'https://schema.org/NewCondition', url: abs(it.url), seller: { '@type': 'Store', name: SHOP.name } });
  const product = { '@context': 'https://schema.org', '@type': 'Product', name: it.name, brand: { '@type': 'Brand', name: it.brand }, category: it.type[0] || it.sub || undefined, image: img ? [img] : undefined, description: desc, sku: it.slug, url: abs(it.url),
    offers: it.multi ? { '@type': 'AggregateOffer', priceCurrency: 'TWD', lowPrice: it.lo, highPrice: it.hi, offerCount: it.list.length, availability: 'https://schema.org/' + (it.ok ? 'InStock' : 'OutOfStock'), offers: it.list.map(p => ({ ...offer(p), name: p.name.trim() })) } : offer(it.list[0]) };
  const trail = [[it.brand, 'brand/' + it.brand + '/'], [it.name, it.url]];
  const more = all.filter(x => x !== it && x.brand === it.brand).sort((a, b) => (b.sub === it.sub) - (a.sub === it.sub) || b.ok - a.ok).slice(0, 8);
  const body = `${crumbs(up, [trail[0], [it.name]])}
<article class="item">
${it.img ? `<img class="hero" src="${esc(thumb(it.img, 800))}" alt="${esc(it.brand + ' ' + it.name)}" width="800" height="800" referrerpolicy="no-referrer">` : ''}
<div>
<p class="brand">${esc(it.brand)}</p>
<h1>${esc(it.name)}</h1>
<p class="price">${price(it)}</p>
<dl>${facts.slice(1).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
<a class="buy" href="${up}?item=${encodeURIComponent(it.code)}">${it.ok ? '去選購' : '去登記到貨通知'}</a>
</div>
</article>
${it.multi ? `<h2>口味與價格</h2>
<table><thead><tr><th>品名</th>${ages ? '<th>適用月齡</th>' : ''}<th>售價</th><th>供貨</th></tr></thead><tbody>${it.list.map(p => `<tr><td>${esc(p.name.trim())}</td>${ages ? `<td>${ageText(month(p)) || '－'}</td>` : ''}<td>NT$${Number(p.price)}</td><td>${inStock(p) ? '有現貨' : '補貨中'}</td></tr>`).join('')}</tbody></table>` : ''}
${more.length ? `<h2>${esc(it.brand)}的其他商品</h2>\n${cards(more, up)}` : ''}`;
  return shell({ url: it.url, title, desc, img, body, up, data: [product, crumbLd(trail)] });
}

function listPage({ url, h1, title, desc, list, sections, intro }) {
  const up = '../../';
  const body = `${crumbs(up, [['全部商品', 'catalog/'], [h1]])}
<h1>${esc(h1)}</h1>
<p class="lead">${esc(intro)}</p>
${(sections.length > list.length / 3 ? [['', list]] : sections).map(([n, l]) => (n ? `<h2>${esc(n)}</h2>\n` : '') + cards(l, up)).join('\n')}`;
  const itemList = { '@context': 'https://schema.org', '@type': 'ItemList', name: h1, numberOfItems: list.length, itemListElement: list.map((it, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(it.url), name: it.name })) };
  return shell({ url, title, desc: cut(desc, 150), img: thumb((list.find(i => i.img && i.ok) || list[0]).img, 1000), body, up, data: [itemList, crumbLd([['全部商品', 'catalog/'], [h1, url]])] });
}
const by = (list, f) => { const m = new Map(); for (const x of list) { const k = f(x); if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m]; };
const range = l => { const a = Math.min(...l.map(i => i.lo)), b = Math.max(...l.map(i => i.hi)); return 'NT$' + a + (a === b ? '' : '～' + b); };

const AGES = [['4～6個月', 1, 6, '4-6m'], ['7～9個月', 7, 9, '7-9m'], ['10～11個月', 10, 11, '10-11m'], ['1歲以上', 12, 999, '1y']];

async function load() {
  if (process.argv[2]) return JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  for (let i = 1; ; i++) {
    try { const r = await fetch(GAS, { redirect: 'follow', signal: AbortSignal.timeout(90000) }); const j = JSON.parse(await r.text()); if (j.error) throw new Error('後台回報錯誤'); return j; }
    catch (e) { if (i >= 4) throw e; console.log(`第 ${i} 次讀取失敗，重試：${e.message}`); await new Promise(r => setTimeout(r, i * 15000)); }
  }
}

const data = await load();
const items = toItems(data);
const old = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { pages: {} };
const oldItems = Object.keys(old.pages).filter(u => u.startsWith('item/')).length;
// 後台暫時異常、商品突然少一大半時，不動網頁，避免把商品頁刪光
if (!items.length || items.length < oldItems * 0.5) { console.error(`商品頁從 ${oldItems} 變成 ${items.length}，看起來不正常，這次不更新`); process.exit(1); }

const pages = {};
for (const it of items) pages[it.url] = itemPage(it, items);
const brands = by(items, i => i.brand), types = by(items.flatMap(i => i.type.map(t => ({ t, i }))), x => x.t).map(([t, l]) => [t, l.map(x => x.i)]).filter(([t]) => t !== '其他');
const ages = AGES.map(([n, a, b, id]) => [n, items.filter(i => i.months.some(m => m >= a && m <= b)), id]).filter(([, l]) => l.length);
for (const [b, l] of brands) {
  const url = 'brand/' + b + '/', sec = by(l, i => i.sub || '其他');
  const intro = `${b}在樂森良選有 ${l.length} 項商品，價格 ${range(l)}，分類有${sec.map(s => s[0]).join('、')}。線上選購，到台南市北區的門市取貨，免運費。`;
  pages[url] = listPage({ url, h1: b, title: `${b}商品與價格｜台南到店取貨｜樂森良選`, desc: intro, intro, list: l, sections: sec });
}
for (const [t, l] of types) {
  const url = 'type/' + t + '/', sec = by(l, i => i.brand);
  const intro = `${t}共 ${l.length} 項，價格 ${range(l)}，品牌有${sec.map(s => s[0]).join('、')}。線上選購，到台南市北區的門市取貨，免運費。`;
  pages[url] = listPage({ url, h1: t, title: `${t}｜寶寶副食品與家庭料理｜樂森良選`, desc: intro, intro, list: l, sections: sec });
}
for (const [n, l, id] of ages) {
  const url = 'age/' + id + '/', sec = by(l, i => i.brand);
  const intro = `標示適用月齡在${n}範圍的寶寶副食品共 ${l.length} 項，價格 ${range(l)}，品牌有${sec.map(s => s[0]).join('、')}。實際月齡以商品包裝標示為準。`;
  pages[url] = listPage({ url, h1: n + '寶寶副食品', title: `${n}寶寶副食品｜台南到店取貨｜樂森良選`, desc: intro, intro, list: l, sections: sec });
}
{ // 全部商品
  const up = '../', url = 'catalog/', chip = (pre, l) => `<p class="chips">${l.map(([n, x, id]) => `<a href="${up}${esc(enc(pre + '/' + (id || n) + '/'))}">${esc(n)}<small>${x.length}</small></a>`).join('')}</p>`;
  const desc = `樂森良選全部商品：${brands.map(b => b[0]).join('、')}，共 ${items.length} 項寶寶副食品與家庭料理。線上選購，台南到店取貨免運費。`;
  const body = `${crumbs(up, [['全部商品']])}
<h1>全部商品</h1>
<h2>依品牌</h2>${chip('brand', brands)}
<h2>依月齡</h2>${chip('age', ages)}
<h2>依類型</h2>${chip('type', types)}
${brands.map(([b, l]) => `<h2>${esc(b)}</h2>\n<ul class="names">${l.map(it => `<li><a href="${up}${it.url}">${esc(it.name)}</a> ${price(it)}</li>`).join('')}</ul>`).join('\n')}`;
  pages[url] = shell({ url, title: '全部商品｜寶寶副食品品牌與價格｜樂森良選', desc: cut(desc, 150), body, up, data: [crumbLd([['全部商品', url]])] });
}

// 寫檔：內容有變才寫，網站地圖的更新日期才準
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10), man = { base: BASE, pages: {} }; let changed = 0, removed = 0;
for (const [u, html] of Object.entries(pages)) {
  const h = hash(html), prev = old.pages[u], f = path.join(ROOT, u, 'index.html');
  if (prev && prev.h === h && fs.existsSync(f)) { man.pages[u] = prev; continue; }
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); man.pages[u] = { h, d: today }; changed++;
}
for (const u of Object.keys(old.pages)) if (!pages[u] && /^(item|brand|type|age)\//.test(u) && !u.includes('..')) { fs.rmSync(path.join(ROOT, u), { recursive: true, force: true }); removed++; }
const urls = [['', today], ...Object.keys(man.pages).sort().map(u => [u, man.pages[u].d])];
if (changed || removed || !fs.existsSync(ROOT + '/sitemap.xml')) {
  fs.writeFileSync(ROOT + '/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `<url><loc>${abs(u)}</loc><lastmod>${d}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(ROOT + '/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);
  fs.writeFileSync(MANIFEST, JSON.stringify(man, null, 1) + '\n');
}
console.log(`商品 ${data.products.length} 項 → 商品頁 ${items.length}、品牌 ${brands.length}、月齡 ${ages.length}、類型 ${types.length}；更新 ${changed} 頁、移除 ${removed} 頁；網址 ${BASE}`);
