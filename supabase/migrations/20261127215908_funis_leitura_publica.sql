-- Leitura pública só dos funis ligados (anon não executa e_gestao)
drop policy if exists publico_le_funis_ativos on public.funis;
create policy publico_le_funis_ativos on public.funis for select to anon, authenticated using (ativo);
