import { isRecipeId } from './metadata.mjs';

/**
 * @template {{ id: string, title: string }} Recipe
 * @param {string} id
 * @param {() => PromiseLike<{ data: Recipe | null, error: unknown }>} read
 * @param {() => Recipe | null} fallback
 */
export async function readRecipe(id, read, fallback) {
  if (!isRecipeId(id)) return { kind: 'missing', recipe: null };
  try {
    const { data, error } = await read();
    if (!error && data === null) return { kind: 'missing', recipe: null };
    if (!error && data?.id === id.toLowerCase() && typeof data.title === 'string') {
      return { kind: 'ready', recipe: data };
    }
  } catch {
    // Transport failures and unsuccessful reads use the same fallback.
  }
  const recipe = fallback();
  return {
    kind: 'unavailable',
    recipe: recipe?.id === id.toLowerCase() && typeof recipe.title === 'string' ? recipe : null,
  };
}
