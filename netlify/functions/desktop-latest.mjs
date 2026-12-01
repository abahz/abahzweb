// API de mise à jour de l'application Desktop : GET https://abahz.com/api/desktop/latest
//
// Lit la dernière release du dépôt GitHub abahz/deskApp et renvoie, en JSON :
//   { version, tag, publishedAt, notes, url, fileName, size, sha256 }
// L'application compare `version` à la sienne, télécharge `url`, vérifie `sha256` puis lance l'installateur.
// Publier une nouvelle release sur GitHub suffit : rien à modifier ici ni sur le site.
//
// Le résultat est gardé en cache 5 minutes sur le CDN de Netlify, pour ne pas dépasser la limite de l'API
// GitHub (60 requêtes/heure sans jeton). Variable d'environnement facultative GITHUB_TOKEN : relève cette limite.

const REPO = "abahz/deskApp";

const json = (body, status, cache) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": cache ? "public, max-age=300" : "no-store",
      ...(cache ? { "Netlify-CDN-Cache-Control": "public, durable, s-maxage=300, stale-while-revalidate=3600" } : {}),
    },
  });

export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return json({ error: "Méthode non autorisée" }, 405, false);
  }

  const headers = { Accept: "application/vnd.github+json", "User-Agent": "abahz-update-api" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  let release;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers });
    if (!res.ok) return json({ error: `GitHub a répondu ${res.status}` }, 502, false);
    release = await res.json();
  } catch {
    return json({ error: "GitHub injoignable" }, 502, false);
  }

  const version = String(release.tag_name || "").replace(/^v/i, "");
  const msis = (release.assets || []).filter((a) => a.name.toLowerCase().endsWith(".msi"));
  // Nom versionné en priorité (Abahz-1.8.6.msi) : son URL ne change pas si la release est republiée
  const asset = msis.find((a) => a.name === `Abahz-${version}.msi`) || msis.find((a) => a.name === "Abahz.msi") || msis[0];
  if (!version || !asset) return json({ error: "Aucun installateur MSI dans la dernière release" }, 502, false);

  const digest = typeof asset.digest === "string" && asset.digest.startsWith("sha256:") ? asset.digest.slice(7) : null;

  return json(
    {
      version,
      tag: release.tag_name,
      publishedAt: release.published_at,
      notes: release.body || "",
      url: asset.browser_download_url,
      fileName: asset.name,
      size: asset.size,
      sha256: digest,
    },
    200,
    true,
  );
};

export const config = { path: "/api/desktop/latest" };
