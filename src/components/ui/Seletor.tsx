"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export type OpcaoSeletor = { valor: string; rotulo: string };

/**
 * Lista suspensa própria (no lugar do <select> nativo): destaca o filtro ativo, rola quando é longa,
 * fecha com Esc ou clique fora e se opera pelo teclado (↑ ↓ Enter, Home, End).
 */
export default function Seletor({ valor, opcoes, todas, icone, rotulo, onChange }: {
  valor: string | undefined; opcoes: OpcaoSeletor[]; todas: string; icone?: ReactNode; rotulo: string; onChange: (v: string | undefined) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [foco, setFoco] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const id = useId();
  const itens: OpcaoSeletor[] = [{ valor: "", rotulo: todas }, ...opcoes];
  const atual = itens.find((o) => o.valor === (valor ?? "")) ?? itens[0];
  const filtrado = !!valor;

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto]);

  useEffect(() => {
    if (aberto) document.getElementById(`${id}-${foco}`)?.scrollIntoView({ block: "nearest" });
  }, [aberto, foco, id]);

  function abrir() {
    setFoco(Math.max(0, itens.findIndex((o) => o.valor === (valor ?? ""))));
    setAberto(true);
  }
  function escolher(i: number) {
    setAberto(false);
    const v = itens[i].valor;
    if (v !== (valor ?? "")) onChange(v || undefined);
  }
  function tecla(e: React.KeyboardEvent) {
    if (!aberto) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); abrir(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setAberto(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setFoco((f) => Math.min(f + 1, itens.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setFoco((f) => Math.max(f - 1, 0)); }
    else if (e.key === "Home") { e.preventDefault(); setFoco(0); }
    else if (e.key === "End") { e.preventDefault(); setFoco(itens.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolher(foco); }
    else if (e.key === "Tab") setAberto(false);
  }

  return (
    <div ref={raiz} className="relative" onKeyDown={tecla}>
      <button
        type="button" role="combobox" aria-label={rotulo} aria-haspopup="listbox" aria-expanded={aberto} aria-controls={`${id}-lista`}
        onClick={() => (aberto ? setAberto(false) : abrir())}
        className={`flex h-[42px] items-center gap-2 rounded-xl border bg-white pl-3 text-[15px] shadow-sm outline-none transition focus-visible:ring-4 focus-visible:ring-amber-600/10 ${filtrado ? "border-amber-600/60 text-stone-900 ring-4 ring-amber-600/10 pr-1.5" : "border-stone-200/80 text-stone-700 hover:border-stone-300 pr-3"} ${aberto ? "border-amber-600" : ""}`}
      >
        {icone && <span className="text-stone-400" aria-hidden>{icone}</span>}
        <span className="max-w-[11rem] truncate">{atual.rotulo}</span>
        {filtrado
          ? <span role="button" tabIndex={-1} aria-label={`Limpar filtro: ${rotulo}`} onClick={(e) => { e.stopPropagation(); setAberto(false); onChange(undefined); }} className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"><X size={14} /></span>
          : <ChevronDown size={16} className={`text-stone-400 transition ${aberto ? "rotate-180" : ""}`} aria-hidden />}
      </button>
      {aberto && (
        <ul
          id={`${id}-lista`} role="listbox" aria-label={rotulo}
          className="entra absolute left-0 top-[calc(100%+6px)] z-30 max-h-72 min-w-full w-max max-w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(28,25,23,.25),0_0_0_1px_rgba(28,25,23,.07)]"
        >
          {itens.map((o, i) => {
            const sel = o.valor === (valor ?? "");
            return (
              <li
                key={o.valor || "todas"} id={`${id}-${i}`} role="option" aria-selected={sel}
                onPointerEnter={() => setFoco(i)} onClick={() => escolher(i)}
                className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm ${i === foco ? "bg-stone-100" : ""} ${sel ? "font-medium text-stone-900" : "text-stone-600"} ${i === 0 && opcoes.length ? "mb-1 border-b border-stone-100 rounded-b-none pb-2.5" : ""}`}
              >
                <span className="flex-1 truncate">{o.rotulo}</span>
                {sel && <Check size={15} className="shrink-0 text-amber-700" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
