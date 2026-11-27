-- Funis de captação e CRM de leads mais completo
create table if not exists public.funis (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nome text not null,
  tipo text not null check (tipo in ('qualificacao','diagnostico')),
  descricao text,
  ativo boolean not null default false,
  criado_em timestamptz not null default now()
);
insert into public.funis (slug, nome, tipo, descricao, ativo) values
  ('qualificacao', 'Qualificação para o diagnóstico', 'qualificacao', '7 perguntas com pontuação. Quem passa do corte é levado ao WhatsApp para agendar a conversa.', true),
  ('diagnostico', 'Autodiagnóstico', 'diagnostico', '31 perguntas em 7 blocos do método. As respostas ficam salvas para leitura antes da conversa.', true)
on conflict (slug) do nothing;
alter table public.funis enable row level security;
create policy publico_le_funis_ativos on public.funis for select to anon, authenticated using (ativo or public.e_gestao());
create policy gestao_funis on public.funis for all to authenticated using (public.e_gestao()) with check (public.e_gestao());

alter table public.leads
  add column if not exists funil_id uuid references public.funis(id) on delete set null,
  add column if not exists instagram text,
  add column if not exists temperatura text check (temperatura in ('frio','morno','quente')),
  add column if not exists valor_estimado numeric(12,2),
  add column if not exists respostas jsonb,
  add column if not exists motivo_perda text,
  add column if not exists ultimo_contato_em timestamptz;

update public.leads l set funil_id = f.id from public.funis f where l.funil_id is null and l.origem = f.slug;

-- Lead público só entra em funil ativo
drop policy if exists publico_cria_lead on public.leads;
create policy publico_cria_lead on public.leads for insert to anon, authenticated
  with check (etapa = 'novo' and (funil_id is null or exists (select 1 from public.funis f where f.id = funil_id and f.ativo)));

create table if not exists public.lead_atividades (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  tipo text not null default 'nota' check (tipo in ('nota','ligacao','whatsapp','email','reuniao','etapa','sistema')),
  texto text not null,
  autor_id uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists lead_atividades_lead on public.lead_atividades (lead_id, criado_em desc);
alter table public.lead_atividades enable row level security;
create policy gestao_lead_atividades on public.lead_atividades for all to authenticated using (public.e_gestao()) with check (public.e_gestao());
