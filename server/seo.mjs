import { missingRecipeMetadata, pageMetadata, pageRoute, publicPagePaths, recipeMetadata, recipePath, SITE_URL } from '../src/seo/metadata.mjs';
import { recipeSnapshotId } from '../src/seo/recipe-snapshot.mjs';

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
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

export function renderPage(template, metadata, recipeId, snapshot) {
  const head = [
    `<title${recipeId ? ` data-recipe-id="${escapeMarkup(recipeId)}"` : ''}>${escapeMarkup(metadata.title)}</title>`,
    metadata.description && `<meta name="description" content="${escapeMarkup(metadata.description)}">`,
    metadata.canonical && `<link rel="canonical" href="${escapeMarkup(metadata.canonical)}">`,
    metadata.robots && `<meta name="robots" content="${metadata.robots}">`,
    metadata.recipeSchema && `<script id="recipe-seo" type="application/ld+json">${scriptJson(metadata.recipeSchema)}</script>`,
    snapshot && `<script id="${recipeSnapshotId}" type="application/json">${scriptJson(snapshot)}</script>`,
  ].filter(Boolean).join('\n  ');
  const marker = /<!-- page-metadata:start -->[\s\S]*?<!-- page-metadata:end -->/;
  if (!marker.test(template)) throw new Error('Missing page metadata marker');
  return template.replace(marker, () => head);
}

export async function pageResponse(pathname, template, env = process.env) {
  const route = pageRoute(pathname);
  let metadata = pageMetadata(route);
  let status = route.kind === 'missing' ? 404 : 200;
  let snapshot;

  if (route.kind === 'recipe') {
    try {
      const { rows: [recipe] } = uuid.test(route.id) ? await readPublicRecipes({
        select: 'id,title,image,ingredients,steps,tags,time_minutes', id: `eq.${route.id}`, limit: '1',
      }, env) : { rows: [] };
      if (recipe) {
        metadata = recipeMetadata(recipe);
        snapshot = { recipe, readAt: Date.now() };
      } else {
        metadata = missingRecipeMetadata;
        status = 404;
      }
    } catch {
      status = 503;
    }
  }

  return new Response(renderPage(template, metadata, route.id, snapshot), {
    status,
    headers: responseHeaders('text/html; charset=utf-8'),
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
        if (!uuid.test(id) || (lastId && id <= lastId)) throw new Error('Invalid recipe ID in sitemap query');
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
