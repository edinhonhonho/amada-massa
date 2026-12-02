-- Amada Massa — caixa de ajustes da semana, ausências em intervalo, crédito de pães e pedidos do cliente.
-- Rode DEPOIS da 0012. Os tipos novos de enum são criados aqui mesmo, sem uso na mesma transação que os altera.

-- ---------------------------------------------------------------- ajustes
create type tipo_ajuste as enum ('ausencia', 'outro_dia', 'padaria', 'janela', 'extra');
create type status_ajuste as enum ('pendente', 'aplicado', 'recusado', 'cancelado');

create table ajustes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes (id) on delete cascade,
  tipo tipo_ajuste not null,
  de date not null,
  ate date not null,
  dia_semana smallint check (dia_semana between 0 and 6),   -- outro_dia: 0 = domingo
  janela_inicio time,
  janela_fim time,
  qtd_extra smallint check (qtd_extra between 1 and 50),
  usar_credito boolean not null default false,               -- extra: sai do saldo de crédito do cliente
  observacao text,
  origem text not null default 'equipe' check (origem in ('equipe', 'cliente')),
  status status_ajuste not null default 'pendente',
  criado_em timestamptz not null default now(),
  criado_por uuid references usuarios (id) on delete set null,
  aplicado_em timestamptz,
  check (ate >= de),
  check (tipo <> 'outro_dia' or dia_semana is not null),
  check (tipo <> 'janela' or (janela_inicio is not null and janela_fim is not null and janela_inicio < janela_fim)),
  check (tipo <> 'extra' or qtd_extra is not null)
);
create index ajustes_cliente_idx on ajustes (cliente_id, de desc);
create index ajustes_periodo_idx on ajustes (de, ate) where status in ('pendente', 'aplicado');
alter table ajustes enable row level security;
create policy ajustes_equipe on ajustes for all using (is_equipe()) with check (is_equipe());
create policy ajustes_do_membro on ajustes for select using (cliente_id = meu_cliente_id());

-- O que cada entrega leva da semana por causa dos ajustes.
alter table entregas
  add column dia_entrega smallint check (dia_entrega between 0 and 6),
  add column janela_inicio time,
  add column janela_fim time,
  add column qtd_extra smallint not null default 0,
  add column destino_padaria boolean not null default false;

-- ---------------------------------------------------------- crédito de pães
create table creditos_paes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes (id) on delete cascade,
  quantidade smallint not null check (quantidade <> 0),       -- > 0 pães a receber; < 0 pães já usados
  motivo text,
  semana_id uuid references semanas (id) on delete set null,
  entrega_id uuid references entregas (id) on delete set null,
  ajuste_id uuid references ajustes (id) on delete cascade,
  criado_em timestamptz not null default now(),
  criado_por uuid references usuarios (id) on delete set null
);
create index creditos_cliente_idx on creditos_paes (cliente_id);
create unique index creditos_ajuste_unico on creditos_paes (ajuste_id) where quantidade < 0;
create unique index creditos_entrega_unico on creditos_paes (entrega_id) where quantidade > 0 and entrega_id is not null;
alter table creditos_paes enable row level security;
create policy creditos_equipe on creditos_paes for all using (is_equipe()) with check (is_equipe());
create policy creditos_do_membro on creditos_paes for select using (cliente_id = meu_cliente_id());

create function saldo_creditos(p_cliente uuid) returns integer
language sql stable as $$ select coalesce(sum(quantidade), 0)::int from creditos_paes where cliente_id = p_cliente $$;

-- Clientes com saldo de pães a receber.
create function saldos_creditos() returns table (cliente_id uuid, saldo integer)
language sql stable as $$
  select cliente_id, sum(quantidade)::int from creditos_paes group by cliente_id having sum(quantidade) > 0
$$;

-- Lança crédito (positivo) ou baixa manual (negativa). Nunca deixa o saldo ficar negativo.
create function lancar_credito(p_cliente uuid, p_quantidade integer, p_motivo text default null, p_entrega uuid default null)
returns integer language plpgsql as $$
declare v_semana uuid;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  if p_quantidade is null or p_quantidade = 0 or abs(p_quantidade) > 50 then raise exception 'quantidade inválida'; end if;
  perform 1 from clientes where id = p_cliente for update;
  if not found then raise exception 'cliente não encontrado'; end if;
  if p_quantidade < 0 and saldo_creditos(p_cliente) + p_quantidade < 0 then raise exception 'saldo insuficiente'; end if;
  if p_entrega is not null then select semana_id into v_semana from entregas where id = p_entrega; end if;
  insert into creditos_paes (cliente_id, quantidade, motivo, semana_id, entrega_id, criado_por)
  values (p_cliente, p_quantidade, nullif(btrim(p_motivo), ''), v_semana, case when p_quantidade > 0 then p_entrega end, auth.uid());
  return saldo_creditos(p_cliente);
end $$;

-- Pão que não chegou vira crédito do tamanho da entrega (uma vez por entrega).
create function creditar_entrega(p_entrega uuid, p_quantidade integer default null) returns integer
language plpgsql as $$
declare e entregas;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select * into e from entregas where id = p_entrega;
  if not found then raise exception 'entrega não encontrada'; end if;
  if e.status in ('entregue', 'retirada') then raise exception 'esta entrega foi realizada'; end if;
  if exists (select 1 from creditos_paes where entrega_id = p_entrega and quantidade > 0) then raise exception 'esta entrega já gerou crédito'; end if;
  return lancar_credito(e.cliente_id, coalesce(p_quantidade, e.qtd_prevista), 'Pão não recebido', p_entrega);
end $$;

-- ----------------------------------------------------- aplicar ajustes na semana
-- Recalcula, a partir dos ajustes aplicados, o que cada entrega da semana leva: outro dia, janela de horário,
-- pães extras, retirada na padaria e ausência. É idempotente: pode rodar quantas vezes for preciso.
-- Entregas já realizadas ou não entregues nunca mudam.
create function recalcular_ajustes_semana(p_semana uuid) returns void
language plpgsql as $$
declare v_pad uuid; v_pad_nome text; v_mudou_qtd integer := 0; v_voltou integer := 0;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select id, nome into v_pad, v_pad_nome from pontos_coleta where tipo = 'padaria' and ativo order by nome limit 1;

  drop table if exists _calc_ajustes;
  create temporary table _calc_ajustes on commit drop as
  with s as (select inicio, fim from semanas where id = p_semana),
  ativos as (select a.* from ajustes a, s where a.status = 'aplicado' and a.de <= s.fim and a.ate >= s.inicio)
  select e.id,
         exists (select 1 from ativos x where x.cliente_id = e.cliente_id and x.tipo = 'ausencia') as aus,
         (select x.dia_semana from ativos x where x.cliente_id = e.cliente_id and x.tipo = 'outro_dia' order by x.criado_em desc limit 1) as dia,
         (select x.janela_inicio from ativos x where x.cliente_id = e.cliente_id and x.tipo = 'janela' order by x.criado_em desc limit 1) as ji,
         (select x.janela_fim from ativos x where x.cliente_id = e.cliente_id and x.tipo = 'janela' order by x.criado_em desc limit 1) as jf,
         exists (select 1 from ativos x where x.cliente_id = e.cliente_id and x.tipo = 'padaria') as pad,
         coalesce((select sum(x.qtd_extra) from ativos x where x.cliente_id = e.cliente_id and x.tipo = 'extra'), 0)::smallint as extra
  from entregas e
  where e.semana_id = p_semana and e.status in ('programada', 'suspensa_atraso', 'reagendada', 'pulada');

  -- dia, janela e extra
  update entregas e set dia_entrega = c.dia, janela_inicio = c.ji, janela_fim = c.jf, qtd_extra = c.extra
  from _calc_ajustes c
  where c.id = e.id and (e.dia_entrega is distinct from c.dia or e.janela_inicio is distinct from c.ji
                         or e.janela_fim is distinct from c.jf or e.qtd_extra <> c.extra);

  -- quantidade: plano + extra (divisão manual de pães não é sobrescrita)
  update entregas e set qtd_prevista = p.paes_por_semana + e.qtd_extra
  from assinaturas a join planos p on p.id = a.plano_id
  where a.id = e.assinatura_id and e.semana_id = p_semana and not e.paes_manual
    and e.status in ('programada', 'suspensa_atraso', 'reagendada', 'pulada')
    and e.qtd_prevista <> p.paes_por_semana + e.qtd_extra;
  get diagnostics v_mudou_qtd = row_count;

  -- ausência combinada
  update entregas e set status = 'pulada', observacao = 'Ausência combinada'
  from _calc_ajustes c
  where c.id = e.id and c.aus and e.status in ('programada', 'suspensa_atraso', 'reagendada');
  update entregas e set status = 'programada', observacao = null
  from _calc_ajustes c
  where c.id = e.id and not c.aus and e.status = 'pulada' and e.observacao = 'Ausência combinada';
  get diagnostics v_voltou = row_count;

  -- retirada na padaria só nesta semana
  if v_pad is not null then
    update entregas e set destino_padaria = true, ponto_coleta_id = v_pad, ponto_nome = v_pad_nome, rota_id = null, rota_nome = null, ordem = 0
    from _calc_ajustes c
    where c.id = e.id and c.pad and not e.destino_padaria and e.status in ('programada', 'suspensa_atraso', 'reagendada');
  end if;
  update entregas e set destino_padaria = false, ponto_coleta_id = a.ponto_coleta_id, ponto_nome = pc.nome,
         rota_id = r.id, rota_nome = r.nome
  from _calc_ajustes c
  join entregas e2 on e2.id = c.id
  join assinaturas a on a.id = e2.assinatura_id
  join planos p on p.id = a.plano_id
  left join pontos_coleta pc on pc.id = a.ponto_coleta_id
  left join lateral (select case when p.modalidade = 'entrega' then rota_do_cliente(e2.cliente_id) end as id) rr on true
  left join rotas r on r.id = rr.id
  where c.id = e.id and not c.pad and e.destino_padaria;

  if v_voltou > 0 then perform reavaliar_entregas(); end if;
  if v_mudou_qtd > 0 then perform distribuir_paes(p_semana); end if;
end $$;

-- Recalcula as semanas ainda não concluídas que o ajuste atinge.
create function recalcular_ajuste(p_ajuste uuid) returns integer
language plpgsql as $$
declare a ajustes; s record; n integer := 0;
begin
  select * into a from ajustes where id = p_ajuste;
  if not found then return 0; end if;
  for s in select id from semanas where inicio <= a.ate and fim >= a.de and status in ('planejada', 'em_producao') loop
    perform recalcular_ajustes_semana(s.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Aplica um ajuste (da caixa de ajustes). Devolve quantas semanas já existentes foram atualizadas;
-- semanas ainda não criadas recebem o ajuste quando forem preparadas.
create function aplicar_ajuste(p_ajuste uuid) returns integer
language plpgsql as $$
declare a ajustes; v_saldo integer;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select * into a from ajustes where id = p_ajuste for update;
  if not found then raise exception 'ajuste não encontrado'; end if;
  if a.status = 'aplicado' then return 0; end if;
  if a.tipo = 'padaria' and not exists (select 1 from pontos_coleta where tipo = 'padaria' and ativo) then
    raise exception 'cadastre o ponto de coleta "Padaria" antes de aplicar este ajuste';
  end if;
  if a.tipo = 'extra' and a.usar_credito then
    perform 1 from clientes where id = a.cliente_id for update;
    v_saldo := saldo_creditos(a.cliente_id);
    if v_saldo < a.qtd_extra then raise exception 'o cliente tem só % pão(ães) de crédito', v_saldo; end if;
    insert into creditos_paes (cliente_id, quantidade, motivo, ajuste_id, criado_por)
    values (a.cliente_id, -a.qtd_extra, 'Usado como pães extras', a.id, auth.uid())
    on conflict (ajuste_id) where quantidade < 0 do nothing;
  end if;
  update ajustes set status = 'aplicado', aplicado_em = now() where id = p_ajuste;
  return recalcular_ajuste(p_ajuste);
end $$;

-- Recusa um pedido ou cancela um ajuste (devolve o crédito usado e desfaz o efeito nas semanas).
create function encerrar_ajuste(p_ajuste uuid, p_novo status_ajuste) returns integer
language plpgsql as $$
declare a ajustes;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  if p_novo not in ('recusado', 'cancelado') then raise exception 'situação inválida'; end if;
  select * into a from ajustes where id = p_ajuste for update;
  if not found then raise exception 'ajuste não encontrado'; end if;
  if a.status in ('recusado', 'cancelado') then return 0; end if;
  update ajustes set status = p_novo where id = p_ajuste;
  delete from creditos_paes where ajuste_id = p_ajuste and quantidade < 0;
  return recalcular_ajuste(p_ajuste);
end $$;

-- Aplica todos os pendentes de uma vez; o que falhar fica pendente e volta na lista de falhas.
create function aplicar_ajustes_pendentes() returns table (aplicados integer, falhas jsonb)
language plpgsql as $$
declare r record; v_ok integer := 0; v_falhas jsonb := '[]'::jsonb;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  for r in select id, cliente_id from ajustes where status = 'pendente' order by criado_em loop
    begin
      perform aplicar_ajuste(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_falhas := v_falhas || jsonb_build_object('id', r.id, 'erro', sqlerrm);
    end;
  end loop;
  return query select v_ok, v_falhas;
end $$;

-- Semanas novas e semanas reabertas passam a respeitar os ajustes já aplicados.
create or replace function preparar_semana(p_semana uuid) returns integer
language plpgsql as $$
declare v_novas integer := 0; v_fechada boolean;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  select lista_fechada into v_fechada from semanas where id = p_semana;
  if v_fechada is null or v_fechada then return 0; end if;
  v_novas := gerar_entregas(p_semana);
  perform alocar_rotas_semana(p_semana);
  perform recalcular_ajustes_semana(p_semana);
  perform reavaliar_entregas();
  if v_novas > 0 then perform distribuir_paes(p_semana); end if;
  return v_novas;
end $$;

-- Quem vai à padaria nesta semana não volta para uma rota por engano.
create or replace function alocar_rotas_semana(p_semana uuid) returns integer
language plpgsql as $$
declare n integer;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  update entregas e set rota_id = x.rota_id, rota_nome = r.nome
  from (select e2.id, rota_do_cliente(e2.cliente_id) as rota_id from entregas e2
          join assinaturas a on a.id = e2.assinatura_id join planos p on p.id = a.plano_id
         where e2.semana_id = p_semana and e2.rota_id is null and p.modalidade = 'entrega' and not e2.destino_padaria
           and e2.status in ('programada', 'reagendada', 'suspensa_atraso')) x
  join rotas r on r.id = x.rota_id
  where e.id = x.id and x.rota_id is not null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function realocar_rotas_abertas() returns integer
language plpgsql as $$
declare n integer;
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  update entregas e set rota_id = x.rota_id, rota_nome = r.nome
  from (select e2.id, rota_do_cliente(e2.cliente_id) as rota_id from entregas e2
          join semanas s on s.id = e2.semana_id and not s.lista_fechada and s.fim >= current_date
          join assinaturas a on a.id = e2.assinatura_id join planos p on p.id = a.plano_id
         where p.modalidade = 'entrega' and not e2.destino_padaria and e2.status in ('programada', 'reagendada', 'suspensa_atraso')) x
  left join rotas r on r.id = x.rota_id
  where e.id = x.id and e.rota_id is distinct from x.rota_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- O entregador vê a janela de horário e o dia combinado junto das instruções da parada.
create or replace function entregas_da_rota(p_semana uuid, p_rota uuid)
returns table (id uuid, ordem integer, nome text, telefone text, endereco text, bairro text,
               instrucoes text, qtd smallint, status status_entrega, ocorrencia text,
               observacao text, entregue_em timestamptz, tem_foto boolean,
               lat double precision, lng double precision, paes jsonb)
language sql stable security definer set search_path = public as $$
  select e.id, e.ordem, trim(c.nome || ' ' || c.sobrenome), c.whatsapp,
         concat_ws(', ', c.logradouro || coalesce(' ' || c.numero, ''), c.complemento),
         c.bairro,
         concat_ws(' · ',
           case when e.dia_entrega is not null then 'Entregar ' || (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[e.dia_entrega + 1] end,
           case when e.janela_inicio is not null then 'Só em casa das ' || to_char(e.janela_inicio, 'HH24:MI') || ' às ' || to_char(e.janela_fim, 'HH24:MI') end,
           c.referencia_portaria, c.instrucoes_entrega),
         e.qtd_prevista, e.status, e.ocorrencia, e.observacao, e.entregue_em, e.foto_path is not null,
         c.lat, c.lng,
         (select jsonb_agg(jsonb_build_object('nome', p.nome, 'qtd', ep.quantidade) order by ps.ordem)
            from entrega_paes ep join paes p on p.id = ep.pao_id
            left join paes_semana ps on ps.semana_id = e.semana_id and ps.pao_id = ep.pao_id
           where ep.entrega_id = e.id and ep.quantidade > 0)
  from entregas e join clientes c on c.id = e.cliente_id
  where e.semana_id = p_semana and e.rota_id = p_rota and pode_operar_rota(p_rota)
    and e.status in ('programada', 'entregue', 'nao_entregue', 'reagendada')
  order by e.ordem, c.nome
$$;

-- --------------------------------------------------- pedidos feitos pelo cliente
insert into configuracoes values
  ('pedido_prazo_dia', 4, 'Dia da semana limite para o cliente pedir ajustes da semana seguinte (0 = domingo … 6 = sábado)'),
  ('pedido_prazo_hora', 18, 'Hora limite (0 a 23) desse dia')
on conflict (chave) do nothing;

-- Prazo final para o cliente pedir algo que começa em p_de: no dia/hora combinados da semana anterior à da data.
create function prazo_pedido(p_de date) returns timestamptz
language sql stable security definer set search_path = public as $$
  select (((p_de - ((extract(isodow from p_de)::int) - 1)) - 7
           + ((coalesce((select valor from configuracoes where chave = 'pedido_prazo_dia'), 4) + 6) % 7))::timestamp
          + make_interval(hours => coalesce((select valor from configuracoes where chave = 'pedido_prazo_hora'), 18)))
         at time zone 'America/Sao_Paulo'
$$;

-- As próximas semanas em que o cliente pode pedir algo, cada uma com o prazo final do pedido.
create function semanas_para_pedido(p_n integer default 12) returns table (inicio date, prazo timestamptz)
language sql stable security definer set search_path = public as $$
  select d::date, prazo_pedido(d::date)
  from generate_series(0, least(greatest(p_n, 1), 52) - 1) i,
       lateral (select hoje_br() - (extract(isodow from hoje_br())::int - 1) + 7 + i * 7 as d) x
$$;

create function pedir_ajuste(
  p_tipo tipo_ajuste, p_de date, p_ate date, p_dia smallint default null,
  p_janela_inicio time default null, p_janela_fim time default null,
  p_qtd smallint default null, p_observacao text default null, p_usar_credito boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_cliente uuid := meu_cliente_id(); v_id uuid;
begin
  if v_cliente is null then raise exception 'sem permissão'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate > p_de + 120 then raise exception 'período inválido'; end if;
  if p_de <= hoje_br() then raise exception 'a data precisa ser futura'; end if;
  if now() > prazo_pedido(p_de) then raise exception 'o prazo para pedir esta semana já passou; fale com a equipe'; end if;
  if (select count(*) from ajustes where cliente_id = v_cliente and status = 'pendente') >= 20 then raise exception 'você já tem muitos pedidos em análise'; end if;
  if p_tipo = 'extra' and (p_usar_credito is not true or p_qtd is null or saldo_creditos(v_cliente) < p_qtd) then
    raise exception 'pães extras só com crédito disponível';
  end if;
  insert into ajustes (cliente_id, tipo, de, ate, dia_semana, janela_inicio, janela_fim, qtd_extra, usar_credito, observacao, origem)
  values (v_cliente, p_tipo, p_de, p_ate, p_dia, p_janela_inicio, p_janela_fim, p_qtd, coalesce(p_usar_credito, false), nullif(btrim(p_observacao), ''), 'cliente')
  returning id into v_id;
  return v_id;
end $$;

create function cancelar_pedido(p_ajuste uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update ajustes set status = 'cancelado'
   where id = p_ajuste and cliente_id = meu_cliente_id() and origem = 'cliente' and status = 'pendente';
  if not found then raise exception 'pedido não encontrado ou já analisado'; end if;
end $$;

revoke execute on function pedir_ajuste(tipo_ajuste, date, date, smallint, time, time, smallint, text, boolean) from public;
revoke execute on function cancelar_pedido(uuid) from public;
revoke execute on function prazo_pedido(date) from public;
revoke execute on function semanas_para_pedido(integer) from public;
grant execute on function pedir_ajuste(tipo_ajuste, date, date, smallint, time, time, smallint, text, boolean) to authenticated;
grant execute on function cancelar_pedido(uuid) to authenticated;
grant execute on function prazo_pedido(date) to authenticated;
grant execute on function semanas_para_pedido(integer) to authenticated;
