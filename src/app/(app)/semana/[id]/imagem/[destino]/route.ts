import { exigirEquipe } from "@/lib/auth";
import { docImagemDoGrupo, docImagemProducao, paginasDaImagem, slugDestino } from "@/lib/imagem-doc";
import { imagemDaPagina } from "@/lib/imagem-rota";
import { carregarSemanaCompleta } from "@/lib/planejamento";

const slug = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Imagem (PNG) da rota, do ponto de retirada ou da produção, pronta para mandar no WhatsApp. `?p=2` pega a 2ª imagem. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; destino: string }> }) {
  const { id, destino } = await params;
  const { supabase } = await exigirEquipe();
  const dados = await carregarSemanaCompleta(supabase, id);
  if (!dados) return new Response("Semana não encontrada", { status: 404 });

  let doc, nome: string;
  if (destino === "producao") { doc = docImagemProducao(dados); nome = "producao"; }
  else {
    const g = dados.grupos.find((x) => slugDestino(x.chave) === destino);
    if (!g) return new Response("Destino não encontrado", { status: 404 });
    doc = docImagemDoGrupo(dados, g); nome = slug(g.nome) || "rota";
  }
  const total = paginasDaImagem(doc.linhas.length);
  const pedida = Number(new URL(request.url).searchParams.get("p") ?? "1");
  const pagina = Number.isInteger(pedida) && pedida >= 1 && pedida <= total ? pedida : 1;

  const resposta = imagemDaPagina(doc, pagina);
  const headers = new Headers(resposta.headers);
  headers.set("cache-control", "private, no-store");
  headers.set("content-disposition", `inline; filename="${nome}-${dados.semana.inicio}${total > 1 ? `-${pagina}` : ""}.png"`);
  headers.set("x-total-paginas", String(total));
  return new Response(resposta.body, { status: 200, headers });
}
