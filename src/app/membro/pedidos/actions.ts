"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fimDaSemana, type TipoAjuste } from "@/lib/ajustes";
import { createClient } from "@/lib/supabase/server";

const TIPOS: TipoAjuste[] = ["ausencia", "outro_dia", "padaria", "janela", "extra"];
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;
const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" && v.trim() ? v.trim() : null; };
const voltar = (p: Record<string, string>): never => redirect(`/membro/pedidos?${new URLSearchParams(p)}`);
const limpa = (m: string) => m.replace(/^.*?:\s*/, "");

/** O cliente pede uma mudança; a equipe confirma depois. As regras de prazo e de crédito ficam no banco. */
export async function pedirAjuste(f: FormData) {
  const tipo = String(f.get("tipo") ?? "") as TipoAjuste;
  const de = String(f.get("de") ?? ""), ultima = String(f.get("ate") ?? de);
  if (!TIPOS.includes(tipo)) return voltar({ erro: "Escolha o que você precisa." });
  if (!DATA.test(de) || !DATA.test(ultima) || ultima < de) return voltar({ erro: "Escolha as semanas." });
  const dia = tipo === "outro_dia" ? Number(f.get("dia_semana")) : null;
  const ini = txt(f, "janela_inicio"), fim = txt(f, "janela_fim");
  const qtd = tipo === "extra" ? Number(f.get("qtd_extra")) : null;
  if (tipo === "outro_dia" && !(Number.isInteger(dia) && dia! >= 0 && dia! <= 6)) return voltar({ erro: "Escolha o dia." });
  if (tipo === "janela" && !(ini && fim && HORA.test(ini) && HORA.test(fim) && ini < fim)) return voltar({ erro: "Informe o horário (o início vem antes do fim)." });
  if (tipo === "extra" && !(Number.isInteger(qtd) && qtd! >= 1)) return voltar({ erro: "Informe quantos pães." });

  const supabase = await createClient();
  const { error } = await supabase.rpc("pedir_ajuste", {
    p_tipo: tipo, p_de: de, p_ate: fimDaSemana(ultima), p_dia: dia, p_janela_inicio: tipo === "janela" ? ini : null, p_janela_fim: tipo === "janela" ? fim : null,
    p_qtd: qtd, p_observacao: txt(f, "observacao"), p_usar_credito: tipo === "extra",
  });
  if (error) return voltar({ erro: limpa(error.message) });
  revalidatePath("/membro/pedidos");
  voltar({ ok: "Pedido enviado! Avisamos aqui quando a equipe confirmar." });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function cancelarPedido(id: string, _f?: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_pedido", { p_ajuste: id });
  if (error) return voltar({ erro: limpa(error.message) });
  revalidatePath("/membro/pedidos");
  voltar({ ok: "Pedido cancelado." });
}
