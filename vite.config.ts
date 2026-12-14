import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { ingredientAliasPaths, pageMetadata, pageRoute, publicPagePaths } from './src/seo/metadata.mjs'
import { methodNotAllowed, pageResponse, renderPage, sendResponse, sitemapResponse, supportsReadMethod } from './server/seo.mjs'

const staticPaths = new Set([...publicPagePaths, ...ingredientAliasPaths].filter(path => path !== '/' && path !== '/privacidade'))
const redirects = new Map([
  ['/semgluten', '/sem-gluten'],
  ['/dicas/como-organizar-jantar', '/para-grupos/como-organizar-jantar'],
])

export default defineConfig(({ command }) => {
  let dist: string
  return {
    plugins: [
      react(),
      {
        name: 'seo-html',
        configResolved(config) {
          dist = resolve(config.root, config.build.outDir)
        },
        async closeBundle() {
          if (command !== 'build') return
          const template = await readFile(resolve(dist, 'index.html'), 'utf8')
          for (const path of staticPaths) {
            const file = resolve(dist, `.${path}/index.html`)
            await mkdir(dirname(file), { recursive: true })
            await writeFile(file, renderPage(template, pageMetadata(pageRoute(path))))
          }
          await mkdir(resolve(dist, '_seo'), { recursive: true })
          await writeFile(resolve(dist, '_seo/spa.html'), renderPage(template, pageMetadata(pageRoute('/admin'))))
          await writeFile(resolve(dist, '404.html'), renderPage(template, pageMetadata(pageRoute('/404.html'))))
        },
        configurePreviewServer(server) {
          const env = loadEnv(server.config.mode, server.config.envDir)
          server.middlewares.use(async (request, response, next) => {
            const { pathname } = new URL(request.url ?? '/', 'http://localhost')
            const path = pathname.replace(/\/+$/, '') || '/'
            const route = pageRoute(path)
            try {
              const target = redirects.get(path)
              if (target) {
                const search = new URL(request.url ?? '/', 'http://localhost').search
                await sendResponse(request, response, new Response(null, { status: 308, headers: { Location: target + search } }))
                return
              }
              if (route.kind === 'recipe' || route.kind === 'legacyRecipe' || route.kind === 'catalogue' || path === '/sitemap.xml') {
                if (!supportsReadMethod(request.method)) {
                  await sendResponse(request, response, methodNotAllowed())
                } else if (path !== '/sitemap.xml') {
                  const template = await readFile(resolve(dist, 'index.html'), 'utf8')
                  await sendResponse(request, response, await pageResponse(path, template, env))
                } else {
                  await sendResponse(request, response, await sitemapResponse(env))
                }
                return
              }

              if (!supportsReadMethod(request.method) || path === '/' || /\/[^/]*\.[^/]+$/.test(path)) return next()
              const staticPage = staticPaths.has(path) || path === '/privacidade'
              const spaFallback = route.kind === 'private' || route.kind === 'ingredient' || /[A-Z]/.test(path)
              const file = staticPage ? `.${path}/index.html` : spaFallback ? '_seo/spa.html' : '404.html'
              const html = await readFile(resolve(dist, file), 'utf8')
              await sendResponse(request, response, new Response(html, {
                status: staticPage || spaFallback ? 200 : 404,
                headers: { 'Content-Type': 'text/html; charset=utf-8' },
              }))
            } catch (error) {
              next(error as Error)
            }
          })
        },
      },
    ],
  }
})
