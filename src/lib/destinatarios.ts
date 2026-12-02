import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { faixasEmCache } from "@/lib/cache";
import { nomeCompleto, um } from "@/lib/dados";
import { dataBR, hojeISO, reais } from "@/lib/format";
import { primeiroDoMes, situacaoCobranca, type Faixas } from "@/lib/pagamentos";

/** Para quem vai um aviso. O código viaja como "tipo" ou "tipo:valor" (ex.: "rota:uuid"). */
export type Destinatario = { cliente_id: string; nome: string; valor?: string; vencimento?: string };
export type OpcaoSegmento = { codigo: string; rotulo: string; detalhe?: string; qtd: number; /** quantos já recebem notificação no celular */ comPush?: number };

const primeiro = (n: string) => n.trim().split(/\s+/)[0] ?? n;

type CobrancaLinha = {
  valor_centavos: number; vencimento: string; status: "pendente" | "paga" | "isenta" | "cancelada";
  assinaturas: { cliente_id: string; clientes: { nome: string; status: string } | { nome: string; status: string }[] | null } | { cliente_id: string; clientes: never }[] | null;
  pagamentos: { valor_centavos: number }[] | null;
};

/** Quem deve, com o total em aberto e o vencimento mais antigo. Uma única consulta serve "atrasados" e "pendentes". */
async function devedoresDosDois(db: SupabaseClient, faixas: Faixas): Promise<{ atrasados: Destinatario[]; pendentes: Destinatario[] }> {
  const hoje = hojeISO();
  const { data } = await db
    .from("cobrancas")
    .select("valor_centavos, vencimento, status, assinaturas(cliente_id, clientes(nome, status)), pagamentos(valor_centavos)")
    .eq("status", "pendente")
    .lte("competencia", primeiroDoMes(hoje));
  type Soma = { nome: string; aberto: number; venc: string };
  const todos = new Map<string, Soma>(), atrasados = new Map<string, Soma>();
  const soma = (m: Map<string, Soma>, id: string, nome: string, resta: number, venc: string) => {
    const atual = m.get(id);
    if (!atual) m.set(id, { nome, aberto: resta, venc });
    else { atual.aberto += resta; if (venc < atual.venc) atual.venc = venc; }
  };
  for (const c of (data ?? []) as unknown as CobrancaLinha[]) {
    const a = um(c.assinaturas as never) as { cliente_id: string; clientes: never } | null;
    const cli = um(a?.clientes) as { nome: string; status: string } | null;
    if (!a || !cli || cli.status === "cancelado") continue;
    const resta = Math.max(c.valor_centavos - (c.pagamentos ?? []).reduce((s, p) => s + p.valor_centavos, 0), 0);
    if (!resta) continue;
    soma(todos, a.cliente_id, cli.nome, resta, c.vencimento);
    const sit = situacaoCobranca(c, hoje, faixas);
    if (sit === "atrasado" || sit === "atraso_critico") soma(atrasados, a.cliente_id, cli.nome, resta, c.vencimento);
  }
  const lista = (m: Map<string, Soma>): Destinatario[] =>
    [...m].map(([cliente_id, v]) => ({ cliente_id, nome: primeiro(v.nome), valor: reais(v.aberto), vencimento: dataBR(v.venc) }));
  return { atrasados: lista(atrasados), pendentes: lista(todos) };
}

async function devedores(db: SupabaseClient, faixas: Faixas, soAtrasados: boolean): Promise<Destinatario[]> {
  const r = await devedoresDosDois(db, faixas);
  return soAtrasados ? r.atrasados : r.pendentes;
}

async function clientesPorIds(db: SupabaseClient, ids: string[]): Promise<Destinatario[]> {
  if (!ids.length) return [];
  const { data } = await db.from("clientes").select("id, nome, status").in("id", [...new Set(ids)]).neq("status", "cancelado");
  return (data ?? []).map((c) => ({ cliente_id: c.id, nome: primeiro(c.nome) }));
}

/** Resolve o código de um segmento nas pessoas que vão receber. */
export async function resolverDestinatarios(db: SupabaseClient, codigo: string): Promise<Destinatario[]> {
  const corte = codigo.indexOf(":");
  const tipo = corte < 0 ? codigo : codigo.slice(0, corte);
  const valor = corte < 0 ? undefined : codigo.slice(corte + 1);
  switch (tipo) {
    case "todos": {
      const { data } = await db.from("clientes").select("id, nome").eq("status", "ativo").range(0, 4999);
      return (data ?? []).map((c) => ({ cliente_id: c.id, nome: primeiro(c.nome) }));
    }
    case "atrasados": return devedores(db, await faixasEmCache(), true);
    case "pendentes": return devedores(db, await faixasEmCache(), false);
    case "rota": {
      const { data } = await db.from("atribuicoes_rota").select("cliente_id").eq("rota_id", valor ?? "").is("fim", null);
      return clientesPorIds(db, (data ?? []).map((x) => x.cliente_id));
    }
    case "ponto": {
      const { data } = await db.from("assinaturas").select("cliente_id").eq("ponto_coleta_id", valor ?? "").eq("status", "ativa");
      return clientesPorIds(db, (data ?? []).map((x) => x.cliente_id));
    }
    case "modalidade": {
      const { data } = await db.from("assinaturas").select("cliente_id, planos!inner(modalidade)").eq("status", "ativa").eq("planos.modalidade", valor ?? "");
      return clientesPorIds(db, (data ?? []).map((x) => x.cliente_id));
    }
    case "clientes": return clientesPorIds(db, (valor ?? "").split(",").filter(Boolean));
    default: return [];
  }
}

/** Opções do seletor "Para quem", com a quantidade de pessoas e quantas delas recebem notificação no celular. */
export async function opcoesSegmento(db: SupabaseClient, extra?: { rotas?: { id: string; nome: string }[]; alcance?: boolean }): Promise<OpcaoSegmento[]> {
  const faixas = await faixasEmCache();
  const alcance = !!extra?.alcance;
  // Poucas consultas, todas em paralelo: devedores (uma só), clientes da rota (uma só, agrupada) e, só se preciso, quem tem push.
  const [rotasTodas, devedoresLista, ativos, porRotaRows, push] = await Promise.all([
    extra?.rotas ? Promise.resolve(extra.rotas) : db.from("rotas").select("id, nome").order("nome").then((r) => (r.data ?? []) as { id: string; nome: string }[]),
    devedoresDosDois(db, faixas),
    // sem precisar dos ids (só a contagem), não traz a lista de clientes
    alcance
      ? db.from("clientes").select("id").eq("status", "ativo").range(0, 4999).then((r) => ({ ids: (r.data ?? []).map((c) => c.id as string), qtd: r.data?.length ?? 0 }))
      : db.from("clientes").select("id", { count: "exact", head: true }).eq("status", "ativo").then((r) => ({ ids: [] as string[], qtd: r.count ?? 0 })),
    extra?.rotas && !extra.rotas.length
      ? Promise.resolve({ data: [] as { rota_id: string; cliente_id: string }[] })
      : db.from("atribuicoes_rota").select("rota_id, cliente_id, clientes!inner(status)").is("fim", null).neq("clientes.status", "cancelado").range(0, 4999) as unknown as Promise<{ data: { rota_id: string; cliente_id: string }[] | null }>,
    alcance ? db.from("push_inscricoes").select("cliente_id").range(0, 4999) : Promise.resolve({ data: null }),
  ]);
  const comApp = new Set((push.data ?? []).map((x: { cliente_id: string }) => x.cliente_id));
  const daRota = new Map<string, string[]>();
  for (const x of porRotaRows.data ?? []) (daRota.get(x.rota_id) ?? daRota.set(x.rota_id, []).get(x.rota_id)!).push(x.cliente_id);
  const comPush = (ids: string[]) => (alcance ? { comPush: ids.filter((id) => comApp.has(id)).length } : {});
  const cria = (codigo: string, rotulo: string, detalhe: string, ids: string[], qtd = ids.length): OpcaoSegmento => ({ codigo, rotulo, detalhe, qtd, ...comPush(ids) });
  const idsDe = (l: Destinatario[]) => l.map((d) => d.cliente_id);
  return [
    cria("todos", "Todos os clientes", "Clientes ativos", ativos.ids, ativos.qtd),
    cria("atrasados", "Em atraso", "Mensalidade vencida", idsDe(devedoresLista.atrasados)),
    cria("pendentes", "Com mensalidade em aberto", "Vencida ou a vencer", idsDe(devedoresLista.pendentes)),
    ...rotasTodas.map((r) => cria(`rota:${r.id}`, r.nome, "Clientes da rota", daRota.get(r.id) ?? [])),
  ];
}

export { nomeCompleto };
