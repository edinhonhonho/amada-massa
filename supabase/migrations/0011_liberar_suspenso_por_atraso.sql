-- Amada Massa — enviar para um cliente mesmo suspenso por atraso.
-- Rode DEPOIS da 0010.

-- Marca a entrega que a equipe liberou à mão, para a reavaliação automática não suspendê-la de novo.
alter table entregas add column if not exists liberada_atraso boolean not null default false;

create or replace function reavaliar_entregas() returns void
language plpgsql as $$
begin
  if not is_equipe() then raise exception 'sem permissão'; end if;
  update entregas e set
    status = case
      when a.status <> 'ativa' then 'pulada'
      when assinatura_em_atraso(e.assinatura_id) and not e.liberada_atraso then 'suspensa_atraso'
      else 'programada' end::status_entrega,
    observacao = case when a.status <> 'ativa' then 'Assinatura pausada ou cancelada' else e.observacao end
  from semanas s, assinaturas a
  where s.id = e.semana_id and a.id = e.assinatura_id
    and not s.lista_fechada and s.status in ('planejada', 'em_producao')
    and e.status in ('programada', 'suspensa_atraso')
    and e.status <> (case
      when a.status <> 'ativa' then 'pulada'
      when assinatura_em_atraso(e.assinatura_id) and not e.liberada_atraso then 'suspensa_atraso'
      else 'programada' end)::status_entrega;
end $$;
