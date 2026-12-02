-- Amada Massa — as funções dos pedidos do cliente só podem ser chamadas por quem entrou (não por visitantes).
-- Rode DEPOIS da 0013. (Já aplicada no Supabase de produção.)
revoke execute on function public.pedir_ajuste(tipo_ajuste, date, date, smallint, time, time, smallint, text, boolean) from anon;
revoke execute on function public.cancelar_pedido(uuid) from anon;
revoke execute on function public.prazo_pedido(date) from anon;
revoke execute on function public.semanas_para_pedido(integer) from anon;
