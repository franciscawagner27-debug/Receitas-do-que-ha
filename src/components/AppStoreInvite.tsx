const appStoreId = "id6825818170";
const appStoreUrl = `https://apps.apple.com/pt/app/receitas-do-que-h%C3%A1/${appStoreId}`;

function getAppStoreUrl(campaignLink: string | undefined) {
  if (!campaignLink) return appStoreUrl;

  try {
    const url = new URL(campaignLink.trim());
    const sameApp = url.origin === "https://apps.apple.com"
      && !url.username && !url.password
      && url.pathname.replace(/\/$/, "").endsWith(`/${appStoreId}`);
    return sameApp ? url.href : appStoreUrl;
  } catch {
    return appStoreUrl;
  }
}

const downloadUrl = getAppStoreUrl(import.meta.env.VITE_APP_STORE_CAMPAIGN_URL);

export default function AppStoreInvite() {
  return (
    <aside
      aria-label="Aplicação para iPhone"
      className="flex flex-col gap-3 rounded-2xl border border-olive/30 bg-beige-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5"
    >
      <div className="flex items-start gap-3 sm:items-center">
        <img
          src="/icons/app-icon-ios.png"
          alt=""
          width={56}
          height={56}
          loading="lazy"
          decoding="async"
          className="h-12 w-12 shrink-0 sm:h-14 sm:w-14"
        />
        <div>
          <p className="font-semibold leading-snug text-[#52633e]">
            Leve o Receitas do Que Há consigo
          </p>
          <p className="mt-1 text-sm leading-snug text-charcoal">
            Ideias para cozinhar com o que tem em casa. App gratuita para iPhone.
          </p>
        </div>
      </div>
      <a
        href={downloadUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center justify-center self-start rounded-full bg-[#52633e] px-4 py-2 text-center text-sm font-semibold text-white transition-colors hover:bg-[#3c4b2d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52633e] sm:shrink-0 sm:self-auto"
      >
        Descarregar na App Store
        <span className="sr-only"> (abre num novo separador)</span>
      </a>
    </aside>
  );
}
