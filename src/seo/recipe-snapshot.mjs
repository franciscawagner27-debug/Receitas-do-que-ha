export const recipeSnapshotId = 'initial-public-recipe';

/** @param {string | null | undefined} text @param {string} id @param {number} now */
export function readRecipeSnapshot(text, id, now) {
  const snapshot = parseRecipeSnapshot(text, id);
  return snapshot && isFreshRecipeSnapshot(snapshot, now) ? snapshot.recipe : null;
}

/** @param {{ readAt: number }} snapshot @param {number} now */
export function isFreshRecipeSnapshot(snapshot, now) {
  const age = now - snapshot.readAt;
  return age >= -2_000 && age <= 30_000;
}

/** @param {string | null | undefined} text @param {string} id */
export function parseRecipeSnapshot(text, id) {
  if (!text) return null;
  try {
    const { recipe, readAt } = JSON.parse(text);
    if (!Number.isFinite(readAt)) return null;
    return recipe?.id === id.toLowerCase() && typeof recipe.title === 'string' ? { recipe, readAt } : null;
  } catch {
    return null;
  }
}
