-- Financeiro do mentorado: negociações com desconto, entrada, intervalo e renegociação; parcelas com dados do recebimento
alter table public.contratos
  add column if not exists titulo text not null default 'Mentoria',
  add column if not exists plano_id uuid references public.planos_mentoria(id) on delete set null,
  add column if not exists status text not null default 'ativo' check (status in ('ativo','quitado','renegociado','cancelado')),
  add column if not exists valor_bruto numeric(12,2),
  add column if not exists desconto numeric(12,2) not null default 0,
  add column if not exists entrada_valor numeric(12,2),
  add column if not exists intervalo text not null default 'mensal' check (intervalo in ('mensal','quinzenal','semanal')),
  add column if not exists pagador text,
  add column if not exists link_pagamento text,
  add column if not exists emite_nota boolean not null default false,
  add column if not exists observacoes text,
  add column if not exists renegociado_de uuid references public.contratos(id) on delete set null,
  add column if not exists atualizado_em timestamptz not null default now();

alter table public.parcelas
  add column if not exists descricao text,
  add column if not exists valor_pago numeric(12,2),
  add column if not exists meio_pago text,
  add column if not exists observacao text,
  add column if not exists comprovante_url text;
