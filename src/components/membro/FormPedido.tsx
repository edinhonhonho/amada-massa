"use client";

import { useState } from "react";
import SubmitButton from "@/components/ui/SubmitButton";
import { TIPOS_AJUSTE, type TipoAjuste } from "@/lib/ajustes";
import { DIAS, ORDEM_DIAS } from "@/lib/horarios";

export type SemanaPedido = { valor: string; rotulo: string; aberta: boolean; prazo: string };

const campo = "w-full rounded-2xl border border-stone-200 bg-white px-4 py-3.5 text-[16px] outline-none transition focus:border-amber-600 focus:ring-4 focus:ring-amber-600/10";
const ROTULOS: Record<TipoAjuste, string> = {
  ausencia: "Vou ficar fora", outro_dia: "Receber em outro dia", padaria: "Vou buscar na padaria", janela: "Só estou em casa num horário", extra: "Receber pães a mais",
};

/** Pedido de mudança feito pelo próprio cliente, em linguagem simples. */
export default function FormPedido({ acao, semanas, saldo }: { acao: (f: FormData) => void | Promise<void>; semanas: SemanaPedido[]; saldo: number }) {
  const abertas = semanas.filter((s) => s.aberta);
  const [tipo, setTipo] = useState<TipoAjuste>("ausencia");
  const [de, setDe] = useState(abertas[0]?.valor ?? "");
  const tipos = (Object.keys(TIPOS_AJUSTE) as TipoAjuste[]).filter((t) => t !== "extra" || saldo > 0);

  if (!abertas.length) return <p className="rounded-[24px] bg-white p-5 text-[15px] text-stone-600">O prazo para pedir mudanças das próximas semanas já passou. Fale com a equipe pelo WhatsApp.</p>;

  return (
    <form action={acao} className="flex flex-col gap-5 rounded-[28px] bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,.04),0_14px_32px_-22px_rgba(28,25,23,.25)]">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">O que você precisa?</legend>
        {tipos.map((t) => (
          <label key={t} className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3.5 text-[16px] transition active:scale-[.99] ${tipo === t ? "border-amber-600 bg-amber-50 font-semibold" : "border-stone-200"}`}>
            <input type="radio" name="tipo" value={t} checked={tipo === t} onChange={() => setTipo(t)} className="sr-only" />
            <span className={`size-5 shrink-0 rounded-full border-2 ${tipo === t ? "border-amber-600 bg-amber-600 shadow-[inset_0_0_0_3px_white]" : "border-stone-300"}`} aria-hidden />
            {ROTULOS[t]}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-3">
        <div>
          <label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-de">{tipo === "ausencia" ? "A partir de qual semana?" : "Em qual semana?"}</label>
          <select id="p-de" name="de" className={campo} value={de} onChange={(e) => setDe(e.target.value)}>
            {abertas.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
          <p className="mt-1 text-[13px] text-stone-500">Pode pedir até {abertas.find((s) => s.valor === de)?.prazo ?? "—"} da semana anterior.</p>
        </div>
        <div>
          <label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-ate">{tipo === "ausencia" ? "Até qual semana?" : "Vale até qual semana?"}</label>
          <select id="p-ate" name="ate" key={de} className={campo} defaultValue={de}>
            {abertas.filter((s) => s.valor >= de).map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
        </div>
      </div>

      {tipo === "outro_dia" && (
        <div><label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-dia">Qual dia é melhor?</label>
          <select id="p-dia" name="dia_semana" className={campo} defaultValue="3">{ORDEM_DIAS.map((d) => <option key={d} value={d}>{DIAS[d]}</option>)}</select></div>
      )}
      {tipo === "janela" && (
        <div className="grid grid-cols-2 gap-3">
          <div><label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-ini">Em casa a partir das</label><input id="p-ini" type="time" name="janela_inicio" className={campo} defaultValue="11:00" required /></div>
          <div><label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-fim">Até as</label><input id="p-fim" type="time" name="janela_fim" className={campo} defaultValue="13:00" required /></div>
        </div>
      )}
      {tipo === "extra" && (
        <div><label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-qtd">Quantos pães a mais?</label>
          <input id="p-qtd" type="number" name="qtd_extra" min={1} max={saldo} defaultValue={1} className={campo} required />
          <p className="mt-1 text-[13px] text-stone-500">Você tem {saldo} {saldo === 1 ? "pão" : "pães"} de crédito (pães que ficaram a receber).</p></div>
      )}
      {tipo === "padaria" && <p className="rounded-2xl bg-stone-50 p-4 text-[15px] text-stone-600">Nessa semana você retira o pão na padaria, em vez de receber em casa.</p>}

      <div><label className="mb-1.5 block text-[14px] font-medium text-stone-600" htmlFor="p-obs">Quer avisar mais alguma coisa?</label>
        <input id="p-obs" name="observacao" className={campo} placeholder="Opcional" maxLength={200} /></div>

      <SubmitButton className="flex items-center justify-center gap-2 rounded-full bg-stone-900 px-6 py-4 text-[17px] font-semibold text-white transition active:scale-[.98] disabled:opacity-60">Enviar pedido</SubmitButton>
    </form>
  );
}
