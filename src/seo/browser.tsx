import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { pageMetadata, pageRoute } from './metadata.mjs';

type Metadata = ReturnType<typeof pageMetadata>;

function setHeadTag(selector: string, create: () => HTMLElement, attribute: string, value?: string) {
  const existing = document.head.querySelector(selector);
  if (!value) {
    existing?.remove();
    return;
  }
  const element = existing ?? create();
  element.setAttribute(attribute, value);
  if (!existing) document.head.append(element);
}

export function applyMetadata(metadata: Metadata) {
  document.title = metadata.title;
  const title = document.head.querySelector('title');
  title?.removeAttribute('data-recipe-id');
  title?.removeAttribute('data-recipe-status');
  setHeadTag('link[rel="canonical"]', () => {
    const tag = document.createElement('link');
    tag.rel = 'canonical';
    return tag;
  }, 'href', metadata.canonical);
  setHeadTag('meta[name="description"]', () => {
    const tag = document.createElement('meta');
    tag.name = 'description';
    return tag;
  }, 'content', metadata.description);
  setHeadTag('meta[name="robots"]', () => {
    const tag = document.createElement('meta');
    tag.name = 'robots';
    return tag;
  }, 'content', metadata.robots);

  const existingScript = document.head.querySelector('#recipe-seo');
  if (!metadata.recipeSchema) {
    existingScript?.remove();
    return;
  }
  const script = existingScript ?? document.createElement('script');
  script.id = 'recipe-seo';
  script.setAttribute('type', 'application/ld+json');
  script.textContent = JSON.stringify(metadata.recipeSchema);
  if (!existingScript) document.head.append(script);
}

export function PageMetadata() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const route = pageRoute(pathname);
    // Keep metadata sent with this direct recipe request while the browser loads it.
    if (route.kind === 'recipe' && route.id === document.head.querySelector('title')?.dataset.recipeId) return;
    applyMetadata(pageMetadata(route));
  }, [pathname]);
  return null;
}
