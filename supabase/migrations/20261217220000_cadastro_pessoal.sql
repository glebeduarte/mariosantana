-- Perfil do mentorado e do aluno: cadastro de dados pessoais, profissionais e endereço.
-- Cada pessoa lê e edita só o próprio cadastro; a gestão lê e edita todos.

create table if not exists public.cadastros (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome_completo text,
  nome_preferido text,
  data_nascimento date,
  cpf text,
  telefone text,
  instagram text,
  especialidade text,
  cro text,
  cro_uf text,
  clinica text,
  cep text,
  logradouro text,
  numero text,
  complemento text,
  bairro text,
  cidade text,
  uf text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.cadastros enable row level security;

create policy cadastro_ve_proprio on public.cadastros for select to authenticated
  using (user_id = auth.uid() or public.e_gestao());
create policy cadastro_cria_proprio on public.cadastros for insert to authenticated
  with check (user_id = auth.uid() or public.e_gestao());
create policy cadastro_edita_proprio on public.cadastros for update to authenticated
  using (user_id = auth.uid() or public.e_gestao())
  with check (user_id = auth.uid() or public.e_gestao());

-- Ao salvar, o nome vai para o perfil e telefone, cidade e especialidade vão para a ficha do mentorado,
-- para a equipe ver os dados atualizados sem digitar de novo.
create or replace function public.ao_salvar_cadastro()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  if coalesce(trim(new.nome_completo), '') <> '' then
    update perfis set nome = trim(new.nome_completo) where id = new.user_id;
  end if;
  update mentorados set
    telefone = coalesce(nullif(trim(new.telefone), ''), telefone),
    cidade = coalesce(nullif(trim(new.cidade), ''), cidade),
    especialidade = coalesce(nullif(trim(new.especialidade), ''), especialidade)
  where perfil_id = new.user_id;
  return new;
end $$;
revoke execute on function public.ao_salvar_cadastro() from public, anon, authenticated;

drop trigger if exists cadastro_sincroniza on public.cadastros;
create trigger cadastro_sincroniza before insert or update on public.cadastros
  for each row execute function public.ao_salvar_cadastro();
