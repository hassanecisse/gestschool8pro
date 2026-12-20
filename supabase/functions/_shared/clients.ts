// ============================================================================
//  Clients Supabase
//   • admin()  : clé SERVICE_ROLE — contourne la RLS, À N'UTILISER QUE côté serveur
//   • anon()   : clé publique — pour signUp, etc.
//   • duJeton(): client qui agit « en tant que » l'utilisateur de la requête
// ============================================================================
import { corsHeaders } from "./cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const CLE_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const CLE_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

export const admin = () =>
  createClient(URL_SB, CLE_SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

export const anon = () =>
  createClient(URL_SB, CLE_ANON, { auth: { persistSession: false, autoRefreshToken: false } });

/** Identifie l'appelant à partir de son jeton JWT. Renvoie null s'il est invalide. */
export async function utilisateurDeLaRequete(req: Request) {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const client = createClient(URL_SB, CLE_ANON, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

/** Identifiant de session (claim « session_id » du JWT Supabase), sans vérifier la signature (déjà vérifiée par getUser). */
export function sessionIdDe(req: Request): string {
  try {
    const t = (req.headers.get("Authorization") ?? "").slice(7).split(".")[1];
    const o = JSON.parse(atob(t.replace(/-/g, "+").replace(/_/g, "/")));
    return String(o.session_id ?? "");
  } catch { return ""; }
}

/**
 * Double authentification (Lot 4) : si elle est obligatoire, la session de l'appelant doit avoir saisi son code.
 * Renvoie null si tout va bien, sinon la réponse d'erreur 403 à retourner telle quelle.
 */
export async function exiger2fa(req: Request, db: ReturnType<typeof admin>, userId: string): Promise<Response | null> {
  const { data: s } = await db.from("saas_settings").select("otp_obligatoire").eq("id", 1).single();
  if (!s?.otp_obligatoire) return null;
  const sid = sessionIdDe(req);
  const { data: ok } = sid
    ? await db.from("sessions_2fa").select("user_id").eq("user_id", userId).eq("session_id", sid).gt("expire_le", new Date().toISOString()).maybeSingle()
    : { data: null };
  if (ok) return null;
  return new Response(JSON.stringify({ error: { code: "DOUBLE_AUTH_REQUISE", message: "Vérification en deux étapes requise : saisissez le code reçu par e-mail." } }),
    { status: 403, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
}
