import { CheckCircle2, Clock, XCircle } from "lucide-react";
import FormPedido, { type SemanaPedido } from "@/components/membro/FormPedido";
import NavMembro from "@/components/membro/NavMembro";
import { STATUS_AJUSTE, rotuloPeriodo, textoAjuste, type Ajuste } from "@/lib/ajustes";
import { numeroSemanaISO } from "@/lib/semana";
import { createClient } from "@/lib/supabase/server";
import { cancelarPedido, pedirAjuste } from "./actions";

export const dynamic = "force-dynamic";

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const fimDe = (iso: string) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
const quando = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).replace(",", "");

export default async function Pedidos({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const b = await searchParams;
  const supabase = await createClient();
  const [{ data: semanasDb }, { data: pedidos }, { data: creditos }, { count }] = await Promise.all([
    supabase.rpc("semanas_para_pedido", { p_n: 12 }),
    supabase.from("ajustes").select("*").order("criado_em", { ascending: false }).limit(20),
    supabase.from("creditos_paes").select("quantidade"),
    supabase.from("notificacoes").select("id", { count: "exact", head: true }).is("lida_em", null),
  ]);
  const agora = Date.now();
  const semanas: SemanaPedido[] = ((semanasDb ?? []) as { inicio: string; prazo: string }[]).map((s, i) => ({
    valor: s.inicio, aberta: new Date(s.prazo).getTime() > agora, prazo: quando(s.prazo),
    rotulo: `${i === 0 ? "Semana que vem" : `Semana ${numeroSemanaISO(s.inicio)}`} · ${dm(s.inicio)} a ${dm(fimDe(s.inicio))}`,
  }));
  const saldo = (creditos ?? []).reduce((t, c) => t + c.quantidade, 0);
  const lista = (pedidos ?? []) as unknown as Ajuste[];

  return (
    <>
      <main className="flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-[34px] font-bold leading-[1.1] tracking-tight">Pedidos</h1>
          <p className="text-[17px] text-stone-500">Vai viajar, quer outro dia ou buscar na padaria? Avise por aqui.</p>
        </header>

        {b.ok && <p role="status" className="rounded-2xl bg-emerald-50 p-4 text-[15px] font-medium text-emerald-800">{b.ok}</p>}
        {b.erro && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-[15px] font-medium text-red-800">{b.erro}</p>}

        <FormPedido acao={pedirAjuste} semanas={semanas} saldo={saldo} />

        {lista.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="px-1 text-[13px] font-semibold text-stone-400">Seus pedidos</h2>
            {lista.map((a) => (
              <article key={a.id} className="flex items-start gap-4 rounded-[24px] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,.04)]">
                <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full ${a.status === "aplicado" ? "bg-emerald-100 text-emerald-700" : a.status === "pendente" ? "bg-amber-100 text-amber-800" : "bg-stone-100 text-stone-500"}`} aria-hidden>
                  {a.status === "aplicado" ? <CheckCircle2 size={20} /> : a.status === "pendente" ? <Clock size={20} /> : <XCircle size={20} />}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[17px] font-semibold leading-snug">{textoAjuste(a)}</h3>
                  <p className="text-[15px] text-stone-500">{a.tipo !== "ausencia" && <>{rotuloPeriodo(a.de, a.ate)} · </>}{STATUS_AJUSTE[a.status]}</p>
                  {a.status === "pendente" && a.origem === "cliente" && (
                    <form action={cancelarPedido.bind(null, a.id)} className="mt-2"><button className="text-[14px] font-semibold text-stone-500 underline underline-offset-2">Cancelar pedido</button></form>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
      <NavMembro naoLidas={count ?? 0} />
    </>
  );
}
