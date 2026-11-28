-- Área do mentorado: resumo de sessão compartilhado, leitura segura das sessões e permissões de leitura próprias
alter table public.sessoes add column if not exists resumo_mentorado text;

drop policy if exists mentorado_ve_sessoes on public.sessoes;
create or replace function public.sessoes_do_mentorado(p_mentorado uuid)
returns table (id uuid, titulo text, data timestamptz, status text, link_reuniao text, resumo_mentorado text)
language sql stable security definer set search_path = public as $$
  select s.id, s.titulo, s.data, s.status::text, s.link_reuniao, s.resumo_mentorado
  from sessoes s join mentorados m on m.id = s.mentorado_id
  where s.mentorado_id = p_mentorado and (m.perfil_id = auth.uid() or public.e_gestao())
  order by s.data desc nulls first
$$;
revoke execute on function public.sessoes_do_mentorado(uuid) from public, anon;
grant execute on function public.sessoes_do_mentorado(uuid) to authenticated;

create policy mentorado_ve_onboarding on public.mentorado_onboarding for select to authenticated
  using (exists (select 1 from mentorados m where m.id = mentorado_onboarding.mentorado_id and m.perfil_id = auth.uid()));
create policy mentorado_ve_contratos on public.contratos for select to authenticated
  using (exists (select 1 from mentorados m where m.id = contratos.mentorado_id and m.perfil_id = auth.uid()));
drop policy if exists mentorado_ve_planos on public.planos_mentoria;
create policy mentorado_ve_planos on public.planos_mentoria for select to authenticated using (true);

drop policy if exists mentorado_marca_progresso on public.mentorado_itens;
create policy mentorado_marca_progresso on public.mentorado_itens for insert to authenticated
  with check (exists (select 1 from mentorados m where m.id = mentorado_itens.mentorado_id and m.perfil_id = auth.uid())
    and exists (select 1 from etapa_itens i where i.id = mentorado_itens.item_id and i.mentorado_marca));
create policy mentorado_desmarca_progresso on public.mentorado_itens for delete to authenticated
  using (exists (select 1 from mentorados m where m.id = mentorado_itens.mentorado_id and m.perfil_id = auth.uid())
    and exists (select 1 from etapa_itens i where i.id = mentorado_itens.item_id and i.mentorado_marca));
