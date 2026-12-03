import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../public/service-worker.js', import.meta.url), 'utf8');
const origin = 'https://receitas.example';
const cacheName = 'receitas-do-que-ha-v4';

function workerFixture({ upgrading = false } = {}) {
  const entries = new Map([['/offline.html', new Response('offline')]]);
  const eventHandlers = new Map();
  let nextResponse;
  let activated = false;
  const caches = {
    open: async name => {
      assert.equal(name, cacheName);
      return {
        addAll: async assets => assert.ok(assets.includes('/offline.html')),
        put: async (request, response) => entries.set(request.url, response),
      };
    },
    match: async request => entries.get(request.url ?? request),
  };
  runInNewContext(source, {
    self: {
      location: { origin },
      registration: { active: upgrading ? {} : null },
      addEventListener: (name, handler) => eventHandlers.set(name, handler),
      skipWaiting: async () => { activated = true; },
    },
    caches,
    URL,
    fetch: async () => {
      if (!nextResponse) throw new TypeError('Offline');
      return nextResponse;
    },
  });
  return {
    entries,
    async install() {
      let installation;
      eventHandlers.get('install')({ waitUntil: promise => { installation = promise; } });
      await installation;
      return activated;
    },
    async request(path, response) {
      nextResponse = response;
      let result;
      let finished;
      eventHandlers.get('fetch')({
        request: { url: new URL(path, origin).href, method: 'GET', mode: 'navigate' },
        respondWith: promise => { result = promise; },
        waitUntil: promise => { finished = promise; },
      });
      await finished;
      return result;
    },
  };
}

test('HTTP errors never replace a good cache entry and offline navigation still uses it', async () => {
  const worker = workerFixture();
  const path = '/receita/1';
  await worker.request(path, new Response('valid document'));
  for (const status of [404, 429, 500, 503]) {
    assert.equal((await worker.request(path, new Response('error', { status }))).status, status);
    assert.equal((await worker.request(path)).status, 200);
  }
  assert.equal(await (await worker.request(path)).text(), 'valid document');
});

test('offline ignores HTTP errors saved by an older worker and fresh HTML marked no-store is never stored', async () => {
  const worker = workerFixture();
  const path = '/receita/1';
  worker.entries.set(origin + path, new Response('previous error', { status: 503 }));
  await worker.request(path, new Response('fresh recipe', { headers: { 'Cache-Control': 'no-store' } }));
  assert.equal(await (await worker.request(path)).text(), 'offline');
  await worker.request(path, new Response('valid document'));
  await worker.request(path, new Response('fresh recipe', { headers: { 'Cache-Control': 'no-store' } }));
  assert.equal(await (await worker.request(path)).text(), 'valid document');
});

test('update keeps the installed cache and activates after precaching', async () => {
  const worker = workerFixture({ upgrading: true });
  const path = '/sobre';
  worker.entries.set(origin + path, new Response('existing document'));
  assert.equal(await worker.install(), true);
  assert.equal(await (await worker.request(path)).text(), 'existing document');
  assert.equal(await workerFixture().install(), false);
});
