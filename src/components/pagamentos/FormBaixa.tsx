"use client";

import { useRef, type ReactNode } from "react";

/**
 * Formulário de "Dar baixa". Quando o valor quita a cobrança, a linha sai da lista na hora,
 * sem esperar o servidor registrar o pagamento e refazer a página; se der erro, ela volta.
 */
export default function FormBaixa({ acao, restante, className, children }: {
  acao: (f: FormData) => Promise<{ ok: boolean }>; restante: number; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);

  async function enviar(f: FormData) {
    const digitado = Number(String(f.get("valor") ?? "").replace(/\./g, "").replace(",", "."));
    const quita = Number.isFinite(digitado) && Math.round(digitado * 100) >= restante;
    const linha = ref.current?.closest("tr") ?? null;
    const grupo = linha?.closest<HTMLElement>("section[data-grupo]") ?? null;
    const contador = grupo?.querySelector<HTMLElement>("[data-n]") ?? null;
    const antes = contador?.textContent ?? "";
    if (quita && linha) {
      linha.hidden = true;
      if (contador) {
        const n = Math.max(Number(antes) - 1, 0);
        contador.textContent = String(n);
        if (grupo && !grupo.querySelector("tr[data-busca]:not([hidden])")) grupo.hidden = true;
      }
    }
    let ok = false;
    try { ok = (await acao(f)).ok; } catch { ok = false; }
    if (!ok && quita && linha) {
      linha.hidden = false;
      if (grupo) grupo.hidden = false;
      if (contador) contador.textContent = antes;
    }
  }

  return <form ref={ref} action={enviar} className={className}>{children}</form>;
}
