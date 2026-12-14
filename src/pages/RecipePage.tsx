import { useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import RecipeDetail from "../components/RecipeDetail";
import Header from "../components/Header"; 
import type { Recipe } from "../types";
import { applyMetadata } from "../seo/browser";
import { missingRecipeMetadata, recipeMetadata } from "../seo/metadata.mjs";
import { isFreshRecipeSnapshot, parseRecipeSnapshot, recipeSnapshotId } from "../seo/recipe-snapshot.mjs";
import { readRecipe } from "../seo/recipe-read.mjs";
import { findCachedRecipe } from "../lib/recipeCatalogue";

export default function RecipePage() {
  const { id = "" } = useParams();
  const [initial] = useState(() => {
    const title = document.head.querySelector('title');
    return {
      snapshot: parseRecipeSnapshot(document.getElementById(recipeSnapshotId)?.textContent, id),
      status: title?.dataset.recipeId === id ? title.dataset.recipeStatus : undefined,
    };
  });
  const [recipe, setRecipe] = useState<Recipe | null>(initial.snapshot?.recipe ?? null);
  const [status, setStatus] = useState(initial.status === '404' ? 'missing' : initial.status === '503' ? 'unavailable' : 'loading');

  // Favoritos (para manter o comportamento igual ao da HomePage)
  const [favorites, setFavorites] = useState<number[]>(() => {
    const saved = localStorage.getItem("favorites");
    return saved ? JSON.parse(saved) : [];
  });

  const toggleFavorite = (id: number) => {
    setFavorites((prev) => {
      const updated = prev.includes(id)
        ? prev.filter((f) => f !== id)
        : [...prev, id];

      localStorage.setItem("favorites", JSON.stringify(updated));
      return updated;
    });
  };

  useEffect(() => {
    let active = true;

    async function fetchRecipe() {
      // Let the first effect finish cancelling before a Strict Mode re-run makes a request.
      await Promise.resolve();
      if (!active) return;
      document.getElementById(recipeSnapshotId)?.remove();
      if (initial.status === '404') return;
      const { snapshot } = initial;
      if (navigator.onLine && snapshot && isFreshRecipeSnapshot(snapshot, Date.now())) {
        try {
          const { data: { session }, error } = await supabase.auth.getSession();
          if (!active) return;
          if (!session && !error) {
            setStatus('ready');
            return;
          }
        } catch { /* The public snapshot remains available if the live read fails. */ }
      }

      if (!active) return;
      const result = await readRecipe(id, () => supabase
        .from("recipes")
        .select("*")
        .eq("id", id)
        .maybeSingle<Recipe>(), () => snapshot?.recipe ?? findCachedRecipe(id.toLowerCase()));
      if (!active) return;
      setRecipe(result.recipe);
      setStatus(result.kind);
      if (result.recipe) {
        applyMetadata(recipeMetadata(result.recipe));
      } else if (result.kind === 'missing') {
        applyMetadata(missingRecipeMetadata);
      }
    }

    fetchRecipe();
    return () => { active = false; };
  }, [id, initial]);

  if (!recipe) {
    if (status === 'missing') return <p className="p-6">Receita não encontrada.</p>;
    if (status === 'unavailable') return <p className="p-6">Receita temporariamente indisponível. Tente novamente.</p>;
    return <p className="p-6">A carregar receita...</p>;
  }

  return (
    <div className="min-h-screen bg-beige text-charcoal font-sans">
    <Header
  onSelect={(category) => {
    const cat = category.toLowerCase().replace(/\s+/g, "-");
    window.location.href = `/?cat=${cat}`;
  }}
/>
      <main className="max-w-3xl mx-auto bg-white rounded-2xl shadow-soft p-6 mt-10 mb-16">
        <RecipeDetail
          recipe={recipe}
          onBack={() => window.history.back()}
          favorites={favorites}
          toggleFavorite={toggleFavorite}
        />
      </main>

      <footer className="text-center py-8 text-sm text-olive">
        <p>Feito com ❤️ em Portugal</p>
        <p>© 2025 Receitas do Que Há — Todos os direitos reservados</p>
        <p>
          <a
            href="mailto:contacto@receitasdoqueha.pt"
            className="underline hover:text-terra transition"
          >
            contacto@receitasdoqueha.pt
          </a>
        </p>
      </footer>
    </div>
  );
}
