export const recipeSnapshotId = 'initial-public-recipe';

/** @param {string | null | undefined} text @param {string} id @param {number} now */
export function readRecipeSnapshot(text, id, now) {
  if (!text) return null;
  try {
    const { recipe, readAt } = JSON.parse(text);
    const age = now - readAt;
    // An older worker can still return a saved document during the update.
    // Allow small differences between the server and browser clocks.
    if (!Number.isFinite(readAt) || age < -2_000 || age > 30_000) return null;
    return recipe?.id === id.toLowerCase() && typeof recipe.title === 'string' ? recipe : null;
  } catch {
    return null;
  }
}
