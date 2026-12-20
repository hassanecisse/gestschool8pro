// Chiffrement AES-GCM des clés FedaPay des écoles. Secret : PAY_KEY_SECRET (≥ 32 caractères, à définir dans les Secrets Supabase).
const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function cle(): Promise<CryptoKey> {
  const s = Deno.env.get("PAY_KEY_SECRET");
  if (!s || s.length < 32) throw new Error("PAY_KEY_SECRET manquant ou trop court (32 caractères minimum)");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(s)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function chiffrer(clair: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cle(), enc.encode(clair)));
  return b64(iv) + "." + b64(ct);
}
export async function dechiffrer(v: string): Promise<string> {
  const [iv, ct] = v.split(".");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await cle(), unb64(ct)));
}
