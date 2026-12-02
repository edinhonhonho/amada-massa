-- Amada Massa — consultas mais rápidas e operações atômicas.
-- Rode DEPOIS da 0011. Cada operação abaixo roda numa única chamada e numa única transação:
-- ou grava tudo, ou não grava nada (antes eram vários pedidos soltos, e uma falha no meio deixava o dado pela metade).

-- ------------------------------------------------------------------ índices
create index if not exists entregas_assinatura_idx on entregas (assinatura_id);
create index if not exists entregas_abertas_idx on entregas (semana_id) where status in ('programada', 'suspensa_atraso');
create index if not exists cobrancas_pendentes_idx on cobrancas (assinatura_id, vencimento) where status = 'pendente';

-- --------------------------------------------- reavaliar entregas (uma passada)
-- Antes: "em atraso?" era calculado três vezes por entrega, para todas as semanas abertas, a cada baixa.
-- Agora: as assinaturas em atraso são achadas uma vez, e só as entregas que mudam de situação são gravadas.
-- Com p_assinatura, só aquela assinatura é reavaliada (baixa de pagamento, pausa, cancelamento).
drop function if exists reavaliar_entregas();
create function reavaliar_entregas(p_assinatura uuid default null) returns void
language plpgsql as $$
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  with atraso as (
    select distinct c.assinatura_id
    from cobrancas c
    where c.status = 'pendente'
      and (p_assinatura is null or c.assinatura_id = p_assinatura)
      and c.vencimento + (select coalesce(max(valor), 0) from configuracoes where chave = 'carencia_dias') < hoje_br()
  ), alvo as (
    select e.id, (a.status <> 'ativa') as inativa,
           (case when a.status <> 'ativa' then 'pulada'
                 when at.assinatura_id is not null and not e.liberada_atraso then 'suspensa_atraso'
                 else 'programada' end)::status_entrega as novo
    from entregas e
    join semanas s on s.id = e.semana_id
    join assinaturas a on a.id = e.assinatura_id
    left join atraso at on at.assinatura_id = e.assinatura_id
    where not s.lista_fechada and s.status in ('planejada', 'em_producao')
      and e.status in ('programada', 'suspensa_atraso')
      and (p_assinatura is null or e.assinatura_id = p_assinatura)
  )
  update entregas e set
    status = alvo.novo,
    observacao = case when alvo.inativa then 'Assinatura pausada ou cancelada' else e.observacao end
  from alvo
  where alvo.id = e.id and e.status <> alvo.novo;
end $$;

-- ------------------------------------------------------------- cobranças
-- Situação da cobrança a partir dos pagamentos (não mexe em isenta/cancelada) e reavaliação das entregas dela.
create function recalcular_cobranca(p_cobranca uuid) returns void
language plpgsql as $$
declare c cobrancas; v_pago bigint; v_novo status_cobranca;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select * into c from cobrancas where id = p_cobranca for update;
  if not found then raise exception 'cobrança não encontrada'; end if;
  if c.status in ('isenta', 'cancelada') then return; end if;
  select coalesce(sum(valor_centavos), 0) into v_pago from pagamentos where cobranca_id = p_cobranca;
  v_novo := case when v_pago >= c.valor_centavos then 'paga' else 'pendente' end;
  if v_novo <> c.status then update cobrancas set status = v_novo where id = p_cobranca; end if;
  perform reavaliar_entregas(c.assinatura_id);
end $$;

-- Dar baixa: registra o pagamento, quita a cobrança se for o caso e devolve a entrega ao planejamento.
-- A linha da cobrança fica travada: dois cliques seguidos não geram dois pagamentos.
create function registrar_pagamento(p_cobranca uuid, p_valor integer, p_data date default null,
                                    p_forma forma_pagamento default 'pix', p_observacao text default null)
returns status_cobranca language plpgsql as $$
declare c cobrancas; v_pago bigint; v_novo status_cobranca;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'valor inválido'; end if;
  select * into c from cobrancas where id = p_cobranca for update;
  if not found then raise exception 'cobrança não encontrada'; end if;
  if c.status <> 'pendente' then raise exception 'esta cobrança não está em aberto'; end if;
  insert into pagamentos (cobranca_id, valor_centavos, data, forma, observacao, usuario_id)
  values (p_cobranca, p_valor, coalesce(p_data, hoje_br()), coalesce(p_forma, 'pix'), p_observacao, auth.uid());
  select coalesce(sum(valor_centavos), 0) into v_pago from pagamentos where cobranca_id = p_cobranca;
  v_novo := case when v_pago >= c.valor_centavos then 'paga' else 'pendente' end;
  if v_novo <> c.status then
    update cobrancas set status = v_novo where id = p_cobranca;
    perform reavaliar_entregas(c.assinatura_id);
  end if;
  return v_novo;
end $$;

create function estornar_pagamento(p_pagamento uuid) returns void
language plpgsql as $$
declare v_cobranca uuid;
begin
  if not is_admin() then raise exception 'sem permissão'; end if;
  delete from pagamentos where id = p_pagamento returning cobranca_id into v_cobranca;
  if v_cobranca is null then raise exception 'pagamento não encontrado'; end if;
  perform recalcular_cobranca(v_cobranca);
end $$;

-- Ajustes de uma cobrança: 'valor' (exige justificativa), 'isentar', 'cancelar' (exigem justificativa) e 'reabrir'.
create function ajustar_cobranca(p_cobranca uuid, p_acao text, p_valor integer default null, p_justificativa text default null)
returns void language plpgsql as $$
declare c cobrancas;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select * into c from cobrancas where id = p_cobranca for update;
  if not found then raise exception 'cobrança não encontrada'; end if;
  if p_acao = 'valor' then
    if p_valor is null or p_valor < 0 or coalesce(btrim(p_justificativa), '') = '' then raise exception 'informe o valor e a justificativa'; end if;
    update cobrancas set valor_centavos = p_valor, justificativa = p_justificativa where id = p_cobranca;
    perform recalcular_cobranca(p_cobranca);
  elsif p_acao in ('isentar', 'cancelar') then
    if coalesce(btrim(p_justificativa), '') = '' then raise exception 'informe a justificativa'; end if;
    update cobrancas set status = (case when p_acao = 'isentar' then 'isenta' else 'cancelada' end)::status_cobranca, justificativa = p_justificativa
      where id = p_cobranca;
    perform reavaliar_entregas(c.assinatura_id);
  elsif p_acao = 'reabrir' then
    update cobrancas set status = 'pendente' where id = p_cobranca;
    perform recalcular_cobranca(p_cobranca);
  else
    raise exception 'ação desconhecida';
  end if;
end $$;

-- ------------------------------------------------------ ordem das paradas
-- Grava a ordem de muitas paradas de uma vez (antes: um pedido por entrega, a cada abertura da semana).
create function ordenar_entregas(p_ids uuid[], p_ordens integer[]) returns integer
language plpgsql as $$
declare n integer;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  update entregas e set ordem = x.n
  from unnest(p_ids, p_ordens) as x(id, n)
  where e.id = x.id and e.ordem is distinct from x.n;
  get diagnostics n = row_count;
  return n;
end $$;

-- ----------------------------------------------- quantidades de pães por cliente
-- p_itens: [{"entrega": uuid, "paes": [{"pao": uuid, "q": 2}, ...]}, ...]
-- Troca as quantidades de cada entrega informada e marca a divisão como manual, tudo na mesma transação.
create function salvar_quantidades(p_itens jsonb) returns integer
language plpgsql as $$
declare v_ids uuid[]; n integer;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select coalesce(array_agg((i->>'entrega')::uuid), '{}') into v_ids from jsonb_array_elements(p_itens) i;
  if cardinality(v_ids) = 0 then return 0; end if;
  delete from entrega_paes where entrega_id = any (v_ids);
  insert into entrega_paes (entrega_id, pao_id, quantidade)
  select (i->>'entrega')::uuid, (p->>'pao')::uuid, (p->>'q')::smallint
  from jsonb_array_elements(p_itens) i, jsonb_array_elements(i->'paes') p
  where (p->>'q')::int > 0;
  update entregas e set paes_manual = true,
         qtd_prevista = coalesce((select sum(quantidade) from entrega_paes ep where ep.entrega_id = e.id), 0)
  where e.id = any (v_ids);
  get diagnostics n = row_count;
  return n;
end $$;

-- ------------------------------------------------------ avisos em lote
-- Grava vários avisos de uma vez e devolve só os que são novos (o par cliente+tipo+ref repetido é ignorado).
-- Uso interno do servidor (chave de serviço): nenhum usuário do app chama isto.
create function inserir_notificacoes(p_avisos jsonb)
returns table (cliente_id uuid, tipo text, ref text, aviso_id uuid)
language sql as $$
  insert into notificacoes (cliente_id, tipo, titulo, corpo, url, ref, aviso_id)
  select (a->>'cliente_id')::uuid, a->>'tipo', a->>'titulo', a->>'corpo', coalesce(a->>'url', '/membro'), a->>'ref', (a->>'aviso_id')::uuid
  from jsonb_array_elements(p_avisos) a
  on conflict (cliente_id, tipo, ref) where ref is not null do nothing
  returning notificacoes.cliente_id, notificacoes.tipo, notificacoes.ref, notificacoes.aviso_id
$$;
revoke all on function inserir_notificacoes(jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on function inserir_notificacoes(jsonb) from anon; end if;
  revoke all on function inserir_notificacoes(jsonb) from authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function inserir_notificacoes(jsonb) to service_role;
  end if;
end $$;
