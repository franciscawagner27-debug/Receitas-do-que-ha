import { readFile } from 'node:fs/promises';
import { pageRoute } from '../src/seo/metadata.mjs';
import { methodNotAllowed, pageResponse, sendResponse, supportsReadMethod } from '../server/seo.mjs';

export default async function handler(request, response) {
  if (!supportsReadMethod(request.method)) return sendResponse(request, response, methodNotAllowed());

  const url = new URL(request.url, 'https://receitasdoqueha.pt');
  const paths = url.searchParams.getAll('seoPath');
  const requestedPath = url.pathname === '/api/page' && paths.length === 1 ? paths[0] : url.pathname;
  const route = pageRoute(requestedPath);
  const allowed = route.kind === 'recipe' || route.kind === 'legacyRecipe' || route.kind === 'catalogue';
  const template = await readFile('dist/index.html', 'utf8');
  await sendResponse(request, response, await pageResponse(allowed ? requestedPath : '/404.html', template));
}
