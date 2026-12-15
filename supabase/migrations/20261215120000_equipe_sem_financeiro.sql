-- O papel "equipe" opera o painel (tarefas, reuniões, mentorados, conteúdos),
-- mas não vê valores nem a visão financeira, e não dá acesso a ninguém.
-- Financeiro e convites passam a exigir admin ou mentor (e_admin()).

drop policy if exists gestao_tudo on public.contratos;
create policy financeiro_admin on public.contratos for all using (public.e_admin()) with check (public.e_admin());

drop policy if exists gestao_tudo on public.parcelas;
create policy financeiro_admin on public.parcelas for all using (public.e_admin()) with check (public.e_admin());

drop policy if exists gestao_eventos on public.eventos_venda;
create policy admin_eventos on public.eventos_venda for select using (public.e_admin());

drop policy if exists gestao_tudo on public.convites;
create policy admin_convites on public.convites for all using (public.e_admin()) with check (public.e_admin());
