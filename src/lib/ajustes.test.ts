import assert from "node:assert/strict";
import { test } from "node:test";
import { fimDaSemana, janelaTexto, rotuloPeriodo, semanasDoPeriodo, textoAjuste } from "./ajustes.ts";

const base = { de: "2028-02-14", ate: "2028-02-20", dia_semana: null, janela_inicio: null, janela_fim: null, qtd_extra: null, usar_credito: false };

test("textoAjuste descreve cada tipo", () => {
  assert.equal(textoAjuste({ ...base, tipo: "ausencia" }), "Fora de 14/02 a 20/02");
  assert.equal(textoAjuste({ ...base, tipo: "ausencia", ate: base.de }), "Fora de 14/02");
  assert.equal(textoAjuste({ ...base, tipo: "outro_dia", dia_semana: 3 }), "Receber na quarta");
  assert.equal(textoAjuste({ ...base, tipo: "outro_dia", dia_semana: 0 }), "Receber no domingo");
  assert.equal(textoAjuste({ ...base, tipo: "padaria" }), "Buscar na padaria");
  assert.equal(textoAjuste({ ...base, tipo: "janela", janela_inicio: "11:00:00", janela_fim: "13:30:00" }), "Em casa das 11h às 13h30");
  assert.equal(textoAjuste({ ...base, tipo: "extra", qtd_extra: 1 }), "+1 pão");
  assert.equal(textoAjuste({ ...base, tipo: "extra", qtd_extra: 2, usar_credito: true }), "+2 pães (do crédito)");
});

test("semanasDoPeriodo lista as segundas que o período toca", () => {
  assert.deepEqual(semanasDoPeriodo("2028-02-14", "2028-02-20"), ["2028-02-14"]);
  assert.deepEqual(semanasDoPeriodo("2028-02-16", "2028-03-01"), ["2028-02-14", "2028-02-21", "2028-02-28"]);
  assert.deepEqual(semanasDoPeriodo("2028-02-20", "2028-02-20"), ["2028-02-14"]); // domingo pertence à semana que termina nele
});

test("períodos e janelas", () => {
  assert.equal(rotuloPeriodo("2028-02-14", "2028-02-14"), "14/02");
  assert.equal(fimDaSemana("2028-02-14"), "2028-02-20");
  assert.equal(janelaTexto("09:00:00", "10:30:00"), "9h–10h30");
  assert.equal(janelaTexto(null, null), null);
});
