-- Datas de criação do login e do último acesso de cada aluno, só para a gestão.
create or replace function public.alunos_acessos()
returns table (aluno_id uuid, login_criado_em timestamptz, ultimo_login timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select a.id, u.created_at, u.last_sign_in_at
  from public.alunos a join auth.users u on u.id = a.user_id
  where public.e_gestao()
$$;
revoke execute on function public.alunos_acessos() from public, anon;
grant execute on function public.alunos_acessos() to authenticated;
