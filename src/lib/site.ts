import "server-only";
import { headers } from "next/headers";

const limpa = (v?: string) => (v ?? "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");

/**
 * Endereço público do app (sem barra no fim). Usa NEXT_PUBLIC_SITE_URL quando definido;
 * sem ele, deduz do pedido atual, para que links enviados por e-mail não apontem para localhost.
 */
export async function enderecoDoSite(): Promise<string> {
  const definido = limpa(process.env.NEXT_PUBLIC_SITE_URL);
  if (definido) return definido;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) {
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}
