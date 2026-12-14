// Palavras que não queremos usar como ingrediente principal
const STOPWORDS = [
  "de","da","do","dos","das",
  "uma","um","uns","umas","meia","meio",
  "dente","dentes","colher","colheres","chá","sopa","café",
  "mão","punhado","pitada","fio","folha","folhas",
  "qb","q.b","q.b.","quanto","baste"
];

const UNITS = [
  "g","kg","mg","ml","cl","dl","l"
];

const DESCRIPTORS = [
  "pequeno","pequena","pequenos","pequenas",
  "médio","média","médios","médias",
  "grande","grandes",
  "fresco","fresca","frescos","frescas",
  "congelado","congelada","congelados","congeladas",
  "picado","picada","picados","picadas",
  "opcional","opcionais",
  "gosto","aprox","aproximadamente","branco","tinto","maduro","verde","roxa","branca","maduros","madura","maduras",
  "fino","fina","escorrido","cozido","cozida","escorrida"
];

/** @param {string} text */
export function extractIngredientSlug(text) {
  const cleaned = text
    .toLowerCase()
    .replace(/[0-9]/g, "")
    .replace(/[^a-zà-ÿ\s]/gi, "")
    .split(/\s+/)
    .filter(
      (w) =>
        w &&
        w.length > 2 &&
        !STOPWORDS.includes(w) &&
        !UNITS.includes(w) &&
        !DESCRIPTORS.includes(w)
    );

  if (cleaned.length === 0) return null;

  return cleaned[cleaned.length - 1];
}

/** @param {unknown} value @param {RegExp} separator */
function recipeLines(value, separator) {
  const lines = Array.isArray(value)
    ? value.flatMap(item => String(item).split(/\n+/))
    : typeof value === 'string' ? value.split(separator) : [];
  return lines.map(line => line.trim()).filter(Boolean);
}

/** @param {unknown} value */
export const recipeIngredients = value => recipeLines(value, /\n|,|;/);

/** @param {unknown} value */
export const recipeSteps = value => recipeLines(value, /\n+/);

/** @param {unknown} value */
export const recipeIngredientLinks = value => recipeIngredients(value).flatMap(text => {
  const slug = extractIngredientSlug(text);
  return slug ? [{ text, slug }] : [];
});
