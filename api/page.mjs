import { readFile } from 'node:fs/promises';
import { pageRoute, recipePath } from '../src/seo/metadata.mjs';
import { methodNotAllowed, pageResponse, sendResponse, supportsReadMethod } from '../server/seo.mjs';

export default async function handler(request, response) {
  if (!supportsReadMethod(request.method)) return sendResponse(request, response, methodNotAllowed());

  const url = new URL(request.url, 'https://receitasdoqueha.pt');
  const routes = url.searchParams.getAll('seoRecipeId');
  const route = pageRoute(url.pathname);
  const id = route.kind === 'recipe' ? route.id : routes.length === 1 ? routes[0] : null;
  const template = await readFile('dist/index.html', 'utf8');
  await sendResponse(request, response, await pageResponse(id ? recipePath(id) : '/404.html', template));
}
