-- Quadro de tarefas no modelo JAMP OS: corresponsáveis, tags, mentorado, recorrência, prioridade urgente e histórico
alter type public.prioridade add value if not exists 'urgente';

alter table public.tarefas
  add column if not exists corresponsaveis uuid[] not null default '{}',
  add column if not exists tags text[] not null default '{}',
  add column if not exists mentorado_id uuid references public.mentorados(id) on delete set null,
  add column if not exists recorrente boolean not null default false,
  add column if not exists recorrencia_freq text check (recorrencia_freq in ('diaria','semanal','mensal')),
  add column if not exists recorrencia_intervalo int not null default 1,
  add column if not exists recorrencia_dias int[],
  add column if not exists recorrencia_dia_mes int,
  add column if not exists recorrencia_fim date,
  add column if not exists recorrencia_max int,
  add column if not exists recorrencia_serie uuid,
  add column if not exists recorrencia_n int not null default 1,
  add column if not exists arquivada_em timestamptz;
create index if not exists tarefas_mentorado on public.tarefas (mentorado_id);

create table if not exists public.tarefa_historico (
  id uuid primary key default gen_random_uuid(),
  tarefa_id uuid not null references public.tarefas(id) on delete cascade,
  campo text not null,
  de text,
  para text,
  autor_id uuid references public.perfis(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists tarefa_historico_tarefa on public.tarefa_historico (tarefa_id, criado_em desc);
alter table public.tarefa_historico enable row level security;
create policy gestao_tarefa_historico on public.tarefa_historico for all to authenticated using (public.e_gestao()) with check (public.e_gestao());

-- Data de conclusão automática e histórico de mudanças
create or replace function public.tarefa_registra() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'concluida' and new.concluida_em is null then new.concluida_em := now(); end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    new.concluida_em := case when new.status = 'concluida' then coalesce(new.concluida_em, now()) else null end;
    insert into tarefa_historico (tarefa_id, campo, de, para, autor_id) values (new.id, 'status', old.status::text, new.status::text, auth.uid());
  end if;
  if new.responsavel_id is distinct from old.responsavel_id then
    insert into tarefa_historico (tarefa_id, campo, de, para, autor_id) values (new.id, 'responsavel', (select nome from perfis where id = old.responsavel_id), (select nome from perfis where id = new.responsavel_id), auth.uid());
  end if;
  if new.prazo is distinct from old.prazo then
    insert into tarefa_historico (tarefa_id, campo, de, para, autor_id) values (new.id, 'prazo', old.prazo::text, new.prazo::text, auth.uid());
  end if;
  if new.prioridade is distinct from old.prioridade then
    insert into tarefa_historico (tarefa_id, campo, de, para, autor_id) values (new.id, 'prioridade', old.prioridade::text, new.prioridade::text, auth.uid());
  end if;
  if new.frente_id is distinct from old.frente_id then
    insert into tarefa_historico (tarefa_id, campo, de, para, autor_id) values (new.id, 'frente', (select nome from frentes where id = old.frente_id), (select nome from frentes where id = new.frente_id), auth.uid());
  end if;
  if new.titulo is distinct from old.titulo then
    insert into tarefa_historico (tarefa_id, campo, de, para, autor_id) values (new.id, 'titulo', old.titulo, new.titulo, auth.uid());
  end if;
  return new;
end $$;
revoke execute on function public.tarefa_registra() from public, anon, authenticated;
drop trigger if exists trg_tarefa_registra on public.tarefas;
create trigger trg_tarefa_registra before insert or update on public.tarefas for each row execute function public.tarefa_registra();
