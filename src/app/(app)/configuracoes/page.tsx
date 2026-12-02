import { LogOut } from "lucide-react";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { renovarConfiguracoes } from "@/lib/cache";
import Avatar from "@/components/ui/Avatar";
import PageHeader from "@/components/ui/PageHeader";
import SubmitButton from "@/components/ui/SubmitButton";
import CampoDias from "@/components/CampoDias";
import ListaAtalhos from "@/components/ListaAtalhos";
import { exigirAdmin, usuarioAtual } from "@/lib/auth";
import { DIAS, ORDEM_DIAS } from "@/lib/horarios";
import { createClient } from "@/lib/supabase/server";

const ROTULO_PERFIL: Record<string, string> = { admin: "Administrador", operacao: "Operação", entregador: "Entregador" };

async function sair() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

async function salvar(f: FormData) {
  "use server";
  const { supabase } = await exigirAdmin();
  const novas = [...f.entries()].flatMap(([chave, v]) => {
    const n = Number(v);
    return typeof v === "string" && v.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 365 ? [{ chave, n }] : [];
  });
  // a hora limite dos pedidos vai de 0 a 23 e o dia, de 0 a 6
  const limite: Record<string, number> = { pedido_prazo_hora: 23, pedido_prazo_dia: 6 };
  await Promise.all(novas.filter(({ chave, n }) => n <= (limite[chave] ?? 365)).map(({ chave, n }) => supabase.from("configuracoes").update({ valor: n }).eq("chave", chave)));
  await supabase.rpc("reavaliar_entregas");
  renovarConfiguracoes();
  revalidatePath("/configuracoes");
}

export default async function Configuracoes() {
  const { supabase, usuario } = await usuarioAtual();
  const admin = usuario.perfil === "admin";
  const { data: claims } = await supabase.auth.getClaims();
  const email = typeof claims?.claims?.email === "string" ? claims.claims.email : null;
  const { data } = admin ? await supabase.from("configuracoes").select("*").order("chave") : { data: null };
  return (
    <>
      <PageHeader titulo="Configurações" />
      <div className="flex max-w-xl flex-col gap-6">
        <section id="conta" className="cartao scroll-mt-6 !p-6">
          <div className="cartao-titulo">Minha conta</div>
          <div className="flex flex-wrap items-center gap-3">
            <Avatar nome={usuario.nome} tamanho={44} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate font-medium">{usuario.nome}</div>
              <div className="text-sm text-stone-500">{ROTULO_PERFIL[usuario.perfil] ?? usuario.perfil}</div>
              {email && <div className="truncate text-sm text-stone-500">{email}</div>}
            </div>
            <form action={sair}><SubmitButton className="btn-sec"><LogOut size={16} />Sair</SubmitButton></form>
          </div>
        </section>

        <section id="atalhos" className="cartao scroll-mt-6 !p-6">
          <div className="cartao-titulo">Atalhos de teclado</div>
          <ListaAtalhos />
        </section>

        {admin && (
          <>
            <form action={salvar} className="cartao flex flex-col gap-5 !p-6">
              <div className="cartao-titulo !mb-0">Cobrança e suspensão de entrega</div>
              {data?.filter((c) => !c.chave.startsWith("pedido_prazo")).map((c) => (
                <div key={c.chave} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-stone-200/70 pb-5 last:border-0 last:pb-0">
                  <label className="min-w-0 flex-1 basis-56 text-sm text-stone-700" htmlFor={c.chave}>{c.descricao}</label>
                  <CampoDias nome={c.chave} valor={c.valor} />
                </div>
              ))}
              <div className="flex flex-col gap-3 border-t border-stone-200/70 pt-5">
                <div className="cartao-titulo !mb-0">Pedidos feitos pelos clientes no app</div>
                <p className="text-sm text-stone-600">Os clientes pedem para pular, trocar de dia, buscar na padaria ou receber num horário até este limite, na semana anterior à que querem mudar.</p>
                <div className="flex flex-wrap items-center gap-3 text-sm text-stone-700">
                  <label htmlFor="pedido_prazo_dia">Até</label>
                  <select id="pedido_prazo_dia" name="pedido_prazo_dia" className="campo !w-auto" defaultValue={String(data?.find((c) => c.chave === "pedido_prazo_dia")?.valor ?? 4)}>
                    {ORDEM_DIAS.map((d) => <option key={d} value={d}>{DIAS[d].toLowerCase()}{d >= 1 && d <= 5 ? "-feira" : ""}</option>)}
                  </select>
                  <label htmlFor="pedido_prazo_hora">às</label>
                  <select id="pedido_prazo_hora" name="pedido_prazo_hora" className="campo !w-auto" defaultValue={String(data?.find((c) => c.chave === "pedido_prazo_hora")?.valor ?? 18)}>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}h</option>)}
                  </select>
                  <span className="text-stone-500">da semana anterior</span>
                </div>
              </div>
              <div className="flex justify-end"><SubmitButton>Salvar configurações</SubmitButton></div>
            </form>
            <p className="text-sm text-stone-500">Contas da equipe: crie em Supabase → Authentication → Users e ajuste o perfil e o nome na tabela <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">usuarios</code> (ver README).</p>
          </>
        )}
      </div>
    </>
  );
}
