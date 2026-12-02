"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin, exigirEquipe } from "@/lib/auth";
import { paraCentavos } from "@/lib/format";

const txt = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const FORMAS = ["pix", "transferencia", "debito_automatico", "dinheiro", "outro"];
const DATA = /^\d{4}-\d{2}-\d{2}$/;

// Cada ação abaixo é uma única chamada ao banco (função SQL): grava tudo ou nada, sem pedidos soltos no meio.

export async function darBaixa(f: FormData): Promise<{ ok: boolean }> {
  const { supabase } = await exigirEquipe();
  const valor = paraCentavos(String(f.get("valor") ?? ""));
  if (!valor || valor <= 0) return { ok: false };
  const data = txt(f, "data");
  const forma = txt(f, "forma") ?? "pix";
  const { error } = await supabase.rpc("registrar_pagamento", {
    p_cobranca: String(f.get("cobranca_id")),
    p_valor: valor,
    p_data: data && DATA.test(data) ? data : null,
    p_forma: FORMAS.includes(forma) ? forma : "pix",
    p_observacao: txt(f, "observacao"),
  });
  revalidatePath("/pagamentos");
  return { ok: !error };
}

export async function estornarPagamento(f: FormData) {
  const { supabase } = await exigirAdmin();
  await supabase.rpc("estornar_pagamento", { p_pagamento: String(f.get("pagamento_id")) });
  revalidatePath("/pagamentos");
}

/** Ajusta valor (com justificativa) ou isenta/cancela/reabre a cobrança. */
export async function ajustarCobranca(f: FormData) {
  const { supabase } = await exigirEquipe();
  const acao = String(f.get("acao"));
  const valor = acao === "valor" ? paraCentavos(String(f.get("valor") ?? "")) : null;
  if (acao === "valor" && valor === null) return;
  await supabase.rpc("ajustar_cobranca", {
    p_cobranca: String(f.get("cobranca_id")),
    p_acao: acao,
    p_valor: valor,
    p_justificativa: txt(f, "justificativa"),
  });
  revalidatePath("/pagamentos");
}
