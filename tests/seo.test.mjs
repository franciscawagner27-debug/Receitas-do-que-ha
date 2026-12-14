import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readRecipe } from '../src/seo/recipe-read.mjs';
import test from 'node:test';
import { pageResponse, sitemapResponse } from '../server/seo.mjs';
import { SITE_URL, publicPagePaths } from '../src/seo/metadata.mjs';
import { parseRecipeSnapshot, readRecipeSnapshot, recipeSnapshotId } from '../src/seo/recipe-snapshot.mjs';
import pageHandler from '../api/page.mjs';
import sitemapHandler from '../api/sitemap.mjs';

const template = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const env = { VITE_SUPABASE_URL: 'https://catalogue.example', VITE_SUPABASE_ANON_KEY: 'sb_publishable_test' };
const id = number => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`;

test('public pages and duplicate routes serve one canonical, and other routes are excluded', async () => {
  for (const path of publicPagePaths) {
    const response = await pageResponse(path, template, env);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.equal(html.match(/rel="canonical"/g)?.length, 1);
    assert.ok(html.includes(`href="${SITE_URL}${path}"`));
  }
  const directoryIndex = await pageResponse('/sobre/index.html', template, env);
  assert.match(await directoryIndex.text(), /rel="canonical" href="https:\/\/receitasdoqueha.pt\/sobre"/);
  const alias = await pageResponse('/receitas-com-frango/', template, env);
  assert.match(await alias.text(), /rel="canonical" href="https:\/\/receitasdoqueha.pt\/ingrediente\/frango"/);
  for (const [path, status] of [['/admin/edit/123', 200], ['/cozinhar/123', 200], ['/ingrediente/arroz-frango', 200], ['/inexistente', 404], ['/receita/invalida', 404]]) {
    const response = await pageResponse(path, template, env);
    const html = await response.text();
    assert.equal(response.status, status);
    assert.match(html, /name="robots" content="noindex"/);
    assert.doesNotMatch(html, /rel="canonical"/);
  }
});

test('recipe HTML has matching metadata and safely serialized structured data', async context => {
  const recipe = {
    id: id(1),
    title: 'Arroz & <tomate> </script>',
    image: 'https://images.example/arroz.jpg',
    ingredients: '2 tomates; 100 g de arroz; 1 g',
    steps: 'Descaque o tomate.\n\nCoza o arroz.',
  };
  context.mock.method(globalThis, 'fetch', async url => {
    assert.match(url.searchParams.get('id'), /^eq\./);
    return Response.json(url.searchParams.get('id') === `eq.${recipe.id}` ? [recipe] : []);
  });
  const response = await pageResponse(`/receita/${recipe.id}/`, template, env);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes(`href="${SITE_URL}/receita/${recipe.id}"`));
  assert.match(html, /Arroz &amp; &lt;tomate&gt; &lt;\/script&gt;/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const snapshot = html.match(new RegExp(`<script id="${recipeSnapshotId}"[^>]*>(.*?)</script>`))[1];
  assert.deepEqual(readRecipeSnapshot(snapshot, recipe.id, Date.now()), recipe);
  assert.equal(readRecipeSnapshot(snapshot, id(2), Date.now()), null);
  assert.equal(readRecipeSnapshot(snapshot, recipe.id, Date.now() + 31_000), null);
  const { readAt } = JSON.parse(snapshot);
  assert.deepEqual(readRecipeSnapshot(snapshot, recipe.id, readAt - 150), recipe);
  assert.equal(readRecipeSnapshot(snapshot, recipe.id, readAt - 2_001), null);
  assert.equal(readRecipeSnapshot('{invalid', recipe.id, Date.now()), null);
  const schema = JSON.parse(html.match(/id="recipe-seo"[^>]*>(.*?)<\/script>/)[1]);
  assert.equal(schema.name, recipe.title);
  assert.deepEqual(schema.image, [recipe.image]);
  assert.deepEqual(schema.recipeIngredient, ['2 tomates', '100 g de arroz']);
  assert.deepEqual(schema.recipeInstructions.map(step => step.text), ['Descaque o tomate.', 'Coza o arroz.']);
  assert.ok(!('totalTime' in schema));
  assert.equal((await pageResponse(`/receita/${id(2)}`, template, env)).status, 404);
});

test('sitemap reads the complete public catalogue and reflects additions and deletions', async context => {
  let rows = Array.from({ length: 120 }, (_, i) => ({ id: id(i + 1) }));
  let requests = 0;
  context.mock.method(globalThis, 'fetch', async (url, { headers }) => {
    requests++;
    assert.equal(headers.Prefer, 'count=exact');
    assert.equal(url.searchParams.get('select'), 'id');
    assert.equal(url.searchParams.get('order'), 'id.asc');
    const cursor = url.searchParams.get('id')?.slice(3) ?? '';
    const remaining = rows.filter(row => row.id > cursor);
    const page = remaining.slice(0, 40);
    return Response.json(page, { headers: { 'Content-Range': `0-${page.length - 1}/${remaining.length}` } });
  });
  const sitemap = await sitemapResponse(env);
  assert.match(sitemap.headers.get('content-type'), /application\/xml/);
  const paths = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(([, location]) => location);
  assert.deepEqual(paths, [...publicPagePaths, ...rows.map(row => `/receita/${row.id}`)].map(path => SITE_URL + path));
  assert.equal(requests, 3);
  rows = [...rows.slice(1), { id: id(121) }];
  const updated = await (await sitemapResponse(env)).text();
  assert.ok(!updated.includes(id(1)));
  assert.ok(updated.includes(id(121)));
  assert.equal(requests, 6);
  assert.doesNotMatch(updated, /<lastmod>|\/admin|\/cozinhar|\/receitas-com-/);
});

test('upstream failures return an uncached 503 instead of a partial sitemap or a false 404', async context => {
  let reads = 0;
  context.mock.method(globalThis, 'fetch', async () => {
    if (++reads === 1) return Response.json([{ id: id(1) }]);
    return new Response(null, { status: 500 });
  });
  const sitemap = await sitemapResponse(env);
  assert.equal(sitemap.status, 503);
  assert.equal(sitemap.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await sitemap.text(), /<urlset/);
  const recipe = await pageResponse(`/receita/${id(1)}`, template, env);
  assert.equal(recipe.status, 503);
  assert.equal(recipe.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await recipe.text(), /noindex/);
});


test('sitemap needs one request when the public catalogue fits in one page', async context => {
  const rows = Array.from({ length: 140 }, (_, i) => ({ id: id(i + 1) }));
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json(rows, {
    headers: { 'Content-Range': '0-139/140' },
  }));
  const result = await sitemapResponse(env);
  assert.equal(result.status, 200);
  assert.equal((await result.text()).match(/<loc>/g).length, publicPagePaths.length + rows.length);
  assert.equal(request.mock.callCount(), 1);
});

test('handlers reject unsupported methods before reading the catalogue', async context => {
  const fetch = context.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  for (const [handler, url] of [[pageHandler, `/receita/${id(1)}`], [sitemapHandler, '/sitemap.xml']]) {
    for (const method of ['POST', 'PATCH', 'OPTIONS']) {
      let status;
      let headers;
      let body;
      await handler({ method, url }, {
        writeHead(code, responseHeaders) { status = code; headers = responseHeaders; },
        end(value) { body = value; },
      });
      assert.equal(status, 405);
      assert.equal(headers.allow, 'GET, HEAD');
      assert.equal(body, '');
    }
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('SEO functions reject privileged keys before contacting Supabase', async context => {
  const fetch = context.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  const privilegedRole = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
  for (const key of [`test.${privilegedRole}.test`, 'sb_secret_test']) {
    const invalidEnv = { ...env, VITE_SUPABASE_ANON_KEY: key };
    assert.equal((await pageResponse(`/receita/${id(1)}`, template, invalidEnv)).status, 503);
    assert.equal((await sitemapResponse(invalidEnv)).status, 503);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('the initial recipe body and Recipe schema contain the same escaped ingredients and steps', async context => {
  const recipe = {
    id: id(1), title: 'Arroz <caseiro>', image: 'https://images.example/arroz.jpg',
    ingredients: ['arroz, previamente lavado', 'Tomate & azeite'], steps: ['1. Misture <bem> & sirva.'],
  };
  const read = context.mock.method(globalThis, 'fetch', async () => Response.json([recipe]));
  const response = await pageResponse(`/receita/${recipe.id}`, template, env);
  assert.equal(response.status, 200);
  assert.equal(read.mock.callCount(), 1);
  const html = await response.text();
  const root = html.match(/<div id="root">([\s\S]*?)<\/main>/)?.[1];
  assert.match(root, /<h2[^>]*>Arroz &lt;caseiro&gt;<\/h2>/);
  assert.match(root, /arroz, previamente lavado<\/a>/);
  assert.match(root, /Tomate &amp; azeite<\/a>/);
  assert.match(root, /<li>1\. Misture &lt;bem&gt; &amp; sirva\.<\/li>/);
  const schema = JSON.parse(html.match(/<script id="recipe-seo"[^>]*>(.*?)<\/script>/)?.[1]);
  assert.deepEqual(schema.recipeIngredient, recipe.ingredients);
  assert.deepEqual(schema.recipeInstructions.map(step => step.text), recipe.steps);
  assert.equal(parseRecipeSnapshot('{"recipe":{},"readAt":1}', recipe.id), null);
});

test('legacy recipes redirect only after an exact public lookup succeeds', async context => {
  const fetch = context.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.searchParams.get('select'), 'id');
    assert.equal(url.searchParams.get('limit'), '1');
    switch (url.searchParams.get('id')) {
      case `eq.${id(1)}`: return Response.json([{ id: id(1) }]);
      case `eq.${id(2)}`: return Response.json([]);
      case `eq.${id(3)}`: return new Response(null, { status: 503 });
      default: throw new Error('Unexpected public lookup');
    }
  });
  const redirect = await pageResponse(`/recipe/${id(1)}`, template, env);
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), `/receita/${id(1)}`);
  assert.equal(redirect.headers.get('cache-control'), 'no-store');
  for (const [path, status] of [[id(2), 404], [id(3), 503], ['anything', 404]]) {
    const response = await pageResponse(`/recipe/${path}`, template, env);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('location'), null);
    const html = await response.text();
    if (status === 503) {
      assert.match(html, /temporariamente indisponível/);
      assert.doesNotMatch(html, /Receita não encontrada|noindex/);
    }
  }
  assert.equal(fetch.mock.callCount(), 3);
});

test('catalogue HTML links cover all pages with one limited public query per page', async context => {
  const recipes = Array.from({ length: 67 }, (_, i) => ({ id: id(i + 1), title: `Receita & ${i + 1}` }));
  const reads = context.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.searchParams.get('select'), 'id,title');
    assert.equal(url.searchParams.get('limit'), '31');
    const offset = Number(url.searchParams.get('offset'));
    return Response.json(recipes.slice(offset, offset + 31));
  });
  const visited = [];
  for (const [page, path] of ['/catalogo', '/catalogo/2', '/catalogo/3'].entries()) {
    const response = await pageResponse(path, template, env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /s-maxage=300/);
    const html = await response.text();
    assert.ok(html.includes(`href="${SITE_URL}${path}"`));
    assert.doesNotMatch(html, /<script type="module"/);
    assert.match(html, /Receita &amp; /);
    const ids = [...html.matchAll(/href="\/receita\/([^"]+)"/g)].map(([, value]) => value);
    visited.push(...ids);
    assert.equal(html.includes('Página seguinte'), page < 2);
    assert.equal(html.includes('Página anterior'), page > 0);
    if (page < 2) assert.ok(html.includes(`href="/catalogo/${page + 2}">Página seguinte`));
  }
  assert.deepEqual(visited, recipes.map(row => row.id));
  const alias = await pageResponse('/catalogo/1', template, env);
  assert.equal(alias.status, 308);
  assert.equal(alias.headers.get('location'), '/catalogo');
  assert.equal((await pageResponse('/catalogo/4', template, env)).status, 404);
  assert.equal(reads.mock.callCount(), 4);
});

test('temporary recipe reads retain valid matching data; only a successful empty result confirms absence', async () => {
  const recipe = { id: id(1), title: 'Receita válida' };
  const stale = { recipe, readAt: 1 };
  const snapshot = parseRecipeSnapshot(JSON.stringify(stale), recipe.id);
  assert.deepEqual(snapshot, stale);
  assert.equal(parseRecipeSnapshot(JSON.stringify(stale), id(2)), null);
  for (const read of [
    async () => { throw new Error('network'); },
    async () => ({ data: null, error: { status: 503 } }),
    async () => ({ data: null, error: { status: 404 } }),
    async () => ({ data: null, error: { code: '22P02' } }),
  ]) {
    assert.deepEqual(await readRecipe(recipe.id, read, () => snapshot.recipe), { kind: 'unavailable', recipe });
    assert.deepEqual(await readRecipe(id(2), read, () => recipe), { kind: 'unavailable', recipe: null });
  }
  const noFallback = () => { throw new Error('fallback must be skipped'); };
  assert.deepEqual(
    await readRecipe(recipe.id, async () => ({ data: null, error: null }), noFallback),
    { kind: 'missing', recipe: null },
  );
  assert.deepEqual(
    await readRecipe(recipe.id, async () => ({ data: recipe, error: null }), noFallback),
    { kind: 'ready', recipe },
  );
});
