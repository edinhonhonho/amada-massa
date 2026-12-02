import { Ban, CalendarCheck, Check, CheckCheck, Inbox, Plus, Smartphone, UserRound } from "lucide-react";
import Link from "next/link";
import FormAjuste from "@/components/ajustes/FormAjuste";
import Avatar from "@/components/ui/Avatar";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import PageHeader from "@/components/ui/PageHeader";
import SubmitButton from "@/components/ui/SubmitButton";
import Vazio from "@/components/ui/Vazio";
import { fimDaSemana, rotuloPeriodo, semanasDoPeriodo, textoAjuste, TIPOS_AJUSTE, type Ajuste, type TipoAjuste } from "@/lib/ajustes";
import { exigirEquipe } from "@/lib/auth";
import { nomeCompleto, um } from "@/lib/dados";
import { hojeISO } from "@/lib/format";
import { adicionarDias } from "@/lib/pagamentos";
import { numeroSemanaISO, segundaDe } from "@/lib/semana";
import { aplicarAjuste, aplicarTodos, criarAjuste, encerrarAjuste } from "./actions";

type Linha = Ajuste & { clientes: { nome: string; sobrenome: string | null } | { nome: string; sobrenome: string | null }[] | null };
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ORDEM_TIPOS: TipoAjuste[] = ["ausencia", "outro_dia", "padaria", "janela", "extra"];

function quandoFoi(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `há ${Math.max(min, 1)} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return `${dm(iso.slice(0, 10))}`;
}

export default async function Ajustes({ searchParams }: { searchParams: Promise<{ semana?: string; ok?: string; erro?: string }> }) {
  const { supabase } = await exigirEquipe();
  const b = await searchParams;
  const hoje = hojeISO();
  const estaSemana = segundaDe(hoje);
  const alvo = /^\d{4}-\d{2}-\d{2}$/.test(b.semana ?? "") ? segundaDe(b.semana!) : adicionarDias(estaSemana, 7);
  const alvoFim = fimDaSemana(alvo);

  const semanasOpcoes = Array.from({ length: 30 }, (_, i) => {
    const inicio = adicionarDias(estaSemana, i * 7);
    return { valor: inicio, rotulo: `${i === 0 ? "Esta semana" : i === 1 ? "Semana que vem" : `Semana ${numeroSemanaISO(inicio)}`} · ${dm(inicio)} a ${dm(fimDaSemana(inicio))}` };
  });

  const [{ data: abertos }, { data: historico }, { data: clientes }, { data: saldosLista }, { data: semanaDb }] = await Promise.all([
    supabase.from("ajustes").select("*, clientes(nome, sobrenome)").in("status", ["pendente", "aplicado"]).gte("ate", adicionarDias(hoje, -7)).order("criado_em", { ascending: false }).limit(400),
    supabase.from("ajustes").select("*, clientes(nome, sobrenome)").in("status", ["recusado", "cancelado"]).order("criado_em", { ascending: false }).limit(15),
    supabase.from("clientes").select("id, nome, sobrenome").in("status", ["ativo", "pausado"]).order("nome").range(0, 2999),
    supabase.rpc("saldos_creditos"),
    supabase.from("semanas").select("id").eq("inicio", alvo).maybeSingle(),
  ]);

  const linhas = (abertos ?? []) as unknown as Linha[];
  const nome = (a: Linha) => nomeCompleto(um(a.clientes as never) as { nome: string; sobrenome: string | null } | null);
  const pendentes = linhas.filter((a) => a.status === "pendente").sort((x, y) => x.de.localeCompare(y.de) || y.criado_em.localeCompare(x.criado_em));
  const daSemana = linhas.filter((a) => a.status === "aplicado" && a.de <= alvoFim && a.ate >= alvo);
  const pendentesDaSemana = pendentes.filter((a) => a.de <= alvoFim && a.ate >= alvo).length;
  const saldos = Object.fromEntries(((saldosLista ?? []) as { cliente_id: string; saldo: number }[]).map((s) => [s.cliente_id, s.saldo]));
  const clientesOpcoes = (clientes ?? []).map((c) => ({ id: c.id as string, nome: nomeCompleto(c) }));
  const clientesAfetados = new Set(daSemana.map((a) => a.cliente_id)).size;

  const chips = [0, 1, 2, 3].map((i) => {
    const inicio = adicionarDias(estaSemana, i * 7);
    return { inicio, rotulo: i === 0 ? "Esta semana" : i === 1 ? "Semana que vem" : `Daqui a ${i} semanas` };
  });

  const Linha = ({ a, acoes }: { a: Linha; acoes: React.ReactNode }) => (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <Avatar nome={nome(a)} tamanho={36} />
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/clientes/${a.cliente_id}`} className="font-medium hover:underline">{nome(a)}</Link>
          <Badge tom={a.origem === "cliente" ? "azul" : "cinza"}>{a.origem === "cliente" ? <><Smartphone size={11} className="mr-1 inline" />Pediu pelo app</> : <><UserRound size={11} className="mr-1 inline" />Equipe</>}</Badge>
        </div>
        <p className="text-sm text-stone-700"><b>{textoAjuste(a)}</b>{a.tipo !== "ausencia" && <span className="text-stone-500"> · semana{semanasDoPeriodo(a.de, a.ate).length > 1 ? "s" : ""} de {rotuloPeriodo(a.de, a.ate)}</span>}</p>
        {a.observacao && <p className="text-xs text-stone-500">“{a.observacao}”</p>}
      </div>
      <span className="text-xs text-stone-400">{quandoFoi(a.criado_em)}</span>
      <div className="flex items-center gap-1.5">{acoes}</div>
    </li>
  );

  return (
    <>
      <PageHeader
        titulo="Ajustes da semana"
        subtitulo="Tudo o que os clientes pedem para mudar — pular, outro dia, padaria, horário, pães extras — num lugar só. Aplique e a programação se ajusta sozinha."
        acoes={
          <Modal titulo="Novo ajuste" descricao="Registre o que o cliente pediu. Pode valer por uma ou várias semanas." gatilho={<><Plus size={16} />Novo ajuste</>} gatilhoClasse="btn" largo>
            <FormAjuste acao={criarAjuste} clientes={clientesOpcoes} semanas={semanasOpcoes} saldos={saldos} />
          </Modal>
        }
      />

      {b.ok && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 shadow-sm">{b.ok}</p>}
      {b.erro && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800 shadow-sm">{b.erro}</p>}

      <section className="cartao mb-6 overflow-hidden !p-0" aria-labelledby="pend">
        <header className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-5 py-3.5">
          <h2 id="pend" className="font-semibold">Aguardando você</h2>
          <Badge tom={pendentes.length ? "ambar" : "cinza"}>{pendentes.length}</Badge>
          {pendentes.length > 1 && (
            <form action={aplicarTodos} className="ml-auto"><SubmitButton className="btn btn-pequeno"><CheckCheck size={14} />Aplicar todos ({pendentes.length})</SubmitButton></form>
          )}
        </header>
        {!pendentes.length ? (
          <Vazio icone={Inbox} titulo="Nada esperando" texto="Pedidos feitos pelos clientes no app e ajustes registrados sem aplicar aparecem aqui." />
        ) : (
          <ul className="divide-y divide-stone-100">
            {pendentes.map((a) => (
              <Linha key={a.id} a={a} acoes={<>
                <form action={aplicarAjuste.bind(null, a.id)}><SubmitButton className="btn btn-pequeno"><Check size={14} />Aplicar</SubmitButton></form>
                <form action={encerrarAjuste.bind(null, a.id, "recusado")}><SubmitButton className="btn-ghost btn-pequeno text-stone-600"><Ban size={14} />Recusar</SubmitButton></form>
              </>} />
            ))}
          </ul>
        )}
      </section>

      <section className="mb-3 flex flex-wrap items-center gap-2" aria-label="Escolher a semana do resumo">
        <h2 className="mr-2 text-lg font-semibold tracking-tight">Resumo de {dm(alvo)} a {dm(alvoFim)}</h2>
        {chips.map((c) => (
          <Link key={c.inicio} href={`/ajustes?semana=${c.inicio}`} aria-current={c.inicio === alvo ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-[13px] font-medium transition ${c.inicio === alvo ? "bg-stone-900 text-white shadow" : "bg-white text-stone-600 shadow-[0_1px_2px_rgba(28,25,23,.08),0_0_0_1px_rgba(28,25,23,.05)] hover:text-stone-900"}`}>{c.rotulo}</Link>
        ))}
      </section>
      <p className="mb-4 text-sm text-stone-500">
        <b className="text-stone-800">{clientesAfetados}</b> {clientesAfetados === 1 ? "cliente com mudança" : "clientes com mudanças"} nesta semana
        {pendentesDaSemana > 0 && <> · <b className="text-amber-800">{pendentesDaSemana}</b> ainda {pendentesDaSemana === 1 ? "esperando" : "esperando"} aplicação</>}
        {semanaDb ? <> · <Link href={`/semana/${semanaDb.id}`} className="link inline-flex items-center gap-1"><CalendarCheck size={14} />Abrir a semana</Link></> : <> · a semana ainda não foi planejada; os ajustes entram sozinhos quando ela for criada</>}
      </p>

      <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ORDEM_TIPOS.map((t) => {
          const itens = daSemana.filter((a) => a.tipo === t);
          return (
            <section key={t} className="cartao !p-5">
              <h3 className="cartao-titulo !mb-2">{TIPOS_AJUSTE[t].rotulo}<span className="ml-auto text-sm font-normal text-stone-400">{itens.length}</span></h3>
              {!itens.length ? <p className="text-sm text-stone-400">Ninguém</p> : (
                <ul className="flex flex-col gap-2">
                  {itens.map((a) => (
                    <li key={a.id} className="flex items-start gap-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <Link href={`/clientes/${a.cliente_id}`} className="font-medium hover:underline">{nome(a)}</Link>
                        <span className="block text-xs text-stone-500">{textoAjuste(a)}{a.observacao ? ` · ${a.observacao}` : ""}</span>
                      </div>
                      <form action={encerrarAjuste.bind(null, a.id, "cancelado")}><SubmitButton className="btn-ghost !px-2 !py-1 text-xs text-stone-500" >Cancelar</SubmitButton></form>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {(historico ?? []).length > 0 && (
        <details className="cartao !p-0">
          <summary className="cursor-pointer px-5 py-3.5 text-sm font-semibold">Recusados e cancelados recentes</summary>
          <ul className="divide-y divide-stone-100 border-t border-stone-100">
            {((historico ?? []) as unknown as Linha[]).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm text-stone-600">
                <span className="font-medium text-stone-800">{nome(a)}</span><span>{textoAjuste(a)}</span>
                <Badge tom="cinza">{a.status === "recusado" ? "Recusado" : "Cancelado"}</Badge>
                <form action={aplicarAjuste.bind(null, a.id)} className="ml-auto"><SubmitButton className="btn-ghost !px-2 !py-1 text-xs">Reaplicar</SubmitButton></form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
