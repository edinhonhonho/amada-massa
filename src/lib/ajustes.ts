import { adicionarDias } from "./pagamentos.ts";
import { DIAS } from "./horarios.ts";

/** Ajustes da semana: pedidos de mudança que chegam dos clientes ao longo da semana. Puro, para ser testável. */
export type TipoAjuste = "ausencia" | "outro_dia" | "padaria" | "janela" | "extra";
export type StatusAjuste = "pendente" | "aplicado" | "recusado" | "cancelado";
export type Ajuste = {
  id: string; cliente_id: string; tipo: TipoAjuste; de: string; ate: string; dia_semana: number | null;
  janela_inicio: string | null; janela_fim: string | null; qtd_extra: number | null; usar_credito: boolean;
  observacao: string | null; origem: "equipe" | "cliente"; status: StatusAjuste; criado_em: string;
};

export const TIPOS_AJUSTE: Record<TipoAjuste, { rotulo: string; curto: string; dica: string }> = {
  ausencia: { rotulo: "Vai ficar fora (pular)", curto: "Fora", dica: "Pula a semana, ou várias, sem pausar a assinatura" },
  outro_dia: { rotulo: "Receber em outro dia", curto: "Outro dia", dica: "Ex.: quarta em vez de terça" },
  padaria: { rotulo: "Buscar na padaria", curto: "Padaria", dica: "Só nesta semana, em vez de receber em casa" },
  janela: { rotulo: "Horário para receber", curto: "Horário", dica: "Ex.: só em casa das 11h às 13h" },
  extra: { rotulo: "Pães extras", curto: "Extras", dica: "Ex.: não recebeu na semana passada e quer receber a mais" },
};
export const STATUS_AJUSTE: Record<StatusAjuste, string> = { pendente: "Em análise", aplicado: "Confirmado", recusado: "Recusado", cancelado: "Cancelado" };

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const dia = (d: number) => DIAS[d].toLowerCase();
const hora = (t: string) => { const [h, m] = t.split(":"); return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`; };

/** "16/02 a 22/02" (ou só "16/02" quando é um único dia). */
export const rotuloPeriodo = (de: string, ate: string) => (de === ate ? dm(de) : `${dm(de)} a ${dm(ate)}`);

/** O que o ajuste pede, em uma frase curta. */
export function textoAjuste(a: Pick<Ajuste, "tipo" | "de" | "ate" | "dia_semana" | "janela_inicio" | "janela_fim" | "qtd_extra" | "usar_credito">): string {
  switch (a.tipo) {
    case "ausencia": return `Fora de ${rotuloPeriodo(a.de, a.ate)}`;
    case "outro_dia": return `Receber ${a.dia_semana != null ? `na ${dia(a.dia_semana)}` : "em outro dia"}`.replace("na domingo", "no domingo").replace("na sábado", "no sábado");
    case "padaria": return "Buscar na padaria";
    case "janela": return `Em casa das ${hora(a.janela_inicio ?? "00:00")} às ${hora(a.janela_fim ?? "00:00")}`;
    case "extra": return `+${a.qtd_extra} ${a.qtd_extra === 1 ? "pão" : "pães"}${a.usar_credito ? " (do crédito)" : ""}`;
  }
}

/** As segundas-feiras das semanas que o período toca, em ordem. */
export function semanasDoPeriodo(de: string, ate: string): string[] {
  const segunda = (iso: string) => adicionarDias(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
  const lista: string[] = [];
  for (let d = segunda(de); d <= ate; d = adicionarDias(d, 7)) lista.push(d);
  return lista;
}

/** Fim da semana (domingo) que começa na segunda `inicio`. */
export const fimDaSemana = (inicio: string) => adicionarDias(inicio, 6);

/** "11:00:00" → "11:00". */
export const horaCurta = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
export const janelaTexto = (ini: string | null | undefined, fim: string | null | undefined) =>
  ini && fim ? `${hora(ini.slice(0, 5))}–${hora(fim.slice(0, 5))}` : null;
