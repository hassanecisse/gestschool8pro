// ============================================================================
//  Utilitaires HTTP communs aux Edge Functions
// ============================================================================

// Origines autorisées (séparées par des virgules) : ex. "https://app.monsaas.com,http://localhost:5173"
// Si ALLOWED_ORIGINS est vide, on refuse toute origine navigateur autre que celle de APP_URL.
// Normalise « https://app.vercel.app/ », « https://app.vercel.app/#/connexion » ou « https://app.vercel.app/x » en « https://app.vercel.app ».
function normaliser(v: string): string {
  const t = v.trim();
  try { return new URL(t).origin; } catch { return t.replace(/\/+$/, ""); }
}
function origineAutorisee(origin: string | null): string {
  const liste = (Deno.env.get("ALLOWED_ORIGINS") ?? Deno.env.get("APP_URL") ?? "")
    .split(",").map(normaliser).filter(Boolean);
  if (origin && liste.includes(normaliser(origin))) return origin;
  return liste[0] ?? "null";
}

export function corsHeaders(req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origineAutorisee(req.headers.get("origin")),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function json(req: Request, corps: unknown, status = 200): Response {
  return new Response(JSON.stringify(corps), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json; charset=utf-8" },
  });
}

/** Réponse d'erreur normalisée : { error: { code, message } } */
export function erreur(req: Request, status: number, code: string, message: string): Response {
  return json(req, { error: { code, message } }, status);
}

/**
 * Transforme une erreur PostgreSQL levée par nos fonctions SQL
 * (format « CODE: message ») en réponse HTTP 400 exploitable par le formulaire.
 */
export function erreurSql(req: Request, e: { message?: string } | null | undefined): Response {
  const msg = e?.message ?? "Erreur inconnue";
  const m = msg.match(/^([A-Z][A-Z_]+)(?::\s*(.*))?$/s);
  if (m) return erreur(req, 400, m[1], m[2] || m[1]);
  console.error("Erreur SQL inattendue :", msg);
  return erreur(req, 500, "ERREUR_SERVEUR", "Une erreur interne est survenue.");
}

/** Lit le corps JSON (limite 50 Ko) ; renvoie null si invalide. */
export async function lireJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    const txt = await req.text();
    if (txt.length > 50_000) return null;
    return JSON.parse(txt) as T;
  } catch {
    return null;
  }
}

/** Adresse IP du client (derrière le proxy Supabase). */
export function ipClient(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";
}

/** Comparaison en temps constant (secrets, signatures). */
export function egalConstant(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const n = Math.max(ea.length, eb.length);
  for (let i = 0; i < n; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}
