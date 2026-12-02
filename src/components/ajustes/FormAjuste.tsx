"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import SubmitButton from "@/components/ui/SubmitButton";
import { TIPOS_AJUSTE, type TipoAjuste } from "@/lib/ajustes";
import { DIAS, ORDEM_DIAS } from "@/lib/horarios";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Registro de um ajuste: o cliente, o que ele pediu e para quais semanas. */
export default function FormAjuste({ acao, clientes, semanas, saldos, clienteInicial, voltarPara }: {
  acao: (f: FormData) => void | Promise<void>;
  clientes: { id: string; nome: string }[];
  semanas: { valor: string; rotulo: string }[];
  /** cliente_id → pães de crédito */
  saldos: Record<string, number>;
  clienteInicial?: string;
  /** Página para onde voltar depois de registrar (padrão: a caixa de ajustes). */
  voltarPara?: string;
}) {
  const [busca, setBusca] = useState("");
  const [cliente, setCliente] = useState(clienteInicial ?? "");
  const [tipo, setTipo] = useState<TipoAjuste>("ausencia");
  const [de, setDe] = useState(semanas[0]?.valor ?? "");
  const filtrados = useMemo(() => {
    const q = norm(busca.trim());
    return q ? clientes.filter((c) => norm(c.nome).includes(q) || c.id === cliente) : clientes;
  }, [busca, clientes, cliente]);
  const saldo = saldos[cliente] ?? 0;
  const ateOpcoes = semanas.filter((s) => s.valor >= de);

  return (
    <form action={acao} className="flex flex-col gap-4">
      {voltarPara && <input type="hidden" name="volta" value={voltarPara} />}
      <div>
        <label className="rotulo" htmlFor="aj-busca">Cliente</label>
        <div className="relative mb-2">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input id="aj-busca" className="campo !py-2 !pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do nome" autoComplete="off" disabled={!!clienteInicial} />
        </div>
        <select name="cliente_id" className="campo" required value={cliente} onChange={(e) => setCliente(e.target.value)} size={Math.min(5, Math.max(2, filtrados.length + 1))} aria-label="Escolher cliente" disabled={!!clienteInicial}>
          {!clienteInicial && <option value="" disabled>Escolha…</option>}
          {filtrados.map((c) => <option key={c.id} value={c.id}>{c.nome}{saldos[c.id] ? ` · ${saldos[c.id]} de crédito` : ""}</option>)}
        </select>
        {clienteInicial && <input type="hidden" name="cliente_id" value={clienteInicial} />}
      </div>

      <fieldset>
        <legend className="rotulo">O que o cliente pediu</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.entries(TIPOS_AJUSTE) as [TipoAjuste, (typeof TIPOS_AJUSTE)[TipoAjuste]][]).map(([k, t]) => (
            <label key={k} className={`flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 text-sm transition ${tipo === k ? "border-amber-600 bg-amber-50/60 ring-4 ring-amber-600/10" : "border-stone-200 bg-white hover:border-stone-300"}`}>
              <input type="radio" name="tipo" value={k} checked={tipo === k} onChange={() => setTipo(k)} className="sr-only" />
              <span className="font-medium">{t.rotulo}</span>
              <span className="text-xs text-stone-500">{t.dica}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="aj-de">{tipo === "ausencia" ? "Primeira semana fora" : "Semana"}</label>
          <select id="aj-de" name="de" className="campo" value={de} onChange={(e) => setDe(e.target.value)}>
            {semanas.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="aj-ate">{tipo === "ausencia" ? "Última semana fora" : "Até a semana (se valer por mais de uma)"}</label>
          <select id="aj-ate" name="ate" className="campo" key={de} defaultValue={de}>
            {ateOpcoes.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
        </div>
      </div>

      {tipo === "outro_dia" && (
        <div>
          <label className="rotulo" htmlFor="aj-dia">Receber na</label>
          <select id="aj-dia" name="dia_semana" className="campo" defaultValue="3">{ORDEM_DIAS.map((d) => <option key={d} value={d}>{DIAS[d]}</option>)}</select>
        </div>
      )}
      {tipo === "janela" && (
        <div className="grid grid-cols-2 gap-3">
          <div><label className="rotulo" htmlFor="aj-ini">Em casa a partir das</label><input id="aj-ini" name="janela_inicio" type="time" className="campo" defaultValue="11:00" required /></div>
          <div><label className="rotulo" htmlFor="aj-fim">Até as</label><input id="aj-fim" name="janela_fim" type="time" className="campo" defaultValue="13:00" required /></div>
        </div>
      )}
      {tipo === "extra" && (
        <div className="grid grid-cols-2 gap-3">
          <div><label className="rotulo" htmlFor="aj-qtd">Pães a mais</label><input id="aj-qtd" name="qtd_extra" type="number" min={1} max={50} className="campo" defaultValue={1} required /></div>
          <label className="mt-6 flex items-start gap-2 text-sm text-stone-700">
            <input type="checkbox" name="usar_credito" value="1" defaultChecked={saldo > 0} className="mt-1" />
            <span>Descontar do crédito do cliente{cliente ? <span className="block text-xs text-stone-500">{saldo > 0 ? `Saldo atual: ${saldo} ${saldo === 1 ? "pão" : "pães"}` : "Sem crédito: desmarque para dar de cortesia"}</span> : null}</span>
          </label>
        </div>
      )}
      {tipo === "padaria" && <p className="rounded-xl bg-stone-50 p-3 text-xs text-stone-600">O cliente sai da rota nesta semana e entra na lista de retirada da padaria. Depois da semana, volta ao normal sozinho.</p>}

      <div><label className="rotulo" htmlFor="aj-obs">Observação</label><input id="aj-obs" name="observacao" className="campo" placeholder="Opcional (ex.: mandou mensagem na sexta)" /></div>
      <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" name="aplicar" value="1" defaultChecked />Aplicar agora na programação</label>
      <div className="flex justify-end"><SubmitButton>Registrar ajuste</SubmitButton></div>
    </form>
  );
}
