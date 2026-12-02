"use client";

import { Download, ImageDown, Loader2, Share2, X } from "lucide-react";
import { useRef, useState } from "react";

export type ImagemDestino = { destino: string; nome: string; tipo: string; paginas: number };
type Arquivos = Record<string, File[]>;

const urlDe = (semana: string, destino: string, p: number) => `/semana/${semana}/imagem/${destino}?p=${p}`;

function baixar(arquivos: File[]) {
  for (const f of arquivos) {
    const url = URL.createObjectURL(f);
    const a = Object.assign(document.createElement("a"), { href: url, download: f.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/**
 * Imagens das rotas para mandar no WhatsApp: baixa tudo de uma vez ou abre o compartilhamento do celular
 * (o PDF pesado nem sempre abre no aparelho da equipe de entrega; a imagem sempre abre).
 */
export default function ImagensRotas({ semanaId, imagens, inicio }: { semanaId: string; imagens: ImagemDestino[]; inicio: string }) {
  const caixa = useRef<HTMLDialogElement>(null);
  const [arquivos, setArquivos] = useState<Arquivos | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function abrir() {
    caixa.current?.showModal();
    if (arquivos || carregando) return;
    setCarregando(true); setErro(null);
    try {
      const pares = await Promise.all(imagens.map(async (im) => {
        const arqs = await Promise.all(Array.from({ length: im.paginas }, async (_, i) => {
          const r = await fetch(urlDe(semanaId, im.destino, i + 1));
          if (!r.ok) throw new Error(`${im.nome}: ${r.status}`);
          const nome = `${im.destino}-${inicio}${im.paginas > 1 ? `-${i + 1}` : ""}.png`;
          return new File([await r.blob()], nome, { type: "image/png" });
        }));
        return [im.destino, arqs] as const;
      }));
      setArquivos(Object.fromEntries(pares));
    } catch (e) {
      setErro(`Não foi possível gerar as imagens (${e instanceof Error ? e.message : "erro"}). Tente de novo.`);
    } finally { setCarregando(false); }
  }

  async function compartilhar(lista: File[], titulo: string) {
    setAviso(null);
    try {
      if (navigator.canShare?.({ files: lista })) { await navigator.share({ files: lista, title: titulo }); return; }
      baixar(lista);
      setAviso("Este aparelho não abre o compartilhamento direto: as imagens foram baixadas. Envie-as pelo WhatsApp.");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // a pessoa fechou o compartilhamento
      baixar(lista);
      setAviso("As imagens foram baixadas. Envie-as pelo WhatsApp.");
    }
  }

  const todas = arquivos ? imagens.flatMap((im) => arquivos[im.destino] ?? []) : [];
  const rotulo = (tipo: string) => (tipo === "entrega" ? "Entrega" : tipo === "padaria" ? "Padaria" : tipo === "ponto" ? "Ponto" : "Produção");

  return (
    <>
      <button type="button" className="btn-sec" onClick={abrir}><ImageDown size={16} />Imagens das rotas</button>
      <dialog ref={caixa} className="modal modal-largo" onClick={(e) => { if (e.target === caixa.current) caixa.current?.close(); }}>
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-start gap-3 border-b border-stone-100 px-6 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold tracking-tight">Imagens das rotas</h2>
              <p className="mt-0.5 text-sm text-stone-500">Prontas para o WhatsApp: abrem em qualquer celular, sem precisar de leitor de PDF.</p>
            </div>
            <button type="button" tabIndex={-1} onClick={() => caixa.current?.close()} className="btn-ghost -mr-2 !p-1.5" aria-label="Fechar"><X size={18} /></button>
          </header>
          <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5">
            {carregando && <p className="flex items-center gap-2 text-sm text-stone-600" role="status"><Loader2 size={16} className="animate-spin" />Gerando as imagens…</p>}
            {erro && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
            {aviso && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{aviso}</p>}
            {arquivos && (
              <button type="button" className="btn self-start" onClick={() => compartilhar(todas, `Rotas da semana de ${inicio}`)}><Share2 size={16} />Compartilhar todas ({todas.length} {todas.length === 1 ? "imagem" : "imagens"})</button>
            )}
            <ul className="divide-y divide-stone-100">
              {imagens.map((im) => (
                <li key={im.destino} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <span className="font-medium">{im.nome}</span><span className="ml-2 text-xs text-stone-400">{rotulo(im.tipo)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from({ length: im.paginas }, (_, i) => (
                      <a key={i} href={urlDe(semanaId, im.destino, i + 1)} target="_blank" className="btn-ghost !px-2 !py-1 text-xs"><Download size={13} />{im.paginas > 1 ? `Imagem ${i + 1}` : "Abrir"}</a>
                    ))}
                    {arquivos?.[im.destino] && <button type="button" className="btn-sec btn-pequeno" onClick={() => compartilhar(arquivos[im.destino], im.nome)}><Share2 size={13} />Compartilhar</button>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </dialog>
    </>
  );
}
