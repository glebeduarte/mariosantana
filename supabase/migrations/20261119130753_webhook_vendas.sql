-- Integração de vendas (Eduzz): token do webhook e registro de eventos recebidos
create table if not exists public.integracao_vendas (
  id uuid primary key default gen_random_uuid(),
  provedor text not null default 'eduzz',
  token text not null default encode(gen_random_bytes(24), 'hex'),
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);
insert into public.integracao_vendas (provedor) select 'eduzz' where not exists (select 1 from public.integracao_vendas);
create table if not exists public.eventos_venda (
  id uuid primary key default gen_random_uuid(),
  provedor text not null default 'eduzz',
  evento_externo text,
  produto_externo_id text,
  regra_id uuid references public.regras_produto(id) on delete set null,
  email text, nome text, telefone text,
  acao text, status text not null default 'recebido',
  erro text, payload jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists eventos_venda_criado on public.eventos_venda (criado_em desc);
alter table public.integracao_vendas enable row level security;
alter table public.eventos_venda enable row level security;
create policy admin_integracao on public.integracao_vendas for all to authenticated using (public.e_admin()) with check (public.e_admin());
create policy gestao_eventos on public.eventos_venda for select to authenticated using (public.e_gestao());
