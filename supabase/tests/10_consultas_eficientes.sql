\set ON_ERROR_STOP 1
insert into auth.users (id,email,raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000aa','adm10@x','{"perfil":"admin"}'),
  ('00000000-0000-0000-0000-0000000000ab','op10@x','{"perfil":"operacao"}');
set role authenticated;
set request.uid = '00000000-0000-0000-0000-0000000000aa';

insert into clientes (id, nome, bairro) values
  ('a1111111-1111-1111-1111-111111111111','Xavier','Centro'),
  ('a2222222-2222-2222-2222-222222222222','Yara','Centro');
insert into planos (id, nome, modalidade, paes_por_semana, valor_centavos) values ('a0000000-0000-0000-0000-000000000001','Entrega 10','entrega',2,10000);
insert into assinaturas (id, cliente_id, plano_id, valor_centavos, dia_vencimento, inicio) values
  ('a3000000-0000-0000-0000-000000000001','a1111111-1111-1111-1111-111111111111','a0000000-0000-0000-0000-000000000001',10000,10,'2026-01-01'),
  ('a3000000-0000-0000-0000-000000000002','a2222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000001',10000,10,'2026-01-01');
insert into cobrancas (id, assinatura_id, competencia, valor_centavos, vencimento) values
  ('a4000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001', date_trunc('month', hoje_br())::date, 10000, hoje_br() - 5);
insert into semanas (id, inicio, fim) values ('a5000000-0000-0000-0000-000000000001','2027-06-07','2027-06-13');
select 'entregas geradas', preparar_semana('a5000000-0000-0000-0000-000000000001');
select 'Xavier (em atraso) suspenso, Yara programada',
  (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'suspensa_atraso'
  and (select status from entregas where cliente_id='a2222222-2222-2222-2222-222222222222') = 'programada';

-- baixa parcial: continua pendente e suspenso
select 'baixa parcial continua pendente', registrar_pagamento('a4000000-0000-0000-0000-000000000001', 4000) = 'pendente';
select 'parcial: entrega segue suspensa', (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'suspensa_atraso';
-- baixa do restante: paga e a entrega volta
select 'baixa total quita', registrar_pagamento('a4000000-0000-0000-0000-000000000001', 6000, null, 'dinheiro', 'resto') = 'paga';
select 'quitada: entrega volta a programada', (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'programada';
select 'pagamento ficou com o usuário e a forma', (select count(*) from pagamentos where cobranca_id='a4000000-0000-0000-0000-000000000001' and usuario_id is not null) = 2;
-- segunda baixa na mesma cobrança é recusada (sem pagamento duplicado)
do $$ begin
  perform registrar_pagamento('a4000000-0000-0000-0000-000000000001', 100);
  raise exception 'deveria ter recusado';
exception when others then
  if sqlerrm = 'deveria ter recusado' then raise; end if;
  raise notice 'baixa dupla negada (%)', sqlerrm;
end $$;
select 'sem pagamento duplicado', (select count(*) from pagamentos where cobranca_id='a4000000-0000-0000-0000-000000000001') = 2;
do $$ begin
  perform registrar_pagamento('a4000000-0000-0000-0000-000000000001', -5);
  raise exception 'deveria ter recusado';
exception when others then
  if sqlerrm = 'deveria ter recusado' then raise; end if;
end $$;

-- operação não estorna; admin estorna
set request.uid = '00000000-0000-0000-0000-0000000000ab';
do $$ declare v uuid; begin
  select id into v from pagamentos limit 1;
  perform estornar_pagamento(v);
  raise exception 'operacao nao deveria estornar';
exception when others then
  if sqlerrm = 'operacao nao deveria estornar' then raise; end if;
  raise notice 'estorno negado à operação (%)', sqlerrm;
end $$;
set request.uid = '00000000-0000-0000-0000-0000000000aa';
select estornar_pagamento(id) from pagamentos where cobranca_id='a4000000-0000-0000-0000-000000000001';
select 'estornado: volta a pendente e suspenso', (select status from cobrancas where id='a4000000-0000-0000-0000-000000000001') = 'pendente'
  and (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'suspensa_atraso';

-- ajustes: isentar exige justificativa
do $$ begin
  perform ajustar_cobranca('a4000000-0000-0000-0000-000000000001', 'isentar', null, '  ');
  raise exception 'deveria ter recusado';
exception when others then
  if sqlerrm = 'deveria ter recusado' then raise; end if;
end $$;
select ajustar_cobranca('a4000000-0000-0000-0000-000000000001', 'isentar', null, 'combinado');
select 'isenta: entrega volta', (select status from cobrancas where id='a4000000-0000-0000-0000-000000000001') = 'isenta'
  and (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'programada';
select ajustar_cobranca('a4000000-0000-0000-0000-000000000001', 'reabrir');
select 'reaberta: pendente e suspenso de novo', (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'suspensa_atraso';
select ajustar_cobranca('a4000000-0000-0000-0000-000000000001', 'valor', 0, 'perdoado');
select 'valor zerado quita', (select status from cobrancas where id='a4000000-0000-0000-0000-000000000001') = 'paga'
  and (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'programada';
select ajustar_cobranca('a4000000-0000-0000-0000-000000000001', 'valor', 10000, 'voltou');

-- liberada à mão: a reavaliação não suspende de novo
update entregas set status = 'programada', liberada_atraso = true where cliente_id='a1111111-1111-1111-1111-111111111111';
select reavaliar_entregas();
select 'liberada continua programada', (select status from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 'programada';

-- reavaliar com assinatura só mexe nela
insert into cobrancas (id, assinatura_id, competencia, valor_centavos, vencimento) values
  ('a4000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000002', date_trunc('month', hoje_br())::date, 10000, hoje_br() - 9);
select reavaliar_entregas('a3000000-0000-0000-0000-000000000001');
select 'reavaliar de outra assinatura não toca a Yara', (select status from entregas where cliente_id='a2222222-2222-2222-2222-222222222222') = 'programada';
select reavaliar_entregas();
select 'reavaliar geral suspende a Yara', (select status from entregas where cliente_id='a2222222-2222-2222-2222-222222222222') = 'suspensa_atraso';

-- ordem das paradas em lote
select 'ordenar em lote', ordenar_entregas(array(select id from entregas where semana_id='a5000000-0000-0000-0000-000000000001' and cliente_id in ('a1111111-1111-1111-1111-111111111111','a2222222-2222-2222-2222-222222222222') order by cliente_id), array[7, 8]) = 2;
select 'ordem gravada', (select ordem from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 7
  and (select ordem from entregas where cliente_id='a2222222-2222-2222-2222-222222222222') = 8;
select 'sem mudança não regrava', ordenar_entregas(array(select id from entregas where semana_id='a5000000-0000-0000-0000-000000000001' and cliente_id in ('a1111111-1111-1111-1111-111111111111','a2222222-2222-2222-2222-222222222222') order by cliente_id), array[7, 8]) = 0;

-- quantidades de pães em lote
insert into paes (id, nome) values ('a6000000-0000-0000-0000-000000000001','Pão A10'), ('a6000000-0000-0000-0000-000000000002','Pão B10');
select 'quantidades salvas', salvar_quantidades(jsonb_build_array(jsonb_build_object(
  'entrega', (select id from entregas where cliente_id='a1111111-1111-1111-1111-111111111111'),
  'paes', jsonb_build_array(jsonb_build_object('pao','a6000000-0000-0000-0000-000000000001','q',3), jsonb_build_object('pao','a6000000-0000-0000-0000-000000000002','q',0))))) = 1;
select 'total = soma e divisão manual', (select qtd_prevista from entregas where cliente_id='a1111111-1111-1111-1111-111111111111') = 3
  and (select paes_manual from entregas where cliente_id='a1111111-1111-1111-1111-111111111111')
  and (select count(*) from entrega_paes ep join entregas e on e.id=ep.entrega_id where e.cliente_id='a1111111-1111-1111-1111-111111111111') = 1;

-- avisos em lote: o repetido é ignorado
reset role;
select 'avisos novos', count(*) = 2 from inserir_notificacoes(jsonb_build_array(
  jsonb_build_object('cliente_id','a1111111-1111-1111-1111-111111111111','tipo','teste','titulo','t','corpo','c','ref','r1'),
  jsonb_build_object('cliente_id','a2222222-2222-2222-2222-222222222222','tipo','teste','titulo','t','corpo','c')));
select 'repetido ignorado, sem ref sempre entra', (select count(*) from inserir_notificacoes(jsonb_build_array(
  jsonb_build_object('cliente_id','a1111111-1111-1111-1111-111111111111','tipo','teste','titulo','t','corpo','c','ref','r1'),
  jsonb_build_object('cliente_id','a2222222-2222-2222-2222-222222222222','tipo','teste','titulo','t','corpo','c')))) = 1;
select 'url padrão /membro', (select url from notificacoes where cliente_id='a2222222-2222-2222-2222-222222222222' limit 1) = '/membro';
select 'ok10';
