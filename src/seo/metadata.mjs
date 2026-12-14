import { recipeIngredientLinks, recipeSteps } from './recipe-content.mjs';

export const SITE_URL = 'https://receitasdoqueha.pt';
const brand = 'Receitas do Que Há';
export const isRecipeId = id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
export const cataloguePageSize = 30;
export const cataloguePath = (page = 1) => page === 1 ? '/catalogo' : `/catalogo/${page}`;
const pages = {
  '/': [`${brand} | Receitas com os ingredientes que tem em casa`, 'O Receitas do Que Há é o site oficial onde pode descobrir receitas simples e rápidas feitas com os ingredientes que já tem em casa. Pesquise por ingredientes ou explore sugestões práticas e portuguesas.'],
  '/sobre': [`${brand} – Sobre o Projeto`, 'Conheça o projeto Receitas do Que Há e descubra como encontrar receitas com os ingredientes que já tem em casa.'],
  '/sem-gluten': [`Receitas Sem Glúten | ${brand}`, 'Receitas sem glúten simples e saborosas. Ideais para intolerância ao glúten ou para quem procura opções gluten-free fáceis para o dia a dia.'],
  '/dias-sem-tempo': [`Receitas para Dias Sem Tempo | ${brand}`, 'Descubra receitas práticas para aqueles dias em que tem pouco tempo para cozinhar.'],
  '/airfryer': [`Receitas na Air Fryer | ${brand}`, 'Descubra receitas simples, rápidas e crocantes feitas na Air Fryer.'],
  '/dicas': [`${brand} – Dicas de Cozinha`, 'Consulte dicas de cozinha para calcular quantidades, organizar a despensa e simplificar a preparação das refeições.'],
  '/dicas/quantidades-por-pessoa': [`${brand} – Quantidades por pessoa`, 'Consulte as quantidades por pessoa para planear refeições e preparar as porções de que precisa.'],
  '/dicas/truques-de-cozinha': [`${brand} – Truques simples de cozinha`, 'Conheça truques simples para facilitar as tarefas do dia a dia na cozinha.'],
  '/dicas/ingredientes-despensa': [`${brand} – Ingredientes que vale a pena ter sempre na despensa`, 'Veja que ingredientes pode guardar na despensa para preparar refeições práticas.'],
  '/para-grupos': [`${brand} – Cozinhar para Grupos`, 'Encontre sugestões de refeições e sobremesas para grupos e dicas para organizar um jantar.'],
  '/para-grupos/refeicoes-10-pessoas': [`${brand} – Refeições para 10 pessoas`, 'Descubra ideias de receitas e dicas para preparar uma refeição para 10 pessoas.'],
  '/para-grupos/refeicoes-20-pessoas': [`${brand} – Refeições para 20 pessoas`, 'Descubra ideias de refeições e dicas de preparação para servir 20 pessoas.'],
  '/para-grupos/como-organizar-jantar': [`Como organizar um jantar em casa – ${brand}`, 'Planeie um jantar em casa com sugestões para o menu, as quantidades e a organização.'],
  '/para-grupos/sobremesas-para-grupos': [`Sobremesas para muitas pessoas – ${brand}`, 'Descubra ideias de sobremesas fáceis de preparar e servir para grupos.'],
  '/privacidade': [`Política de Privacidade — ${brand}`, 'Política de privacidade do site e das aplicações iOS e Android Receitas do Que Há: dados, geração de receitas, voz e pedidos de eliminação.'],
};

const ingredients = ['frango', 'ovos', 'arroz', 'atum', 'batata', 'massa', 'cogumelos', 'tomate', 'cebola', 'alho', 'cenoura', 'azeite'];
const ingredientAliases = new Set(ingredients.slice(0, 6));
export const publicPagePaths = [...Object.keys(pages), ...ingredients.map(ingredient => `/ingrediente/${ingredient}`)];
export const ingredientAliasPaths = [...ingredientAliases].map(ingredient => `/receitas-com-${ingredient}`);

/** @typedef {{ title: string, description?: string, canonical?: string, robots?: 'noindex', recipeSchema?: object }} Metadata */

/** @param {string} pathname */
export function pageRoute(pathname) {
  const [section, segment, extra] = pathname.replace(/\/+$/, '').slice(1).split('/');
  const path = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (pathname === '/catalogo' || pathname === '/catalogo/') return { kind: 'catalogue', page: 1 };
  if (section === 'catalogo' && segment && extra === undefined && /^[1-9]\d*$/.test(segment)) {
    const page = Number(segment);
    if (Number.isSafeInteger((page - 1) * cataloguePageSize)) return { kind: 'catalogue', page };
  }
  if (path === '/index.html') return { kind: 'page', path: '/' };
  if (Object.prototype.hasOwnProperty.call(pages, path)) return { kind: 'page', path };
  if (path.endsWith('/index.html')) {
    const directory = path.slice(0, -'/index.html'.length);
    if (publicPagePaths.includes(directory) || ingredientAliasPaths.includes(directory)) return pageRoute(directory);
  }
  if (path === '/admin' || /^\/admin\/edit\/[^/]+$/.test(path) || /^\/cozinhar\/[^/]+$/.test(path)) {
    return { kind: 'private' };
  }
  if (segment && extra === undefined) {
    let decoded;
    try { decoded = decodeURIComponent(segment); } catch { return { kind: 'missing' }; }
    if (section.toLowerCase() === 'receita') return { kind: 'recipe', id: decoded };
    if (section === 'recipe' && isRecipeId(decoded)) return { kind: 'legacyRecipe', id: decoded };
    if (section.toLowerCase() === 'ingrediente') return { kind: 'ingredient', name: decoded };
  }
  const alias = path.match(/^\/receitas-com-([^/]+)$/)?.[1];
  if (alias && ingredientAliases.has(alias)) return { kind: 'ingredient', name: alias };
  return { kind: 'missing' };
}

/** @param {ReturnType<typeof pageRoute>} route @returns {Metadata} */
export function pageMetadata(route) {
  if (route.kind === 'page' && route.path) {
    const [title, description] = pages[route.path];
    return { title, description, canonical: SITE_URL + route.path };
  }
  if (route.kind === 'ingredient' && route.name) {
    const slug = route.name.toLowerCase();
    const name = route.name.replace(/-/g, ' ');
    const title = name.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    const metadata = {
      title: `Receitas com ${title} | ${brand}`,
      description: `Descubra várias receitas com ${slug.replace(/-/g, ' ')} que pode preparar com ingredientes simples que já tem em casa.`,
    };
    if (ingredients.includes(slug)) return { ...metadata, canonical: `${SITE_URL}/ingrediente/${slug}` };
    return { ...metadata, robots: 'noindex' };
  }
  if (route.kind === 'recipe') return { title: `Receita | ${brand}` };
  if (route.kind === 'private') return { title: brand, robots: 'noindex' };
  return { title: `Página não encontrada | ${brand}`, robots: 'noindex' };
}

/** @param {string} id */
export const recipePath = id => `/receita/${encodeURIComponent(id)}`;

/** @param {number} page */
export function catalogueMetadata(page) {
  return {
    title: `Catálogo de receitas${page > 1 ? ` – Página ${page}` : ''} | ${brand}`,
    description: 'Explore o catálogo de receitas do Receitas do Que Há.',
    canonical: SITE_URL + cataloguePath(page),
  };
}

/** @param {{ id: string, title: string, image?: string | null, ingredients?: unknown, steps?: unknown, time_minutes?: number | null }} recipe @returns {Metadata} */
export function recipeMetadata(recipe) {
  const canonical = SITE_URL + recipePath(recipe.id);
  const metadata = {
    title: `${recipe.title} | ${brand}`,
    description: `Receita de ${recipe.title} com ingredientes simples e passo a passo completo no site ${brand}.`,
    canonical,
  };
  let image;
  try { if (recipe.image) image = new URL(recipe.image, SITE_URL); } catch { /* Invalid image URL. */ }
  if (!recipe.title.trim() || !image || !['https:', 'http:'].includes(image.protocol)) return metadata;

  const ingredients = recipeIngredientLinks(recipe.ingredients).map(({ text }) => text);
  const steps = recipeSteps(recipe.steps);
  return {
    ...metadata,
    recipeSchema: {
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: recipe.title,
      url: canonical,
      image: [image.href],
      ...(ingredients.length && { recipeIngredient: ingredients }),
      ...(steps.length && { recipeInstructions: steps.map(text => ({ '@type': 'HowToStep', text })) }),
      ...(Number.isInteger(recipe.time_minutes) && Number(recipe.time_minutes) > 0 && { totalTime: `PT${recipe.time_minutes}M` }),
    },
  };
}

export const missingRecipeMetadata = { title: `Receita não encontrada | ${brand}`, robots: /** @type {const} */ ('noindex') };
