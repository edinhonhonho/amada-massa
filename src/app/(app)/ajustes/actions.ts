"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fimDaSemana, textoAjuste, type Ajuste, type TipoAjuste } from "@/lib/ajustes";
import { exigirEquipe } from "@/lib/auth";
import { notificar } from "@/lib/notificar";

const TIPOS: TipoAjuste[] = ["ausencia", "outro_dia", "padaria", "janela", "extra"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;
const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" && v.trim() ? v.trim() : null; };

/** Para onde voltar depois da ação: a caixa de ajustes, ou a ficha do cliente de onde o formulário veio. */
const base = (f?: FormData) => { const v = f?.get("volta"); return typeof v === "string" && /^\/clientes\/[0-9a-f-]{36}$/i.test(v) ? v : "/ajustes"; };
const voltar = (params: Record<string, string>, f?: FormData): never => redirect(`${base(f)}?${new URLSearchParams(params)}`);
const atualizar = () => { revalidatePath("/ajustes"); revalidatePath("/semana/[id]", "page"); revalidatePath("/clientes/[id]", "page"); };
const mensagem = (e: { message: string }) => e.message.replace(/^.*?:\s*/, "");

/** Avisa o cliente (no app) que o pedido que ele fez foi tratado. */
async function avisarCliente(a: Pick<Ajuste, "id" | "cliente_id" | "origem" | "tipo" | "de" | "ate" | "dia_semana" | "janela_inicio" | "janela_fim" | "qtd_extra" | "usar_credito">, aceito: boolean) {
  if (a.origem !== "cliente") return;
  await notificar([{
    cliente_id: a.cliente_id, tipo: "ajuste", url: "/membro/pedidos", ref: `ajuste:${a.id}:${aceito ? "ok" : "nao"}`,
    titulo: aceito ? "Pedido confirmado ✅" : "Não foi possível atender o pedido",
    corpo: aceito ? `${textoAjuste(a)}. Já está na programação.` : `${textoAjuste(a)}. Fale com a equipe se precisar de ajuda.`,
  }]);
}

const campos = "id, cliente_id, origem, tipo, de, ate, dia_semana, janela_inicio, janela_fim, qtd_extra, usar_credito";

export async function criarAjuste(f: FormData) {
  const { supabase, usuario } = await exigirEquipe();
  const cliente = String(f.get("cliente_id") ?? "");
  const tipo = String(f.get("tipo") ?? "") as TipoAjuste;
  const de = String(f.get("de") ?? ""), ultima = String(f.get("ate") ?? de);
  if (!UUID.test(cliente)) return voltar({ erro: "Escolha o cliente." }, f);
  if (!TIPOS.includes(tipo)) return voltar({ erro: "Escolha o que o cliente pediu." }, f);
  if (!DATA.test(de) || !DATA.test(ultima)) return voltar({ erro: "Escolha a semana." }, f);
  const ate = fimDaSemana(ultima);
  if (ate < de) return voltar({ erro: "A última semana não pode vir antes da primeira." }, f);

  const dia = tipo === "outro_dia" ? Number(f.get("dia_semana")) : null;
  const ini = txt(f, "janela_inicio"), fim = txt(f, "janela_fim");
  const qtd = tipo === "extra" ? Number(f.get("qtd_extra")) : null;
  if (tipo === "outro_dia" && !(Number.isInteger(dia) && dia! >= 0 && dia! <= 6)) return voltar({ erro: "Escolha o dia da semana." }, f);
  if (tipo === "janela" && !(ini && fim && HORA.test(ini) && HORA.test(fim) && ini < fim)) return voltar({ erro: "Informe o horário de início e de fim (o início vem antes)." }, f);
  if (tipo === "extra" && !(Number.isInteger(qtd) && qtd! >= 1 && qtd! <= 50)) return voltar({ erro: "Informe quantos pães a mais." }, f);

  const { data, error } = await supabase.from("ajustes").insert({
    cliente_id: cliente, tipo, de, ate, dia_semana: dia, janela_inicio: tipo === "janela" ? ini : null, janela_fim: tipo === "janela" ? fim : null,
    qtd_extra: qtd, usar_credito: tipo === "extra" && f.get("usar_credito") === "1", observacao: txt(f, "observacao"), origem: "equipe", criado_por: usuario.id,
  }).select("id").single();
  if (error || !data) return voltar({ erro: `Não foi possível registrar: ${error ? mensagem(error) : "tente de novo"}` }, f);

  if (f.get("aplicar") === "1") {
    const r = await supabase.rpc("aplicar_ajuste", { p_ajuste: data.id });
    if (r.error) { atualizar(); return voltar({ erro: `Registrado, mas não foi possível aplicar: ${mensagem(r.error)}` }, f); }
  }
  atualizar();
  voltar({ ok: f.get("aplicar") === "1" ? "Ajuste registrado e aplicado." : "Ajuste registrado. Falta aplicar." }, f);
}

async function carregar(supabase: Awaited<ReturnType<typeof exigirEquipe>>["supabase"], id: string) {
  const { data } = await supabase.from("ajustes").select(campos).eq("id", id).single();
  return data as Pick<Ajuste, "id" | "cliente_id" | "origem" | "tipo" | "de" | "ate" | "dia_semana" | "janela_inicio" | "janela_fim" | "qtd_extra" | "usar_credito"> | null;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function aplicarAjuste(id: string, _f?: FormData) {
  const { supabase } = await exigirEquipe();
  const a = await carregar(supabase, id);
  const r = await supabase.rpc("aplicar_ajuste", { p_ajuste: id });
  if (r.error) return voltar({ erro: mensagem(r.error) });
  if (a) await avisarCliente(a, true);
  atualizar();
  voltar({ ok: "Ajuste aplicado." });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function encerrarAjuste(id: string, novo: "recusado" | "cancelado", _f?: FormData) {
  const { supabase } = await exigirEquipe();
  const a = await carregar(supabase, id);
  const r = await supabase.rpc("encerrar_ajuste", { p_ajuste: id, p_novo: novo });
  if (r.error) return voltar({ erro: mensagem(r.error) });
  if (a && novo === "recusado") await avisarCliente(a, false);
  atualizar();
  voltar({ ok: novo === "recusado" ? "Pedido recusado." : "Ajuste cancelado e desfeito." });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function aplicarTodos(_f?: FormData) {
  const { supabase } = await exigirEquipe();
  const { data: pendentes } = await supabase.from("ajustes").select(campos).eq("status", "pendente");
  const r = await supabase.rpc("aplicar_ajustes_pendentes");
  if (r.error) return voltar({ erro: mensagem(r.error) });
  const linha = (Array.isArray(r.data) ? r.data[0] : r.data) as { aplicados: number; falhas: { id: string; erro: string }[] } | null;
  const falharam = new Set((linha?.falhas ?? []).map((x) => x.id));
  const feitos = ((pendentes ?? []) as Parameters<typeof avisarCliente>[0][]).filter((a) => !falharam.has(a.id));
  await Promise.all(feitos.map((a) => avisarCliente(a, true)));
  atualizar();
  const falhas = linha?.falhas ?? [];
  voltar(falhas.length
    ? { ok: `${linha?.aplicados ?? 0} aplicados.`, erro: `${falhas.length} não puderam ser aplicados: ${[...new Set(falhas.map((x) => x.erro))].join("; ")}` }
    : { ok: `${linha?.aplicados ?? 0} ${linha?.aplicados === 1 ? "ajuste aplicado" : "ajustes aplicados"}.` });
}

/** Lança crédito de pães (ou baixa manual, com número negativo) na ficha do cliente. */
export async function lancarCredito(clienteId: string, f: FormData) {
  const { supabase } = await exigirEquipe();
  const destino = `/clientes/${clienteId}`;
  const qtd = Number(f.get("quantidade"));
  if (!Number.isInteger(qtd) || qtd === 0) return redirect(`${destino}?erro=${encodeURIComponent("Informe a quantidade de pães (use negativo para descontar).")}`);
  const { error } = await supabase.rpc("lancar_credito", { p_cliente: clienteId, p_quantidade: qtd, p_motivo: txt(f, "motivo") });
  if (error) return redirect(`${destino}?erro=${encodeURIComponent(mensagem(error))}`);
  revalidatePath(destino);
  revalidatePath("/semana/[id]", "page");
  redirect(destino);
}
