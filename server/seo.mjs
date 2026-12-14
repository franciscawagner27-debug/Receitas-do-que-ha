import { catalogueMetadata, cataloguePageSize, cataloguePath, isRecipeId, missingRecipeMetadata, pageMetadata, pageRoute, publicPagePaths, recipeMetadata, recipePath, SITE_URL } from '../src/seo/metadata.mjs';
import { recipeIngredientLinks, recipeIngredients, recipeSteps } from '../src/seo/recipe-content.mjs';
import { recipeSnapshotId } from '../src/seo/recipe-snapshot.mjs';

const pageSize = 1000;

function isPublicKey(key) {
  if (key?.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon'; }
  catch { return false; }
}

async function readPublicRecipes(params, env, count = false) {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = env;
  if (!url || !isPublicKey(key)) throw new Error('Public Supabase configuration is unavailable');
  const endpoint = new URL('/rest/v1/recipes', url);
  endpoint.search = new URLSearchParams(params).toString();
  const headers = { apikey: key, ...(count && { Prefer: 'count=exact' }) };
  const response = await fetch(endpoint, { headers, signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error(`Public catalogue returned HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid public catalogue response');
  const total = response.headers.get('content-range')?.match(/\/(\d+)$/)?.[1];
  return { rows, total: total === undefined ? undefined : Number(total) };
}

const escapeMarkup = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const scriptJson = value => JSON.stringify(value).replace(/</g, '\\u003c');

const htmlType = 'text/html; charset=utf-8';
const unavailableRecipe = 'Receita temporariamente indisponível. Tente novamente.';

export function renderPage(template, metadata, recipeId, snapshot, content = '', status = 200) {
  const head = [
    `<title${recipeId ? ` data-recipe-id="${escapeMarkup(recipeId)}" data-recipe-status="${status}"` : ''}>${escapeMarkup(metadata.title)}</title>`,
    metadata.description && `<meta name="description" content="${escapeMarkup(metadata.description)}">`,
    metadata.canonical && `<link rel="canonical" href="${escapeMarkup(metadata.canonical)}">`,
    metadata.robots && `<meta name="robots" content="${metadata.robots}">`,
    metadata.recipeSchema && `<script id="recipe-seo" type="application/ld+json">${scriptJson(metadata.recipeSchema)}</script>`,
    snapshot && `<script id="${recipeSnapshotId}" type="application/json">${scriptJson(snapshot)}</script>`,
  ].filter(Boolean).join('\n  ');
  const marker = /<!-- page-metadata:start -->[\s\S]*?<!-- page-metadata:end -->/;
  const contentMarker = /<!-- page-content:start -->[\s\S]*?<!-- page-content:end -->/;
  if (!marker.test(template) || !contentMarker.test(template)) throw new Error('Missing SEO template markers');
  return template.replace(marker, () => head).replace(contentMarker, () => content);
}

function recipeHtml(recipe) {
  const ingredients = recipeIngredientLinks(recipe.ingredients).map(({ text, slug }) =>
    `<li><a href="/ingrediente/${encodeURIComponent(slug)}" class="text-olive hover:underline">${escapeMarkup(text)}</a></li>`
  ).join('');
  const steps = recipeSteps(recipe.steps).map(text => `<li>${escapeMarkup(text)}</li>`).join('');
  return `<main class="max-w-3xl mx-auto bg-white rounded-2xl shadow-soft p-6 mt-10 mb-16">
    <div class="p-6 sm:p-8 text-charcoal">
      <h2 class="text-2xl md:text-3xl font-semibold text-olive mb-6 text-center">${escapeMarkup(recipe.title)}</h2>
      <h3 class="text-xl font-semibold text-olive mt-6 mb-2">Ingredientes</h3>
      <ul class="list-disc list-inside space-y-1 mb-6">${recipeIngredients(recipe.ingredients).length ? ingredients : '<li>Sem ingredientes registados.</li>'}</ul>
      <h3 class="text-xl font-semibold text-olive mt-6 mb-2">Passos</h3>
      <ol class="list-decimal list-inside space-y-2 mb-6">${steps || '<li>Sem passos registados.</li>'}</ol>
    </div>
  </main>`;
}

function redirect(location, cacheSeconds = 0) {
  return new Response(null, { status: 308, headers: { ...responseHeaders(htmlType, cacheSeconds), Location: location } });
}

async function catalogueResponse(route, pathname, template, env) {
  const { page } = route;
  const canonicalPath = cataloguePath(page);
  if (pathname !== canonicalPath) return redirect(canonicalPath, 300);
  const layout = content => `<main id="public-catalogue" class="max-w-3xl mx-auto bg-white rounded-2xl shadow-soft p-6 mt-10 mb-16">
    <a class="text-olive underline" href="/">Receitas do Que Há</a>
    ${content}
  </main>`;
  const catalogueTemplate = template.replace(/<script\b[^>]*\btype="module"[^>]*>\s*<\/script>/g, '');
  const renderCatalogue = (metadata, content) =>
    renderPage(catalogueTemplate, metadata, undefined, undefined, layout(content));
  try {
    const { rows } = await readPublicRecipes({
      select: 'id,title', order: 'priority.asc,id.desc', offset: String((page - 1) * cataloguePageSize),
      limit: String(cataloguePageSize + 1),
    }, env);
    if (page > 1 && !rows.length) {
      return new Response(renderCatalogue(pageMetadata({ kind: 'missing' }), '<p>Página não encontrada.</p>'),
        { status: 404, headers: responseHeaders(htmlType) });
    }
    if (rows.some(recipe => !isRecipeId(recipe.id) || typeof recipe.title !== 'string')) throw new Error('Invalid catalogue row');
    const items = rows.slice(0, cataloguePageSize).map(recipe =>
      `<li><a class="text-olive hover:underline" href="${recipePath(recipe.id)}">${escapeMarkup(recipe.title)}</a></li>`
    ).join('');
    const previous = page > 1 ? `<a class="text-olive underline" href="${cataloguePath(page - 1)}">Página anterior</a>` : '';
    const next = rows.length > cataloguePageSize ? `<a class="text-olive underline" href="${cataloguePath(page + 1)}">Página seguinte</a>` : '';
    const content = `
      <h1 class="text-2xl font-serif text-olive mt-6 mb-4">Catálogo de receitas</h1>
      <ul class="list-disc list-inside space-y-2 mb-6">${items || '<li>Sem receitas publicadas.</li>'}</ul>
      ${previous || next ? `<nav aria-label="Páginas do catálogo" class="flex flex-wrap gap-4">${previous}${next}</nav>` : ''}
    `;
    return new Response(renderCatalogue(catalogueMetadata(page), content), {
      headers: responseHeaders(htmlType, 300),
    });
  } catch {
    return new Response(renderCatalogue({ title: 'Catálogo temporariamente indisponível | Receitas do Que Há' },
      '<p>Catálogo temporariamente indisponível. Tente novamente.</p>'), {
      status: 503, headers: responseHeaders(htmlType),
    });
  }
}

export async function pageResponse(pathname, template, env = process.env) {
  const route = pageRoute(pathname);
  if (route.kind === 'catalogue') return catalogueResponse(route, pathname, template, env);
  let metadata = pageMetadata(route);
  let status = route.kind === 'missing' ? 404 : 200;
  let snapshot;
  let content = '';

  if (route.kind === 'recipe' || route.kind === 'legacyRecipe') {
    try {
      const { rows: [recipe] } = isRecipeId(route.id) ? await readPublicRecipes({
        select: route.kind === 'legacyRecipe' ? 'id' : 'id,title,image,ingredients,steps,tags,time_minutes',
        id: `eq.${route.id}`, limit: '1',
      }, env) : { rows: [] };
      if (recipe) {
        if (!isRecipeId(recipe.id) || recipe.id !== route.id.toLowerCase()) throw new Error('Unexpected public recipe ID');
        if (route.kind === 'legacyRecipe') return redirect(recipePath(recipe.id));
        content = recipeHtml(recipe);
        metadata = recipeMetadata(recipe);
        snapshot = { recipe, readAt: Date.now() };
      } else {
        metadata = missingRecipeMetadata;
        status = 404;
        content = '<p class="p-6">Receita não encontrada.</p>';
      }
    } catch {
      metadata = pageMetadata({ kind: 'recipe' });
      status = 503;
      content = `<p class="p-6">${unavailableRecipe}</p>`;
    }
  }

  return new Response(renderPage(template, metadata, route.id, snapshot, content, status), {
    status,
    headers: responseHeaders(htmlType),
  });
}

export async function sitemapResponse(env = process.env) {
  try {
    const paths = [...publicPagePaths];
    let lastId;
    for (;;) {
      const query = { select: 'id', order: 'id.asc', limit: String(pageSize) };
      if (lastId) query.id = `gt.${lastId}`;
      const { rows, total } = await readPublicRecipes(query, env, true);
      if (!rows.length) break;
      for (const { id } of rows) {
        if (!isRecipeId(id) || (lastId && id <= lastId)) throw new Error('Invalid recipe ID in sitemap query');
        paths.push(recipePath(id));
        lastId = id;
      }
      if (total !== undefined && rows.length === total) break;
    }
    const xml = paths.map(path => `  <url><loc>${escapeMarkup(SITE_URL + path)}</loc></url>`).join('\n');
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>\n`, {
      headers: responseHeaders('application/xml; charset=utf-8', 300),
    });
  } catch {
    return new Response('Sitemap temporariamente indisponível.\n', { status: 503, headers: responseHeaders('text/plain; charset=utf-8') });
  }
}

function responseHeaders(contentType, cacheSeconds = 0) {
  return {
    'Content-Type': contentType,
    'Cache-Control': cacheSeconds ? `public, max-age=0, s-maxage=${cacheSeconds}` : 'no-store',
  };
}

export function supportsReadMethod(method) {
  return method === 'GET' || method === 'HEAD';
}

export function methodNotAllowed() {
  return new Response(null, {
    status: 405,
    headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' },
  });
}

export async function sendResponse(request, response, result) {
  response.writeHead(result.status, Object.fromEntries(result.headers));
  response.end(request.method === 'HEAD' ? undefined : await result.text());
}
