// Pigiau – automatic prices.
// Runs every hour on GitHub (see .github/workflows/prices.yml). For each store it asks Gemini, with Google Search,
// for today's prices of the products in the app, keeps only prices that come with a source page, checks them
// and writes data/prices.json. The app reads that file.
//
// Needs the GEMINI_API_KEY secret. Run by hand:  GEMINI_API_KEY=… node scripts/update-prices.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = process.env.PIGIAU_OUT || path.join(ROOT, 'data');
const KEY = process.env.GEMINI_API_KEY || '';
// Google retires older models for new keys: ask which models this key may use and pick the best "flash" one.
const PREFER = [/^gemini-3\.5-flash$/, /^gemini-3\.5-flash-lite$/, /^gemini-3[\d.]*-flash$/, /^gemini-flash-latest$/, /^gemini-[\d.]+-flash$/, /^gemini-flash-lite-latest$/, /^gemini-[\d.]+-flash-lite$/, /flash/];
const FALLBACK = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash'];
let MODEL = process.env.GEMINI_MODEL || '';
let MODELS = null;
async function models() {
  if (MODELS) return MODELS;
  let names = [];
  try {
    const r = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': KEY } });
    if (r.ok) { const j = await r.json(); names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, '')); }
  } catch (_) {}
  const ranked = [];
  for (const re of PREFER) for (const n of names.filter((x) => re.test(x) && !/preview|exp|tts|image|audio|live|embed/.test(x)).sort().reverse()) if (!ranked.includes(n)) ranked.push(n);
  MODELS = [MODEL, ...ranked, ...FALLBACK].filter((n, i, a) => n && a.indexOf(n) === i).slice(0, 6);
  return MODELS;
}
const fetchFn = globalThis.__mockFetch || fetch;

export const STORES = {
  lidl: { name: 'Lidl Lietuva', domains: ['lidl.lt'], hint: 'lidl.lt (weekly offers and leaflets)' },
  maxima: { name: 'Maxima', domains: ['barbora.lt', 'maxima.lt'], hint: 'barbora.lt (Maxima online shop) and maxima.lt' },
  rimi: { name: 'Rimi Lietuva', domains: ['rimi.lt'], hint: 'rimi.lt e-shop' },
  iki: { name: 'IKI', domains: ['iki.lt', 'lastmile.lt'], hint: 'iki.lt and the IKI e-shop' },
  norfa: { name: 'Norfa', domains: ['norfa.lt'], hint: 'norfa.lt offers' },
  aibe: { name: 'Aibė', domains: ['aibe.lt'], hint: 'aibe.lt offers' },
};

// the product list is the one inside the app, so they always match
export function loadProducts() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const m = html.match(/const DEFAULT_PRODUCTS=(\[[\s\S]*?\n\]);/);
  if (!m) throw new Error('DEFAULT_PRODUCTS not found in index.html');
  const list = vm.runInNewContext(m[1], {}, { timeout: 1000 });
  return list.map((p) => ({ name: p[0], cat: p[1], example: p[2] }));
}

export const keyOf = (name) => name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function prompt(store, products) {
  const s = STORES[store];
  return `You check grocery prices in Lithuania for a price comparison app.
Store: ${s.name}. Search the web now (for example ${s.hint}) and find the CURRENT shelf price in euros at ${s.name} for each product below.
Rules:
- Only give a price you actually saw on a web page of this store or of an up-to-date price site; never estimate or guess.
- The product must match: same brand and same size. If only another size or brand is found, leave it out.
- If a product is on a temporary offer, give the offer price and set "offer": true.
- Leave out every product you could not find. An empty list is a good answer.
Answer with JSON only, no other text:
{"prices":[{"n":<product number>,"price":<euros, number>,"offer":<true|false>,"url":"<page where you saw it>"}]}
Products:
${products.map((p, i) => `${i + 1}. ${p.name}`).join('\n')}`;
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } }

export function parseAnswer(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return [];
  try { const j = JSON.parse(m[0]); return Array.isArray(j.prices) ? j.prices : []; } catch (_) { return []; }
}

// keep only believable prices: right store, a source, a sane number, no wild jump without a second look
export function checkPrices(store, products, answer, grounded, previous, pending) {
  const out = {}, nextPending = {};
  const okDomain = (h) => STORES[store].domains.some((d) => h === d || h.endsWith('.' + d)) || grounded.has(h);
  for (const a of answer) {
    const p = products[(a.n | 0) - 1];
    const price = Math.round(Number(a.price) * 100) / 100;
    if (!p || !(price >= 0.05 && price <= 300)) continue;
    const h = hostOf(a.url);
    if (!h || !okDomain(h)) continue;
    const k = keyOf(p.name);
    const ex = p.example && p.example[store];
    if (ex && (price > ex * 4 || price < ex / 4)) continue; // surely a different product or size
    const prev = previous[k] && previous[k][store];
    const jump = prev && Math.abs(price - prev.price) / prev.price > 0.6;
    if (jump && !(pending[k + '@' + store] && Math.abs(pending[k + '@' + store] - price) < 0.02)) {
      nextPending[k + '@' + store] = price; // believe a big change only when it is seen twice in a row
      continue;
    }
    out[k] = { price, offer: !!a.offer, url: String(a.url).slice(0, 300) };
  }
  return { found: out, pending: nextPending };
}

async function askGemini(store, products) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt(store, products) }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0 },
  };
  let r, lastErr = '';
  for (const m of await models()) {
    r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body),
    });
    if (r.ok) { MODEL = m; MODELS = [m, ...MODELS.filter((x) => x !== m)]; break; }
    lastErr = (await r.text()).slice(0, 200);
    if (r.status === 404 || /no longer available|not found|not supported|update your code/i.test(lastErr)) { MODELS = MODELS.filter((x) => x !== m); r = null; continue; }
    throw new Error(`Gemini ${r.status}: ${lastErr}`);
  }
  if (!r) throw new Error('No Gemini model available: ' + lastErr);
  const j = await r.json();
  const c = (j.candidates || [])[0] || {};
  const text = ((c.content || {}).parts || []).map((p) => p.text || '').join('');
  const grounded = new Set();
  for (const ch of ((c.groundingMetadata || {}).groundingChunks || [])) {
    const t = ((ch.web || {}).title || '').toLowerCase().replace(/^www\./, '');
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t)) grounded.add(t);
  }
  return { answer: parseAnswer(text), grounded };
}

export async function run() {
  if (!KEY) { console.log('No GEMINI_API_KEY – nothing to do.'); return 0; }
  const products = loadProducts();
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'prices.json');
  let old = {};
  try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
  const prices = old.prices || {}, history = old.history || {}, stores = old.stores || {};
  let pending = old.pending || {};
  const now = new Date().toISOString(), day = now.slice(0, 10);
  let total = 0;
  for (const store of Object.keys(STORES)) {
    try {
      const { answer, grounded } = await askGemini(store, products);
      const { found, pending: pnd } = checkPrices(store, products, answer, grounded, prices, pending);
      for (const k of Object.keys(pending)) if (k.endsWith('@' + store)) delete pending[k];
      pending = { ...pending, ...pnd };
      for (const [k, v] of Object.entries(found)) {
        prices[k] = prices[k] || {};
        prices[k][store] = { ...v, at: now };
        // the lowest price of each day, for the last 60 days
        const h = (history[k] = history[k] || {});
        const hs = (h[store] = h[store] || {});
        hs[day] = hs[day] ? Math.min(hs[day], v.price) : v.price;
        for (const d of Object.keys(hs).sort().slice(0, -60)) delete hs[d];
      }
      stores[store] = { checked: now, found: Object.keys(found).length, ok: true };
      total += Object.keys(found).length;
      console.log(`${store}: ${Object.keys(found).length} prices (${answer.length} answered)`);
    } catch (e) {
      stores[store] = { ...(stores[store] || {}), checked: now, ok: false, error: String(e.message).slice(0, 160) };
      console.log(`${store}: ${e.message}`);
    }
  }
  // prices not seen for 14 days are dropped, they are too old to trust
  const old14 = Date.now() - 14 * 864e5;
  for (const k of Object.keys(prices)) {
    for (const s of Object.keys(prices[k])) if (Date.parse(prices[k][s].at) < old14) delete prices[k][s];
    if (!Object.keys(prices[k]).length) delete prices[k];
  }
  const data = { app: 'pigiau', version: 1, updated: now, model: MODEL, stores, prices, history, pending };
  fs.writeFileSync(file, JSON.stringify(data));
  console.log(`Done: ${total} prices found this hour.`);
  return total;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
