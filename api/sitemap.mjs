import { methodNotAllowed, sendResponse, sitemapResponse, supportsReadMethod } from '../server/seo.mjs';

export default async function handler(request, response) {
  const result = supportsReadMethod(request.method) ? await sitemapResponse() : methodNotAllowed();
  await sendResponse(request, response, result);
}
