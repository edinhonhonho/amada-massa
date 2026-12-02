import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Devolve ou suspende as entregas das semanas abertas conforme o atraso de cada assinatura.
 * Com ids, só essas assinaturas são reavaliadas (muito mais barato); sem ids, todas.
 */
export async function reavaliarEntregas(supabase: SupabaseClient, assinaturaIds?: string[]) {
  if (!assinaturaIds) return supabase.rpc("reavaliar_entregas");
  return Promise.all([...new Set(assinaturaIds)].map((id) => supabase.rpc("reavaliar_entregas", { p_assinatura: id })));
}
