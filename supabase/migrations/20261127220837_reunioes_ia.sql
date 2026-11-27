-- Reuniões com leitura por IA (modelo JAMP OS): transcrição, resumo, decisões e itens propostos para revisão
alter table public.reunioes
  add column if not exists origem text not null default 'manual',
  add column if not exists status text not null default 'rascunho',
  add column if not exists transcricao text,
  add column if not exists resumo text,
  add column if not exists erro_msg text,
  add column if not exists duracao_min int,
  add column if not exists participantes int,
  add column if not exists decisoes jsonb not null default '[]'::jsonb,
  add column if not exists criado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  add column if not exists atualizado_em timestamptz not null default now();

create table if not exists public.reuniao_itens (
  id uuid primary key default gen_random_uuid(),
  reuniao_id uuid not null references public.reunioes(id) on delete cascade,
  tipo text not null default 'tarefa' check (tipo in ('tarefa','evento')),
  titulo text not null,
  trecho text,
  responsavel_id uuid references public.perfis(id) on delete set null,
  frente_id uuid references public.frentes(id) on delete set null,
  prazo date,
  confianca numeric,
  recusado boolean not null default false,
  derivado boolean not null default false,
  tarefa_id uuid references public.tarefas(id) on delete set null,
  reuniao_criada_id uuid references public.reunioes(id) on delete set null,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists reuniao_itens_reuniao on public.reuniao_itens (reuniao_id, ordem);
alter table public.reuniao_itens enable row level security;
create policy gestao_reuniao_itens on public.reuniao_itens for all to authenticated using (public.e_gestao()) with check (public.e_gestao());
