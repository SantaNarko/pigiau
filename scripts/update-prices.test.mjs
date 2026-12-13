import assert from 'node:assert';
process.env.GEMINI_API_KEY = 'test';
process.env.PIGIAU_OUT = '' + (process.env.RUNNER_TEMP || "/tmp") + '/pigiau-test';
let call = 0;
globalThis.__mockFetch = async (url, opts) => {
  if (url.includes('/models?')) return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  call++;
  const body = JSON.parse(opts.body);
  assert(body.tools[0].google_search, 'uses Google Search');
  const store = /Store: ([^.]+)\./.exec(body.contents[0].parts[0].text)[1];
  const ans = store.startsWith('Maxima')
    ? { prices: [ { n: 1, price: 0.99, offer: false, url: 'https://www.barbora.lt/produktai/pienas-dvaro' },
                  { n: 2, price: 1.05, url: 'https://evil.example.com/x' },          // not the store, not grounded -> out
                  { n: 3, price: 11.2, url: 'https://barbora.lt/x' },                // 10x the example -> out
                  { n: 4, price: 2.49, offer: true, url: 'https://kainos.lt/sviestas' } ] } // grounded aggregator -> in
    : { prices: [] };
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Sure!\n```json\n' + JSON.stringify(ans) + '\n```' }] },
    groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch/x', title: 'kainos.lt' } }] } }] }) };
};
const m = await import('./update-prices.mjs');
assert.equal(m.loadProducts().length, 45);
const n = await m.run();
assert.equal(call, 6, 'one question per store');
const d = JSON.parse((await import('node:fs')).readFileSync('' + (process.env.RUNNER_TEMP || "/tmp") + '/pigiau-test/prices.json', 'utf8'));
const k1 = m.keyOf('Pienas Dvaro 2,5% 1 l'), k4 = m.keyOf('Sviestas Dvaro 82% 200 g');
assert.equal(d.prices[k1].maxima.price, 0.99);
assert.equal(d.prices[k4].maxima.offer, true);
assert.equal(Object.keys(d.prices).length, 2, 'bad prices rejected');
assert.equal(n, 2);
// a big jump is believed only the second time
const prods = m.loadProducts();
const prev = { [k1]: { maxima: { price: 0.99 } } };
let r = m.checkPrices('maxima', prods, [{ n: 1, price: 1.99, url: 'https://barbora.lt/a' }], new Set(), prev, {});
assert.equal(Object.keys(r.found).length, 0); assert.equal(r.pending[k1 + '@maxima'], 1.99);
r = m.checkPrices('maxima', prods, [{ n: 1, price: 1.99, url: 'https://barbora.lt/a' }], new Set(), prev, r.pending);
assert.equal(r.found[k1].price, 1.99);
console.log('ALL OK', d.stores.maxima);
