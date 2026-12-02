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
  await Promise.all(novas.map(({ chave, n }) => supabase.from("configuracoes").update({ valor: n }).eq("chave", chave)));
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
              {data?.map((c) => (
                <div key={c.chave} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-stone-200/70 pb-5 last:border-0 last:pb-0">
                  <label className="min-w-0 flex-1 basis-56 text-sm text-stone-700" htmlFor={c.chave}>{c.descricao}</label>
                  <CampoDias nome={c.chave} valor={c.valor} />
                </div>
              ))}
              <div className="flex justify-end"><SubmitButton>Salvar configurações</SubmitButton></div>
            </form>
            <p className="text-sm text-stone-500">Contas da equipe: crie em Supabase → Authentication → Users e ajuste o perfil e o nome na tabela <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">usuarios</code> (ver README).</p>
          </>
        )}
      </div>
    </>
  );
}
