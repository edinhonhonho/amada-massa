import { createElement as h, type CSSProperties, type ReactNode } from "react";
import { ImageResponse } from "next/og";
import { PARADAS_POR_IMAGEM, fatiar, paginasDaImagem, type DocImagem } from "./imagem-doc.ts";

const LARGURA = 1080;
const COR = { fundo: "#fbf8f3", texto: "#1c1917", suave: "#78716c", marca: "#b45309", marcaFundo: "#fef3c7", linha: "#e7e5e4", cartao: "#ffffff" };
const ALTURA_LINHA = 152, ALTURA_LINHA_COM_TAGS = 198;

const caixa = (style: CSSProperties, ...filhos: ReactNode[]) => h("div", { style: { display: "flex", ...style } }, ...filhos);
const texto = (style: CSSProperties, t: string) => h("div", { style: { display: "flex", ...style } }, t);

/** Altura da imagem de uma página: cada parada ocupa uma linha, mais alta quando tem etiquetas. */
export function alturaDaPagina(doc: DocImagem, pagina: number): number {
  const linhas = fatiar(doc.linhas, pagina);
  const topo = 236 + (doc.levar.length ? 120 : 0);
  return topo + linhas.reduce((s, l) => s + (l.tags.length ? ALTURA_LINHA_COM_TAGS : ALTURA_LINHA), 0) + (linhas.length ? 0 : 120) + 110;
}

export function elementoDaPagina(doc: DocImagem, pagina: number) {
  const total = paginasDaImagem(doc.linhas.length);
  const linhas = fatiar(doc.linhas, pagina);
  const altura = alturaDaPagina(doc, pagina);

  const cabecalho = caixa({ flexDirection: "column", gap: 6 },
    caixa({ alignItems: "center", gap: 16 },
      texto({ fontSize: 22, color: COR.marca, fontWeight: 700, letterSpacing: 1 }, "AMADA MASSA"),
      texto({ fontSize: 22, color: COR.suave }, `semana ${doc.semana}`)),
    texto({ fontSize: 50, fontWeight: 700, color: COR.texto, lineHeight: 1.1 }, doc.titulo),
    texto({ fontSize: 27, color: COR.suave }, `${doc.subtitulo} · ${doc.paradas} ${doc.paradas === 1 ? "cliente" : "clientes"} · ${doc.totalPaes} ${doc.totalPaes === 1 ? "pão" : "pães"}`));

  const levar = doc.levar.length
    ? caixa({ marginTop: 22, padding: "18px 24px", borderRadius: 22, background: COR.marcaFundo, alignItems: "center", gap: 14, flexWrap: "wrap" },
        texto({ fontSize: 26, fontWeight: 700, color: COR.marca }, "Levar:"),
        ...doc.levar.map((x) => texto({ fontSize: 26, color: COR.texto }, `${x.qtd} ${x.nome}`)))
    : null;

  const linhasEl = linhas.length
    ? linhas.map((l) => caixa({ alignItems: "center", gap: 22, padding: "16px 24px", marginTop: 14, borderRadius: 24, background: COR.cartao, border: `1px solid ${COR.linha}`, height: l.tags.length ? ALTURA_LINHA_COM_TAGS - 14 : ALTURA_LINHA - 14 },
        caixa({ width: 56, height: 56, borderRadius: 28, background: COR.marca, color: "#fff", fontSize: 28, fontWeight: 700, alignItems: "center", justifyContent: "center", flexShrink: 0 }, h("div", { style: { display: "flex" } }, String(l.n))),
        caixa({ flexDirection: "column", flex: 1, minWidth: 0, gap: 3 },
          texto({ fontSize: 33, fontWeight: 700, color: COR.texto, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, l.titulo),
          l.detalhe ? texto({ fontSize: 25, color: COR.suave, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, l.detalhe) : null,
          l.contato ? texto({ fontSize: 23, color: COR.suave }, l.contato) : null,
          l.tags.length ? caixa({ gap: 8, marginTop: 6, flexWrap: "wrap" }, ...l.tags.map((t) => texto({ fontSize: 21, fontWeight: 700, color: "#075985", background: "#e0f2fe", padding: "3px 14px", borderRadius: 999 }, t))) : null),
        caixa({ flexDirection: "column", alignItems: "flex-end", flexShrink: 0, maxWidth: 270, gap: 2 },
          texto({ fontSize: 46, fontWeight: 700, color: COR.marca, lineHeight: 1 }, String(l.total)),
          l.paes ? texto({ fontSize: 20, color: COR.suave, textAlign: "right" }, l.paes) : null)))
    : [texto({ fontSize: 28, color: COR.suave, marginTop: 40 }, "Ninguém neste destino na semana.")];

  const rodape = caixa({ marginTop: "auto", paddingTop: 22, justifyContent: "space-between", fontSize: 22, color: COR.suave },
    h("div", { style: { display: "flex" } }, doc.rodape),
    h("div", { style: { display: "flex" } }, total > 1 ? `Imagem ${pagina} de ${total}` : ""));

  return {
    altura,
    elemento: caixa({ flexDirection: "column", width: LARGURA, height: altura, background: COR.fundo, padding: "44px 48px", fontFamily: "sans-serif" }, cabecalho, levar, ...linhasEl, rodape),
  };
}

/** Uma das imagens (PNG) de um destino. `pagina` começa em 1. */
export function imagemDaPagina(doc: DocImagem, pagina: number): ImageResponse {
  const { elemento, altura } = elementoDaPagina(doc, pagina);
  return new ImageResponse(elemento, { width: LARGURA, height: altura });
}

export { PARADAS_POR_IMAGEM };
