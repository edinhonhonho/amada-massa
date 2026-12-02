\set ON_ERROR_STOP 1
insert into auth.users (id,email,raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000ba','adm11@x','{"perfil":"admin"}'),
  ('00000000-0000-0000-0000-0000000000bb','cli11@x','{"membro":true}'),
  ('00000000-0000-0000-0000-0000000000bc','cli11b@x','{"membro":true}');
set role authenticated;
set request.uid = '00000000-0000-0000-0000-0000000000ba';

insert into pontos_coleta (id, nome, endereco, tipo) values ('b7000000-0000-0000-0000-000000000001','Padaria teste 11','Rua X, 1','padaria') on conflict do nothing;
insert into rotas (id, nome, bairros) values ('b8000000-0000-0000-0000-000000000001','Rota 11', array['Bairro11']);
insert into clientes (id, nome, bairro) values
  ('b1111111-1111-1111-1111-111111111111','Zeca','Bairro11'),
  ('b2222222-2222-2222-2222-222222222222','Zuza','Bairro11');
insert into planos (id, nome, modalidade, paes_por_semana, valor_centavos) values ('b0000000-0000-0000-0000-000000000001','Entrega 11','entrega',2,10000);
insert into assinaturas (id, cliente_id, plano_id, valor_centavos, dia_vencimento, inicio) values
  ('b3000000-0000-0000-0000-000000000001','b1111111-1111-1111-1111-111111111111','b0000000-0000-0000-0000-000000000001',10000,10,'2026-01-01'),
  ('b3000000-0000-0000-0000-000000000002','b2222222-2222-2222-2222-222222222222','b0000000-0000-0000-0000-000000000001',10000,10,'2026-01-01');
insert into semanas (id, inicio, fim) values
  ('b5000000-0000-0000-0000-000000000001','2028-02-07','2028-02-13'),
  ('b5000000-0000-0000-0000-000000000002','2028-02-14','2028-02-20');
select 'semana 1 preparada', preparar_semana('b5000000-0000-0000-0000-000000000001') >= 2;
select 'Zeca e Zuza na Rota 11', (select count(*) from entregas where semana_id='b5000000-0000-0000-0000-000000000001' and rota_nome='Rota 11') = 2;

-- ausência em intervalo (cobre duas semanas, a segunda ainda sem entregas)
insert into ajustes (id, cliente_id, tipo, de, ate, observacao) values ('b9000000-0000-0000-0000-000000000001','b1111111-1111-1111-1111-111111111111','ausencia','2028-02-07','2028-02-20','viagem');
select 'pendente não muda nada', (select status from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001') = 'programada';
select 'aplicar atinge as 2 semanas', aplicar_ajuste('b9000000-0000-0000-0000-000000000001') = 2;
select 'semana 1: Zeca pulado, Zuza não', (select status from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001') = 'pulada'
  and (select status from entregas where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001') = 'programada';
select 'semana 2 preparada depois já nasce com a ausência', preparar_semana('b5000000-0000-0000-0000-000000000002') >= 2
  and (select status from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000002') = 'pulada';
select 'aplicar de novo é inofensivo', aplicar_ajuste('b9000000-0000-0000-0000-000000000001') = 0;
select 'cancelar atinge as 2 semanas', encerrar_ajuste('b9000000-0000-0000-0000-000000000001', 'cancelado') = 2;
select 'cancelar desfaz nas 2 semanas', (select count(*) from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id in ('b5000000-0000-0000-0000-000000000001','b5000000-0000-0000-0000-000000000002') and status = 'programada') = 2;

-- outro dia + janela
insert into ajustes (id, cliente_id, tipo, de, ate, dia_semana) values ('b9000000-0000-0000-0000-000000000002','b1111111-1111-1111-1111-111111111111','outro_dia','2028-02-07','2028-02-13',3);
insert into ajustes (id, cliente_id, tipo, de, ate, janela_inicio, janela_fim) values ('b9000000-0000-0000-0000-000000000003','b1111111-1111-1111-1111-111111111111','janela','2028-02-07','2028-02-13','11:00','13:00');
select aplicar_ajuste('b9000000-0000-0000-0000-000000000002'), aplicar_ajuste('b9000000-0000-0000-0000-000000000003');
select 'quarta e 11h-13h só na semana 1', (select dia_entrega from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001') = 3
  and (select janela_inicio from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001') = '11:00'
  and (select dia_entrega from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000002') is null;
select 'entregador vê dia e janela', (select instrucoes from entregas_da_rota('b5000000-0000-0000-0000-000000000001','b8000000-0000-0000-0000-000000000001') where nome like 'Zeca%') like '%quarta%11:00%13:00%';
select encerrar_ajuste('b9000000-0000-0000-0000-000000000002','cancelado'), encerrar_ajuste('b9000000-0000-0000-0000-000000000003','cancelado');
select 'cancelados limpam dia e janela', (select dia_entrega is null and janela_inicio is null from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001');

-- crédito de pães e extras
select 'crédito lançado', lancar_credito('b1111111-1111-1111-1111-111111111111', 2, 'não recebi') = 2;
insert into ajustes (id, cliente_id, tipo, de, ate, qtd_extra, usar_credito) values ('b9000000-0000-0000-0000-000000000004','b1111111-1111-1111-1111-111111111111','extra','2028-02-07','2028-02-13',1,true);
select aplicar_ajuste('b9000000-0000-0000-0000-000000000004');
select 'extra soma na quantidade e gasta crédito', (select qtd_prevista from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001') = 3
  and saldo_creditos('b1111111-1111-1111-1111-111111111111') = 1
  and (select coalesce(sum(quantidade),0) from entrega_paes ep join entregas e on e.id = ep.entrega_id where e.cliente_id='b1111111-1111-1111-1111-111111111111' and e.semana_id='b5000000-0000-0000-0000-000000000001') in (0, 3);
select 'cancelar atinge a semana', encerrar_ajuste('b9000000-0000-0000-0000-000000000004','cancelado') >= 1;
select 'cancelar devolve crédito e quantidade', saldo_creditos('b1111111-1111-1111-1111-111111111111') = 2
  and (select qtd_prevista from entregas where cliente_id='b1111111-1111-1111-1111-111111111111' and semana_id='b5000000-0000-0000-0000-000000000001') = 2;
-- extra maior que o saldo é recusado
insert into ajustes (id, cliente_id, tipo, de, ate, qtd_extra, usar_credito) values ('b9000000-0000-0000-0000-000000000005','b1111111-1111-1111-1111-111111111111','extra','2028-02-07','2028-02-13',5,true);
do $$ begin perform aplicar_ajuste('b9000000-0000-0000-0000-000000000005'); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; raise notice 'extra sem saldo negado (%)', sqlerrm; end $$;
select 'continua pendente e sem desconto', (select status from ajustes where id='b9000000-0000-0000-0000-000000000005') = 'pendente' and saldo_creditos('b1111111-1111-1111-1111-111111111111') = 2;
-- baixa manual não deixa o saldo negativo
do $$ begin perform lancar_credito('b1111111-1111-1111-1111-111111111111', -9); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; end $$;
-- pendentes em lote: um aplica, um falha
insert into ajustes (id, cliente_id, tipo, de, ate, janela_inicio, janela_fim) values ('b9000000-0000-0000-0000-000000000006','b2222222-2222-2222-2222-222222222222','janela','2028-02-07','2028-02-13','09:00','10:00');
select 'lote: 1 aplicado, 1 falha', (select aplicados from aplicar_ajustes_pendentes()) = 1;
select 'o que falhou segue pendente', (select status from ajustes where id='b9000000-0000-0000-0000-000000000005') = 'pendente'
  and (select status from ajustes where id='b9000000-0000-0000-0000-000000000006') = 'aplicado';
select encerrar_ajuste('b9000000-0000-0000-0000-000000000005','recusado'), encerrar_ajuste('b9000000-0000-0000-0000-000000000006','cancelado');

-- padaria só nesta semana
insert into ajustes (id, cliente_id, tipo, de, ate) values ('b9000000-0000-0000-0000-000000000007','b2222222-2222-2222-2222-222222222222','padaria','2028-02-07','2028-02-13');
select aplicar_ajuste('b9000000-0000-0000-0000-000000000007');
select 'Zuza vai à padaria, sem rota', (select destino_padaria and rota_id is null and ponto_nome is not null from entregas where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001');
select 'realocar rotas não a devolve à rota', realocar_rotas_abertas() >= 0
  and (select rota_id is null from entregas where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001');
select encerrar_ajuste('b9000000-0000-0000-0000-000000000007','cancelado');
select 'cancelar devolve à Rota 11', (select not destino_padaria and rota_nome = 'Rota 11' from entregas where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001');

-- crédito de entrega não realizada
update entregas set status = 'nao_entregue' where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001';
select 'crédito da entrega = pães previstos', creditar_entrega((select id from entregas where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001')) = 2;
do $$ begin perform creditar_entrega((select id from entregas where cliente_id='b2222222-2222-2222-2222-222222222222' and semana_id='b5000000-0000-0000-0000-000000000001')); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; raise notice 'crédito duplicado negado (%)', sqlerrm; end $$;
select 'saldos: Zeca 2 e Zuza 2', (select count(*) from saldos_creditos() where saldo = 2 and cliente_id in ('b1111111-1111-1111-1111-111111111111','b2222222-2222-2222-2222-222222222222')) = 2;

-- idempotência
select recalcular_ajustes_semana('b5000000-0000-0000-0000-000000000001');
select recalcular_ajustes_semana('b5000000-0000-0000-0000-000000000001');
select 'recalcular repetido não muda nada', (select count(*) from entregas where semana_id='b5000000-0000-0000-0000-000000000001' and cliente_id='b1111111-1111-1111-1111-111111111111' and status='programada' and qtd_prevista = 2) = 1;

-- prazo do pedido: quinta-feira da semana anterior, 18h (horário de Brasília)
select 'prazo da semana de 14/02/2028 = qui 10/02 18h', prazo_pedido('2028-02-14') = '2028-02-10 21:00:00+00'::timestamptz;
select 'qualquer dia da semana tem o mesmo prazo', prazo_pedido('2028-02-20') = prazo_pedido('2028-02-14');

-- ---------------------------------------------------------- o cliente pedindo
reset role;
insert into membros (user_id, cliente_id) values ('00000000-0000-0000-0000-0000000000bb','b1111111-1111-1111-1111-111111111111'), ('00000000-0000-0000-0000-0000000000bc','b2222222-2222-2222-2222-222222222222');
set role authenticated;
set request.uid = '00000000-0000-0000-0000-0000000000bb';
select 'semanas para pedido: 4, começam numa segunda futura, prazo antes do início', (select count(*) from semanas_para_pedido(4)) = 4
  and (select bool_and(extract(isodow from inicio) = 1 and inicio > hoje_br() and prazo < inicio::timestamptz) from semanas_para_pedido(4));
select 'cliente pede para pular daqui a 3 semanas', pedir_ajuste('ausencia', (date_trunc('week', hoje_br()) + interval '21 days')::date, (date_trunc('week', hoje_br()) + interval '27 days')::date) is not null;
do $$ begin perform pedir_ajuste('ausencia', hoje_br() + 1, hoje_br() + 1); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; raise notice 'prazo vencido negado (%)', sqlerrm; end $$;
do $$ begin perform pedir_ajuste('ausencia', hoje_br() - 3, hoje_br() + 1); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; end $$;
do $$ begin perform pedir_ajuste('extra', (date_trunc('week', hoje_br()) + interval '21 days')::date, (date_trunc('week', hoje_br()) + interval '27 days')::date, null, null, null, 9::smallint, null, true);
  raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; raise notice 'extra acima do saldo negado (%)', sqlerrm; end $$;
select 'extra dentro do saldo é aceito', pedir_ajuste('extra', (date_trunc('week', hoje_br()) + interval '21 days')::date, (date_trunc('week', hoje_br()) + interval '27 days')::date, null, null, null, 1::smallint, 'compensação', true) is not null;
select 'cliente vê só os próprios ajustes', (select count(*) from ajustes where cliente_id <> 'b1111111-1111-1111-1111-111111111111') = 0 and (select count(*) from ajustes) >= 2;
select 'pedidos entram pendentes', (select count(*) from ajustes where origem='cliente' and status='pendente') = 2;
select 'cliente vê o próprio crédito', (select coalesce(sum(quantidade),0) from creditos_paes) = 2;
do $$ begin perform aplicar_ajuste((select id from ajustes where origem='cliente' limit 1)); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; raise notice 'cliente não aplica ajuste (%)', sqlerrm; end $$;
select cancelar_pedido((select id from ajustes where origem='cliente' and tipo='extra'));
select 'cliente cancela o próprio pedido', (select status from ajustes where origem='cliente' and tipo='extra') = 'cancelado';
set request.uid = '00000000-0000-0000-0000-0000000000bc';
do $$ begin perform cancelar_pedido((select id from ajustes where cliente_id = 'b1111111-1111-1111-1111-111111111111' and origem='cliente' limit 1)); raise exception 'deveria recusar';
exception when others then if sqlerrm = 'deveria recusar' then raise; end if; raise notice 'pedido alheio negado'; end $$;
select 'ok11';
