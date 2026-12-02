import { DIAS } from "./horarios.ts";
import { estaAtiva } from "./ativa.ts";
import type { Grupo, LinhaEntrega, SemanaCompleta } from "./planejamento.ts";

/** Conteúdo das imagens de rota (para mandar no WhatsApp). Puro, para ser testável. */
export type LinhaImagem = { n: number; titulo: string; detalhe: string; contato: string; tags: string[]; paes: string; total: number };
export type DocImagem = {
  titulo: string; subtitulo: string; semana: string;
  levar: { nome: string; qtd: number }[]; totalPaes: number; paradas: number;
  linhas: LinhaImagem[]; rodape: string;
};

export const PARADAS_POR_IMAGEM = 8;
/** Quantas imagens um destino com n linhas gera (sempre pelo menos uma). */
export const paginasDaImagem = (n: number) => Math.max(1, Math.ceil(n / PARADAS_POR_IMAGEM));
export const fatiar = <T>(linhas: T[], pagina: number) => linhas.slice((pagina - 1) * PARADAS_POR_IMAGEM, pagina * PARADAS_POR_IMAGEM);

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const semanaTexto = (s: { inicio: string; fim: string }) => `${dm(s.inicio)} a ${dm(s.fim)}`;

export function telefoneBR(t: string | null | undefined): string {
  const d = (t ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : (t ?? "");
}

/** Avisos de uma parada: outro dia, janela de horário, pães extras e retirada só nesta semana. */
export const tagsDaLinha = (l: LinhaEntrega, entrega: boolean): string[] => [
  l.dia != null ? `Entregar ${DIAS[l.dia].toLowerCase()}` : "",
  l.janela ? `Em casa ${l.janela}` : "",
  l.extra > 0 ? `+${l.extra} extra` : "",
  l.padaria && !entrega ? "Só nesta semana" : "",
].filter(Boolean);

const levar = (dados: SemanaCompleta, totais: Record<string, number>) => dados.paes.map((p) => ({ nome: p.nome, qtd: totais[p.id] ?? 0 })).filter((x) => x.qtd > 0);

/** "2 Tradicional · 2 Sementes" (só o que o cliente leva). */
const resumoPaes = (dados: SemanaCompleta, quantidades: Record<string, number>) =>
  dados.paes.map((p) => ({ nome: p.nome, q: quantidades[p.id] ?? 0 })).filter((x) => x.q > 0).map((x) => `${x.q} ${x.nome}`).join(" · ");

export function docImagemDoGrupo(dados: SemanaCompleta, g: Grupo): DocImagem {
  const ativas = g.linhas.filter((l) => estaAtiva(l.status));
  const entrega = g.tipo === "entrega";
  const nome = g.chave === "rota:sem" ? "clientes sem rota" : g.nome;
  return {
    titulo: entrega ? `Entrega · ${nome}` : `${g.tipo === "padaria" ? "Retirada na padaria" : "Retirada"} · ${nome}`,
    subtitulo: entrega ? "Paradas na ordem de entrega" : "Quem retira nesta semana",
    semana: semanaTexto(dados.semana),
    levar: levar(dados, g.totais), totalPaes: g.totalPaes, paradas: g.ativos,
    linhas: ativas.map((l, i) => ({
      n: i + 1, titulo: l.nome,
      detalhe: entrega ? [l.endereco, l.bairro].filter(Boolean).join(" · ") || "Endereço não informado" : l.bairro ?? "",
      contato: telefoneBR(l.whatsapp),
      tags: tagsDaLinha(l, entrega),
      paes: resumoPaes(dados, l.quantidades), total: l.qtd,
    })),
    rodape: `${nome} · semana ${semanaTexto(dados.semana)}`,
  };
}

export function docImagemProducao(dados: SemanaCompleta): DocImagem {
  return {
    titulo: "Produção da semana", subtitulo: dados.paes.length ? dados.paes.map((p) => p.nome).join(" · ") : "Pães ainda não definidos",
    semana: semanaTexto(dados.semana), levar: levar(dados, dados.totaisPorPao), totalPaes: dados.totalPaes, paradas: dados.clientes,
    linhas: dados.grupos.map((g, i) => ({
      n: i + 1, titulo: g.chave === "rota:sem" ? "Entrega sem rota" : g.nome,
      detalhe: `${g.tipo === "entrega" ? "Entrega" : g.tipo === "padaria" ? "Padaria" : "Ponto de coleta"} · ${g.ativos} ${g.ativos === 1 ? "cliente" : "clientes"}`,
      contato: "", tags: [], paes: resumoPaes(dados, g.totais), total: g.totalPaes,
    })),
    rodape: `Produção · semana ${semanaTexto(dados.semana)}`,
  };
}

/** Chave de destino usada nos endereços das imagens e dos PDFs. */
export const slugDestino = (chave: string) => chave.replace(/[^a-z0-9]+/gi, "-");

/** Imagens que a semana oferece: uma entrada por destino, com o número de páginas de cada uma. */
export function imagensDaSemana(dados: SemanaCompleta): { destino: string; nome: string; tipo: Grupo["tipo"] | "producao"; paginas: number }[] {
  return [
    { destino: "producao", nome: "Produção da semana", tipo: "producao" as const, paginas: paginasDaImagem(dados.grupos.length) },
    ...dados.grupos.filter((g) => g.ativos > 0).map((g) => ({
      destino: slugDestino(g.chave), nome: g.chave === "rota:sem" ? "Entrega sem rota" : g.nome, tipo: g.tipo, paginas: paginasDaImagem(g.linhas.filter((l) => estaAtiva(l.status)).length),
    })),
  ];
}
