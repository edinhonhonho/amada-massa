import assert from "node:assert/strict";
import { test } from "node:test";
import { docImagemDoGrupo, docImagemProducao, fatiar, imagensDaSemana, paginasDaImagem, telefoneBR } from "./imagem-doc.ts";
import type { Grupo, LinhaEntrega, SemanaCompleta } from "./planejamento.ts";

const linha = (n: number, extra: Partial<LinhaEntrega> = {}): LinhaEntrega => ({
  id: `e${n}`, cliente_id: `c${n}`, assinatura_id: `a${n}`, nome: `Cliente ${n}`, whatsapp: "51999998888", bairro: "Centro", endereco: `Rua ${n}, ${n}`,
  plano: "p", modalidade: "entrega", paesPlano: 2, status: "programada", liberada: false, obs: null, dia: null, janela: null, extra: 0, padaria: false,
  qtd: 2, manual: false, ordem: n, quantidades: { p1: 1, p2: 1 }, lat: null, lng: null, rua: "", numero: "", cidade: "", cep: "", ...extra,
});
const grupo = (linhas: LinhaEntrega[], tipo: Grupo["tipo"] = "entrega"): Grupo => ({
  chave: tipo === "entrega" ? "rota:1" : "ponto:2", tipo, nome: "Rota Azul", refId: "1", cor: null, linhas, totais: { p1: linhas.length, p2: linhas.length }, totalPaes: linhas.length * 2, ativos: linhas.filter((l) => l.status === "programada").length,
});
const dados = (g: Grupo[]): SemanaCompleta => ({
  semana: { id: "s", inicio: "2028-02-14", fim: "2028-02-20", sabor: null, status: "planejada", sem_producao: false, lista_fechada: false, observacao: null },
  paes: [{ id: "p1", nome: "Tradicional", descricao: null, ingredientes: null, alergenos: null, ordem: 0 }, { id: "p2", nome: "Sementes", descricao: null, ingredientes: null, alergenos: null, ordem: 1 }],
  grupos: g, totalPaes: g.reduce((n, x) => n + x.totalPaes, 0), totaisPorPao: { p1: 3, p2: 3 }, clientes: 3,
});

test("páginas: 8 paradas por imagem, sempre ao menos uma", () => {
  assert.equal(paginasDaImagem(0), 1);
  assert.equal(paginasDaImagem(8), 1);
  assert.equal(paginasDaImagem(9), 2);
  assert.equal(paginasDaImagem(17), 3);
  assert.deepEqual(fatiar([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 2), [9, 10]);
});

test("telefone brasileiro", () => {
  assert.equal(telefoneBR("51999998888"), "(51) 99999-8888");
  assert.equal(telefoneBR("+55 51 3333-4444"), "(51) 3333-4444");
  assert.equal(telefoneBR(null), "");
});

test("imagem da rota: paradas ativas na ordem, com dia, janela e extras", () => {
  const g = grupo([linha(1, { dia: 3, janela: "11h–13h", extra: 1 }), linha(2, { status: "pulada" }), linha(3)]);
  const doc = docImagemDoGrupo(dados([g]), g);
  assert.equal(doc.titulo, "Entrega · Rota Azul");
  assert.equal(doc.semana, "14/02 a 20/02");
  assert.equal(doc.linhas.length, 2);
  assert.deepEqual(doc.linhas.map((l) => l.n), [1, 2]);
  assert.deepEqual(doc.linhas[0].tags, ["Entregar quarta", "Em casa 11h–13h", "+1 extra"]);
  assert.equal(doc.linhas[0].paes, "1 Tradicional · 1 Sementes");
  assert.equal(doc.linhas[0].detalhe, "Rua 1, 1 · Centro");
  assert.equal(doc.linhas[0].contato, "(51) 99999-8888");
  assert.deepEqual(doc.levar, [{ nome: "Tradicional", qtd: 3 }, { nome: "Sementes", qtd: 3 }]);
});

test("retirada na padaria marca quem veio por ajuste", () => {
  const g = grupo([linha(1, { padaria: true })], "padaria");
  const doc = docImagemDoGrupo(dados([g]), g);
  assert.equal(doc.titulo, "Retirada na padaria · Rota Azul");
  assert.deepEqual(doc.linhas[0].tags, ["Só nesta semana"]);
});

test("produção e lista de imagens da semana", () => {
  const g = grupo([linha(1), linha(2), linha(3)]);
  const d = dados([g]);
  assert.equal(docImagemProducao(d).linhas.length, 1);
  const lista = imagensDaSemana(d);
  assert.deepEqual(lista.map((x) => x.destino), ["producao", "rota-1"]);
  assert.equal(lista[1].paginas, 1);
});
